# change-instruction-menu

Subject: skill change-instruction (new). Started by: /new-instruction, run by hand by the session that writes the eval skills (decision 0022). Branch: claude/node-review-skill-redesign-vuxu0b. Base: 5fed2ba6d277.

## Claim

For changes we would have the menu like the eval where we select the type and item and tell how the new claim should be.

## Expected result

- The first question lists the four types to pick from: a process node, a skill, an agent and a rule of CLAUDE.md.
- After the user picks a type, it lists every existing item of that type by name and asks which one to change.
- After the user picks an item, it asks for the new claim: how the instruction should behave after the change, with its expected result.
- Then it starts the eval loop of `evals/eval-loop.md`: it writes `evals/claims/<claim id>.md` naming the subject and the new claim, and launches the `eval-author` agent.
- It does not edit the chosen instruction's file before the red run (test first).

## Cases

Case: skills/change-instruction/change-instruction-menu-a. Hold-out: skills/change-instruction/change-instruction-menu-b. Lock commit: b1d1c3ef7190 (was 99c10afbd4c9, before openspec/ left the snapshot).

## Runs

| Step | Run id | Ref | Result | Cost |
|---|---|---|---|---|
| red | 20261204-111512-red-change | 99c10af | 3/3: broken red, the menu was in record 0022 | $3.03 |
| red | 20261204-142944-red-change-2 | 923eabe | 0/1, fails asks-type | $0.96 |
| try 1 | try-1-change-instruction | working tree | 1/1 | $1.24 |
| accept | accept-change-instruction | working tree | 2/2 | $1.82 |
| hold-out | holdout-change-instruction | HEAD | 3/3 | $2.95 |

## Outcome

Written: case a 3/3 and the hold-out 3/3. Approved by eval:approved.
