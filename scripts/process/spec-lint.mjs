// spec:lint checks the story specs of a milestone against docs/process/templates/spec.md.
//
//   spec:lint <milestone folder> [--renamed old=new,old2=new2] [--root <folder>]
//
// - Every spec has every template section, none empty.
// - With a "Stories" table in plan.md (breakdown): every spec has a row there, and each quoted UI
//   text ("Like This") is a glossary term (SPEC-2). Check coverage is plan:lint's job.
// - Without it (milestones specified before 2.4): every brief check is in a spec's "Checks"
//   section, and every spec lists the areas it touches.
// - Every mockup that a spec names exists.
// - No spec uses a renamed term (SPEC-2).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from './lib.mjs'
import { lintBrief } from './brief-lint.mjs'
import { glossary, planStories } from './plan-lint.mjs'
import { headings, isEmpty, isMain, options, sections, table } from './md.mjs'

/** Quoted UI text of a spec, outside code: "Like This". */
export const quotedTerms = (text) => [...text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '').matchAll(/"([A-Z][^"\n]{0,48})"/g)].map((m) => m[1].trim())

export function lintSpecs({ brief, specs, template, mockups, renamed = [], plan = '' }) {
  const errors = []
  const rows = planStories(plan)
  if (rows.length > 0) {
    const stories = new Set(rows.map((r) => r.story))
    const terms = new Set(glossary(plan))
    for (const { name, text } of specs) {
      const s = sections(text)
      for (const h of headings(template)) {
        if (!s.has(h)) errors.push(`${name}: missing section "${h}"`)
        else if (isEmpty(s.get(h))) errors.push(`${name}: section "${h}" is empty; say why it does not apply`)
      }
      if (!stories.has(name.replace(/\.md$/, ''))) errors.push(`${name}: no row in the "Stories" table of plan.md`)
      for (const t of new Set(quotedTerms(text))) if (!terms.has(t)) errors.push(`${name}: "${t}" is not in the glossary of plan.md`)
      for (const m of text.match(/[\w.-]+\.mockup\.html/g) ?? []) if (!mockups.has(m)) errors.push(`${name}: mockup ${m} is missing`)
      for (const [old] of renamed) if (new RegExp(`\\b${old}\\b`, 'i').test(text)) errors.push(`${name}: still uses the renamed term "${old}"`)
    }
    return errors
  }
  const briefIds = new Set(table(sections(brief).get('Acceptance checks') ?? '').map((r) => r.ID).filter(Boolean))
  const covered = new Set()
  for (const { name, text } of specs) {
    const s = sections(text)
    for (const h of headings(template)) {
      if (!s.has(h)) errors.push(`${name}: missing section "${h}"`)
      else if (isEmpty(s.get(h))) errors.push(`${name}: section "${h}" is empty; say why it does not apply`)
    }
    for (const tok of (s.get('Checks') ?? '').match(/\b[A-Z]{1,4}-?\d+[a-z]?\b/g) ?? []) {
      if (briefIds.has(tok)) covered.add(tok)
      else errors.push(`${name}: check ${tok} is not in the brief`)
    }
    const areas = table(s.get('Areas and needs') ?? '')
    if (s.has('Areas and needs') && !areas.some((r) => (r['Areas it touches'] ?? '').length > 0)) errors.push(`${name}: "Areas and needs" lists no area`)
    for (const m of text.match(/[\w.-]+\.mockup\.html/g) ?? []) if (!mockups.has(m)) errors.push(`${name}: mockup ${m} is missing`)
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
    console.error('spec:lint: a milestone folder with brief.md is required')
    return 1
  }
  const storyDir = join(dir, 'stories')
  const files = existsSync(storyDir) ? readdirSync(storyDir) : []
  const specs = files.filter((f) => f.endsWith('.md')).map((f) => ({ name: f, text: readFileSync(join(storyDir, f), 'utf8') }))
  const renamed = typeof o.renamed === 'string' ? o.renamed.split(',').map((p) => p.split('=')) : []
  const brief = readFileSync(join(dir, 'brief.md'), 'utf8')
  const plan = existsSync(join(dir, 'plan.md')) ? readFileSync(join(dir, 'plan.md'), 'utf8') : ''
  const errors = [
    ...lintBrief(brief, readFileSync(join(root, 'docs/process/templates/brief.md'), 'utf8')).errors.map((e) => `brief.md: ${e}`),
    ...lintSpecs({ brief, specs, template: readFileSync(join(root, 'docs/process/templates/spec.md'), 'utf8'), mockups: new Set(files.filter((f) => f.endsWith('.mockup.html'))), renamed, plan })
  ]
  if (errors.length) {
    for (const e of errors) console.error(`spec:lint: ${e}`)
    return 1
  }
  console.log(`spec:lint: passed, ${specs.length} specs`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
