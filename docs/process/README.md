# Aether process

Status: draft 2.0.0. Not active. `docs/process.md` binds until the user approves the cutover.

Principle: automated evidence replaces the user's attention. The user owns the start and the end of each milestone.

## The model

- The process is a graph. `process.json` is the source of truth for nodes, edges, loops, roles and budgets.
- A **node** is a unit of work. It has one owner, inputs, outputs and exit guards.
- An **edge** is a transition with a condition.
- A **loop** is a cycle of edges. It has a verifier, an iteration, a cap and an action at the cap.
- A **guard** is one of three kinds: `script`, `judgment` or `human`.
- A deterministic guard is a script. Prose covers only judgment and human guards.
- A script marked `planned` in `process.json` is not built yet. Until then its guard runs by hand.

## Budgets

- Only loops have budgets. Linear work has fixed runs. See `budgets.md`.
- Instructions have budgets in words, per file and per role.
- Learnings have budgets in rules, per node, per milestone and in total.

## What each role reads

`process.json` lists the read set of each role under `roles`. Read only your set. Do not read the conversation of another role.

| Role | Reads |
|---|---|
| Builder | this file, `decisions.md`, `nodes/build.md` |
| Test author | this file, `decisions.md`, `nodes/tests.md` |
| Reviewer | this file, `decisions.md`, `nodes/review.md`, `nodes/design-review.md` |
| Validator | this file, `decisions.md`, `nodes/validation.md` |
| Coordinator | this file, `decisions.md`, `budgets.md`, `scripts.md`, its nodes |
| Starting session | this file, `decisions.md`, the nodes from intake to design review |

## Rules

- Each rule has an id, such as `BUILD-2`. Cite the id in a verdict, a PR or a question.
- A rule without a citation in two milestones is removed.
- Change the process only through the node `process-change`. Each change adds a `CHANGELOG.md` entry.

## Open points

These are the user's to decide. The draft does not settle them.

1. Commit path: `gh` with GitHub signing, or 1Password for each commit.
2. When the coordinator may build a story, and which roles stay separate then.
3. The builder guard hook: prove it once, or remove it.
4. How many milestones may be open at once, and their merge order.
5. A cost limit in tokens or money, next to the loop caps.
6. The cutover: which milestone starts on this process.
7. Who writes the ledger. The reviewer cannot write files, the coordinator does not hold the story branch, and loops A, D and E are not per story.

A node file holds only judgment rules. Its inputs, outputs and guards are in `process.json` until `process:render` copies them in.
