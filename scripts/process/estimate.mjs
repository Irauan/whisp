// process:estimate forecasts the agent runs of a milestone. It informs the brief; it never stops work.
//
//   estimate --stories <n> [--no-tests <n>] [--ledger <file>]...
//
// Linear runs come from the `runs` of each node in docs/process/process.json. Loop runs come from
// the mean FAIL verdicts per story in past ledgers. Without a ledger, one rework per story is assumed.
import { loadProcess, repoRoot } from './lib.mjs'
import { readLedger } from './ledger.mjs'

export function estimate(graph, { stories, noTests = 0, ledgers = [] }) {
  const node = (id) => graph.nodes.find((n) => n.id === id)?.runs ?? 0
  const perStory = graph.nodes.filter((n) => n.kind === 'per-story' && !n.when).reduce((t, n) => t + n.runs, 0)
  // Conditional linear nodes are alternatives, such as the mockup or the prototype: count the largest.
  const linearNodes = graph.nodes.filter((n) => n.kind === 'linear')
  const linear = linearNodes.filter((n) => !n.when).reduce((t, n) => t + n.runs, 0) + Math.max(0, ...linearNodes.filter((n) => n.when).map((n) => n.runs))
  const storyRuns = stories * perStory - noTests * node('tests')

  const entries = ledgers.flatMap((f) => readLedger(f))
  const pastStories = new Set(entries.filter((e) => e.story).map((e) => e.story)).size
  const loops = {}
  for (const l of graph.loops.filter((x) => ['A', 'C', 'E'].includes(x.id))) {
    const fails = entries.filter((e) => e.loop === l.id && e.verdict === 'FAIL').length
    const perUnit = l.id === 'C' ? (pastStories ? fails / pastStories : 1) : ledgers.length ? fails / ledgers.length : 1
    const units = l.id === 'C' ? stories : 1
    // A FAIL in the rework loop costs a builder run and a reviewer run. A FAIL elsewhere costs one run.
    const cost = l.id === 'C' ? 2 : 1
    loops[l.id] = Math.round(perUnit * units * cost * 10) / 10
  }
  const loopRuns = Object.values(loops).reduce((t, n) => t + n, 0)
  return { stories, storyRuns, linear, loops, total: Math.ceil(storyRuns + linear + loopRuns), source: ledgers.length ? `${ledgers.length} ledger(s)` : 'default: one rework per story' }
}

export function main(argv, root = repoRoot()) {
  const at = (k) => argv.indexOf(k)
  const stories = Number(argv[at('--stories') + 1])
  if (at('--stories') < 0 || !Number.isInteger(stories) || stories < 1) {
    console.error('estimate: --stories <n> is required')
    return 1
  }
  const noTests = at('--no-tests') >= 0 ? Number(argv[at('--no-tests') + 1]) : 0
  const ledgers = argv.flatMap((a, i) => (a === '--ledger' ? [argv[i + 1]] : []))
  const r = estimate(loadProcess(root), { stories, noTests, ledgers })
  console.log(`stories: ${r.stories} -> ${r.storyRuns} runs`)
  console.log(`linear nodes: ${r.linear} runs`)
  for (const [id, n] of Object.entries(r.loops)) console.log(`loop ${id}: ${n} runs expected`)
  console.log(`forecast: ${r.total} runs (${r.source})`)
  return 0
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll('\\', '/').split('/').pop())) {
  process.exit(main(process.argv.slice(2)))
}
