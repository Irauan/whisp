# Aether process

Status: 2.1.0. Active from its merge to `main`. Each open milestone then migrates (`migration.md`).

Principle: automated evidence replaces the user's attention. The user owns the start and the end of each milestone.

## The model

- A **milestone** is a feature. You specify its stories together and accept it in one release (`milestones.md`).
- Development sees only **stories**. An engine builds ready stories from the backlog by priority (`nodes/backlog.md`).
- The process is a graph. `process.json` is the source of truth for nodes, edges, loops, roles and budgets.
- A **node** is a unit of work. It has one owner, inputs, outputs and exit guards.
- An **edge** is a transition with a condition.
- A **loop** is a cycle of edges. It has a verifier, an iteration, a cap and an action at the cap.
- A **guard** is one of three kinds: `script`, `judgment` or `human`.
- A deterministic guard is a script. Prose covers only judgment and human guards.
- Every guard of kind `script` names a built script (`scripts.md`).

## Budgets

- Only loops have budgets. Linear work has fixed runs. See `budgets.md`.
- Instructions have budgets in words, per file and per role.
- Learnings have budgets in rules, per node, per milestone and in total.

## What each role reads

`process.json` lists the read set of each role under `roles`. Read only your set. Do not read the conversation of another role.

| Role | Reads |
|---|---|
| Builder | this file, `decisions.md`, `nodes/build.md`, `nodes/prototype.md` |
| Test author | this file, `decisions.md`, `nodes/tests.md` |
| Reviewer | this file, `decisions.md`, `nodes/review.md`, `nodes/design-review.md` |
| Validator | this file, `decisions.md`, `nodes/validation.md` |
| Coordinator | this file, `decisions.md`, `budgets.md`, `scripts.md`, its nodes |
| Starting session | this file, `decisions.md`, the nodes from intake to design review |

## Rules

- Each rule has an id, such as `BUILD-2`. Cite the id in a verdict, a PR or a question.
- Change the process only through the node `process-change`. Each change adds a `CHANGELOG.md` entry.

## Open points

These are the user's to decide.

1. A GitHub account for the agents, and with it the commit path (decision 0018).
2. The token cap of each loop. It needs a probe: does a run report its tokens?
3. Where the ledger lives until the milestone closes.
4. Whether the coordinator session stays. Today it dispatches, merges and writes the ledger.

Decided on 2026-11-29: the coordinator never builds; the builder guard hook is removed; the loop caps hold.

A node file shows its contract (inputs, outputs, guards) in a block that `process:render` copies from `process.json`. Edit the JSON, not the block.
