// process:regression runs the full acceptance suite on a milestone branch and turns each failing
// test into a backlog story (REG-1, REG-2). It needs no agent and signs nothing.
//
//   process:regression --milestone <id> [--report <playwright.json>] [--root <folder>]
//
// Run it in a clean worktree on the head of milestone/<id>. Exit 0 when the suite passes, 2 when
// it fails (the stories are added), 1 when it could not run.
import { readFileSync } from 'node:fs'
import { main as backlog, readBacklog } from './backlog.mjs'
import { repoRoot } from './lib.mjs'
import { git, isMain, options, run } from './md.mjs'
import { results } from './tests-red.mjs'

export function failures(report) {
  return results(report).filter((t) => t.status !== 'passed' && t.status !== 'skipped')
}

export function main(argv, runner = run) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  if (typeof o.milestone !== 'string') {
    console.error('process:regression: --milestone <id> is required')
    return 1
  }
  let report
  if (typeof o.report === 'string') report = JSON.parse(readFileSync(o.report, 'utf8'))
  else {
    const r = runner('npx', ['playwright', 'test', '--reporter=json'], { cwd: root, shell: process.platform === 'win32', maxBuffer: 256 * 1024 * 1024 })
    try {
      report = JSON.parse(r.stdout)
    } catch {
      console.error(`process:regression: no JSON report.\n${r.stderr.slice(0, 2000)}`)
      return 1
    }
  }
  const failed = failures(report)
  const sha = git(['rev-parse', '--short', 'HEAD'], root).stdout.trim() || 'unknown'
  if (failed.length === 0) {
    console.log(`process:regression: the full suite passes on milestone/${o.milestone} at ${sha}`)
    return 0
  }
  const known = new Set(readBacklog(root).filter((i) => !['done', 'released', 'dropped'].includes(i.status)).map((i) => i.text))
  const top = Math.min(0, ...readBacklog(root).filter((i) => i.milestone === o.milestone && Number.isInteger(i.priority)).map((i) => i.priority)) - 1
  for (const t of failed) {
    const text = `Regression: ${t.title}`
    if (known.has(text)) continue
    backlog(['add', '--story', '--text', text, '--source', `process:regression at ${sha}`, '--milestone', o.milestone, '--spec', 'docs/process/nodes/regression.md', '--priority', String(top)], root)
  }
  console.error(`process:regression: ${failed.length} failing test(s) on milestone/${o.milestone}; stories added at priority ${top}`)
  return 2
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
