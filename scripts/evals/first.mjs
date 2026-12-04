// eval:first: test first for instructions. Each skill, agent or node that is new since the base needs a
// locked case whose subject it is, and a red run of that locked case made while the instruction did not
// exist yet (evals/eval-loop.md, steps 4 and 5). The evidence is the content of evals/results: the lock
// hash of the case and the hash of the subject (null when missing) that each result records. It does
// not depend on commits, so a squash or a rebase keeps it. Rules of CLAUDE.md are not checked: a new
// rule is a few lines in a file that already exists.
//
//   npm run eval:first [-- --base <ref>]
//
//   --base  the commit to compare with (default: the merge base of HEAD and origin/main, else main).
//
// Exit 0 when every new instruction came test first, 1 when one did not, 2 on a usage error.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { findCases, loadCase, subjectOf } from './case.mjs'
import { checkCase, LOCK_FILE } from './lock.mjs'
import { repoRoot } from '../process/lib.mjs'
import { isMain, options } from '../process/md.mjs'

const RESULTS_DIR = 'evals/results'
const git = (args, root) => spawnSync('git', args, { cwd: root, encoding: 'utf8' })
const lines = (text) => String(text ?? '').split(/\r?\n/).filter(Boolean)
const sha = (root, ref) => {
  const r = git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], root)
  return r.status === 0 ? r.stdout.trim() : null
}

/** The base: --base, else the merge base of HEAD with origin/main, else with main. */
export function baseOf(root, given) {
  if (given) return sha(root, given) ? { sha: sha(root, given) } : { error: `${given} is not a commit` }
  for (const ref of ['origin/main', 'main']) {
    const r = git(['merge-base', 'HEAD', ref], root)
    if (r.status === 0) return { sha: r.stdout.trim() }
  }
  return { error: 'no base: pass --base <ref>' }
}

/** Skills, agents and nodes whose file is new since the base: committed, staged, unstaged or untracked. */
export function newSubjects(root, base) {
  const added = [
    ...lines(git(['diff', '--name-only', '--no-renames', '--diff-filter=A', base], root).stdout),
    ...lines(git(['ls-files', '--others', '--exclude-standard'], root).stdout)
  ]
  const pj = join(root, 'docs/process/process.json')
  const nodes = existsSync(pj) ? (JSON.parse(readFileSync(pj, 'utf8')).nodes ?? []) : []
  const out = []
  for (const file of [...new Set(added)].sort()) {
    let m
    if ((m = /^\.claude\/skills\/([^/]+)\/SKILL\.md$/.exec(file))) out.push({ kind: 'skill', id: m[1], file })
    else if ((m = /^\.claude\/agents\/([^/]+)\.md$/.exec(file))) out.push({ kind: 'agent', id: m[1], file })
    else if ((m = /^docs\/process\/(nodes\/[^/]+\.md)$/.exec(file))) out.push({ kind: 'node', id: nodes.find((n) => n.file === m[1])?.id ?? m[1].slice(6, -3), file })
  }
  const order = { skill: 0, agent: 1, node: 2 }
  return out.sort((a, b) => order[a.kind] - order[b.kind] || a.id.localeCompare(b.id))
}

/** A run that shows the subject missing: it did not pass, and failed on its checks or on the missing file. */
const isRed = (r) => !r.pass && r.versions?.subject == null && (!r.error || /is missing/.test(r.error))

/** The red runs on disk: "<case id> <lock hash>" of each case that ran red before its subject existed. */
function redRuns(root) {
  const dir = join(root, RESULTS_DIR)
  const reds = new Set()
  if (!existsSync(dir)) return reds
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    try {
      for (const c of JSON.parse(readFileSync(join(dir, f), 'utf8')).cases ?? []) if (c.lock && (c.runs ?? []).some(isRed)) reds.add(`${c.id} ${c.lock}`)
    } catch {
      // A result that does not parse is no evidence.
    }
  }
  return reds
}

/** Why a new subject did not come test first, or null. */
export function checkSubject(root, subject, reds) {
  const cases = findCases(root)
    .map((d) => loadCase(root, d).case)
    .filter((c) => c && subjectOf(c)?.kind === subject.kind && subjectOf(c)?.id === subject.id)
  if (!cases.length) return 'no case: write its cases with /new-instruction before the instruction'
  const locked = cases.filter((c) => existsSync(join(c.dir, LOCK_FILE)) && !checkCase(c.dir))
  if (!locked.length) return 'no locked case: lock its cases (npm run eval:lock) and commit them first'
  const lockOf = (c) => JSON.parse(readFileSync(join(c.dir, LOCK_FILE), 'utf8')).sha256
  if (locked.some((c) => reds.has(`${c.id} ${lockOf(c)}`))) return null
  return `no red run of its locked case before it existed, in ${RESULTS_DIR}: npm run eval -- <case> --ref <lock commit> --label red`
}

export function main(argv, { root = repoRoot(), log = console.log, error = console.error } = {}) {
  const o = options(argv)
  const base = baseOf(root, typeof o.base === 'string' ? o.base : null)
  if (base.error) {
    error(`eval:first: ${base.error}`)
    return 2
  }
  const subjects = newSubjects(root, base.sha)
  if (!subjects.length) {
    log(`eval:first: no new skill, agent or node since ${base.sha.slice(0, 12)}`)
    return 0
  }
  const reds = redRuns(root)
  let failed = 0
  for (const s of subjects) {
    const why = checkSubject(root, s, reds)
    if (why) {
      failed++
      error(`eval:first: ${s.kind} ${s.id} (${s.file}): ${why}`)
    } else log(`eval:first: ${s.kind} ${s.id}: test first`)
  }
  if (failed) error(`eval:first: ${failed} new instruction(s) without a test first. Write the cases first: /new-instruction, evals/eval-loop.md.`)
  return failed ? 1 : 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
