// Story S2 of milestone m2-slash-menu (the agent starts when a session opens): the checks S2-5,
// S2-7 and S2-8 in the main process. Spec: `docs/milestones/m2-slash-menu/stories/s2-start-on-open.md`,
// rules 3, 8, 9 and 10, "Interfaces" and "Checks".
//
// S2-5 (Unit): a window open, its process released. 1 minute passes (fake clock). No new start.
//      Rule 3: the next open starts it, so the check of "no new start" has a meaning.
// S2-7 (Unit): a start that waits before `ready`; an update comes. The release runs. The start is
//      not released. Rule 8: the idle time starts at `ready`, so 30 minutes after `ready` the
//      release closes the process, and 30 minutes after the update it does not.
// S2-8 (Slice): a start on open waits at a gate. Aether quits. No agent process exists after quit.
//      Two gates: the gate "initialize" of the simulated agent (the process runs and is not ready),
//      and the read of the GitHub token before the process exists (rule 10: "Quit waits for the
//      start through `track`, so no process starts after quit").
//
// Coordinator decision (S5, S9, S10 and S11 precedent of m1-chat): these locked checks run as vitest
// tests in this folder, because `tsconfig.main.json` typechecks it.
//
// The level. The rules live in the main process: the open signal, the release and the quit. The test
// runs the main process as the app does: `composeMain`, the registry and `createInvoke` (pattern:
// `src/app/main/composition.test.ts` and `m1-chat-s11-unread.test.ts`). So it reads no name inside a
// slice. The interface that this test reads:
// - The open and leave signal is the contract `sessions.set-viewing { sessionId: string | null }`
//   (spec, open choice 3, A).
// - `Composition.shutdown()` is the quit. `RETIRE_INTERVAL_MS` is the timer of the release.
// - The clock of the composition is the clock of the release. The timer of the release is a fake
//   `setInterval` of vitest. Other timers stay real.
// - The agent port: a fake port for S2-5, S2-7 and S2-8 (token gate), as `composition.test.ts` uses.
//   Its `ready` waits until the test ends the start. The simulated agent over real ACP for S2-8
//   (agent gate).
//
// A check that nothing happens. The fake port and the gate of the GitHub token make each start a
// call that the test sees. A check that no start comes waits a short, fixed time first
// (`QUIET_MS`), because a start that should not happen gives no event to wait for. Each such check
// comes after a positive check in the same test.
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentListener, AgentPort, AgentProcess, AgentStartInput, Started, StartErrorCode } from '../../src/building-blocks/agent.port'
import type { GithubPort, GithubTokenPort } from '../../src/building-blocks/github.port'
import { err, ok, type Result } from '../../src/building-blocks/result'
import { contracts } from '../../src/app/contracts'
import { composeMain, RETIRE_INTERVAL_MS, type Composition } from '../../src/app/main/composition'
import { createInvoke } from '../../src/app/main/ipc'
import { AcpAgents } from '../../src/providers/acp/acp-agents'
import { claudeCodeRecipe } from '../../src/providers/claude-code/claude-code'
import { ControlServer } from '../simulated-agent/control'

/** A test with real agent processes needs more than the 5 s of vitest. */
const TIME_LIMIT = 60_000
/** The longest wait for one fact. */
const WAIT_MS = 20_000
/** The fixed time of a check that nothing happens. */
const QUIET_MS = 500
const MINUTE = 60_000

type Answer = { ok: true; value: Record<string, unknown> } | { ok: false; error: { code: string; message: string } }

/** One start of the fake port: what Aether gave it, and its process. */
interface FakeStart {
  input: AgentStartInput
  listener: AgentListener
  /** True after Aether closed the process. */
  closed: boolean
  /** Ends the start with this result. */
  finish(result: Result<Started, StartErrorCode>): void
}

/** The fake agent port. Each start is a call that the test sees. A start is ready at once while `autoReady` is true. */
class FakeAgents implements AgentPort {
  readonly starts: FakeStart[] = []
  autoReady = true

  start(input: AgentStartInput, listener: AgentListener): AgentProcess {
    let finish: (result: Result<Started, StartErrorCode>) => void = () => undefined
    const ready = new Promise<Result<Started, StartErrorCode>>((resolve) => {
      finish = resolve
    })
    const entry: FakeStart = { input, listener, closed: false, finish }
    this.starts.push(entry)
    if (this.autoReady) finish(ok({ agentSessionId: input.resume ?? 'agent-1', resumed: input.resume !== null, resumeError: null }))
    return {
      ready,
      prompt: async () => {
        const started = await ready
        return started.ok ? ok('end_turn' as const) : err('failed', started.error.message)
      },
      cancel: async () => finish(err('cancelled', 'The start was cancelled.')),
      answer: () => err('unknown-request', 'This request is closed.'),
      answerElicitation: () => err('unknown-request', 'This request is closed.'),
      close: async () => {
        entry.closed = true
        finish(err('cancelled', 'The process was closed.'))
      }
    }
  }
}

/** A GitHub port with a gate on the token read. All data is fake. */
class FakeGithub implements GithubPort, GithubTokenPort {
  tokenReads = 0
  private gate: Promise<void> | null = null
  private openGate: () => void = () => undefined

  async listAccounts() {
    return err('github-cli-missing', 'No gh.')
  }

  async tokenOf(login: string) {
    this.tokenReads += 1
    if (this.gate) await this.gate
    return ok(`fake-token-of-${login}`)
  }

  /** The next token reads wait until `open`. */
  hold(): void {
    this.gate = new Promise<void>((resolve) => {
      this.openGate = resolve
    })
  }

  open(): void {
    this.openGate()
    this.gate = null
  }
}

interface Published {
  name: string
  payload: { sessionId?: string; change?: { type: string; status?: string } }
}

interface Unit {
  composition: Composition
  call(name: string, input: unknown): Promise<Answer>
  published: Published[]
  /** The time of the clock of the composition. The test moves it. */
  time: number
  shutDown: boolean
}

let base: string
let dataDir: string
let rootDir: string
let folder: string
let units: Unit[] = []
let control: ControlServer | null = null

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'aether-m2-s2-'))
  dataDir = join(base, 'data')
  rootDir = join(base, 'directories')
  folder = join(rootDir, 'repo-a')
  await mkdir(dataDir, { recursive: true })
  await mkdir(folder, { recursive: true })
  units = []
  control = null
})

afterEach(async () => {
  vi.useRealTimers()
  for (const unit of units) {
    if (!unit.shutDown) await unit.composition.shutdown()
    unit.composition.close()
  }
  units = []
  if (control) {
    for (const pid of control.pids) if (isRunning(pid)) process.kill(pid)
    await control.close()
  }
  await rm(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}, TIME_LIMIT)

const github = new FakeGithub()

/** Starts the main process on the data folder, as the app does. */
function compose(agents: AgentPort, githubPort: GithubPort & GithubTokenPort = github): Unit {
  const published: Published[] = []
  const unit: Unit = {
    composition: null as unknown as Composition,
    call: async () => ({ ok: false, error: { code: 'not-started', message: 'The unit did not start.' } }),
    published,
    time: new Date('2026-03-01T09:00:00.000Z').getTime(),
    shutDown: false
  }
  const composed = composeMain({
    dataDir,
    github: githubPort,
    agents,
    clock: { now: () => new Date(unit.time) },
    publish: (name, payload) => published.push({ name, payload: payload as Published['payload'] })
  })
  if (!composed.ok) throw new Error(`${composed.error.code}: ${composed.error.message}`)
  const invoke = createInvoke({ contracts, controllers: composed.value.controllers, isTrusted: () => true, log: () => undefined })
  unit.composition = composed.value
  unit.call = (name, input) => invoke({ sender: { id: 1, send: () => undefined, isDestroyed: () => false } }, name, input) as Promise<Answer>
  units.push(unit)
  return unit
}

/** Adds the profile "Personal" with the workspace directory, and a session in R/repo-a. Returns the session ID. */
async function addSession(unit: Unit, login: string | null = null): Promise<string> {
  const added = await unit.call('profiles.add', {
    name: 'Personal',
    workspaceDirectory: rootDir,
    github: login === null ? null : { login, name: null, avatar: null },
    claudeFolder: null
  })
  if (!added.ok) throw new Error(`profiles.add failed: ${added.error.message}`)
  const listed = await unit.call('profiles.list', {})
  if (!listed.ok) throw new Error(`profiles.list failed: ${listed.error.message}`)
  const [profile] = listed.value.profiles as { id: string }[]
  if (!profile) throw new Error('profiles.list has no profile.')
  const created = await unit.call('sessions.create', { profileId: profile.id, prompt: 'Say hello', mode: 'ask', model: 'default', sourcePath: folder, attachments: [] })
  if (!created.ok) throw new Error(`sessions.create failed: ${created.error.message}`)
  return (created.value as { id: string }).id
}

/** Whether a process runs. Signal 0 only checks it. */
function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** Waits until the check passes, with a real timer. It fails with the message after `WAIT_MS`. */
async function until(check: () => boolean, message: string, limitMs = WAIT_MS): Promise<void> {
  const end = Date.now() + limitMs
  while (!check()) {
    if (Date.now() > end) throw new Error(message)
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

/** Waits a fixed, short time, for a check that nothing happens. */
const quiet = () => new Promise((resolve) => setTimeout(resolve, QUIET_MS))

const idleCount = (unit: Unit, sessionId: string) =>
  unit.published.filter(
    ({ name, payload }) => name === 'sessions.changed' && payload.sessionId === sessionId && payload.change?.type === 'status' && payload.change.status === 'idle'
  ).length

/** Sends a message and waits until its turn ends: the status of the session goes back to idle. */
async function runTurn(unit: Unit, sessionId: string, check: string): Promise<void> {
  const before = idleCount(unit, sessionId)
  const sent = await unit.call('sessions.send-message', { id: sessionId, text: 'Say hello' })
  expect(sent, `${check}: sessions.send-message refused the message.`).toEqual({ ok: true, value: {} })
  await until(() => idleCount(unit, sessionId) > before, `${check}: the turn did not end.`)
}

/** Sends `sessions.set-viewing`: the window shows this session, or no session. */
async function setViewing(unit: Unit, sessionId: string | null, check: string): Promise<void> {
  const answer = await unit.call('sessions.set-viewing', { sessionId })
  expect(answer, `${check}: sessions.set-viewing { sessionId: ${JSON.stringify(sessionId)} } must be accepted.`).toEqual({ ok: true, value: {} })
}

/** Moves the clock and lets the timer of the release run for that time. */
async function pass(unit: Unit, ms: number): Promise<void> {
  unit.time += ms
  await vi.advanceTimersByTimeAsync(Math.max(ms, RETIRE_INTERVAL_MS))
}

/**
 * A session with one turn, whose process the release then closed while the window shows it. The
 * window shows the session from the start of the turn on.
 */
async function releasedWhileOpen(unit: Unit, agents: FakeAgents, sessionId: string, check: string): Promise<void> {
  await setViewing(unit, sessionId, check)
  await runTurn(unit, sessionId, check)
  expect(agents.starts, `${check} precondition: the first message must start one agent process.`).toHaveLength(1)
  await pass(unit, 30 * MINUTE)
  await until(() => agents.starts[0]!.closed, `${check} precondition: after 30 minutes of idle time, the release did not close the process.`)
}

describe('S2-5 (unit): a window that stays open while the release closes its process does not start again by itself', () => {
  it(
    'S2-5: after the release of the process of the open window, 1 minute passes and no new start comes; the next open of the session starts it',
    async () => {
      const check = 'S2-5'
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
      const agents = new FakeAgents()
      const unit = compose(agents)
      const sessionId = await addSession(unit)
      await releasedWhileOpen(unit, agents, sessionId, check)

      // 1 minute passes. The window still shows the session.
      await pass(unit, MINUTE)
      await quiet()
      expect(agents.starts, `${check} (rule 3): a window that stays open while the release closes its process must not start the agent again by itself.`).toHaveLength(1)

      // The next open starts it, and resumes the agent session of the agent run.
      await setViewing(unit, null, check)
      await setViewing(unit, sessionId, check)
      await until(() => agents.starts.length === 2, `${check} (rule 3): the next open of the session must start the agent.`)
      expect(agents.starts[1]!.input.resume, `${check}: the start on open must resume the agent session of the last agent run.`).toBe('agent-1')
      await quiet()
      expect(agents.starts, `${check}: the next open must start exactly one process.`).toHaveLength(2)
    },
    TIME_LIMIT
  )
})

describe('S2-7 (unit): a start in progress is busy for the release, and its idle time starts at ready', () => {
  it(
    'S2-7: a start on open that waits before ready gets an update, and the release 31 minutes later keeps it; the idle time starts at ready, so the release closes it 30 minutes after ready and not before',
    async () => {
      const check = 'S2-7'
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
      const agents = new FakeAgents()
      const unit = compose(agents)
      const sessionId = await addSession(unit)
      await releasedWhileOpen(unit, agents, sessionId, check)

      // The next open starts the agent. Its start waits before ready.
      agents.autoReady = false
      await setViewing(unit, null, check)
      await setViewing(unit, sessionId, check)
      await until(() => agents.starts.length === 2, `${check}: the open of the session must start the agent.`)
      const start = agents.starts[1]!

      // An update comes before ready: the list of commands, which can come before ready (story S1).
      start.listener.update({ type: 'commands', commands: [{ name: 'review', description: 'Review a pull request.', hint: '[pr]' }] })
      await pass(unit, 31 * MINUTE)
      await quiet()
      expect(start.closed, `${check} (rule 8): a start that waits before ready is busy, so the release must not close its process, also after an update.`).toBe(false)

      // The start is ready now. The idle time starts here, not at the update.
      start.finish(ok({ agentSessionId: 'agent-1', resumed: true, resumeError: null }))
      await quiet()
      await pass(unit, 29 * MINUTE)
      await quiet()
      expect(start.closed, `${check} (rule 8): the idle time starts at ready, so 29 minutes after ready the release must keep the process.`).toBe(false)
      await pass(unit, MINUTE)
      await until(() => start.closed, `${check} (rule 8): 30 minutes after ready, the release must close the idle process of the start on open.`)
    },
    TIME_LIMIT
  )
})

describe('S2-8 (slice): no agent process exists after the quit of Aether during a start on open', () => {
  it(
    'S2-8 (agent gate): the quit while the start on open waits at the gate "initialize" of the simulated agent ends its process',
    async () => {
      const check = 'S2-8 (agent gate)'
      const server = await ControlServer.start()
      control = server
      const agents = new AcpAgents({
        recipe: claudeCodeRecipe({ override: async () => ok(server.agent) }),
        environment: () => ({ PATH: process.env.PATH ?? '', SystemRoot: process.env.SystemRoot ?? '' })
      })
      await server.scenario('steps', { prompt: [{ do: 'say', text: 'Done.' }] })
      const first = compose(agents)
      const sessionId = await addSession(first)
      await runTurn(first, sessionId, check)
      expect(server.pids, `${check} precondition: the first message must start one agent process.`).toHaveLength(1)

      // The restart: the session has no process. The next start waits at the gate "initialize".
      first.shutDown = true
      await first.composition.shutdown()
      first.composition.close()
      units = units.filter((unit) => unit !== first)
      await server.scenario('steps', { initialize: [{ do: 'gate', name: 'initialize' }], prompt: [] })
      const second = compose(agents)
      await setViewing(second, sessionId, check)
      let atGate = false
      void server.waitForGate('initialize').then(() => {
        atGate = true
      })
      await until(() => atGate, `${check}: the open of the session after a restart started no agent process.`)
      const pid = server.pids[1]!
      expect(isRunning(pid), `${check}: the agent process of the start on open must run while it waits at the gate.`).toBe(true)

      second.shutDown = true
      await second.composition.shutdown()
      await until(() => !isRunning(pid), `${check}: the agent process of the start on open still runs after the quit.`, 5_000)
      expect(server.pids.filter(isRunning), `${check}: no agent process may run after the quit.`).toEqual([])
      expect(server.pids, `${check}: no agent process may start during or after the quit.`).toHaveLength(2)
    },
    TIME_LIMIT
  )

  it(
    'S2-8 (token gate): the quit while the start on open waits for the GitHub token, before its process exists, leaves no agent process after the quit',
    async () => {
      const check = 'S2-8 (token gate)'
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
      const agents = new FakeAgents()
      const tokens = new FakeGithub()
      const unit = compose(agents, tokens)
      const sessionId = await addSession(unit, 'example-user-one')
      await releasedWhileOpen(unit, agents, sessionId, check)
      expect(tokens.tokenReads, `${check} precondition: the first start must read the GitHub token of the profile.`).toBe(1)

      // The next open starts the agent. Its start waits at the read of the GitHub token: no process exists yet.
      tokens.hold()
      await setViewing(unit, null, check)
      await setViewing(unit, sessionId, check)
      await until(() => tokens.tokenReads === 2, `${check}: the open of the session must start the agent (its start reads the GitHub token).`)
      expect(agents.starts, `${check}: no process may exist before the token read ends.`).toHaveLength(1)

      // Aether quits. The token read then ends.
      unit.shutDown = true
      const quitting = unit.composition.shutdown()
      tokens.open()
      await quitting
      await quiet()
      expect(
        agents.starts.filter((start) => !start.closed).map((start) => start.input.mainDirectory),
        `${check} (rule 10): no agent process may exist after the quit. A start that waits at a gate must not start a process after the quit, or the quit must close it.`
      ).toEqual([])
    },
    TIME_LIMIT
  )
})
