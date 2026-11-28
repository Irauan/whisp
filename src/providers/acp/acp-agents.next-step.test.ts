// The tool `next_step` of Aether in the ACP provider (story S1 of m1b-next-step): N6, N7, N12, N15,
// N18 and N19, and the drop of the tool updates. The simulated agent of the scenarios `next-step…`
// calls the tool over MCP over ACP, as the Claude adapter does.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ControlServer, isToolError, toolResultText } from '../../../tests/simulated-agent/control'
import { NEXT_STEP_INPUT } from '../../../tests/simulated-agent/scenarios.mjs'
import type { AgentListener, AgentProcess, AgentStartInput, AgentUpdate } from '../../building-blocks/agent.port'
import { ok } from '../../building-blocks/result'
import { claudeCodeRecipe, NEXT_STEP_TOOL } from '../claude-code/claude-code'
import { AcpAgents } from './acp-agents'
import { RESULT_TEXT, SYSTEM_PROMPT } from './next-step-tool'

let control: ControlServer
let folder: string
let opened: AgentProcess[]

beforeEach(async () => {
  control = await ControlServer.start()
  folder = await mkdtemp(join(tmpdir(), 'aether-next-step-'))
  opened = []
})

afterEach(async () => {
  await Promise.all(opened.map((agent) => agent.close()))
  await control.close()
  await rm(folder, { recursive: true, force: true })
})

const agents = (recipe = claudeCodeRecipe({ override: async () => ok(control.agent) })) =>
  new AcpAgents({ recipe, environment: () => ({ PATH: process.env.PATH ?? '', SystemRoot: process.env.SystemRoot ?? '' }), closeLimitMs: 2000 })

const input = (part: Partial<AgentStartInput> = {}): AgentStartInput => ({
  mainDirectory: folder,
  additionalDirectories: [],
  model: 'default',
  mode: 'ask',
  sharedItems: [],
  settings: {},
  environment: {},
  resume: null,
  ...part
})

function start(part: Partial<AgentStartInput> = {}, recipe?: ReturnType<typeof claudeCodeRecipe>) {
  const updates: AgentUpdate[] = []
  const listener: AgentListener = {
    update: (update) => updates.push(update),
    permission: () => undefined,
    permissionClosed: () => undefined,
    elicitation: () => undefined,
    elicitationClosed: () => undefined,
    exited: () => undefined
  }
  const process = agents(recipe).start(input(part), listener)
  opened.push(process)
  return { process, updates }
}

const nextSteps = (updates: AgentUpdate[]) => updates.filter((update) => update.type === 'next-step')

/** The text blocks of the system prompt, as the Claude adapter requires them (`clientSystemPrompt`). */
const PROMPT = { mode: 'append', content: [{ type: 'text', text: SYSTEM_PROMPT }] }
const META = { claudeCode: { options: { allowedTools: [NEXT_STEP_TOOL] } } }
const SERVER = { type: 'acp', name: 'aether', serverId: expect.any(String) }

describe('AcpAgents, the start params of the next-step tool (N12 and N15)', () => {
  it('declares the acp server, appends the system prompt and allows exactly the one tool on session/new', async () => {
    await control.scenario('next-step')
    const { process } = start()
    expect((await process.ready).ok).toBe(true)
    expect(control.startRequests()).toEqual([
      { method: 'session/new', pid: control.pids[0], sessionId: null, mcpServers: [SERVER], systemPrompt: PROMPT, meta: META }
    ])
    expect(NEXT_STEP_TOOL).toBe('mcp__aether__next_step')
  })

  it('sends the same params on session/resume', async () => {
    await control.scenario('next-step')
    const { process } = start({ resume: 's7' })
    expect((await process.ready).ok).toBe(true)
    expect(control.startRequests()).toEqual([
      { method: 'session/resume', pid: control.pids[0], sessionId: 's7', mcpServers: [SERVER], systemPrompt: PROMPT, meta: META }
    ])
  })

  it('sends the same params on session/load, for an agent that loads and cannot resume', async () => {
    await control.scenario('next-step-load')
    const { process } = start({ resume: 's3' })
    expect((await process.ready).ok).toBe(true)
    expect(control.startRequests()).toEqual([
      { method: 'session/load', pid: control.pids[0], sessionId: 's3', mcpServers: [SERVER], systemPrompt: PROMPT, meta: META }
    ])
  })

  it('sends them again on the session/new that follows a resume that failed', async () => {
    await control.scenario('next-step')
    // The simulated agent refuses a session ID that does not start with "s".
    const { process } = start({ resume: 'gone-1' })
    expect((await process.ready).ok).toBe(true)
    expect(control.startRequests().map(({ method, mcpServers, systemPrompt, meta }) => ({ method, mcpServers, systemPrompt, meta }))).toEqual([
      { method: 'session/resume', mcpServers: [SERVER], systemPrompt: PROMPT, meta: META },
      { method: 'session/new', mcpServers: [SERVER], systemPrompt: PROMPT, meta: META }
    ])
  })

  it('starts an agent without the capabilities as before: mcpServers [], no systemPrompt, no _meta, on every path (N15)', async () => {
    await control.scenario('text')
    const fresh = start()
    expect((await fresh.process.ready).ok).toBe(true)
    const resumed = start({ resume: 's1' })
    expect((await resumed.process.ready).ok).toBe(true)
    const requests = control.startRequests()
    expect(requests.map(({ method }) => method)).toEqual(['session/new', 'session/resume'])
    for (const request of requests) expect(request).toMatchObject({ mcpServers: [], systemPrompt: null, meta: null })
  })

  it('starts a recipe without the tool as before, also for an agent with the capabilities', async () => {
    await control.scenario('next-step')
    const { nextStep: _nextStep, ...plain } = claudeCodeRecipe({ override: async () => ok(control.agent) })
    const { process, updates } = start({}, plain)
    expect((await process.ready).ok).toBe(true)
    expect(control.startRequests()[0]).toMatchObject({ mcpServers: [], systemPrompt: null, meta: null })
    expect((await process.prompt('hello')).ok).toBe(true)
    expect(updates.filter((update) => update.type === 'next-step')).toEqual([])
  })
})

describe('AcpAgents, a call of the tool', () => {
  it('answers the call at once, gives the card to the listener before the turn ends, and drops every tool update of the call (N1)', async () => {
    await control.scenario('next-step')
    const { process, updates } = start()
    await process.ready
    expect(await process.prompt('hello')).toEqual({ ok: true, value: 'end_turn' })
    expect(await control.waitForMcp('next-1')).toMatchObject({ outcome: { result: { content: [{ type: 'text', text: RESULT_TEXT.shown }] } } })
    // The tool call shows no tool row: the four updates (three with the meta, one without it) are dropped.
    expect(updates).toEqual([
      {
        type: 'next-step',
        toolId: 'next-1',
        recap: NEXT_STEP_INPUT.recap,
        ask: NEXT_STEP_INPUT.ask,
        actions: ['Commit it', 'Check app first'],
        blocked: false
      },
      { type: 'text', text: 'Done.' }
    ])
  })

  it('shows no card for a recap only, and answers "No card: nothing waits on the user." (N6)', async () => {
    await control.scenario('next-step-recap')
    const { process, updates } = start()
    await process.ready
    await process.prompt('hello')
    const answer = await control.waitForMcp('next-1')
    expect(isToolError(answer)).toBe(false)
    expect(toolResultText(answer)).toBe(RESULT_TEXT.noCard)
    expect(nextSteps(updates)).toEqual([])
    // The tool call is still no tool row.
    expect(updates).toEqual([{ type: 'text', text: 'Done.' }])
  })

  it('answers an invalid input with a tool error that names the field, shows no card, and marks nothing as a tool row (N7)', async () => {
    await control.scenario('next-step', { input: { recap: 'r', ask: 'A'.repeat(130), actions: [{ label: 'Go' }] } })
    const { process, updates } = start()
    await process.ready
    await process.prompt('hello')
    const answer = await control.waitForMcp('next-1')
    expect(isToolError(answer)).toBe(true)
    expect(toolResultText(answer)).toBe('ask has 130 characters; the limit is 100.')
    expect(updates).toEqual([{ type: 'text', text: 'Done.' }])
  })

  it('keeps blocked: true', async () => {
    await control.scenario('next-step-blocked')
    const { process, updates } = start()
    await process.ready
    await process.prompt('hello')
    expect(nextSteps(updates)[0]).toMatchObject({ blocked: true })
  })

  it('gives each of two calls in one turn to the listener, in order (the slice keeps the last)', async () => {
    const second = { recap: 'Second.', ask: 'Push it?', actions: [{ label: 'Push' }] }
    await control.scenario('next-step-twice', { second })
    const { process, updates } = start()
    await process.ready
    await process.prompt('hello')
    expect(nextSteps(updates).map((update) => update.type === 'next-step' && update.ask)).toEqual([NEXT_STEP_INPUT.ask, 'Push it?'])
  })

  it('accepts a call with no session and no tool call: toolId is null (N19)', async () => {
    await control.scenario('next-step-no-session')
    const { process, updates } = start()
    await process.ready
    await process.prompt('hello')
    expect(toolResultText(await control.waitForMcp('next-1'))).toBe(RESULT_TEXT.shown)
    expect(nextSteps(updates)).toEqual([{ type: 'next-step', toolId: null, recap: NEXT_STEP_INPUT.recap, ask: NEXT_STEP_INPUT.ask, actions: ['Commit it', 'Check app first'], blocked: false }])
  })

  it('refuses a call that names another session with an outer -32602, and shows no card (N18)', async () => {
    await control.scenario('next-step-other-session')
    const { process, updates } = start()
    await process.ready
    await process.prompt('hello')
    const answer = await control.waitForMcp('next-1')
    expect(answer.failure?.code).toBe(-32602)
    expect(answer.outcome).toBeUndefined()
    expect(nextSteps(updates)).toEqual([])
  })

  it('accepts a call outside a turn', async () => {
    const later = { recap: 'Later.', ask: 'Run the tests again?', actions: [{ label: 'Run them' }] }
    await control.scenario('next-step-later', { later })
    const { process, updates } = start()
    await process.ready
    await process.prompt('hello')
    expect(nextSteps(updates)).toHaveLength(1)
    await control.open('later')
    expect(toolResultText(await control.waitForMcp('next-2'))).toBe(RESULT_TEXT.shown)
    expect(nextSteps(updates).map((update) => update.type === 'next-step' && update.ask)).toEqual([NEXT_STEP_INPUT.ask, 'Run the tests again?'])
  })

  it('drops a later update of the call that has no tool name in its meta, but decides again at each tool_call: a reused ID is a tool row in the next turn', async () => {
    await control.scenario('next-step')
    const { process, updates } = start()
    await process.ready
    await process.prompt('hello')
    // The agent reuses the call ID `next-1` for another tool in the next turn (the simulated agent reuses IDs).
    await control.scenario('next-step-steps', {
      prompt: [
        { do: 'update', update: { sessionUpdate: 'tool_call', toolCallId: 'next-1', title: 'Run the tests', kind: 'execute', status: 'pending' } },
        { do: 'update', update: { sessionUpdate: 'tool_call_update', toolCallId: 'next-1', status: 'completed' } }
      ]
    })
    await process.prompt('again')
    expect(updates.filter((update) => update.type !== 'next-step')).toEqual([
      { type: 'text', text: 'Done.' },
      { type: 'tool', id: 'next-1', title: 'Run the tests', toolKind: 'execute', status: 'pending' },
      { type: 'tool-update', id: 'next-1', title: null, toolKind: null, status: 'completed' }
    ])
  })

  it('does not drop a tool call of another tool', async () => {
    await control.scenario('next-step-steps', {
      prompt: [
        { do: 'update', update: { sessionUpdate: 'tool_call', toolCallId: 'other-1', title: 'Read it', kind: 'read', status: 'pending', _meta: { claudeCode: { toolName: 'Read' } } } },
        { do: 'update', update: { sessionUpdate: 'tool_call_update', toolCallId: 'other-1', status: 'completed' } }
      ]
    })
    const { process, updates } = start()
    await process.ready
    await process.prompt('hello')
    expect(updates.map((update) => update.type)).toEqual(['tool', 'tool-update'])
  })
})
