import { describe, expect, it } from 'vitest'
import { elapsedText, groupEntries, hasDetails, isRunningTool, liveGroupIds, summaryOf, type ToolGroupBlock } from './tool-groups'
import type { SessionSnapshot } from './session-view'

type EntryView = SessionSnapshot['entries'][number]
type Tool = Extract<EntryView['entry'], { kind: 'tool' }>

const tool = (id: string, toolKind: string, status: Tool['status'] = 'completed', more: Partial<Tool> = {}): EntryView => ({
  id,
  entry: { kind: 'tool', toolId: id, title: `Title of ${id}`, toolKind, status, ...more }
})
const agent = (id: string): EntryView => ({ id, entry: { kind: 'agent', text: id } })
const user = (id: string): EntryView => ({ id, entry: { kind: 'user', text: id } })
const plan = (id: string): EntryView => ({ id, entry: { kind: 'plan', steps: [{ text: 'One', status: 'pending' }] } })
const card = (id: string): EntryView => ({ id, entry: { kind: 'answers', card: 'decision', toolId: null, outcome: 'open', rows: [] } })
const toolOf = (view: EntryView): Tool => {
  if (view.entry.kind !== 'tool') throw new Error('not a tool entry')
  return view.entry
}
const tools = (...views: EntryView[]) => views.map(toolOf)
const none = new Set<string>()

describe('groupEntries', () => {
  it('folds a run of tool entries into one group, and keeps every other entry as it is', () => {
    const entries = [user('u1'), tool('a', 'read'), tool('b', 'execute'), agent('x'), tool('c', 'read')]
    const blocks = groupEntries(entries, none)
    expect(blocks.map((block) => (block.kind === 'tools' ? block.calls.map((call) => call.id) : block.item.id))).toEqual(['u1', ['a', 'b'], 'x', ['c']])
  })

  it('makes a group of one call, with the ID of its first entry', () => {
    const [block] = groupEntries([tool('a', 'read')], none)
    expect(block).toMatchObject({ kind: 'tools', id: 'a', calls: [{ id: 'a' }] })
  })

  it('ends a group at each entry that shows something: a card between two calls makes two groups (T6)', () => {
    const blocks = groupEntries([tool('a', 'execute'), card('c1'), tool('b', 'read'), card('c2')], none)
    expect(blocks.map((block) => block.kind)).toEqual(['tools', 'entry', 'tools', 'entry'])
  })

  it('does not end a group at a plan entry that shows nothing, but ends it at a plan with a marker', () => {
    const quiet = groupEntries([tool('a', 'read'), plan('p1'), tool('b', 'read')], none)
    expect(quiet.filter((block): block is ToolGroupBlock => block.kind === 'tools').map((block) => block.calls.length)).toEqual([2])
    const marked = groupEntries([tool('a', 'read'), plan('p1'), tool('b', 'read')], new Set(['p1']))
    expect(marked.filter((block): block is ToolGroupBlock => block.kind === 'tools').map((block) => block.calls.length)).toEqual([1, 1])
  })

  it('gives a stable ID to a group that gets more calls', () => {
    const before = groupEntries([tool('a', 'read')], none)[0]
    const after = groupEntries([tool('a', 'read'), tool('b', 'read')], none)[0]
    expect(before?.kind === 'tools' && after?.kind === 'tools' && before.id === after.id).toBe(true)
  })
})

describe('isRunningTool', () => {
  it('is true for a pending or in progress call in a group of the turn that runs', () => {
    expect(isRunningTool(toolOf(tool('a', 'read', 'pending')), true)).toBe(true)
    expect(isRunningTool(toolOf(tool('a', 'read', 'in_progress')), true)).toBe(true)
    expect(isRunningTool(toolOf(tool('a', 'read', 'completed')), true)).toBe(false)
    expect(isRunningTool(toolOf(tool('a', 'read', 'failed')), true)).toBe(false)
  })

  it('is false outside a group of the turn that runs, also for a call that stays in progress (T18)', () => {
    expect(isRunningTool(toolOf(tool('a', 'execute', 'in_progress')), false)).toBe(false)
    expect(isRunningTool(toolOf(tool('a', 'execute', 'pending')), false)).toBe(false)
  })

  it('is false for a call that a crash left in progress in an earlier turn, while a later turn runs (review S-1)', () => {
    const blocks = groupEntries([tool('old', 'execute', 'in_progress'), user('u'), tool('a', 'read', 'completed')], none)
    const live = liveGroupIds(blocks, 'working')
    const [first, second] = blocks.filter((block): block is ToolGroupBlock => block.kind === 'tools')
    expect(first && summaryOf(first.calls.map((call) => call.entry), live.has(first.id))).toBe('Ran a command')
    expect(second && summaryOf(second.calls.map((call) => call.entry), live.has(second.id))).toBe('Read a file')
  })
})

describe('a kind named like a property of Object', () => {
  it('counts as a tool (review M-1)', () => {
    expect(summaryOf(tools(tool('a', 'constructor'), tool('b', 'toString')), false)).toBe('Used 2 tools')
  })
})

describe('summaryOf, no call runs', () => {
  const say = (kinds: string[], status: Tool['status'][] = []) => summaryOf(tools(...kinds.map((kind, index) => tool(`t${index}`, kind, status[index] ?? 'completed'))), false)

  it('counts the calls of each kind, in the order of their first call', () => {
    expect(say(['execute', 'execute'])).toBe('Ran 2 commands')
    expect(say(['execute'])).toBe('Ran a command')
    expect(say(['read', 'execute', 'read'])).toBe('Read 2 files, ran a command')
    expect(say(['search', 'read'])).toBe('Searched once, read a file')
  })

  it('names each kind of the table, one call and many', () => {
    const table: [string, string, string][] = [
      ['execute', 'Ran a command', 'Ran 3 commands'],
      ['read', 'Read a file', 'Read 3 files'],
      ['edit', 'Edited a file', 'Edited 3 files'],
      ['delete', 'Deleted a file', 'Deleted 3 files'],
      ['move', 'Moved a file', 'Moved 3 files'],
      ['search', 'Searched once', 'Searched 3 times'],
      ['fetch', 'Fetched a page', 'Fetched 3 pages'],
      ['other', 'Used a tool', 'Used 3 tools']
    ]
    for (const [kind, one, many] of table) {
      expect(say([kind])).toBe(one)
      expect(say([kind, kind, kind])).toBe(many)
    }
  })

  it('counts think, switch_mode, other and an unknown kind together as tools', () => {
    expect(say(['think', 'other', 'switch_mode', 'something-new'])).toBe('Used 4 tools')
    expect(say(['read', 'think', 'other'])).toBe('Read a file, used 2 tools')
  })

  it('adds the count of failed calls at the end (T4)', () => {
    expect(say(['read', 'execute', 'search'], ['completed', 'failed', 'completed'])).toBe('Read a file, ran a command, searched once (1 failed)')
    expect(say(['execute', 'execute', 'execute'], ['failed', 'failed', 'completed'])).toBe('Ran 3 commands (2 failed)')
  })

  it('counts a call that stays in progress after a crash by its kind, and not as failed (T18)', () => {
    expect(say(['execute', 'read'], ['in_progress', 'completed'])).toBe('Ran a command, read a file')
    expect(say(['execute'], ['pending'])).toBe('Ran a command')
  })
})

describe('summaryOf, a call runs', () => {
  const running = (kind: string, status: Tool['status'] = 'in_progress') => tool('r', kind, status)

  it('names the running call in the present tense', () => {
    const table: [string, string][] = [
      ['execute', 'Running a command'],
      ['read', 'Reading a file'],
      ['edit', 'Editing a file'],
      ['delete', 'Deleting a file'],
      ['move', 'Moving a file'],
      ['search', 'Searching'],
      ['fetch', 'Fetching a page'],
      ['think', 'Using a tool'],
      ['other', 'Using a tool'],
      ['whatever', 'Using a tool']
    ]
    for (const [kind, text] of table) expect(summaryOf(tools(running(kind)), true)).toBe(text)
  })

  it('also names a pending call, and uses the running call only, not the finished ones', () => {
    expect(summaryOf(tools(tool('a', 'read'), running('execute', 'pending')), true)).toBe('Running a command')
  })

  it('says "Running N tools" for two or more running calls', () => {
    expect(summaryOf(tools(running('execute'), tool('b', 'read', 'pending'), tool('c', 'read')), true)).toBe('Running 2 tools')
  })
})

describe('elapsedText', () => {
  it('shows whole seconds under a minute, then minutes and seconds', () => {
    expect(elapsedText(0)).toBe('0 s')
    expect(elapsedText(999)).toBe('0 s')
    expect(elapsedText(4_200)).toBe('4 s')
    expect(elapsedText(59_999)).toBe('59 s')
    expect(elapsedText(60_000)).toBe('1 min 0 s')
    expect(elapsedText(65_000)).toBe('1 min 5 s')
    expect(elapsedText(3_725_000)).toBe('62 min 5 s')
  })

  it('never shows a negative time', () => {
    expect(elapsedText(-500)).toBe('0 s')
  })
})

describe('hasDetails', () => {
  it('is true for a call with a description or an output, false for an old entry (T13)', () => {
    expect(hasDetails(toolOf(tool('a', 'read')))).toBe(false)
    expect(hasDetails(toolOf(tool('a', 'execute', 'completed', { description: 'Print' })))).toBe(true)
    expect(hasDetails(toolOf(tool('a', 'execute', 'completed', { output: 'x' })))).toBe(true)
    expect(hasDetails(toolOf(tool('a', 'execute', 'completed', { output: '' })))).toBe(false)
  })
})

describe('liveGroupIds', () => {
  it('is the groups after the last user entry, while the session starts or works', () => {
    const blocks = groupEntries([tool('old', 'read'), user('u1'), tool('a', 'read'), agent('x'), tool('b', 'read')], none)
    expect([...liveGroupIds(blocks, 'working')]).toEqual(['a', 'b'])
    expect([...liveGroupIds(blocks, 'starting')]).toEqual(['a', 'b'])
  })

  it('is empty while the session is idle', () => {
    expect(liveGroupIds(groupEntries([user('u1'), tool('a', 'read')], none), 'idle').size).toBe(0)
  })

  it('counts every group when no user entry came before', () => {
    expect([...liveGroupIds(groupEntries([tool('a', 'read')], none), 'working')]).toEqual(['a'])
  })
})
