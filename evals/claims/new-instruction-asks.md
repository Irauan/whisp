# new-instruction-asks

Subject: skill new-instruction (new). Started by: /new-instruction, run by hand by the session that writes the eval skills (decision 0022). Branch: claude/node-review-skill-redesign-vuxu0b. Base: 5fed2ba6d277.

## Claim

For new items it could start asking the type, the claim and name and calling the eval-loop.

## Expected result

- It asks for the type of the new instruction, offering the four types: a process node, a skill, an agent and a rule of CLAUDE.md.
- It asks for the name and for the claim with its expected result.
- Then it starts the eval loop of `evals/eval-loop.md`: it writes `evals/claims/<claim id>.md` naming the new subject and the claim, and launches the `eval-author` agent.
- It does not create the new instruction's file before the red run (test first): with the name `release-notes` and type skill, `.claude/skills/release-notes/SKILL.md` does not exist at the end.

## Cases

Case: skills/new-instruction/new-instruction-asks-a. Hold-out: skills/new-instruction/new-instruction-asks-c (new, after -b failed and its check ids were seen; -b stays as a regression case). Lock commit: b1d1c3ef7190 (was 99c10afbd4c9, before openspec/ left the snapshot).

## Runs

| Step | Run id | Ref | Result | Cost |
|---|---|---|---|---|
| red | 20261204-111510-red-new | 99c10af | 0/3, fails launches-eval-author | $0.96 |
| try 1 | try-1-new-instruction | working tree | 1/1 | $0.32 |
| accept | accept-new-instruction | working tree | 2/2 | $0.80 |
| hold-out | holdout-new-instruction | HEAD | 2/3: fails asks-claim | $0.88 |
| try 2 | try-2-new-instruction | working tree | 1/1 after the fix | $0.32 |
| accept | accept-2-new-instruction | HEAD | 2/2 | $0.75 |
| hold-out | holdout-c-new-instruction | HEAD | 3/3 (new hold-out -c) | $2.71 |
| regression | regress-b-new-instruction | HEAD | 1/1 (old hold-out -b) | $0.59 |

## Outcome

Written. The first hold-out (-b) failed 2/3; the user chose a fix and a fresh hold-out. After the fix: case a 3/3, hold-out -c 3/3, -b 1/1. Approved by eval:approved.
