// The MCP requests that the simulated agent sends to the client (added for story S1 of milestone
// m1b-next-step, the next-step card).
//
// A client can declare an MCP server that it serves itself over the ACP connection: an entry
// `{ type: 'acp', name, serverId }` in the `mcpServers` of `session/new`, `session/resume` or
// `session/load` (MCP over ACP). The agent then sends each MCP request to the client as an
// `mcp/message` request, through `McpOverAcpCaller` of `@agentclientprotocol/sdk/unstable`, as the
// Claude Code adapter does. So the inner MCP `_meta` is the one that a real adapter sends.
//
// The steps find the server by its name among the servers of the type `acp` that the client
// declared for the session on its last start request.
//
//   { do: 'mcp', id, method, params?, server?, session? }
//                                                send one MCP request to the server (default
//                                                `aether`), for example `server/discover` or
//                                                `tools/list`, and report the outcome
//   { do: 'next-step', id, input, server?, session? }
//                                                call the tool `next_step` of the server, as Claude
//                                                Code does for `mcp__aether__next_step`: a
//                                                `tool_call` and a `tool_call_update` (in_progress)
//                                                with `_meta.claudeCode.toolName`, then `tools/call`
//                                                with `input` as the arguments, then a
//                                                `tool_call_update` (completed) with the meta, and
//                                                one `tool_call_update` without the meta. `id` is the
//                                                toolCallId. Reports the outcome.
//
// `session` says what the MCP request names:
//   'own' (default)  the session of the turn, and for `next-step` the tool call `id`
//   'none'           no session and no tool call
//   'other'          the session `other-session`, which is not the session of this process, and
//                    for `next-step` the tool call `id`
//
// The agent reports the outcome of each step on the control pipe:
//   { type: 'mcp', id, outcome }                 the inner MCP outcome: { result } or { error }
//   { type: 'mcp', id, failure }                 no outer answer: the client refused the request
//                                                with an ACP error { code, message } (for example
//                                                -32602), or the session declared no such server
//                                                (code null). With no server, the step sends
//                                                nothing, and the turn goes on.
import { McpOverAcpCaller } from '@agentclientprotocol/sdk/unstable'

/** The steps of this file. */
export const MCP_STEPS = new Set(['mcp', 'next-step'])

/** The full name of the tool, as Claude Code names a tool of an MCP server. */
export const NEXT_STEP_TOOL = 'mcp__aether__next_step'

/** The session that a step names with `session: 'other'`. */
export const OTHER_SESSION = 'other-session'

/** The caller of this agent process. It adds the MCP metadata to each request. */
export const caller = new McpOverAcpCaller({ clientInfo: { name: 'simulated-agent', version: '0.0.0' } })

const failureOf = (error) => ({ code: typeof error?.code === 'number' ? error.code : null, message: String(error?.message ?? error) })

/** The IDs that the MCP request names, for the option `session` of a step. */
function namesOf(step, sessionId, toolCallId) {
  const session = step.session ?? 'own'
  if (session === 'none') return {}
  if (session === 'own') return { sessionId, ...(toolCallId ? { toolCallId } : {}) }
  if (session === 'other') return { sessionId: OTHER_SESSION, ...(toolCallId ? { toolCallId } : {}) }
  throw new Error(`Unknown session "${session}" in the step "${step.do}". Use own, none or other.`)
}

/** Sends one MCP request and reports its outcome. Returns the outcome, or undefined on a failure. */
async function send(step, context, serverId, method, params, names) {
  try {
    const outcome = await caller.request(context.client, serverId, method, params, names)
    await context.report({ type: 'mcp', id: step.id, outcome })
    return outcome
  } catch (error) {
    await context.report({ type: 'mcp', id: step.id, failure: failureOf(error) })
    return undefined
  }
}

/**
 * Runs one step of this file. `context` holds the session, the client and the functions of the
 * agent: `report`, `update` and `serverOf(sessionId, name)`, which returns the `serverId` of the
 * declared server or undefined.
 */
export async function runMcpStep(step, context) {
  const { sessionId, client, report, update } = context
  if (!client) throw new Error(`Step "${step.do}" needs a session.`)
  if (typeof step.id !== 'string') throw new Error(`The step "${step.do}" needs an \`id\`.`)
  const name = step.server ?? 'aether'
  const serverId = context.serverOf(sessionId, name)
  if (serverId === undefined) {
    await report({ type: 'mcp', id: step.id, failure: { code: null, message: `The session declared no MCP server "${name}" of the type acp.` } })
    return
  }
  switch (step.do) {
    case 'mcp':
      await send(step, context, serverId, step.method, step.params ?? {}, namesOf(step, sessionId, undefined))
      return
    case 'next-step': {
      const meta = { claudeCode: { toolName: NEXT_STEP_TOOL } }
      const input = step.input ?? {}
      await update({ sessionUpdate: 'tool_call', toolCallId: step.id, title: NEXT_STEP_TOOL, kind: 'other', status: 'pending', rawInput: input, _meta: meta })
      await update({ sessionUpdate: 'tool_call_update', toolCallId: step.id, status: 'in_progress', _meta: meta })
      const outcome = await send(step, context, serverId, 'tools/call', { name: 'next_step', arguments: input }, namesOf(step, sessionId, step.id))
      const failed = outcome === undefined || 'error' in outcome || outcome.result?.isError === true
      await update({ sessionUpdate: 'tool_call_update', toolCallId: step.id, status: failed ? 'failed' : 'completed', _meta: meta })
      // Claude Code can send a later update of the same tool call without the meta.
      await update({ sessionUpdate: 'tool_call_update', toolCallId: step.id, rawOutput: outcome ?? null })
      return
    }
    default:
      throw new Error(`Unknown step "${step.do}".`)
  }
}
