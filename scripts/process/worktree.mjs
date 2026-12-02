// worktree:check refuses a checkout of a branch that another worktree holds (CLAUDE.md).
//
//   worktree:check <branch>
//
// Exit 0 when no other worktree holds the branch, 2 when one does.
import { resolve } from 'node:path'
import { git, isMain, options } from './md.mjs'

/** Parses `git worktree list --porcelain` into [{ path, branch }]. */
export function parseWorktrees(text) {
  const out = []
  let cur = null
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    if (line.startsWith('worktree ')) {
      cur = { path: line.slice(9), branch: null }
      out.push(cur)
    } else if (cur && line.startsWith('branch ')) cur.branch = line.slice(7).replace(/^refs\/heads\//, '')
  }
  return out
}

const same = (a, b) => resolve(a).toLowerCase() === resolve(b).toLowerCase()

/** The worktree other than `here` that holds `branch`, or null. */
export function holder(worktrees, branch, here) {
  return worktrees.find((w) => w.branch === branch.replace(/^refs\/heads\//, '') && !same(w.path, here)) ?? null
}

export function main(argv, runGit = git) {
  const o = options(argv)
  const branch = o._[0]
  if (!branch) {
    console.error('worktree:check: a branch name is required')
    return 1
  }
  const list = runGit(['worktree', 'list', '--porcelain'], process.cwd())
  if (list.status !== 0) {
    console.error(`worktree:check: ${list.stderr.trim()}`)
    return 1
  }
  const h = holder(parseWorktrees(list.stdout), branch, process.cwd())
  if (h) {
    console.error(`worktree:check: ${branch} is held by the worktree ${h.path}. Use your own branch.`)
    return 2
  }
  console.log(`worktree:check: ${branch} is free`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
