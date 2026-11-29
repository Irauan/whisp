// validation:lint checks that validation.md gives every brief check a verdict and evidence, and that
// no prototype folder src/prototypes/<milestone>/ remains: each story deletes its parts (ADR 0019).
//
//   validation:lint <milestone folder> [--root <folder>]
import { existsSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { repoRoot } from './lib.mjs'
import { headings, isEmpty, isMain, options, sections, table } from './md.mjs'

const VERDICTS = /^(pass|partial|fail)\b/i

export function lintValidation(validation, brief, template, prototype = '') {
  const errors = []
  if (prototype) errors.push(`${prototype} still exists; the stories delete the prototype before validation`)
  const s = sections(validation)
  for (const h of headings(template)) {
    if (!s.has(h)) errors.push(`missing section "${h}"`)
    else if (isEmpty(s.get(h))) errors.push(`section "${h}" is empty; write "None" when there is nothing`)
  }
  const briefIds = table(sections(brief).get('Acceptance checks') ?? '').map((r) => r.ID).filter(Boolean)
  const rows = table(s.get('Checks') ?? '')
  const seen = new Map(rows.map((r) => [r.Check, r]))
  for (const id of briefIds) {
    const r = seen.get(id)
    if (!r) errors.push(`check ${id} has no row`)
    else if (!VERDICTS.test(r.Verdict ?? '')) errors.push(`check ${id}: verdict must be Pass, Partial or Fail`)
    else if (!r.Evidence) errors.push(`check ${id}: no evidence`)
  }
  for (const r of rows) if (r.Check && !briefIds.includes(r.Check)) errors.push(`check ${r.Check} is not in the brief`)
  const counts = { pass: 0, partial: 0, fail: 0 }
  for (const r of rows) {
    const v = (r.Verdict ?? '').toLowerCase().match(VERDICTS)?.[1]
    if (v) counts[v] += 1
  }
  return { errors, counts }
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const dir = o._[0]
  if (!dir || !existsSync(join(dir, 'validation.md'))) {
    console.error('validation:lint: a milestone folder with validation.md is required')
    return 1
  }
  const { errors, counts } = lintValidation(
    readFileSync(join(dir, 'validation.md'), 'utf8'),
    readFileSync(join(dir, 'brief.md'), 'utf8'),
    readFileSync(join(root, 'docs/process/templates/validation.md'), 'utf8'),
    existsSync(join(root, 'src/prototypes', basename(dir))) ? `src/prototypes/${basename(dir)}/` : ''
  )
  if (errors.length) {
    for (const e of errors) console.error(`validation:lint: ${e}`)
    return 1
  }
  console.log(`validation:lint: passed: ${counts.pass} pass, ${counts.partial} partial, ${counts.fail} fail`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
