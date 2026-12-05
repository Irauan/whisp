# Proposal

## Why

The user wants to be sure that each instruction does what they want. Today one claim approves a whole instruction: `eval:approved` needs "at least one locked case with a claim" (decision 0022). A skill with eight behaviours shows as approved after one of them was tested, so "approved" does not mean "does what it should".

## What Changes

- Each instruction gets a **claims list**: the claims the user says it must meet, in `evals/claim-lists/<kind>/<id>.json`. The user states every claim; the session never derives one from the instruction's file.
- **BREAKING** `eval:approved` approves an instruction only when it has a claims list, and every claim on it has a locked case that passed on the current hash of the instruction. An instruction with no list, or with a listed claim that has no passing case, is not approved. A case whose claim is not on the list is reported, and the instruction is not approved until the claim is listed.
- A claim never leaves a list silently. To drop one, it stays on the list with a `dropped` reason. A new check, `eval:claims` (a step of `process:prepush`), fails when a claim id on the base list is missing from the current list.
- The eval loop puts its claim on the subject's list before the cases are written.
- `/eval-instruction`, `/new-instruction` and `/change-instruction` ask the user for the whole claims list when the subject has none, then run the loop for one claim. The other claims stay on the list as not yet tested.
- Record 0023 amends the approval rule of decision 0022.

## Capabilities

### New Capabilities

- `instruction-claims`: the claims list of an instruction, its file, who writes it, and how a claim is dropped.

### Modified Capabilities

- `instruction-approval`: approval needs every listed claim to pass; `eval:claims` keeps claims from leaving a list silently.
- `eval-loop`: the loop's claim is on the subject's list before the cases are written.
- `eval-instruction`, `new-instruction`, `change-instruction`: each asks for the claims list when the subject has none.

These capabilities come from the change `instruction-evals`, which is not archived yet (its task 3.4). Archive `instruction-evals` before this change.

## Impact

- Scripts: `scripts/evals/approved.mjs`, new `scripts/evals/claims.mjs`, `scripts/process/prepush.mjs`, `package.json`, with unit tests in `tests/evals/`.
- Instructions: the three skills change through `/change-instruction`, one loop each (about $3 to $10 each).
- Docs: `evals/eval-loop.md`, `evals/README.md`, new record `docs/records/0023-instruction-claims.md`, `docs/process/CHANGELOG.md`, `docs/process/scripts.md`.
- Locked cases carry a copy of `evals/eval-loop.md` (design decision 7 of `instruction-evals`). Changing the loop makes those copies stale: they need new locks, with the user's approval.
- Status: today 3 instructions are approved. After this change, none is, until each has a claims list and every listed claim passes. The three new skills each have one claim done and their trigger claims pending (`instruction-evals` task 2.7). `eval:approved` stays report-only, so no commit is blocked.
- Task 3.3 of `instruction-evals` ("evaluate the other 33 instructions") now means "write a claims list for each and run a loop per claim". That is more loops than before.
