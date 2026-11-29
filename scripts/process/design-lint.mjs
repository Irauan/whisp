// design:lint checks the feature design of a milestone (FD-1 to FD-5).
//
//   design:lint <milestone folder> [--summary] [--approved] [--root <folder>]
//
// stories.json is for scripts; feature.spec.md is for agents. It checks:
// - stories.json matches its schema: id, title, checks, areas, needs, priority per story.
// - Every brief check maps to a story, and every check of a story is in the brief.
// - Needs name a story of the file or `<milestone>/<story>`, and form no cycle.
// - feature.spec.md has a "Glossary" table with a term, and each `docs/adr/NNNN` link exists.
// - "Screens" links screens that exist in mockups/, or says why there are none. A screen is a mockup
//   (`*.mockup.html`) or a prototype snapshot (`*.snapshot.html`, ADR 0019). With screens, each
//   glossary term is in their final text: text outside `data-placeholder` elements (FM-2).
// - stories.json may name the prototype paths of a story (`prototype`); the story deletes them.
// - stories.json may name the domains a story writes (`writes`). The feature must own each one in its
//   feature.json (`owns`); a domain another feature owns, or no feature owns, fails (MS-5). Reads are free.
// - With --approved: each row of "Hidden behavior" has the user's answer.
// --summary prints the stories in build order and the hidden behavior: what the user approves (FD-4).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { z } from 'zod'
import { repoRoot } from './lib.mjs'
import { collect, evaluate } from './features.mjs'
import { isMain, options, sections, table } from './md.mjs'

const Story = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'is the story spec file name without .story.spec.md'),
  title: z.string().min(1),
  checks: z.array(z.string()),
  areas: z.array(z.string()).min(1, 'lists no area'),
  needs: z.array(z.string()),
  priority: z.number().int('must be a whole number'),
  prototype: z.array(z.string()).optional(),
  writes: z.array(z.string().min(1)).optional()
}).strict()
export const StoriesSchema = z.object({ stories: z.array(Story).min(1, 'has no story') }).strict()

/** A screen file name: a static mockup or a prototype snapshot. */
export const SCREEN_FILE = /^[\w.-]+\.(mockup|snapshot)\.html$/
const SCREEN = /[\w.-]+\.(?:mockup|snapshot)\.html/g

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

const INLINE = /^(a|b|i|em|strong|span|code|small|mark|kbd|label|u|s|sub|sup)$/i
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }

/** Remove each element marked data-placeholder, with its nested elements. */
function dropPlaceholders(html) {
  const open = /<(\w+)\b[^>]*\bdata-placeholder\b[^>]*>/i
  for (let m = open.exec(html); m; m = open.exec(html)) {
    const tag = new RegExp(`<(/?)${m[1]}\\b[^>]*>`, 'gi')
    tag.lastIndex = m.index + m[0].length
    let depth = 1
    let end = html.length
    for (let t = tag.exec(html); t; t = tag.exec(html)) {
      depth += t[1] ? -1 : 1
      if (depth === 0) {
        end = t.index + t[0].length
        break
      }
    }
    html = `${html.slice(0, m.index)} ${html.slice(end)}`
  }
  return html
}

/** The final text of a mockup: text and labels outside script, style and data-placeholder elements. */
export function mockupText(html) {
  let h = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ')
  h = dropPlaceholders(h)
  const attrs = [...h.matchAll(/\b(?:aria-label|title|placeholder|alt|value)="([^"]*)"/gi)].map((m) => m[1])
  const text = h.replace(/<\/?(\w+)\b[^>]*>/g, (_, tag) => (INLINE.test(tag) ? '' : ' '))
  return [text, ...attrs].join(' ').replace(/&(\w+|#39);/g, (m, e) => ENTITIES[e] ?? m).replace(/\s+/g, ' ').trim()
}

/** The rows of the "Hidden behavior" table: { behavior, recommendation, answer }. */
export const hiddenBehavior = (design) => table(sections(design).get('Hidden behavior') ?? '').filter((r) => r.Behavior)
  .map((r) => ({ behavior: r.Behavior, recommendation: r.Recommendation ?? '', answer: (r['Your answer'] ?? '').trim() }))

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

export function lintDesign({ stories: text, design, brief, adrs = new Set(), mockups = new Map(), approved = false, feature = null, owners = new Map() }) {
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
  if (feature) {
    for (const s of stories) {
      for (const d of s.writes ?? []) {
        const owner = owners.get(d)
        if (owner === feature) continue
        errors.push(owner ? `${s.id}: writes ${d}, which ${owner} owns; only reads cross features` : `${s.id}: writes ${d}, which no feature owns; add it to "owns" in feature.json`)
      }
    }
  }
  if (glossary(design).length === 0) errors.push('feature.spec.md has no "Glossary" table with a term')
  for (const m of design.matchAll(/docs\/adr\/(\d{4})/g)) if (!adrs.has(m[1])) errors.push(`ADR ${m[1]} does not exist in docs/adr/`)
  const sec = sections(design)
  const screens = sec.get('Screens') ?? ''
  if (!sec.has('Screens') || /^\s*$/.test(screens)) errors.push('feature.spec.md: "Screens" links the mockups, or says why there are none')
  const linked = [...new Set(screens.match(SCREEN) ?? [])]
  for (const m of linked) if (!mockups.has(m)) errors.push(`feature.spec.md: mockup ${m} is not in mockups/`)
  if (linked.length) {
    const text = [...mockups.values()].map(mockupText).join(' ')
    for (const t of glossary(design)) if (!text.includes(t)) errors.push(`glossary term "${t}" is on no approved screen`)
  }
  if (!sec.has('Hidden behavior')) errors.push('feature.spec.md has no "Hidden behavior" section')
  if (approved) for (const h of hiddenBehavior(design)) if (!h.answer) errors.push(`hidden behavior "${h.behavior}" has no answer from the user`)
  return { errors, stories }
}

/** What the user approves: one line per story in build order, then each hidden behavior. */
export function summary(stories, design = '') {
  const lines = buildOrder(stories).map((s, i) => `${String(i + 1).padStart(2)}. ${s.title} (${s.id}, priority ${s.priority}${s.needs.length ? `, after ${s.needs.join(', ')}` : ''})`)
  const hidden = hiddenBehavior(design)
  if (hidden.length) lines.push('', 'Hidden behavior:', ...hidden.map((h) => `- ${h.behavior}: ${h.answer || `${h.recommendation} (recommended)`}`))
  return lines
}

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
  const mdir = join(dir, 'mockups')
  const mockups = new Map(existsSync(mdir) ? readdirSync(mdir).filter((f) => SCREEN_FILE.test(f)).map((f) => [f, readFileSync(join(mdir, f), 'utf8')]) : [])
  const design = read('feature.spec.md')
  // Ownership applies to features with feature.json (2.9 on). The owners come from every feature in the working tree.
  const feature = existsSync(join(dir, 'feature.json')) ? basename(resolve(dir)) : null
  const owners = feature ? evaluate(collect(root, false), { states: [], limits: {} }).owner : new Map()
  const { errors, stories } = lintDesign({ stories: read('stories.json'), design, brief: read('brief.md'), adrs, mockups, approved: Boolean(o.approved), feature, owners })
  if (errors.length) {
    for (const e of errors) console.error(`design:lint: ${e}`)
    return 1
  }
  if (o.summary) for (const line of summary(stories, design)) console.log(line)
  console.log('design:lint: passed')
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
