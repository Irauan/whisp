// process:intake loads the true state before a brief (node intake).
//
//   process:intake [--no-fetch] [--root <folder>]
//
// 1. Fetches, then compares the branch with its upstream. Behind means stale: exit 1.
// 2. Lists the milestones and their states (process:milestones).
// 3. Lists the open items of the last retrospective, to carry into the brief.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadProcess, repoRoot } from './lib.mjs'
import { bullets, git, isMain, options, sections } from './md.mjs'
import { collect, evaluate } from './milestones.mjs'

/** Open items of a retrospective: bullets of each section named follow-ups, open or open questions. */
export function carried(text) {
  const out = []
  for (const [name, body] of sections(text)) if (/follow-?ups|^open/i.test(name)) out.push(...bullets(body))
  return out
}

/** The last retrospective by its last commit time. */
function lastRetro(root) {
  const dir = join(root, 'docs/milestones')
  if (!existsSync(dir)) return null
  let best = null
  for (const id of readdirSync(dir)) {
    const f = `docs/milestones/${id}/retrospective.md`
    if (!existsSync(join(root, f))) continue
    const t = Number(git(['log', '-1', '--format=%ct', '--', f], root).stdout.trim() || 0)
    if (!best || t > best.t) best = { id, f, t }
  }
  return best
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  let code = 0
  if (!o['no-fetch']) git(['fetch', '-q', 'origin'], root)
  const branch = git(['branch', '--show-current'], root).stdout.trim()
  const counts = git(['rev-list', '--left-right', '--count', 'HEAD...@{u}'], root)
  if (counts.status !== 0) console.log(`intake: ${branch} has no upstream; compare it with origin/main by hand`)
  else {
    const [ahead, behind] = counts.stdout.trim().split(/\s+/).map(Number)
    console.log(`intake: ${branch} is ${ahead} ahead and ${behind} behind its upstream`)
    if (behind > 0) {
      console.error('intake: the checkout is stale. Pull first (INT-1).')
      code = 1
    }
  }
  const ms = evaluate(collect(root, !o['no-fetch']), loadProcess(root).milestones)
  console.log('\nMilestones:')
  for (const r of ms.rows) console.log(`  ${r.id.padEnd(24)} ${r.state ?? '?'}`)
  for (const e of ms.errors) console.log(`  ! ${e}`)
  const retro = lastRetro(root)
  console.log(`\nCarry over (from ${retro ? retro.f : 'no retrospective'}): give each a decision in the brief (INT-2).`)
  if (retro) for (const item of carried(readFileSync(join(root, retro.f), 'utf8'))) console.log(`  - ${item}`)
  console.log('\nNext: probe each tool assumption (INT-4) and run process:estimate (INT-5).')
  return code
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
