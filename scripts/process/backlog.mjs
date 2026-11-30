// backlog keeps open items and stories in docs/backlog.jsonl, one JSON object per line.
//
//   backlog list [--all] [--feature <id>]
//   backlog add --text <text> --source <where it came from>
//   backlog add --story --draft --text <text> --source <where> --feature <id>   a story drafted at a brief
//   backlog add --story --text <text> --source <where> --feature <id> --spec <path> --priority <n>
//   backlog add --debt --text <text> --source <report> --rule <ARCH-n or ADR> --evidence <file:line> --fix <text> --size S|M|L
//                                                technical debt from the architecture conformance (2.11)
//   backlog take <id> --feature <id>            an open item joins a feature being specified
//   backlog ready <id> --spec <path> --priority <n>   an open, taken or draft item becomes a ready story
//   backlog start <id> | review <id>
//   backlog done <id> --by <PR or commit>
//   backlog release --feature <id>               every done story of the feature becomes released
//   backlog priority <id> <n>                    only the user sets a priority (BL-5)
//   backlog drop <id> --reason <the user's reason>
//
// Items: open -> taken -> dropped or done. Stories: draft -> ready -> building -> review -> done -> released.
// A draft story names its feature only; the engine never starts it. The design makes it ready or drops it.
// Items name their feature in `feature`; items from before 2.9 use `milestone`, and both are read.
// --milestone is accepted for --feature.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { featureOption, itemFeature, repoRoot } from './lib.mjs'
import { isMain, options } from './md.mjs'

export const BACKLOG = 'docs/backlog.jsonl'
export const STORY_STATUSES = ['ready', 'building', 'review', 'done', 'released']
const STATUSES = ['open', 'taken', 'draft', ...STORY_STATUSES, 'dropped']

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
    if (i.status === 'taken' && !itemFeature(i)) errors.push(`${at}: a taken item needs a feature`)
    if (i.status === 'draft' && i.kind !== 'story') errors.push(`${at}: only a story can be draft`)
    if (i.status === 'dropped' && !i.reason) errors.push(`${at}: a dropped item needs the user's reason`)
    if (['done', 'released'].includes(i.status) && !i.by) errors.push(`${at}: a done item needs the PR or commit`)
    if (STORY_STATUSES.includes(i.status) && i.status !== 'done' && i.kind !== 'story') errors.push(`${at}: only a story can be ${i.status}`)
    if (i.kind === 'debt') {
      for (const k of ['rule', 'evidence', 'fix']) if (!i[k]) errors.push(`${at}: a debt item needs ${k}`)
      if (!['S', 'M', 'L'].includes(i.size)) errors.push(`${at}: a debt item needs size S, M or L`)
    }
    if (i.kind === 'story') {
      if (!itemFeature(i)) errors.push(`${at}: a story needs a feature`)
      if (i.status !== 'draft' && i.status !== 'dropped' && !i.spec) errors.push(`${at}: a story needs a spec`)
      if (i.status !== 'draft' && i.status !== 'dropped' && !Number.isInteger(i.priority)) errors.push(`${at}: a story needs an integer priority`)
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
  const feature = featureOption(o)
  const int = (v) => (/^-?\d+$/.test(String(v ?? '')) ? Number(v) : null)

  if (cmd === 'list' || !cmd) {
    const shown = items.filter((i) => (o.all || !['dropped', 'released'].includes(i.status)) && (!feature || itemFeature(i) === feature))
    shown.sort((a, b) => (a.priority ?? 1e9) - (b.priority ?? 1e9))
    for (const i of shown) console.log(`${i.id.padEnd(6)} ${i.status.padEnd(9)} ${String(i.priority ?? '').padEnd(4)} ${(itemFeature(i) ?? '').padEnd(18)} ${i.text}`)
    console.log(`backlog: ${shown.length} shown of ${items.length}`)
    return 0
  }
  if (cmd === 'add') {
    if (!str('text') || !str('source')) return fail('--text and --source are required')
    const next = Math.max(0, ...items.map((i) => Number(i.id.slice(2)) || 0)) + 1
    let item = { id: `B-${next}`, status: 'open', text: str('text'), source: str('source') }
    if (o.story && o.draft) {
      if (!feature) return fail('a draft story needs --feature')
      item = { id: item.id, kind: 'story', status: 'draft', text: item.text, source: item.source, feature }
    } else if (o.debt) {
      if (!str('rule') || !str('evidence') || !str('fix') || !str('size')) return fail('a debt item needs --rule, --evidence, --fix and --size')
      item = { ...item, kind: 'debt', rule: str('rule'), evidence: str('evidence'), fix: str('fix'), size: str('size') }
    } else if (o.story) {
      if (!feature || !str('spec') || int(o.priority) === null) return fail('a story needs --feature, --spec and --priority')
      item = { id: item.id, kind: 'story', status: 'ready', text: item.text, source: item.source, feature, spec: str('spec'), priority: int(o.priority) }
    }
    write(root, [...items, item])
    console.log(`backlog: added ${item.id}`)
    return 0
  }
  if (cmd === 'release') {
    if (!feature) return fail('--feature is required')
    const done = items.filter((i) => i.kind === 'story' && itemFeature(i) === feature && i.status !== 'draft')
    const open = done.filter((i) => i.status !== 'done' && i.status !== 'released' && i.status !== 'dropped')
    if (open.length) return fail(`not every story is done: ${open.map((i) => i.id).join(', ')}`)
    for (const i of done) if (i.status === 'done') i.status = 'released'
    write(root, items)
    console.log(`backlog: ${feature} released`)
    return 0
  }
  const item = items.find((i) => i.id === id)
  if (!item) return fail(`no item ${id}`)
  const need = (from, to) => {
    if (!from.includes(item.status)) return fail(`${id} is ${item.status}; it must be ${from.join(' or ')} to become ${to}`)
    return 0
  }
  if (cmd === 'take') {
    if (!feature) return fail('--feature is required')
    if (need(['open'], 'taken')) return 1
    Object.assign(item, { status: 'taken', feature })
    delete item.milestone
  } else if (cmd === 'ready') {
    if (!str('spec') || int(o.priority) === null) return fail('--spec and --priority are required')
    if (need(['open', 'taken', 'draft'], 'ready')) return 1
    if (!itemFeature(item) && !feature) return fail('--feature is required for an item no feature took')
    const owner = itemFeature(item) ?? feature
    delete item.milestone
    Object.assign(item, { kind: 'story', status: 'ready', spec: str('spec'), priority: int(o.priority), feature: owner })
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
