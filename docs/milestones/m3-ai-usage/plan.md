# Milestone m3-ai-usage: design and plan

State: ready

Status: approved by the user, 2026-11-28, after design review runs 1 to 5 (each FAIL, all findings fixed).

Brief: `brief.md` in this folder.

## Precondition

- M2 S1 (slash menu and the editor with inline tokens) is merged into `milestone/m2-slash-menu`.
- The coordinator then creates `milestone/m3-ai-usage` from the tip of `milestone/m2-slash-menu`. User decision, 2026-11-28.
- The M3 milestone PR to `main` opens only after the user merges M2 to `main`.

## Architecture change

The baseline in `docs/architecture.md` stays. This milestone adds these items. The builder of each story updates `docs/architecture.md` for its items.

- The agent port gets the update `usage`: `{ used, size, model }`, from `usage_update`.
- The agent port gets the update `limits`: rows `{ kind, label, percent, resetsAt, severity }`, from `_claude/rateLimit` of each turn (5-hour and weekly rows only) and from the `/usage` report (all rows).
- The port gets `AgentProcess.report(kind)`, `kind` `'context'` or `'usage'`. `providers/acp` sends the local command `/context` or `/usage` as a report:
  - It sets `_meta.claudeCode.emitRawSDKMessages: [{ type: 'assistant' }, { type: 'system', subtype: 'session_state_changed' }, { type: 'conversation_reset' }]` on `session/new`, `session/resume` and `session/load`. Aether sends no `_meta` there today.
  - A report goes out only when Claude Code reports `idle`, Aether has no turn and no open card, and no report runs. Else it returns `busy`.
  - During a report, the provider drops text, thought, tool and plan updates. It emits all other updates.
  - It matches the twin by `local_command_run` and validates it with zod.
  - Time limit 10 seconds, then `session/cancel`. A user prompt waits for the report. Stop cancels both. Close fails both.
  - The title lock: the provider sends `session/set_title` after each start, after each title from Claude, and after each rename. A report needs the lock. Hot item: the title goes into Claude's session data (user decision, 2026-11-28).
  - The update `claude-state` carries Claude Code's state; the renderer asks again when it becomes idle.
- `processes.store.ts` counts a report as busy for the release and the idle limit.
- New store `usage.store.ts` in `features/sessions`, in memory, with a revision per session:
  - per session: the last `usage`, the last context report, the token totals, the report state;
  - per provider account: the plan rows.
- New query `sessions.get-usage` (snapshot and revision), new command `sessions.refresh-usage` (`ok`, `busy`, `no-agent`), new event `sessions.usage-changed` (change and revision).
- The main process keeps no menu state. The renderer asks again once at a turn end while the menu is open.
- After an agent start for a session with a message (M2 S2), a callback from the composition root asks for a `context` report. No use case calls another.
- The model and the effort can change in a running session:
  - `set-model` no longer refuses a started session;
  - new command `sessions.set-effort`;
  - the port gets one `configure({ mode?, model?, effort? })` and the update `options`; the effort list comes from each `set_config_option` response;
  - `applySettings` applies the saved effort after the model at each start and resume; a refused effort never stops a start;
  - decision 0016 records the change; locked m1 model tests change with the user's approval.
- Saved data (hot item): migration 007 adds `sessions.effort TEXT NULL`. `MODELS` loses the row `default`; an old `default` session saves the model Claude reports at its next start.
- The dock status line uses `AgentOrb` (`thinking-orbs` 0.3.2) with a pure `orbState`.
- Both composers wrap their box in `ComposerBeam` (`border-beam` 1.4.1), active while the editor has the focus.
- The renderer gets `UsageRing`, `UsageMenu`, `ContextDetails`, `EffortMenu` and `useUsage.ts`. One menu above the composer at a time.
- Ctrl+Shift+U toggles the usage menu when the reply composer shows.
- "Compact conversation" sends the command `compact` with an empty text. The `send-message` contract allows an empty text with a command.
- The simulated agent gets these scenarios: `usage_update` with and without `_claude/rateLimit`; `session_state_changed`; answers to `/usage` and `/context` with twins, Markdown and a late title; a twin that zod refuses; a smaller `used` after `/compact`; config options with `effort` and `config_option_update` after a model change; the agent capability `sessionCapabilities.title`, a `session/set_title` handler whose echoed `session_info_update` comes before its response (the locked S10-7 test needs that order); settings for a refused `set_title`, the capability off, a slow `set_title` and an echo in a changed form; a `conversation_reset` raw message; a start that holds each tool until the test sees the orb state, with tools that ask no permission.

## Stories

The order follows the dependencies. S1 is the walking skeleton. After S1, the coordinator sends a demo and continues.

| Story | Behavior a person can see | Checks | Depends on |
|---|---|---|---|
| S1 Usage ring and menu | After the first message, the ring shows left of Send and fills with the context use. A click or Ctrl+Shift+U opens the menu with the context row. | C1, C2, C3, C4 | M2 S1 merged |
| S2 Plan and tokens | The menu shows the plan rows and the tokens of the session, from a `/usage` report and from each turn. | C5, C6, C7, C8, C9, C10, C15 | S1 |
| S3 Context details | The context row expands into the details per category, from a `/context` report. After a restart, the ring fills when the session opens. | C11, C12 | S2, M2 S2 merged |
| S4 Compact conversation | The menu action sends `/compact` with the command tag. It is disabled while a turn runs. | C13, C14 | S1 |
| S5 Model and effort at any time | The model menu has an Effort submenu. Model and effort change at any time. No "Default" model. | C16, C17, C18, C19, C20, C21 | M2 S1 merged; M1 S11 (migration 006) |
| S6 Thinking orb | The dock line shows an orb that follows the activity of the agent. | C22, C23, C24 | None in M3 |
| S7 Composer border beam | A beam travels one time around the composer border when the user clicks into it. | C25, C26, C27 | M2 S1 merged; S1 (S7-6 uses the usage menu) |

- S1, S2 and S3 run one after the other. S2 builds the report that S3 reuses.
- S4 needs only S1. It can run beside S2 or S3. It touches `UsageMenu.tsx`, so its builder syncs before the PR.
- S5 and S6 need none of S1 to S4. They can run beside S1. S7 builds after S1. S6 and S7 each add one library to `package.json`, so they merge one after the other.
- S5 needs none of S1 to S4. It can run beside S1. It touches `acp-agents.ts` (start settings) and the composers, so its builder syncs before the PR. If M2 S3 is not merged yet, S5 adds `configure` itself and M2 S3 extends it.
- M2 S2 to S4 change `acp-agents.ts`, `agent-start.ts`, `ReplyComposer.tsx` and `SessionComposer.tsx`. The coordinator syncs `milestone/m2-slash-menu` before each story builds.
- Story specs and mockups: `stories/` in this folder.

## Check coverage

| Check | Story |
|---|---|
| C1, C2, C3, C4 | S1 |
| C5, C6, C7, C8, C9, C10, C15 | S2 |
| C11, C12 | S3 |
| C13, C14 | S4 |
| C16, C17, C18, C19, C20, C21 | S5 |
| C22, C23, C24 | S6 |
| C25, C26, C27 | S7 |

## Live checks (step 7)

The validator runs C2, C5, C11, C12, C13, C17 and C19 with real Claude. Decision 0011: these checks use the subscription of the user. `/usage` and `/context` call no large model. C13 compacts a short session.

## Design review

- Run 1 (2026-11-28, reviewer, Opus, no advisor): FAIL, 5 serious and 8 minor findings. All are fixed in the brief, this plan and the specs:
  1. A report can change the title: the title guard (S2 rule 10), an accepted gap for the small title call.
  2. Hidden output of Claude Code's own cycles: reports wait for `session_state_changed: idle` (S2 rule 3).
  3. Queue failure rules and the release: S2 rules 12 to 17.
  4. Categories have no `id` or `color`: colors by `kind` and order (S3 rule 7).
  5. No revision on the event: S1 rule 5, S2 rule 25.
  6. The drop list: text, thought, tool and plan only (S2 rule 5).
  7. Two windows: the ring uses the report only before the first `usage` (S3 rule 3).
  8. A use case calls another: callbacks from the composition root (S3 rule 9).
  9. Decision 0015 and `architecture.md`: constraint and tasks updated.
  10. `_meta` and `is_loaded` facts corrected.
  11. States without a check: new checks S1-8, S2-9, S2-12, S4-2; empty `limits` and null `resets_at` specified.
  12. The empty-text contract: S4 interfaces and S4-3.
  13. Menu state in main and overlapping menus: S2 rules 23 and 31.
- S5 was added after run 1. Run 2 (2026-11-28): FAIL, 8 serious and 10 minor findings. Fixes:
  1. Title guard did not work: replaced by the title rule (S2 rules 3, 10, 11).
  2. Refresh race at turn end: the renderer asks again when Claude Code becomes idle (S2 rule 23).
  3. No `config_option_update` for Aether's own switch: the list comes from the response (S5 rule 11).
  4. A refused effort stopped the start: never fatal (S5 rule 14); no fallback list (S5 rule 6).
  5. Claude's `default` model is real: no rewrite; save the model Claude reports (S5 rule 19, user answer).
  6. Decisions without a record: decision 0016 (S5).
  7. Locked m1 tests: listed in S5; the user approved the change.
  8. Preselection: keeps the model of the last session (S5 rule 18).
  9 to 18. Minor: import, effort `default`, session-only effort, one `configure`, the New session page, `requires_action`, `set_mode`, new checks, queue order and a silent cancel, migration base.
- S6 and S7 were added after run 2. Run 3 (2026-11-28): FAIL, 5 serious and 13 minor findings. Stop rule 1 applied: the title item failed for the third time. The user decided:
  1. Title: Aether sends each title back to Claude with `session/set_title` (S2 rules 10 to 11a). Hot item.
  2. All locked m1 tests that S5 changes are approved (S5, "Decision record and locked tests").
  3. Design review run 4 is approved; the budget goes to 46 agent runs.
- Other run-3 fixes: the `default` model maps to a `MODELS` ID by name (S5 rules 19, 19a); the orb has `data-state` and the tests do not sleep (S6 rule 6a); the beam `duration` is in seconds (S7 rule 3); the minor findings in S5 to S7.
- Run 4 (2026-11-28): FAIL, 6 serious and 10 minor findings, all on how the decisions are built. Stop rule 1 applied again for the title item. Fixes:
  1. Title input at the start: optional `title` on `AgentStartInput` (S2 Interfaces).
  2. Start order: `set_title` before `ready` (S2 rule 10f).
  3. Resets: the raw message `conversation_reset`, not the prompt text (S2 rules 1, 10d); a resend after any changed Claude title (rule 10).
  4. The simulated agent gets `set_title` (plan, "Architecture change").
  5. Fewer locked m1 tests: `create` keeps any model ID; the reported model comes in `Started`; no update for an echo; no effort shows the model only (S5 rules 7, 19, 20).
  6. One lap: `active` goes false 500 ms before the lap ends, for the fade-out (S7 rule 3).
  7 to 16. Minor: beam layers and clipping, the echo form, the frozen summary title, a `user` title, the pending pick, the option names, the M2 S3 signature, card before tool, S7 after S1, status lines.

## Open choices

Each spec lists its open choices with a recommendation.

## Todo list

- [x] User approves the brief and this plan (2026-11-28).
- [x] Step 2: specs and mockups for S1 to S4 in `stories/`.
- [x] Step 2: design review run 1 (FAIL, 2026-11-28). Specs revised.
- [x] Step 2: spec and mockup for S5.
- [x] Step 2: design review run 2 (FAIL, 2026-11-28). Specs revised; the user answered two hot items.
- [x] Step 2: specs and mockups for S6 and S7.
- [x] Step 2: design review run 3 (FAIL, 2026-11-28). Stop rule 1; the user decided the title lock, the locked tests and run 4.
- [x] Step 2: design review run 4 (FAIL, 2026-11-28). Fixes in the specs. Stop rule 1: the user approved a narrow run 5 on these fixes (2026-11-28).
- [x] Step 2: design review run 5 (FAIL, 2026-11-28, 2 serious and 12 minor findings). Fixes in the specs: the order of the report conditions (S2 rule 3, S2-18), the model from the last start response (S5 rule 19, S5-15), and the minor findings.
- [x] User approves the design review (2026-11-28), with the recommended open choices and accepted gap 11b.
- [ ] M2 S1 merges into `milestone/m2-slash-menu`.
- [ ] Coordinator reads the files and lists what it cannot answer. User answers.
- [ ] Coordinator creates `milestone/m3-ai-usage` from `milestone/m2-slash-menu`.
- [ ] S1 Usage ring and menu; S5 and S6 beside it.
- [ ] S7 Composer border beam, after S1.
- [ ] Demo of the walking skeleton to the user, after the S1 merge.
- [ ] S2 Plan and tokens.
- [ ] S3 Context details (after M2 S2 merges and syncs).
- [ ] S4 Compact conversation.
- [ ] Sync `milestone/m2-slash-menu` after each M2 merge.
- [ ] Step 7: milestone validation, with the live checks.
- [ ] User merges M2 to `main`. Then the M3 milestone PR opens.
- [ ] Step 8: user acceptance.
- [ ] Step 9: retrospective.
