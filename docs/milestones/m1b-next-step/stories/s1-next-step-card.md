# S1 Next-step card: story spec

Status: draft for the design review, 2026-11-28.

- Milestone: m1b-next-step. Brief: `../brief.md`.
- Mockup: [s1-next-step-card.mockup.html](s1-next-step-card.mockup.html).
- Model of the behavior: the next-step box of the Claude desktop app (Code tab) and its tool `wrap_up`.
- Depends on: `main` (m1-chat). No other story.

## Behavior

### Flow

1. At each start, `providers/acp` registers the MCP server `aether` on the ACP connection, with the tool `next_step`. It declares the server in `mcpServers`, appends the system prompt text, and allows the tool, on `session/new`, `session/resume` and `session/load`.
2. Claude calls `mcp__aether__next_step`. The adapter sends `mcp/message` with `tools/call`.
3. `providers/acp` checks the input (see "Tool input"). It answers the call at once:
   - valid, with `ask`: the text "The card is shown. Do not wait for the answer. Write your closing message now." It then sends the update `next-step` to the listener.
   - valid, without `ask`: the text "No card: nothing waits on the user." No update.
   - not valid: an MCP tool error (`isError: true`) with the reason, for example "ask has 130 characters; the limit is 100." No update.
4. `providers/acp` drops the `tool_call` and `tool_call_update` of this tool. The transcript shows no tool row for it. It also drops its usage of the tool list.
5. The session slice keeps the card of the update as the pending card of the turn. A later call in the same turn replaces it (the last call wins).
6. When the turn ends, the slice adds the pending card as a `next-step` entry with the outcome `open`, after the last entry of the turn. So the card shows under the closing message.
7. The user answers. See "How a card closes".

### When the slice adds the card

| Case | Result |
|---|---|
| The turn ends with a prompt response, any stop reason except `cancelled` | Add the pending card. |
| The user pressed Stop (`cancelled`) | Drop the pending card. No entry. |
| The turn fails (an error, a process exit) | Drop the pending card. No entry. |
| A call outside a turn (Claude works after the prompt resolved) | Add the card at once. |
| A call from a subagent | Same as a call of the main agent. The adapter names the root session, because Aether has no child sessions. |
| A call with a `sessionId` that is not the session of this process | Refuse with an MCP error "Unknown session." No card. |

### One open card per session

- At most one `next-step` entry of a session has the outcome `open`.
- A new card closes the earlier open card with the outcome `replaced`, then adds itself.

### How a card closes

| Event | Outcome | Closed card text (primary color) |
|---|---|---|
| The user clicks a button, or presses Ctrl+Enter for the first button, and `send-message` accepts the message | `submitted` | The label |
| The user clicks the close button | `dismissed` | "Not answered: you closed it." |
| `send-message` accepts another message of the user | `replaced` | "Not answered: you sent another message." |
| A new card of Claude | `replaced` | "Not answered: Claude asked again." The renderer shows it when the next `user` or `next-step` entry after the card is a `next-step` entry. See open choice 6. |

- The slice replaces the entry in place (same ID, same position), with the outcome and the `answer`. It reuses the in-place replace of m1 S8 (`entry-replaced`).
- A card that closed stays in the transcript: the question in the secondary color, and the answer or the reason in the primary color. It has no buttons (m1 S5 rule, user preference "Closed cards").
- The card does not close at the end of a later turn, at an agent exit, at a release (m1 S9), at Stop or at a quit of Aether. It is not a request of the agent: a click only sends a message, and `send-message` starts or resumes the agent when needed.
- So after a restart of Aether, an open card stays open and works. The start repair of m1 S5 (`answers` with `open` to `interrupted`) does not touch this kind.
- Delete session deletes the entries. Nothing else happens.

### A click on a button

1. The renderer calls `sessions.send-message` with `text` = the label and `nextStep` = the entry ID.
2. The handler checks: the entry is the open `next-step` entry of the session, and the text is exactly one of its labels. Else it refuses with the new error `next-step-closed`.
3. It runs the normal send rules (m1 S4, S5, S9). When it refuses (for example `turn-active` while a permission card is open or a turn runs), the card stays open. The renderer shows the reason under the buttons, like m1 S5 "Answer refused".
4. When it accepts, it replaces the entry with `submitted` and `answer` = the label before it adds the `user` entry. The `user` entry is a normal message with the label as its text.
5. While the send runs, the card shows the answered layout with a small spinner after the label (m1 S5 rule: no disabled buttons).

### Keys

- Ctrl+Enter presses the first button of the open card of the shown session, when the reply composer is empty (only white space) and no menu or dialog is open.
- When the composer has text, Ctrl+Enter keeps its behavior today: it sends the text. The card then closes as `replaced`.
- Enter on a focused button presses that button (normal button behavior).
- The close button has the name "Close". Escape does not close the card (Escape belongs to menus and dialogs).

### `blocked`

- The entry saves `blocked`.
- While the open card of a session has `blocked: true`, the sidebar row shows "Needs your answer" (the raised hand of m1 S11). See open choice 4.
- A card with `blocked: false` changes no status.

### Checks

| ID | Given | When | Then | Kind |
|---|---|---|---|---|
| N1 | A running session; the simulated agent calls `next_step` with a recap, an ask and 2 labels, then writes "Done." | The turn ends | Under "Done." an `article` named "Claude asks you" shows the recap, the question in bold, the two buttons (the first primary) and "Close". No tool row for `next_step`. | Acceptance |
| N2 | N1 | The user clicks the second button | A `user` message with the label goes to the agent. The card becomes "Claude asked you": the question, then the label. | Acceptance |
| N3 | N1, the composer is empty | Ctrl+Enter | The first label is sent. The card is answered with the first label. | Acceptance |
| N4 | N1, the composer has "other" | Ctrl+Enter | "other" is sent. The card says "Not answered: you sent another message." | Acceptance |
| N5 | N1 | The user clicks "Close" | The card says "Not answered: you closed it." No message is sent. | Acceptance |
| N6 | The agent calls `next_step` with a recap only | The turn ends | No card. The tool result says "No card: nothing waits on the user." | Acceptance + unit |
| N7 | The agent calls with an ask of 101 characters, or 3 actions, or a label of 4 words, or an ask without actions | The call | An MCP tool error that names the field. No card. | Unit |
| N8 | N1 | Aether restarts, then the user clicks the first button | The card is still open after the restart. The click resumes the agent and sends the label. | Acceptance |
| N9 | N1, a permission card is open (the agent asks outside a turn) | The user clicks a button | The card stays open and shows "Answer the open question first." | Acceptance |
| N10 | The agent calls `next_step`, then the user presses Stop | The turn ends | No card. | Acceptance |
| N11 | The agent calls with `blocked: true`; the user looks at another session | The turn ends | The row of the first session shows "Needs your answer". After a click on a button it does not. | Acceptance |
| N12 | Each start path (new, resume, load) | The provider starts the session | The request carries the `acp` server `aether`, the system prompt text, and `allowedTools` with `mcp__aether__next_step`. | Unit (simulated agent records the request) |
| N13 | Two calls in one turn | The turn ends | One card, with the second input. | Unit |
| N14 | A new card while an older card is open | The turn ends | The older card says "Not answered: Claude asked again." | Unit |

- Live check (validator, brief "Assumptions and risks"): with real Claude, a task that ends with a choice shows a card, with no permission card for the tool.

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
- The accessible name of an open card is "Claude asks you". Of a closed card, "Claude asked you". They do not reuse the S5 names "Claude asks" and "Permission request", so the S5 locators never match.

## Data

New entry kind in `entrySchema` (`src/features/sessions/entry.ts`). **Hot item: a saved format.**

```ts
z.strictObject({
  kind: z.literal('next-step'),
  toolId: z.string(),                         // the toolCallId of the call
  recap: z.string(),                          // at most 300 characters
  ask: z.string(),                            // at most 100 characters
  actions: z.array(z.string()).min(1).max(2), // the labels, the recommended one first
  blocked: z.boolean(),
  outcome: z.enum(['open', 'submitted', 'dismissed', 'replaced']),
  answer: z.string().nullable(),              // the label for submitted, else null
})
```

- The entry saves what the card shows. The renderer maps the outcome to the reason text, so a text change needs no data change.
- `replaced` covers "another message" and "Claude asked again". The renderer tells them apart by the next entry (see open choice 6).
- No migration: migration 002 has no CHECK that lists the kinds. zod validates the kinds.
- Hard to revert: yes. `entrySchema` is strict on each read, so a database with this kind fails on a build without it.
- Write path: `addEntry` at the turn end (outcome `open`), then the in-place replace when it closes.
- Read for the sidebar: `sessions.list` gets, for each session, `nextStepBlocked: boolean`: true when its open `next-step` entry has `blocked: true`. One query: the newest `next-step` entry of the session with `outcome = 'open'`.
- The pending card of a running turn lives in main memory only. A crash during the turn loses it, like the text of the turn.

## Interfaces

### Agent port (`src/building-blocks/agent.port.ts`)

- New update: `{ type: 'next-step'; toolId: string; recap: string; ask: string; actions: string[]; blocked: boolean }`.
- No new method. The tool is a detail of `providers/acp`.

### ACP provider (`src/providers/acp/`)

- New file `next-step-tool.ts`: the tool definition, the zod schema of the input, the system prompt text, and a handler for `server/discover`, `tools/list` and `tools/call`. Pure, unit-tested.
- `acp-agents.ts`:
  - imports `client`, `methods` and `McpOverAcpProvider` from `@agentclientprotocol/sdk/unstable`, and registers `onRequest(methods.client.mcp.message, provider.handleRequest)`;
  - registers the server on each connection, with `admit` that refuses a `sessionId` that is not the session of this process (after the session exists);
  - one helper `sessionParams()` builds `mcpServers`, `systemPrompt` and `_meta.claudeCode.options.allowedTools` for all three start paths;
  - drops the tool updates of `mcp__aether__next_step` (by `_meta.claudeCode.toolName`, else by `name`).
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

> Aether shows a next-step card under your last message. Call mcp__aether__next_step once in a turn where you changed files, ran commands or finished multi-step work, and in a turn that leaves the user a decision. Call it when the work is done, before your closing message. recap: two or three short sentences, at most 300 characters: what is now true, and what is not done or not checked. ask: only when the next move is the user's call: one question of at most 100 characters, with no reason, no recommendation and no list of the options. actions: with ask only, 1 or 2 buttons; each label has 1 to 3 words and at most 24 characters; the first is your recommendation. A click sends the label as the user's next message. blocked: true when your work stops until the user answers. The tool returns at once; do not wait for the answer. Always write your closing message after the call; the card never replaces it.

### Contracts

- `sessions.send-message`: new optional input `nextStep: string` (an entry ID). New error `next-step-closed`. The handler closes the open card on each accepted message (see "How a card closes").
- New command `sessions.dismiss-next-step`: input `{ id, entryId }`, output `{}`, errors `not-found`, `next-step-closed`. It replaces the entry with `dismissed`.
- Events: none new. `entry-added` and `entry-replaced` carry the entry.
- `sessions.list`: the item gets `nextStepBlocked: boolean`.

### Renderer

- New `NextStepCard.tsx` (open, sending, refused and closed layouts), drawn by `Transcript.tsx` for the `next-step` entry.
- `ReplyComposer.tsx`: Ctrl+Enter with an empty text presses the first button of the open card. The session page passes a callback.
- `sidebar-state.ts`: `sessionState` gets `nextStepBlocked`. It counts as "Needs your answer".

### Simulated agent (`tests/simulated-agent/`)

- It records the `mcpServers`, `systemPrompt` and `_meta` of each start request.
- New scenarios: a turn that sends `mcp/message` `tools/call` to the declared server with a given input, then text, then ends; the same with Stop before the end; two calls in one turn; a call outside a turn; a recap-only call; a call with `blocked: true`.
- It reports the tool result that the client returned, for the test.

## Terms

- UI: "Next step" (card head), "Close", "Claude asks you" and "Claude asked you" (accessible names), "Not answered: you closed it.", "Not answered: you sent another message.", "Not answered: Claude asked again.", "Answer the open question first."
- Code: `next-step` (entry kind and update), `NextStepCard`, `next-step-tool.ts`, `sessions.dismiss-next-step`, `nextStepBlocked`.
- **Hot item: the name.** The user asked for a "decision card". m1 S5 already uses "decision card" for the permission card (`card: 'decision'` in the saved `answers` entry). So this spec uses "next-step card", the name of the desktop app. See open choice 1.

## Error and empty states

- Invalid tool input: an MCP tool error to Claude, no card. Claude can call again.
- Recap only: no card.
- The server is refused at start (a managed policy): the session starts without it. Claude asks in text. No error shows.
- A click while a turn runs or a permission card is open: the card stays and shows "Answer the open question first." for `turn-active`, else the text of the send error.
- A click on a card that closed in the meantime (two windows): `next-step-closed`; the card shows its closed state from the event.
- A start failure after a click (not signed in, trust refused): the send rules of m1 apply; the card is already `submitted`, like any message that failed to start.

## Files and dependencies

- `src/providers/acp/next-step-tool.ts` (new), `src/providers/acp/acp-agents.ts`.
- `src/building-blocks/agent.port.ts`.
- `src/features/sessions/entry.ts`, `record-agent-update/`, `send-message/`, `dismiss-next-step/` (new), `list/`, `stop/` (drop the pending card), `transcript.store.ts`.
- `src/composition.ts`, `src/preload` and the IPC list for the new command.
- `src/renderer/src/components/NextStepCard.tsx` (new), `Transcript.tsx`, `ReplyComposer.tsx`, `Cards.module.css`, `sidebar-state.ts`, `Sidebar.tsx`.
- `tests/simulated-agent/`.
- `docs/architecture.md` ("Agents", "Skills and MCP servers"), `docs/decisions/0017-next-step-tool.md` (new).
- Sync: M2 S1 to S3 and M3 S2/S5 change `acp-agents.ts` (start params, `_meta.claudeCode`). They take `sessionParams()` when they sync from `main`. M2 S3 (draft agent) must pass the same params.

## Open choices

Each has the advisor answer (step 3 of the design review, to fill) and the recommendation.

### 1. The name (hot: the user owns domain terms)

- A (recommended): "next-step card". The desktop name; no clash with the S5 "decision card".
- B: rename the S5 card to "permission card" in the docs, and call this one "decision card". Only docs and code names change; the saved `card: 'decision'` stays.
- Impact: A none. B a rename across S5 docs and code. Hard to revert: no.

### 2. Auto-allow of the tool (hot: permissions, decision 0007)

- A (recommended): `allowedTools: ['mcp__aether__next_step']` on each start. The tool has no side effect: it only shows a card. A click sends a message that the user picks. Decision 0017 records it.
- B: no rule. Each call opens a permission card first ("Allow this tool?").
- Impact: A one rule for one tool of Aether. B two cards for one decision. Hard to revert: no.

### 3. The place of the card (hot: against the saved preference "where Claude asked")

- A (recommended): after the closing message, at the turn end, like the desktop box.
- B: where Claude called the tool, before the closing message, like the S5 cards.
- Impact: A the card needs a pending state in main for the turn. B the closing message shows below the card. Hard to revert: no.

### 4. `blocked` in the sidebar

- A (recommended): the open card with `blocked: true` shows "Needs your answer". The desktop marks such a session as waiting.
- B: save `blocked` only; show nothing now.
- Impact: A one list field and one status input. B nothing. Hard to revert: no.

### 5. Closed cards stay (hot: the saved format)

- A (recommended): the card stays in the transcript after it closes, with the answer or the reason (m1 S5 rule, pattern 13). The user message follows it.
- B: like the desktop box, the card goes away when it closes. Only the user message stays.
- Impact: A the label shows twice after a click (card and message). B no record of a closed or dismissed card. Hard to revert: no.

### 6. Two reasons under `replaced`

- A (recommended): one saved outcome `replaced`; the renderer picks the text by the next entry (a `next-step` entry means "Claude asked again").
- B: two outcomes, `replaced` and `superseded`.
- Impact: A a smaller saved enum. B a clear record; one more value. Hard to revert: B adds a value that is hard to remove.

### 7. A card after a restart

- A (recommended): the card stays open and works. A click resumes the agent.
- B: close it at the next start, like S5 (`interrupted`).
- Impact: A the start repair skips this kind. B the user cannot answer after a restart. Hard to revert: no.

## Skim list

- The card head label "Next step" and the close X.
- The tool result texts of step 3.
- The error line text "Answer the open question first." for `turn-active`.
- Escape does not close the card.
- Labels must differ; other fields of the input are ignored.
- The system prompt text above.
- Ctrl+Enter only with an empty composer.
