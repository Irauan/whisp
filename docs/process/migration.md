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
| After the design review | DR-4, `escalation.md` | Kept |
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
| Walking skeleton and demo | DES-7 | Kept: m1, m2 and m3 plans use it |
| Story with no behavior skips step 3 | node `tests` `skip_when` | Kept |
| Before step 3, list what you cannot answer | INT-1, BRIEF-1 | Changed: moves to intake |
| Roles, fresh context, files only | README | Kept |
| Every writer in its own worktree (user, 2026-11-28) | MERGE-5, `worktree:check` | Kept |
| Decisions table, hard to revert | `escalation.md` | Kept |
| Advisor rules, advisor first, stop without it | ESC-2 to ESC-5 | Changed: "no story without the advisor" becomes a probe in intake (INT-4) |
| Escalation, questions to the user | ESC-4, ESC-6, ESC-7 | Kept |
| Answers recorded in `user-preferences.md` | ESC-8, BUD-13 | Changed: answers move to `user-answers.jsonl`; preferences keep 15 patterns |
| Copy advisor decisions to `decisions-to-review.md` | `decisions:collect` | Changed: a script |
| Locked tests | TEST-4 to TEST-6, BUILD-2 | Kept |
| Stop rule 1: three failures of one item | BUD-5, loop `same_item_cap` | Changed: per loop |
| Stop rule 2: three worse rounds | — | Dropped: no metric in m0 or m1. Loop caps replace it |
| Stop rule 3: milestone budget | `budgets.md`, loop caps | Changed: loops only, with a token cap |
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

## Rules in role files and `docs/models.md`

| Old rule | New place | Status |
|---|---|---|
| builder.md: guard hook on locked paths | — | Dropped by the user on 2026-11-29: it never ran; CI and REV-5 cover it |
| builder.md, reviewer.md, test-author.md: "Before S6", "S2 and S3" known violations | — | Dropped: m0 only |
| builder.md: acceptance story scope, evidence last, no hand-written evidence | BUILD-4 | Kept |
| builder.md: dispute path with trailer | BUILD-2, TEST-5 | Kept |
| builder.md, validator.md, reviewer.md: real data folder | BUILD-6, VAL-3 | Kept |
| reviewer.md: hand check of locked files and workflow changes | REV-5, `lock` job | Changed: the CI lock job covers hashes; the reviewer checks gate files |
| reviewer.md: advisor decision in the user column is serious | REV-6 | Kept |
| test-author.md: `npm run lock -- --add` | `scripts.md` | Kept |
| validator.md: red PR per gate, G16 pushes | — | Dropped: m0 only; a plan can still list them |
| validator.md: signed full suite | VAL-1 | Kept |
| models.md: role models and efforts | `process.json` roles | Changed: values move; reasons stay in `models.md` |
| models.md: advisor settings | `models.md` | Kept there |
| models.md: record model, effort and reason per run | ledger in `budgets.md` | Changed: a script |

## New rules, with no old source

These enter as the 2.0 baseline. They exceed the bar of three rules per milestone with two cases each, so the user approves them as a set at the cutover.

| Rules | Origin |
|---|---|
| INT-1 to INT-5 | Process review: stale checkout, lost open items, budget raises |
| HAND-2, HAND-3 | m1: hand test added S10 and S11 |
| FIX-1 to FIX-3, HOT-1 to HOT-4 | Process review: fixes and hotfixes had no owner |
| SYNC-1 to SYNC-3 | m1 retrospective rule, plus the ruleset fact for `main` |
| WAIT-1 to WAIT-3, STOP-1 to STOP-3 | Process review: no timeout, budget always raised |
| BUILD-3, REV-3, REV-7 | Loop engineering: a cheap loop before review, finding ids |
| BUD-1 to BUD-13, PROC-1 to PROC-3 | The user's request of 2026-11-28 |

## User decisions this draft changes

| Decision | Change |
|---|---|
| Stop rule 1, three failures of one item | Two per loop (`same_item_cap`), then the advisor, then `stopped` |
| The coordinator checks the advisor and reads the files first | Moves to intake, in the starting session |
| m1b: the coordinator may build | Fix and hotfix are owned by the builder; README open point 2 |
| Merges are squashes only (2026-11-28) | `main` takes merge commits, as the ruleset says |

## Open milestones

Every milestone open at the merge of 2.0 migrates to it. Order: merge 2.0 to `main`, then one migration PR per milestone.

Steps for each milestone:

1. Create `release/<id>` from the head of `milestone/<id>`, then sync `main` into it (`milestone-sync`). Point open story PRs at it. Delete `milestone/<id>` after the last PR moves.
2. Add the first line `State: <state>` to `plan.md`.
3. Add the brief sections "Carried over" and "Tool probes". Take the backlog items the milestone handles. A section with nothing to say states that the milestone started before 2.0.
4. Remove "Budget". Old run caps no longer stop work; the loop caps do. A milestone not yet past its design review gets the forecast there.
5. Add each unbuilt story to the backlog as ready (`npm run backlog -- add --story`). Start `docs/milestones/<id>/ledger.jsonl` empty. Past runs stay in the plan. Loop caps count from the migration on.
6. Map each open todo line of the plan to its node.
7. Run `spec:lint` on specs not yet built. Add the sections "Checks" and "Areas and needs" where they are missing.
8. Run `brief:lint`, `process:milestones` and `decisions:collect`. Fix what they report.

| Milestone | State after migration | Notes |
|---|---|---|
| m1b-next-step | releasing | S1 to S3 merged. Next: regression, release check, acceptance. |
| m2-slash-menu | building | S2 to S4 go into the backlog as ready stories. |
| m3-ai-usage | ready | Design review approved. Its stories go into the backlog; its branch comes from `main` when the first one starts. |
| m4-pull-requests | specifying | Brief approved, plan in draft. Not committed yet. |

## Version 2.4

- Branches made before 2.4 link `docs/decisions/`. The sync to each release branch moves those links to `docs/adr/` or `docs/records/`.
- m2 and m3 keep their specs. `spec:lint` and `engine:next` read their "Checks" and "Areas and needs" sections.
- m4 is still specifying. It starts the design lane at the feature mockup.

## Version 2.5

- New milestones get `feature.spec.md` and `stories.json` at the feature design. m4 is the first.
- m0 to m3 keep their `plan.md`. Records cite it by name and line. `process:milestones` reads its State line.
- m2 and m3 keep checks, areas and needs in their specs until they get a `stories.json`.

## Version 2.6

- New milestones name specs by level: `feature.spec.md` and `stories/<story>.story.spec.md`.
- m0 to m3 keep `plan.md` and `stories/<story>.md`. The scripts read both names.

## Version 2.12

- Verdicts written under the eight criteria SR-1 to SR-8 stand. A re-review judges all twelve.
- The path check of `spec:lint` applies only to features with `stories.json`; m0 to m4 are unchanged.

## Version 2.11

- `docs/architecture.md` has no `Template: architecture` line, and ADRs 0001 to 0019 come before `templates/adr.md`. `arch:lint` passes them with a note, and `--review-due` checks nothing until the baseline rewrites the document.
- To adopt 2.11, ask for a redefinition: intake goes to the baseline, then the architecture review, then the conformance. The baseline does not read the code; the conformance turns each gap with today's code into technical debt.
- The ADRs the user keeps stay as they are. A change to one comes as a new ADR from 0020 that supersedes it.

## Version 2.9

- m0 to m4 stay in `docs/milestones/` as history, with their branches and backlog rows. The scripts read them as features.
- New features start in `docs/features/<id>/`. The first intake on 2.9 writes `docs/project/brief.md` and a `feature.json` for each open or drafted feature.
- Locks, acceptance tests and evidence keep their paths: `tests/acceptance/<id>/` works for both.
- `m2-slash-menu`: its `plan.md` has no State line, so `process:features` reports it, as `process:milestones` did. Add the line at its migration.

## Version 2.8

- No milestone has a prototype yet. Until the app work of ADR 0019 lands, milestones use mockups.
- `prototype/<milestone>` replaces `spike/<milestone>`. No such branch exists.

## Version 2.7

- m2 and m3 are past design. They keep their per-story mockups and do not go back to a feature mockup.
- m4 starts at the feature mockup.
