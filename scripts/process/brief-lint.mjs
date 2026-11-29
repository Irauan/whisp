// brief:lint checks a brief against docs/process/templates/brief.md.
//
//   brief:lint <path to brief.md> [--root <folder>]
//
// - Every section of the template is present and not empty.
// - Each acceptance check has a unique id.
// - Each carried-over item is a backlog item taken by this milestone, and each item it took is listed.
// - Each tool probe has a result.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from './lib.mjs'
import { readBacklog } from './backlog.mjs'
import { headings, isEmpty, isMain, options, sections, table } from './md.mjs'

export function lintBrief(text, template, { backlog = null, milestone = null } = {}) {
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
  const carried = table(s.get('Carried over') ?? '').map((r) => r.Item).filter(Boolean)
  for (const item of carried) {
    if (!/^B-\d+$/.test(item)) errors.push(`carried over "${item}": name a backlog id such as B-3`)
    else if (backlog) {
      const b = backlog.find((x) => x.id === item)
      if (!b) errors.push(`carried over ${item}: not in the backlog`)
      else if (b.status !== 'taken' || (milestone && b.milestone !== milestone)) {
        errors.push(`carried over ${item}: take it first (npm run backlog -- take ${item} --milestone ${milestone ?? '<id>'})`)
      }
    }
  }
  if (backlog && milestone) {
    for (const b of backlog.filter((x) => x.status === 'taken' && x.milestone === milestone)) {
      if (!carried.includes(b.id)) errors.push(`backlog ${b.id} is taken by ${milestone} but not in "Carried over"`)
    }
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
  const milestone = file.replaceAll('\\', '/').split('/').slice(-2, -1)[0] ?? null
  const { errors, ids } = lintBrief(readFileSync(file, 'utf8'), template, { backlog: readBacklog(root), milestone })
  if (errors.length) {
    for (const e of errors) console.error(`brief:lint: ${e}`)
    return 1
  }
  console.log(`brief:lint: passed, ${ids.length} checks`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
