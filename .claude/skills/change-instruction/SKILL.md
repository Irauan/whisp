---
name: change-instruction
description: Change an existing Aether instruction test first - a process node, a skill, an agent or a rule of CLAUDE.md - to a new claim, through the eval loop. Pick the type, pick the item, state the new claim; the cases are locked and run red on the current instruction before it changes. Use when the user types /change-instruction, or wants to change, fix or extend what an existing skill, agent, node or rule does.
---

# Change an instruction

You start the eval loop of `evals/eval-loop.md` to change an instruction that exists. The user always states the new claim: how the instruction should behave after the change. The change is made test first: locked cases, a red run that shows the current instruction failing the new claim, and only then the edit.

## Ask the user

Ask one question per message, in this order. In an interactive session, use `AskUserQuestion` when the choices fit in it (2 to 4); else ask in chat, as a numbered list. When `AskUserQuestion` is not available (a headless run), ask in your final message and end the turn.

1. **Type.** Which type of instruction to change:
   1. a process node (`docs/process/process.json`, `nodes`);
   2. a skill (`.claude/skills/`);
   3. an agent (`.claude/agents/`);
   4. a rule of `CLAUDE.md`.
2. **Item.** List every item of the chosen type, by name, read from the files now (never from memory), and ask which one to change:
   - a node: the `id` of each entry of `nodes` in `docs/process/process.json`;
   - a skill: each folder of `.claude/skills/` that holds a `SKILL.md`;
   - an agent: each `.md` file of `.claude/agents/`, without `.md`;
   - a rule: each rule of `CLAUDE.md`, with its section, quoted short.

   List only items of that type.
3. **New claim.** Ask how the item should behave after the change, and the result the user expects. The user may give both in one answer.

Skip a question the user already answered.

## Then run the loop

Follow `evals/eval-loop.md` from step 1, with the chosen item as the subject and the new claim:

- Restate the expected result as observables and agree them with the user. Choose the claim id `<subject>-<slug>` yourself.
- Work on a branch `chore/eval-<claim id>` from the latest `origin/main`. With no git repository, skip the branch and say so.
- Write `evals/claims/<claim id>.md` from the template in `evals/eval-loop.md`. `Started by: /change-instruction`.
- Launch the `eval-author` agent with the `Agent` tool and the path of the record. Never write or edit a case yourself, and never open the subject's file for it.
- Go on with the steps of the loop, and stop where it says. Do not edit the subject's file before the red run failed on a check of the new claim. Its other cases must pass again on the new hash (step 7), or it is no longer approved.
