// eval:approved: only evaluated instructions are approved (decisions 0022 and 0023). It lists every skill,
// agent and node, and CLAUDE.md as one item for its rules, with the current hash of its file. An
// instruction is approved when it has a claims list (evals/claim-lists, see claims.mjs), every claim on it
// that is not dropped has a locked case whose subject it is, and each such case has a result in
// evals/results with the same lock, where every run passed on that same hash (versions.subject). A case
// whose claim is not on the list blocks approval. Any edit to the file needs its cases to pass again.
// Engine cases (no claim) approve nothing and block nothing.
//
//   npm run eval:approved [-- --strict]
//
//   --strict  exit 1 when an instruction is not approved. Without it, the check only reports.
//
// Exit 0 when every instruction is approved or without --strict, 1 otherwise, 2 on a usage error.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { findCases, loadCase, subjectOf } from './case.mjs'
import { listFile, parseList } from './claims.mjs'
import { checkCase, LOCK_FILE } from './lock.mjs'
import { fileHash } from './snapshot.mjs'
import { repoRoot } from '../process/lib.mjs'
import { isMain, options } from '../process/md.mjs'

const RESULTS_DIR = 'evals/results'

/** Every instruction: { kind, id, file }. Rules are one item, CLAUDE.md, since their hash is the file's. */
export function instructions(root) {
  const out = []
  const skills = join(root, '.claude/skills')
  if (existsSync(skills)) {
    for (const d of readdirSync(skills).sort()) {
      const file = `.claude/skills/${d}/SKILL.md`
      if (existsSync(join(root, file))) out.push({ kind: 'skill', id: d, file })
    }
  }
  const agents = join(root, '.claude/agents')
  if (existsSync(agents)) {
    for (const f of readdirSync(agents).filter((x) => x.endsWith('.md')).sort()) out.push({ kind: 'agent', id: f.slice(0, -3), file: `.claude/agents/${f}` })
  }
  const pj = join(root, 'docs/process/process.json')
  const nodes = existsSync(pj) ? (JSON.parse(readFileSync(pj, 'utf8')).nodes ?? []) : []
  for (const n of [...nodes].filter((x) => x.file).sort((a, b) => a.id.localeCompare(b.id))) {
    out.push({ kind: 'node', id: n.id, file: `docs/process/${n.file}` })
  }
  if (existsSync(join(root, 'CLAUDE.md'))) out.push({ kind: 'rule', id: 'CLAUDE.md', file: 'CLAUDE.md' })
  return out
}

/** The cases that can approve an instruction: a claim, the same subject (any rule for CLAUDE.md). */
function claimCases(cases, item) {
  return cases.filter((c) => {
    const s = subjectOf(c)
    if (!c.claim || !s || s.kind !== item.kind) return false
    return item.kind === 'rule' || s.id === item.id
  })
}

/** "<case id> <lock> <subject hash>" of each case result where every run passed on one subject hash. */
export function passes(root) {
  const dir = join(root, RESULTS_DIR)
  const out = new Set()
  if (!existsSync(dir)) return out
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    try {
      for (const c of JSON.parse(readFileSync(join(dir, f), 'utf8')).cases ?? []) {
        const runs = c.runs ?? []
        const hashes = new Set(runs.map((r) => r.versions?.subject ?? null))
        if (c.lock && runs.length && runs.every((r) => r.pass) && hashes.size === 1) out.add(`${c.id} ${c.lock} ${[...hashes][0]}`)
      }
    } catch {
      // A result that does not parse is no evidence.
    }
  }
  return out
}

/** Why an instruction is not approved on its current hash, or null. Every claim on its list that is not
 *  dropped needs cases, and every case of a listed claim must pass; a case of an unlisted claim blocks. */
export function checkInstruction(root, item, cases, pass) {
  const hash = fileHash(root, item.file)
  const file = listFile(item)
  if (!existsSync(join(root, file))) return { hash, why: `no claims list: write ${file} with the user (evals/eval-loop.md)` }
  const { list, error } = parseList(readFileSync(join(root, file), 'utf8'))
  if (error) return { hash, why: `claims list ${error}: ${file}` }
  const listed = new Set(list.claims.map((c) => c?.id))
  const live = list.claims.filter((c) => c?.id && !('dropped' in c)).map((c) => c.id)
  if (!live.length) return { hash, why: `no claim on the list that is not dropped: ${file}` }
  const all = claimCases(cases, item)
  const unlisted = [...new Set(all.filter((c) => !listed.has(c.claim)).map((c) => c.claim))]
  if (unlisted.length) return { hash, why: `claim(s) not on the list: ${unlisted.join(', ')}` }
  const untested = live.filter((id) => !all.some((c) => c.claim === id))
  if (untested.length) return { hash, why: `claim(s) not tested: ${untested.join(', ')}` }
  const mine = all.filter((c) => live.includes(c.claim))
  const locked = mine.filter((c) => existsSync(join(c.dir, LOCK_FILE)) && !checkCase(c.dir))
  if (locked.length < mine.length) return { hash, why: `case not locked or its lock is broken: ${mine.filter((c) => !locked.includes(c)).map((c) => c.id).join(', ')}` }
  const lockOf = (c) => JSON.parse(readFileSync(join(c.dir, LOCK_FILE), 'utf8')).sha256
  const missing = locked.filter((c) => !pass.has(`${c.id} ${lockOf(c)} ${hash}`))
  if (missing.length) return { hash, why: `no passing result on hash ${hash}: ${missing.map((c) => c.id).join(', ')}` }
  return { hash, why: null }
}

export function main(argv, { root = repoRoot(), log = console.log, error = console.error } = {}) {
  const o = options(argv)
  const strict = o.strict === true
  const cases = findCases(root)
    .map((d) => loadCase(root, d).case)
    .filter(Boolean)
  const pass = passes(root)
  const items = instructions(root)
  let missing = 0
  for (const item of items) {
    const { hash, why } = checkInstruction(root, item, cases, pass)
    if (why) {
      missing++
      ;(strict ? error : log)(`eval:approved: ${item.kind} ${item.id} (${hash}): ${why}`)
    } else log(`eval:approved: ${item.kind} ${item.id} (${hash}): approved`)
  }
  const summary = `eval:approved: ${items.length - missing} of ${items.length} instruction(s) approved`
  if (!missing) {
    log(summary)
    return 0
  }
  if (strict) {
    error(`${summary}. Only approved instructions may be used: evals/eval-loop.md.`)
    return 1
  }
  log(`${summary}. Report only: --strict is off until every instruction is approved (decision 0022).`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
