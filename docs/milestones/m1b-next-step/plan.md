# Milestone m1b-next-step: design and plan

Status: approved by the user on 2026-11-28, after design review runs 1 (FAIL) and 2 (PASS).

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
- Decision 0018 records the tool, its auto-allow and the system prompt text. `docs/architecture.md` "Agents" and "Skills and MCP servers" get the change.

## Stories

| Story | Behavior a person can see | Checks | Depends on |
|---|---|---|---|
| S1 Next-step card | Claude asks a decision with a card under its last message. A click sends the label. | N1 to N19, live check | `main` |

- Story spec and mockup: `stories/` in this folder.
- The coordinator builds S1 itself (user, 2026-11-28). A test author locks the tests first, and a reviewer checks the PR.

## Todo

- [x] Design review (reviewer runs 1 and 2), advisor answers to the open choices
- [x] User approves the design review (2026-11-28)
- [x] Milestone branch from `main`
- [x] S1 acceptance tests locked (test author)
- [x] S1 build and PR (#63)
- [x] S1 review PASS, squash merge (`dd8c86a`)
- [ ] Hand test of the user
  - [ ] Finding 1 (2026-11-28): the Claude folder field of the profile dialog is empty. The user wants it filled with the default and editable. Fix PR `fix/m1b-claude-default-folder`:
    - The field shows the default Claude folder, `.claude` in the home folder (`os.homedir()`), while the profile has no Claude folder.
    - The default saves as null, so Aether does not set `CLAUDE_CONFIG_DIR`. A picked path equal to the default (without case or a trailing separator) is the default too, and so is a typed one on save. Typing keeps the raw text, so a subfolder of the default can be typed (review finding).
    - Another folder saves as before. "Use default" sets the field back to the default.
    - Browse opens in the folder that the field shows.
    - Accepted gap: no acceptance test locks the field. Unit tests lock the helper (`claude-folder.test.ts`). The hand test and the validator check the dialog.
- [ ] Step 7 validation, live check with Claude
- [ ] Milestone PR to `main`
