import { describe, expect, it } from 'vitest'
import { openDatabase } from '../../../building-blocks/database'
import { MIGRATIONS } from '../../../building-blocks/migrations'
import { answeredNextStep, nextStepEntry, type SessionEvent } from '../entry'
import { SessionStore } from '../session.store'
import { Transcript } from '../transcript.store'
import { dismissNextStep } from './dismiss-next-step.contract'
import { dismissNextStepHandler } from './dismiss-next-step.handler'

const card = nextStepEntry({
  type: 'next-step',
  toolId: 'tc1',
  recap: 'The toggle is in place.',
  ask: 'Commit the change now?',
  actions: ['Commit it', 'Check app first'],
  blocked: true
})

function setup() {
  const opened = openDatabase(':memory:', MIGRATIONS)
  if (!opened.ok) throw new Error(opened.error.message)
  const { database } = opened.value
  database.prepare("INSERT INTO profiles (id, name, created_at) VALUES ('p1', 'Personal', '2026-01-01')").run()
  database
    .prepare("INSERT INTO sessions (id, profile_id, title, prompt, mode, source_path, model, created_at) VALUES ('s1', 'p1', 't', 'p', 'ask', 'C:\\work', 'default', '2026-01-01')")
    .run()
  const store = new SessionStore(database)
  const events: SessionEvent[] = []
  let count = 0
  const transcript = new Transcript(store, (event) => events.push(event), { now: () => new Date('2026-01-02T00:00:00.000Z') }, { next: () => `e${++count}` })
  transcript.showNextStep('s1', { type: 'next-step', toolId: 'tc1', recap: card.recap, ask: card.ask, actions: card.actions, blocked: true })
  events.length = 0
  return { store, transcript, events, dismiss: (input: { id: string; entryId: string }) => dismissNextStepHandler({ store, transcript }, input) }
}

describe('sessions.dismiss-next-step', () => {
  it('closes the open card as dismissed, in place, and tells the window', () => {
    const { store, events, dismiss } = setup()
    const result = dismiss({ id: 's1', entryId: 'e1' })
    expect(result).toEqual({ ok: true, value: {} })
    expect(dismissNextStep.output.safeParse(result).success).toBe(true)
    expect(store.entriesOf('s1')).toEqual([{ id: 'e1', entry: { ...card, outcome: 'dismissed', answer: null } }])
    expect(events.map((event) => event.change)).toEqual([{ type: 'entry-replaced', entry: { id: 'e1', entry: { ...card, outcome: 'dismissed', answer: null } } }])
    expect(store.openNextStep('s1')).toBeNull()
  })

  it('refuses a card that closed already, with next-step-closed, and changes nothing (N17)', () => {
    const { store, transcript, events, dismiss } = setup()
    const open = store.openNextStep('s1')
    if (!open) throw new Error('No card.')
    transcript.closeNextStep('s1', open, (entry) => answeredNextStep(entry, 'Commit it'))
    events.length = 0
    expect(dismiss({ id: 's1', entryId: 'e1' })).toMatchObject({ ok: false, error: { code: 'next-step-closed' } })
    expect(dismiss({ id: 's1', entryId: 'e1' })).toMatchObject({ ok: false, error: { code: 'next-step-closed' } })
    expect(store.entriesOf('s1')[0]?.entry).toMatchObject({ outcome: 'submitted', answer: 'Commit it' })
    expect(events).toEqual([])
  })

  it('refuses an entry that is not the open card, and a session that does not exist', () => {
    const { dismiss } = setup()
    expect(dismiss({ id: 's1', entryId: 'other' })).toMatchObject({ ok: false, error: { code: 'next-step-closed' } })
    expect(dismiss({ id: 'nope', entryId: 'e1' })).toMatchObject({ ok: false, error: { code: 'not-found' } })
  })

  it('refuses an entry of another kind', () => {
    const { store, transcript, dismiss } = setup()
    const view = transcript.addEntry('s1', { kind: 'user', text: 'Hi' })
    expect(view).not.toBeNull()
    expect(dismiss({ id: 's1', entryId: view?.id ?? '' })).toMatchObject({ ok: false, error: { code: 'next-step-closed' } })
    expect(store.openNextStep('s1')?.id).toBe('e1')
  })

  it('has the contract of the registry: errors and examples', () => {
    expect(dismissNextStep.name).toBe('sessions.dismiss-next-step')
    expect(dismissNextStep.errors).toEqual(['not-found', 'next-step-closed'])
    for (const valid of dismissNextStep.examples.valid) expect(dismissNextStep.input.safeParse(valid).success).toBe(true)
    for (const invalid of dismissNextStep.examples.invalid) expect(dismissNextStep.input.safeParse(invalid).success).toBe(false)
  })
})
