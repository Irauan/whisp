// plan:lint checks the plan.md of a milestone after the breakdown (BRK-1 to BRK-3).
//
//   plan:lint <milestone folder> [--root <folder>]
//
// - The "Stories" table has a row per story: Story, Checks, Areas, Needs, Priority.
// - Every brief check maps to a story, and every check of a row is in the brief.
// - Each row lists an area and a whole-number priority.
// - Needs name a story of the table or `<milestone>/<story>`, and form no cycle.
// - The "Glossary" table has at least one term.
// - Each `docs/adr/NNNN` link names an existing ADR.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from './lib.mjs'
import { isMain, options, sections, table } from './md.mjs'

export const split = (s) => (s ?? '').split(/[,;]/).map((x) => x.trim().replace(/^`|`$/g, '')).filter((x) => x && !/^(none|—|-)$/i.test(x))
const CHECK = /\b[A-Z]{1,4}-?\d+[a-z]?\b/g

/** The rows of the "Stories" table: { story, checks, areas, needs, priority }. Empty when absent. */
export function planStories(plan) {
  return table(sections(plan).get('Stories') ?? '').filter((r) => r.Story).map((r) => ({
    story: r.Story.replace(/^`|`$/g, ''),
    checks: (r.Checks ?? '').match(CHECK) ?? [],
    areas: split(r.Areas),
    needs: split(r.Needs),
    priority: r.Priority
  }))
}

/** The terms of the "Glossary" table. */
export const glossary = (plan) => table(sections(plan).get('Glossary') ?? '').map((r) => (r.Term ?? '').replace(/^`|`$/g, '').trim()).filter(Boolean)

export function lintPlan({ plan, brief, adrs = new Set() }) {
  const errors = []
  const rows = planStories(plan)
  if (rows.length === 0) errors.push('plan.md has no "Stories" table with a row')
  const briefIds = new Set(table(sections(brief).get('Acceptance checks') ?? '').map((r) => r.ID).filter(Boolean))
  const covered = new Set()
  const names = new Set(rows.map((r) => r.story))
  for (const r of rows) {
    for (const c of r.checks) {
      if (briefIds.has(c)) covered.add(c)
      else errors.push(`${r.story}: check ${c} is not in the brief`)
    }
    if (r.areas.length === 0) errors.push(`${r.story}: lists no area`)
    if (!/^\d+$/.test(String(r.priority ?? '').trim())) errors.push(`${r.story}: priority must be a whole number`)
    for (const n of r.needs) if (!names.has(n) && !n.includes('/')) errors.push(`${r.story}: needs unknown story ${n}`)
  }
  for (const id of briefIds) if (!covered.has(id)) errors.push(`brief check ${id} maps to no story`)
  // cycles among the stories of this table
  const needs = new Map(rows.map((r) => [r.story, r.needs.filter((n) => names.has(n))]))
  const state = new Map()
  const visit = (s, path) => {
    if (state.get(s) === 'done') return
    if (state.get(s) === 'open') {
      errors.push(`needs form a cycle: ${[...path.slice(path.indexOf(s)), s].join(' -> ')}`)
      return
    }
    state.set(s, 'open')
    for (const n of needs.get(s) ?? []) visit(n, [...path, s])
    state.set(s, 'done')
  }
  for (const s of names) visit(s, [])
  if (glossary(plan).length === 0) errors.push('plan.md has no "Glossary" table with a term')
  for (const m of plan.matchAll(/docs\/adr\/(\d{4})/g)) if (!adrs.has(m[1])) errors.push(`ADR ${m[1]} does not exist in docs/adr/`)
  return errors
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const dir = o._[0]
  if (!dir || !existsSync(join(dir, 'plan.md')) || !existsSync(join(dir, 'brief.md'))) {
    console.error('plan:lint: a milestone folder with brief.md and plan.md is required')
    return 1
  }
  const adrDir = join(root, 'docs/adr')
  const adrs = new Set(existsSync(adrDir) ? readdirSync(adrDir).map((f) => f.slice(0, 4)) : [])
  const errors = lintPlan({ plan: readFileSync(join(dir, 'plan.md'), 'utf8'), brief: readFileSync(join(dir, 'brief.md'), 'utf8'), adrs })
  if (errors.length) {
    for (const e of errors) console.error(`plan:lint: ${e}`)
    return 1
  }
  console.log('plan:lint: passed')
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
