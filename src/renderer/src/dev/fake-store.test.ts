// Tests of the fake store of the dev-only route (ADR 0019 item 3).
import { describe, expect, it } from 'vitest'
import { ok } from '../../../building-blocks/result'
import { createFakeBridge, definePrototype } from './fake-store'

interface Data {
  sessions: string[]
}

const prototype = definePrototype<Data>({
  data: { default: { sessions: ['Fake session'] }, empty: { sessions: [] } },
  contracts: {
    'sessions.list': (_input, store) => ok({ sessions: store.data.sessions }),
    'sessions.create': (input, store) => {
      const title = (input as { title: string }).title
      store.data.sessions.push(title)
      store.emit('sessions.changed', { title })
      return ok({ title })
    }
  },
  App: () => null
})

describe('the fake bridge', () => {
  it('answers each contract from the fake data of the chosen set', async () => {
    expect(await createFakeBridge(prototype).bridge.invoke('sessions.list', {})).toEqual(ok({ sessions: ['Fake session'] }))
    expect(await createFakeBridge(prototype, 'empty').bridge.invoke('sessions.list', {})).toEqual(ok({ sessions: [] }))
  })

  it('answers defect for a contract without a handler', async () => {
    const answer = await createFakeBridge(prototype).bridge.invoke('profiles.remove', { id: 'p1' })
    expect(answer).toEqual({ ok: false, error: { code: 'defect', message: 'The prototype answers no contract "profiles.remove".' } })
  })

  it('refuses a data set that does not exist', () => {
    expect(() => createFakeBridge(prototype, 'full')).toThrow('The prototype has no data set "full". It has: default, empty.')
  })

  it('lets a handler change the data and send events, and starts each bridge from fresh data', async () => {
    const { bridge, store } = createFakeBridge(prototype)
    const events: unknown[] = []
    const stop = bridge.subscribe('sessions.changed', (payload) => events.push(payload))
    await bridge.invoke('sessions.create', { title: 'Second fake session' })
    stop()
    await bridge.invoke('sessions.create', { title: 'Third fake session' })
    expect(events).toEqual([{ title: 'Second fake session' }])
    expect(store.data.sessions).toEqual(['Fake session', 'Second fake session', 'Third fake session'])
    expect(prototype.data.default?.sessions).toEqual(['Fake session'])
    expect(await createFakeBridge(prototype).bridge.invoke('sessions.list', {})).toEqual(ok({ sessions: ['Fake session'] }))
  })

  it('copies the input and the answer, as IPC would', async () => {
    const { bridge, store } = createFakeBridge(prototype)
    const answer = (await bridge.invoke('sessions.list', {})) as { value: { sessions: string[] } }
    answer.value.sessions.push('changed by the app')
    expect(store.data.sessions).toEqual(['Fake session'])
  })

  it('chooses nothing and lists nothing by default, on the platform win32', async () => {
    const { bridge } = createFakeBridge(prototype)
    expect(bridge.platform).toBe('win32')
    expect(await bridge.chooseFolder()).toBeNull()
    expect(await bridge.chooseFiles()).toEqual([])
    expect(await bridge.listIssues('C:/fake', null)).toEqual({ ok: true, items: [] })
  })
})
