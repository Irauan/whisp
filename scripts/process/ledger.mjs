// process:ledger records agent runs and enforces the loop caps of docs/process/process.json.
//
//   add    --ledger <file> --node <id> [--story <id>] [--loop <X> --verdict PASS|FAIL] [--tokens <n>]
//          [--findings a,b] [--model m] [--effort e] [--reason text]
//   resume --ledger <file> --loop <X> [--story <id>] --cap <n> [--token-cap <n>] --reason <text>
//   status --ledger <file>
//
// An iteration is one FAIL verdict in a loop, counted per story ('-' when the loop is not
// per story). Exit codes: 0 fine, 1 bad input, 3 a loop reached its cap or a finding repeated
// too often (go to `stopped`), 4 a second resume of the same loop (return to the brief).
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { loadProcess, repoRoot } from './lib.mjs'

export function readLedger(file) {
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l))
}

/** Loop state per story: iterations, the cap in force, resumes and repeated findings. */
export function loopStatus(graph, entries) {
  const loops = new Map(graph.loops.map((l) => [l.id, l]))
  const state = new Map()
  const key = (loop, story) => `${loop}/${story ?? '-'}`
  const get = (loop, story) => {
    const k = key(loop, story)
    if (!state.has(k)) {
      const l = loops.get(loop)
      state.set(k, { loop, story: story ?? '-', iterations: 0, cap: l.cap, tokens: 0, tokenCap: l.token_cap ?? null, sameCap: l.same_item_cap ?? Infinity, resumes: 0, findings: new Map() })
    }
    return state.get(k)
  }
  for (const e of entries) {
    if (!e.loop || !loops.has(e.loop)) continue
    const s = get(e.loop, e.story)
    if (e.kind === 'resume') {
      s.resumes += 1
      s.cap = e.cap
      if (e.token_cap) s.tokenCap = e.token_cap
      s.findings.clear()
      continue
    }
    s.tokens += Number(e.tokens) || 0
    if (e.verdict !== 'FAIL') continue
    s.iterations += 1
    for (const f of e.findings ?? []) s.findings.set(f, (s.findings.get(f) ?? 0) + 1)
  }
  const out = [...state.values()].map((s) => {
    const repeated = [...s.findings].filter(([, n]) => n >= s.sameCap).map(([f]) => f)
    const atCap = s.iterations >= s.cap
    const overTokens = s.tokenCap !== null && s.tokens >= s.tokenCap
    return { ...s, findings: Object.fromEntries(s.findings), repeated, atCap, overTokens, stop: atCap || overTokens || repeated.length > 0 }
  })
  return out
}

function args(argv) {
  const o = {}
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) o[argv[i].slice(2)] = argv[i + 1]?.startsWith('--') || argv[i + 1] === undefined ? true : argv[++i]
  }
  return o
}

const fail = (msg) => {
  console.error(`ledger: ${msg}`)
  process.exit(1)
}

function print(rows) {
  for (const r of rows) {
    const flag = r.stop ? (r.atCap ? '  STOP: cap reached' : r.overTokens ? '  STOP: token cap reached' : `  STOP: repeated ${r.repeated.join(', ')}`) : ''
    console.log(`loop ${r.loop} story ${r.story}: ${r.iterations} of ${r.cap}, ${r.tokens} tokens${r.tokenCap !== null ? ` of ${r.tokenCap}` : ''}${r.resumes ? `, ${r.resumes} resume` : ''}${flag}`)
  }
}

export function main(argv, root = repoRoot()) {
  const [cmd, ...rest] = argv
  const o = args(rest)
  const graph = loadProcess(root)
  if (!o.ledger) fail('--ledger <file> is required')
  const entries = readLedger(o.ledger)
  const loops = new Set(graph.loops.map((l) => l.id))

  if (cmd === 'status') {
    const rows = loopStatus(graph, entries)
    print(rows)
    return rows.some((r) => r.stop) ? 3 : 0
  }

  if (cmd === 'add') {
    if (!graph.nodes.some((n) => n.id === o.node)) fail(`unknown node ${o.node}`)
    if (o.loop && !loops.has(o.loop)) fail(`unknown loop ${o.loop}`)
    if (o.loop && !['PASS', 'FAIL'].includes(o.verdict)) fail('a loop run needs --verdict PASS or FAIL')
    const before = loopStatus(graph, entries).find((r) => r.loop === o.loop && r.story === (o.story ?? '-'))
    if (before?.stop) fail(`loop ${o.loop} story ${o.story ?? '-'} is stopped. Resume it first`)
    const entry = {
      run: entries.filter((e) => e.kind !== 'resume').length + 1,
      node: o.node,
      ...(o.story ? { story: o.story } : {}),
      ...(o.loop ? { loop: o.loop, verdict: o.verdict } : {}),
      ...(o.findings ? { findings: String(o.findings).split(',').map((s) => s.trim()).filter(Boolean) } : {}),
      ...(o.tokens !== undefined && o.tokens !== true ? { tokens: Number(o.tokens) } : {}),
      ...(o.model ? { model: o.model } : {}),
      ...(o.effort ? { effort: o.effort } : {}),
      ...(o.reason ? { reason: o.reason } : {})
    }
    mkdirSync(dirname(o.ledger), { recursive: true })
    appendFileSync(o.ledger, `${JSON.stringify(entry)}\n`)
    const row = loopStatus(graph, [...entries, entry]).find((r) => r.loop === o.loop && r.story === (o.story ?? '-'))
    if (row) print([row])
    console.log(`ledger: run ${entry.run} recorded`)
    return row?.stop ? 3 : 0
  }

  if (cmd === 'resume') {
    if (!loops.has(o.loop)) fail(`unknown loop ${o.loop}`)
    const cap = Number(o.cap)
    if (!Number.isInteger(cap) || cap < 1) fail('--cap <n> is required')
    if (!o.reason || o.reason === true) fail('--reason <text> is required')
    const row = loopStatus(graph, entries).find((r) => r.loop === o.loop && r.story === (o.story ?? '-'))
    if (!row?.stop) fail(`loop ${o.loop} story ${o.story ?? '-'} is not stopped`)
    if (cap <= row.iterations && !row.overTokens) fail(`the new cap must be above ${row.iterations}`)
    const breaker = graph.loops.find((l) => l.id === 'H')?.cap ?? 1
    if (row.resumes >= breaker) {
      console.error(`ledger: loop ${o.loop} story ${row.story} was resumed ${row.resumes} time(s). Return to the brief`)
      return 4
    }
    const tokenCap = o['token-cap'] !== undefined ? Number(o['token-cap']) : null
    if (row.overTokens && !(tokenCap > row.tokens)) fail(`the new --token-cap must be above ${row.tokens}`)
    const entry = { kind: 'resume', node: 'stopped', loop: o.loop, ...(o.story ? { story: o.story } : {}), cap, ...(tokenCap ? { token_cap: tokenCap } : {}), reason: o.reason }
    appendFileSync(o.ledger, `${JSON.stringify(entry)}\n`)
    console.log(`ledger: loop ${o.loop} story ${row.story} resumed with cap ${cap}`)
    return 0
  }

  fail('usage: add | resume | status')
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll('\\', '/').split('/').pop())) {
  process.exit(main(process.argv.slice(2)))
}
