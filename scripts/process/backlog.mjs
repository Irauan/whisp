// backlog keeps the open items between milestones in docs/backlog.jsonl, one JSON object per line.
// The retrospective and acceptance add items; intake takes them (INT-2).
//
//   backlog list [--all]
//   backlog add --text <text> --source <where it came from>
//   backlog take <id> --milestone <id>
//   backlog drop <id> --reason <the user's reason>
//   backlog done <id> --by <PR or commit>
//
// Statuses: open, taken (needs milestone), dropped (needs reason), done (needs by).
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from './lib.mjs'
import { isMain, options } from './md.mjs'

export const BACKLOG = 'docs/backlog.jsonl'
const STATUSES = ['open', 'taken', 'dropped', 'done']

export function readBacklog(root) {
  const f = join(root, BACKLOG)
  if (!existsSync(f)) return []
  return readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l))
}

const write = (root, items) => writeFileSync(join(root, BACKLOG), items.map((i) => JSON.stringify(i)).join('\n') + (items.length ? '\n' : ''))

export function checkBacklog(items) {
  const errors = []
  const seen = new Set()
  for (const i of items) {
    const at = i.id ?? '(no id)'
    if (!/^B-\d+$/.test(i.id ?? '')) errors.push(`${at}: the id must be B-<n>`)
    if (seen.has(i.id)) errors.push(`${at}: the id is used twice`)
    seen.add(i.id)
    if (!i.text) errors.push(`${at}: no text`)
    if (!i.source) errors.push(`${at}: no source`)
    if (!STATUSES.includes(i.status)) errors.push(`${at}: status must be ${STATUSES.join(', ')}`)
    if (i.status === 'taken' && !i.milestone) errors.push(`${at}: a taken item needs a milestone`)
    if (i.status === 'dropped' && !i.reason) errors.push(`${at}: a dropped item needs the user's reason`)
    if (i.status === 'done' && !i.by) errors.push(`${at}: a done item needs the PR or commit`)
  }
  return errors
}

export function main(argv, root = repoRoot()) {
  const o = options(argv)
  const [cmd, id] = o._
  const items = readBacklog(root)
  const fail = (m) => {
    console.error(`backlog: ${m}`)
    return 1
  }
  const str = (k) => (typeof o[k] === 'string' && o[k].trim() ? o[k].trim() : null)
  if (cmd === 'list' || !cmd) {
    const shown = o.all ? items : items.filter((i) => i.status === 'open')
    for (const i of shown) console.log(`${i.id.padEnd(6)} ${i.status.padEnd(7)} ${i.milestone ?? ''}${i.milestone ? ' ' : ''}${i.text}  [${i.source}]`)
    console.log(`backlog: ${items.filter((i) => i.status === 'open').length} open of ${items.length}`)
    return 0
  }
  if (cmd === 'add') {
    if (!str('text') || !str('source')) return fail('--text and --source are required')
    const next = Math.max(0, ...items.map((i) => Number(i.id.slice(2)) || 0)) + 1
    const item = { id: `B-${next}`, status: 'open', text: str('text'), source: str('source') }
    write(root, [...items, item])
    console.log(`backlog: added ${item.id}`)
    return 0
  }
  const item = items.find((i) => i.id === id)
  if (!item) return fail(`no item ${id}`)
  if (cmd === 'take') {
    if (!str('milestone')) return fail('--milestone is required')
    if (item.status !== 'open') return fail(`${id} is ${item.status}${item.milestone ? ` by ${item.milestone}` : ''}`)
    Object.assign(item, { status: 'taken', milestone: str('milestone') })
  } else if (cmd === 'drop') {
    if (!str('reason')) return fail("--reason is required: the user's reason")
    Object.assign(item, { status: 'dropped', reason: str('reason') })
  } else if (cmd === 'done') {
    if (!str('by')) return fail('--by <PR or commit> is required')
    Object.assign(item, { status: 'done', by: str('by') })
  } else return fail('usage: list | add | take | drop | done')
  write(root, items)
  console.log(`backlog: ${id} is ${item.status}`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
