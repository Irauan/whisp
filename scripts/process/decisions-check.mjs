// decisions:check checks the decision records in docs/decisions/.
//
//   decisions:check [--root <folder>]
//
// Errors: a number used twice, a record without a Date or a Status line.
// Warnings: a gap in the numbers (a record may live on a milestone branch), an open decision.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from './lib.mjs'
import { isMain, options } from './md.mjs'

export function checkDecisions(files) {
  const errors = []
  const warnings = []
  const nums = new Map()
  for (const { name, text } of files) {
    const m = /^(\d{4})-[a-z0-9-]+\.md$/.exec(name)
    if (!m) {
      errors.push(`${name}: the name must be NNNN-words.md`)
      continue
    }
    const n = Number(m[1])
    if (nums.has(n)) errors.push(`${name}: number ${m[1]} is also used by ${nums.get(n)}`)
    nums.set(n, name)
    if (!/^Date:\s*\d{4}-\d{2}-\d{2}/m.test(text)) errors.push(`${name}: no "Date: YYYY-MM-DD" line`)
    const status = /^Status:\s*(.+)$/m.exec(text)?.[1]
    if (!status) errors.push(`${name}: no "Status:" line`)
    else if (/^open/i.test(status)) warnings.push(`${name}: open, the user decides`)
  }
  const max = Math.max(0, ...nums.keys())
  for (let i = 1; i <= max; i++) if (!nums.has(i)) warnings.push(`number ${String(i).padStart(4, '0')} is missing here`)
  return { errors, warnings, count: nums.size }
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const dir = join(root, 'docs/decisions')
  const files = readdirSync(dir).filter((f) => f.endsWith('.md')).map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') }))
  const { errors, warnings, count } = checkDecisions(files)
  for (const w of warnings) console.log(`decisions:check: note: ${w}`)
  if (errors.length) {
    for (const e of errors) console.error(`decisions:check: ${e}`)
    return 1
  }
  console.log(`decisions:check: passed, ${count} records`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
