// sync:check proves that a sync commit holds the tree of its source (SYNC-2).
//
//   sync:check --source <ref> [--target HEAD] [--paths a,b] [--root <folder>]
//
// Exit 0 when `git diff source target` is empty for the paths, 2 when files differ.
import { repoRoot } from './lib.mjs'
import { git, isMain, options } from './md.mjs'

export function main(argv, runGit = git) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  if (typeof o.source !== 'string') {
    console.error('sync:check: --source <ref> is required')
    return 1
  }
  const target = typeof o.target === 'string' ? o.target : 'HEAD'
  const paths = typeof o.paths === 'string' ? o.paths.split(',') : []
  const d = runGit(['diff', '--name-only', o.source, target, '--', ...paths], root)
  if (d.status !== 0) {
    console.error(`sync:check: ${d.stderr.trim()}`)
    return 1
  }
  const files = d.stdout.split(/\r?\n/).filter(Boolean)
  if (files.length) {
    console.error(`sync:check: ${target} differs from ${o.source} in ${files.length} file(s):`)
    for (const f of files.slice(0, 50)) console.error(`  ${f}`)
    return 2
  }
  console.log(`sync:check: ${target} holds the tree of ${o.source}${paths.length ? ` for ${paths.join(', ')}` : ''}`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
