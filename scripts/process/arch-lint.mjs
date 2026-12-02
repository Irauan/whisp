// arch:lint checks docs/architecture.md and the ADRs against their templates (process 2.11).
//
//   arch:lint [--review-due] [--root <folder>]
//
// docs/architecture.md (templates/architecture.md), once it has the line `Template: architecture`:
// - Every section is present and not empty. No row is still a "for example" of the template.
// - "Goals and quality attributes": unique integer ranks; each attribute has a scenario and a measure.
// - "Checkable rules": unique ids ARCH-<n>; each is checked by a built script of process.json, or by "review".
// - "Decisions" and "Stack": each ADR named exists. Each accepted architecture ADR is in "Decisions".
// An architecture.md without the Template line is from before 2.11: arch:lint notes it and passes.
// ADRs numbered from 0020 follow templates/adr.md: every section, and at least two options.
// --review-due: fail without a PASS verdict of the architecture review for the current content
// (docs/architecture-reviews/<hash12>.json). The hash covers docs/architecture.md and docs/adr/*.md,
// without their "Status:" lines.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadProcess, repoRoot } from './lib.mjs'
import { headings, isEmpty, isMain, options, sections, table } from './md.mjs'

export const ARCH_DOC = 'docs/architecture.md'
export const ADR_DIR = 'docs/adr'
export const REVIEWS_DIR = 'docs/architecture-reviews'
/** ADRs from this number on follow templates/adr.md. */
export const ADR_SINCE = 20

/** Whether an architecture.md follows the 2.11 template. */
export const isTemplated = (text) => /^Template:\s*architecture\b/m.test(text)

const strip = (s) => (s ?? '').replace(/`/g, '').trim()
// Line endings and "Status:" lines are left out of the hash: an approval after the review keeps its verdict.
const lf = (s) => s.replace(/\r\n/g, '\n').replace(/^Status:.*$/gm, '')

/** The ADR files: { name, number, text }. */
export function readAdrs(root) {
  const dir = join(root, ADR_DIR)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => /^\d{4}-.+\.md$/.test(f))
    .sort()
    .map((name) => ({ name, number: name.slice(0, 4), text: readFileSync(join(dir, name), 'utf8') }))
}

/** The hash of what the architecture review judges: docs/architecture.md and each ADR, line endings ignored. */
export function architectureHash(root) {
  const h = createHash('sha256')
  const doc = join(root, ARCH_DOC)
  h.update(`${ARCH_DOC}\n${existsSync(doc) ? lf(readFileSync(doc, 'utf8')) : ''}\n`)
  for (const a of readAdrs(root)) h.update(`${a.name}\n${lf(a.text)}\n`)
  return h.digest('hex')
}

export function lintArchitecture(text, template, { scripts = new Set(), adrs = [] } = {}) {
  const errors = []
  const s = sections(text)
  for (const h of headings(template)) {
    if (!s.has(h)) errors.push(`missing section "${h}"`)
    else if (isEmpty(s.get(h))) errors.push(`section "${h}" is empty; say why it does not apply`)
  }
  if (!/^Status:\s*\S/m.test(text)) errors.push('no "Status:" line')
  for (const [h, body] of s) {
    for (const r of table(body)) if (Object.values(r).some((c) => /^for example\b/i.test(c))) errors.push(`section "${h}": a row is still the template example`)
  }

  const qa = table(s.get('Goals and quality attributes') ?? '')
  if (s.has('Goals and quality attributes') && qa.length === 0) errors.push('"Goals and quality attributes" has no attribute')
  const ranks = qa.map((r) => r.Rank)
  for (const r of qa) {
    if (!/^\d+$/.test(r.Rank ?? '')) errors.push(`attribute "${r.Attribute}": rank ${r.Rank || '(none)'} must be a number`)
    if (!r.Scenario) errors.push(`attribute "${r.Attribute}" has no scenario`)
    if (!r.Measure) errors.push(`attribute "${r.Attribute}" has no measure`)
  }
  for (const r of ranks.filter((x, i) => x && ranks.indexOf(x) !== i)) errors.push(`rank ${r} is used twice`)

  const rules = table(s.get('Checkable rules') ?? '')
  if (s.has('Checkable rules') && rules.length === 0) errors.push('"Checkable rules" has no rule')
  const ids = rules.map((r) => r.ID)
  for (const r of rules) {
    if (!/^ARCH-\d+$/.test(r.ID ?? '')) errors.push(`rule id ${r.ID || '(none)'} must be ARCH-<n>`)
    const by = strip(r['Checked by'])
    if (!by) errors.push(`${r.ID}: "Checked by" is empty; name a gate or "review"`)
    else if (by !== 'review' && !scripts.has(by)) errors.push(`${r.ID}: ${by} is not a built script; name a gate or "review"`)
  }
  for (const id of ids.filter((x, i) => x && ids.indexOf(x) !== i)) errors.push(`rule id ${id} is used twice`)

  const numbers = new Set(adrs.map((a) => a.number))
  const listed = table(s.get('Decisions') ?? '').map((r) => strip(r.ADR)).filter(Boolean)
  for (const n of [...listed, ...table(s.get('Stack') ?? '').map((r) => strip(r.ADR)).filter(Boolean)]) {
    if (!numbers.has(n)) errors.push(`ADR ${n} is not in ${ADR_DIR}/`)
  }
  for (const a of adrs) {
    const accepted = /^Status:\s*accepted\b/im.test(a.text)
    const architecture = /^Kind:\s*architecture\b/im.test(a.text)
    if (accepted && architecture && !listed.includes(a.number)) errors.push(`ADR ${a.number} is accepted but not in "Decisions"`)
  }
  return errors
}

export function lintAdr({ name, number, text }, template) {
  if (Number(number) < ADR_SINCE) return []
  const errors = []
  const s = sections(text)
  for (const h of headings(template)) {
    if (!s.has(h)) errors.push(`${name}: missing section "${h}"`)
    else if (isEmpty(s.get(h))) errors.push(`${name}: section "${h}" is empty; say why it does not apply`)
  }
  if (s.has('Options') && headings(s.get('Options'), 3).length < 2) errors.push(`${name}: "Options" needs at least two options, each a ### heading`)
  return errors
}

/** The PASS verdict of the architecture review for a hash, or null. */
export function reviewFor(root, hash) {
  const f = join(root, REVIEWS_DIR, `${hash.slice(0, 12)}.json`)
  if (!existsSync(f)) return null
  const v = JSON.parse(readFileSync(f, 'utf8'))
  return v.hash === hash ? v : null
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const doc = join(root, ARCH_DOC)
  if (!existsSync(doc)) {
    console.log(`arch:lint: no ${ARCH_DOC}; the baseline writes it`)
    return 0
  }
  const text = readFileSync(doc, 'utf8')
  if (!isTemplated(text)) {
    console.log(`arch:lint: note: ${ARCH_DOC} is from before 2.11 (no "Template: architecture" line); the baseline rewrites it`)
    return 0
  }
  const tpl = (n) => readFileSync(join(root, 'docs/process/templates', n), 'utf8')
  const scripts = new Set(loadProcess(root).scripts.filter((x) => x.state === 'built').map((x) => x.name))
  const adrs = readAdrs(root)
  const errors = [...lintArchitecture(text, tpl('architecture.md'), { scripts, adrs }), ...adrs.flatMap((a) => lintAdr(a, tpl('adr.md')))]
  if (o['review-due']) {
    const hash = architectureHash(root)
    const v = reviewFor(root, hash)
    if (!v) errors.push(`no architecture review for this content (${REVIEWS_DIR}/${hash.slice(0, 12)}.json); run the architecture review`)
    else if (v.verdict !== 'PASS') errors.push(`the architecture review of this content is ${v.verdict}`)
  }
  if (errors.length) {
    for (const e of errors) console.error(`arch:lint: ${e}`)
    return 1
  }
  console.log(`arch:lint: passed, ${adrs.length} ADRs`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
