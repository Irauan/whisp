// The next-step card in `sessions.send-message` (story S1 of m1b-next-step): N16, N17, N10 and N8 at the unit level,
// "When the slice adds the card" and "A click on a button". The agent is a fake process that a test controls.
import { describe, expect, it } from 'vitest'
import type { AgentListener, AgentPort, AgentProcess, AgentStartInput, AgentUpdate, PromptErrorCode, StartErrorCode, Started, StopReason } from '../../../building-blocks/agent.port'
import { AccountsInStart } from '../../../building-blocks/accounts-in-start'
import { openDatabase } from '../../../building-blocks/database'
import type { GithubTokenPort } from '../../../building-blocks/github.port'
import { MIGRATIONS } from '../../../building-blocks/migrations'
import { err, ok, type Result } from '../../../building-blocks/result'
import { closedWithout, type AgentRequestEvent } from '../cards'
import type { SessionEvent } from '../entry'
import { Processes } from '../processes.store'
import { SessionStore } from '../session.store'
import { Transcript } from '../transcript.store'
import { sendMessage } from './send-message.contract'
import { sendMessageHandler } from './send-message.handler'

function deferred<Value>() {
  let resolve: (value: Value) => void = () => undefined
  const promise = new Promise<Value>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

class FakeProcess implements AgentProcess {
  readonly start = deferred<Result<Started, StartErrorCode>>()
  readonly prompts: string[] = []
  readonly turn = deferred<Result<StopReason, PromptErrorCode>>()
  closed = 0
  ready = this.start.promise
  constructor(
    readonly input: AgentStartInput,
    readonly listener: AgentListener
  ) {}

  say(update: AgentUpdate): void {
    this.listener.update(update)
  }

  capabilities(): ReturnType<AgentProcess['capabilities']> {
    return { images: false }
  }

  prompt(text: string): Promise<Result<StopReason, PromptErrorCode>> {
    this.prompts.push(text)
    return this.turn.promise
  }

  cancel(): Promise<void> {
    this.turn.resolve(ok('cancelled'))
    return Promise.resolve()
  }

  answer(): ReturnType<AgentProcess['answer']> {
    return err('unknown-request', 'closed')
  }

  answerElicitation(): ReturnType<AgentProcess['answerElicitation']> {
    return err('unknown-request', 'closed')
  }

  close(): Promise<void> {
    this.closed += 1
    return Promise.resolve()
  }
}

class FakeAgents implements AgentPort {
  readonly processes: FakeProcess[] = []
  start(input: AgentStartInput, listener: AgentListener): AgentProcess {
    const process = new FakeProcess(input, listener)
    this.processes.push(process)
    return process
  }
}

const call = (part: Partial<Extract<AgentUpdate, { type: 'next-step' }>> = {}): AgentUpdate => ({
  type: 'next-step',
  toolId: 'tc1',
  recap: 'The toggle is in place.',
  ask: 'Commit the change now?',
  actions: ['Commit it', 'Check app first'],
  blocked: true,
  ...part
})

function setup() {
  const opened = openDatabase(':memory:', MIGRATIONS)
  if (!opened.ok) throw new Error(opened.error.message)
  const { database } = opened.value
  database.prepare("INSERT INTO profiles (id, name, created_at) VALUES ('p1', 'Personal', '2026-01-01')").run()
  database
    .prepare("INSERT INTO sessions (id, profile_id, title, prompt, mode, source_path, model, created_at) VALUES ('s1', 'p1', 't', 'p', 'ask', ?, 'default', '2026-01-01')")
    .run(process.cwd())
  const store = new SessionStore(database)
  const events: SessionEvent[] = []
  let count = 0
  const ids = { next: () => `id${++count}` }
  const clock = { now: () => new Date('2026-01-02T00:00:00.000Z') }
  const transcript = new Transcript(store, (event) => events.push(event), clock, ids)
  const agents = new FakeAgents()
  const processes = new Processes()
  const logged: string[] = []
  const github: GithubTokenPort = { tokenOf: (name) => Promise.resolve(ok(`fake-token-of-${name}`)) }
  const deps = {
    store,
    transcript,
    processes,
    agents,
    github,
    starting: new AccountsInStart(),
    guard: () => Promise.resolve(ok({})),
    // The slice `record-agent-update` does this in the app. A slice never imports another slice, so the test
    // connects the updates that it needs by hand, with the rule of the slice: a call in a turn waits for the turn end.
    record: (sessionId: string, update: AgentUpdate) => {
      if (update.type === 'text') transcript.addText(sessionId, 'agent', update.text)
      else if (update.type === 'next-step') {
        const status = transcript.statusOf(sessionId)
        if (status === 'starting' || status === 'working') transcript.setPendingNextStep(sessionId, update)
        else transcript.showNextStep(sessionId, update)
      }
    },
    recordRequest: (sessionId: string, event: AgentRequestEvent) => {
      if (event.type === 'permission') transcript.openPermission(sessionId, event.request)
      else if (event.type === 'permission-closed') transcript.closeCard(sessionId, event.id, (card) => closedWithout(card.entry, event.reason))
    },
    clock,
    ids,
    log: (message: string, cause?: unknown) => logged.push(`${message} ${String(cause)}`)
  }
  const send = (text: string, nextStep?: string) => sendMessageHandler(deps, { id: 's1', text, ...(nextStep === undefined ? {} : { nextStep }) })
  const processOf = async (index: number): Promise<FakeProcess> => {
    for (let wait = 0; wait < 50 && !agents.processes[index]; wait += 1) await Promise.resolve()
    const found = agents.processes[index]
    if (!found) throw new Error(`The agent process ${index} does not exist.`)
    return found
  }
  /** Starts a turn, lets the process get the prompt, and returns the process with the turn. */
  const startTurn = async (text = 'Do it', nextStep?: string) => {
    const sent = send(text, nextStep)
    expect(sent.result.ok).toBe(true)
    const agent = await processOf(agents.processes.length === 0 ? 0 : agents.processes.length - 1)
    agent.start.resolve(ok({ agentSessionId: 'a1', resumed: false, resumeError: null }))
    for (let wait = 0; wait < 50 && agent.prompts.length === 0; wait += 1) await Promise.resolve()
    return { agent, sent }
  }
  const kinds = () => store.entriesOf('s1').map((view) => view.entry)
  const card = () => store.entriesOf('s1').find((view) => view.entry.kind === 'next-step')
  return { database, store, events, transcript, processes, agents, logged, deps, send, startTurn, kinds, card }
}

describe('sessions.send-message, the next-step card at the end of a turn', () => {
  it('adds the card after the last entry of the turn, when the prompt ends normally (N1)', async () => {
    const { startTurn, kinds, card, store } = setup()
    const { agent, sent } = await startTurn()
    agent.say({ type: 'text', text: 'Done.' })
    agent.say(call())
    // A call in a turn adds no entry yet: the card shows under the closing message.
    expect(kinds().map((entry) => entry.kind)).toEqual(['user'])
    agent.say({ type: 'text', text: 'All set.' })
    agent.turn.resolve(ok('end_turn'))
    await sent.finished
    expect(kinds().map((entry) => entry.kind)).toEqual(['user', 'agent', 'next-step'])
    expect(card()?.entry).toMatchObject({ kind: 'next-step', outcome: 'open', ask: 'Commit the change now?', toolId: 'tc1', blocked: true })
    expect(store.openNextStep('s1')?.id).toBe(card()?.id)
  })

  it('adds the card of the last call when there are two calls in one turn (N13)', async () => {
    const { startTurn, kinds } = setup()
    const { agent, sent } = await startTurn()
    agent.say(call())
    agent.say(call({ toolId: 'tc2', ask: 'Push it?', actions: ['Push'] }))
    agent.turn.resolve(ok('end_turn'))
    await sent.finished
    const cards = kinds().filter((entry) => entry.kind === 'next-step')
    expect(cards).toHaveLength(1)
    expect(cards[0]).toMatchObject({ ask: 'Push it?', actions: ['Push'], toolId: 'tc2' })
  })

  it('adds the card after the stop notice of a turn that ended with max_tokens', async () => {
    const { startTurn, kinds } = setup()
    const { agent, sent } = await startTurn()
    agent.say(call())
    agent.turn.resolve(ok('max_tokens'))
    await sent.finished
    expect(kinds().map((entry) => entry.kind)).toEqual(['user', 'notice', 'next-step'])
  })

  it('adds no card when the prompt fails, and shows the error notice (N16)', async () => {
    const { startTurn, kinds, transcript } = setup()
    const { agent, sent } = await startTurn()
    agent.say(call())
    agent.turn.resolve(err('failed', 'Claude Code could not answer.'))
    await sent.finished
    expect(kinds().map((entry) => entry.kind)).toEqual(['user', 'notice'])
    expect(kinds()[1]).toMatchObject({ tone: 'error', text: 'Claude Code could not answer.' })
    expect(transcript.takePendingNextStep('s1')).toBeUndefined()
  })

  it('adds no card when the process exits during the turn', async () => {
    const { startTurn, kinds } = setup()
    const { agent, sent } = await startTurn()
    agent.say(call())
    agent.turn.resolve(err('agent-stopped', 'Claude Code stopped (exit code 1).'))
    await sent.finished
    expect(kinds().map((entry) => entry.kind)).toEqual(['user', 'notice'])
  })

  it('adds no card after Stop, whatever the stop reason: the turn ends as cancelled (N10)', async () => {
    const { startTurn, kinds, processes, transcript } = setup()
    const { agent, sent } = await startTurn()
    agent.say(call())
    // Stop sets `turn.stopped` and cancels: the prompt resolves with `ok('cancelled')`.
    const turn = processes.turnOf('s1')
    if (!turn) throw new Error('No turn.')
    turn.stopped = true
    await agent.cancel()
    await sent.finished
    expect(kinds().map((entry) => entry.kind)).toEqual(['user', 'notice'])
    expect(kinds()[1]).toMatchObject({ text: 'Stopped.' })
    expect(transcript.takePendingNextStep('s1')).toBeUndefined()
  })

  it('adds no card after Stop even when the prompt ends with another stop reason', async () => {
    const { startTurn, kinds, processes } = setup()
    const { agent, sent } = await startTurn()
    agent.say(call())
    const turn = processes.turnOf('s1')
    if (!turn) throw new Error('No turn.')
    turn.stopped = true
    agent.turn.resolve(ok('end_turn'))
    await sent.finished
    expect(kinds().map((entry) => entry.kind)).toEqual(['user'])
  })

  it('adds no card when the start fails', async () => {
    const { send, agents, kinds, transcript } = setup()
    const sent = send('Do it')
    for (let wait = 0; wait < 50 && agents.processes.length === 0; wait += 1) await Promise.resolve()
    const agent = agents.processes[0]
    if (!agent) throw new Error('No process.')
    transcript.setPendingNextStep('s1', call() as Extract<AgentUpdate, { type: 'next-step' }>)
    agent.start.resolve(err('failed', 'did not start'))
    await sent.finished
    expect(kinds().map((entry) => entry.kind)).toEqual(['user', 'notice'])
  })

  it('does not keep a card of a turn for the next turn', async () => {
    const { startTurn, kinds, transcript } = setup()
    const first = await startTurn()
    first.agent.say(call())
    first.agent.turn.resolve(err('failed', 'x'))
    await first.sent.finished
    expect(transcript.takePendingNextStep('s1')).toBeUndefined()
    expect(kinds().some((entry) => entry.kind === 'next-step')).toBe(false)
  })
})

describe('sessions.send-message, a click on a button of the card (N2, N17)', () => {
  /** A session with an open card: a first turn that called the tool. The process stays alive and idle. */
  async function withCard(blocked = true) {
    const world = setup()
    const first = await world.startTurn()
    first.agent.say(call({ blocked }))
    first.agent.turn.resolve(ok('end_turn'))
    await first.sent.finished
    const entry = world.card()
    if (!entry) throw new Error('No card.')
    return { ...world, entryId: entry.id, first: first.agent }
  }

  it('closes the card as submitted with the label, before it adds the user entry, and sends the label', async () => {
    const { send, entryId, events, card, kinds, agents, first } = await withCard()
    // The next turn of the same process: a new deferred turn is not available, so the fake resolves at once.
    const mark = events.length
    const sent = send('Check app first', entryId)
    expect(sent.result).toEqual({ ok: true, value: {} })
    expect(card()?.entry).toMatchObject({ outcome: 'submitted', answer: 'Check app first' })
    const changes = events.slice(mark).map((event) => event.change.type)
    expect(changes.indexOf('entry-replaced')).toBeGreaterThan(-1)
    expect(changes.indexOf('entry-replaced')).toBeLessThan(changes.indexOf('entry-added'))
    expect(kinds().at(-1)).toEqual({ kind: 'user', text: 'Check app first' })
    expect(kinds().filter((entry) => entry.kind === 'next-step')).toHaveLength(1)
    expect(agents.processes).toHaveLength(1)
    await sent.finished
    expect(first.prompts.at(-1)).toBe('Check app first')
  })

  it('accepts the label with white space around it', async () => {
    const { send, entryId, card } = await withCard()
    expect(send('  Commit it ', entryId).result.ok).toBe(true)
    expect(card()?.entry).toMatchObject({ outcome: 'submitted', answer: 'Commit it' })
  })

  it.each([
    ['a text that is not a label', 'Something else'],
    ['the label of another case', 'commit it']
  ])('refuses %s with next-step-closed, and the card stays open', async (_name, text) => {
    const { send, entryId, card, kinds } = await withCard()
    const sent = send(text, entryId)
    expect(sent.result).toMatchObject({ ok: false, error: { code: 'next-step-closed', message: 'This next-step card is closed.' } })
    expect(card()?.entry).toMatchObject({ outcome: 'open' })
    expect(kinds().at(-1)?.kind).toBe('next-step')
  })

  it('refuses an entry ID that is not the open card, an unknown ID, and a closed card (N17)', async () => {
    const { send, entryId, card, store, transcript } = await withCard()
    expect(send('Commit it', 'nope').result).toMatchObject({ ok: false, error: { code: 'next-step-closed' } })
    expect(send('Commit it', 'id1').result).toMatchObject({ ok: false, error: { code: 'next-step-closed' } })
    const open = store.openNextStep('s1')
    if (!open) throw new Error('No card.')
    transcript.closeNextStep('s1', open, (entry) => ({ ...entry, outcome: 'dismissed' }))
    expect(send('Commit it', entryId).result).toMatchObject({ ok: false, error: { code: 'next-step-closed' } })
    expect(card()?.entry).toMatchObject({ outcome: 'dismissed' })
  })

  it('refuses a card of a session that has none, and an unknown session', () => {
    const { send, deps } = setup()
    expect(send('Commit it', 'e1').result).toMatchObject({ ok: false, error: { code: 'next-step-closed' } })
    expect(sendMessageHandler(deps, { id: 'nope', text: 'Commit it', nextStep: 'e1' }).result).toMatchObject({ ok: false, error: { code: 'unknown-session' } })
  })

  it('keeps the card open when the normal send rules refuse: a turn that runs (N9 for the turn)', async () => {
    const { send, entryId, card, transcript } = await withCard()
    transcript.setStatus('s1', 'working')
    expect(send('Commit it', entryId).result).toMatchObject({ ok: false, error: { code: 'turn-active' } })
    expect(card()?.entry).toMatchObject({ outcome: 'open' })
  })

  it('keeps the card open while a permission card is open, and the next-step card does not block a message by itself (N9)', async () => {
    const { send, entryId, card, transcript } = await withCard()
    transcript.openPermission('s1', { id: 'r1', toolId: 't9', title: 'npm test', toolKind: 'execute', locations: [], options: [{ id: 'yes', label: 'Yes', kind: 'allow-once' }] })
    expect(send('Commit it', entryId).result).toMatchObject({ ok: false, error: { code: 'turn-active' } })
    expect(card()?.entry).toMatchObject({ outcome: 'open' })
    expect(transcript.openCardCount('s1')).toBe(1)
  })

  it('keeps the card open when a message with images is refused: the refusal comes before the card closes (S2)', async () => {
    const { deps, card, kinds } = await withCard()
    // The fake process reports no image capability, and it is live.
    const png = { mimeType: 'image/png' as const, data: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64') }
    expect(sendMessageHandler(deps, { id: 's1', text: '', images: [png] }).result).toMatchObject({ ok: false, error: { code: 'images-unsupported' } })
    const noImage = { mimeType: 'image/png' as const, data: Buffer.from('not an image').toString('base64') }
    expect(sendMessageHandler(deps, { id: 's1', text: '', images: [noImage] }).result).toMatchObject({ ok: false, error: { code: 'invalid-image' } })
    expect(card()?.entry).toMatchObject({ outcome: 'open' })
    expect(kinds().at(-1)?.kind).toBe('next-step')
  })

  it('closes the open card as replaced for any other message of the user', async () => {
    const { send, card, kinds } = await withCard()
    expect(send('other').result.ok).toBe(true)
    expect(card()?.entry).toMatchObject({ outcome: 'replaced', answer: null })
    expect(kinds().at(-1)).toEqual({ kind: 'user', text: 'other' })
  })

  it('closes the open card as replaced when the message has the text of a label but names no card', async () => {
    const { send, card } = await withCard()
    expect(send('Commit it').result.ok).toBe(true)
    expect(card()?.entry).toMatchObject({ outcome: 'replaced', answer: null })
  })

  it('does not block a message with an open next-step card, and works after a restart: the saved entry decides (N8)', async () => {
    const { store, transcript, deps, entryId, first, send } = await withCard()
    // A restart: no process, no memory. A new composition reads the saved entry.
    await first.close()
    deps.processes.drop('s1', deps.processes.get('s1') as AgentProcess)
    expect(transcript.openCardCount('s1')).toBe(0)
    expect(store.openNextStep('s1')?.id).toBe(entryId)
    const sent = send('Commit it', entryId)
    expect(sent.result).toEqual({ ok: true, value: {} })
    // The click starts a new process: the card is the saved entry, not a request of the old process.
    for (let wait = 0; wait < 50 && deps.agents.processes.length < 2; wait += 1) await Promise.resolve()
    expect(deps.agents.processes).toHaveLength(2)
  })
})

describe('the contract of sessions.send-message with nextStep', () => {
  it('parses nextStep, and trims the text', () => {
    expect(sendMessage.input.parse({ id: 's1', text: ' Commit it ', nextStep: 'e1' })).toEqual({ id: 's1', text: 'Commit it', nextStep: 'e1' })
    expect(sendMessage.errors).toContain('next-step-closed')
  })
})
