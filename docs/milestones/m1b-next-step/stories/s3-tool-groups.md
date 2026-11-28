# S3 Tool groups: story spec

Status: draft for the design review. The user asked for it on 2026-11-28, with screenshots of the Claude desktop app: "let's make a new story then. I want to group tool calls like claude does. The third image shows the status line hiding/describing/grouping the tool execution." Then: "Put it in m1b".

- Milestone: m1b-next-step. Brief: `../brief.md`.
- Mockup: [s3-tool-groups.mockup.html](s3-tool-groups.mockup.html).
- Model of the behavior: the tool groups of the Claude desktop app (Code tab). The calls in a row fold into one line, for example "Ran 2 commands". The line opens to one row per call, with Claude's description of the call. A row opens to the command and its output. While a call runs, the line says what runs and for how long.
- Depends on: S1 (merged). S2 and S3 touch `Transcript.tsx`; they merge one at a time (process, "Parallel work").

## Facts from the probe

A live probe on 2026-11-28 checked `claude-agent-acp` 0.112.0 with Claude Code 2.1.331 and the client capabilities of Aether (`terminal: false`, no `fs`). Script: `probe7.mjs` in the scratchpad of the coordinator, outside the repository. Claude read a file, ran `echo hello-probe` and searched with Grep.

| Fact | Evidence |
|---|---|
| `tool_call` comes first with a kind and a general title: `read` "Read File", `execute` "Terminal", `search` "grep". Status `pending`. | Probe output. |
| A later `tool_call_update` gives the specific title: "Read notes.txt", "echo hello-probe", `grep "beta"`. | Probe output; `tool-calls/reporters/bash.js` (the title is the command). |
| For Bash and PowerShell, Claude's description of the call comes in a `tool_call_update` as `rawInput.description` (or `command_description`) and as a text content block: "Print probe string". Other tools have no description. | Probe output; `shellDescription` in `bash.js`. |
| The output comes in the last `tool_call_update` with `status: completed` (or `failed`), as one text content block in Markdown, for example a ` ```console ` fence with the stdout. The content of that update replaces the earlier content (the description). | Probe output. |
| `_meta.claudeCode.toolName` names the Claude tool: `Read`, `Bash`, `Grep`. | Probe output. |
| Calls can overlap: the Bash call started before the Read call completed. | Probe output (order of updates). |
| Aether saves today only `toolId`, `title`, `toolKind` and `status` (`entry.ts`), and `translateUpdate` drops the content and `rawInput` (`acp-agents.ts`). | Code. |

## Behavior

### Groups

- A tool group is a run of `tool` entries in the transcript with no other entry between them. Any other entry (text of Claude, a thought, a user message, a card, a notice, a plan marker) ends the group. So a permission card between two calls makes two groups, and the order of m1 S5 stays: tool A, card A, tool B, card B.
- A single call is a group of one. It shows the same way.
- The grouping is a view of the entries. The saved entries stay one row per call.

### The group line

- A collapsed group is one line: a chevron, the summary, and, while a call runs, the time.
- While no call of the group is `pending` or `in_progress` (all done or failed), the summary counts the calls by kind, in the order of their first call, joined with ", ". The first word starts with a capital letter. A failed call adds " (1 failed)" or " (N failed)" at the end.

  | ACP kind | One call | N calls |
  |---|---|---|
  | `execute` | ran a command | ran N commands |
  | `read` | read a file | read N files |
  | `edit` | edited a file | edited N files |
  | `delete` | deleted a file | deleted N files |
  | `move` | moved a file | moved N files |
  | `search` | searched once | searched N times |
  | `fetch` | fetched a page | fetched N pages |
  | `think`, `switch_mode`, `other`, any other value | used a tool | used N tools |

  Example: "Ran 2 commands, read a file (1 failed)".
- While a call of the group is `pending` or `in_progress`, the summary names the running call in the present tense: "Running a command", "Reading a file", "Editing a file", "Deleting a file", "Moving a file", "Searching", "Fetching a page", "Using a tool". With two or more running calls: "Running N tools". After the summary: the time since the first running call showed in this window, in whole seconds ("4 s"), then minutes and seconds from 60 s ("1 min 5 s"). A small spinner sits before the summary.
- The time is a view of this window only. Aether saves no time. After a restart, no call runs (m1 S4: an open call becomes `failed` at a stop or an exit).

### Open and closed

- A click on the group line, or Enter or Space on it, opens or closes the group. The line is a button with `aria-expanded`.
- A group with a running call is open while it runs. It closes by itself when its last running call ends and the turn has ended, unless the user opened or closed it by hand in this window. A choice of the user wins until the window closes.
- A group whose turn has ended is closed when the session window opens.
- Each call keeps its row in the DOM when the group is closed (the rows are hidden, not removed), so a locator by name still finds the row and its text (see "Locked tests").

### The call rows

- An open group shows one row per call, in order:
  - an icon by the status (spinner, check, X), as today;
  - the label: the description when the call has one, else the title. Example: "Print probe string"; "Read notes.txt";
  - the status text of today: "Pending", "Running", "Completed", "Failed".
- The row keeps `role="group"` and the accessible name = the title, as today (`Transcript.tsx`). So the m1 locators (`toolCall(page, title)`) keep working.
- A row with a description or an output has a chevron. A click opens the details under the row:
  - the title in monospace (for a command: the command);
  - the output in monospace, in a box of at most 240 px high that scrolls, without the Markdown fence. A failed call shows its output in the danger color.
- A row without a description and without output has no chevron.

### Data from the agent

- The provider passes three more fields of each tool update to the slice:
  - `description`: `rawInput.description`, else `rawInput.command_description`, when it is a string and `_meta.claudeCode.toolName` is `Bash` or `PowerShell`. Else none.
  - `output`: the text of the content blocks of an update whose status is `completed` or `failed`, joined with a new line. A content block of the type `diff` gives the line "Changed <path>". Other block types give nothing.
  - The title of today.
- The slice saves the description and the output in the `tool` entry (see "Data"). It removes a Markdown fence around the whole output (a first line that starts with ```` ``` ```` and a last line ```` ``` ````).
- The output goes through `redact` of the provider before the slice gets it, so a value that Aether gave the agent (for example `GH_TOKEN`) is never saved.
- The output is cut at 20,000 characters. A cut output ends with the line "… (output cut at 20,000 characters)".

### Checks

| ID | Given | When | Then | Kind |
|---|---|---|---|---|
| T1 | The agent runs two `execute` calls in a row, both completed, then writes "Done." | The turn ends | One closed group line "Ran 2 commands" above "Done.". No call row is visible. | Acceptance |
| T2 | T1 | A click on the group line | Two rows with their labels and "Completed". The line has `aria-expanded="true"`. | Acceptance |
| T3 | An `execute` call with `rawInput.description` "Print probe string", title "echo hello-probe" and the output ` ```console\nhello-probe\n``` ` | The group is open; a click on the row | The row label is "Print probe string". The details show "echo hello-probe" and "hello-probe", without the fence. | Acceptance |
| T4 | A `read`, an `execute` and a `search` call, the `execute` call failed | The turn ends | The line is "Read a file, ran a command, searched once (1 failed)". | Acceptance + unit (summary helper) |
| T5 | An `execute` call in progress | — | The open group line shows a spinner, "Running a command" and a time that grows ("0 s", then "1 s"). | Acceptance |
| T6 | Two calls, a permission card between them | The cards show | Two groups: tool A, card A, tool B, card B, in this order (m1 S5-3 order). | Acceptance |
| T7 | T1 | Aether restarts | The group line "Ran 2 commands" shows, closed. Opening it and a row shows the saved description and output. | Acceptance |
| T8 | An output with `GH_TOKEN` of the profile in it | The call completes | The saved output has `[removed]` in place of the token. | Unit (provider) |
| T9 | An output of 25,000 characters | The call completes | The saved output has 20,000 characters and the cut line. | Unit (slice) |
| T10 | A `tool_call_update` of a Grep call with content and status `completed` | `translateUpdate` | The update has the output and no description. | Unit |
| T11 | A Bash update with `rawInput.command_description` only | `translateUpdate` | The description is that text. | Unit |
| T12 | An open group of a running call; the user closes it by hand | The call ends | The group stays closed. | Acceptance |
| T13 | Old `tool` entries without description and output | The session opens | The group shows; the rows have no chevron. | Unit (entry schema) + acceptance |
| T14 | Each locked m1 test that finds a tool row by name (`toolCall` in `m1-chat/s4/fixture.ts`) | The full acceptance suite | They pass with the same meaning. | Acceptance (full suite, step 7) |

- Live check (validator): with real Claude in Aether, a task with a few commands shows the group line, the descriptions and the outputs.

### Locked tests

- `m1-chat/s4/chat.spec.ts` A3 and `m1-chat/s5/queue.spec.ts` find tool rows by name with `getByRole('group', { name: title })`:
  - `toBeVisible` and the position checks (`topOf`) run while the turn runs. The group is open then, so the rows are visible.
  - `toContainText('Completed')` and `toContainText('Failed')` run after the turn or after Stop. They read the text, which stays in the DOM of a closed group.
  - So their meaning stays, with no change to a locked file. The test author confirms this with a run of the m1 S4 and S5 specs on the built S3.
- The simulated agent can already send any `session/update` (step `update` of a scenario), so the S3 scenarios need no change to the locked simulated agent. The test author changes the locked files only if this is false, with the trailer `Locked-Test-Change: m1b S3 tool groups (<reason>; meaning kept)`.
- S1 `card.spec.ts` N1 checks that no tool row for `next_step` shows. The provider still drops those calls, so no group shows for them.

## Screens

See the mockup.

- The group line: chevron (right when closed, down when open), the summary in the secondary color, 13 px, the time after it. No border. It sits where the first tool row sits today.
- The open group: the rows of today, indented 16 px under the line, with the label in place of the title.
- The details of a row: a box with the border color, the command in monospace, the output in monospace (12.5 px), at most 240 px high.

## Data

Hot item: the saved format.

- The `tool` entry gets two optional fields: `description` (`z.string().max(500).optional()`) and `output` (`z.string().max(20_100).optional()`). An entry without them keeps today's shape, so old rows parse. No migration.
- The port update `tool-update` gets `description?: string | null` and `output?: string | null`. The update `tool` (the first `tool_call`) gets the same, for an agent that sends them at once.

## Interfaces

- `src/building-blocks/agent.port.ts`: the two optional fields on `tool` and `tool-update`.
- `src/providers/acp/acp-agents.ts`: `translateUpdate` reads `rawInput`, `_meta.claudeCode.toolName` and `content`; the output goes through `redact`.
- `src/features/sessions/entry.ts`: the two fields. `transcript.store.ts` `updateTool`: saves them, strips the fence, cuts the output.
- Renderer: a pure helper `tool-groups.ts` (the groups, the summary, the running label, the time text; unit-tested), a component `ToolGroup.tsx`, and `Transcript.tsx` renders groups in place of single rows.
- No contract change: the entries go to the renderer as today.

## Terms

- "Tool group": a run of tool calls with no other entry between them, shown as one line.
- "Description": Claude's own short text of a call (the `description` of Bash and PowerShell).

## Error and empty states

| Case | What the user sees |
|---|---|
| A call with no description | The title is the label. |
| A call with no output | No output box. A row with neither has no chevron. |
| A failed call | The X icon, "Failed", the output in the danger color, and "(N failed)" in the group line. |
| An unknown kind | "used a tool" / "Using a tool". |

## Files and dependencies

- New: `src/renderer/src/tool-groups.ts` and its test, `src/renderer/src/components/ToolGroup.tsx`.
- Changed: `agent.port.ts`, `acp-agents.ts`, `entry.ts`, `transcript.store.ts`, `record-agent-update/` (pass-through), `Transcript.tsx`, the transcript styles, `docs/architecture.md`.
- No new library. No migration.

### Sync with M2 and M3

- M2 changed `Transcript.tsx` (12 lines). The M2 sync merges the group rendering with it.
- M3 does not touch tool entries (its specs name no tool row).

## Open choices

### 1. Save the output (hot: saved format, security)

- A (recommended): save the description and the output (redacted, cut at 20,000 characters), so a restart keeps them, like the desktop app.
- B: keep the output in memory only. After a restart, the rows show only the labels.

### 2. A group of one call

- A (recommended): show it as a group, like the desktop app ("Ran a command").
- B: show a single call as a row of today.

### 3. Auto-open while running

- A (recommended): open while a call runs, close by itself at the end, unless the user chose.
- B: always closed until the user opens it.

## Skim list

- The time shows whole seconds; from 60 s, minutes and seconds.
- The details box is 240 px high at most.
- The label of a row is the description, else the title.
- The cut line text: "… (output cut at 20,000 characters)".
