// Tests of the scenarios of image paste (story S2 of milestone m1b-next-step), with a bare ACP client
// and no Aether code. Spec: `docs/milestones/m1b-next-step/stories/s2-image-paste.md`, "Locked tests".
//
// Only the scenarios `image…` advertise `promptCapabilities.image`. Each repeats the
// `sessionCapabilities` of its base, so a session resumes as today. The agent reports each
// `session/prompt` with its `params.prompt`, so a test reads the `image` blocks that the client sent.
// The tests wait on reported messages, never on a clock.
import { spawn, type ChildProcess } from 'node:child_process'
import { Readable, Writable } from 'node:stream'
import { client, methods, ndJsonStream, PROTOCOL_VERSION } from '@agentclientprotocol/sdk'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ControlServer } from './control'
import { IMAGE_CAPABILITIES, IMAGE_NEXT_STEP_CAPABILITIES, NEXT_STEP_CAPABILITIES, resolveScenario, scenarios } from './scenarios.mjs'

/** Fake image data in base64. The agent does not decode it. */
const PNG = Buffer.from('fake image bytes').toString('base64')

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

/** A stable ACP client of a new agent process. It keeps the updates of the agent. */
function connect() {
  const { command, args } = control.agent
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true })
  children.push(child)
  const updates: Record<string, unknown>[] = []
  const app = client({ name: 'test' }).onNotification(methods.client.session.update, ({ params }) => {
    updates.push(params.update as unknown as Record<string, unknown>)
  })
  const connection = app.connect(
    ndJsonStream(Writable.toWeb(child.stdin!) as WritableStream<Uint8Array>, Readable.toWeb(child.stdout!) as ReadableStream<Uint8Array>)
  )
  const initialize = async () =>
    (await connection.agent.request(methods.agent.initialize, {
      protocolVersion: PROTOCOL_VERSION,
      clientInfo: { name: 'test', version: '0' },
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }
    })) as unknown as { agentCapabilities: unknown }
  return { connection, updates, initialize }
}

const texts = (updates: Record<string, unknown>[]) =>
  updates.filter((update) => update.sessionUpdate === 'agent_message_chunk').map((update) => (update.content as { text: string }).text)

describe('simulated agent: the scenarios of image paste (m1b-next-step S2)', () => {
  it('advertises promptCapabilities.image only in the scenarios image…, with the sessionCapabilities of their base', () => {
    const added = Object.keys(scenarios).filter((name) => name.startsWith('image'))
    expect(added.sort()).toEqual(['image', 'image-next-step', 'image-steps'])
    expect(resolveScenario('image')).toHaveProperty('agentCapabilities', IMAGE_CAPABILITIES)
    expect(resolveScenario('image-steps')).toHaveProperty('agentCapabilities', IMAGE_CAPABILITIES)
    expect(resolveScenario('image-steps', { nextStep: true })).toHaveProperty('agentCapabilities', IMAGE_NEXT_STEP_CAPABILITIES)
    expect(resolveScenario('image-next-step')).toHaveProperty('agentCapabilities', IMAGE_NEXT_STEP_CAPABILITIES)
    // The default capabilities of today, and the ones of the next-step card, with the image capability.
    expect(IMAGE_CAPABILITIES).toEqual({ promptCapabilities: { image: true }, sessionCapabilities: { resume: {}, additionalDirectories: {} } })
    expect(IMAGE_NEXT_STEP_CAPABILITIES).toEqual({ ...NEXT_STEP_CAPABILITIES, promptCapabilities: { image: true } })
    // No other scenario advertises the image capability.
    const options: Record<string, Record<string, unknown>> = {
      'no-auto': { models: ['claude-haiku-5-5'] },
      'next-step-twice': { second: { recap: 'Again.' } },
      'next-step-later': { later: { recap: 'Later.' } }
    }
    for (const name of Object.keys(scenarios).filter((other) => !added.includes(other))) {
      const resolved = resolveScenario(name as keyof typeof scenarios, options[name] ?? {}) as { agentCapabilities?: Record<string, unknown> }
      expect(resolved.agentCapabilities?.promptCapabilities, `scenario ${name}`).toBeUndefined()
    }
  })

  it('advertises IMAGE_CAPABILITIES on initialize in the scenario image, and reports the image block of a prompt', async () => {
    await control.scenario('image', { chunks: ['Gre', 'en.'] })
    const agent = connect()
    expect((await agent.initialize()).agentCapabilities).toEqual(IMAGE_CAPABILITIES)
    const { sessionId } = await agent.connection.agent.request(methods.agent.session.new, { cwd: process.cwd(), mcpServers: [] })
    const prompt = [
      { type: 'text' as const, text: 'What is this?' },
      { type: 'image' as const, mimeType: 'image/png', data: PNG }
    ]
    expect(await agent.connection.agent.request(methods.agent.session.prompt, { sessionId, prompt })).toEqual({ stopReason: 'end_turn' })
    expect(texts(agent.updates)).toEqual(['Gre', 'en.'])
    const received = control.received('session/prompt')
    expect(received).toHaveLength(1)
    expect((received[0]!.params as { prompt: unknown }).prompt).toEqual(prompt)
  })

  it('resumes a session in the scenario image, as the scenarios of today do', async () => {
    await control.scenario('image')
    const agent = connect()
    await agent.initialize()
    await expect(agent.connection.agent.request(methods.agent.session.resume, { sessionId: 's1', cwd: process.cwd(), mcpServers: [] })).resolves.toMatchObject({
      modes: { currentModeId: 'default' }
    })
  })

  it('advertises IMAGE_NEXT_STEP_CAPABILITIES in the scenario image-next-step; with mcpServers: [] the call reports no server and the turn goes on', async () => {
    await control.scenario('image-next-step')
    const agent = connect()
    expect((await agent.initialize()).agentCapabilities).toEqual(IMAGE_NEXT_STEP_CAPABILITIES)
    const { sessionId } = await agent.connection.agent.request(methods.agent.session.new, { cwd: process.cwd(), mcpServers: [] })
    expect(await agent.connection.agent.request(methods.agent.session.prompt, { sessionId, prompt: [{ type: 'image', mimeType: 'image/png', data: PNG }] })).toEqual({
      stopReason: 'end_turn'
    })
    expect(await control.waitForMcp('next-1')).toEqual({
      id: 'next-1',
      failure: { code: null, message: 'The session declared no MCP server "aether" of the type acp.' }
    })
    expect(texts(agent.updates)).toEqual(['Done.'])
  })

  it('runs the steps of the options in the scenario image-steps', async () => {
    await control.scenario('image-steps', { nextStep: true, prompt: [{ do: 'say', text: 'Seen.' }] })
    const agent = connect()
    expect((await agent.initialize()).agentCapabilities).toEqual(IMAGE_NEXT_STEP_CAPABILITIES)
    const { sessionId } = await agent.connection.agent.request(methods.agent.session.new, { cwd: process.cwd(), mcpServers: [] })
    expect(await agent.connection.agent.request(methods.agent.session.prompt, { sessionId, prompt: [{ type: 'text', text: 'Hi' }] })).toEqual({ stopReason: 'end_turn' })
    expect(texts(agent.updates)).toEqual(['Seen.'])
  })
})
