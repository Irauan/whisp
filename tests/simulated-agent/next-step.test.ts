// Tests of the scenarios of the next-step card (story S1 of milestone m1b-next-step) and of the MCP
// steps of `mcp.mjs`, with a bare ACP client and no Aether code.
//
// The client of these tests is the one of the unstable SDK entry, with `McpOverAcpProvider`: it
// declares an MCP server `aether` over the ACP connection, as Aether does for an agent with the
// capabilities `mcpCapabilities.acp` and `sessionCapabilities.systemPrompt`. One test uses the
// client of the stable entry with `mcpServers: []`, as Aether does before this story.
//
// These tests are also the contract test of the SDK (brief, "Assumptions and risks"): an update of
// `@agentclientprotocol/sdk` that breaks MCP over ACP fails them.
// The tests wait on gates and on reported messages, never on a clock.
import { spawn, type ChildProcess } from 'node:child_process'
import { Readable, Writable } from 'node:stream'
import { client as stableClient, methods as stableMethods, ndJsonStream as stableStream } from '@agentclientprotocol/sdk'
import {
  client,
  McpOverAcpProvider,
  McpProtocolError,
  methods,
  ndJsonStream,
  PROTOCOL_VERSION,
  RequestError,
  type McpOperationContext,
  type McpOutcome,
  type RequestPermissionResponse
} from '@agentclientprotocol/sdk/unstable'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ControlServer, isToolError, toolResultText } from './control'
import { LOAD_ONLY_CAPABILITIES, NEXT_STEP_CAPABILITIES, NEXT_STEP_INPUT, resolveScenario, scenarios } from './scenarios.mjs'

/** The full name of the tool, as Claude Code names it. */
const TOOL = 'mcp__aether__next_step'

/** The system prompt and the `_meta` of a start request, as Aether sends them in this story. */
// The content is a list of text blocks, as the SDK schema and the Claude adapter (`clientSystemPrompt`) require.
const SYSTEM_PROMPT = { mode: 'append', content: [{ type: 'text', text: 'Aether shows a next-step card under your last message.' }] }
const META = { claudeCode: { options: { allowedTools: [TOOL] } } }

/** The tool result of a card that shows (spec, "Flow", step 4). */
const SHOWN = 'The card is shown. Do not wait for the answer. Write your closing message now.'
const shown = (): McpOutcome => ({ result: { content: [{ type: 'text', text: SHOWN }] } })

interface Served {
  context: McpOperationContext
}

interface Harness {
  child: ChildProcess
  updates: Record<string, unknown>[]
  /** Each MCP request that reached the handler of the server `aether`. */
  served: Served[]
  permissions: { toolCallId: string }[]
  /** The declaration of the server, for `mcpServers`. */
  declaration: { type: 'acp'; name: string; serverId: string }
  initialize(): Promise<Record<string, unknown>>
  newSession(extra?: Record<string, unknown>): Promise<string>
  prompt(sessionId: string): Promise<{ stopReason: string }>
  cancel(sessionId: string): Promise<void>
  request(method: string, params: Record<string, unknown>): Promise<unknown>
}

let control: ControlServer
let children: ChildProcess[]

beforeEach(async () => {
  control = await ControlServer.start()
  children = []
})

afterEach(async () => {
  for (const child of children) child.kill()
  await control.close()
})

function spawnAgent(): ChildProcess {
  const { command, args } = control.agent
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true })
  children.push(child)
  return child
}

/**
 * A client of the unstable entry that serves the MCP server `aether` over ACP. `answer` gives the
 * outcome of each request; by default a `tools/call` gets the tool result of a shown card. `admit`
 * refuses a request with another session, as the provider of Aether does.
 */
function startServing(answer: (context: McpOperationContext) => McpOutcome | Promise<McpOutcome> = shown): Harness {
  const child = spawnAgent()
  const updates: Record<string, unknown>[] = []
  const served: Served[] = []
  const permissions: { toolCallId: string }[] = []
  const sessions = new Set<string>()
  const provider = new McpOverAcpProvider()
  const app = client({ name: 'test' })
    .onNotification(methods.client.session.update, ({ params }) => {
      updates.push(params.update as unknown as Record<string, unknown>)
    })
    .onRequest(methods.client.session.requestPermission, async ({ params }): Promise<RequestPermissionResponse> => {
      permissions.push({ toolCallId: params.toolCall.toolCallId })
      return { outcome: { outcome: 'selected', optionId: 'yes' } }
    })
    .onRequest(methods.client.mcp.message, provider.handleRequest)
  const connection = app.connect(
    ndJsonStream(Writable.toWeb(child.stdin!) as WritableStream<Uint8Array>, Readable.toWeb(child.stdout!) as ReadableStream<Uint8Array>)
  )
  const registration = provider.registerServer(connection.agent, {
    name: 'aether',
    handler: async (context) => {
      served.push({ context })
      return answer(context)
    },
    admit: (request) => {
      if (request.sessionId !== undefined && !sessions.has(request.sessionId)) request.rejectSession(`Unknown session ${request.sessionId}`)
    }
  })
  const declaration = registration.declaration
  return {
    child,
    updates,
    served,
    permissions,
    declaration,
    initialize: async () =>
      (await connection.agent.request(methods.agent.initialize, {
        protocolVersion: PROTOCOL_VERSION,
        clientInfo: { name: 'test', version: '0' },
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }
      })) as unknown as Record<string, unknown>,
    newSession: async (extra = {}) => {
      const { sessionId } = await connection.agent.request(methods.agent.session.new, {
        cwd: process.cwd(),
        mcpServers: [declaration],
        systemPrompt: SYSTEM_PROMPT,
        _meta: META,
        ...extra
      } as never)
      sessions.add(sessionId)
      return sessionId
    },
    prompt: (sessionId) => connection.agent.request(methods.agent.session.prompt, { sessionId, prompt: [{ type: 'text', text: 'hello' }] }),
    cancel: (sessionId) => connection.agent.notify(methods.agent.session.cancel, { sessionId }),
    request: async (method, params) => {
      if (typeof params.sessionId === 'string') sessions.add(params.sessionId)
      return connection.agent.request(method as never, params as never)
    }
  }
}

const texts = (updates: Record<string, unknown>[]) =>
  updates.filter((update) => update.sessionUpdate === 'agent_message_chunk').map((update) => (update.content as { text: string }).text)

/** The updates of one tool call, without the text. */
const toolUpdates = (updates: Record<string, unknown>[], id: string) =>
  updates.filter((update) => (update.sessionUpdate === 'tool_call' || update.sessionUpdate === 'tool_call_update') && update.toolCallId === id)

/** The scenarios of today: each keeps its capabilities (spec, "Locked tests"). */
const SCENARIOS_OF_TODAY: [keyof typeof scenarios, Record<string, unknown>][] = [
  ['text', {}],
  ['tool', {}],
  ['sign-in-error', {}],
  ['crash', {}],
  ['slow-start', {}],
  ['no-auto', { models: ['claude-haiku-5-5'] }],
  ['child-process', {}],
  ['slow-exit', {}],
  ['permissions', {}],
  ['always', {}],
  ['steps', {}]
]

describe('simulated agent: the scenarios of the next-step card (m1b-next-step S1)', () => {
  describe('capabilities', () => {
    it('keeps the capabilities of today in every scenario of today, and only the next-step scenarios advertise the card capabilities', () => {
      for (const [name, options] of SCENARIOS_OF_TODAY) {
        expect(resolveScenario(name, options), `scenario ${name}`).not.toHaveProperty('agentCapabilities')
      }
      const added = Object.keys(scenarios).filter((name) => name.startsWith('next-step'))
      expect(added.length).toBeGreaterThan(0)
      expect(Object.keys(scenarios).filter((name) => !name.startsWith('next-step')).sort()).toEqual(SCENARIOS_OF_TODAY.map(([name]) => name).sort())
      const options: Record<string, Record<string, unknown>> = { 'next-step-twice': { second: { recap: 'Again.' } }, 'next-step-later': { later: { recap: 'Later.' } } }
      for (const name of added) {
        const { agentCapabilities } = resolveScenario(name as keyof typeof scenarios, options[name] ?? {}) as { agentCapabilities?: unknown }
        expect(agentCapabilities, `scenario ${name}`).toEqual(name === 'next-step-load' ? LOAD_ONLY_CAPABILITIES : NEXT_STEP_CAPABILITIES)
      }
    })

    it('advertises the capabilities of today on initialize in a scenario of today, and has no session/load', async () => {
      await control.scenario('text')
      const agent = startServing()
      const answer = await agent.initialize()
      expect(answer.agentCapabilities).toEqual({ sessionCapabilities: { resume: {}, additionalDirectories: {} } })
      await expect(agent.request('session/load', { sessionId: 's1', cwd: process.cwd(), mcpServers: [] })).rejects.toMatchObject({ code: -32601 })
    })

    it('advertises mcpCapabilities.acp and sessionCapabilities.systemPrompt in the scenario next-step', async () => {
      await control.scenario('next-step')
      const agent = startServing()
      expect((await agent.initialize()).agentCapabilities).toEqual(NEXT_STEP_CAPABILITIES)
    })
  })

  describe('the stable client of today', () => {
    it('starts a session of a next-step scenario with mcpServers: []; the step reports that no server was declared, sends no tool call, and the turn goes on', async () => {
      await control.scenario('next-step')
      const child = spawnAgent()
      const updates: Record<string, unknown>[] = []
      const app = stableClient({ name: 'test' }).onNotification(stableMethods.client.session.update, ({ params }) => {
        updates.push(params.update as unknown as Record<string, unknown>)
      })
      const connection = app.connect(
        stableStream(Writable.toWeb(child.stdin!) as WritableStream<Uint8Array>, Readable.toWeb(child.stdout!) as ReadableStream<Uint8Array>)
      )
      await connection.agent.request(stableMethods.agent.initialize, {
        protocolVersion: PROTOCOL_VERSION,
        clientInfo: { name: 'test', version: '0' },
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }
      })
      const { sessionId } = await connection.agent.request(stableMethods.agent.session.new, { cwd: process.cwd(), mcpServers: [] })
      expect(await connection.agent.request(stableMethods.agent.session.prompt, { sessionId, prompt: [{ type: 'text', text: 'hello' }] })).toEqual({
        stopReason: 'end_turn'
      })
      expect(await control.waitForMcp('next-1')).toEqual({
        id: 'next-1',
        failure: { code: null, message: 'The session declared no MCP server "aether" of the type acp.' }
      })
      expect(toolUpdates(updates, 'next-1')).toEqual([])
      expect(texts(updates)).toEqual(['Done.'])
      expect(control.received('mcp/message')).toEqual([])
    })
  })

  describe('MCP over ACP', () => {
    it('accepts the acp server, the system prompt and the _meta on session/new, and records them', async () => {
      await control.scenario('next-step')
      const agent = startServing()
      await agent.initialize()
      const sessionId = await agent.newSession()
      expect(sessionId).toBe('s1')
      expect(control.startRequests()).toEqual([
        { method: 'session/new', pid: control.pids[0], sessionId: null, mcpServers: [agent.declaration], systemPrompt: SYSTEM_PROMPT, meta: META }
      ])
    })

    it('next-step: sends the tool call with the meta, calls tools/call through MCP over ACP with the session and the tool call, reports the tool result, then replies', async () => {
      await control.scenario('next-step')
      const agent = startServing()
      await agent.initialize()
      const sessionId = await agent.newSession()
      expect(await agent.prompt(sessionId)).toEqual({ stopReason: 'end_turn' })

      // The MCP request: `tools/call` of `next_step`, with the input as the arguments, and valid MCP metadata.
      expect(agent.served).toHaveLength(1)
      const { context } = agent.served[0]!
      expect(context.method).toBe('tools/call')
      expect(context.params).toMatchObject({ name: 'next_step', arguments: NEXT_STEP_INPUT })
      expect(context.sessionId).toBe(sessionId)
      expect(context.toolCallId).toBe('next-1')
      expect(context.protocolVersion).toEqual(expect.any(String))
      expect(context.clientInfo).toMatchObject({ name: 'simulated-agent' })

      // The report: the tool result that the client returned.
      const answer = await control.waitForMcp('next-1')
      expect(answer).toEqual({ id: 'next-1', outcome: shown() })
      expect(toolResultText(answer)).toBe(SHOWN)
      expect(isToolError(answer)).toBe(false)

      // The tool updates: three with the meta of Claude Code, then one without it. The reply comes after.
      const meta = { claudeCode: { toolName: TOOL } }
      expect(toolUpdates(agent.updates, 'next-1')).toEqual([
        { sessionUpdate: 'tool_call', toolCallId: 'next-1', title: TOOL, kind: 'other', status: 'pending', rawInput: NEXT_STEP_INPUT, _meta: meta },
        { sessionUpdate: 'tool_call_update', toolCallId: 'next-1', status: 'in_progress', _meta: meta },
        { sessionUpdate: 'tool_call_update', toolCallId: 'next-1', status: 'completed', _meta: meta },
        { sessionUpdate: 'tool_call_update', toolCallId: 'next-1', rawOutput: shown() }
      ])
      expect(texts(agent.updates)).toEqual(['Done.'])
      expect(agent.updates.at(-1)).toMatchObject({ sessionUpdate: 'agent_message_chunk' })
    })

    it('reports a tool error (isError) of the client, and marks the tool call failed', async () => {
      await control.scenario('next-step', { input: { recap: 'x', ask: 'A'.repeat(101), actions: [{ label: 'Go' }] } })
      const error: McpOutcome = { result: { content: [{ type: 'text', text: 'ask has 101 characters; the limit is 100.' }], isError: true } }
      const agent = startServing(() => error)
      await agent.initialize()
      expect(await agent.prompt(await agent.newSession())).toEqual({ stopReason: 'end_turn' })
      const answer = await control.waitForMcp('next-1')
      expect(isToolError(answer)).toBe(true)
      expect(toolResultText(answer)).toBe('ask has 101 characters; the limit is 100.')
      expect(toolUpdates(agent.updates, 'next-1')[2]).toMatchObject({ status: 'failed' })
    })

    it('reports an inner MCP error of the client', async () => {
      await control.scenario('next-step')
      const agent = startServing(() => {
        throw new McpProtocolError(-32602, 'Unknown tool')
      })
      await agent.initialize()
      expect(await agent.prompt(await agent.newSession())).toEqual({ stopReason: 'end_turn' })
      expect(await control.waitForMcp('next-1')).toEqual({ id: 'next-1', outcome: { error: { code: -32602, message: 'Unknown tool' } } })
      expect(texts(agent.updates)).toEqual(['Done.'])
    })

    it('mcp: sends server/discover and tools/list to the declared server, and reports each outcome', async () => {
      await control.scenario('next-step-steps', {
        prompt: [
          { do: 'mcp', id: 'discover', method: 'server/discover' },
          { do: 'mcp', id: 'list', method: 'tools/list' }
        ]
      })
      const agent = startServing((context) => ({ result: { method: context.method } }))
      await agent.initialize()
      const sessionId = await agent.newSession()
      await agent.prompt(sessionId)
      expect(agent.served.map(({ context }) => [context.method, context.sessionId, context.toolCallId])).toEqual([
        ['server/discover', sessionId, undefined],
        ['tools/list', sessionId, undefined]
      ])
      expect(await control.waitForMcp('discover')).toEqual({ id: 'discover', outcome: { result: { method: 'server/discover' } } })
      expect(await control.waitForMcp('list')).toEqual({ id: 'list', outcome: { result: { method: 'tools/list' } } })
    })

    it('next-step-other-session: names a session that is not the one of the process; the client refuses it with an outer -32602, and the turn goes on', async () => {
      await control.scenario('next-step-other-session')
      const agent = startServing()
      await agent.initialize()
      expect(await agent.prompt(await agent.newSession())).toEqual({ stopReason: 'end_turn' })
      const answer = await control.waitForMcp('next-1')
      expect(answer.failure?.code).toBe(-32602)
      expect(answer.outcome).toBeUndefined()
      expect(agent.served).toEqual([])
      expect(texts(agent.updates)).toEqual(['Done.'])
    })

    it('next-step-no-session: the MCP request names no session and no tool call', async () => {
      await control.scenario('next-step-no-session')
      const agent = startServing()
      await agent.initialize()
      await agent.prompt(await agent.newSession())
      expect(agent.served).toHaveLength(1)
      expect(agent.served[0]!.context.sessionId).toBeUndefined()
      expect(agent.served[0]!.context.toolCallId).toBeUndefined()
      expect(toolResultText(await control.waitForMcp('next-1'))).toBe(SHOWN)
      // The tool call still shows in the ACP stream, with its meta.
      expect(toolUpdates(agent.updates, 'next-1')[0]).toMatchObject({ sessionUpdate: 'tool_call', _meta: { claudeCode: { toolName: TOOL } } })
    })

    it('next-step-recap and next-step-blocked: the arguments are a recap only, and the input with blocked: true', async () => {
      await control.scenario('next-step-recap', { recap: 'All done.' })
      const agent = startServing()
      await agent.initialize()
      const sessionId = await agent.newSession()
      await agent.prompt(sessionId)
      expect(agent.served[0]!.context.params).toMatchObject({ name: 'next_step', arguments: { recap: 'All done.' } })

      await control.scenario('next-step-blocked')
      await agent.prompt(sessionId)
      expect(agent.served[1]!.context.params).toMatchObject({ name: 'next_step', arguments: { ...NEXT_STEP_INPUT, blocked: true } })
      expect((await control.waitForMcp('next-1')).id).toBe('next-1')
      expect((await control.waitForMcp('next-1')).id).toBe('next-1')
    })

    it('next-step-twice: two calls in one turn, each reported under its own tool call', async () => {
      const second = { recap: 'Second.', ask: 'Push it?', actions: [{ label: 'Push' }] }
      await control.scenario('next-step-twice', { second })
      const agent = startServing()
      await agent.initialize()
      await agent.prompt(await agent.newSession())
      expect(agent.served.map(({ context }) => [context.toolCallId, (context.params as { arguments?: unknown }).arguments])).toEqual([
        ['next-1', NEXT_STEP_INPUT],
        ['next-2', second]
      ])
      expect((await control.waitForMcp('next-1')).outcome).toEqual(shown())
      expect((await control.waitForMcp('next-2')).outcome).toEqual(shown())
      expect(texts(agent.updates)).toEqual(['Done.'])
    })

    it('next-step-stop: calls, then waits at the gate; a cancel there ends the turn as cancelled with no reply', async () => {
      await control.scenario('next-step-stop')
      const agent = startServing()
      await agent.initialize()
      const sessionId = await agent.newSession()
      const turn = agent.prompt(sessionId)
      await control.waitForGate('stop')
      expect(toolResultText(await control.waitForMcp('next-1'))).toBe(SHOWN)
      await agent.cancel(sessionId)
      expect(await turn).toEqual({ stopReason: 'cancelled' })
      expect(texts(agent.updates)).toEqual([])
    })

    it('next-step-fail: calls, then the prompt fails with the JSON-RPC error', async () => {
      await control.scenario('next-step-fail')
      const agent = startServing()
      await agent.initialize()
      const failed = agent.prompt(await agent.newSession())
      await expect(failed).rejects.toBeInstanceOf(RequestError)
      await expect(failed).rejects.toMatchObject({ code: -32603 })
      expect(toolResultText(await control.waitForMcp('next-1'))).toBe(SHOWN)
    })

    it('next-step-later: the turn ends; after the gate, outside the turn, a second call comes', async () => {
      const later = { recap: 'Later.', ask: 'Run the tests again?', actions: [{ label: 'Run them' }] }
      await control.scenario('next-step-later', { later })
      const agent = startServing()
      await agent.initialize()
      expect(await agent.prompt(await agent.newSession())).toEqual({ stopReason: 'end_turn' })
      expect(agent.served).toHaveLength(1)
      await control.waitForGate('later')
      await control.open('later')
      const answer = await control.waitForMcp('next-2')
      expect(toolResultText(answer)).toBe(SHOWN)
      expect(agent.served[1]!.context.params).toMatchObject({ arguments: later })
    })

    it('next-step-later with first: null calls only outside the turn', async () => {
      await control.scenario('next-step-later', { first: null, later: NEXT_STEP_INPUT })
      const agent = startServing()
      await agent.initialize()
      await agent.prompt(await agent.newSession())
      expect(agent.served).toEqual([])
      await control.open('later')
      expect((await control.waitForMcp('next-2')).outcome).toEqual(shown())
    })

    it('next-step-permission: after the turn and the gate, asks a permission outside the turn', async () => {
      await control.scenario('next-step-permission')
      const agent = startServing()
      await agent.initialize()
      expect(await agent.prompt(await agent.newSession())).toEqual({ stopReason: 'end_turn' })
      await control.waitForGate('ask')
      expect(agent.permissions).toEqual([])
      await control.open('ask')
      expect(await control.waitForPermission('run-tests')).toEqual({ id: 'run-tests', outcome: { outcome: 'selected', optionId: 'yes' } })
      expect(agent.permissions).toEqual([{ toolCallId: 'run-tests' }])
    })

    it('next-step-text-later: after the turn and the gate, sends text outside the turn', async () => {
      await control.scenario('next-step-text-later', { later: 'Also, the build is green.' })
      const agent = startServing()
      await agent.initialize()
      await agent.prompt(await agent.newSession())
      expect(texts(agent.updates)).toEqual(['Done.'])
      await control.open('later')
      await control.waitForGatePassed('later')
      await expect.poll(() => texts(agent.updates)).toEqual(['Done.', 'Also, the build is green.'])
    })

    it('finds the server that session/resume declared, in a new process', async () => {
      await control.scenario('next-step')
      const agent = startServing()
      await agent.initialize()
      await agent.request(methods.agent.session.resume, {
        sessionId: 's7',
        cwd: process.cwd(),
        mcpServers: [agent.declaration],
        systemPrompt: SYSTEM_PROMPT,
        _meta: META
      })
      expect(control.startRequests()).toEqual([
        { method: 'session/resume', pid: control.pids[0], sessionId: 's7', mcpServers: [agent.declaration], systemPrompt: SYSTEM_PROMPT, meta: META }
      ])
      await agent.prompt('s7')
      expect(agent.served[0]!.context.sessionId).toBe('s7')
      expect(toolResultText(await control.waitForMcp('next-1'))).toBe(SHOWN)
    })

    it('next-step-load: advertises loadSession and no resume; refuses session/resume, loads with the server, then calls', async () => {
      await control.scenario('next-step-load')
      const agent = startServing()
      expect((await agent.initialize()).agentCapabilities).toEqual(LOAD_ONLY_CAPABILITIES)
      await expect(agent.request('session/resume', { sessionId: 's3', cwd: process.cwd(), mcpServers: [agent.declaration] })).rejects.toMatchObject({
        code: -32601
      })
      await agent.request(methods.agent.session.load, {
        sessionId: 's3',
        cwd: process.cwd(),
        mcpServers: [agent.declaration],
        systemPrompt: SYSTEM_PROMPT,
        _meta: META
      })
      expect(control.startRequests().map(({ method, sessionId }) => [method, sessionId])).toEqual([
        ['session/resume', 's3'],
        ['session/load', 's3']
      ])
      await agent.prompt('s3')
      expect(agent.served[0]!.context.sessionId).toBe('s3')
      expect(toolResultText(await control.waitForMcp('next-1'))).toBe(SHOWN)
    })

    it('refuses the scenarios next-step-twice and next-step-later without their second input, in the test', async () => {
      await expect(control.scenario('next-step-twice')).rejects.toThrow('second')
      await expect(control.scenario('next-step-later')).rejects.toThrow('later')
    })
  })
})
