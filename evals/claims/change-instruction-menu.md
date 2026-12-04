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

## Outcome

(open)
