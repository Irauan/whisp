// decisions:check checks the decision records: architecture decisions (ADRs) in docs/adr/, and
// process and tooling decisions in docs/records/. One number sequence runs over both folders.
//
//   decisions:check [--root <folder>]
//
// Errors: a number used twice, a record without a Date, a Status or a Kind line, a Kind that does
// not belong in its folder.
// Warnings: a gap in the numbers (a record may live on a milestone branch), an open decision.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from './lib.mjs'
import { isMain, options } from './md.mjs'

/** Each folder of records and the kinds it holds. */
export const RECORD_DIRS = { 'docs/adr': ['architecture'], 'docs/records': ['process', 'tooling'] }

/** Every record of both folders: { name, dir, text }. */
export function readRecords(root) {
  const out = []
  for (const dir of Object.keys(RECORD_DIRS)) {
    const abs = join(root, dir)
    if (!existsSync(abs)) continue
    for (const name of readdirSync(abs).filter((f) => f.endsWith('.md'))) out.push({ name, dir, text: readFileSync(join(abs, name), 'utf8') })
  }
  return out
}

export function checkDecisions(files) {
  const errors = []
  const warnings = []
  const nums = new Map()
  for (const { name, dir, text } of files) {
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
    if (dir) {
      const kind = /^Kind:\s*([a-z]+)/m.exec(text)?.[1]
      if (!kind) errors.push(`${name}: no "Kind:" line (${RECORD_DIRS[dir].join(' or ')})`)
      else if (!RECORD_DIRS[dir].includes(kind)) errors.push(`${name}: kind ${kind} does not belong in ${dir}; move it to ${Object.keys(RECORD_DIRS).find((d) => RECORD_DIRS[d].includes(kind)) ?? 'the right folder'}`)
    }
  }
  const max = Math.max(0, ...nums.keys())
  for (let i = 1; i <= max; i++) if (!nums.has(i)) warnings.push(`number ${String(i).padStart(4, '0')} is missing here`)
  return { errors, warnings, count: nums.size }
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const { errors, warnings, count } = checkDecisions(readRecords(root))
  for (const w of warnings) console.log(`decisions:check: note: ${w}`)
  if (errors.length) {
    for (const e of errors) console.error(`decisions:check: ${e}`)
    return 1
  }
  console.log(`decisions:check: passed, ${count} records`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
