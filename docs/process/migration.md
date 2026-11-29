# Migration from `docs/process.md`

Each rule of the old process, and where it lives now. "Changed" and "dropped" rows need the user's approval at the cutover. Delete this file after the cutover.

| Old rule (section) | New place | Status |
|---|---|---|
| Principle | README | Kept |
| Terms: milestone, epic, story, task | README, model | Changed: epic and task dropped, unused in m0 to m3 |
| Serious finding | REV-4 | Kept |
| Agent run | `budgets.md` ledger | Kept |
| Step 0 baseline | node `baseline` | Kept |
| Step 1 brief, sections | node `brief`, `templates/brief.md` | Changed: adds "carried over", "tool probes", "forecast"; budget becomes forecast |
| Step 2 design, specs, mockups | node `design`, `templates/spec.md` | Kept |
| Design review steps 1 to 6 | node `design-review` | Kept |
| After the design review | DR-4, `decisions.md` | Kept |
| Step 3 tests | node `tests` | Kept |
| Step 4 build, evidence | node `build` | Kept |
| Step 5 review | node `review` | Changed: finding ids (REV-3), repeat finding becomes a rule (REV-7) |
| Step 6 merge | node `merge`, `merge:guard` | Changed: a script enforces the PASS |
| Hand test before step 7 (user, 2026-11-28) | node `hand-test` | Changed: defect or wish (HAND-2) |
| Step 7 validation, fix PRs | nodes `validation`, `fix` | Changed: a fix keeps builder and reviewer apart |
| Story scope, full suite at step 7 (user, 2026-11-27) | BUILD-4, VAL-1 | Kept |
| Acceptance evidence (decision 0017) | BUILD-4, VAL-1, `scripts.md` | Kept |
| Step 8 acceptance, rejection rules | node `acceptance` | Changed: "accept with deviations" creates follow-ups |
| Step 9 retrospective | node `retrospective` | Changed: script, test or lint first |
| Walking skeleton and demo | — | Dropped: no milestone since m0 used it. User decides |
| Story with no behavior skips step 3 | node `tests` `skip_when` | Kept |
| Before step 3, list what you cannot answer | INT-1, BRIEF-1 | Changed: moves to intake |
| Roles, fresh context, files only | README | Kept |
| Every writer in its own worktree (user, 2026-11-28) | MERGE-5, `worktree:check` | Kept |
| Decisions table, hard to revert | `decisions.md` | Kept |
| Advisor rules, advisor first, stop without it | DEC-2 to DEC-5 | Changed: "no story without the advisor" becomes a probe in intake (INT-4) |
| Escalation, questions to the user | DEC-4, DEC-6, DEC-7 | Kept |
| Answers recorded in `user-preferences.md` | DEC-8, BUD-13 | Changed: answers move to `user-answers.jsonl`; preferences keep 15 patterns |
| Copy advisor decisions to `decisions-to-review.md` | `decisions:collect` | Changed: a script |
| Locked tests | TEST-4 to TEST-6, BUILD-2 | Kept |
| Stop rule 1: three failures of one item | BUD-5, loop `same_item_cap` | Changed: per loop |
| Stop rule 2: three worse rounds | — | Dropped: no metric in m0 or m1. Loop caps replace it |
| Stop rule 3: milestone budget | `budgets.md`, loop caps | Changed: loops only |
| Late finds | REV-3 | Changed: finding ids track them |
| Models section | `process.json` roles | Changed: models move into roles; `docs/models.md` keeps the reasons |
| Gates list, CI fast and deterministic | `scripts.md` | Kept |
| Evals at night | — | Dropped: never built. User decides |
| Tool probes before a milestone (user, 2026-11-26) | INT-4 | Kept |
| Parallel work, at most three | MERGE-2, MERGE-3, loop I | Kept |
| Squash to milestones, user merges `main` | MERGE-1, ACC-5 | Kept |
| "Merges are squashes only" (user, 2026-11-28) | `milestone-sync` | Changed: `main` takes merge commits, as the ruleset says |
| A timer never merges | MERGE-1 | Kept through `merge:guard` |
| Signing, 1Password prompts | README open point 1 | Open |
| Auto mode, never bypass | `CLAUDE.md` | Kept |
| Two commits per story | TEST-4 | Kept |
| Memory section | README, `process.json` | Changed: read sets per role |
| Learning section | node `retrospective`, BUD-10 to BUD-12 | Kept, with budgets |
| Autonomy after three clean milestones | — | Open: "clean" needs a definition. User decides |
| Metrics per milestone | RETRO-1, ledger | Changed: from the ledger |
| Before Milestone 0 | — | Dropped: done |
