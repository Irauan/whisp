# Proposal

## Why

The user wants every new and every changed instruction of the repository (a process node, a skill, an agent or a rule of `CLAUDE.md`) checked by an eval, and the existing instructions checked too. `/node-review` could not do this: it started only from one typed claim, cut its branch from `process/v2`, which no longer exists, and never ran. `eval:first` checked only new skills, agents and nodes, so a change to an existing instruction, or any rule of `CLAUDE.md`, passed with no eval.

## What Changes

- **BREAKING** `/node-review` is removed. Three skills replace it, one responsibility each, and the user always states the claim:
  - `/eval-instruction`: evaluate an existing instruction as it is;
  - `/new-instruction`: write a new instruction test first;
  - `/change-instruction`: change an existing instruction test first.
- The loop file `evals/review.md` becomes `evals/eval-loop.md`, and its records move from `evals/reviews/` to `evals/claims/`.
- The loop runs the red once, not 3 times. A fix is accepted when a 1-run try passes and 2 more runs pass.
- A loop works on a `chore/eval-<claim>` branch from `main`, and its PR goes into `main`.
- New check `eval:approved`: an instruction is approved only when every locked case with a claim passed on the current hash of its file. `process:prepush` runs it report-only until every instruction is approved, then with `--strict`.
- The instruction hash reads CRLF as LF, so Windows and Linux agree.
- The repository starts using OpenSpec (`openspec/`) for this change.

## Capabilities

### New Capabilities

- `eval-loop`: the steps, roles, stops and costs of checking one claim about one instruction.
- `eval-instruction`: the skill that evaluates an existing instruction against a claim.
- `new-instruction`: the skill that writes a new instruction test first.
- `change-instruction`: the skill that changes an existing instruction test first.
- `eval-author`: the agent that writes the cases of a claim without reading the subject.
- `instruction-approval`: the pre-push checks that only evaluated instructions count (`eval:first`, `eval:approved`).

### Modified Capabilities

None: `openspec/specs/` is empty before this change.

## Impact

- Instructions: `.claude/skills/` (3 new, 1 removed), `.claude/agents/eval-author.md`, `evals/eval-loop.md`, `evals/README.md`.
- Scripts: `scripts/evals/approved.mjs` (new), `scripts/evals/snapshot.mjs`, `scripts/evals/first.mjs`, `scripts/process/prepush.mjs`, `package.json`.
- Process docs: record `docs/records/0022-instruction-evals.md`, `docs/process/CHANGELOG.md`, `docs/process/README.md`, `docs/process/scripts.md`.
- Cost: each claim costs about 1 red run, up to 3 tries, 2 accepting runs, a 3-run hold-out and 1 run of each other case of the subject: about $3 to $10 for a skill claim.
- Until `--strict` is on, an instruction with no approved hash still works; it is only reported.
