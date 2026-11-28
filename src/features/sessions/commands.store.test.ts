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
      { owner: A, state: 'loading', commands: [], revision: 1 },
      { owner: A, state: 'ready', commands: LIST, revision: 2 },
      { owner: A, state: 'no-agent', commands: LIST, revision: 3 }
    ])
    for (const event of events) expect(commandsEventSchema.safeParse(event).success).toBe(true)
  })

  it('K1: counts a revision for each owner, apart from the others, and keeps `of` as the state and the list only', () => {
    const { store, events } = setup()
    expect(store.revisionOf(A)).toBe(0)
    store.state(A, 'loading', 'p-a')
    store.state(B, 'loading', 'p-b')
    store.set(A, 'p-a', LIST)
    expect(store.revisionOf(A)).toBe(2)
    expect(store.revisionOf(B)).toBe(1)
    expect(Object.keys(store.of(A)).sort()).toEqual(['commands', 'state'])
    expect(events.filter((event) => 'sessionId' in event.owner && event.owner.sessionId === 'a').map((event) => event.revision)).toEqual([1, 2])
  })

  it('L4: a new list of a pair also goes to the other owners of the pair that are loading or have no agent, and not to a ready owner or another pair', () => {
    const { store, events } = setup()
    const C = { sessionId: 'c' }
    const D = { sessionId: 'd' }
    store.state(A, 'loading', PAIR)
    store.state(B, 'no-agent', PAIR)
    store.set(C, PAIR, [LIST[1]!])
    store.state(D, 'loading', 'other-pair')
    events.length = 0
    store.set(A, PAIR, LIST)
    const heard = events.map((event) => ('sessionId' in event.owner ? event.owner.sessionId : '') + ':' + event.state)
    expect(heard).toEqual(['a:ready', 'b:no-agent'])
    expect(events[1]).toMatchObject({ commands: LIST })
    expect(store.of(B)).toEqual({ state: 'no-agent', commands: LIST })
    expect(store.of(C)).toEqual({ state: 'ready', commands: [LIST[1]] })
  })

  it('L3: attach gives an owner that did not start in this run its pair, with no event, so that it follows the last list of the pair', () => {
    const { store, events } = setup()
    store.set(B, PAIR, LIST)
    events.length = 0
    store.attach(A, PAIR)
    expect(events).toEqual([])
    expect(store.of(A)).toEqual({ state: 'no-agent', commands: LIST })
    expect(store.pairKeyOf(A)).toBe(PAIR)
    // An owner that has a pair keeps it.
    store.attach(A, 'another')
    expect(store.pairKeyOf(A)).toBe(PAIR)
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
