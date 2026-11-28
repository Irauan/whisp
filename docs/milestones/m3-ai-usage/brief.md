# Milestone m3-ai-usage: brief

Status: approved by the user, 2026-11-28, after design review runs 1 to 5 (each FAIL, all findings fixed).

## Outcome

A running session shows a small ring in the reply composer, left of the send button. The ring fills as the context window of the session fills. A click on the ring, or Ctrl+Shift+U, opens the AI Usage menu above the composer. The menu shows the plan limits of the Claude account (5 hours, week, Fable), the tokens of the session and the context window. The context row expands into the details per category, like Claude Code. "Compact conversation" sends `/compact`.

The model menu gets an Effort submenu, like Claude Code. The user can change the model and the effort at any time, also in a running session. The model "Default" goes away.

While the agent works, the dock status line shows an animated thinking orb that follows what the agent does. When the user clicks into a composer, a light beam travels one time around its border.

## Current behavior and gap

- Aether drops every usage value of the agent. `src/providers/acp/acp-agents.ts` handles no `usage_update`, and it ignores the `usage` of the prompt response.
- The user cannot see how full the context window is, or how much of the plan is used.
- To see the limits, the user must type `/usage` or `/context`. The answer is a long Markdown text in the transcript.
- The composer has no usage control. Its controls are "+", the mode, the model and Send (m1-chat S8).
- The model button is disabled after the first message (m1 answer "Model button"). The `set-model` slice refuses a started session.
- The model menu has a row "Default", which is not a model. Aether has no effort control.

## Facts from the adapter

A live probe on 2026-11-28 checked `claude-agent-acp` 0.112.0 with Claude Code and a Max subscription. Script and raw output: the M3 hand-over notes (outside the repository, they hold account data).

| Value | Source | When | Cost |
|---|---|---|---|
| Context used and window size | `usage_update`: `used`, `size` (1,000,000 for Opus 5.5) | During and after each turn | None |
| Model of the usage | `usage_update._meta["_claude/model"]` | Each `usage_update` | None |
| Tokens of one turn | Prompt response `usage`: input, output, cache read, cache write, total | End of each turn | None |
| 5-hour and weekly use | `usage_update._meta["_claude/rateLimit"].unifiedWindows`: `five_hour` and `seven_day`, `utilization` 0 to 1, `resetsAt` in Unix seconds | Each turn that calls the model | None |
| All plan rows, Fable too | `/usage`: the structured twin `usage_report.rate_limits.limits[]` with `kind`, `group`, `percent`, `resets_at`, `scope.model.display_name`, `severity` | On request | 0 tokens: a local command, no model call |
| Tokens of the whole Claude session | `/usage`: `usage_report.session.model_usage` | On request | 0 tokens |
| Context details | `/context`: the structured twin `context_usage` with `categories[]` (`name`, `tokens`, `kind`: used, free, buffer, deferred), `memory_files`, `mcp_tools`, `agents`, `skills` | On request | 0 tokens: a local command |

- The twins come on the synthetic assistant message of the local command. The client gets it only when `session/new`, `session/resume` or `session/load` sets `_meta.claudeCode.emitRawSDKMessages` to `[{ "type": "assistant" }]`. The adapter then sends `_claude/sdkMessage` notifications.
- The adapter also streams the Markdown answer of `/usage` and `/context` as normal agent text.
- On replay, the adapter hides `/usage`, `/context` and `/compact` (`REPLAY_HIDDEN_COMMANDS` in `dist/message-filters.js`).
- Claude does not report reasoning tokens apart. `reasoningOutputTokens` is always 0.
- A local-command turn in a Claude session with no stored title makes Claude generate and store a title from the report text (`session-titles.js`). Design review run 3 found more paths to that. Aether therefore sends each title back to Claude with `session/set_title`, which stops Claude from generating a title. Reports run only after that (S2, "The title lock").
- `session/new` returns the config option `effort`: the levels of the current model and Claude's `default`. The adapter marks `medium` as recommended for AIR clients only; Aether shows a static "Recommended" tag on Medium. `session/set_config_option` changes the model and the effort of a running session.
- `usage_update.cost` is the API list price. A subscription does not pay it.

## User experience

### Flows

1. The user sends the first message of a session. The ring shows in the reply composer, left of the send button. It is empty until the first usage comes.
2. Claude answers. The ring fills to the share of the context window in use.
3. The user clicks the ring or presses Ctrl+Shift+U. The AI Usage menu opens above the composer, at its right edge.
4. The menu shows the plan rows, the tokens row and the context row. Aether asks Claude for fresh plan values when the menu opens and the agent is idle.
5. The user clicks the context row. It expands in place into the details per category. Aether asks Claude for fresh details when the agent is idle.
6. The user opens the model menu and points at "Effort". The submenu lists the levels of the model, with "Medium" tagged "Recommended". A pick applies to the next turn. The model can change the same way, also in a running session.
7. The user clicks "Compact conversation". The menu closes. Aether sends `/compact` as a normal message with the command tag of M2. Claude compacts, and the ring empties to the new share.
8. Escape, a click outside or Ctrl+Shift+U closes the menu. The focus goes back to the composer.

### Ring

| Part | Content |
|---|---|
| Place | Reply composer, left of Send. Not on the "New session" page and not before the first message of a session. |
| Size | 18 px ring in a 28 px button, like the reference image 5 |
| Fill | The share of the context window in use, clockwise from the top. Color `--fill`, the color of the send button (user suggestion). The track is `--line`. |
| Tooltip | "AI usage" and the keys "Ctrl Shift U", like the reference image 2 |
| Name for screen readers | "AI usage, 25% of context used" |

### Menu

| Part | Content |
|---|---|
| Position | Above the composer box, aligned to its right edge, 360 px wide, like the reference image 1 |
| Plan | One row for each limit that Claude reports, in its order: "Current session", "This week", then a model row such as "Fable". Each row: the label, the reset time in muted text, a bar and "<n>% used". Like the reference image 3. |
| Tokens | "↑ 177.1K (133.1K cached)" and "↓ 728". Up is input, cache read and cache write. Cached is cache read. Down is output. For the whole Claude session. |
| Context | A bar, "<n>%" and the window size ("1M"), like the reference image 1. A chevron shows that it expands. |
| Context details | "17% used", "166.4K / 1M", a segmented bar, and one row per category with a color dot, the tokens and the share. Folds for MCP tools, memory files and custom agents. Like the reference image 4. |
| Actions | A line, then "Compact conversation" |

### States

| State | What the user sees |
|---|---|
| No usage yet | The ring is empty. The context row says "Shows after Claude answers." |
| Agent busy at open | The last values, and a muted "Updated 14:05" line. Aether asks again when the agent is idle and the menu is still open. |
| Refresh running | The last values and a small spinner beside the section title |
| No plan data | "Plan usage is not available for this account." |
| No agent | The last values with their time, or "Shows when Claude Code runs." |
| Compact while a turn runs | "Compact conversation" is disabled, with the tooltip "Wait for Claude to finish." |
| Refresh failed | The last values, and "Could not update. Claude did not answer." |

### Visual references

The five images of the user, 2026-11-28 (in the hand-over notes):

1. The Copilot usage menu: Plan, Session, Tokens, Context, then "Compact conversation" and "View usage and plan…".
2. The composer with the ring and the tooltip "AI usage Ctrl Shift U".
3. The Claude plan limits: current session, this week, Fable.
4. The Claude context details.
5. The ring, partly filled.
6. The Claude model menu with the Effort submenu (added by the user, 2026-11-28).
7. The libraries `thinking-orbs` (dock orb) and `border-beam` (composer beam), named by the user, 2026-11-28.

Each story spec has a mockup.

## Approach

- The agent is the only source. Aether reads no file of the Claude folder and calls no Anthropic endpoint.
- The agent port gets two neutral updates:
  - `usage`: context used, window size and model, from `usage_update`.
  - `limits`: the plan rows, from `_claude/rateLimit` and from the `/usage` twin.
- The port gets a report request: `AgentProcess.report('context' | 'usage')`. `providers/acp` sends the local command as a hidden prompt, reads its twin and drops its text. The report goes out only when no turn runs. A Send during a report waits for it.
- A report goes out only when Claude Code reports `idle` (`session_state_changed`), Aether has no turn and no open card, and no report runs.
- Aether sends each title of a session back to Claude (`session/set_title`). A report runs only after Claude accepts it. It saves no entry and shows nothing in the transcript.
- A report counts as busy for the release and the idle limit.
- The main process keeps the values in memory: the usage per session, and the plan rows per Claude account. No saved data and no migration.
- After a restart, M2 S2 starts the agent when the session opens. Aether then asks for a context report, so the ring fills without a new message.
- The renderer reads a snapshot with a query and follows an event, as `docs/architecture.md` says.
- "Compact conversation" sends `/compact` as a user message. Claude Code runs it. Aether runs no command itself.
- Effort and model use `session/set_config_option` on the running process, or the next start. Aether saves the effort in a new column `sessions.effort` (migration 007). A session saved with the model `default` keeps it until its next start; Aether then saves the model that Claude reports.
- The dock orb uses `thinking-orbs` 0.3.2; the composer beam uses `border-beam` 1.4.1. Both are pinned.

### Rejected alternatives

- Parse the Markdown of `/usage` and `/context`. The text is for people and changes. The structured twins exist.
- Read the OAuth token of the Claude folder and call the usage endpoint. Aether must not read credentials of the Claude folder.
- Fill the ring with the plan use. The user chose the context use, 2026-11-28.
- Show the context details in a second panel. The user chose to expand them in the menu, 2026-11-28.
- A "View usage and plan…" link. The user did not choose it, 2026-11-28.
- Save the usage in SQLite. A report after the start fills the ring for free.
- Keep the model fixed after the first message. The m1 reason was false: Claude changes the model of a running session (user, 2026-11-28).
- A "Default" effort row. The user chose the tag "Recommended" on Medium, as Claude does for every model.

## Acceptance checks

Each check runs with the simulated agent in CI. Checks marked "live" also run with real Claude in step 7.

| ID | Given | When | Then |
|---|---|---|---|
| C1 | The "New session" page, and a session with no message | The user looks at the composer | No ring shows. |
| C2 | A session after its first message | The agent sends `usage_update` with `used` 250,000 and `size` 1,000,000 | The ring shows left of Send, filled to 25% in `--fill`. Its name is "AI usage, 25% of context used". (live: the ring fills after the first answer) |
| C3 | C2 | The user clicks the ring, then presses Escape | The menu opens above the composer, at its right edge. The context row shows "25%" and "1M". Escape closes it, and the focus is in the composer. |
| C4 | C2 | The user presses Ctrl+Shift+U twice | The first press opens the menu. The second closes it. |
| C5 | A session whose agent is idle | The user opens the menu | The agent receives the prompt `/usage`. The plan shows "Current session 38% used", "This week 40% used" and "Fable 0% used", each with its reset time. The tokens row shows the session totals. The transcript gets no entry, the title does not change, and the sidebar status stays idle. (live: the rows match `/usage` of Claude Code) |
| C6 | C5, then a turn runs | The agent sends `_claude/rateLimit` with `five_hour` utilization 0.5 | The "Current session" row shows "50% used" without a new `/usage`. |
| C7 | A turn runs | The user opens the menu | The agent receives no `/usage`. The menu shows the last values and "Updated <time>". When the turn ends and the menu is still open, the agent receives `/usage`. |
| C8 | A hidden report runs | The user sends "Hello" | The agent receives "Hello" after the report ends. The transcript shows only "Hello" and the answer. |
| C9 | Two sessions of one profile, and one session of a second profile with another Claude account | The user opens the menu in each | Both sessions of the first profile show the same plan rows. The second profile shows its own rows. |
| C10 | The `/usage` twin has `rate_limits: null` | The user opens the menu | The plan section says "Plan usage is not available for this account." The tokens row still shows. |
| C11 | An idle agent | The user expands the context row | The agent receives `/context`. The details show the percentage, used and window size, the segmented bar, and the rows in the order of Claude. Deferred rows show apart, as in Claude Code. MCP tools, memory files and custom agents fold out. (live) |
| C12 | A session with two turns, after a restart of Aether | The user opens the session and sends nothing | The agent receives `/context` once it is ready. The ring shows the share without a new message. (live) |
| C13 | A session after its first message, agent idle | The user clicks "Compact conversation" | The menu closes. The agent receives `/compact`. The transcript shows the user entry with the tag `compact`. A later `usage_update` with a smaller `used` empties the ring to the new share. (live) |
| C14 | A turn runs | The user opens the menu | "Compact conversation" is disabled, with the tooltip "Wait for Claude to finish." |
| C15 | The simulated agent answers `/usage` with a twin that zod refuses | The user opens the menu | The menu shows the last values and "Could not update. Claude did not answer." No text of the report reaches the transcript. The 10-second limit has a provider unit test with fake timers. |
| C16 | A running session on Opus 5.5; Claude lists `low` to `max` | The user opens the model menu and points at "Effort" | The submenu shows "Low", "Medium" (tag "Recommended"), "High", "Extra", "Max". The current level has a check mark. No "Default" row. |
| C17 | C16, agent idle | The user picks "High" | The agent receives `set_config_option` `effort` `high`. After a restart and a resume, the agent receives `high` again. (live) |
| C18 | A turn runs | The user picks "Low" | The check mark moves at once. The agent receives `effort` `low` after the turn ends, before the next prompt. |
| C19 | A running session on Opus 5.5 with effort `max` | The user picks Sonnet 5.5; Claude lists `low`, `medium`, `high` for it | The agent receives `model`. The session saves Sonnet 5.5. The transcript shows "Model changed to Sonnet 5.5". The effort becomes the current value of Claude and is saved. (live: the next answer knows the earlier turns) |
| C20 | The model menu, on the "New session" page and in a session | The user opens it | No "Default" row. A new session preselects the model of the last session of the profile, as today; Opus 5.5 when that model is `default`. |
| C21 | A session saved with the model `default`, after a restart | The user opens it and the agent starts | The start sends no model. When the agent is ready, the session saves the model that Claude reports, and the button shows it. |
| C22 | A turn runs | The agent sends thought text, then a `read` tool starts, then an `edit` tool, then answer text | The `data-state` of the dock orb shows `solving`, `searching`, `shaping`, then `composing`. No spinner shows in the dock status line (`.agent-status`). |
| C23 | The agent starts, then a permission card opens | — | The dock shows the orb `connecting` with "Starting Claude Code", then `breathing` with "Waiting for your answer". |
| C24 | Reduced motion is on | A turn runs | The orb shows one still frame. |
| C25 | The reply composer and the "New session" composer (observed on `[data-beam]` `data-active` and `data-fading`) | The user clicks into the editor from outside the composer and keeps the focus | The beam travels one time around the whole border, then fades out. It does not start a second lap. A new click after a blur starts one new sweep. |
| C26 | Reduced motion is on | The user clicks into the editor | No beam. The focus border of today shows. |
| C27 | The m1 composer tests | — | They pass with the beam in place. |

## Non-goals

- A cost or credits row. The subscription does not pay the list price (decision 0011).
- Reasoning tokens. Claude does not report them apart.
- "View usage and plan…" and any link to claude.ai.
- The usage of agents other than Claude Code.
- Extra usage (overage) and its spend.
- The "What's using your limits?" part of `/usage`.
- A usage history, charts or per-turn values in the transcript.
- Alerts or notices when a limit comes near. The ring and the bars show it.
- The skills fold-out of `/context`. The reference image 4 has no skills fold-out.
- A ring on the "New session" page.
- Ultracode and Fast mode (user decision, 2026-11-28: "Not now").
- An orb in the sidebar, in tool rows or in the plan widget. Only the dock line changes.
- A beam in the exact primary color. `border-beam` has no custom color.
- A model list from Claude. The menu keeps the static list of `src/shared/model.ts`.

## Constraints

- `docs/process.md` and `docs/architecture.md` bind. Decisions 0001 to 0014 bind. Decision 0015 binds once M2 S2 writes it. Decision 0016 binds once S5 writes it.
- M3 starts after M2 S1 merges, from `milestone/m2-slash-menu` (user decision, 2026-11-28). The M3 PR to `main` waits until the user merges M2.
- The coordinator merges `milestone/m2-slash-menu` into `milestone/m3-ai-usage` after each M2 merge, with a sync PR.
- All usage values live in memory. The only saved change is migration 007 of S5: the column `sessions.effort`. Hot item.
- New libraries are pinned at an exact version.
- Aether reads no file of the Claude folder.
- Windows 11 only. Node 24.15 or later for tests.
- The repository is public. Test data holds no real account data.
- Commits are signed through 1Password, or through `gh` when 1Password cannot approve.

## Decisions

| Decision | Who | Record |
|---|---|---|
| The ring fills with the context use | The user, 2026-11-28 | This brief |
| The ring uses the color of the send button | The user, 2026-11-28 | This brief |
| The plan rows follow the provider: 5 hours, week, Fable | The user, 2026-11-28 | This brief |
| The context details expand inside the menu | The user, 2026-11-28 | This brief |
| "Compact conversation" is in scope; "View usage and plan…" is not | The user, 2026-11-28 | This brief |
| M3 starts after M2 S1 merges, from `milestone/m2-slash-menu` | The user, 2026-11-28 | This brief |
| Ctrl+Shift+U opens and closes the menu | The user, 2026-11-28 | This brief |
| An Effort submenu in the model menu, in M3 | The user, 2026-11-28 | Spec S5 |
| "Medium" carries the tag "Recommended" for each model | The user, 2026-11-28 | Spec S5 |
| Model and effort can change at any time; this replaces the m1 answer "Model button" | The user, 2026-11-28 | Spec S5, `docs/user-preferences.md` |
| Remove the model "Default"; an old `default` session saves the model Claude reports at its next start | The user, 2026-11-28 | Spec S5 |
| The locked m1 model tests change meaning | The user, 2026-11-28 | Spec S5, decision 0016 |
| The thinking orb replaces the dock spinner and follows the activity | The user, 2026-11-28 | Spec S6 |
| A `border-beam` around the composer on focus, colorful set | The user, 2026-11-28 | Spec S7 |
| No Ultracode and no Fast mode in M3 | The user, 2026-11-28 | This brief |
| Live checks use the subscription of the user | The user, 2026-11-27 | `docs/decisions/0011-claude-billing.md` |

## Assumptions and risks

| Item | How the milestone tests it |
|---|---|
| The structured twins come only from new Claude Code versions. A later version can drop or rename a field. | zod validates each twin. A slice test sends a twin without the field: the menu shows "Could not update". C5 and C11 live. |
| `emitRawSDKMessages` doubles each assistant message on the pipe. | The provider drops each raw message that is not a local command twin at once. A slice test counts the updates. |
| A report sent while Claude Code runs could steer that run, or hide its output. | Reports go out only when Claude Code reports `idle`. C7, C8, S2-4. |
| A report can make Claude title a session. | The title lock: Aether sends each title to Claude first. S2-7, S2-17, S2-18, S3-7. |
| Two young libraries with one maintainer each. | Exact pins and the lock file. The advisor decides each library. |
| A model change in a running session keeps the context. | C19 live. |
| Hidden local commands add lines to the Claude session file. | The adapter hides them on replay. C12 live: a resume shows no extra entry. |
| The window size is 1,000,000 until Claude reports the real one. | C2 uses the size of each update. The validator compares the live value with `/context`. |
| `usage_update` after `/compact` reports the smaller context. | C13 live. |
| M2 S2 to S4 still change `acp-agents.ts`, `ReplyComposer.tsx` and the start code. | Sync PRs from `milestone/m2-slash-menu`. CI on the milestone branch after each sync. |

## Accepted gaps

- The Fable row has no subtitle such as "Up to 50% of your weekly limit". Reason: Claude does not report it.
- Plan values refresh only when the menu opens, plus the 5-hour and weekly values of each turn. Reason: each refresh is a hidden prompt.
- After a restart, the plan rows are empty until the menu opens. Reason: no saved data.
- A new session gets its first report only after Claude's first title. Reason: the title lock.
- When Claude cannot generate a title, it uses the raw first prompt. The lock keeps that title until the user renames the session; today the next prompt tries again. Reason: the title lock. Approved by the user, 2026-11-28.
- No warning tag on "Max". Reason: Claude gives no number.

## Budget

47 agent runs (user approval for runs 4 and 5, 2026-11-28).

- 7 stories at about 5 runs each: 35.
- Design review: 5 (runs 1 to 4 done).
- Validator: 2.
- Sync and rework: 5.
