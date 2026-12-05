# Design

## Context

- `eval:approved` (`scripts/evals/approved.mjs`) approves an instruction when it has at least one locked case with a claim, and every such case passed on the current hash of its file.
- A case names its claim by id: `"claim": "change-instruction-menu"` points at the loop record `evals/claims/change-instruction-menu.md`.
- The snapshot of an eval run removes `evals/`, so nothing under it can reach the run.
- `CLAUDE.md` is one item with one hash for all its rules (decision 8 of `instruction-evals`).
- The user always states the claim (non-goal of `instruction-evals`).

## Goals / Non-Goals

**Goals:**
- "Approved" means every claim the user listed for the instruction passed on its current file.
- A claim cannot leave a list without a trace in the diff.

**Non-Goals:**
- The model and effort in the approval hash, checks of the checks (known-good and known-bad output) and a rule for a new hold-out. These are other gaps, for other changes.
- Writing or suggesting claims from the instruction's file. That describes what it does today, not what it should do.
- Proving that a list is complete. Only the user knows that.

## Decisions

1. **One JSON file per instruction, under `evals/claim-lists/<kind>/<id>.json`.** It is outside the instruction, so editing the list does not change the instruction's hash. It is under `evals/`, so a run never sees its own claims. JSON, because a script reads it. Alternatives: frontmatter in the instruction (changes the hash, and the run can read it); one file for all instructions (every loop edits the same file, so branches conflict).
2. **Format.**
   ```json
   {
     "subject": { "kind": "skill", "id": "change-instruction" },
     "claims": [
       { "id": "change-instruction-menu", "says": "It asks the type, then the item, then the new claim, one question per message." },
       { "id": "change-instruction-trigger", "says": "A plain request to change what a skill does picks it." },
       { "id": "change-instruction-old", "says": "...", "dropped": "Replaced by change-instruction-menu, on the user's word, 2026-12-05." }
     ]
   }
   ```
   `id` is the claim id the cases use. `says` is the claim in the user's words. A claim without a loop record yet is "not tested", not an error.
3. **`CLAUDE.md` has one list: `evals/claim-lists/rule/CLAUDE.md.json`.** Each rule claim is one entry. Any edit to `CLAUDE.md` still needs every rule case to pass again.
4. **Approval needs every listed claim.** An instruction is approved when its list exists and is not empty, every claim on it that is not dropped has at least one locked case with that claim and subject, and every such case passed on the current hash. A list with only dropped claims approves nothing.
5. **A case whose claim is not listed blocks approval.** Otherwise a loop could test something the user never put on the list, and the list would drift from the cases. `eval:approved` names the claim to add.
6. **Claims are dropped, never deleted.** `eval:claims` compares each list with the merge base (`origin/main`, or `--base`), as `eval:first` does. A claim id on the base list must still be on the current list. Dropping needs a non-empty `dropped` reason. What it does not catch: a `says` that is reworded to mean less, and a drop the user did not approve. The user reviews both in the PR (human guard, as the merge is today).
7. **The skills ask for the whole list once.** When the subject has no list, the skill asks the user for every claim, writes the list, then runs the loop for the one claim at hand. When a list exists, the skill shows it, and the claim at hand is either one of its untested claims or a new claim the user adds to it.
8. **Script first, skills after.** `scripts/evals/` must not change during a loop (`eval:lock --since`). So the scripts, their unit tests and the engine self-check land first, in their own PR. The three skills then change through `/change-instruction`, one loop each.

## Risks / Trade-offs

- Approval drops from 3 instructions to 0 until lists exist. It is report-only, so nothing blocks, but the count looks worse before it gets better.
- More loops: every listed claim needs its own loop, about $3 to $10 each.
- A list is only as complete as the user makes it. The check proves that listed claims pass, not that the list covers everything.
- Changing `evals/eval-loop.md` makes the copies in the locked cases stale, so those cases need new locks.
- Open: should `eval:claims` also fail when a `says` changes? Recommendation: report it, but don't fail. A reworded claim may be a fix of wording, and the user sees it in the PR.
