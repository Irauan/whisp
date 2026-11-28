import { err, ok, type Result } from '../../building-blocks/result'

/**
 * The MCP server of Aether and its one tool, `next_step` (decision 0018, story S1 of m1b-next-step).
 * The tool fields follow `wrap_up` of the Claude desktop app: `recap`, `ask`, `actions[].label` and
 * `blocked`. This file is pure: it checks the input, builds the replies of the three MCP methods, and
 * holds the system prompt text. `acp-agents.ts` serves it over the ACP connection. The names that only
 * one agent knows (the full tool name, the `_meta` keys) come from the recipe of that agent.
 */

/** The name of the server, as the client declares it in `mcpServers`. */
export const SERVER_NAME = 'aether'

/** The name of the tool. */
export const TOOL_NAME = 'next_step'

/** The one MCP revision of MCP over ACP. */
const MCP_VERSION = '2026-07-28'

const RECAP_LIMIT = 300
const ASK_LIMIT = 100
const LABEL_LIMIT = 24
const LABEL_WORDS = 3
const MAX_ACTIONS = 2

/** The tool results of a valid call (spec S1, "Flow", step 4). */
export const RESULT_TEXT = {
  shown: 'The card is shown. Do not wait for the answer. Write your closing message now.',
  noCard: 'No card: nothing waits on the user.'
} as const

/**
 * The text that Aether appends to the system prompt, when the agent can take it. Aether owns it.
 * It asks for a call only in a turn that leaves the user a decision: a call with a recap only costs a
 * model cycle and draws nothing.
 */
export const SYSTEM_PROMPT =
  'Aether shows a next-step card under your last message. Call mcp__aether__next_step only in a turn that leaves the user a decision: a choice of approach, a go-ahead, or an approval. Call it once, when the work is done, before your closing message. Do not call it when nothing waits on the user. recap: two or three short sentences, at most 300 characters: what is now true, and what is not done or not checked. ask: only when the next move is the user\'s call: one question of at most 100 characters, with no reason, no recommendation and no list of the options. actions: with ask only, 1 or 2 buttons; each label has 1 to 3 words and at most 24 characters; the first is your recommendation. A click sends the label as the user\'s next message. blocked: true when your work stops until the user answers. The tool returns at once; do not wait for the answer. Always write your closing message after the call; the card never replaces it.'

/** What a valid call with an `ask` asks the window to show. */
export interface NextStepCard {
  recap: string
  ask: string
  /** The trimmed labels, the recommended one first. One or two. */
  actions: string[]
  blocked: boolean
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const countOf = (text: string): number => [...text].length

/** A text field: a string with 1 to `limit` characters after trim. The messages name the field. */
function textOf(value: unknown, field: string, limit: number, emptyHint = ''): Result<string> {
  if (typeof value !== 'string') return err('invalid', `${field} must be text.`)
  const text = value.trim()
  if (text === '') return err('invalid', `${field} is empty.${emptyHint}`)
  const length = countOf(text)
  if (length > limit) return err('invalid', `${field} has ${length} characters; the limit is ${limit}.`)
  return ok(text)
}

/**
 * Checks the arguments of a call of the tool (the rules of `wrap_up`, spec S1 "Tool input rules").
 * A valid call with an `ask` gives the card. A valid call without an `ask` gives null: nothing waits
 * on the user. An invalid call gives the reason, which names the field. Other fields are ignored.
 */
export function parseNextStepInput(input: unknown): Result<NextStepCard | null> {
  if (!isObject(input)) return err('invalid', 'The input must be an object with a recap.')
  if (input.recap === undefined) return err('invalid', 'recap is required.')
  const recap = textOf(input.recap, 'recap', RECAP_LIMIT)
  if (!recap.ok) return recap

  const { actions } = input
  if (input.ask === undefined) {
    if (actions === undefined || (Array.isArray(actions) && actions.length === 0)) return ok(null)
    return err('invalid', 'actions needs an ask.')
  }
  const ask = textOf(input.ask, 'ask', ASK_LIMIT, ' Leave it out when nothing waits on the user.')
  if (!ask.ok) return ask

  if (actions !== undefined && !Array.isArray(actions)) return err('invalid', 'actions must be a list.')
  if (actions === undefined || actions.length === 0) return err('invalid', 'actions is required with ask: give 1 or 2 labels.')
  if (actions.length > MAX_ACTIONS) return err('invalid', `actions has ${actions.length} items; the limit is ${MAX_ACTIONS}.`)

  const labels: string[] = []
  for (const [index, item] of (actions as unknown[]).entries()) {
    const at = `actions[${index}]`
    if (!isObject(item)) return err('invalid', `${at} must be an object with a label.`)
    const label = textOf(item.label, `${at}.label`, LABEL_LIMIT)
    if (!label.ok) return label
    const words = label.value.split(/\s+/).length
    if (words > LABEL_WORDS) return err('invalid', `${at}.label has ${words} words; the limit is ${LABEL_WORDS}.`)
    const same = labels.find((other) => other.toLowerCase() === label.value.toLowerCase())
    if (same !== undefined) return err('invalid', `${at}.label repeats "${same}"; the labels must differ.`)
    labels.push(label.value)
  }

  const { blocked } = input
  if (blocked !== undefined && typeof blocked !== 'boolean') return err('invalid', 'blocked must be true or false.')
  return ok({ recap: recap.value, ask: ask.value, actions: labels, blocked: blocked ?? false })
}

/** The part of the capabilities of an agent that decides if Aether serves the tool. */
export interface ServerAbilities {
  mcpCapabilities?: { acp?: boolean | null | undefined; [key: string]: unknown } | null
  sessionCapabilities?: { systemPrompt?: unknown; [key: string]: unknown } | null
}

/**
 * True when Aether can serve the tool to the agent: it takes MCP servers over ACP, and an appended
 * system prompt. `systemPrompt: {}` counts as present. Any other agent starts as before (decision 0018).
 */
export function canServeNextStep(abilities: ServerAbilities | null | undefined): boolean {
  return abilities?.mcpCapabilities?.acp === true && abilities.sessionCapabilities?.systemPrompt != null
}

/** The inner MCP outcome of a request: a result, or an inner MCP error. */
export type NextStepReply = { result: unknown } | { error: { code: number; message: string } }

/** One MCP request that reached the server. `toolCallId` is the one that the adapter named, if any. */
export interface McpCall {
  method: string
  params?: Record<string, unknown> | undefined
  toolCallId?: string | undefined
}

export interface NextStepOptions {
  /** The `_meta` of the tool in the list, from the recipe of the agent (Claude: `anthropic/alwaysLoad`). */
  toolMeta?: Record<string, unknown> | undefined
  /** Called, before the reply, for a valid call with an `ask`. The window shows the card at the end of the turn. */
  show(card: NextStepCard & { toolId: string | null }): void
}

const TOOL = {
  name: TOOL_NAME,
  title: 'Next step',
  description:
    'Shows the user a next-step card under your last message: a short recap and, when the next move is the user\'s call, one question with 1 or 2 buttons. Call it only when a decision waits on the user, before your closing message. It returns at once.',
  inputSchema: {
    type: 'object',
    properties: {
      recap: { type: 'string', description: `Two or three short sentences, at most ${RECAP_LIMIT} characters: what is now true, and what is not done or not checked.` },
      ask: { type: 'string', description: `Only when the next move is the user's call: one question of at most ${ASK_LIMIT} characters.` },
      actions: {
        type: 'array',
        maxItems: MAX_ACTIONS,
        description: 'With ask only: 1 or 2 buttons. The first is your recommendation. A click sends the label as the next message of the user.',
        items: {
          type: 'object',
          properties: { label: { type: 'string', description: `1 to ${LABEL_WORDS} words, at most ${LABEL_LIMIT} characters.` } },
          required: ['label']
        }
      },
      blocked: { type: 'boolean', description: 'True when your work stops until the user answers.' }
    },
    required: ['recap']
  }
} as const

const textResult = (text: string, isError = false) => ({ result: { content: [{ type: 'text', text }], ...(isError ? { isError: true } : {}) } })

/**
 * The reply of the server to one MCP request: `server/discover`, `tools/list` and `tools/call`, and
 * `ping`. The shapes follow the schemas of Claude Code 2.1.x for MCP 2026-07-28. Any other method gets
 * an inner MCP error: it never throws, so the adapter never gets an outer failure for it.
 */
export function nextStepReply(call: McpCall, options: NextStepOptions): NextStepReply {
  switch (call.method) {
    case 'server/discover':
      return { result: { ttlMs: 0, cacheScope: 'private', supportedVersions: [MCP_VERSION], capabilities: { tools: {} } } }
    case 'tools/list':
      return {
        result: { ttlMs: 0, cacheScope: 'private', tools: [{ ...TOOL, ...(options.toolMeta === undefined ? {} : { _meta: options.toolMeta }) }] }
      }
    case 'ping':
      return { result: {} }
    case 'tools/call': {
      const name = call.params?.name
      if (name !== TOOL_NAME) return { error: { code: -32602, message: `Unknown tool "${String(name)}".` } }
      const parsed = parseNextStepInput(call.params?.arguments)
      if (!parsed.ok) return textResult(parsed.error.message, true)
      if (parsed.value === null) return textResult(RESULT_TEXT.noCard)
      // The card goes out before the reply: the agent cannot end the turn before it has the reply.
      options.show({ ...parsed.value, toolId: call.toolCallId ?? null })
      return textResult(RESULT_TEXT.shown)
    }
    default:
      return { error: { code: -32601, message: `Method not found: ${call.method}.` } }
  }
}
