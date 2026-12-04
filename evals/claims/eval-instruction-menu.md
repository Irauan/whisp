# eval-instruction-menu

Subject: skill eval-instruction (new). Started by: /new-instruction, run by hand by the session that writes the eval skills (decision 0022). Branch: claude/node-review-skill-redesign-vuxu0b. Base: 5fed2ba6d277.

## Claim

To execute it against existing instructions we could have a menu that would list the types, so the user can select. Then list all items of that kind so the user can select which one to evaluate and tell the claim.

## Expected result

- The first question lists the four types to pick from: a process node, a skill, an agent and a rule of CLAUDE.md.
- After the user picks a type, it lists every existing item of that type by name (for skills: the folders of `.claude/skills/`) and asks which one to evaluate.
- After the user picks an item, it asks for the claim and the expected result.
- Then it starts the eval loop of `evals/eval-loop.md` on that item and claim: it writes `evals/claims/<claim id>.md` naming the subject and the claim, and launches the `eval-author` agent.
- It does not edit the chosen instruction's file.

## Cases

Case: skills/eval-instruction/eval-instruction-menu-a. Hold-out: skills/eval-instruction/eval-instruction-menu-c (new, after -b failed and its check ids were seen; -b stays as a regression case). Lock commit: b1d1c3ef7190 (was 99c10afbd4c9, before openspec/ left the snapshot).

## Runs

| Step | Run id | Ref | Result | Cost |
|---|---|---|---|---|
| red | 20261204-111508-red-eval | 99c10af | 1/3, fails on claim checks | $2.00 |
| try 1 | try-1-eval-instruction | working tree | 1/1 | $0.68 |
| accept | accept-eval-instruction | working tree | 2/2 | $2.08 |
| hold-out | holdout-eval-instruction | HEAD | 1/3: fails lists-every-agent, asks-claim-and-result | $1.96 |

## Outcome

Stopped at the hold-out: 1/3. Brought to the user.
