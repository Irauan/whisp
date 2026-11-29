# Milestone m1b-next-step: design and plan

Status: S1 approved by the user on 2026-11-28, after design review runs 1 (FAIL) and 2 (PASS). S2 added on 2026-11-28 from the hand test (user: "Image paste should run now like the next step inside m1b"); The user approved S2 on 2026-11-28.

Brief: `brief.md` in this folder.

## Precondition

- The coordinator creates `milestone/m1b-next-step` from `main` (`a2b4fed`).
- The docs of this milestone (brief, plan, spec, mockup, decision 0018) reach the milestone branch by a docs PR from `docs/decision-card-spec` into `milestone/m1b-next-step`, after the user approves. The test author reads them there.
- The milestone PR to `main` opens after step 7. The user merges it before `milestone/m2-slash-menu` (user, 2026-11-28).
- After the merge, the M2 coordinator syncs `main` into `milestone/m2-slash-menu`. M3 takes it from the M2 tip.

## Architecture change

- `providers/acp` serves the MCP server `aether` over the ACP connection (MCP over ACP, `McpOverAcpProvider`), with one tool `next_step`. It declares the server, appends a system prompt text and allows the one tool on `session/new`, `session/resume` and `session/load`, through one helper `sessionParams()`.
- The agent port gets the update `next-step`. The MCP details stay in the provider.
- New entry kind `next-step` (saved, hot item). No migration.
- `sessions.send-message` gets the optional input `nextStep` and the error `next-step-closed`. New command `sessions.dismiss-next-step`. `sessions.list` gets `nextStepBlocked`.
- `PermissionCard.tsx` becomes one `DecisionCard.tsx` with two sources (permission request, next-step entry). Ctrl+Enter with an empty reply composer presses the primary button.
- The simulated agent sends `mcp/message` requests and records the start params.
- S2: the agent port gets images in `prompt` and the image capability. `sessions.send-message` gets `images` and two errors. New contract `sessions.image`. Migration `007-entry-images.sql` (hot item). The `user` entry gets optional image IDs.
- Decision 0018 records the tool, its auto-allow and the system prompt text. `docs/architecture.md` "Agents" and "Skills and MCP servers" get the change.

## Stories

| Story | Behavior a person can see | Checks | Depends on |
|---|---|---|---|
| S1 Next-step card | Claude asks a decision with a card under its last message. A click sends the label. | N1 to N20, live check | `main` |
| S3 Tool groups | The tool calls in a row fold into one line ("Ran 2 commands"). It opens to Claude's description of each call, and each call opens to its command and output. While a call runs, the line names it and its time. | T1 to T19, live check | S1; merges after S2 (both touch `Transcript.tsx`) |
| S2 Image paste | The user pastes a screenshot into a composer. It goes to Claude with the message and shows in the transcript. | P1 to P24, live check | S1, finding 1 fix |

- Story spec and mockup: `stories/` in this folder.
- The coordinator builds S1 and S2 itself (user, 2026-11-28). A test author locks the tests first, and a reviewer checks the PR.

## Todo

- [x] Design review (reviewer runs 1 and 2), advisor answers to the open choices
- [x] User approves the design review (2026-11-28)
- [x] Milestone branch from `main`
- [x] S1 acceptance tests locked (test author)
- [x] S1 build and PR (#63)
- [x] S1 review PASS, squash merge (`dd8c86a`)
- [ ] Hand test of the user (run 1: 2026-11-28; the next-step card passed)
  - [x] Finding 1 (2026-11-28): the Claude folder field of the profile dialog is empty. The user wants it filled with the default and editable. Fix PR `fix/m1b-claude-default-folder`:
    - The field shows the default Claude folder, `.claude` in the home folder (`os.homedir()`), while the profile has no Claude folder.
    - The default saves as null, so Aether does not set `CLAUDE_CONFIG_DIR`. A picked path equal to the default (without case or a trailing separator) is the default too, and so is a typed one on save. Typing keeps the raw text, so a subfolder of the default can be typed (review finding).
    - Another folder saves as before. "Use default" sets the field back to the default.
    - Browse opens in the folder that the field shows.
    - Accepted gap: no acceptance test locks the field. Unit tests lock the helper (`claude-folder.test.ts`). The hand test and the validator check the dialog.
  - [x] Finding 1 merged: #64 (`1eba7b3`). Reviewer notes, follow-ups: a re-picked saved default saves null; the folder IPC channels skip the contract registry (before #64 too).
  - [ ] Finding 2 (2026-11-28): the user cannot paste an image into the composer. Story S2.
  - [x] Finding 3 (2026-11-28): the plan widget (m1) does not show. Probe `probe5.mjs`: Claude Code 2.1.331 over ACP has no task-list tool, with and without the m1b start params, on the default model and on Haiku. Not an m1b regression. Cause: Claude Code turns its task-list tools off unless `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` is set (`CLAUDE_CODE_ENABLE_TASKS` does not help). With it, the probe got `TaskCreate`/`TaskUpdate` and `plan` updates, with and without the m1b start params. The user: fix it inside m1b. Fix PR `fix/m1b-todo-tools`: the Claude Code recipe sets the variable. Merged: #66 (`19e0acb`), reviewer PASS.
- [x] S2 design review (run 1 FAIL, run 2 FAIL; both fixed), user approval (2026-11-28)
- [ ] S2 acceptance tests locked (test author)
- [ ] S2 build and PR
- [ ] S2 review PASS, squash merge
- [x] S3 tool groups (user, 2026-11-28: "Put it in m1b"): design review (run 1 FAIL, run 2 FAIL; both fixed), user approval (2026-11-28)
- [ ] S3 acceptance tests locked (test author)
- [ ] S3 build and PR
- [ ] S3 review PASS, squash merge
- [ ] Finding 4 (2026-11-28, hand test of fix #66): a done plan stays on screen, and Claude has no tool to clear it. The user: "do all three". Fix PR `fix/m1b-plan-hide`: the widget hides when the turn ends and every step is completed; it hides when a turn ends in which the agent did not update the plan (the agent left it); the user closes it with "Close the plan" until the plan changes. Claude Code `TaskUpdate` with the status `deleted` removes a task (adapter `tools.js`), so a list with every task deleted is an empty plan, which already hides the widget (S8-5). Locked change of S8-1 (user approved).
- [ ] Hand test run 2 (S2, S3, plan widget)
- [ ] Step 7 validation, live check with Claude
- [ ] Milestone PR to `main`
