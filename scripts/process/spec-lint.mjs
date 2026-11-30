// spec:lint checks the story specs of a milestone against docs/process/templates/story.spec.md.
//
//   spec:lint <milestone folder> [--renamed old=new,old2=new2] [--root <folder>]
//
// - Every spec has every template section, none empty.
// - With stories.json (feature design): every spec is stories/<story>.story.spec.md for a story there, and each quoted UI text
//   ("Like This") is a term of the feature.spec.md glossary (SD-2). Check coverage is design:lint's job.
// - Without it (milestones specified before 2.4): every brief check is in a spec's "Checks"
//   section, and every spec lists the areas it touches.
// - Every mockup or prototype snapshot that a spec names exists, in stories/ or in the feature mockups/.
// - No spec uses a renamed term (SD-2).
// - With stories.json: each repo path a spec names in backticks exists, or lies in the areas of the story or of a
//   story it needs. A new file outside them is an undeclared area (SR-4, SR-6).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from './lib.mjs'
import { lintBrief } from './brief-lint.mjs'
import { glossary, readStories, SCREEN_FILE, storyId } from './design-lint.mjs'

const SCREENS = /[\w.-]+\.(?:mockup|snapshot)\.html/g
import { headings, isEmpty, isMain, options, sections, table } from './md.mjs'

/** Quoted UI text of a spec, outside code: "Like This". */
export const quotedTerms = (text) => [...text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '').matchAll(/"([A-Z][^"\n]{0,48})"/g)].map((m) => m[1].trim())

/** The repo paths a spec names in backticks: with a slash, and a file extension or a trailing slash. Screens are checked apart. */
export const namedPaths = (text) =>
  [...new Set([...text.matchAll(/`([\w.-]+(?:[\\/][\w.-]+)+[\\/]?)`/g)].map((m) => m[1].replace(/\\/g, '/')))].filter(
    (p) => (p.endsWith('/') || /\.\w+$/.test(p)) && !SCREEN_FILE.test(p.split('/').pop())
  )

/** Whether a path lies in an area: the area itself or below it. */
const within = (path, area) => {
  const a = area.replace(/\\/g, '/').replace(/\/$/, '')
  const q = path.replace(/\/$/, '')
  return q === a || q.startsWith(`${a}/`)
}

export function lintSpecs({ brief, specs, template, mockups, renamed = [], stories: storiesText = '', design = '', exists = () => true }) {
  const errors = []
  const rows = readStories(storiesText)
  if (rows.length > 0) {
    const stories = new Set(rows.map((r) => r.id))
    const terms = new Set(glossary(design))
    for (const { name, text } of specs) {
      const s = sections(text)
      for (const h of headings(template)) {
        if (!s.has(h)) errors.push(`${name}: missing section "${h}"`)
        else if (isEmpty(s.get(h))) errors.push(`${name}: section "${h}" is empty; say why it does not apply`)
      }
      if (!name.endsWith('.story.spec.md')) errors.push(`${name}: name it <story>.story.spec.md`)
      else if (!stories.has(storyId(name))) errors.push(`${name}: is not a story in stories.json`)
      for (const t of new Set(quotedTerms(text))) if (!terms.has(t)) errors.push(`${name}: "${t}" is not in the glossary of feature.spec.md`)
      for (const m of text.match(SCREENS) ?? []) if (!mockups.has(m)) errors.push(`${name}: mockup ${m} is missing`)
      for (const [old] of renamed) if (new RegExp(`\\b${old}\\b`, 'i').test(text)) errors.push(`${name}: still uses the renamed term "${old}"`)
      const story = rows.find((r) => r.id === storyId(name))
      const areas = story ? [story, ...rows.filter((r) => story.needs.includes(r.id))].flatMap((r) => r.areas) : []
      for (const p of namedPaths(text)) {
        if (!exists(p) && !areas.some((a) => within(p, a))) errors.push(`${name}: \`${p}\` does not exist and is outside the areas of the story and its needs`)
      }
    }
    return errors
  }
  const briefIds = new Set(table(sections(brief).get('Acceptance checks') ?? '').map((r) => r.ID).filter(Boolean))
  const covered = new Set()
  for (const { name, text } of specs) {
    const s = sections(text)
    // Specs from before 2.10 have no "Not in this story".
    for (const h of headings(template).filter((x) => x !== 'Not in this story')) {
      if (!s.has(h)) errors.push(`${name}: missing section "${h}"`)
      else if (isEmpty(s.get(h))) errors.push(`${name}: section "${h}" is empty; say why it does not apply`)
    }
    for (const tok of (s.get('Checks') ?? '').match(/\b[A-Z]{1,4}-?\d+[a-z]?\b/g) ?? []) {
      if (briefIds.has(tok)) covered.add(tok)
      else errors.push(`${name}: check ${tok} is not in the brief`)
    }
    const areas = table(s.get('Areas and needs') ?? '')
    if (s.has('Areas and needs') && !areas.some((r) => (r['Areas it touches'] ?? '').length > 0)) errors.push(`${name}: "Areas and needs" lists no area`)
    for (const m of text.match(SCREENS) ?? []) if (!mockups.has(m)) errors.push(`${name}: mockup ${m} is missing`)
    for (const [old] of renamed) if (new RegExp(`\\b${old}\\b`, 'i').test(text)) errors.push(`${name}: still uses the renamed term "${old}"`)
  }
  for (const id of briefIds) if (!covered.has(id)) errors.push(`brief check ${id} is in no spec`)
  return errors
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const dir = o._[0]
  if (!dir || !existsSync(join(dir, 'brief.md'))) {
    console.error('spec:lint: a feature folder with brief.md is required')
    return 1
  }
  const storyDir = join(dir, 'stories')
  const files = existsSync(storyDir) ? readdirSync(storyDir) : []
  const specs = files.filter((f) => f.endsWith('.md')).map((f) => ({ name: f, text: readFileSync(join(storyDir, f), 'utf8') }))
  const renamed = typeof o.renamed === 'string' ? o.renamed.split(',').map((p) => p.split('=')) : []
  const brief = readFileSync(join(dir, 'brief.md'), 'utf8')
  const opt = (f) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : '')
  const errors = [
    ...lintBrief(brief, readFileSync(join(root, 'docs/process/templates/feature.brief.md'), 'utf8'), { legacy: /docs[\\/]milestones/.test(dir) }).errors.map((e) => `brief.md: ${e}`),
    ...lintSpecs({ brief, specs, template: readFileSync(join(root, 'docs/process/templates/story.spec.md'), 'utf8'), mockups: new Set([...files, ...(existsSync(join(dir, 'mockups')) ? readdirSync(join(dir, 'mockups')) : [])].filter((f) => SCREEN_FILE.test(f))), renamed, stories: opt('stories.json'), design: opt('feature.spec.md'), exists: (p) => existsSync(join(root, p)) || existsSync(join(dir, p)) })
  ]
  if (errors.length) {
    for (const e of errors) console.error(`spec:lint: ${e}`)
    return 1
  }
  console.log(`spec:lint: passed, ${specs.length} specs`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
