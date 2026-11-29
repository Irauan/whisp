# Budgets

## Loop budgets

A budget over all the work of a milestone failed: the cap rose seven times in m0, m1 and m1b. Linear work costs a known number of runs. Only loops vary, so loops get execution caps. Each agent stage gets a token cap per run.

- BUD-1: Each loop has a verifier, an iteration and an execution cap. Each agent node has a `token_cap` per run.
- BUD-2: An iteration is one failing verdict of the loop's verifier, as `process.json` defines it.
- BUD-3: `process:ledger` records each run with its tokens (`--tokens`). It counts iterations per loop and story, and stops a run over its stage token cap.
- BUD-4: At a loop cap or a stage token cap, the story goes to `stopped`. The user resumes it with a new cap and a reason, or stops it.
- BUD-5: A finding id that fails twice in one loop goes to the advisor, then to `stopped` (`same_item_cap`).

## Ledger

One file per feature: `docs/features/<id>/ledger.jsonl` (`docs/milestones/<id>/` before 2.9). The engine writes it with `process:ledger`, next to the review verdicts. The validation PR commits both to `release/<id>`. `docs/**` is outside the evidence fingerprint.

One line per run:

```json
{"run":12,"node":"review","story":"s3","loop":"C","iteration":2,"verdict":"FAIL","findings":["S3-F2"],"model":"opus","effort":"high","reason":"rework round 2"}
```

## Instruction budget

Every word an agent reads costs tokens on every run. Words are the unit, because a script counts them the same way each time.

- BUD-7: Each file stays under its cap in `process.json` (`budgets.instructions.files`).
- BUD-8: Each role's read set stays under its cap (`read_set`).
- BUD-9: A rule that grows a file over its cap replaces a rule, or becomes a script.

## Learning budget

- BUD-10: At most 3 new text rules per feature, 8 per node, 120 in total. The draft starts at 111.
- BUD-11: A text rule needs two independent cases and one replay. Otherwise it becomes a script, a test or a lint rule.
- BUD-12: `rules:usage` lists rules with no citation in two features. The retrospective removes them.
- BUD-13: `docs/user-preferences.md` holds at most 15 patterns. The answers live in `docs/user-answers.jsonl`.
