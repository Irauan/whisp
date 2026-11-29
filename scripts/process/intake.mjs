// process:intake loads the true state before a brief (node intake).
//
//   process:intake [--no-fetch] [--root <folder>]
//
// 1. Fetches, then checks that the branch contains the latest origin/main. If not: exit 1 (INT-1).
// 2. Lists the milestones and their states (process:milestones).
// 3. Lists what to carry (INT-2, INT-5): open backlog items, open decisions, loops that stopped.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readBacklog } from './backlog.mjs'
import { checkDecisions } from './decisions-check.mjs'
import { loopStatus, readLedger } from './ledger.mjs'
import { loadProcess, repoRoot } from './lib.mjs'
import { git, isMain, options } from './md.mjs'
import { collect, evaluate } from './milestones.mjs'

/** Open decisions: records whose Status starts with "open". */
export function openDecisions(root) {
  const dir = join(root, 'docs/decisions')
  if (!existsSync(dir)) return []
  const files = readdirSync(dir).filter((f) => f.endsWith('.md')).map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') }))
  return checkDecisions(files).warnings.filter((w) => w.endsWith('open, the user decides')).map((w) => w.split(':')[0])
}

/** Loops that reached a cap in any milestone ledger, with no resume after. */
export function stoppedLoops(root, graph) {
  const dir = join(root, 'docs/milestones')
  if (!existsSync(dir)) return []
  const out = []
  for (const id of readdirSync(dir)) {
    const f = join(dir, id, 'ledger.jsonl')
    if (!existsSync(f)) continue
    for (const r of loopStatus(graph, readLedger(f))) if (r.stop) out.push(`${id}: loop ${r.loop}, story ${r.story}`)
  }
  return out
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const graph = loadProcess(root)
  let code = 0
  if (!o['no-fetch']) git(['fetch', '-q', 'origin'], root)
  const branch = git(['branch', '--show-current'], root).stdout.trim()
  const fresh = git(['merge-base', '--is-ancestor', 'origin/main', 'HEAD'], root).status === 0
  if (fresh) console.log(`intake: ${branch} contains the latest origin/main`)
  else {
    console.error(`intake: ${branch} does not contain the latest origin/main. Start the brief from an up-to-date main (INT-1).`)
    code = 1
  }

  const ms = evaluate(collect(root, !o['no-fetch']), graph.milestones)
  console.log('\nMilestones:')
  for (const r of ms.rows) console.log(`  ${r.id.padEnd(24)} ${r.state ?? '?'}`)
  for (const e of ms.errors) console.log(`  ! ${e}`)

  const open = readBacklog(root).filter((i) => i.status === 'open')
  console.log(`\nOpen backlog items (${open.length}). Take the ones this milestone handles: npm run backlog -- take <id> --milestone <id>`)
  for (const i of open) console.log(`  ${i.id.padEnd(6)} ${i.text}`)

  const decisions = openDecisions(root)
  const stops = stoppedLoops(root, graph)
  console.log(`\nOpen decisions: ${decisions.length ? decisions.join(', ') : 'none'}`)
  console.log(`Stopped loops: ${stops.length ? stops.join('; ') : 'none'}`)
  console.log('Each becomes a backlog item or a decision in the brief (INT-5).')
  console.log('\nNext: probe each tool assumption (INT-4).')
  return code
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
