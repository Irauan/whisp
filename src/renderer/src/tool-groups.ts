import type { SessionSnapshot } from './session-view'

/**
 * The pure rules of the tool groups in the transcript (story S3 of m1b-next-step): which calls fold into one line, what
 * the line says, and whether a call runs. The grouping is a view of the entries. The saved entries stay one per call.
 */

type EntryView = SessionSnapshot['entries'][number]
export type Tool = Extract<EntryView['entry'], { kind: 'tool' }>
type Status = SessionSnapshot['status']

/** One call of a group: the ID of its entry and the entry. */
export interface ToolCall {
  id: string
  entry: Tool
}

/** A run of tool entries with no entry between them that shows something. Its ID is the ID of its first entry. */
export interface ToolGroupBlock {
  kind: 'tools'
  id: string
  calls: ToolCall[]
}

/** The transcript as it shows: an entry, or a group of tool calls. */
export type Block = { kind: 'entry'; item: EntryView } | ToolGroupBlock

/**
 * Folds the runs of tool entries into groups. Any entry that shows something ends a group: text of Claude, a thought, a
 * message of the user, a card, a notice, a plan with a marker. A plan entry with no marker shows nothing, so it does not
 * end the group (`marked` holds the IDs of the plans that show a marker).
 */
export function groupEntries(entries: readonly EntryView[], marked: ReadonlySet<string>): Block[] {
  const blocks: Block[] = []
  let open: ToolGroupBlock | null = null
  for (const item of entries) {
    if (item.entry.kind === 'tool') {
      if (open === null) {
        open = { kind: 'tools', id: item.id, calls: [] }
        blocks.push(open)
      }
      open.calls.push({ id: item.id, entry: item.entry })
      continue
    }
    blocks.push({ kind: 'entry', item })
    const quiet = item.entry.kind === 'plan' && !marked.has(item.id)
    if (!quiet) open = null
  }
  return blocks
}

/** True while the turn runs: the status of the session is `starting` or `working`. */
export const turnRuns = (status: Status): boolean => status === 'starting' || status === 'working'

/**
 * True for a call that runs: `pending` or `in_progress`, in a group of the turn that runs (`live`, see `liveGroupIds`).
 * A call that stays open after a crash of Aether runs no more, in the next turn too: no turn marked it.
 */
export const isRunningTool = (tool: Tool, live: boolean): boolean => live && (tool.status === 'pending' || tool.status === 'in_progress')

/** The IDs of the groups of the turn that runs: the groups after the last `user` entry, while the turn runs. */
export function liveGroupIds(blocks: readonly Block[], status: Status): Set<string> {
  const live = new Set<string>()
  if (!turnRuns(status)) return live
  const lastUser = blocks.findLastIndex((block) => block.kind === 'entry' && block.item.entry.kind === 'user')
  blocks.forEach((block, index) => {
    if (block.kind === 'tools' && index > lastUser) live.add(block.id)
  })
  return live
}

/** What the line says of a kind: the words for one call and for many, and the words while a call of the kind runs. */
interface Words {
  one: string
  many: (count: number) => string
  running: string
}

const OTHER: Words = { one: 'used a tool', many: (count) => `used ${count} tools`, running: 'Using a tool' }

const WORDS: Readonly<Record<string, Words>> = {
  execute: { one: 'ran a command', many: (count) => `ran ${count} commands`, running: 'Running a command' },
  read: { one: 'read a file', many: (count) => `read ${count} files`, running: 'Reading a file' },
  edit: { one: 'edited a file', many: (count) => `edited ${count} files`, running: 'Editing a file' },
  delete: { one: 'deleted a file', many: (count) => `deleted ${count} files`, running: 'Deleting a file' },
  move: { one: 'moved a file', many: (count) => `moved ${count} files`, running: 'Moving a file' },
  search: { one: 'searched once', many: (count) => `searched ${count} times`, running: 'Searching' },
  fetch: { one: 'fetched a page', many: (count) => `fetched ${count} pages`, running: 'Fetching a page' }
}

/** The kinds of the table. Any other kind (`think`, `switch_mode`, `other`, a new one) counts as one bucket. */
const bucketOf = (toolKind: string): string => (Object.hasOwn(WORDS, toolKind) ? toolKind : 'other')
const wordsOf = (bucket: string): Words => WORDS[bucket] ?? OTHER

const capitalized = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * The text of the group line, without the time. While a call runs, it names the running call in the present tense (or
 * "Running N tools" for two or more). Else it counts the calls by kind, in the order of their first call, and adds the
 * count of failed calls: "Ran 2 commands, read a file (1 failed)".
 */
export function summaryOf(calls: readonly Tool[], live: boolean): string {
  const running = calls.filter((call) => isRunningTool(call, live))
  if (running.length === 1 && running[0] !== undefined) return wordsOf(bucketOf(running[0].toolKind)).running
  if (running.length > 1) return `Running ${running.length} tools`

  const counts = new Map<string, number>()
  for (const call of calls) {
    const bucket = bucketOf(call.toolKind)
    counts.set(bucket, (counts.get(bucket) ?? 0) + 1)
  }
  const parts = [...counts].map(([bucket, count]) => (count === 1 ? wordsOf(bucket).one : wordsOf(bucket).many(count)))
  const failed = calls.filter((call) => call.status === 'failed').length
  return `${capitalized(parts.join(', '))}${failed > 0 ? ` (${failed} failed)` : ''}`
}

/** The time of a running group: whole seconds ("4 s"), then minutes and seconds from 60 s ("1 min 5 s"). */
export function elapsedText(milliseconds: number): string {
  const total = Math.max(0, Math.floor(milliseconds / 1000))
  return total < 60 ? `${total} s` : `${Math.floor(total / 60)} min ${total % 60} s`
}

/** True for a call that has something to open: a description of Claude or an output. */
export const hasDetails = (tool: Tool): boolean => (tool.description ?? '') !== '' || (tool.output ?? '') !== ''

/** The label of a row: the description of Claude, else the title. */
export const labelOf = (tool: Tool): string => (tool.description === undefined || tool.description === '' ? tool.title : tool.description)
