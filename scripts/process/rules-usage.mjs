// rules:usage counts how often each rule id is cited, so the retrospective can remove rules
// nobody uses (BUD-12, RETRO-4).
//
//   rules:usage [--in <file or folder>]... [--from <prs.json>] [--root <folder>]
//
// By default it reads docs/features/ and docs/milestones/. --from adds PR bodies (gh pr list --json body).
// It prints each rule with its count, and the rules with no citation. It never fails.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { FEATURE_ROOTS, PROCESS_DIR, expand, repoRoot, ruleIds } from './lib.mjs'
import { isMain } from './md.mjs'

export function countCitations(ids, texts) {
  const counts = Object.fromEntries(ids.map((id) => [id, 0]))
  for (const t of texts) {
    for (const id of ids) {
      const re = new RegExp(`(^|[^A-Za-z0-9-])${id}(?![0-9])`, 'g')
      counts[id] += (t.match(re) ?? []).length
    }
  }
  return counts
}

function textsIn(path) {
  if (!existsSync(path)) return []
  if (statSync(path).isFile()) return [readFileSync(path, 'utf8')]
  return readdirSync(path).flatMap((e) => textsIn(join(path, e)))
}

export function main(argv) {
  const ins = argv.flatMap((a, i) => (a === '--in' ? [argv[i + 1]] : []))
  const from = argv[argv.indexOf('--from') + 1]
  const root = argv.includes('--root') ? argv[argv.indexOf('--root') + 1] : repoRoot()
  const ruleFiles = [...new Set([...expand(root, 'nodes/*.md'), ...expand(root, '*.md')])]
  const ids = ruleFiles.flatMap((f) => ruleIds(readFileSync(join(root, f), 'utf8')))
  const sources = ins.length ? ins : FEATURE_ROOTS.map((d) => join(root, d)).filter((d) => existsSync(d))
  const texts = sources.flatMap(textsIn)
  if (argv.includes('--from')) texts.push(...JSON.parse(readFileSync(from, 'utf8')).map((p) => p.body ?? ''))
  const counts = countCitations(ids, texts)
  for (const [id, n] of Object.entries(counts).sort((a, b) => b[1] - a[1])) if (n) console.log(`${id.padEnd(10)} ${n}`)
  const unused = ids.filter((id) => counts[id] === 0)
  console.log(`\nrules:usage: ${ids.length - unused.length} of ${ids.length} rules cited in ${PROCESS_DIR} sources read.`)
  if (unused.length) console.log(`Not cited: ${unused.join(', ')}`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
