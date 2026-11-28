# Milestone m1b-next-step: brief

Status: approved by the user on 2026-11-28, after design review runs 1 (FAIL) and 2 (PASS). Changed on 2026-11-28 for S2 (image paste, from the hand test); the user approved them on 2026-11-28 ("Approve"), with a budget of 15.

Placement: the user said "I want it now ... It should land before the M2" (2026-11-28). This milestone starts from `main` and goes to `main` before `milestone/m2-slash-menu`. M2 and M3 then sync it from `main`.

## Outcome

S3 (added 2026-11-28, user: "Put it in m1b"): the tool calls in a row fold into one line, like the Claude desktop app. Spec: `stories/s3-tool-groups.md`. Approved by the user on 2026-11-28 ("Approve").

S2 (added 2026-11-28): the user can paste an image into a composer, like in the Claude desktop app. It goes to Claude with the message and shows in the transcript. Spec: `stories/s2-image-paste.md`.


Claude can ask the user for a decision with a next-step card, like the next-step box of the Claude desktop app (Code tab). The card shows under the last message of the turn: a short recap, one bold question, 1 or 2 buttons and a close button. A click on a button sends its label as the next user message.

## Current behavior and gap

- Only the adapter opens a decision card, through `session/request_permission`, for a tool permission (m1 S5). Claude has no tool to open a card.
- `AskUserQuestion` opens the question card (m1 S5): radio rows with an explanation for each option. It is not a short decision.
- So Claude asks a decision in plain text, and the user types the answer.
- Aether sends `mcpServers: []` and no system prompt text on `session/new`, `session/resume` and `session/load` (`src/providers/acp/acp-agents.ts`).

## Facts from the probe

A live probe on 2026-11-28 checked `claude-agent-acp` 0.112.0 with Claude Code 2.1.331. Notes: the shared notes of this session, `decision-card-probe.md` (outside the repository).

| Fact | Evidence |
|---|---|
| The adapter serves an MCP server that the client declares with `{ type: 'acp', name, serverId }` (MCP over ACP). It sends each MCP request to the client as an `mcp/message` request. Aether opens no port and starts no process. | `mcpCapabilities.acp: true`; `server/discover`, `tools/list` and `tools/call` came to the client. |
| `tools/call` names the ACP session and the tool call (`sessionId`, `toolCallId`) when the adapter knows them. Some calls name neither. | Probe output; `mcp-servers.js` 162-207. |
| `session/new`, `session/resume` and `session/load` accept `systemPrompt: { mode: 'append', content }`. | `clientSystemPrompt` in the adapter; resume in a fresh process worked. |
| In the default mode, the tool opens a permission request. With `_meta.claudeCode.options.allowedTools: ['mcp__aether__next_step']`, it does not, in the default and the plan mode. | Probe output, new and resume. |
| Claude calls the tool when the system prompt text says when, and then writes its closing message. | 4 of 4 probe runs. |
| The ACP stream shows the call as a normal `tool_call` and `tool_call_update`s. | Probe output. |
| The SDK class `McpOverAcpProvider` is in `@agentclientprotocol/sdk/unstable` (2.12.0). | Package exports. |

## User experience

### Flows

1. The user asks Claude for some work. Claude does it.
2. When a decision waits on the user, Claude calls `mcp__aether__next_step` before its closing message, with a recap, a question and 1 or 2 labels. The tool returns at once.
3. The turn ends. The card shows under the closing message.
4. The user clicks a button, or presses Ctrl+Enter for the first (primary) button while the composer is empty. Aether sends the label as the next user message. The card becomes an answered card.
5. Or the user clicks the close button. The card becomes a closed card.
6. Or the user types another message and sends it. The card becomes a closed card.

### States

| State | What the user sees |
|---|---|
| Open | The recap in the secondary color, the question in bold, the buttons (first one primary), a close button at the top right. |
| Answered | The question in the secondary color, the label in the primary color. No buttons. |
| Closed by the user | The question in the secondary color, "Not answered: you closed it." in the primary color. |
| Closed by another message | The question in the secondary color, "Not answered: you sent another message." in the primary color. |
| Closed by a new card | The question in the secondary color, "Not answered: Claude asked again." in the primary color. |
| Send refused | The card stays open. A line under the buttons says why. |

Visual reference: `stories/s1-next-step-card.mockup.html`.

## Approach

- Aether serves its own small MCP server, `aether`, over the ACP connection, with one tool `next_step`. The tool fields follow the `wrap_up` tool of the Claude desktop app: `recap`, `ask`, `actions[].label`, `blocked`. So Aether can follow when Claude changes its card.
- Aether passes the server, an appended system prompt text and the allow rule for this one tool on each start path (new, resume, load).
- `providers/acp` checks the tool input, answers the call at once, and gives the session slice one neutral update. The MCP details stay in the provider.
- The card is not an S5 card. It does not block a message, a release or a report.

Rejected:

- A stdio MCP child process or a local HTTP server of Aether: a new process or port, and a secret for Aether to guard. With MCP over ACP, the adapter opens its own 127.0.0.1 endpoint with a bearer token for Claude Code; Aether opens nothing.
- The card from the `rawInput` of the ACP tool call: Aether cannot answer the call or refuse a bad input.
- A permission card for the tool each time: a card before a card.

## Acceptance checks

See `stories/s1-next-step-card.md`, "Checks": N1 to N20, and the live check. S2: `stories/s2-image-paste.md`, "Checks": P1 to P24, and the live check.

## Non-goals

- The app actions of the desktop box (`action`: commit, create PR, and others). Aether ignores the field.
- The recap as the sidebar status line of the desktop app.
- The task list of the desktop app (`update_plan`).
- A shared library of MCP servers (decision 0008). This is one server of Aether, not the library.

## Constraints

- No new library. The MCP methods are three handwritten handlers.
- S1: no migration, one new entry kind (hot item). S2: one migration, `007-entry-images.sql`, and an optional field of the `user` entry (hot item). M3 renumbers its planned `007-session-effort`.
- One process per session stays (decision 0006).

## Decisions

| Decision | Who | Record |
|---|---|---|
| Placement before M2 | User, 2026-11-28 | This brief |
| Auto-allow of the one tool | User, in the design review | Decision 0018 (new) |
| The new entry kind `next-step` | User, in the design review | Spec, "Data" |
| The term "next-step card" | User, in the design review | Spec, "Terms" |
| The card after the closing message | User, in the design review | Spec, open choice 3 |
| Closed cards stay | User, in the design review | Spec, open choice 5 |
| S3 saved format: description and output of a tool call | User, in the S3 design review | S3 spec, "Data", open choice 1 |
| S3 change of locked m1 tests (`toolCall` and `frame.spec.ts:163` with `includeHidden`) | User, in the S3 design review | S3 spec, "Locked tests", open choice 4 |

## Assumptions and risks

| Item | Test |
|---|---|
| Real Claude calls the tool at the right time, with valid lengths. Tests cannot lock this. | Live check by the validator, and a hand test of the user. |
| `McpOverAcpProvider` and the `acp` server type are unstable APIs under a caret range. The stable SDK refuses the `acp` type. | A contract test with the simulated agent sends `mcp/message`; an SDK update that breaks it fails CI. |
| A managed policy can refuse the server (`sideload_flags_disabled`). The session starts without it. | Accepted: Claude then asks in text. No card shows. |
| M2 and M3 change the same start code. | One helper builds the start params; the M2 sync takes it once. |

## Accepted gaps

None yet. The design review lists them.

## Budget

10 agent runs at the start; raised to 15 by the user at the S2 approval (2026-11-28). Used: 13. S1: design review 2, test author 1, builder 1, reviewer 1. Fix #64: reviewer 2. S2: design review 2, test author 1, builder 1. Fix #66: reviewer 1. S3: design review 1. Raised to 24 by the user at the S3 approval (2026-11-28). Left then: S2 reviewer 2, S3 design review 1, S3 test author 1, S3 builder 1, S3 reviewer 2, validator 1, M2-sync test author 1, rework 2. Builder runs: the user allowed the coordinator to build (2026-11-28: "you can implement it yourself"); the coordinator uses a builder agent for large stories.
