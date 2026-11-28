// Story S2 of milestone m2-slash-menu (the agent starts when a session opens): the unit check S2-7 on
// the store of the processes. Spec: `docs/milestones/m2-slash-menu/stories/s2-start-on-open.md`,
// rules 8 and 10, "Interfaces" (`processes.store.ts`: "a start record for each session
// (`beginStart`, `startOf`, `endStart`), with the flag `stopped` and the start promise. `retire`,
// `idleSince` and `releaseAll` respect it.") and "Checks".
//
// S2-7: a start that waits before `ready`; an update comes. The release runs. The start is not
//       released. An update outside a turn marks the idle time today (`markIdle`), so the update is a
//       call of `markIdle` here.
// Rule 10: the quit (`releaseAll`) cancels a start record: it sets `stopped`.
//
// The interface that this test reads. The spec gives the three method names. This test fixes the
// smallest missing parts, in the form of the turn API of the same store (test author, 2026-11-28;
// advisor: not hard to revert):
// - `beginStart(sessionId)` returns the start record of the session, an object with `stopped: false`.
//   A second argument, such as the start promise, is allowed. This test gives none.
// - `startOf(sessionId)` returns that record while the start runs, and nothing after `endStart`.
// - `endStart(sessionId, record)` ends the start, when it is still the start of the session.
// - The release is `retireIdleHandler` of `retire-idle.handler.ts` with the deps of today.
//
// Coordinator decision (S5, S9, S10 and S11 precedent of m1-chat): these locked unit checks run as
// vitest tests in this folder. The typecheck must pass while the story is not built, so the test
// reads the new methods at run time and uses its own types for them.
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import type { AgentProcess } from '../../src/building-blocks/agent.port'
import type { Clock } from '../../src/building-blocks/clock.port'
import { openDatabase } from '../../src/building-blocks/database'
import { MIGRATIONS } from '../../src/building-blocks/migrations'
import { err, ok } from '../../src/building-blocks/result'
import { createSessionHandler } from '../../src/features/sessions/create/create.handler'
import { RELEASE_LIMITS } from '../../src/features/sessions/idle-release'
import { Processes } from '../../src/features/sessions/processes.store'
import { retireIdleHandler } from '../../src/features/sessions/retire-idle/retire-idle.handler'
import { SessionStore } from '../../src/features/sessions/session.store'
import { Transcript } from '../../src/features/sessions/transcript.store'

const MINUTE = 60_000

/** The start record of the spec, as this test reads it. */
interface StartRecord {
  stopped: boolean
}

/** The methods of the start record on `Processes`, as this test reads them. */
interface StartRecords {
  beginStart(sessionId: string): StartRecord
  startOf(sessionId: string): StartRecord | undefined | null
  endStart(sessionId: string, record: StartRecord): void
}

/** Reads the methods of the start record. It fails with the check when one is missing. */
function startRecordsOf(processes: Processes, check: string): StartRecords {
  const methods = processes as unknown as Record<string, unknown>
  for (const name of ['beginStart', 'startOf', 'endStart']) {
    if (typeof methods[name] !== 'function') throw new Error(`${check}: Processes of processes.store.ts has no method ${name} (spec, "Interfaces").`)
  }
  return processes as unknown as StartRecords
}

/** An agent process that counts its closes. */
class FakeProcess implements AgentProcess {
  readonly ready = Promise.resolve(ok({ agentSessionId: 'agent-1', resumed: true, resumeError: null }))
  closes = 0

  prompt(): ReturnType<AgentProcess['prompt']> {
    return Promise.resolve(ok('end_turn' as const))
  }

  cancel(): Promise<void> {
    return Promise.resolve()
  }

  answer(): ReturnType<AgentProcess['answer']> {
    return err('unknown-request', 'This request is closed.')
  }

  answerElicitation(): ReturnType<AgentProcess['answerElicitation']> {
    return err('unknown-request', 'This request is closed.')
  }

  close(): Promise<void> {
    this.closes += 1
    return Promise.resolve()
  }
}

/** A clock that the test moves. */
class TestClock implements Clock {
  private time = new Date('2026-03-01T09:00:00.000Z').getTime()
  now(): Date {
    return new Date(this.time)
  }
  advance(ms: number): void {
    this.time += ms
  }
}

/** A session of a person in a database with the migrations of the product, and the stores of the release. */
function setUp() {
  const opened = openDatabase(':memory:', MIGRATIONS)
  if (!opened.ok) throw new Error(opened.error.message)
  const { database } = opened.value
  // A profile with no GitHub account. All data is fake.
  database.prepare('INSERT INTO profiles (id, name, github_login, created_at) VALUES (?, ?, ?, ?)').run('p1', 'Personal', null, '2026-01-01')
  const store = new SessionStore(database)
  const clock = new TestClock()
  let count = 0
  const ids = { next: () => `id${++count}` }
  const transcript = new Transcript(store, () => undefined, clock, ids)
  const processes = new Processes()
  const created = createSessionHandler(
    { store, clock, ids },
    { profileId: 'p1', prompt: 'Say hello', mode: 'ask', model: 'default', sourcePath: tmpdir(), attachments: [] }
  )
  if (!created.ok) throw new Error(`The session was not created: ${created.error.message}`)
  const logged: string[] = []
  const release = () =>
    retireIdleHandler({ store, transcript, processes, clock, limits: RELEASE_LIMITS, log: (message) => logged.push(message), openRequests: () => 0 })
  return { database, processes, clock, release, logged, sessionId: created.value.id }
}

describe('S2-7 (unit): the release never picks a session with a start record', () => {
  it('S2-7: a start that waits before ready gets an update; idleSince stays null, retire returns null, and the release 31 minutes later keeps the process; after endStart the release closes it', async () => {
    const check = 'S2-7'
    const { database, processes, clock, release, logged, sessionId } = setUp()
    try {
      const records = startRecordsOf(processes, check)
      const record = records.beginStart(sessionId)
      expect(record, `${check}: beginStart must return the start record, with stopped false.`).toMatchObject({ stopped: false })
      expect(records.startOf(sessionId), `${check}: startOf must return the start record of the session while the start runs.`).toBe(record)

      // The process exists before ready, as a start puts it in the store. An update comes.
      const agent = new FakeProcess()
      processes.set(sessionId, agent)
      processes.markIdle(sessionId, clock.now())
      expect(processes.idleSince(sessionId), `${check} (rule 8): an update before ready must not set the idle time, so idleSince must be null during the start.`).toBeNull()

      clock.advance(31 * MINUTE)
      expect(processes.retire(sessionId), `${check} (rule 8): retire must not close a session with a start record.`).toBeNull()
      await release()
      expect(agent.closes, `${check} (rule 8): the release must not close the process of a start that waits before ready.`).toBe(0)
      expect(processes.get(sessionId), `${check}: the process of the start must stay in the store.`).toBe(agent)
      expect(logged, `${check}: the release must log no failure.`).toEqual([])

      // The start is ready: the record ends, and the idle time starts at ready.
      records.endStart(sessionId, record)
      expect(records.startOf(sessionId) ?? null, `${check}: startOf must return nothing after endStart.`).toBeNull()
      processes.markIdle(sessionId, clock.now())
      clock.advance(30 * MINUTE)
      await release()
      expect(agent.closes, `${check}: 30 minutes after ready, the release must close the idle process.`).toBe(1)
    } finally {
      database.close()
    }
  })

  it('S2-7 with rule 10: releaseAll, the quit, sets stopped on a start record', async () => {
    const check = 'S2-7 (rule 10)'
    const { database, processes, sessionId } = setUp()
    try {
      const records = startRecordsOf(processes, check)
      const record = records.beginStart(sessionId)
      const releasing = processes.releaseAll()
      // A quit can wait for the start. The start then ends, as a cancelled start does.
      records.endStart(sessionId, record)
      await releasing
      expect(record.stopped, `${check}: the quit (releaseAll) must cancel a start on open: it must set stopped on its start record.`).toBe(true)
    } finally {
      database.close()
    }
  })
})
