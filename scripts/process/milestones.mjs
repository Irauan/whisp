// process:milestones reads the state of each milestone and enforces the limits of
// docs/process/process.json (milestones.limits). The state is the line `State: <state>` in plan.md.
//
//   process:milestones [--no-remote] [--root <folder>]
//
// It reads plan.md from the working tree, from origin/main and from each origin/release/<id>.
// A release branch wins for its own milestone. Exit 0 within the limits, 2 over a limit.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadProcess, repoRoot } from './lib.mjs'
import { git, isMain, options } from './md.mjs'

export const stateOf = (text) => /^State:\s*([a-z]+)/m.exec(text)?.[1] ?? null

/** Count states and compare with the limits. plans: [{ id, text, from }]. */
// Which source wins for a milestone: `done` anywhere wins, because a merged milestone's branch can
// stay behind. Otherwise its own milestone branch, then the working tree, then origin/main.
const rank = (p) => (stateOf(p.text) === 'done' ? 4 : /^origin\/(release|milestone)\//.test(p.from) ? 3 : p.from === 'working tree' ? 2 : 1)

export function evaluate(plans, milestones) {
  const byId = new Map()
  for (const p of plans) if (!byId.has(p.id) || rank(p) >= rank(byId.get(p.id))) byId.set(p.id, p)
  const rows = [...byId.values()].map((p) => ({ id: p.id, from: p.from, state: stateOf(p.text) }))
  const errors = []
  for (const r of rows) {
    if (!r.state) errors.push(`${r.id}: plan.md has no State line`)
    else if (!milestones.states.includes(r.state)) errors.push(`${r.id}: unknown state ${r.state}`)
  }
  const counts = {}
  for (const r of rows) if (r.state) counts[r.state] = (counts[r.state] ?? 0) + 1
  for (const [state, limit] of Object.entries(milestones.limits)) {
    if (limit !== null && (counts[state] ?? 0) > limit) {
      errors.push(`${counts[state]} milestones are ${state}, over the limit of ${limit}: ${rows.filter((r) => r.state === state).map((r) => r.id).join(', ')}`)
    }
  }
  return { rows: rows.sort((a, b) => a.id.localeCompare(b.id)), counts, errors }
}

function plansFromRef(root, ref, only) {
  const ls = git(['ls-tree', '-r', '--name-only', ref, 'docs/milestones'], root)
  if (ls.status !== 0) return []
  return ls.stdout.split(/\r?\n/).filter((f) => /^docs\/milestones\/[^/]+\/plan\.md$/.test(f))
    .map((f) => ({ id: f.split('/')[2], file: f }))
    .filter((x) => !only || x.id === only)
    .map((x) => ({ id: x.id, from: ref, text: git(['show', `${ref}:${x.file}`], root).stdout }))
}

export function collect(root, remote = true) {
  const plans = []
  if (remote) {
    plans.push(...plansFromRef(root, 'origin/main'))
    const refs = git(['for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin/release/', 'refs/remotes/origin/milestone/'], root).stdout.split(/\r?\n/).filter(Boolean)
    for (const ref of refs) plans.push(...plansFromRef(root, ref, ref.split('/').pop()))
  }
  const dir = join(root, 'docs/milestones')
  if (existsSync(dir)) {
    for (const id of readdirSync(dir)) {
      const f = join(dir, id, 'plan.md')
      if (existsSync(f)) plans.push({ id, from: 'working tree', text: readFileSync(f, 'utf8') })
    }
  }
  return plans
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const { milestones } = loadProcess(root)
  const r = evaluate(collect(root, !o['no-remote']), milestones)
  for (const row of r.rows) console.log(`${row.id.padEnd(24)} ${String(row.state ?? '?').padEnd(11)} ${row.from}`)
  if (r.errors.length) {
    for (const e of r.errors) console.error(`milestones: ${e}`)
    return 2
  }
  console.log('milestones: within the limits')
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
