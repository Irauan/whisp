// backlog keeps open items and stories in docs/backlog.jsonl, one JSON object per line.
//
//   backlog list [--all] [--milestone <id>]
//   backlog add --text <text> --source <where it came from>
//   backlog add --story --text <text> --source <where> --milestone <id> --spec <path> --priority <n>
//   backlog take <id> --milestone <id>          an open item joins a milestone being specified
//   backlog ready <id> --spec <path> --priority <n>
//   backlog start <id> | review <id>
//   backlog done <id> --by <PR or commit>
//   backlog release --milestone <id>             every done story of the milestone becomes released
//   backlog priority <id> <n>                    only the user sets a priority (BL-5)
//   backlog drop <id> --reason <the user's reason>
//
// Items: open -> taken -> dropped or done. Stories: ready -> building -> review -> done -> released.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from './lib.mjs'
import { isMain, options } from './md.mjs'

export const BACKLOG = 'docs/backlog.jsonl'
export const STORY_STATUSES = ['ready', 'building', 'review', 'done', 'released']
const STATUSES = ['open', 'taken', ...STORY_STATUSES, 'dropped']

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
    if (['done', 'released'].includes(i.status) && !i.by) errors.push(`${at}: a done item needs the PR or commit`)
    if (STORY_STATUSES.includes(i.status) && i.status !== 'done' && i.kind !== 'story') errors.push(`${at}: only a story can be ${i.status}`)
    if (i.kind === 'story') {
      if (!i.milestone) errors.push(`${at}: a story needs a milestone`)
      if (!i.spec) errors.push(`${at}: a story needs a spec`)
      if (!Number.isInteger(i.priority)) errors.push(`${at}: a story needs an integer priority`)
    }
  }
  return errors
}

export function main(argv, root = repoRoot()) {
  const o = options(argv)
  const [cmd, id, arg] = o._
  const items = readBacklog(root)
  const fail = (m) => {
    console.error(`backlog: ${m}`)
    return 1
  }
  const str = (k) => (typeof o[k] === 'string' && o[k].trim() ? o[k].trim() : null)
  const int = (v) => (/^-?\d+$/.test(String(v ?? '')) ? Number(v) : null)

  if (cmd === 'list' || !cmd) {
    const shown = items.filter((i) => (o.all || !['dropped', 'released'].includes(i.status)) && (!str('milestone') || i.milestone === str('milestone')))
    shown.sort((a, b) => (a.priority ?? 1e9) - (b.priority ?? 1e9))
    for (const i of shown) console.log(`${i.id.padEnd(6)} ${i.status.padEnd(9)} ${String(i.priority ?? '').padEnd(4)} ${(i.milestone ?? '').padEnd(18)} ${i.text}`)
    console.log(`backlog: ${shown.length} shown of ${items.length}`)
    return 0
  }
  if (cmd === 'add') {
    if (!str('text') || !str('source')) return fail('--text and --source are required')
    const next = Math.max(0, ...items.map((i) => Number(i.id.slice(2)) || 0)) + 1
    let item = { id: `B-${next}`, status: 'open', text: str('text'), source: str('source') }
    if (o.story) {
      if (!str('milestone') || !str('spec') || int(o.priority) === null) return fail('a story needs --milestone, --spec and --priority')
      item = { id: item.id, kind: 'story', status: 'ready', text: item.text, source: item.source, milestone: str('milestone'), spec: str('spec'), priority: int(o.priority) }
    }
    write(root, [...items, item])
    console.log(`backlog: added ${item.id}`)
    return 0
  }
  if (cmd === 'release') {
    if (!str('milestone')) return fail('--milestone is required')
    const done = items.filter((i) => i.kind === 'story' && i.milestone === str('milestone'))
    const open = done.filter((i) => i.status !== 'done' && i.status !== 'released' && i.status !== 'dropped')
    if (open.length) return fail(`not every story is done: ${open.map((i) => i.id).join(', ')}`)
    for (const i of done) if (i.status === 'done') i.status = 'released'
    write(root, items)
    console.log(`backlog: ${str('milestone')} released`)
    return 0
  }
  const item = items.find((i) => i.id === id)
  if (!item) return fail(`no item ${id}`)
  const need = (from, to) => {
    if (!from.includes(item.status)) return fail(`${id} is ${item.status}; it must be ${from.join(' or ')} to become ${to}`)
    return 0
  }
  if (cmd === 'take') {
    if (!str('milestone')) return fail('--milestone is required')
    if (need(['open'], 'taken')) return 1
    Object.assign(item, { status: 'taken', milestone: str('milestone') })
  } else if (cmd === 'ready') {
    if (!str('spec') || int(o.priority) === null) return fail('--spec and --priority are required')
    if (need(['open', 'taken'], 'ready')) return 1
    if (!item.milestone && !str('milestone')) return fail('--milestone is required for an item no milestone took')
    Object.assign(item, { kind: 'story', status: 'ready', spec: str('spec'), priority: int(o.priority), milestone: item.milestone ?? str('milestone') })
  } else if (cmd === 'start') {
    if (need(['ready'], 'building')) return 1
    item.status = 'building'
  } else if (cmd === 'review') {
    if (need(['building'], 'review')) return 1
    item.status = 'review'
  } else if (cmd === 'done') {
    if (!str('by')) return fail('--by <PR or commit> is required')
    if (item.kind === 'story' && need(['review'], 'done')) return 1
    Object.assign(item, { status: 'done', by: str('by') })
  } else if (cmd === 'priority') {
    if (int(arg) === null) return fail('usage: backlog priority <id> <n>')
    item.priority = int(arg)
  } else if (cmd === 'drop') {
    if (!str('reason')) return fail("--reason is required: the user's reason")
    Object.assign(item, { status: 'dropped', reason: str('reason') })
  } else return fail('usage: list | add | take | ready | start | review | done | release | priority | drop')
  write(root, items)
  console.log(`backlog: ${id} is ${item.status}${item.priority !== undefined ? `, priority ${item.priority}` : ''}`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
