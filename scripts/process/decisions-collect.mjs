// decisions:collect copies the "Advisor decisions" of each merged story PR into
// docs/milestones/<id>/decisions-to-review.md, so the user sees them at acceptance (DEC-5, ACC-1).
//
//   decisions:collect --milestone <id> [--from <prs.json>] [--ignore 12,13] [--root <folder>]
//
// Without --from, it asks gh for the merged PRs to milestone/<id>. A merged PR without the
// section fails the run (exit 2), unless --ignore names it. "None" is a valid section.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from './lib.mjs'
import { gh, isMain, options } from './md.mjs'

/** The text under a heading named "Advisor decisions" (any level), up to the next heading of that level or higher. */
export function advisorSection(body) {
  const lines = (body ?? '').replace(/\r\n/g, '\n').split('\n')
  const start = lines.findIndex((l) => /^#{1,6}\s+Advisor decisions\s*$/i.test(l))
  if (start < 0) return null
  const level = lines[start].match(/^#+/)[0].length
  const end = lines.findIndex((l, i) => i > start && new RegExp(`^#{1,${level}}\\s`).test(l))
  return lines.slice(start + 1, end < 0 ? undefined : end).join('\n').trim()
}

export function collectDecisions(milestone, prs, ignore = new Set()) {
  const missing = []
  const parts = [`# ${milestone}: advisor decisions to review`, '', 'Written by `decisions:collect` from the merged story PRs. The user reads it at acceptance. A veto becomes a failing check and a new story.', '']
  for (const pr of [...prs].sort((a, b) => a.number - b.number)) {
    if (ignore.has(String(pr.number))) continue
    const sec = advisorSection(pr.body)
    if (sec === null) {
      missing.push(pr.number)
      continue
    }
    parts.push(`## #${pr.number} ${pr.title}`, '', sec || 'None', '')
  }
  return { text: `${parts.join('\n').trimEnd()}\n`, missing }
}

export function main(argv, runGh = gh) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  if (typeof o.milestone !== 'string') {
    console.error('decisions:collect: --milestone <id> is required')
    return 1
  }
  let prs
  if (typeof o.from === 'string') prs = JSON.parse(readFileSync(o.from, 'utf8'))
  else {
    const r = runGh(['pr', 'list', '--base', `milestone/${o.milestone}`, '--state', 'merged', '--limit', '200', '--json', 'number,title,body'], root)
    if (r.status !== 0) {
      console.error(`decisions:collect: gh failed: ${r.stderr.trim()}`)
      return 1
    }
    prs = JSON.parse(r.stdout)
  }
  const ignore = new Set(typeof o.ignore === 'string' ? o.ignore.split(',') : [])
  const { text, missing } = collectDecisions(o.milestone, prs, ignore)
  const file = join(root, 'docs/milestones', o.milestone, 'decisions-to-review.md')
  writeFileSync(file, text)
  console.log(`decisions:collect: wrote ${file}`)
  if (missing.length) {
    console.error(`decisions:collect: PRs without "Advisor decisions": ${missing.map((n) => `#${n}`).join(', ')}`)
    return 2
  }
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
