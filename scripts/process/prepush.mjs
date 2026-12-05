// process:prepush runs the local gates in one command, cheapest first, and stops at the first failure.
//
//   process:prepush [--base origin/release/<id>] [--print]
//
// It is the cheap inner loop before a PR (BUILD-3): a failure here costs no reviewer run.
import { repoRoot } from './lib.mjs'
import { isMain, options, run } from './md.mjs'

export function steps(base) {
  const list = [
    ['npm', ['run', '-s', 'typecheck']],
    ['npm', ['run', '-s', 'lint']],
    ['npm', ['run', '-s', 'architecture']],
    ['npm', ['run', '-s', 'process:check']],
    // Test first for instructions: a new skill, agent or node comes after its locked cases and red run.
    ['npm', ['run', '-s', 'eval:first', ...(base ? ['--', '--base', base] : [])]],
    // A claim never leaves a claims list silently: it stays with a dropped reason (decision 0023).
    ['npm', ['run', '-s', 'eval:claims', ...(base ? ['--', '--base', base] : [])]],
    // Only evaluated instructions are approved (decisions 0022 and 0023). It reports until every instruction is
    // approved; then one commit adds '--', '--strict' here.
    ['npm', ['run', '-s', 'eval:approved']],
    ['npm', ['test', '--', '--reporter=dot']]
  ]
  if (base) list.push(['npm', ['run', '-s', 'lock', '--', '--base', base]])
  return list
}

export function main(argv, runner = run) {
  const o = options(argv)
  const base = typeof o.base === 'string' ? o.base : null
  const list = steps(base)
  if (o.print) {
    for (const [c, a] of list) console.log(`${c} ${a.join(' ')}`)
    return 0
  }
  for (const [c, a] of list) {
    console.log(`prepush: ${c} ${a.join(' ')}`)
    const r = runner(c, a, { cwd: repoRoot(), stdio: 'inherit' })
    if (r.status !== 0) {
      console.error(`prepush: failed at ${c} ${a.join(' ')}`)
      return 1
    }
  }
  console.log(`prepush: passed${base ? '' : ' (no lock check: pass --base origin/release/<id>)'}`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
