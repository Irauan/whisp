// eval:claims: the claims lists of the instructions (decision 0023). Each instruction has at most one list,
// evals/claim-lists/<kind>/<id>.json: { subject: { kind, id }, claims: [{ id, says, dropped? }] }. The user
// states every claim. A claim never leaves a list: to drop it, it stays with a non-empty dropped reason.
// This check fails on a list that is not well formed, and on a claim or a list that is on the base and
// gone now. It reports a claim whose says changed, without failing: the user reads it in the PR.
//
//   npm run eval:claims [-- --base <ref>]
//
//   --base  the commit to compare with (default: the merge base of HEAD and origin/main, else main).
//
// Exit 0 when every list is well formed and keeps its claims, 1 when one does not, 2 on a usage error.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { baseOf } from './first.mjs'
import { repoRoot } from '../process/lib.mjs'
import { isMain, options } from '../process/md.mjs'

export const LISTS_DIR = 'evals/claim-lists'
const KINDS = ['node', 'skill', 'agent', 'rule']

/** The path of the claims list of an instruction: CLAUDE.md is rule/CLAUDE.md.json. */
export const listFile = (item) => `${LISTS_DIR}/${item.kind}/${item.id}.json`

/** Parse a list's text: { list } or { error }. */
export function parseList(text) {
  try {
    const list = JSON.parse(text)
    return list && typeof list === 'object' && Array.isArray(list.claims) ? { list } : { error: 'has no claims array' }
  } catch {
    return { error: 'does not parse' }
  }
}

/** The claims lists on disk: [{ file, kind, id, text }]. */
function listsOnDisk(root) {
  const out = []
  const dir = join(root, LISTS_DIR)
  if (!existsSync(dir)) return out
  for (const kind of readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
    for (const f of readdirSync(join(dir, kind)).filter((x) => x.endsWith('.json')).sort()) {
      out.push({ file: `${LISTS_DIR}/${kind}/${f}`, kind, id: f.slice(0, -5), text: readFileSync(join(dir, kind, f), 'utf8') })
    }
  }
  return out
}

/** The problems of one list, each a line without the file name. */
export function checkList(kind, id, text) {
  const { list, error } = parseList(text)
  if (error) return [error]
  const problems = []
  if (!KINDS.includes(kind)) problems.push(`unknown kind ${kind}`)
  const s = list.subject ?? {}
  if (s.kind !== kind || s.id !== id) problems.push(`the subject is ${s.kind} ${s.id}, the path says ${kind} ${id}`)
  const seen = new Set()
  list.claims.forEach((c, i) => {
    const blank = (v) => typeof v !== 'string' || !v.trim()
    if (blank(c?.id)) return problems.push(`claim ${i + 1} has no id`)
    if (seen.has(c.id)) problems.push(`claim ${c.id} is listed twice`)
    seen.add(c.id)
    if (blank(c.says)) problems.push(`claim ${c.id} has no says`)
    if ('dropped' in c && blank(c.dropped)) problems.push(`claim ${c.id} is dropped without a reason`)
  })
  return problems
}

const git = (args, root) => spawnSync('git', args, { cwd: root, encoding: 'utf8' })

/** The lists at the base: Map file -> text. */
function listsAt(root, base) {
  const out = new Map()
  const files = String(git(['ls-tree', '-r', '--name-only', base, '--', LISTS_DIR], root).stdout ?? '').split(/\r?\n/).filter((f) => f.endsWith('.json'))
  for (const f of files) out.set(f, git(['show', `${base}:${f}`], root).stdout ?? '')
  return out
}

/** Compare each base list with the current one: { problems, notes }, each a line with the file name. */
export function compareWithBase(root, base) {
  const problems = []
  const notes = []
  const now = new Map(listsOnDisk(root).map((l) => [l.file, parseList(l.text).list]))
  for (const [file, text] of listsAt(root, base)) {
    const was = parseList(text).list
    if (!was) continue
    if (!now.has(file)) {
      problems.push(`${file}: the list was deleted`)
      continue
    }
    const current = now.get(file)
    if (!current) continue
    const byId = new Map(current.claims.filter((c) => c?.id).map((c) => [c.id, c]))
    for (const c of was.claims.filter((x) => x?.id)) {
      const kept = byId.get(c.id)
      if (!kept) problems.push(`${file}: claim ${c.id} was deleted: keep it with a dropped reason`)
      else if (typeof c.says === 'string' && kept.says !== c.says) notes.push(`${file}: claim ${c.id} was reworded: "${c.says}" -> "${kept.says}"`)
    }
  }
  return { problems, notes }
}

export function main(argv, { root = repoRoot(), log = console.log, error = console.error } = {}) {
  const o = options(argv)
  const base = baseOf(root, typeof o.base === 'string' ? o.base : undefined)
  if (base.error) {
    error(`eval:claims: ${base.error}`)
    return 2
  }
  const lists = listsOnDisk(root)
  const problems = lists.flatMap((l) => checkList(l.kind, l.id, l.text).map((p) => `${l.file}: ${p}`))
  const compared = compareWithBase(root, base.sha)
  problems.push(...compared.problems)
  for (const n of compared.notes) log(`eval:claims: ${n}`)
  for (const p of problems) error(`eval:claims: ${p}`)
  if (problems.length) {
    error(`eval:claims: ${problems.length} problem(s) in ${lists.length} claims list(s). A claim is dropped with a reason, never deleted (decision 0023).`)
    return 1
  }
  log(`eval:claims: ${lists.length} claims list(s) checked`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
