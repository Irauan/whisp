// eval:first: test first for instructions. Each skill, agent or node that is new since the base needs a
// locked case whose subject it is, a lock commit before the commit that adds it, and a red run on that
// lock commit in evals/results (evals/review.md, steps 4 and 5). Rules of CLAUDE.md are not checked:
// a new rule is a few lines in a file that already exists.
//
//   npm run eval:first [-- --base <ref>]
//
//   --base  the commit to compare with (default: the merge base of HEAD and origin/main, else main).
//
// Exit 0 when every new instruction came test first, 1 when one did not, 2 on a usage error.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, posix, relative, sep } from 'node:path'
import { findCases, loadCase, subjectOf } from './case.mjs'
import { checkCase, LOCK_FILE } from './lock.mjs'
import { repoRoot } from '../process/lib.mjs'
import { isMain, options } from '../process/md.mjs'

const RESULTS_DIR = 'evals/results'
const toPosix = (p) => p.split(sep).join(posix.sep)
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

/** The red runs on disk: commit sha → ids of the cases that did not pass on it. */
function redRuns(root) {
  const dir = join(root, RESULTS_DIR)
  const reds = new Map()
  if (!existsSync(dir)) return reds
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    try {
      const r = JSON.parse(readFileSync(join(dir, f), 'utf8'))
      if (!r.source?.sha) continue
      const ids = reds.get(r.source.sha) ?? new Set()
      for (const c of r.cases ?? []) if (c.status !== 'pass') ids.add(c.id)
      reds.set(r.source.sha, ids)
    } catch {
      // A result that does not parse is no evidence.
    }
  }
  return reds
}

/** Why a new subject did not come test first, or null. */
export function checkSubject(root, base, subject, reds) {
  const cases = findCases(root)
    .map((d) => loadCase(root, d).case)
    .filter((c) => c && subjectOf(c)?.kind === subject.kind && subjectOf(c)?.id === subject.id)
  if (!cases.length) return 'no case: write its cases with /node-review before the instruction'
  const locked = cases.filter((c) => existsSync(join(c.dir, LOCK_FILE)) && !checkCase(c.dir))
  if (!locked.length) return 'no locked case: lock its cases (npm run eval:lock) and commit them first'
  // The first commit since the base that adds the subject; none while it is not committed.
  const added = lines(git(['log', '--format=%H', '--diff-filter=A', `${base}..HEAD`, '--', subject.file], root).stdout).at(-1) ?? null
  let committed = false
  let ahead = false
  for (const c of locked) {
    const lockPath = toPosix(relative(root, join(c.dir, LOCK_FILE)))
    for (const commit of lines(git(['log', '--format=%H', '--', lockPath], root).stdout)) {
      committed = true
      if (added && (commit === added || git(['merge-base', '--is-ancestor', commit, added], root).status !== 0)) continue
      ahead = true
      if (reds.get(commit)?.has(c.id)) return null
    }
  }
  if (!committed) return 'commit the locked cases first: the lock commit comes before the instruction'
  if (!ahead) return `its file came before or with its lock (${added.slice(0, 12)})`
  return `no red run on its lock commit in ${RESULTS_DIR}: npm run eval -- <case> --ref <lock commit> --label red`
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
    const why = checkSubject(root, base.sha, s, reds)
    if (why) {
      failed++
      error(`eval:first: ${s.kind} ${s.id} (${s.file}): ${why}`)
    } else log(`eval:first: ${s.kind} ${s.id}: test first`)
  }
  if (failed) error(`eval:first: ${failed} new instruction(s) without a test first. Write the cases first: /node-review, evals/review.md.`)
  return failed ? 1 : 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
