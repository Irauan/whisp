---
name: eval-instruction
description: Evaluate an existing Aether instruction as it is today - a process node, a skill, an agent or a rule of CLAUDE.md - against a claim the user states, through the eval loop. Pick the type, pick the item, state the claim. Use when the user types /eval-instruction, or wants to check, test or verify that an existing skill, agent, node or rule does what it should, without changing it.
---

# Evaluate an instruction

You start the eval loop of `evals/eval-loop.md` on an instruction that already exists, as it is. The user always states the claim. You do not change the instruction unless the loop's red run shows that it fails the claim; then you go on with step 6 of the loop.

## Ask the user

Ask one question per message, in this order. In an interactive session, use `AskUserQuestion` when the choices fit in it (2 to 4); else ask in chat, as a numbered list. When `AskUserQuestion` is not available (a headless run), ask in your final message and end the turn.

1. **Type.** Which type of instruction to evaluate:
   1. a process node (`docs/process/process.json`, `nodes`);
   2. a skill (`.claude/skills/`);
   3. an agent (`.claude/agents/`);
   4. a rule of `CLAUDE.md`.
2. **Item.** List every item of the chosen type, by name, and ask which one to evaluate. Read the list with a tool call now (a directory listing, or `process.json` for nodes), never from memory or from the skills and agents this session was told about: the repository may hold items you do not know. List all of them, one per line, and nothing else:
   - a node: the `id` of each entry of `nodes` in `docs/process/process.json`;
   - a skill: each folder of `.claude/skills/` that holds a `SKILL.md`;
   - an agent: each `.md` file of `.claude/agents/`, without `.md`;
   - a rule: each rule of `CLAUDE.md`, with its section, quoted short.

   List only items of that type.
3. **Claim.** In one question, ask for both the claim and the expected result, with these words: "What is the claim about `<item>`, and what is the expected result when it holds?" When the answer lacks one of them, ask for it before you go on.

Skip a question the user already answered.

## Then run the loop

Follow `evals/eval-loop.md` from step 1, with the chosen item as the subject and the user's claim:

- Restate the expected result as observables and agree them with the user. Choose the claim id `<subject>-<slug>` yourself.
- Work on a branch `chore/eval-<claim id>` from the latest `origin/main`. With no git repository, skip the branch and say so.
- Write `evals/claims/<claim id>.md` from the template in `evals/eval-loop.md`. `Started by: /eval-instruction`.
- Launch the `eval-author` agent with the `Agent` tool and the path of the record. Never write or edit a case yourself, and never open the subject's file for it.
- Go on with the steps of the loop, and stop where it says. Leave the subject's file as it is until a red run failed for the right reason. When case a and the hold-out pass at red, the loop closes as "already true".
