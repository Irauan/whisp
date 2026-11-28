import { describe, expect, it } from 'vitest'
import { commandsEventSchema, pairKeyOf, type CommandsEvent } from './commands'
import { CommandsStore } from './commands.store'

const LIST = [
  { name: 'review', description: 'Review a pull request.', hint: '[pr]' },
  { name: 'compact', description: 'Keep a summary.', hint: '' }
]
const A = { sessionId: 'a' }
const B = { sessionId: 'b' }
const PAIR = 'p1|c:\\work'

function setup() {
  const events: CommandsEvent[] = []
  return { events, store: new CommandsStore((event) => events.push(event)) }
}

describe('CommandsStore, rules 4 to 8 of story S1 of m2-slash-menu', () => {
  it('has no list and no agent for an owner that it does not know', () => {
    expect(setup().store.of(A)).toEqual({ state: 'no-agent', commands: [] })
  })

  it('sends one event with the whole list and the state at each change, and each event matches the contract', () => {
    const { store, events } = setup()
    store.state(A, 'loading', PAIR)
    store.set(A, PAIR, LIST)
    store.state(A, 'no-agent')
    expect(events).toEqual([
      { owner: A, state: 'loading', commands: [] },
      { owner: A, state: 'ready', commands: LIST },
      { owner: A, state: 'no-agent', commands: LIST }
    ])
    for (const event of events) expect(commandsEventSchema.safeParse(event).success).toBe(true)
  })

  it('replaces the list of an owner with a later list, and the last list of the pair follows', () => {
    const { store } = setup()
    store.set(A, PAIR, LIST)
    store.set(A, PAIR, [])
    expect(store.of(A)).toEqual({ state: 'ready', commands: [] })
    expect(store.lastOf(PAIR)).toEqual([])
  })

  it('shows the last list of the pair, not the stale list of the process, when the process starts again', () => {
    const { store } = setup()
    store.set(A, PAIR, LIST)
    store.state(A, 'no-agent')
    store.state(A, 'loading', PAIR)
    store.set(B, PAIR, [LIST[1]!])
    expect(store.of(A)).toEqual({ state: 'loading', commands: [LIST[1]] })
  })

  it('keeps the pair key of the owner when a state comes with no pair key', () => {
    const { store } = setup()
    store.state(A, 'loading', PAIR)
    store.state(A, 'no-agent')
    expect(store.pairKeyOf(A)).toBe(PAIR)
  })

  it('forgets an owner but keeps the last list of its pair', () => {
    const { store } = setup()
    store.set(A, PAIR, LIST)
    store.forget(A)
    expect(store.has(A)).toBe(false)
    expect(store.of(A)).toEqual({ state: 'no-agent', commands: [] })
    expect(store.lastOf(PAIR)).toEqual(LIST)
  })

  it('names the owner of a draft apart from a session with the same ID', () => {
    const { store } = setup()
    store.set({ draftId: 'a' }, PAIR, LIST)
    expect(store.has(A)).toBe(false)
    expect(store.has({ draftId: 'a' })).toBe(true)
  })
})

describe('pairKeyOf', () => {
  it('gives one key for one folder, whatever the slash and the letter case', () => {
    expect(pairKeyOf('p1', 'C:\\Work\\Repo\\')).toBe(pairKeyOf('p1', 'c:/work/repo'))
    expect(pairKeyOf('p1', 'c:\\work')).not.toBe(pairKeyOf('p2', 'c:\\work'))
  })
})
