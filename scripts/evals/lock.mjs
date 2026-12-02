// eval:lock: locks an eval case, so the fixer of a node cannot weaken the case that judges it.
//
//   eval:lock -- <case id> ...        lock each case: write <case folder>/lock.json
//   eval:lock                         check every locked case: its files match its lock
//   eval:lock -- --since <commit>     also fail when a file under evals/cases or scripts/evals changed
//                                     since that commit (the lock commit of a review), committed or not
//
// The lock covers every file of the case folder but lock.json: case.json, the prompt file and the
// fixtures. Hash rule as in tests/locks.json: each CRLF turns into LF first. One lock per case
// folder, so parallel reviews do not edit one shared file. The hash alone does not stop a fixer
// who rewrites it; `--since` does, with git. A locked case changes only on the user's approval.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, posix, relative, sep } from 'node:path'
import { hashContent } from '../check-lock.mjs'
import { CASES_DIR, findCases } from './case.mjs'
import { repoRoot } from '../process/lib.mjs'
import { git, isMain, options } from '../process/md.mjs'

export const LOCK_FILE = 'lock.json'
/** What a fixer must not change after the lock commit. */
export const GUARDED = [CASES_DIR, 'scripts/evals']

const toPosix = (p) => p.split(sep).join(posix.sep)

/** The hash of each file of a case folder, lock.json excepted, by path in the folder. */
export function caseFiles(dir) {
  const out = {}
  const walk = (d) => {
    for (const f of readdirSync(d).sort()) {
      const p = join(d, f)
      if (statSync(p).isDirectory()) walk(p)
      else if (toPosix(relative(dir, p)) !== LOCK_FILE) out[toPosix(relative(dir, p))] = hashContent(readFileSync(p))
    }
  }
  walk(dir)
  return out
}

/** One hash for the whole folder: over the sorted paths and their hashes. */
export const caseHash = (files) =>
  createHash('sha256').update(Object.keys(files).sort().map((p) => `${p}\0${files[p]}\n`).join('')).digest('hex')

export function lockCase(dir) {
  const files = caseFiles(dir)
  const lock = { sha256: caseHash(files), files }
  writeFileSync(join(dir, LOCK_FILE), `${JSON.stringify(lock, null, 2)}\n`)
  return lock
}

/** Null when the case has no lock or matches it; else what changed. */
export function checkCase(dir) {
  const path = join(dir, LOCK_FILE)
  if (!existsSync(path)) return null
  let lock
  try {
    lock = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return 'lock.json is not valid JSON'
  }
  const files = caseFiles(dir)
  const changed = [...new Set([...Object.keys(files), ...Object.keys(lock.files ?? {})])].filter((p) => files[p] !== lock.files?.[p]).sort()
  if (changed.length) return `changed since its lock: ${changed.join(', ')}`
  if (caseHash(files) !== lock.sha256) return 'lock.json sha256 does not match its files'
  return null
}

/** Files under the guarded paths that differ from a commit: committed, staged, unstaged or new. */
export function changedSince(root, commit) {
  const ok = git(['rev-parse', '--verify', '--quiet', `${commit}^{commit}`], root)
  if (ok.status !== 0) return { error: `${commit} is not a commit` }
  const tracked = git(['diff', '--name-only', commit, '--', ...GUARDED], root).stdout
  const fresh = git(['ls-files', '--others', '--exclude-standard', '--', ...GUARDED], root).stdout
  return { files: [...new Set(`${tracked}\n${fresh}`.split(/\r?\n/).filter(Boolean))].sort() }
}

const caseId = (root, dir) => toPosix(relative(join(root, CASES_DIR), dir))

export function main(argv, { root = repoRoot(), log = console.log, error = console.error } = {}) {
  const o = options(argv)
  const dirs = findCases(root)
  if (o._.length) {
    for (const id of o._) {
      const dir = dirs.find((d) => caseId(root, d) === id)
      if (!dir) {
        error(`eval:lock: no case ${id}`)
        return 2
      }
      log(`eval:lock: locked ${id} (${lockCase(dir).sha256.slice(0, 12)})`)
    }
    return 0
  }
  const errors = dirs.map((d) => [caseId(root, d), checkCase(d)]).filter(([, e]) => e).map(([id, e]) => `${id}: ${e}`)
  if (typeof o.since === 'string') {
    const r = changedSince(root, o.since)
    if (r.error) errors.push(r.error)
    else errors.push(...r.files.map((f) => `${f}: changed since the lock commit ${o.since.slice(0, 12)}`))
  }
  for (const e of errors) error(`eval:lock: ${e}`)
  if (!errors.length) log(`eval:lock: ${dirs.filter((d) => existsSync(join(d, LOCK_FILE))).length} locked case(s) hold`)
  return errors.length ? 1 : 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
