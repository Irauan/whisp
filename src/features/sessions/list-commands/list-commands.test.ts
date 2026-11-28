import { describe, expect, it } from 'vitest'
import { openDatabase } from '../../../building-blocks/database'
import { MIGRATIONS } from '../../../building-blocks/migrations'
import { pairKeyOf } from '../commands'
import { CommandsStore } from '../commands.store'
import { SessionStore } from '../session.store'
import { listCommands } from './list-commands.contract'
import { listCommandsController } from './list-commands.controller'

const LIST = [{ name: 'review', description: 'Review a pull request.', hint: '[pr]' }]

function setup() {
  const opened = openDatabase(':memory:', MIGRATIONS)
  if (!opened.ok) throw new Error(opened.error.message)
  const { database } = opened.value
  database.prepare("INSERT INTO profiles (id, name, created_at) VALUES ('p1', 'Personal', '2026-01-01')").run()
  database
    .prepare("INSERT INTO sessions (id, profile_id, title, prompt, mode, source_path, model, created_at) VALUES ('s1', 'p1', 't', 'p', 'ask', 'C:\\work', 'default', '2026-01-01')")
    .run()
  const commands = new CommandsStore()
  const store = new SessionStore(database)
  return { commands, store, call: listCommandsController({ commands, store }) }
}

describe('contract', () => {
  it('accepts its valid examples and rejects its invalid ones', () => {
    for (const example of listCommands.examples.valid) expect(listCommands.input.safeParse(example).success).toBe(true)
    for (const example of listCommands.examples.invalid) expect(listCommands.input.safeParse(example).success).toBe(false)
  })
})

describe('listCommandsController', () => {
  it('answers a session that has no process: no-agent and no list', async () => {
    const { call } = setup()
    expect(await call({ sessionId: 's1' })).toEqual({ ok: true, value: { state: 'no-agent', commands: [], revision: 0 } })
  })

  it('answers the list of a ready session, in a form that the contract accepts', async () => {
    const { commands, call } = setup()
    commands.set({ sessionId: 's1' }, 'p|f', LIST)
    const answer = await call({ sessionId: 's1' })
    expect(answer).toEqual({ ok: true, value: { state: 'ready', commands: LIST, revision: 1 } })
    expect(listCommands.output.safeParse(answer).success).toBe(true)
  })

  it('answers unknown-owner for a session that does not exist, and for a draft that the store does not hold', async () => {
    const { commands, call } = setup()
    expect(await call({ sessionId: 'nobody' })).toMatchObject({ ok: false, error: { code: 'unknown-owner' } })
    expect(await call({ draftId: 'd1' })).toMatchObject({ ok: false, error: { code: 'unknown-owner' } })
    commands.state({ draftId: 'd1' }, 'loading', 'p|f')
    expect(await call({ draftId: 'd1' })).toEqual({ ok: true, value: { state: 'loading', commands: [], revision: 1 } })
  })

  it('L3: a session that did not start in this run gets the last list of the pair of its saved agent run and its folder, as no-agent', async () => {
    const { commands, store, call } = setup()
    const provider = store.ensureCurrentProvider('p1', 'claude-code', 'prov1', '2026-01-01')
    store.saveFirstRun('s1', { id: 'run1', providerId: provider.id, externalId: 'a1', createdAt: '2026-01-01' })
    // Another session of the same account and folder sent a list in this run.
    commands.set({ sessionId: 'other' }, pairKeyOf(provider.id, 'C:\\work'), LIST)
    expect(await call({ sessionId: 's1' })).toEqual({ ok: true, value: { state: 'no-agent', commands: LIST, revision: 0 } })
  })

  it('L3: a session with no agent run has no pair, so it has no list', async () => {
    const { commands, call } = setup()
    commands.set({ sessionId: 'other' }, pairKeyOf('prov1', 'C:\\work'), LIST)
    expect(await call({ sessionId: 's1' })).toEqual({ ok: true, value: { state: 'no-agent', commands: [], revision: 0 } })
  })
})
