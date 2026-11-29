// brief:lint checks a brief against docs/process/templates/brief.md.
//
//   brief:lint <path to brief.md> [--root <folder>]
//
// - Every section of the template is present and not empty.
// - Each acceptance check has a unique id.
// - Each carried-over item has a decision: in scope, next milestone, or dropped with a reason.
// - Each tool probe has a result.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from './lib.mjs'
import { headings, isEmpty, isMain, options, sections, table } from './md.mjs'

const DECISIONS = /^(in scope|next milestone|dropped)/i

export function lintBrief(text, template) {
  const errors = []
  const s = sections(text)
  for (const h of headings(template)) {
    if (!s.has(h)) errors.push(`missing section "${h}"`)
    else if (isEmpty(s.get(h))) errors.push(`section "${h}" is empty; say why it does not apply`)
  }
  const checks = table(s.get('Acceptance checks') ?? '')
  const ids = checks.map((r) => r.ID).filter(Boolean)
  if (s.has('Acceptance checks') && ids.length === 0) errors.push('"Acceptance checks" has no check with an ID')
  for (const id of ids.filter((x, i) => ids.indexOf(x) !== i)) errors.push(`check id ${id} is used twice`)
  for (const r of table(s.get('Carried over') ?? '')) {
    const item = r.Item || '(no item)'
    if (!DECISIONS.test(r.Decision ?? '')) errors.push(`carried over "${item}": decision must be in scope, next milestone or dropped`)
    else if (/^dropped/i.test(r.Decision) && !r.Reason) errors.push(`carried over "${item}": a dropped item needs the user's reason`)
  }
  for (const r of table(s.get('Tool probes') ?? '')) {
    if (!r.Result) errors.push(`tool probe "${r.Assumption || '?'}" has no result`)
  }
  return { errors, ids }
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const file = o._[0]
  if (!file) {
    console.error('brief:lint: a path to brief.md is required')
    return 1
  }
  const template = readFileSync(join(root, 'docs/process/templates/brief.md'), 'utf8')
  const { errors, ids } = lintBrief(readFileSync(file, 'utf8'), template)
  if (errors.length) {
    for (const e of errors) console.error(`brief:lint: ${e}`)
    return 1
  }
  console.log(`brief:lint: passed, ${ids.length} checks`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
