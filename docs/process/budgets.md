# Budgets

## Loop budgets

A milestone budget over all work failed: the cap rose seven times in m0, m1 and m1b. Linear work costs a known number of runs. Only loops vary, so only loops get budgets.

- BUD-1: Each loop in `process.json` has a verifier, an iteration, a cap, and a token cap.
- BUD-2: An iteration is one failing verdict of the loop's verifier, as `process.json` defines it.
- BUD-3: `process:ledger` records each run with its tokens (`--tokens`). It sums iterations and tokens per loop and per story.
- BUD-4: At either cap, the story goes to `stopped`. The user resumes it with a new cap and a reason, or stops it.
- BUD-5: A finding id that fails twice in one loop goes to the advisor, then to `stopped` (`same_item_cap`).
- BUD-6: The forecast from `process:estimate` informs the user at the brief. It never stops work.

## Ledger

One file per milestone: `docs/milestones/<id>/ledger.jsonl`. The coordinator writes it with `process:ledger`. `docs/**` is outside the evidence fingerprint, so the ledger never breaks evidence. Who commits it is README open point 5.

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

- BUD-10: At most 3 new text rules per milestone, 8 per node, 120 in total. The draft starts at 111.
- BUD-11: A text rule needs two independent cases and one replay. Otherwise it becomes a script, a test or a lint rule.
- BUD-12: `rules:usage` lists rules with no citation in two milestones. The retrospective removes them.
- BUD-13: `docs/user-preferences.md` holds at most 15 patterns. The answers live in `docs/user-answers.jsonl`.
