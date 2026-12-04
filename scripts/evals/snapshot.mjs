// The snapshot an eval run works in: a copy of the repository at a ref (git archive) or of a folder,
// with no git history and without the files that would tell the agent the answer (LEAKS).
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, cpSync, existsSync, globSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync } from 'node:fs'
import { dirname, join, posix, relative, sep } from 'node:path'
import { hashContent } from '../check-lock.mjs'

/**
 * Never in a snapshot: the cases and results of the evals themselves, the evidence of past work
 * (reviews, ledgers, retrospectives and metrics name the findings a case may expect), and the specs
 * (openspec/ describes what an instruction should do: a run that reads it needs no instruction).
 */
export const LEAKS = [
  'evals',
  'openspec',
  'docs/milestones',
  'docs/features/*/reviews',
  'docs/features/*/ledger.jsonl',
  'docs/architecture-reviews',
  'tests/evidence'
]

/** Folders that are never hashed and never copied from a folder source. */
const SKIP = new Set(['.git', 'node_modules'])

const toPosix = (p) => p.split(sep).join(posix.sep)

/** The full commit id of a ref, or null. */
export function resolveRef(root, ref) {
  const r = spawnSync('git', ['rev-parse', '--verify', `${ref}^{commit}`], { cwd: root, encoding: 'utf8' })
  return r.status === 0 ? r.stdout.trim() : null
}

/** Writes the tree of a commit into dest. Throws on failure. */
function exportRef(root, sha, dest) {
  // A private index, so the repository's own index and working tree never change. No tar: the tar
  // on PATH may be GNU tar from Git for Windows, which misreads drive paths.
  const env = { ...process.env, GIT_INDEX_FILE: `${dest}.index` }
  const steps = [
    ['read-tree', sha],
    ['checkout-index', '--all', '--force', `--prefix=${toPosix(dest)}/`]
  ]
  try {
    for (const args of steps) {
      const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', env })
      if (r.status !== 0) throw new Error(`git ${args[0]} ${sha} failed: ${r.stderr}`)
    }
  } finally {
    rmSync(`${dest}.index`, { force: true })
  }
}

/** Copies a folder into dest, without .git and node_modules. */
function exportDir(from, dest) {
  const keep = (src) => {
    const rel = toPosix(relative(from, src))
    return !rel.split('/').some((part) => SKIP.has(part)) && !/^(\.claude\/worktrees|\.claude\/settings\.local\.json|out|test-results)(\/|$)/.test(rel)
  }
  for (const f of readdirSync(from)) if (!SKIP.has(f)) cpSync(join(from, f), join(dest, f), { recursive: true, filter: keep })
}

/** Removes each path or glob from the snapshot. Returns the removed paths. */
export function removePaths(dest, patterns) {
  const removed = []
  for (const p of patterns) {
    const hits = p.includes('*') ? globSync(p, { cwd: dest }).map(toPosix) : existsSync(join(dest, p)) ? [p] : []
    for (const h of hits) {
      rmSync(join(dest, h), { recursive: true, force: true })
      removed.push(h)
    }
  }
  return removed.sort()
}

/**
 * Makes the snapshot of one run.
 * source: { ref, sha } (git archive of the commit) or { dir } (a folder copy, for uncommitted node edits).
 * Returns { dir, removed }.
 */
export function makeSnapshot({ root, source, dest, kase }) {
  rmSync(dest, { recursive: true, force: true })
  mkdirSync(dest, { recursive: true })
  if (source.dir) exportDir(source.dir, dest)
  else exportRef(root, source.sha, dest)
  const removed = removePaths(dest, [...LEAKS, ...(kase.remove ?? [])])
  for (const [to, from] of Object.entries(kase.files ?? {})) {
    mkdirSync(dirname(join(dest, to)), { recursive: true })
    copyFileSync(join(kase.dir, from), join(dest, to))
  }
  const modules = join(root, 'node_modules')
  if (kase.node_modules !== false && existsSync(modules)) symlinkSync(modules, join(dest, 'node_modules'), 'junction')
  return { dir: dest, removed }
}

/** sha256 of each file of a folder, by posix path. Skips .git and node_modules. */
export function manifest(dir) {
  const out = new Map()
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      if (SKIP.has(f)) continue
      const p = join(d, f)
      const s = statSync(p)
      if (s.isDirectory()) walk(p)
      else out.set(toPosix(relative(dir, p)), createHash('sha256').update(readFileSync(p)).digest('hex'))
    }
  }
  walk(dir)
  return out
}

/** The files a run added, changed and deleted. */
export function diff(before, after) {
  const added = [...after.keys()].filter((p) => !before.has(p)).sort()
  const deleted = [...before.keys()].filter((p) => !after.has(p)).sort()
  const changed = [...after.keys()].filter((p) => before.has(p) && before.get(p) !== after.get(p)).sort()
  return { added, changed, deleted }
}

/**
 * sha256 of one file of the snapshot (the first 12 hex), or null when it is missing. CRLF reads as LF,
 * so a Windows checkout and a Linux one give the same hash (eval:approved compares them).
 */
export function fileHash(dir, path) {
  const p = join(dir, path)
  return existsSync(p) ? hashContent(readFileSync(p)).slice(0, 12) : null
}
