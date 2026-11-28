# S2 Plan and tokens: story spec

Status: approved by the user, 2026-11-28, after design review runs 1 to 5 (each FAIL, all findings fixed).

- Milestone: m3-ai-usage.
- Checks: C5, C6, C7, C8, C9, C10, C15.
- Mockup: `s2-plan-and-tokens.mockup.html`, states 1 to 6.
- Depends on: S1.

## Facts from the adapter

`claude-agent-acp` 0.112.0 and `claude-agent-sdk` 0.3.331, live probe of 2026-11-28, checked again by design review run 1:

- With `_meta.claudeCode.emitRawSDKMessages` on `session/new`, the adapter sends `_claude/sdkMessage` for each Claude Code message that matches the filter (`dist/v1/acp-agent.js` 3172-3177). `session/resume` and `session/load` read the same `_meta` (723-729, 7720-7734). A replay sends no raw messages.
- The filter takes `type`, `subtype` and `origin`. S2 uses `[{ type: 'assistant' }, { type: 'system', subtype: 'session_state_changed' }, { type: 'conversation_reset' }]`.
- `session_state_changed` reports Claude Code's own state: `running` or `idle`. It covers the turns of Aether and the cycles that Claude Code starts on its own (`acp-agent.js` 4262ff).
- `/usage` runs as a local command. The synthetic assistant message carries `local_command_run` with the command, and `usage_report` (`SDKUsageReport`, `sdk.d.ts` 6963):
  - `rate_limits.limits[]`: `kind` (`session`, `weekly_all`, `weekly_scoped`), `group`, `percent` 0 to 100, `resets_at` (ISO or null), `scope.model.display_name` (for example "Fable"), `severity`, `is_active`.
  - `rate_limits` is null when Claude Code cannot read the plan. `limits` can be an empty list.
  - `session.model_usage`: per model `inputTokens`, `outputTokens`, `cacheReadInputTokens`, `cacheCreationInputTokens`. A resumed session continues its saved totals.
- A local-command turn sends no `usage_update` (`acp-agent.js` 5089-5103, 4318). The adapter streams the Markdown answer as `agent_message_chunk`.
- Inside a local-command turn, the adapter can also send `available_commands_update` (probe2).
- At the end of each turn, `SessionTitles.onTurnEnd` reads the stored title of the Claude session (`session-titles.js` 175-215). With a stored title, it settles and publishes that title again. Without one, it generates a title from the collected prompt and answer text with a small model, stores it with `persist: true`, and settles. A report turn would then name the session after `/usage` or `/context`. Probe2 saw this on a fresh session. Design review run 2 showed that a guard on the event cannot help: the stored title comes back at the next start.
- `SessionTitles` starts unsettled in each new process (`acp-agent.js` 8411). The adapter does not republish the stored title at a resume.
- Design review run 3 found three more paths where a session with `title_source = 'agent'` has no stored Claude title: a failed resume that falls back to `session/new` (`acp-agents.ts` 422-431), the `summary` fallback (`session-titles.js` 208-215), and `/clear` (`titles.reset()`, `acp-agent.js` 5390).
- A client title is the only sure lock. `session/set_title` (SDK `unstable_setSessionTitle`, agent capability `sessionCapabilities.title`) stores the title in the Claude session (`session-index/rename.js`). After it, `onTurnEnd` generates no title (`session-titles.js` 176-188). A later process adopts the stored title (196-200).
- `session_state_changed` has the states `idle`, `running` and `requires_action` (`sdk.d.ts` 6599). A turn settles at its `result`; `idle` comes later, and Claude Code holds it back while background agents run (`acp-agent.js` 3503-3525).
- Aether sends no `_meta` on `session/new`, `session/resume` or `session/load` today (`acp-agents.ts` 411, 415, 429).
- `usage_update._meta["_claude/rateLimit"].unifiedWindows` has `five_hour` and `seven_day`, each with `utilization` 0 to 1 and `resetsAt` in Unix seconds.

## Behavior

### The report

1. The provider sets `_meta.claudeCode.emitRawSDKMessages: [{ type: 'assistant' }, { type: 'system', subtype: 'session_state_changed' }, { type: 'conversation_reset' }]` on `session/new`, `session/resume` and `session/load`.
2. The provider keeps Claude Code's state from `session_state_changed`: `idle`, `running` or `requires_action`. It is `idle` until the first other state. Each change of this state is a port update `claude-state`. The store keeps it per session and puts it in the snapshot as `agentIdle`.
3. `AgentProcess.report('usage')` goes out only when all of these are true. The provider checks them in this order. Else it returns `busy` at once, or `untitled` for the last one.
   - Claude Code's state is `idle`.
   - Aether has no turn running and no card open (`docs/architecture.md`, "busy" rule).
   - No other report runs.
   - The process is title-locked (rule 10b). Else `report` returns `untitled`. See "The title lock".
4. The provider sends the prompt `/usage` and marks the process as "in a report" until the prompt response comes.
5. While in a report, the provider drops `agent_message_chunk`, `agent_thought_chunk`, `tool_call`, `tool_call_update` and `plan`. It still emits every other update: `commands`, `mode`, `model`, `usage`, `limits`.
6. The provider reads `_claude/sdkMessage` whose `message.local_command_run` names `/usage` and that has `usage_report`. It keeps only `session_state_changed` (rule 2) and `conversation_reset` (rule 10d). It drops every other raw message at once, in and out of a report.
7. zod validates the twin. The report is `{ limits: Limit[] | null; tokens: { input, cacheRead, cacheWrite, output } }`. Tokens are the sums over all models.
8. A `Limit` is `{ kind, label, percent, resetsAt, severity }`:
   - `session` gets the label "Current session";
   - `weekly_all` gets "This week";
   - `weekly_scoped` gets the `display_name` of its model or surface;
   - another kind keeps the server order and uses its display name, else the kind.
9. `resetsAt` is null when `resets_at` is null. The row then shows no reset text.

### The title lock

User decision, 2026-11-28: Aether sends each title back to Claude.

10. The provider sends `session/set_title` with the title of the session at these times:
    - after each start: `session/new`, `session/resume`, `session/load`, and the `session/new` fallback of a failed resume. It sends the saved title only when `title_source` is `agent` or `user`;
    - when Claude sends a title (`session_info_update`) that differs from the last title sent. When `title_source` is `user`, the provider sends Aether's title; else it sends Claude's title. This also covers the adapter's own restart after a plan exit, which makes new title state (`acp-agent.js` 467-473);
    - when the user renames the session while a process runs. The `rename` slice calls the port `setTitle(title)`. A call to `setTitle` sets the source that the provider holds to `user`.
10a. The provider never sends a `prompt` title. Claude still names a new session from its first turn.
10b. The process is title-locked after a successful `session/set_title` response. A report needs the lock (rule 3).
10c. A `session_info_update` that comes while a `session/set_title` waits for its response is the echo, also when the adapter changed its form (`rename.js` 24). The provider emits no port update for an echo and sends nothing again.
10d. A raw message `conversation_reset` removes the lock, because the adapter resets its titles on it (`acp-agent.js` 5390). Its sources are `/clear` and its aliases, a plan exit and a new session (`sdk.d.ts` 5722-5730). At the end of that turn, the provider sends the title again, but only when a title went out before in this process.
10f. At a start, the provider sends `session/set_title` before `ready` resolves. A failure of it never fails `ready`. After 5 seconds with no response, `ready` resolves, and rule 10e applies. `setTitle` waits for `ready`, so a rename during a start is not overwritten by the old title.
10e. A failed `session/set_title`, or an agent without the capability `sessionCapabilities.title`, keeps the lock off. No notice shows. Reports return `untitled`; all else works.
11. Hot item: this stores the title in Claude's own session data (`customTitle`). Claude then never generates a title over it, also in Claude Code outside Aether. Hard to revert.
11a. Accepted gap: a new session gets its first report after Claude's first title, at the end of its first turn. Its ring follows `usage_update` before that.
11b. Accepted gap: when Claude cannot generate a title, it publishes the raw first prompt (`session-titles.js` 213-215). The lock keeps that title. Today the next prompt tries again. The user can rename the session.

### Failure rules

12. Time limit: 10 seconds from the prompt. Then the provider sends `session/cancel`, and the report fails with `no-answer`. The text of that turn stays dropped.
13. A twin that zod refuses: the report fails with `invalid`.
14. A user prompt during a report waits in the provider. It goes out when the report turn ends, by success, failure or cancel.
15. Stop during a report: the provider cancels the report. A waiting user prompt is dropped, and its turn ends as stopped, as m1-chat does for Stop.
16. Close or crash during a report: the report fails with `closed`. A waiting prompt fails as a turn fails today.
16a. `session/cancel` with no answer within 5 seconds: the provider treats the process as broken. The report fails with `closed`, a waiting prompt fails, and the process closes as after a crash.
16b. At the end of a report, the provider sends what waits in this order: first a waiting `configure` of S5 (model, then effort), then a waiting user prompt.
17. A report counts as busy for the release (`processes.store.ts` `retire`) and for the idle limit of decision 0006.

### Limits from each turn

18. The provider translates `_claude/rateLimit.unifiedWindows` of each `usage_update` into the update `limits` with the rows `session` and `weekly_all`. `percent` is `round(utilization × 100)`.

### Store, query and event

19. The store keeps the plan rows per provider account. A full report replaces all rows. A `limits` update from a turn replaces only the `session` and `weekly_all` rows.
20. The store keeps the tokens per session. Only a `usage` report sets them.
21. The store keeps the report state per session: `idle`, `running`, `failed`.
22. `sessions.refresh-usage { sessionId, kind: 'usage' }`:
    - agent idle: the main process calls `report('usage')`;
    - `busy` or `untitled`: it does nothing and returns that answer;
    - no process: it returns `no-agent`.
23. The renderer calls `refresh-usage` when the menu opens. While the menu is open and the last answer was `busy`, it calls again each time `agentIdle` changes to true. The main process keeps no menu state.
24. The query `sessions.get-usage` returns the snapshot and its revision. It adds `plan: { rows, at } | null`, `tokens: { …, at } | null` and `state`.
25. `sessions.usage-changed` carries the change and the revision, as `docs/architecture.md` "State" says. The revision counts per session from 1 in memory. When the renderer sees a gap, it loads a new snapshot.
26. A change of the plan rows of an account sends one event for each session of that account that has a process.

### The menu

27. The menu shows, from the top: the plan section, the tokens row, the context row of S1.
28. A plan row: the label, the reset text, a bar and "<n>% used". The bar is `--fill`. `severity` `warning` or `critical` makes it `--danger` (open choice 2).
29. Reset text, in the local time zone of the PC, 24-hour clock:
    - today: "Resets at 03:50";
    - within 7 days: "Resets Monday, 18:00";
    - later: "Resets 6 Dec, 18:00".
30. The tokens row: "↑ <input + cacheRead + cacheWrite> (<cacheRead> cached)" and "↓ <output>", with compact numbers ("177.1K", "1.2M").
31. Only one menu above the composer shows at a time. The usage menu closes the slash menu and the file menu of M2. Typing `/` or `@` closes the usage menu.

## Screens

Mockup `s2-plan-and-tokens.mockup.html`:

1. Filled: three plan rows, tokens, context.
2. A refresh runs: the last values and a spinner beside "Plan".
3. Agent busy at open: the last values and "Updated 14:05".
4. No plan data: "Plan usage is not available for this account."
5. Failed: the last values and "Could not update. Claude did not answer."
6. No values yet and no agent: "Shows when Claude Code runs."

- Plan rows follow the reference image 3: label in `--text`, reset text in `--muted` below it, bar at the right, "<n>% used" at the far right.
- Section titles ("Plan", "Tokens", "Context") in `--muted`, 12 px, as in the reference image 1.
- A 1 px `--line` divider between the sections.

## Data

- No table, no column, no migration, no saved format.
- The plan rows and the tokens live in memory. They are lost at quit.
- Changed IPC formats: the query result and the event get the fields above. New command `sessions.refresh-usage`.
- Hot item: a new option of the agent session (`emitRawSDKMessages`). See open choice 3.
- Hot item: Aether writes the title into Claude's session data (rule 11).

## Interfaces

- Port: `AgentStartInput` gets the optional `title?: { text: string; source: 'agent' | 'user' }`. Optional, so the locked literal of `tests/architecture/m1-chat-s10-title-agent.test.ts:136` still compiles. The start caller fills it: `send-message.handler.ts` today, `agent-start.ts` after M2 S2.
- Port: `AgentProcess.setTitle(title: string): Promise<Result<void, 'unsupported' | 'failed'>>`.
- Port: `AgentProcess.report(kind: 'usage' | 'context'): Promise<Result<UsageReport | ContextReport, 'no-answer' | 'invalid' | 'busy' | 'untitled' | 'closed' | 'stopped'>>`. S2 builds `usage`; S3 adds `context`. The update kind `limits`.
- Provider: the `_meta` of the session start; the Claude Code state; the report flag; the prompt wait; the raw-message filter; `src/providers/acp/usage-report.ts` (new: zod schemas and labels).
- Store: `setLimits(accountId, rows, mode: 'all' | 'turn')`, `setTokens`, `setState`, the revision.
- Command slice `sessions.refresh-usage` (`src/features/sessions/refresh-usage/`): input `{ sessionId, kind: 'usage' | 'context' }`. Result `ok`, `busy`, `untitled` or `no-agent`.
- `processes.store.ts`: `retire` and the idle limit count a report as busy.
- `send-message.handler.ts` needs no change: the provider holds the prompt.
- `rename.handler.ts`: calls `setTitle` of a running process after it saves the title.
- Renderer: `UsageMenu.tsx` gets the plan section and the tokens row; `usage-view.ts` gets the reset text and the number format; the composer closes one menu when the other opens.
- `docs/architecture.md`: the builder adds the report, the raw messages and the hidden local commands to "Agents".

## Terms

- UI: "Plan", "Current session", "This week", "Tokens", "cached", "% used", "Resets at …", "Updated …", "Plan usage is not available for this account.", "Claude reports no plan limits.", "Could not update. Claude did not answer.", "Shows when Claude Code runs.".
- Code: `report`, in a report, `Limit`, `limits`, plan rows, `refresh-usage`, Claude Code state.

## Error and empty states

| Case | Plan section | Tokens row |
|---|---|---|
| No values, agent idle | Spinner, then the rows | Spinner, then the totals |
| No values, no agent | "Shows when Claude Code runs." | Hidden |
| `rate_limits` null | "Plan usage is not available for this account." | The totals |
| `limits` empty | "Claude reports no plan limits." | The totals |
| `no-answer`, `invalid`, `closed` | The last rows and "Could not update. Claude did not answer." | The last totals |
| `busy` at open | The last rows and "Updated <time>" | The last totals |
| `untitled` | The last rows of the account, or "Shows after Claude answers." | The last totals, or hidden |

## Checks

| Check | Given | When | Then | Test |
| --- | --- | --- | --- | --- |
| C5 to C10, C15 | Brief | | | Acceptance; C5 also live |
| S2-1 | The provider | A `/usage` report with Markdown chunks, `available_commands_update` and the twin | One report; no chunk reaches the port; the `commands` update does. | Unit (provider) |
| S2-2 | The provider | `_claude/sdkMessage` with a normal assistant message | Dropped; no update. | Unit (provider) |
| S2-3 | The provider | A twin without `rate_limits.limits`; a twin whose `percent` is a string | `limits: null` with the tokens; `invalid`. | Unit (provider) |
| S2-4 | The provider | Claude Code state `running` and no Aether turn | `report` returns `busy`; no prompt. | Unit (provider) |
| S2-5 | The provider | No twin for 10 seconds | `session/cancel`, then `no-answer`. A waiting user prompt goes out after it. | Unit (provider, fake timers) |
| S2-6 | The provider | Stop during a report with a waiting prompt | The report fails `stopped`; the prompt is dropped; the turn ends as stopped. | Unit (provider) |
| S2-7 | The provider | A session with `title_source` `prompt` | No `session/set_title` at the start; `report` returns `untitled`. After a `session_info_update` title, the provider sends `session/set_title` with it once; then `report` sends `/usage`. | Unit (provider) |
| S2-17 | The provider | A start with `title_source` `agent`: a normal resume; a failed resume that falls back to `session/new` | Each sends `session/set_title` with the saved title before any report. | Unit (provider) |
| S2-21 | The provider | A start with a slow `session/set_title`; a rename during the start | `ready` resolves after the response. The rename title goes out after it. | Unit (provider) |
| S2-22 | The provider | A `session_info_update` during a `set_title` with a changed form of the title | No port update; no second `set_title`. | Unit (provider) |
| S2-18 | The provider | A locked process; a raw `conversation_reset` message | `report` returns `busy` during the turn, then `untitled` until the `set_title` response. Then `report` works again. | Unit (provider) |
| S2-23 | The provider | A start whose `session/set_title` never answers | `ready` resolves after 5 seconds; `report` returns `untitled`. | Unit (provider, fake timers) |
| S2-24 | The provider | A start with source `agent`, then `setTitle`, then a different Claude title | The provider sends Aether's title, not Claude's. | Unit (provider) |
| S2-19 | The provider | `session/set_title` fails; an agent without `sessionCapabilities.title` | `report` returns `untitled`; no notice; prompts work. | Unit (provider) |
| S2-20 | `rename` with a running process | The user renames the session | The port `setTitle` gets the new title. | Unit |
| S2-8 | The store | Full rows, then a turn update with `session` 50 | `session` 50, `weekly_all` from the turn, the Fable row kept. | Unit |
| S2-9 | `usage-view` | A fixed clock (2026-11-28 01:00), time zone UTC−3, locale `en`: a reset today, in 3 days, in 9 days, and null | "Resets at 03:50", "Resets Monday, 18:00", "Resets 6 Dec, 18:00", no text. | Unit (fixed clock and zone) |
| S2-10 | The session start | `session/new` and `session/resume` | Each has the `_meta` of rule 1. | Unit (provider) |
| S2-11 | `Processes` | A report runs at the release time | The process is not released. | Unit |
| S2-12 | The menu open | The user types `/`; then the slash menu is open and the user presses Ctrl+Shift+U | The usage menu closes and the slash menu opens; then the slash menu closes and the usage menu opens. | Unit (renderer) |
| S2-13 | The provider | A report ends with a waiting effort change and a waiting prompt | `set_config_option` goes out before the prompt. | Unit (provider) |
| S2-14 | The provider | `session/cancel` gets no answer in 5 seconds | The report fails `closed`; the process closes. | Unit (provider, fake timers) |
| S2-15 | The menu open, last answer `busy` | `agentIdle` changes to true | The renderer calls `refresh-usage` again. | Unit (renderer) |
| S2-16 | Two sessions of one account, both with a process | A full report in one | Both get `usage-changed` with the new rows. | Unit |

## Files and dependencies

- `src/building-blocks/agent.port.ts`, `send-message.handler.ts` today, `agent-start.ts` after M2 S2
- `src/providers/acp/acp-agents.ts` and its test, `usage-report.ts` (new)
- `src/features/sessions/usage.store.ts`, `get-usage/`, `refresh-usage/` (new), `record-agent-update/`, `rename/`, `processes.store.ts`
- `src/app/contracts.ts`, `src/app/main/composition.ts`
- `src/renderer/src/usage-view.ts`, `useUsage.ts`, `components/UsageMenu.tsx`, `ReplyComposer.tsx`
- `docs/architecture.md`
- `tests/acceptance/m3-ai-usage/s2/` (new), `tests/simulated-agent/` (test author only)

## Open choices

1. **When the plan refreshes.** A (recommended): when the menu opens, once more at a turn end while it is open, plus the 5-hour and weekly values of each turn. B: also every 5 minutes while a window is open. Impact: fresher Fable value, more hidden prompts. Easy to revert.
2. **Bar color from `severity`.** A (recommended): `--danger` for `warning` and `critical`. Impact: Claude decides the alarm. B: always `--fill`. Easy to revert.
3. **Raw messages.** Hot item. A (recommended): the filter of rule 1; drop all but the twin, the state and `conversation_reset`. Impact: each assistant message travels twice on the local pipe. B: parse the Markdown answer. Impact: no extra traffic, but the text changes with Claude Code, and no Claude Code state. Hard to revert after S3 builds on it.
4. **A prompt during a report.** A (recommended): the provider holds it until the report ends (about 1 second, at most 10). B: cancel the report. Impact: the menu shows "Could not update".
5. **The title lock.** Decided by the user, 2026-11-28, after design review run 3: Aether sends each title back to Claude (rules 10 to 11a).
