import { describe, expect, it } from 'vitest'
import type { AgentUpdate } from '../../building-blocks/agent.port'
import {
  entrySchema,
  failedTool,
  isDraft,
  isOpenTool,
  isSamePlan,
  mergeTool,
  noticeOfModeChange,
  noticeOfStop,
  planEntry,
  sessionEventSchema,
  changeSchema,
  toolEntry,
  type Entry,
  type ToolEntry
} from './entry'

const tool: ToolEntry = { kind: 'tool', toolId: 't1', title: 'Run it', toolKind: 'execute', status: 'in_progress' }

describe('entrySchema', () => {
  it.each<Entry>([
    { kind: 'user', text: 'Say hello' },
    { kind: 'user', text: '', images: [{ id: 'i1', mimeType: 'image/png' }] },
    { kind: 'user', text: 'Look', images: [{ id: 'i1', mimeType: 'image/png' }, { id: 'i2', mimeType: 'image/webp' }] },
    { kind: 'agent', text: 'Hello' },
    { kind: 'thought', text: 'hm' },
    tool,
    { kind: 'plan', steps: [{ text: 'One', status: 'pending' }, { text: 'Two', status: 'in_progress' }, { text: 'Three', status: 'completed' }] },
    { kind: 'notice', tone: 'error', text: 'Claude Code stopped.', code: 'agent-stopped' },
    { kind: 'notice', tone: 'info', text: 'Stopped.' }
  ])('accepts the entry %j', (entry) => {
    expect(entrySchema.parse(entry)).toEqual(entry)
  })

  it.each([
    null,
    {},
    { kind: 'user' },
    { kind: 'unknown', text: 'x' },
    { kind: 'user', text: 'x', extra: 1 },
    { kind: 'user', text: 'x', images: [] },
    { kind: 'user', text: 'x', images: [{ id: 'i1', mimeType: 'image/svg+xml' }] },
    { kind: 'user', text: 'x', images: [{ id: 'i1', mimeType: 'image/png', data: 'AAAA' }] },
    { kind: 'user', text: 'x', images: Array.from({ length: 11 }, (_, index) => ({ id: `i${index}`, mimeType: 'image/png' })) },
    { kind: 'tool', toolId: 't', title: 't', toolKind: 'k', status: 'done' },
    { kind: 'plan', steps: [{ text: 'One', status: 'done' }] },
    { kind: 'plan', steps: [{ text: 'One', status: 'pending', priority: 'high' }] },
    { kind: 'notice', tone: 'loud', text: 'x' }
  ])('refuses the entry %j', (entry) => {
    expect(entrySchema.safeParse(entry).success).toBe(false)
  })
})

describe('sessionEventSchema', () => {
  const entry = { id: 'e1', entry: { kind: 'user', text: 'Hi' } }
  it.each([
    { sessionId: 's1', revision: 1, change: { type: 'entry-added', entry } },
    { sessionId: 's1', revision: 2, change: { type: 'entry-text', id: 'e1', text: 'more' } },
    { sessionId: 's1', revision: 3, change: { type: 'entry-replaced', entry } },
    { sessionId: 's1', revision: 4, change: { type: 'status', status: 'working' } }
  ])('accepts the event %j', (event) => {
    expect(sessionEventSchema.safeParse(event).success).toBe(true)
  })

  it.each([
    null,
    { sessionId: 's1', revision: 0, change: { type: 'status', status: 'idle' } },
    { sessionId: 's1', revision: 1.5, change: { type: 'status', status: 'idle' } },
    { sessionId: 's1', revision: 1, change: { type: 'status', status: 'sleeping' } },
    { sessionId: 's1', revision: 1, change: { type: 'unknown' } },
    { revision: 1, change: { type: 'status', status: 'idle' } }
  ])('refuses the event %j', (event) => {
    expect(sessionEventSchema.safeParse(event).success).toBe(false)
  })
})

describe('tool entries', () => {
  it('builds a tool entry from a tool update of the agent', () => {
    expect(toolEntry({ type: 'tool', id: 't1', title: 'Run it', toolKind: 'execute', status: 'in_progress' })).toEqual(tool)
  })

  it('merges an update and keeps what the update leaves out', () => {
    expect(mergeTool(tool, { type: 'tool-update', id: 't1', title: null, toolKind: null, status: 'completed' })).toEqual({
      ...tool,
      status: 'completed'
    })
    expect(mergeTool(tool, { type: 'tool-update', id: 't1', title: 'Run the tests', toolKind: 'test', status: null })).toEqual({
      ...tool,
      title: 'Run the tests',
      toolKind: 'test'
    })
  })

  it('finds the tool calls that did not finish, and fails them', () => {
    expect(isOpenTool(tool)).toBe(true)
    expect(isOpenTool({ ...tool, status: 'pending' })).toBe(true)
    expect(isOpenTool({ ...tool, status: 'completed' })).toBe(false)
    expect(isOpenTool({ ...tool, status: 'failed' })).toBe(false)
    expect(isOpenTool({ kind: 'agent', text: 'x' })).toBe(false)
    expect(failedTool(tool)).toEqual({ ...tool, status: 'failed' })
  })
})

describe('tool entries, the description and the output (S3)', () => {
  const update = (part: Partial<Extract<AgentUpdate, { type: 'tool-update' }>> = {}): Extract<AgentUpdate, { type: 'tool-update' }> => ({
    type: 'tool-update',
    id: 't1',
    title: null,
    toolKind: null,
    status: null,
    ...part
  })

  it('reads an old tool entry with no description and no output, and an entry with both (T13)', () => {
    expect(entrySchema.parse(tool)).toEqual(tool)
    const full = { ...tool, status: 'completed', description: 'Print hi', output: 'hi' }
    expect(entrySchema.parse(full)).toEqual(full)
  })

  it('refuses a description of more than 501 characters, and an output of more than 20,100', () => {
    expect(entrySchema.safeParse({ ...tool, description: 'a'.repeat(501) }).success).toBe(true)
    expect(entrySchema.safeParse({ ...tool, description: 'a'.repeat(502) }).success).toBe(false)
    expect(entrySchema.safeParse({ ...tool, output: 'a'.repeat(20_100) }).success).toBe(true)
    expect(entrySchema.safeParse({ ...tool, output: 'a'.repeat(20_101) }).success).toBe(false)
  })

  it('saves the description and the output of the first announcement', () => {
    const entry = toolEntry({ type: 'tool', id: 't1', title: 'Run it', toolKind: 'execute', status: 'completed', description: 'Print hi', output: '```console\nhi\n```' })
    expect(entry).toEqual({ ...tool, status: 'completed', description: 'Print hi', output: 'hi' })
    expect(toolEntry({ type: 'tool', id: 't1', title: 'Run it', toolKind: 'execute', status: 'in_progress', description: null, output: null })).toEqual(tool)
  })

  it('keeps the saved description and output when an update gives null or none (the completed update has no rawInput)', () => {
    const described = { ...tool, description: 'Print hi' }
    expect(mergeTool(described, update({ status: 'completed', output: '```console\nhi\n```' }))).toEqual({ ...described, status: 'completed', output: 'hi' })
    const done = { ...described, status: 'completed' as const, output: 'hi' }
    expect(mergeTool(done, update({ description: null, output: null }))).toEqual(done)
    expect(mergeTool(done, update({ description: 'Other', output: 'more' }))).toEqual({ ...done, description: 'Other', output: 'more' })
  })

  it('does not save an empty output, so the row has no chevron (a fence with nothing in it, or only spaces)', () => {
    expect(mergeTool(tool, update({ output: '```\n```' }))).toEqual(tool)
    expect(mergeTool(tool, update({ output: '' }))).toEqual(tool)
    expect(mergeTool(tool, update({ description: '' }))).toEqual(tool)
  })

  it('cuts a description of 600 characters at 500, with "…" at the end (T15)', () => {
    const saved = mergeTool(tool, update({ description: 'd'.repeat(600) }))
    expect(saved.description).toBe(`${'d'.repeat(500)}…`)
    expect(entrySchema.safeParse(saved).success).toBe(true)
    expect(mergeTool(tool, update({ description: 'd'.repeat(500) })).description).toBe('d'.repeat(500))
  })

  it('cuts an output of 25,000 characters to its first 20,000, a new line and the cut line (T9)', () => {
    const saved = mergeTool(tool, update({ output: 'x'.repeat(25_000) }))
    expect(saved.output).toBe(`${'x'.repeat(20_000)}\n… (output cut at 20,000 characters)`)
    expect(entrySchema.safeParse(saved).success).toBe(true)
    expect(mergeTool(tool, update({ output: 'x'.repeat(20_000) })).output).toBe('x'.repeat(20_000))
  })

  it('removes the fence before it cuts, so a fenced output of 20,000 characters is not cut', () => {
    expect(mergeTool(tool, update({ output: `\`\`\`\n${'y'.repeat(20_000)}\n\`\`\`` })).output).toBe('y'.repeat(20_000))
  })

  it('removes a fence of four backticks, and the plain fence of a failed call (T16)', () => {
    expect(mergeTool(tool, update({ output: '````markdown\nline with ``` inside\nsecond\n````' })).output).toBe('line with ``` inside\nsecond')
    expect(mergeTool(tool, update({ status: 'failed', output: "```\nsrc/app.ts:12 'value' is never used.\n```\n" })).output).toBe("src/app.ts:12 'value' is never used.")
    expect(mergeTool(tool, update({ output: '```console\nhello-probe\n```' })).output).toBe('hello-probe')
  })

  it('keeps text that is no whole fence', () => {
    for (const text of ['```\nopen only', 'before\n```\nx\n```', '```\nx\n````', '````\nx\n```', 'plain `code` text', '```js\nx\n``` after', '```\na\n```\nb\n```', '```\na\n```\n\n```\nb\n```']) {
      expect(mergeTool(tool, update({ output: text })).output).toBe(text)
    }
  })
})

describe('planEntry', () => {
  it('keeps the three states of each step and drops everything else', () => {
    const entry = planEntry({
      type: 'plan',
      steps: [
        { text: 'One', status: 'completed' },
        { text: 'Two', status: 'in_progress' },
        { text: 'Three', status: 'pending' }
      ]
    })
    expect(entry).toEqual({
      kind: 'plan',
      steps: [
        { text: 'One', status: 'completed' },
        { text: 'Two', status: 'in_progress' },
        { text: 'Three', status: 'pending' }
      ]
    })
    expect(entrySchema.safeParse(entry).success).toBe(true)
  })
})

describe('noticeOfStop', () => {
  it('says "Stopped." for a cancel', () => {
    expect(noticeOfStop('cancelled')).toMatchObject({ kind: 'notice', tone: 'info', text: 'Stopped.' })
  })

  it('gives an error for a limit and for a refusal, and nothing for a normal end', () => {
    for (const reason of ['max_tokens', 'max_turn_requests', 'refusal']) {
      expect(noticeOfStop(reason)).toMatchObject({ tone: 'error' })
    }
    expect(noticeOfStop('end_turn')).toBeNull()
  })
})

describe('noticeOfModeChange', () => {
  it('says that Claude uses Accept edits when Aether asked for Auto and the agent reports Accept edits', () => {
    const notice = noticeOfModeChange('auto', 'accept-edits')
    expect(notice).toMatchObject({ kind: 'notice', tone: 'info', code: 'auto-fallback' })
    expect(notice?.text).toMatch(/\bAuto\b[\s\S]*\bAccept edits\b/)
    expect(entrySchema.safeParse(notice).success).toBe(true)
  })

  it.each([
    ['auto', 'auto'],
    ['auto', 'plan'],
    ['auto', 'ask'],
    ['plan', 'accept-edits'],
    ['ask', 'accept-edits'],
    ['approve-all', 'accept-edits'],
    ['accept-edits', 'accept-edits']
  ] as const)('gives no notice when Aether asked for %s and the agent reports %s', (asked, reported) => {
    expect(noticeOfModeChange(asked, reported)).toBeNull()
  })
})

describe('isDraft', () => {
  const draft = { entryCount: 0, agentSessionId: null, status: 'idle' } as const
  it('is true for a session that was never started', () => {
    expect(isDraft(draft)).toBe(true)
  })

  it.each([{ entryCount: 1 }, { agentSessionId: 'a1' }, { status: 'starting' }, { status: 'working' }] as const)(
    'is false after %j',
    (change) => {
      expect(isDraft({ ...draft, ...change })).toBe(false)
    }
  )
})

describe('isSamePlan', () => {
  const steps = (...items: [string, 'pending' | 'in_progress' | 'completed'][]) => items.map(([text, status]) => ({ text, status }))

  it('is progress when the texts are the same, in the same order, with other states', () => {
    const first = steps(['One', 'pending'], ['Two', 'pending'])
    const next = steps(['One', 'completed'], ['Two', 'in_progress'])
    expect(isSamePlan({ kind: 'plan', steps: first }, { kind: 'plan', steps: next })).toBe(true)
    expect(isSamePlan({ kind: 'plan', steps: first }, { kind: 'plan', steps: first })).toBe(true)
  })

  it('is a new plan when a text differs, the order differs, or the number of steps differs', () => {
    const base = { kind: 'plan' as const, steps: steps(['One', 'pending'], ['Two', 'pending']) }
    expect(isSamePlan(base, { kind: 'plan', steps: steps(['One', 'pending'], ['Three', 'pending']) })).toBe(false)
    expect(isSamePlan(base, { kind: 'plan', steps: steps(['Two', 'pending'], ['One', 'pending']) })).toBe(false)
    expect(isSamePlan(base, { kind: 'plan', steps: steps(['One', 'pending']) })).toBe(false)
    expect(isSamePlan(base, { kind: 'plan', steps: steps(['One', 'pending'], ['Two', 'pending'], ['Three', 'pending']) })).toBe(false)
    expect(isSamePlan(base, { kind: 'plan', steps: [] })).toBe(false)
  })

  it('compares the texts as exact strings', () => {
    const base = { kind: 'plan' as const, steps: steps(['One', 'pending']) }
    expect(isSamePlan(base, { kind: 'plan', steps: steps(['one', 'pending']) })).toBe(false)
    expect(isSamePlan(base, { kind: 'plan', steps: steps(['One ', 'pending']) })).toBe(false)
  })

  it('counts two plans with no steps as the same plan', () => {
    expect(isSamePlan({ kind: 'plan', steps: [] }, { kind: 'plan', steps: [] })).toBe(true)
  })
})

describe('the entry answers', () => {
  const entry = { kind: 'answers', card: 'question', toolId: null, outcome: 'open', rows: [{ question: 'Which runner?', answer: null }] }

  it.each(['open', 'submitted', 'skipped', 'stopped', 'withdrawn', 'exited', 'quit', 'interrupted'])('accepts the outcome %s', (outcome) => {
    expect(entrySchema.parse({ ...entry, outcome })).toEqual({ ...entry, outcome })
  })

  it.each([
    { ...entry, outcome: 'released' },
    { ...entry, card: 'dialog' },
    { ...entry, rows: [{ question: 'q' }] },
    { ...entry, rows: [{ question: 'q', answer: null, extra: 1 }] },
    { ...entry, extra: 1 },
    { kind: 'answers', card: 'decision', outcome: 'open', rows: [] }
  ])('refuses the entry %j', (bad) => {
    expect(entrySchema.safeParse(bad).success).toBe(false)
  })
})

describe('the changes of a card, the live mode and the model', () => {
  const view = { id: 'e1', entry: { kind: 'answers', card: 'decision', toolId: 't1', outcome: 'open', rows: [{ question: 'Run this command?', answer: null }] } }
  const permission = { id: 'r1', entryId: 'e1', toolId: 't1', title: 'npm test', toolKind: 'execute', locations: [], options: [{ id: 'yes', label: 'Yes', kind: 'allow-once' }] }

  it.each([
    { type: 'card-opened', entry: view, card: { kind: 'permission', permission } },
    { type: 'card-opened', entry: view, card: { kind: 'elicitation', elicitation: { id: 'f1', entryId: 'e1', toolId: null, message: 'm', fields: [], recommended: null } } },
    { type: 'card-closed', entry: view, id: 'r1' },
    { type: 'mode', mode: 'approve-all' },
    { type: 'model', model: 'claude-opus-5-5' },
    { type: 'title', title: 'Greeting test' }
  ])('accepts the change %j', (change) => {
    expect(changeSchema.parse(change)).toEqual(change)
  })

  it.each([
    { type: 'card-opened', entry: view },
    { type: 'card-opened', entry: view, card: { kind: 'dialog' } },
    { type: 'card-closed', entry: view },
    { type: 'mode', mode: 'interactive' },
    { type: 'model' },
    { type: 'title' },
    { type: 'title', title: 'Greeting test', extra: true }
  ])('refuses the change %j', (change) => {
    expect(changeSchema.safeParse(change).success).toBe(false)
  })
})
