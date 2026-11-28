// The next-step card in the domain, the store, the transcript and the consumer of the updates of the agent
// (story S1 of m1b-next-step): the entry kind, N13, and the rules of "When the slice adds the card".
import { describe, expect, it } from 'vitest'
import type { AgentUpdate } from '../../building-blocks/agent.port'
import { openDatabase } from '../../building-blocks/database'
import { MIGRATIONS } from '../../building-blocks/migrations'
import { answeredNextStep, closedNextStep, entrySchema, nextStepEntry, type SessionEvent } from './entry'
import { recordAgentUpdateHandler } from './record-agent-update/record-agent-update.handler'
import { SessionStore } from './session.store'
import { Transcript } from './transcript.store'

type NextStepUpdate = Extract<AgentUpdate, { type: 'next-step' }>

const update = (part: Partial<NextStepUpdate> = {}): NextStepUpdate => ({
  type: 'next-step',
  toolId: 'tc1',
  recap: 'The toggle is in place.',
  ask: 'Commit the change now?',
  actions: ['Commit it', 'Check app first'],
  blocked: false,
  ...part
})

function setup() {
  const opened = openDatabase(':memory:', MIGRATIONS)
  if (!opened.ok) throw new Error(opened.error.message)
  const { database } = opened.value
  database.prepare("INSERT INTO profiles (id, name, created_at) VALUES ('p1', 'Personal', '2026-01-01')").run()
  const insert = database.prepare(
    "INSERT INTO sessions (id, profile_id, title, prompt, mode, source_path, model, created_at) VALUES (?, 'p1', 't', 'p', 'ask', 'C:\\work', 'default', '2026-01-01')"
  )
  insert.run('s1')
  insert.run('s2')
  const store = new SessionStore(database)
  const events: SessionEvent[] = []
  let count = 0
  const transcript = new Transcript(store, (event) => events.push(event), { now: () => new Date('2026-01-02T00:00:00.000Z') }, { next: () => `e${++count}` })
  const record = (sessionId: string, next: AgentUpdate) => recordAgentUpdateHandler({ transcript, store }, { sessionId, update: next })
  return { database, store, events, transcript, record }
}

describe('the entry kind next-step', () => {
  const entry = nextStepEntry(update())

  it('saves what the card shows, with the outcome open and no answer', () => {
    expect(entry).toEqual({
      kind: 'next-step',
      toolId: 'tc1',
      recap: 'The toggle is in place.',
      ask: 'Commit the change now?',
      actions: ['Commit it', 'Check app first'],
      blocked: false,
      outcome: 'open',
      answer: null
    })
    expect(entrySchema.parse(entry)).toEqual(entry)
  })

  it('accepts a null tool ID and one label, and each outcome', () => {
    for (const outcome of ['open', 'submitted', 'dismissed', 'replaced', 'superseded'] as const) {
      expect(entrySchema.safeParse({ ...entry, toolId: null, actions: ['Go'], outcome }).success).toBe(true)
    }
  })

  it.each([
    { actions: [] },
    { actions: ['a', 'b', 'c'] },
    { outcome: 'interrupted' },
    { outcome: 'open', answer: 1 },
    { blocked: 'yes' },
    { extra: true }
  ])('refuses the entry with %j', (part) => {
    expect(entrySchema.safeParse({ ...entry, ...part }).success).toBe(false)
  })

  it('closes with the reason, or with the label, and keeps the card text', () => {
    expect(closedNextStep(entry, 'dismissed')).toEqual({ ...entry, outcome: 'dismissed', answer: null })
    expect(closedNextStep(entry, 'replaced').outcome).toBe('replaced')
    expect(closedNextStep(entry, 'superseded').outcome).toBe('superseded')
    expect(answeredNextStep(entry, 'Commit it')).toEqual({ ...entry, outcome: 'submitted', answer: 'Commit it' })
  })
})

describe('SessionStore, the next-step queries', () => {
  it('finds the open next-step entry of a session, and no closed one', () => {
    const { store, transcript } = setup()
    expect(store.openNextStep('s1')).toBeNull()
    transcript.showNextStep('s1', update())
    expect(store.openNextStep('s1')).toEqual({ id: 'e1', entry: nextStepEntry(update()) })
    expect(store.openNextStep('s2')).toBeNull()
    const open = store.openNextStep('s1')
    if (!open) throw new Error('No open card.')
    transcript.closeNextStep('s1', open, (entry) => closedNextStep(entry, 'dismissed'))
    expect(store.openNextStep('s1')).toBeNull()
  })

  it('lists the sessions of a profile whose open card is blocked, and only while it is open', () => {
    const { store, transcript } = setup()
    transcript.showNextStep('s1', update({ blocked: true }))
    transcript.showNextStep('s2', update({ blocked: false }))
    expect(store.blockedNextStepIdsOf('p1')).toEqual(new Set(['s1']))
    expect(store.blockedNextStepIdsOf('other')).toEqual(new Set())
    const open = store.openNextStep('s1')
    if (!open) throw new Error('No open card.')
    transcript.closeNextStep('s1', open, (entry) => answeredNextStep(entry, 'Commit it'))
    expect(store.blockedNextStepIdsOf('p1')).toEqual(new Set())
  })
})

describe('Transcript, the next-step card', () => {
  it('adds the card after the last entry with the outcome open, and tells the window', () => {
    const { store, events, transcript } = setup()
    transcript.addEntry('s1', { kind: 'agent', text: 'Done.' })
    transcript.showNextStep('s1', update())
    expect(store.entriesOf('s1').map((view) => view.entry.kind)).toEqual(['agent', 'next-step'])
    expect(events.map((event) => event.change)).toEqual([
      { type: 'entry-added', entry: { id: 'e1', entry: { kind: 'agent', text: 'Done.' } } },
      { type: 'entry-added', entry: { id: 'e2', entry: nextStepEntry(update()) } }
    ])
  })

  it('closes an open card as superseded, in place, before it adds the new card', () => {
    const { store, events, transcript } = setup()
    transcript.showNextStep('s1', update())
    transcript.showNextStep('s1', update({ ask: 'Run the tests again?', actions: ['Run them'] }))
    const entries = store.entriesOf('s1')
    expect(entries.map((view) => [view.id, view.entry.kind === 'next-step' && view.entry.outcome])).toEqual([
      ['e1', 'superseded'],
      ['e2', 'open']
    ])
    expect(events.map((event) => event.change.type)).toEqual(['entry-added', 'entry-replaced', 'entry-added'])
    expect(events[1]?.change).toMatchObject({ type: 'entry-replaced', entry: { id: 'e1', entry: { outcome: 'superseded', answer: null } } })
  })

  it('replaces a card in place when it closes: same ID, same position', () => {
    const { store, events, transcript } = setup()
    transcript.showNextStep('s1', update())
    transcript.addEntry('s1', { kind: 'user', text: 'Hi' })
    const open = store.openNextStep('s1')
    if (!open) throw new Error('No open card.')
    transcript.closeNextStep('s1', open, (entry) => answeredNextStep(entry, 'Commit it'))
    expect(store.entriesOf('s1').map((view) => view.id)).toEqual(['e1', 'e2'])
    expect(events.at(-1)?.change).toMatchObject({ type: 'entry-replaced', entry: { id: 'e1', entry: { outcome: 'submitted', answer: 'Commit it' } } })
  })

  it('keeps the pending card of a turn in memory only: the last call wins, and taking it empties it', () => {
    const { store, events, transcript } = setup()
    transcript.setPendingNextStep('s1', update())
    transcript.setPendingNextStep('s1', update({ ask: 'Second?', actions: ['Yes'] }))
    expect(events).toEqual([])
    expect(store.entriesOf('s1')).toEqual([])
    expect(transcript.takePendingNextStep('s1')?.ask).toBe('Second?')
    expect(transcript.takePendingNextStep('s1')).toBeUndefined()
    transcript.setPendingNextStep('s1', update())
    transcript.dropPendingNextStep('s1')
    expect(transcript.takePendingNextStep('s1')).toBeUndefined()
  })

  it('keeps the card of one session apart from another', () => {
    const { transcript } = setup()
    transcript.setPendingNextStep('s1', update())
    expect(transcript.takePendingNextStep('s2')).toBeUndefined()
    expect(transcript.takePendingNextStep('s1')).toBeDefined()
  })

  it('forgets the pending card of a deleted session, and keeps no new one for it', () => {
    const { store, events, transcript } = setup()
    transcript.setPendingNextStep('s1', update())
    transcript.forget('s1')
    expect(transcript.takePendingNextStep('s1')).toBeUndefined()
    transcript.setPendingNextStep('s1', update())
    transcript.showNextStep('s1', update())
    expect(transcript.takePendingNextStep('s1')).toBeUndefined()
    expect(store.entriesOf('s1')).toEqual([])
    expect(events).toEqual([])
  })

  it('shows the card in the snapshot as a saved entry, with no open request: it is not a card of the agent', () => {
    const { transcript } = setup()
    transcript.showNextStep('s1', update())
    expect(transcript.snapshot('s1')).toMatchObject({ permissions: [], elicitations: [] })
    expect(transcript.openCardCount('s1')).toBe(0)
    expect(transcript.openCardIds('s1')).toEqual([])
  })
})

describe('recordAgentUpdateHandler, the update next-step', () => {
  it('keeps the card as pending while a turn runs, and adds no entry (N13: the last call of a turn wins)', () => {
    for (const status of ['starting', 'working'] as const) {
      const { store, transcript, record } = setup()
      transcript.setStatus('s1', status)
      record('s1', update())
      record('s1', update({ ask: 'Second?', actions: ['Yes'] }))
      expect(store.entriesOf('s1')).toEqual([])
      expect(transcript.takePendingNextStep('s1')).toMatchObject({ ask: 'Second?', actions: ['Yes'] })
    }
  })

  it('adds the card at once for a call outside a turn, and closes the open card as superseded (N14)', () => {
    const { store, transcript, record } = setup()
    record('s1', update())
    expect(store.openNextStep('s1')?.entry).toMatchObject({ ask: 'Commit the change now?', outcome: 'open' })
    record('s1', update({ ask: 'Run the tests again?', actions: ['Run them'] }))
    expect(store.entriesOf('s1').map((view) => view.entry.kind === 'next-step' && [view.entry.ask, view.entry.outcome])).toEqual([
      ['Commit the change now?', 'superseded'],
      ['Run the tests again?', 'open']
    ])
    expect(transcript.takePendingNextStep('s1')).toBeUndefined()
  })
})
