# S1 Next-step card: story spec

Status: approved by the user on 2026-11-28 ("Approve"). Hot items answered: open choices 1, 2, 3, 5. Design review run 1: FAIL (4 serious, 20 minor); run 2: PASS. This version has the fixes of both.

- Milestone: m1b-next-step. Brief: `../brief.md`.
- Mockup: [s1-next-step-card.mockup.html](s1-next-step-card.mockup.html).
- Model of the behavior: the next-step box of the Claude desktop app (Code tab) and its tool `wrap_up`.
- Depends on: `main` (m1-chat). No other story.

## Behavior

### Flow

1. At each start, after `initialize`, `providers/acp` reads the agent capabilities. When the agent reports `mcpCapabilities.acp` and `sessionCapabilities.systemPrompt`, it registers the MCP server `aether` on the ACP connection, with the tool `next_step`. It then declares the server in `mcpServers`, appends the system prompt text, and allows the tool, on `session/new`, `session/resume` and `session/load`.
2. An agent without these capabilities starts as today, with `mcpServers: []`, no system prompt text and no `_meta`. It never shows a card.
3. Claude calls `mcp__aether__next_step`. The adapter sends `mcp/message` with `tools/call`.
4. `providers/acp` checks the input (see "Tool input rules"). It answers the call at once:
   - valid, with `ask`: the text "The card is shown. Do not wait for the answer. Write your closing message now." It then sends the update `next-step` to the listener.
   - valid, without `ask`: the text "No card: nothing waits on the user." No update.
   - not valid: an MCP tool error (`isError: true`) with the reason, for example "ask has 130 characters; the limit is 100." No update.
5. `providers/acp` drops the `tool_call` and `tool_call_update` of this tool. The transcript shows no tool row for it.
6. The session slice keeps the card of the update as the pending card of the session. A later call before the turn ends replaces it (the last call wins).
7. When the turn ends, the slice adds the pending card as a `next-step` entry with the outcome `open`, after the last entry of the turn. So the card shows under the closing message.
8. The user answers. See "How a card closes".

### When the slice adds the card

The pending card lives in `Transcript` (main memory). The `finally` of `drive` (`send-message.handler.ts`) adds it or drops it, so `stop/` does not change. `forget` clears it.

| Case | Result |
|---|---|
| The prompt resolves with `ok` and `turn.stopped` is false | Add the pending card, after the stop notice if there is one. |
| `turn.stopped` is true (Stop, or Aether closes the process), whatever the stop reason | Drop the pending card. No entry. |
| The prompt fails (an error, a process exit) or the turn throws | Drop the pending card. No entry. |
| A call when no turn runs (`transcript.statusOf` is not `starting` or `working`) | Add the card at once. |
| A call from a subagent | Same as a call of the main agent. The adapter names the root session, because Aether has no child sessions. |
| A call with no `sessionId` or no `toolCallId` | Accept it. One process serves one session (m1 S5, open choice 6). `toolId` is then null. |
| A call with a `sessionId` that is not the session of this process | `admit` refuses it with an `McpSessionError`. The adapter gets an outer `-32602`, not a tool result. No card. |

### One open card per session

- At most one `next-step` entry of a session has the outcome `open`.
- Each accepted message closes the open card (see below). So an open card meets a new card only when Claude calls outside a turn. Then the new card closes the earlier one with the outcome `superseded`, and adds itself.

### How a card closes

| Event | Outcome | Closed card text (primary color) |
|---|---|---|
| The user clicks a button, or presses Ctrl+Enter for the first button, and `send-message` accepts the message | `submitted` | The label |
| The user clicks the close button | `dismissed` | "Not answered: you closed it." |
| `send-message` accepts another message of the user | `replaced` | "Not answered: you sent another message." |
| A new card of Claude outside a turn | `superseded` | "Not answered: Claude asked again." |

- The slice replaces the entry in place (same ID, same position), with the outcome and the `answer`. It reuses the in-place replace of m1 S8 (`entry-replaced`).
- A card that closed stays in the transcript: the question in the secondary color, and the answer or the reason in the primary color. It has no buttons (m1 S5 rule, user preference "Closed cards").
- The card does not close at the end of a later turn, at an agent exit, at a release (m1 S9), at Stop or at a quit of Aether. It is not a request of the agent: a click only sends a message, and `send-message` starts or resumes the agent when needed.
- After a restart of Aether, an open card stays open and works. The start repair of m1 S5 changes only `answers` entries, so it does not touch this kind.
- Delete session deletes the entries. Nothing else happens.
- The card is not an S5 card. It is not in `cards.ts`, it does not make `send-message` refuse, it does not keep S9 busy, and it is not an open card for M3 reports.

### A click on a button

1. The renderer calls `sessions.send-message` with `text` = the label and `nextStep` = the entry ID.
2. The handler checks: the entry is the open `next-step` entry of the session, and the trimmed text is exactly one of its labels. Else it refuses with the new error `next-step-closed`. The provider saves the labels trimmed, so the check matches the trim of the contract.
3. It runs the normal send rules (m1 S4, S5, S9). When it refuses, the card stays open, and the renderer shows the reason under the buttons, like m1 S5 "Answer refused":
   - `turn-active` while a permission card or a question card is open: "Answer the open question first."
   - `turn-active` while only a turn runs: the text of `MESSAGES.turnActive`.
   - any other error: its text.
4. When it accepts, it replaces the entry with `submitted` and `answer` = the label, and then adds the `user` entry. The `user` entry is a normal message with the label as its text.
5. While the send runs, the card shows the answered layout with a small spinner after the label (m1 S5 rule: no disabled buttons).

### Keys

- Ctrl+Enter, with the focus in the reply composer and an empty composer (only white space; S2 adds: and no images), presses the first button of the open card of the shown session. It works only while the card is the last entry of the transcript. A turn that Claude starts by itself can add entries after an open card; the card then stays open and clickable, but Ctrl+Enter does nothing, so the key never answers a card that the user cannot see.
- With text in the composer, Ctrl+Enter keeps its behavior: on `main` the textarea sends the text (`ReplyComposer.tsx` 34-38 ignores `ctrlKey`). The card then closes as `replaced`.
- When the M2 editor (`ComposerEditor`) arrives by the sync, the same rule holds there: an empty editor and no open slash or file menu. With an open menu, the menu keeps its keys (`menuKeyAction`).
- Enter on a focused button presses that button. The close button has the name "Close". Escape does not close the card.
- The primary button has `aria-keyshortcuts="Control+Enter"`. A visual hint "Ctrl+Enter" sits next to the label with `aria-hidden="true"`, so the accessible name stays the label.

### `blocked`

- The entry saves `blocked`.
- While the open card of a session has `blocked: true`, the sidebar row shows "Needs your answer" (the raised hand of m1 S11). See open choice 4.
- A card with `blocked: false` changes no status.
- The sidebar gets it live: `SidebarItem` gets `nextStepBlocked`. `applySidebarEvent` sets it from `entry-added` and `entry-replaced` of the kind `next-step`: true when the entry is `open` and `blocked`, false otherwise. `sessions.list` gives the start value. The new `sessionState` input is optional, so the locked S11-17 test keeps working.

### Checks

| ID | Given | When | Then | Kind |
|---|---|---|---|---|
| N1 | A running session; the simulated agent calls `next_step` with a recap, an ask and 2 labels, then writes "Done." | The turn ends | Under "Done." an `article` named "Claude asks you" shows the recap, the question in bold, the two buttons (the first primary) and "Close". No tool row for `next_step`. | Acceptance |
| N2 | N1 | The user clicks the second button | A `user` message with the label goes to the agent. The card becomes "Claude asked you": the question, then the label. | Acceptance |
| N3 | N1, the focus in the empty composer | Ctrl+Enter | The first label is sent. The card is answered with the first label. | Acceptance |
| N4 | N1, the composer has "other", the focus in it | Ctrl+Enter | "other" is sent. The card says "Not answered: you sent another message." | Acceptance |
| N5 | N1 | The user clicks "Close" | The card says "Not answered: you closed it." No message is sent. | Acceptance |
| N6 | The agent calls `next_step` with a recap only | The turn ends | No card. The tool result says "No card: nothing waits on the user." | Acceptance + unit |
| N7 | The agent calls with an ask of 101 characters, or 3 actions, or a label of 4 words, or an ask without actions, or two equal labels | The call | An MCP tool error that names the field. No card. | Unit |
| N8 | N1 | Aether restarts, then the user clicks the first button | The card is still open after the restart. The click resumes the agent and sends the label. | Acceptance |
| N9 | N1, then the agent asks a permission outside a turn | The user clicks a button | The card stays open and shows "Answer the open question first." | Acceptance |
| N10 | The agent calls `next_step`, then the user presses Stop | The turn ends | No card. | Acceptance |
| N11 | The agent calls with `blocked: true`; the user looks at another session | The turn ends | The row of the first session shows "Needs your answer". After a click on a button it does not. | Acceptance |
| N12 | Each start path (new, resume, load) of an agent with the capabilities | The provider starts the session | The request carries the `acp` server `aether`, the system prompt text, and `allowedTools` with `mcp__aether__next_step`. | Unit (the simulated agent records the request; a load scenario advertises `loadSession` only) |
| N13 | Two calls in one turn | The turn ends | One card, with the second input. | Unit |
| N14 | An open card; the agent calls `next_step` again outside a turn | The call | The older card says "Not answered: Claude asked again." The new card shows at once. | Acceptance |
| N15 | An agent without `mcpCapabilities.acp` or `sessionCapabilities.systemPrompt` (every locked scenario of today) | The start | The requests are as today: `mcpServers: []`, no `systemPrompt`, no `_meta`. | Unit |
| N16 | The agent calls `next_step`, then the prompt fails | The turn ends | No card. The error notice shows. | Unit |
| N17 | A send with `nextStep` for a closed card, and a dismiss of a closed card | The call | Both refuse with `next-step-closed`. | Unit |
| N18 | A call with a `sessionId` of another session | The call | Outer `-32602`. No card. | Unit |
| N19 | A call with no `sessionId` and no `toolCallId` | The turn ends | The card shows; `toolId` is null. | Unit |
| N20 | An open card, then text of Claude outside a turn after it | Ctrl+Enter in the empty composer | Nothing is sent. A click on the card still sends its label. | Acceptance |

- Live check (validator, brief "Assumptions and risks"): with real Claude, a task that ends with a choice shows a card, with no permission card for the tool.

### Locked tests

- The simulated agent files (`tests/simulated-agent/agent.mjs`, `scenarios.mjs`, `requests.mjs`, `agent.test.ts`, `control.ts`, `child.mjs`) are locked (`tests/locks.json`). The test author changes them as needed, not the builder.
- The test author moves the simulated agent to `@agentclientprotocol/sdk/unstable`. The stable `agent()` refuses a `{ type: 'acp' }` server with `-32602` (design review probe).
- The simulated agent advertises `mcpCapabilities.acp` and `sessionCapabilities.systemPrompt` only in the new scenarios. Every scenario of today keeps its capabilities, so its tests keep their meaning.
- Trailer: `Locked-Test-Change: m1b S1 next-step card (simulated agent on the unstable SDK, new scenarios; meaning kept)`. A change of meaning goes to the user.

## Screens

See the mockup. It marks each change against the screen of m1.

- The card is an `article` inline in the transcript, after the last entry of its turn, at the width of the transcript content (max 760 px), like the m1 S5 cards.
- Open card, top to bottom:
  1. A row: the label "Next step" in the accent color (small, like the S5 card head), and the close button (an X icon, 24 px, name "Close") at the right.
  2. The recap, in the secondary color (`--muted`), 13 px.
  3. The question, in bold, in the primary color.
  4. The buttons, in the compact S5 button style. The first is primary (`--fill`). The second is the outlined style. The sizing rule of S5: content width on one line, else full width and stacked (`useStackedWhenWrapping`).
  5. The error line, when a send was refused.
- Answered or closed card: the S5 closed layout. The question in the secondary color, the answer or the reason in the primary color. No recap, no buttons, no close button.
- The accessible name of an open card is "Claude asks you". Of a closed card, "Claude asked you". They do not reuse the S5 names "Claude asks", "Claude asked", "Permission request" and "Permission answered", so the S5 locators never match.

## Data

New entry kind in `entrySchema` (`src/features/sessions/entry.ts`). **Hot item: a saved format.**

```ts
z.strictObject({
  kind: z.literal('next-step'),
  toolId: z.string().nullable(),              // the toolCallId of the call, if the adapter named one
  recap: z.string(),                          // trimmed, at most 300 characters
  ask: z.string(),                            // trimmed, at most 100 characters
  actions: z.array(z.string()).min(1).max(2), // the trimmed labels, the recommended one first
  blocked: z.boolean(),
  outcome: z.enum(['open', 'submitted', 'dismissed', 'replaced', 'superseded']),
  answer: z.string().nullable(),              // the label for submitted, else null
})
```

- The entry saves what the card shows. The renderer maps the outcome to the reason text, so a text change needs no data change.
- No migration: migration 002 has no CHECK that lists the kinds. zod validates the kinds.
- Hard to revert: yes. `entrySchema` is strict on each read, so a database with this kind fails on a build without it. A later new outcome is an addition.
- Write path: `addEntry` at the turn end (outcome `open`), then the in-place replace when it closes.
- `session.store.ts` gets two queries: the open `next-step` entry of a session (for send-message and dismiss), and, for `sessions.list`, whether that entry has `blocked: true`.
- The pending card of a running turn lives in main memory only. A crash during the turn loses it, like the text of the turn.

## Interfaces

### Agent port (`src/building-blocks/agent.port.ts`)

- New update: `{ type: 'next-step'; toolId: string | null; recap: string; ask: string; actions: string[]; blocked: boolean }`.
- No new method. The tool is a detail of `providers/acp`.

### ACP provider (`src/providers/acp/`)

- New file `next-step-tool.ts`: the tool definition, the zod schema of the input, the system prompt text, and a handler for `server/discover`, `tools/list` and `tools/call`. Pure, unit-tested.
- `acp-agents.ts`:
  - imports from `@agentclientprotocol/sdk/unstable`, not the stable entry. This moves the whole connection, so `client`, `methods`, `SessionUpdate`, the request types and the validation all come from `/unstable`. The builder checks that the m1 updates still parse;
  - registers `onRequest(methods.client.mcp.message, provider.handleRequest)`, and registers the server on each connection when the capabilities allow it (Flow 1);
  - `admit` refuses a `sessionId` that is not the session of this process, once the session exists. It accepts a request with no `sessionId`;
  - one helper `sessionParams()` builds `mcpServers`, `systemPrompt` and `_meta.claudeCode.options.allowedTools` for all three start paths;
  - drops the tool updates of the tool. An ACP `tool_call` has no `name`, so the match uses `_meta.claudeCode.toolName`, and remembers the `toolCallId` for its later updates.
- The Claude-specific parts (the `_meta.claudeCode` key, the full name `mcp__aether__next_step`, `anthropic/alwaysLoad`) come from the Claude recipe (`src/providers/claude-code/claude-code.ts`). `acp-agents.ts` stays neutral.
- Tool definition:
  - name `next_step`, server name `aether`, full name `mcp__aether__next_step`;
  - `_meta: { 'anthropic/alwaysLoad': true }`, so the tool is never behind tool search;
  - input schema: `recap` (string, required), `ask` (string), `actions` (array of `{ label: string }`), `blocked` (boolean). Other fields, such as `action` of an item, are allowed and ignored.
- Tool input rules (from `wrap_up`):
  - `recap`: 1 to 300 characters after trim.
  - `ask`: 1 to 100 characters after trim. Optional.
  - `actions`: 1 or 2 items, only with `ask`, and required with `ask`.
  - `label`: 1 to 24 characters, 1 to 3 words, after trim. Two labels must differ.
  - `blocked`: optional, default false.
- System prompt text (appended; the builder keeps it in `next-step-tool.ts`):

> Aether shows a next-step card under your last message. Call mcp__aether__next_step only in a turn that leaves the user a decision: a choice of approach, a go-ahead, or an approval. Call it once, when the work is done, before your closing message. Do not call it when nothing waits on the user. recap: two or three short sentences, at most 300 characters: what is now true, and what is not done or not checked. ask: only when the next move is the user's call: one question of at most 100 characters, with no reason, no recommendation and no list of the options. actions: with ask only, 1 or 2 buttons; each label has 1 to 3 words and at most 24 characters; the first is your recommendation. A click sends the label as the user's next message. blocked: true when your work stops until the user answers. The tool returns at once; do not wait for the answer. Always write your closing message after the call; the card never replaces it.

### Contracts (`src/app/contracts.ts` and the slice contracts)

- `sessions.send-message`: new optional input `nextStep: string` (an entry ID). New error `next-step-closed`. The handler closes the open card on each accepted message (see "How a card closes").
- New command `sessions.dismiss-next-step`: input `{ id, entryId }`, output `{}`, errors `not-found`, `next-step-closed`. It replaces the entry with `dismissed`.
- Events: none new. `entry-added` and `entry-replaced` carry the entry.
- `sessions.list`: the item gets `nextStepBlocked: boolean`.
- The contract examples get the new input, error and command.

### Session slice

- `Transcript` keeps the pending card per session: `setPendingNextStep`, and `takePendingNextStep` or `dropPendingNextStep` in the `finally` of `drive`. `forget` clears it.
- `record-agent-update` handles the update `next-step`: pending when a turn runs, else add at once (closing an open card as `superseded`).
- New deps of the handlers are optional, because locked tests build `{ transcript, store }` (`m1-chat-s10-title-agent.test.ts` 191, `m1-chat-s9-retire-idle.test.ts` 193).

### Renderer

- One decision card component for both sources (user decision, 2026-11-28: "One card, two sources"). `PermissionCard.tsx` becomes `DecisionCard.tsx` with two sources: a permission request (m1 S5, unchanged look and names) and a `next-step` entry. The next-step source adds the head "Next step", the recap line, the close button and the Ctrl+Enter hint. Both share the frame, the compact buttons, the sizing rule, the sending state, the error line and the closed layout. `Transcript.tsx` draws it for the `next-step` entry.
- The m1 S5 permission card must keep its locked behavior and names ("Permission request", "Permission answered").
- `ReplyComposer.tsx`: Ctrl+Enter with an empty text presses the first button of the open card. `SessionPage.tsx` passes a callback.
- `sidebar-state.ts`: `SidebarItem.nextStepBlocked`, `applySidebarEvent` for `next-step` entries, and an optional `nextStepBlocked` input of `sessionState`. `App.tsx` keeps it in the sidebar map.
- `session-view.ts`: the `next-step` entry kind in the view.

### Simulated agent (`tests/simulated-agent/`, locked)

- It uses `@agentclientprotocol/sdk/unstable`. It records the `mcpServers`, `systemPrompt` and `_meta` of each start request.
- It sends each MCP request through `McpOverAcpCaller` of `/unstable`, as the adapter does, so the MCP `_meta` is valid and `admit` runs (N7, N18).
- A call scenario sends a `tool_call` and `tool_call_update`s for the tool with `_meta.claudeCode.toolName: 'mcp__aether__next_step'`, and one `tool_call_update` without that meta, to test the remembered `toolCallId` (N1).
- New scenarios, each with the capabilities `mcpCapabilities.acp` and `sessionCapabilities.systemPrompt`: a turn that sends `mcp/message` `tools/call` to the declared server with a given input, then text, then ends; the same with Stop before the end; the same with a failed prompt; two calls in one turn; a call outside a turn; a recap-only call; a call with `blocked: true`; a call with another `sessionId`; a call with no `sessionId`; a load-only agent; a card, then a permission request outside a turn with the `detach` step (N9); a card, then text outside a turn (N20).
- It reports the tool result that the client returned, for the test.

## Terms

- UI: "Next step" (card head), "Close", "Claude asks you" and "Claude asked you" (accessible names), "Not answered: you closed it.", "Not answered: you sent another message.", "Not answered: Claude asked again.", "Answer the open question first."
- Code: `next-step` (entry kind and update: the source), `DecisionCard`, `next-step-tool.ts`, `sessions.dismiss-next-step`, `nextStepBlocked`.
- Name (user decision, 2026-11-28): "decision card" names the card for both sources. A permission card is a decision card from a permission request. A next-step card is a decision card from a `next_step` call of Claude. The saved kind `next-step` names the source, not the card.

## Error and empty states

- Invalid tool input: an MCP tool error to Claude, no card. Claude can call again.
- Recap only: no card.
- An agent without the capabilities: no server, no card. Claude asks in text.
- The server is refused at start (a managed policy, `sideload_flags_disabled`): the session starts without it. Claude asks in text. No error shows.
- A click while a turn runs or a card is open: see "A click on a button", step 3.
- A click or a close on a card that closed in the meantime (two windows): `next-step-closed`; the card shows its closed state from the event.
- A start failure after a click (not signed in, trust refused): the send rules of m1 apply; the card is already `submitted`, like any message that failed to start.

## Files and dependencies

- `src/providers/acp/next-step-tool.ts` (new), `acp-agents.ts`, `src/providers/claude-code/claude-code.ts`.
- `src/building-blocks/agent.port.ts`.
- `src/features/sessions/entry.ts`, `session.store.ts`, `transcript.store.ts`, `record-agent-update/`, `send-message/`, `dismiss-next-step/` (new), `list/`, `open/` (`session-view.ts`).
- `src/app/main/composition.ts`, `src/app/contracts.ts`, the preload, the contract examples.
- `src/renderer/src/components/DecisionCard.tsx` (renamed from `PermissionCard.tsx`), `Transcript.tsx`, `ReplyComposer.tsx`, `SessionPage.tsx`, `Cards.module.css`, `src/renderer/src/sidebar-state.ts`, `App.tsx`, `Sidebar.tsx`.
- `tests/simulated-agent/` (locked; test author).
- `docs/architecture.md`: "Agents", "Skills and MCP servers", "State" (the pending card in memory), "Terms" (Entry). `docs/decisions/0018-next-step-tool.md` (new). A note in `docs/milestones/m1-chat/stories/s11-sidebar-status.md` (the hand also for a blocked next-step card).

### Sync with M2 and M3

M2 S1 is already in `milestone/m2-slash-menu` (`3e0505f`). When the M2 coordinator syncs `main` after this milestone merges, these files conflict:

- `src/providers/acp/acp-agents.ts`, `src/features/sessions/send-message/`, `list/`, `session.store.ts`, `transcript.store.ts`, `record-agent-update/`.
- `src/renderer/src/components/ReplyComposer.tsx`: M2 replaced the textarea with `ComposerEditor`. The Ctrl+Enter rule moves to the editor (see "Keys").
- The locked `tests/simulated-agent/agent.mjs`, `scenarios.mjs`, `agent.test.ts` and `tests/locks.json`. A test-author run resolves them, with the trailer of both stories.
- M2 also changes `entry.ts`, `agent.port.ts`, `src/app/contracts.ts`, `src/app/main/composition.ts`, `send-message.contract.ts`, `SessionPage.tsx`, `Transcript.tsx` and `session-view.ts`.
- M3 sends `_meta.claudeCode.emitRawSDKMessages` on the start paths (M3 plan: "Aether sends no `_meta` there today" is no longer true). M3 merges it into `sessionParams()`.
- M2 S2 and S3 and M3 S2 and S5 change the start params. They build on `sessionParams()`. M2 S3 (draft agent) passes the same params.
- The brief budget counts one test-author run for this sync.

## Open choices

The advisor answers each choice before the user sees it (step 3 of the design review).

### 1. The name (hot: the user owns domain terms)

Decided by the user on 2026-11-28: one decision card with two sources (see "Terms"). The options below were the draft.

- A: "next-step card". The desktop name; no clash with the S5 "decision card".
- B: rename the S5 card to "permission card" in the docs, and call this one "decision card", with the saved kind `decision-step`.
- Impact: A none. B a rename across S5 docs and code; the saved `card: 'decision'` stays. Hard to revert: yes, because the saved kind carries the name.

### 2. Auto-allow of the tool (hot: permissions, decision 0007)

Decided by the user on 2026-11-28: A.

- A (recommended): `allowedTools: ['mcp__aether__next_step']` on each start. The tool has no side effect: it only shows a card. A click sends a message that the user picks. Decision 0018 records it.
- B: no rule. Each call opens a permission card first ("Allow this tool?").
- Impact: A one rule for one tool of Aether. B two cards for one decision. Hard to revert: no.

### 3. The place of the card (hot: against the saved preference "where Claude asked")

Decided by the user on 2026-11-28: A.

- A (recommended): after the closing message, at the turn end, like the desktop box.
- B: where Claude called the tool, before the closing message, like the S5 cards.
- Impact: A the card needs a pending state in main for the turn. B the closing message shows below the card. Hard to revert: no.

### 4. `blocked` in the sidebar

- A (recommended): the open card with `blocked: true` shows "Needs your answer". The desktop marks such a session as waiting.
- B: the hand for every open card, like S11 does for every S5 card.
- C: save `blocked` only; show nothing now.
- Impact: A a list field, a sidebar event rule and a status input. B the same work, more hands. C nothing. Hard to revert: no.

### 5. Closed cards stay (hot: the saved format)

Decided by the user on 2026-11-28: A.

- A (recommended): the card stays in the transcript after it closes, with the answer or the reason (m1 S5 rule, pattern 13). The user message follows it.
- B: like the desktop box, the card goes away when it closes. Only the user message stays.
- Impact: A the label shows twice after a click (card and message). B no record of a closed or dismissed card. Hard to revert: no.

### 6. A card after a restart

- A (recommended): the card stays open and works. A click resumes the agent.
- B: close it at the next start, like S5 (`interrupted`).
- Impact: A nothing to repair. B the user cannot answer after a restart. Hard to revert: no.

## Skim list

- The card head label "Next step" and the close X.
- The tool result texts of Flow step 4.
- The error line texts of "A click on a button", step 3.
- Escape does not close the card.
- Labels must differ; other fields of the input are ignored.
- The system prompt text above.
- Ctrl+Enter only with the focus in an empty composer.
- Two outcomes `replaced` and `superseded` (design review run 1: one outcome per reason, like `answers`).
- The server only for an agent with the capabilities.
- The prompt asks for a call only when a decision waits (advisor: a recap-only call costs a model cycle and draws nothing). The schema keeps `recap` required, like `wrap_up`.
- Ctrl+Enter only while the card is the last entry.
