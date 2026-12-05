# 0023 Every instruction has a claims list, and approval needs every claim on it

Date: 2026-12-05
Decided by: the user, in a session comparing the eval loop with Anthropic's `build-eval` and `hillclimb`.
Status: accepted. Spec: `openspec/changes/instruction-claims/`, approved by the user on 2026-12-05. Amends decision 4 of record 0022.
Kind: process

## Context

- Record 0022 approves an instruction when every locked case with a claim whose subject it is passed on its current hash. One claim is enough.
- A skill with eight behaviours shows as approved after one of them was tested. "Approved" then says something was tested, not that the instruction does what the user wants.
- The user states every claim (record 0022). Nothing records which claims an instruction must meet.

## Decision

1. Each instruction has at most one claims list, `evals/claim-lists/<kind>/<id>.json`: its subject and its claims, each with an `id` (the claim id the cases use) and `says` (the claim in the user's words). `CLAUDE.md` has `rule/CLAUDE.md.json`. The list is outside the instruction, so editing it does not change the instruction's hash, and under `evals/`, so no eval run sees it.
2. The user states every claim on a list. The session never writes a claim it derived from the instruction's file.
3. `eval:approved` approves an instruction only when it has a list with a claim that is not dropped, every such claim has a locked case whose subject it is, and every such case passed on the current hash. A case whose claim is not on the list blocks approval. This replaces decision 4 of record 0022; the rest of that decision (the hash, `CLAUDE.md` as one item, engine cases) stays.
4. A claim never leaves a list. To drop it, it stays with a non-empty `dropped` reason that the user gave. A dropped claim does not count.
5. `eval:claims`, a step of `process:prepush`, fails on a list that is not well formed, and on a claim or a list that is on the base and gone now. It reports a reworded `says` without failing.

## Consequences

- No instruction is approved until it has a list. The check stays report-only (record 0022), so nothing blocks.
- Each listed claim needs its own loop. Clearing the list of 39 instructions takes more loops than one claim each.
- The check proves that listed claims pass, not that the list is complete, and not that a drop or a rewording was the user's. The user reviews both in the PR.
- The three skills that start the loop ask for the list when an instruction has none. They change through `/change-instruction`, after this record.
