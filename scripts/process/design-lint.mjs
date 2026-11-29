// design:lint checks the feature design of a milestone (FD-1 to FD-4).
//
//   design:lint <milestone folder> [--summary] [--root <folder>]
//
// stories.json is for scripts; feature.spec.md is for the user. It checks:
// - stories.json matches its schema: id, title, checks, areas, needs, priority per story.
// - Every brief check maps to a story, and every check of a story is in the brief.
// - Needs name a story of the file or `<milestone>/<story>`, and form no cycle.
// - feature.spec.md has a "Glossary" table with a term, and each `docs/adr/NNNN` link exists.
// --summary prints one line per story in build order: the view the user approves (FD-4).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { repoRoot } from './lib.mjs'
import { isMain, options, sections, table } from './md.mjs'

const Story = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'is the story spec file name without .story.spec.md'),
  title: z.string().min(1),
  checks: z.array(z.string()),
  areas: z.array(z.string()).min(1, 'lists no area'),
  needs: z.array(z.string()),
  priority: z.number().int('must be a whole number')
}).strict()
export const StoriesSchema = z.object({ stories: z.array(Story).min(1, 'has no story') }).strict()

/** The stories of a stories.json text, or [] when it is absent or invalid. */
export function readStories(text) {
  if (!text) return []
  try {
    const r = StoriesSchema.safeParse(JSON.parse(text))
    return r.success ? r.data.stories : []
  } catch {
    return []
  }
}

/** The id of a story from its spec path: stories/<id>.story.spec.md, or <id>.md before 2.5. */
export const storyId = (path) => path.split(/[\\/]/).pop().replace(/(\.story\.spec)?\.md$/, '')

/** The terms of the "Glossary" table of feature.spec.md. */
export const glossary = (design) => table(sections(design).get('Glossary') ?? '').map((r) => (r.Term ?? '').replace(/^`|`$/g, '').trim()).filter(Boolean)

/** Stories in build order: needs first, then priority, then id. */
export function buildOrder(stories) {
  const byId = new Map(stories.map((s) => [s.id, s]))
  const done = new Set()
  const order = []
  const left = [...stories]
  while (left.length) {
    left.sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id))
    const i = left.findIndex((s) => s.needs.every((n) => !byId.has(n) || done.has(n)))
    const [s] = left.splice(i < 0 ? 0 : i, 1)
    done.add(s.id)
    order.push(s)
  }
  return order
}

export function lintDesign({ stories: text, design, brief, adrs = new Set() }) {
  const errors = []
  let stories = []
  try {
    const r = StoriesSchema.safeParse(JSON.parse(text))
    if (r.success) stories = r.data.stories
    else for (const i of r.error.issues) errors.push(`stories.json: ${i.path.join('.') || 'file'} ${i.message}`)
  } catch (e) {
    errors.push(`stories.json: not JSON (${e.message})`)
  }
  const briefIds = new Set(table(sections(brief).get('Acceptance checks') ?? '').map((r) => r.ID).filter(Boolean))
  const names = new Set(stories.map((s) => s.id))
  const covered = new Set()
  for (const s of stories) {
    for (const c of s.checks) {
      if (briefIds.has(c)) covered.add(c)
      else errors.push(`${s.id}: check ${c} is not in the brief`)
    }
    for (const n of s.needs) if (!names.has(n) && !n.includes('/')) errors.push(`${s.id}: needs unknown story ${n}`)
  }
  if (stories.length) for (const id of briefIds) if (!covered.has(id)) errors.push(`brief check ${id} maps to no story`)
  const needs = new Map(stories.map((s) => [s.id, s.needs.filter((n) => names.has(n))]))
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
  if (glossary(design).length === 0) errors.push('feature.spec.md has no "Glossary" table with a term')
  for (const m of design.matchAll(/docs\/adr\/(\d{4})/g)) if (!adrs.has(m[1])) errors.push(`ADR ${m[1]} does not exist in docs/adr/`)
  return { errors, stories }
}

/** One line per story in build order, for the user to approve. */
export const summary = (stories) =>
  buildOrder(stories).map((s, i) => `${String(i + 1).padStart(2)}. ${s.title} (${s.id}, priority ${s.priority}${s.needs.length ? `, after ${s.needs.join(', ')}` : ''})`)

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const dir = o._[0]
  const files = ['brief.md', 'feature.spec.md', 'stories.json']
  if (!dir || files.some((f) => !existsSync(join(dir, f)))) {
    console.error(`design:lint: a milestone folder with ${files.join(', ')} is required`)
    return 1
  }
  const adrDir = join(root, 'docs/adr')
  const adrs = new Set(existsSync(adrDir) ? readdirSync(adrDir).map((f) => f.slice(0, 4)) : [])
  const read = (f) => readFileSync(join(dir, f), 'utf8')
  const { errors, stories } = lintDesign({ stories: read('stories.json'), design: read('feature.spec.md'), brief: read('brief.md'), adrs })
  if (errors.length) {
    for (const e of errors) console.error(`design:lint: ${e}`)
    return 1
  }
  if (o.summary) for (const line of summary(stories)) console.log(line)
  console.log('design:lint: passed')
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
