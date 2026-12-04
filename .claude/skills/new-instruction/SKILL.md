---
name: new-instruction
description: Write a new Aether instruction test first - a process node, a skill, an agent or a rule of CLAUDE.md - through the eval loop. Pick the type, give the name, state the claim; the cases are locked and run red before the instruction exists. Use when the user types /new-instruction, or wants to add, create or write a new skill, agent, node or rule.
---

# New instruction

You start the eval loop of `evals/eval-loop.md` for an instruction that does not exist yet. The user always states the claim. The instruction is written test first: claim, locked cases, a red run that shows it missing, and only then its file.

## Ask the user

Ask one question per message, in this order. In an interactive session, use `AskUserQuestion` when the choices fit in it (2 to 4); else ask in chat, as a numbered list. When `AskUserQuestion` is not available (a headless run), ask in your final message and end the turn.

1. **Type.** Which type of instruction to write:
   1. a process node (`docs/process/process.json`, `nodes`);
   2. a skill (`.claude/skills/`);
   3. an agent (`.claude/agents/`);
   4. a rule of `CLAUDE.md`.
2. **Name.** What the new instruction is called: a lowercase id with hyphens, such as `release-notes`. Check that no instruction of that type has this name yet; if one does, say so and ask again, or offer `/change-instruction`.
3. **Claim.** In one question, ask for both the claim and the expected result, with these words: "What is the claim about `<name>` (what it should do, or which requests should pick it), and what is the expected result when it holds?" When the answer lacks one of them, ask for it before you go on.

Skip a question the user already answered.

## Then run the loop

Follow `evals/eval-loop.md` from step 1, with the new instruction as the subject and the user's claim:

- Restate the expected result as observables and agree them with the user. Name any new output, such as a file. Choose the claim id `<subject>-<slug>` yourself.
- Work on a branch `chore/eval-<claim id>` from the latest `origin/main`. With no git repository, skip the branch and say so.
- Write `evals/claims/<claim id>.md` from the template in `evals/eval-loop.md`. `Subject: <kind> <name> (new)`, `Started by: /new-instruction`.
- Launch the `eval-author` agent with the `Agent` tool and the path of the record. Never write or edit a case yourself.
- Go on with the steps of the loop, and stop where it says. Do not create the instruction's file, or any part of it, before the red run of its locked case failed because it is missing. `eval:first` checks this.
