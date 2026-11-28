// The scenarios of the simulated agent.
//
// A scenario is plain data: two lists of steps. The agent runs `initialize` when a client
// sends `initialize`, and `prompt` when a client sends `session/prompt`. A scenario can also give
// `noAuto`: the models that cannot use the permission mode `auto` (see the scenario `no-auto`), and
// `exitGate`: a gate that the agent waits at after the client closes its stdin, before it ends
// (see the scenario `slow-exit`), and `agentCapabilities`: the capabilities that `initialize`
// advertises instead of the ones of every scenario of today (see the scenarios `next-step…` and
// `image…`).
//
//   { do: 'gate', name }                          wait until the test opens the gate `name`
//   { do: 'say', text }                           stream a chunk of the reply
//   { do: 'tool', title, kind, allowed, refused } show a tool call, ask permission, then reply
//   { do: 'update', update }                      send one `session/update` with this update as it is,
//                                                 for example a tool call without a permission request
//   { do: 'log', text }                           write a line to the log of the agent (stderr)
//   { do: 'fail', code, message }                 answer the request with a JSON-RPC error
//   { do: 'exit', code }                          end the agent process
//   { do: 'child' }                               start a child process that outlives the agent, and
//                                                 report its process ID (see the scenario `child-process`)
//   { do: 'ask' | 'elicit' | 'withdraw' | 'answers' | 'detach', ... }
//                                                 permission requests and form elicitations that do
//                                                 not wait for the answer (see `requests.mjs`)
//   { do: 'mcp' | 'next-step', ... }              MCP requests over ACP to a server that the client
//                                                 declared, such as the tool `next_step` of the
//                                                 server `aether` (see `mcp.mjs`)
//
// To add a scenario, add a function to `scenarios`. It takes the options that the test sends
// and returns `{ initialize, prompt }`. Add a step kind in `agent.mjs` only when no step fits.

const gateStep = (name) => ({ do: 'gate', name })
const say = (text) => ({ do: 'say', text })

// Added for story S1 of milestone m1b-next-step (the next-step card). Only the scenarios `next-step…`
// advertise these capabilities. Every other scenario keeps the capabilities of today.

/**
 * The capabilities of Claude Code for the next-step card: MCP servers over ACP (`mcpCapabilities.acp`)
 * and an appended system prompt (`sessionCapabilities.systemPrompt`), with `resume` and
 * `additionalDirectories` as today.
 */
export const NEXT_STEP_CAPABILITIES = {
  mcpCapabilities: { acp: true },
  sessionCapabilities: { resume: {}, additionalDirectories: {}, systemPrompt: {} }
}

/** The same capabilities for an agent that loads a session (`loadSession`) and cannot resume one. */
export const LOAD_ONLY_CAPABILITIES = {
  loadSession: true,
  mcpCapabilities: { acp: true },
  sessionCapabilities: { additionalDirectories: {}, systemPrompt: {} }
}

/** The input of a `next_step` call when a test gives none: a recap, a question and two labels. */
export const NEXT_STEP_INPUT = {
  recap: 'The toggle and the theme tokens are in place, and the unit tests pass. Nothing is committed.',
  ask: 'Commit the change now?',
  actions: [{ label: 'Commit it' }, { label: 'Check app first' }]
}

/** A call of the tool `next_step` (see `mcp.mjs`). `id` is the toolCallId. */
const nextStep = (id, input, session) => ({ do: 'next-step', id, input, ...(session ? { session } : {}) })

// Added for story S2 of milestone m1b-next-step (image paste). Only the scenarios `image…` advertise
// `promptCapabilities.image`. Every other scenario keeps its capabilities. Each repeats the
// `sessionCapabilities` of its base (`resume` and `additionalDirectories`), so a session resumes as
// today (spec, "Locked tests").

/** The capabilities of today with images in a prompt (`promptCapabilities.image`), as Claude Code reports them. */
export const IMAGE_CAPABILITIES = {
  promptCapabilities: { image: true },
  sessionCapabilities: { resume: {}, additionalDirectories: {} }
}

/** The capabilities of the next-step card (`NEXT_STEP_CAPABILITIES`) with images in a prompt. */
export const IMAGE_NEXT_STEP_CAPABILITIES = {
  promptCapabilities: { image: true },
  mcpCapabilities: { acp: true },
  sessionCapabilities: { resume: {}, additionalDirectories: {}, systemPrompt: {} }
}

/** A scenario with the capabilities of the next-step card. */
const withNextStep = (prompt, { initialize = [], load = false } = {}) => ({
  initialize,
  prompt,
  agentCapabilities: load ? LOAD_ONLY_CAPABILITIES : NEXT_STEP_CAPABILITIES
})

export const scenarios = {
  // Streams a reply. With `gate`, the reply starts when the test opens that gate.
  text: ({ chunks = ['Hel', 'lo'], gate } = {}) => ({
    initialize: [],
    prompt: [...(gate ? [gateStep(gate)] : []), ...chunks.map(say)]
  }),

  // Shows a tool call and asks permission. The reply tells what the client answered.
  tool: ({ title = 'Edit README.md', kind = 'edit', allowed = 'Edited', refused = 'Skipped', gate } = {}) => ({
    initialize: [],
    prompt: [...(gate ? [gateStep(gate)] : []), { do: 'tool', title, kind, allowed, refused }]
  }),

  // Says that nobody is signed in, in the way an ACP agent does.
  'sign-in-error': ({ message = 'Authentication required' } = {}) => ({
    initialize: [],
    prompt: [{ do: 'fail', code: -32000, message }]
  }),

  // Ends the agent process when it gets a prompt. With `log`, it first writes that line to its log.
  crash: ({ exitCode = 3, log } = {}) => ({
    initialize: [],
    prompt: [...(log === undefined ? [] : [{ do: 'log', text: log }]), { do: 'exit', code: exitCode }]
  }),

  // Waits at a gate before `initialize` returns. The prompt then streams a reply.
  'slow-start': ({ gate = 'initialize', chunks = ['Hel', 'lo'] } = {}) => ({
    initialize: [gateStep(gate)],
    prompt: chunks.map(say)
  }),

  // Streams a reply, as `text` does. The models in `models` cannot use the permission mode `auto`,
  // as with Claude Code: when the mode is `auto` and the model is one of them, the session uses
  // `acceptEdits` and the agent sends a `current_mode_update`. The test chooses the models.
  'no-auto': ({ models, chunks = ['Hel', 'lo'] } = {}) => {
    if (!Array.isArray(models) || models.length === 0) {
      throw new Error('The scenario "no-auto" needs `models`: the models that cannot use the mode auto.')
    }
    return { initialize: [], prompt: chunks.map(say), noAuto: [...models] }
  },

  // Added for story S9 of milestone m1-chat (idle release).
  // Starts a child process that outlives the agent, then streams a reply, as `text` does. The child
  // is detached: when the agent ends, the child still runs, until a kill. The agent reports the
  // process ID of the child and its own on the control pipe (`waitForChild` of `control.ts`).
  'child-process': ({ chunks = ['Hel', 'lo'] } = {}) => ({
    initialize: [],
    prompt: [{ do: 'child' }, ...chunks.map(say)]
  }),

  // Streams a reply, as `text` does. When the client closes the stdin of the agent, the agent waits
  // at the gate `gate` before it ends. So a test can act while a process closes.
  'slow-exit': ({ gate = 'exit', chunks = ['Hel', 'lo'] } = {}) => ({
    initialize: [],
    prompt: chunks.map(say),
    exitGate: gate
  }),

  // Added for story S5 of milestone m1-chat. Asks several permissions at the same time, one for
  // each request (see the step `ask` of `requests.mjs`), waits for every answer, then replies.
  // The default: two tool calls, each with "Allow" and "Refuse".
  permissions: ({ requests = [{ id: 'run-tests', title: 'npm test', kind: 'execute' }, { id: 'read-log', title: 'Read last-run.txt', kind: 'read' }], gate, reply = 'Done.' } = {}) => ({
    initialize: [],
    prompt: [...(gate ? [gateStep(gate)] : []), { do: 'ask', requests }, { do: 'answers' }, say(reply)]
  }),

  // Added for story S5 of milestone m1-chat. One shell command with the three options of Claude
  // Code: "Yes" (allow_once), "Yes, and don't ask again for … commands" (allow_always) and "No".
  always: ({ id = 'run-tests', command = 'npm test', prefix = 'npm test', reply = 'Done.' } = {}) => ({
    initialize: [],
    prompt: [
      {
        do: 'ask',
        requests: [
          {
            id,
            title: command,
            kind: 'execute',
            options: [
              { optionId: 'allow', name: 'Yes', kind: 'allow_once' },
              { optionId: 'allow-always', name: `Yes, and don't ask again for ${prefix} commands`, kind: 'allow_always' },
              { optionId: 'reject', name: 'No', kind: 'reject_once' }
            ]
          }
        ]
      },
      { do: 'answers' },
      say(reply)
    ]
  }),

  // Takes the steps from the options. Use it for a scenario that no test shares.
  steps: ({ initialize = [], prompt = [] } = {}) => ({ initialize, prompt }),

  // The scenarios below were added for story S1 of milestone m1b-next-step (the next-step card).
  // Each advertises the capabilities of the card (`NEXT_STEP_CAPABILITIES`), so Aether declares its
  // MCP server `aether` to it. Each `next_step` call reports the tool result that the client
  // returned (`waitForMcp` of `control.ts`), under the toolCallId of the call: `next-1`, then `next-2`.

  // Calls `next_step` with `input`, then replies, and the turn ends. With `gate`, the call comes after
  // that gate.
  'next-step': ({ input = NEXT_STEP_INPUT, reply = 'Done.', gate } = {}) =>
    withNextStep([...(gate ? [gateStep(gate)] : []), nextStep('next-1', input), say(reply)]),

  // Calls `next_step`, then waits at the gate `gate`, where the test presses Stop, then replies.
  'next-step-stop': ({ input = NEXT_STEP_INPUT, reply = 'Done.', gate = 'stop' } = {}) =>
    withNextStep([nextStep('next-1', input), gateStep(gate), say(reply)]),

  // Calls `next_step`, then the prompt fails with a JSON-RPC error.
  'next-step-fail': ({ input = NEXT_STEP_INPUT, code = -32603, message = 'Internal error: the model call failed' } = {}) =>
    withNextStep([nextStep('next-1', input), { do: 'fail', code, message }]),

  // Calls `next_step` twice in one turn, then replies.
  'next-step-twice': ({ first = NEXT_STEP_INPUT, second, reply = 'Done.' } = {}) => {
    if (!second) throw new Error('The scenario "next-step-twice" needs `second`: the input of the second call.')
    return withNextStep([nextStep('next-1', first), nextStep('next-2', second), say(reply)])
  },

  // Replies in the turn, with a `next_step` call first when `first` is not null (default: the default
  // input). After the turn, outside it, waits at the gate `gate`, then calls `next_step` with `later`.
  'next-step-later': ({ first = NEXT_STEP_INPUT, later, reply = 'Done.', gate = 'later' } = {}) => {
    if (!later) throw new Error('The scenario "next-step-later" needs `later`: the input of the call outside the turn.')
    return withNextStep([
      ...(first ? [nextStep('next-1', first)] : []),
      say(reply),
      { do: 'detach', steps: [gateStep(gate), nextStep('next-2', later)] }
    ])
  },

  // Calls `next_step` with a recap only, then replies.
  'next-step-recap': ({ recap = NEXT_STEP_INPUT.recap, reply = 'Done.' } = {}) => withNextStep([nextStep('next-1', { recap }), say(reply)]),

  // Calls `next_step` with `blocked: true`, then replies. With `gate`, the call comes after that gate.
  'next-step-blocked': ({ input = NEXT_STEP_INPUT, reply = 'Done.', gate } = {}) =>
    withNextStep([...(gate ? [gateStep(gate)] : []), nextStep('next-1', { ...input, blocked: true }), say(reply)]),

  // Calls `next_step` with the session `other-session`, which is not the session of this process.
  'next-step-other-session': ({ input = NEXT_STEP_INPUT, reply = 'Done.' } = {}) =>
    withNextStep([nextStep('next-1', input, 'other'), say(reply)]),

  // Calls `next_step` with no session and no tool call in the MCP request.
  'next-step-no-session': ({ input = NEXT_STEP_INPUT, reply = 'Done.' } = {}) => withNextStep([nextStep('next-1', input, 'none'), say(reply)]),

  // An agent that loads a session (`loadSession`) and cannot resume one. The prompt is the one of
  // the scenario `next-step`.
  'next-step-load': ({ input = NEXT_STEP_INPUT, reply = 'Done.' } = {}) => withNextStep([nextStep('next-1', input), say(reply)], { load: true }),

  // Calls `next_step`, then replies, and the turn ends. After the turn, outside it, waits at the gate
  // `gate`, then asks the permission `request` (step `ask` of `requests.mjs`) and waits for the answer.
  'next-step-permission': ({
    input = NEXT_STEP_INPUT,
    reply = 'Done.',
    gate = 'ask',
    request = { id: 'run-tests', title: 'npm test', kind: 'execute' }
  } = {}) =>
    withNextStep([nextStep('next-1', input), say(reply), { do: 'detach', steps: [gateStep(gate), { do: 'ask', requests: [request] }, { do: 'answers' }] }]),

  // Calls `next_step`, then replies, and the turn ends. After the turn, outside it, waits at the gate
  // `gate`, then sends the text `later`.
  'next-step-text-later': ({ input = NEXT_STEP_INPUT, reply = 'Done.', gate = 'later', later = 'One more thing.' } = {}) =>
    withNextStep([nextStep('next-1', input), say(reply), { do: 'detach', steps: [gateStep(gate), say(later)] }]),

  // Takes the steps from the options, as `steps` does, with the capabilities of the next-step card.
  // With `load`, the agent loads a session and cannot resume one (`LOAD_ONLY_CAPABILITIES`).
  'next-step-steps': ({ initialize = [], prompt = [], load = false } = {}) => withNextStep(prompt, { initialize, load }),

  // The scenarios below were added for story S2 of milestone m1b-next-step (image paste). Each
  // advertises `promptCapabilities.image`, so Aether sends the pasted images as ACP `image` blocks.
  // The agent reports each `session/prompt` with its `params.prompt`, as in every scenario.

  // Streams a reply, as `text` does, with `IMAGE_CAPABILITIES`.
  image: ({ chunks = ['Hel', 'lo'], gate } = {}) => ({
    initialize: [],
    prompt: [...(gate ? [gateStep(gate)] : []), ...chunks.map(say)],
    agentCapabilities: IMAGE_CAPABILITIES
  }),

  // Takes the steps from the options, as `steps` does, with `IMAGE_CAPABILITIES`. With `nextStep`, it
  // has `IMAGE_NEXT_STEP_CAPABILITIES` instead.
  'image-steps': ({ initialize = [], prompt = [], nextStep: card = false } = {}) => ({
    initialize,
    prompt,
    agentCapabilities: card ? IMAGE_NEXT_STEP_CAPABILITIES : IMAGE_CAPABILITIES
  }),

  // Calls `next_step` with `input`, then replies, as `next-step` does, with `IMAGE_NEXT_STEP_CAPABILITIES`.
  'image-next-step': ({ input = NEXT_STEP_INPUT, reply = 'Done.' } = {}) => ({
    initialize: [],
    prompt: [nextStep('next-1', input), say(reply)],
    agentCapabilities: IMAGE_NEXT_STEP_CAPABILITIES
  })
}

/** Returns `{ initialize, prompt }`, and `noAuto`, `exitGate` and `agentCapabilities` when the scenario has them, for a scenario name and its options. */
export function resolveScenario(name, options = {}) {
  const build = Object.hasOwn(scenarios, name) ? scenarios[name] : undefined
  if (!build) throw new Error(`Unknown scenario "${name}". Known: ${Object.keys(scenarios).join(', ')}.`)
  return build(options)
}
