import { describe, expect, it } from 'vitest'
import { canServeNextStep, nextStepReply, parseNextStepInput, RESULT_TEXT, SERVER_NAME, SYSTEM_PROMPT, TOOL_NAME, type NextStepCard } from './next-step-tool'

const valid = { recap: 'The toggle is in place. Nothing is committed.', ask: 'Commit the change now?', actions: [{ label: 'Commit it' }, { label: 'Check app first' }] }

const card = (input: unknown): NextStepCard | null => {
  const parsed = parseNextStepInput(input)
  if (!parsed.ok) throw new Error(parsed.error.message)
  return parsed.value
}

const refusal = (input: unknown): string => {
  const parsed = parseNextStepInput(input)
  if (parsed.ok) throw new Error('The input was accepted.')
  return parsed.error.message
}

describe('parseNextStepInput, the tool input rules (N6 and N7)', () => {
  it('accepts a recap, an ask and 1 or 2 labels, and trims every text', () => {
    expect(card(valid)).toEqual({ recap: valid.recap, ask: valid.ask, actions: ['Commit it', 'Check app first'], blocked: false })
    expect(card({ recap: '  r  ', ask: ' Go on? ', actions: [{ label: ' Go ' }], blocked: true })).toEqual({ recap: 'r', ask: 'Go on?', actions: ['Go'], blocked: true })
  })

  it('gives no card for a recap only: nothing waits on the user (N6)', () => {
    expect(card({ recap: 'All done.' })).toBeNull()
    expect(card({ recap: 'All done.', actions: [] })).toBeNull()
  })

  it('ignores other fields, such as the app action of an item', () => {
    expect(card({ ...valid, extra: 1, actions: [{ label: 'Commit it', action: 'commit' }] })?.actions).toEqual(['Commit it'])
  })

  it('refuses an input that is not an object, and a missing, blank or long recap', () => {
    expect(refusal(null)).toMatch(/object/)
    expect(refusal('x')).toMatch(/object/)
    expect(refusal({})).toBe('recap is required.')
    expect(refusal({ recap: 3 })).toBe('recap must be text.')
    expect(refusal({ recap: '   ' })).toBe('recap is empty.')
    expect(refusal({ recap: 'r'.repeat(301) })).toBe('recap has 301 characters; the limit is 300.')
    expect(card({ recap: 'r'.repeat(300) })).toBeNull()
  })

  it('refuses an ask of 101 characters, and names the field and the count (N7)', () => {
    expect(refusal({ ...valid, ask: 'A'.repeat(101) })).toBe('ask has 101 characters; the limit is 100.')
    expect(card({ ...valid, ask: 'A'.repeat(100) })?.ask).toHaveLength(100)
    expect(refusal({ ...valid, ask: 7 })).toBe('ask must be text.')
    expect(refusal({ ...valid, ask: '  ' })).toBe('ask is empty. Leave it out when nothing waits on the user.')
  })

  it('refuses 3 actions, and 0 actions with an ask (N7)', () => {
    expect(refusal({ ...valid, actions: [{ label: 'One' }, { label: 'Two' }, { label: 'Three' }] })).toBe('actions has 3 items; the limit is 2.')
    expect(refusal({ recap: 'r', ask: 'Go on?' })).toBe('actions is required with ask: give 1 or 2 labels.')
    expect(refusal({ recap: 'r', ask: 'Go on?', actions: [] })).toBe('actions is required with ask: give 1 or 2 labels.')
    expect(refusal({ ...valid, actions: 'Go' })).toBe('actions must be a list.')
  })

  it('refuses actions without an ask (N7)', () => {
    expect(refusal({ recap: 'r', actions: [{ label: 'Go' }] })).toBe('actions needs an ask.')
  })

  it('refuses a label of 4 words, of 25 characters, a blank label and an item without a label (N7)', () => {
    expect(refusal({ ...valid, actions: [{ label: 'Commit it right now' }] })).toBe('actions[0].label has 4 words; the limit is 3.')
    expect(refusal({ ...valid, actions: [{ label: 'Go' }, { label: 'x'.repeat(25) }] })).toBe('actions[1].label has 25 characters; the limit is 24.')
    expect(refusal({ ...valid, actions: [{ label: ' ' }] })).toBe('actions[0].label is empty.')
    expect(refusal({ ...valid, actions: [{}] })).toBe('actions[0].label must be text.')
    expect(refusal({ ...valid, actions: ['Go'] })).toBe('actions[0] must be an object with a label.')
    expect(card({ ...valid, actions: [{ label: 'x'.repeat(24) }] })?.actions).toEqual(['x'.repeat(24)])
  })

  it('refuses two equal labels, also with another case or space (N7)', () => {
    expect(refusal({ ...valid, actions: [{ label: 'Commit it' }, { label: 'Commit it' }] })).toBe('actions[1].label repeats "Commit it"; the labels must differ.')
    expect(refusal({ ...valid, actions: [{ label: 'Commit it' }, { label: ' commit it ' }] })).toMatch(/must differ/)
  })

  it('refuses a blocked that is not a boolean', () => {
    expect(refusal({ ...valid, blocked: 'yes' })).toBe('blocked must be true or false.')
  })
})

describe('canServeNextStep', () => {
  it('needs mcpCapabilities.acp and sessionCapabilities.systemPrompt, and treats {} as present', () => {
    expect(canServeNextStep({ mcpCapabilities: { acp: true }, sessionCapabilities: { systemPrompt: {} } })).toBe(true)
    expect(canServeNextStep({ mcpCapabilities: { acp: true }, sessionCapabilities: { systemPrompt: { mode: {} } } })).toBe(true)
    expect(canServeNextStep({ mcpCapabilities: { acp: true }, sessionCapabilities: { resume: {} } })).toBe(false)
    expect(canServeNextStep({ mcpCapabilities: { acp: true }, sessionCapabilities: { systemPrompt: null } })).toBe(false)
    expect(canServeNextStep({ mcpCapabilities: { acp: false }, sessionCapabilities: { systemPrompt: {} } })).toBe(false)
    expect(canServeNextStep({ mcpCapabilities: { http: true }, sessionCapabilities: { systemPrompt: {} } })).toBe(false)
    expect(canServeNextStep({ sessionCapabilities: { resume: {}, additionalDirectories: {} } })).toBe(false)
    expect(canServeNextStep(undefined)).toBe(false)
  })
})

describe('nextStepReply, the MCP methods of the server', () => {
  const call = (method: string, params?: Record<string, unknown>, toolCallId?: string) => {
    const cards: (NextStepCard & { toolId: string | null })[] = []
    const reply = nextStepReply({ method, params, toolCallId }, { toolMeta: { 'anthropic/alwaysLoad': true }, show: (shown) => cards.push(shown) })
    return { reply, cards }
  }

  const text = (reply: ReturnType<typeof nextStepReply>) => {
    if (!('result' in reply)) throw new Error('No result.')
    return (reply.result as { content: { text: string }[] }).content[0]?.text
  }

  it('answers server/discover with the version and the tools capability', () => {
    const { reply } = call('server/discover')
    expect(reply).toEqual({
      result: { ttlMs: 0, cacheScope: 'private', supportedVersions: ['2026-07-28'], capabilities: { tools: {} } }
    })
  })

  it('lists the one tool, with its schema and its meta', () => {
    const { reply } = call('tools/list')
    if (!('result' in reply)) throw new Error('No result.')
    const result = reply.result as { ttlMs: number; cacheScope: string; tools: { name: string; description: string; inputSchema: { required: string[]; properties: Record<string, unknown> }; _meta: unknown }[] }
    expect(result.ttlMs).toBe(0)
    expect(result.cacheScope).toBe('private')
    expect(result.tools).toHaveLength(1)
    const [tool] = result.tools
    expect(tool?.name).toBe(TOOL_NAME)
    expect(tool?.name).toBe('next_step')
    expect(SERVER_NAME).toBe('aether')
    expect(tool?.inputSchema.required).toEqual(['recap'])
    expect(Object.keys(tool?.inputSchema.properties ?? {})).toEqual(['recap', 'ask', 'actions', 'blocked'])
    expect(tool?._meta).toEqual({ 'anthropic/alwaysLoad': true })
    expect(tool?.description).toMatch(/card/)
  })

  it('shows the card for a valid call, and answers at once with the text of a shown card, and the tool call ID', () => {
    const { reply, cards } = call('tools/call', { name: 'next_step', arguments: valid }, 'tc1')
    expect(text(reply)).toBe(RESULT_TEXT.shown)
    expect(RESULT_TEXT.shown).toBe('The card is shown. Do not wait for the answer. Write your closing message now.')
    expect(reply).toEqual({ result: { content: [{ type: 'text', text: RESULT_TEXT.shown }] } })
    expect(cards).toEqual([{ toolId: 'tc1', recap: valid.recap, ask: valid.ask, actions: ['Commit it', 'Check app first'], blocked: false }])
  })

  it('gives toolId null when the request names no tool call (N19)', () => {
    const { cards } = call('tools/call', { name: 'next_step', arguments: valid })
    expect(cards[0]?.toolId).toBeNull()
  })

  it('shows no card for a recap only (N6)', () => {
    const { reply, cards } = call('tools/call', { name: 'next_step', arguments: { recap: 'All done.' } }, 'tc1')
    expect(text(reply)).toBe('No card: nothing waits on the user.')
    expect(reply).not.toHaveProperty('result.isError')
    expect(cards).toEqual([])
  })

  it('answers an invalid input with an MCP tool error that names the field, and shows no card (N7)', () => {
    const { reply, cards } = call('tools/call', { name: 'next_step', arguments: { ...valid, ask: 'A'.repeat(130) } }, 'tc1')
    expect(reply).toEqual({ result: { content: [{ type: 'text', text: 'ask has 130 characters; the limit is 100.' }], isError: true } })
    expect(cards).toEqual([])
  })

  it('answers a call without arguments as an input error', () => {
    const { reply, cards } = call('tools/call', { name: 'next_step' })
    expect(reply).toMatchObject({ result: { isError: true } })
    expect(cards).toEqual([])
  })

  it('answers an unknown tool and an unknown method with an inner MCP error', () => {
    expect(call('tools/call', { name: 'other', arguments: valid }).reply).toEqual({ error: { code: -32602, message: 'Unknown tool "other".' } })
    expect(call('tools/call').reply).toEqual({ error: { code: -32602, message: 'Unknown tool "undefined".' } })
    expect(call('resources/list').reply).toEqual({ error: { code: -32601, message: 'Method not found: resources/list.' } })
    expect(call('ping').reply).toEqual({ result: {} })
  })
})

describe('SYSTEM_PROMPT', () => {
  it('names the tool and says when to call it', () => {
    expect(SYSTEM_PROMPT).toContain('mcp__aether__next_step')
    expect(SYSTEM_PROMPT).toContain('only in a turn that leaves the user a decision')
    expect(SYSTEM_PROMPT).toContain('Always write your closing message after the call')
  })
})
