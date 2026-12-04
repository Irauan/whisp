# Design

## Context

- The eval engine exists (`evals/README.md`): it runs one instruction headless with `claude -p` on a snapshot of the repository, with no git history and without `evals/`, and grades deterministic checks. A run costs about $0.30 to $1 for a skill.
- No instruction has an eval: 4 skills, 7 agents, 24 nodes and `CLAUDE.md` (36 items).
- `process:prepush` is the only gate: there is no CI (record 0021).

## Goals / Non-Goals

**Goals:**
- Every new or changed instruction goes through an eval, started by a skill with one job.
- Existing instructions can be evaluated one claim at a time, until all are approved.
- Only an instruction whose current file passed its cases counts as approved.

**Non-Goals:**
- Blocking an instruction at run time. The check is at pre-push only.
- Writing claims for the user. The user always states the claim.
- One hash per rule of `CLAUDE.md`: rules have no ids yet.
- Covering a node's contract in `process.json` by its hash.

## Decisions

1. **Three skills, not one with a mode menu.** Each has one job and its own trigger. They share the loop in `evals/eval-loop.md`, so the loop is written once. Alternative: one `/node-review` with a menu; rejected by the user for single responsibility.
2. **The cases stay with an agent.** `eval-author` runs in its own context, so it has not seen the subject. A skill would run in the session that just read the subject.
3. **Each skill is the only place that describes its questions.** Record 0022, the changelog, the process README and the loop name the skills and their purpose, not their steps. The red run of `/change-instruction` passed without the skill, because the runs read its menu in record 0022; with one source, the red shows the skill missing.
4. **One red run.** A single failure on a check of the claim is enough evidence. 3 runs are used only to confirm "already true".
5. **Acceptance is a passing try plus 2 runs.** Same evidence as 3 of 3, one run fewer.
6. **Cases use a stand-in `eval-author`.** A skill case checks that the loop starts; a stand-in agent that writes nothing keeps a run cheap. The real agent has its own cases.
7. **Cases carry a copy of `evals/eval-loop.md`.** The snapshot removes `evals/`. The copy can go stale: a change to the loop means new locks.
8. **`CLAUDE.md` is one item.** A rule has no hash of its own, so any edit needs every rule case to pass again.
9. **Report now, strict later.** Strict from the first commit would block every commit until 36 items pass. The user chose: turn on `--strict` in one commit once all are approved.
10. **Hash reads CRLF as LF.** The user works on Windows; the session works on Linux.

## Risks / Trade-offs

- A case can pass for a reason other than the subject (docs that describe it, a model that guesses well). The red run is the check; a red that passes stops the loop.
- Cost: about $3 to $10 per claim; evaluating 36 items takes many claims.
- The copies of the loop in the cases go stale when the loop changes.
- Until `--strict` is on, an unevaluated instruction still works.
- Open: the user asked for the change "directly on main". The process asks for a `chore/` pull request into `main` that the user merges (PROC-2, record 0021, `CLAUDE.md`). This work sits on `claude/node-review-skill-redesign-vuxu0b` until the user decides.
