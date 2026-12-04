# 0022 Every instruction is evaluated, and only approved hashes count

Date: 2026-12-04
Decided by: the user, in a session about the `/node-review` skill.
Status: accepted. Spec: `openspec/changes/instruction-evals/`, approved by the user on 2026-12-04. `eval:approved` reports until every instruction is approved; then it turns strict.
Kind: process

## Context

- The user wants every new and every changed instruction (a node, a skill, an agent or a rule of `CLAUDE.md`) checked by an eval, and the existing ones checked too.
- `/node-review` started the loop from one claim only. It cut its branch from `process/v2`, which no longer exists, and used a `review/` branch that `process.json` does not allow. No review ever ran.
- `eval:first` checks only new skills, agents and nodes. A change to an existing instruction, and every rule of `CLAUDE.md`, passed with no eval.
- No instruction has an eval today: 4 skills, 7 agents, 24 nodes and `CLAUDE.md`.

## Decision

1. The loop is `evals/eval-loop.md` (was `evals/review.md`): it is an eval loop, not a review. Its records move to `evals/claims/<claim>.md`.
2. Three skills start the loop, one responsibility each: `/eval-instruction` (an existing instruction, as it is), `/new-instruction` (a new one, test first) and `/change-instruction` (a new claim for an existing one, test first). The user always states the claim. Each skill is the only place that describes its questions, so an eval run cannot find them elsewhere.

   `/node-review` is removed. The cases stay with the agent `eval-author`, which never reads the subject.
3. A loop works on a branch `chore/eval-<claim>` from `main`, and its PR goes into `main`.
4. `eval:approved` hashes every instruction file (CRLF read as LF) and approves it only when every locked case with a claim whose subject it is passed on that hash. `CLAUDE.md` is one item: an edit to it needs every rule case to pass again. Engine cases have no claim and approve nothing.
5. `process:prepush` runs `eval:approved` without `--strict` until every instruction is approved. Then one commit adds `--strict`, and an instruction without an approved hash fails the pre-push gate. Enforcement is at pre-push only, not at run time.

## Consequences

- Until the switch, an unevaluated instruction is reported but still usable. The user clears the list with `/eval-instruction`.
- Each claim costs two cases, one red run, up to three tries of one run, two more accepting runs, a three-run hold-out and one run of each other case of the subject. Trigger claims are cheapest.
- An edit to `CLAUDE.md`, even of one rule, needs all rule cases to run again, because a rule has no hash of its own.
- A node's hash covers its file, not its contract in `process.json`.
