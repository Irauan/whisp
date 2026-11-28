# S5 Model and effort at any time: story spec

Status: approved by the user, 2026-11-28, after design review runs 1 to 5 (each FAIL, all findings fixed).

- Milestone: m3-ai-usage.
- Checks: C16, C17, C18, C19, C20, C21.
- Mockup: `s5-model-and-effort.mockup.html`, states 1 to 5.
- Depends on: M2 S1 merged and synced (it rewrites `ReplyComposer.tsx`), and M1 S11 in the base (migration 006; `orderMigrations` refuses a gap). It does not need S1 to S4, so it can run beside them. If M2 S3 is merged, S5 extends its `configure`; else S5 adds `configure` and M2 S3 extends it.
- Rule 6 (the draft list) and S5-12 need the draft agent of M2 S3. If M2 S3 is not merged when S5 builds, they move to the first M3 story after the M2 S3 merge; the coordinator records it.

## User decisions (2026-11-28)

- Add an Effort menu like Claude Code, in this milestone.
- "Medium" carries the tag "Recommended". The user checked that Claude recommends Medium for every model.
- The effort can change at any time.
- The model can change at any time: "Claude can change the model any time, why can't we?" This replaces the m1 answer "Model button: works in a draft, disabled after the first message".
- The user approves the change of the locked m1 tests that this needs (design review run 2, and the full list of run 3).
- Remove the row "Default" from the model menu. An old session with the model `default` keeps it until its next start; Aether then saves the model that Claude reports (answer after design review run 2).
- Ultracode and Fast mode are not in M3.

## Facts from the adapter

`claude-agent-acp` 0.112.0, live probe of 2026-11-28, checked by design review run 2:

- `session/new` and `session/resume` return the config option `effort` (category `thought_level`) with `currentValue` and the options `default`, then the levels of the current model (`supportedEffortLevels`), with Claude's names. A model without effort support has no `effort` option.
- `default` means "use the effort of Claude's settings" (`settingsEffortForModel`). Claude does not say which level that is.
- The adapter marks `medium` as recommended for AIR clients only (`acp-agent.js` 8355, 8378). Aether is not an AIR client, so Aether shows a static tag (user decision).
- The model option names each model by `name` (for example "Opus 5.5") with an alias `value` (`opus`). The `default` option has the name "Default (recommended)" and the target model in `description` ("Opus 5.5") (`session-model.js` 240-247, probe).
- A resumed `default` session maps back to the `default` row (`session-model.js` 194-200). For a client that is not AIR, `currentValue` stays `default`.
- `session/set_config_option` with `model` or `effort` works on a running session (`acp-agent.js` 6100-6150). Its response carries the new config options, with the effort list of the new model. A `config_option_update` comes only for a switch that Aether did not ask for, such as a typed `/model` (`updateConfigOption`, 7430-7441).
- After a model switch, the effort of Claude can be `default` (`session-effort.js` 124-129).
- An effort set over ACP lasts only for the process (`acp-agent.js` 7577-7585). So Aether applies the saved effort at each start and resume.
- `set_config_option` refuses a level that the model does not list (`session-config-options.js` 211-212), and an `effort` on a model with no effort option ("Unknown config option", `acp-agent.js` 6122-6125).
- Claude's `default` model is a real choice: Claude takes the model from `ANTHROPIC_MODEL`, then the `settings.model` of the profile, then the resumed model (`session-model.js` 618-636).
- The mode uses `session/set_mode`, not `set_config_option` (`acp-agents.ts` 441).

## Behavior

### Effort menu

1. The model menu gets the item "Effort", with the current level at the right and a chevron, like the reference image 6. It opens a submenu at the side.
2. The submenu starts with one muted line: "More effort gives fuller answers, but takes longer and uses your limits faster."
3. Then one row for each level that Claude lists for the current model, low to high: "Low", "Medium", "High", "Extra" (`xhigh`), "Max". "Medium" has the tag "Recommended". The current level has a check mark.
3a. The current level is, in this order: a pick that waits to go out (C18); else Claude's `currentValue` of the running process; else the saved effort. Example: with no saved effort, Claude can report `high` from its settings; then "High" has the check mark.
4. Aether hides Claude's `default` row. When the current level is `default` or not set, no row has a check mark, and the item shows "Default". Accepted: after a pick, the user cannot go back to the effort of Claude's settings.
5. A model with no `effort` option: the item is disabled, with the tooltip "This model has no effort levels."
6. Without a process, the submenu shows the last list that Claude sent for the same Claude account and model, kept in memory. With no list, the item is disabled, with the tooltip "Effort levels show when Claude Code runs." On the "New session" page, the draft agent of M2 S3 gives the list.
7. The model button shows "<model> · <effort>", for example "Sonnet 5.5 · High". When the current level is `default`, null, or the model has no `effort` option, it shows the model only. So the m1 tests, whose simulated agent lists no effort, keep the label "Opus 5.5".

### Apply a change

8. A pick of a model or an effort saves it on the session and closes the menus.
   - Ready process, Claude Code idle, no report: Aether sends `set_config_option` at once.
   - A turn or a report runs: Aether sends it when it ends, before any waiting prompt (S2 rule 16b).
   - No process: the next start applies it.
9. A draft on the "New session" page keeps the effort with its other settings. `sessions.create` takes an optional `effort`. The draft `configure` applies it at Send.
10. At each start and resume, `applySettings` applies the mode (`set_mode`), the model, then the saved effort. It skips the effort when the model has no `effort` option, and then adds no notice.
11. After a model change, Aether reads the effort list and the current effort from the response. If the saved effort is not in the list, Aether saves Claude's current value, or null when it is `default`.
12. A `config_option_update` for a switch that Aether did not ask for (a typed `/model`) updates the model, the effort and the list the same way.

### Refusals

13. A refused model at a start stops the start, as today (decision 0012).
14. A refused effort never stops a start or a session. Aether saves null as the effort, keeps the process, and adds the notice "Claude Code did not accept the effort "<level>". It uses Claude's default." to the transcript.
15. A refused model in a running session keeps the old model and the process. The notice says "Claude Code did not accept the model "<model>"."
16. One port call for all three: `configure({ mode?, model?, effort? })`. A refused mode or model during the start of a draft closes the draft process, as M2 S3 says. A refused effort never closes a process.

### Model list

17. `MODELS` in `src/shared/model.ts` loses the row `default`. The menu lists Fable 5.2, Opus 5.5, Sonnet 5.5 and Haiku 5.5.
18. A new session preselects the model of the last session of the profile, as m1 S8 does (`SessionComposer.tsx` 74-77). If that model is `default` or unknown, it preselects Opus 5.5.
19. A session saved with the model `default` keeps it until its next start. The start sends no model, as today. The provider returns the reported model options in `Started`, not as a port update, so the start sends no extra update. `Started.options` are the options of the last response of the start, after the model and effort calls of `applySettings`; never those of the `session/new` response alone. When the process is ready, the start caller (`send-message.handler.ts` today, `agent-start.ts` after M2 S2) saves the reported model as an ID of `MODELS`:
    - if the reported `value` is already an ID of `MODELS`, it keeps it (the simulated agent reports `claude-opus-5-5`);
    - else it finds the reported option in the list and takes its `name`; for the `default` option it takes its `description`;
    - it saves the `MODELS` ID whose label is that text ("Opus 5.5" gives `claude-opus-5-5`);
    - with no match, it keeps the saved model.
    The label of `default` before that start is "Claude default".
19a. The same mapping (`modelIdOf` in `src/shared/model.ts`, pure) applies to every model that Claude reports: at a start (the start caller), after `configure` (`set-model`), and after a `config_option_update` (`record-agent-update`). A model with no `MODELS` row keeps the ID that Claude reports. Its label is the option `name`, kept in memory in the session snapshot (`modelLabel`); after a restart, before the next start, it shows the ID.
20. The contracts keep any model ID that Claude reports. `set-model` accepts only an ID of `MODELS`, because the user picks from the menu. `create` keeps accepting any ID, as today, so the locked m1 tests that create with `default` keep their meaning. The refusal fallback of m1 and a typed `/model` can still save another ID (`record-agent-update.handler.ts` 53-56).
21. The import of old profiles (`old-profile.ts`) keeps `default`. Rule 19 replaces it at the first start.

### Transcript

22. A model change shows one muted line: "Model changed to Sonnet 5.5". An effort change shows nothing.
23. The ring of S1 follows the next `usage_update`. A new model can have another window size.

## Screens

Mockup `s5-model-and-effort.mockup.html`:

1. The model menu with the item "Effort  Medium ›", and no "Default" row.
2. The Effort submenu open, Medium checked and tagged.
3. A model with three levels.
4. A model without effort: the item disabled, with the tooltip.
5. The running session: the model button "Sonnet 5.5 · High", enabled, and the transcript line after a change.

- The submenu uses `Menu.tsx`, at the right of the model menu, like the reference image 6.
- The tag "Recommended" uses the style of the tag "Coming soon" of `ModelMenu.tsx`.

## Data

- Hot item: migration `007-session-effort.sql` adds `sessions.effort TEXT NULL`. Null means no effort set. Values: `low`, `medium`, `high`, `xhigh`, `max`. zod validates them in code (pattern 5), not a database check. The builder takes the next free number if M2 adds a migration first.
- No rewrite of saved models. A `default` model changes only by rule 19, one session at a time, to the model that Claude reports.
- The transcript line of rule 22 and the notices of rules 14 and 15 are entries of the existing kind `notice`.

## Decision record and locked tests

- The builder writes decision `0016-model-and-effort-at-any-time.md` from this spec, with the user's approval of 2026-11-28. It replaces:
  - decision 0012 line 55 ("Default" sends nothing) for new sessions, and line 67;
  - the reading of decision 0012 at line 85;
  - the m1 answer "Model button" in `docs/user-preferences.md`.
- The builder updates `docs/architecture.md` lines 243-244: the model and the effort can change during a session.
- Locked tests that change meaning, approved by the user on 2026-11-28 (design review runs 2 and 3). Decision 0016 lists them:
  - `tests/acceptance/m1-chat/s8/model.spec.ts` 55, 88, and 91-112 (the refusal `session-started`). Line 87 and `s5/live-mode.spec.ts` 152, 160, 165 keep their meaning by rule 7;
  - `tests/acceptance/m1-chat/s8/composer.spec.ts` 95 ("Default" in a running session);
  - `tests/acceptance/m1-chat/s7/settings.spec.ts` 98-104 (A12: no model sent; a model now goes out);
  - `tests/acceptance/m1-chat/s7/fixture.ts` 23-28 and 63 (the row `Default: 'default'`);
  - `create` keeps accepting `default` (rule 20), so `s7/refusals.spec.ts` 128 and 136 and the locked unit tests that create with `default` keep their meaning.
  - No port update at `ready` and none for a title echo, so S10-7 (`m1-chat-s10-title-agent.test.ts` 147-150) keeps its meaning.
- Only the test author changes them, with a `Locked-Test-Change` trailer that cites this approval.

## Interfaces

- `set-model` slice: drop the refusal `session-started`. Keep `unknown-session`. Add `invalid-model` for an ID outside `MODELS`. The valid example `{ model: 'default' }` of `set-model.contract.ts` becomes a `MODELS` ID. After the save, call the process through a callback from the composition root, as `turnEnded` does.
- New command slice `sessions.set-effort` (`src/features/sessions/set-effort/`): input `{ sessionId, effort }`. Errors `unknown-session`, `invalid-effort`.
- `sessions.create`: optional `effort`.
- `AgentStartInput`: optional `effort`, so the locked literal of `tests/architecture/m1-chat-s10-title-agent.test.ts:136` still compiles.
- Port: `AgentProcess.configure({ mode?, model?, effort? })` returns the applied values and the effort list. Update `options`: `{ model, models: { value, name, description }[], effort, efforts }`, from a `config_option_update`. `Started` carries the same `options`.
- `configure` takes one object. It wins over the form `configure(mode, model)` of `m2-slash-menu/stories/s3-draft-agent.md:88`, and keeps its error `settings-refused` for a mode or a model. The coordinator updates the M2 S3 spec before either builds.
- Provider: `applySettings` applies the effort after the model; it reads the effort list from each response; rule 14 for a refused effort.
- Store: the last effort list per (provider account, model), in memory.
- `sessions.open` and the session snapshot carry `effort` and `efforts`.
- Renderer: `ModelMenu.tsx` (the Effort item, the label of rule 7), `components/EffortMenu.tsx` (new), `src/shared/model.ts` (the effort labels, no `default` model).

## Terms

- UI: "Effort", "Low", "Medium", "High", "Extra", "Max", "Default", "Recommended", "Claude default", "More effort gives fuller answers, but takes longer and uses your limits faster.", "This model has no effort levels.", "Effort levels show when Claude Code runs.", "Model changed to <model>".
- Code: `effort`, `efforts`, `set-effort`, `configure`.
- Database: `sessions.effort`.

## Error and empty states

| Case | What the user sees |
|---|---|
| No process, no last list | Effort item disabled, with the tooltip of rule 6 |
| Model without effort | Effort item disabled, with the tooltip of rule 5 |
| Effort refused | Effort "Default", and the notice of rule 14 |
| Model refused in a running session | The old model, and the notice of rule 15 |
| Pick during a turn | The check mark moves at once. Claude gets it at the end of the turn. |

## Checks

| Check | Given | When | Then | Test |
| --- | --- | --- | --- | --- |
| C16 to C21 | Brief | | | Acceptance; C17 and C19 also live |
| S5-1 | The provider | `set_config_option` `model` `sonnet` returns efforts `low`, `medium`, `high` and current `default` | `configure` returns these efforts and effort null. | Unit (provider) |
| S5-2 | The provider | A start with mode Auto, model Opus 5.5 and effort `max` saved | `set_mode`, then `set_config_option` `model`, then `effort` `max`. | Unit (provider) |
| S5-3 | `set-effort` | The effort `extreme` | `invalid-effort`; nothing saved. | Unit |
| S5-4 | Migration 007 (the next free number; this base has 001 to 005, M1 S11 adds 006) | A database at the version before it | The column exists; old rows have `effort` null; models are unchanged. | Unit |
| S5-5 | The Effort submenu | The effort `default` | No check mark; the item shows "Default". | Unit (renderer) |
| S5-6 | A saved effort `max`; the next start refuses it | The session opens | The start goes on; the effort is null; the notice of rule 14 shows. | Acceptance |
| S5-7 | A model without an `effort` option | The user opens the model menu | The Effort item is disabled, with the tooltip. | Acceptance |
| S5-8 | No process and no last list | The user opens the model menu | The Effort item is disabled, with the tooltip of rule 6. | Unit (renderer) |
| S5-9 | A session on Sonnet 5.5 with effort `high` | The user looks at the composer | The model button shows "Sonnet 5.5 · High". | Acceptance |
| S5-10 | `set-model`; `create` | The model `default` or an unknown ID | `set-model` refuses with `invalid-model`; `create` accepts it. | Unit |
| S5-11 | A `config_option_update` after a typed `/model haiku` | — | The session saves the new model and its efforts. | Unit (provider and store) |
| S5-13 | `record-agent-update` | Reported options with `currentValue` `default` (description "Opus 5.5"), then `opus` (name "Opus 5.5"), then `claude-fable-5-1` (no `MODELS` row), then `claude-opus-5-5` with the name `claude-opus-5-5` | Saves `claude-opus-5-5`, `claude-opus-5-5`, `claude-fable-5-1` with the label "Fable 5.1", then `claude-opus-5-5` with the label "Opus 5.5". | Unit |
| S5-15 | The provider | A start of a session saved on Sonnet 5.5; `session/new` reports `default` | `Started.options` report `sonnet`; the session keeps `claude-sonnet-5-5`. | Unit (provider) |
| S5-14 | The provider | A start on a model with no `effort` option and a saved effort | No `effort` call and no notice. | Unit (provider) |
| S5-12 | The "New session" page with a draft agent | The user picks High and sends | `create` saves `high`; the draft `configure` applies it before the prompt. | Acceptance |

## Files and dependencies

- `src/database/migrations/007-session-effort.sql` (new), `src/features/sessions/session.ts`, `session.store.ts`
- `src/features/sessions/set-model/`, `set-effort/` (new), `create/`, `open/`, `record-agent-update/`
- `src/building-blocks/agent.port.ts`, `src/providers/acp/acp-agents.ts` and its test
- `src/app/contracts.ts`, `src/app/main/composition.ts`
- `src/renderer/src/components/ModelMenu.tsx`, `EffortMenu.tsx` (new), `ReplyComposer.tsx`, `SessionComposer.tsx`, `src/shared/model.ts`
- `docs/decisions/0016-model-and-effort-at-any-time.md` (new), `docs/architecture.md`, `docs/user-preferences.md`
- `tests/acceptance/m1-chat/s8/model.spec.ts`, `s8/composer.spec.ts`, `s7/settings.spec.ts`, `s7/fixture.ts` (test author only, approved)
- `tests/acceptance/m3-ai-usage/s5/` (new), `tests/simulated-agent/` (test author only)

## Open choices

1. **Save the effort.** Hot item, hard to revert (a migration). A (recommended): a column `sessions.effort`. Impact: a resume keeps the effort, `max` too (pattern 6). B: memory only. Impact: no migration, but after a restart Claude uses its settings.
2. **The `default` effort row.** A (recommended): hide it; the item shows "Default" until the user picks a level. Impact: the list matches the reference image 6, but no way back to the effort of Claude's settings. B: show "Default" as the first row.
3. **A transcript line for a change.** A (recommended): one line for a model change, none for an effort change. B: a line for both. C: none.
4. **A warning on Max.** A (recommended): none. Claude gives no number. B: a static "Uses much more of your limits" tag.
5. **The label of the model button.** A (recommended): "Sonnet 5.5 · High", as Claude Code shows it. B: the model only. Easy to revert.
