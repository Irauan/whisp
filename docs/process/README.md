# Aether process

Status: 2.13.0. Active from its merge to `main`. Each open feature then migrates (`migration.md`).

Principle: automated evidence replaces the user's attention. The user owns the start and the end of each feature.

## Start here

The user starts work with a skill, never a node id: `/new-feature` (an idea or an old milestone), `/next` (where things stand and the next step), `/architecture` (design or redefine it), `/architecture-review` (judge the documents or measure the code), and, for the instructions themselves, `/eval-instruction`, `/new-instruction` and `/change-instruction` (`evals/eval-loop.md`). `/next` reads `npm run process:next`.

## The model

- A **project** has goals. A **feature** serves a goal and ships on its own, usable by a user. You specify its stories together (`features.md`).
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
- Instruction sizes and rule counts are marks: `process:check` warns above them. Each node lists ordered steps; rules hold the judgment.

## What each role reads

`process.json` lists the read set of each role under `roles`. Read only your set. Do not read the conversation of another role.

| Role | Reads |
|---|---|
| Builder | `escalation.md`, `nodes/build.md`, `nodes/prototype.md` |
| Test author | `escalation.md`, `nodes/tests.md`, `nodes/prototype.md` |
| Reviewer | `escalation.md`, `nodes/review.md` |
| Story reviewer | `escalation.md`, `nodes/story-review.md` |
| Validator | `escalation.md`, `nodes/validation.md` |
| Starting session | this file, `escalation.md`, intake to story design (feature mockup included), retrospective, process change |
| Engine | a script: no read set (`engine:run`) |

## Rules

- Each rule has an id, such as `BUILD-2`. Cite the id in a verdict, a PR or a question.
- Change the process only through the node `process-change`. Each change adds a `CHANGELOG.md` entry.

## Open points

These are the user's to decide.

1. A GitHub account for the agents, and with it the commit path (decision 0018). The engine runs unattended only with it.
2. The token cap value of each agent stage. A headless run reports its tokens; the first runs set the values.

Decided on 2026-11-29: see `CHANGELOG.md` 2.3.0.

A node file shows its contract (inputs, outputs, guards) in a block that `process:render` copies from `process.json`. Edit the JSON, not the block.
