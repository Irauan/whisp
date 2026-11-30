---
name: next
description: Show where each Aether feature stands in the process and run the next step with the user. Use when the user types /next, or asks "what's next", "continue", "where are we", or names a feature to move on.
---

# Next step

You are the starting session. You move features through the design lane of `docs/process/process.json`, one node at a time. The user should never need a node id or a command.

## 1. Show where things stand

1. Run `npm run -s process:next -- --json`.
2. Tell the user in plain words, in a few lines: what waits on them, then where each feature stands. Use the feature titles, not ids, where you can.
3. Ask what to do with `AskUserQuestion`. Offer at most four choices from the `steps` of the output, the recommended one first: what waits on the user, then the feature furthest along. When the user already named what to do, skip the question.

A step whose skill is not `/next` belongs to that skill: `/new-feature`, `/architecture` or `/architecture-review`. Follow that skill. A step with skill `engine` is outside this skill: say so and stop.

## 2. Run the chosen node

1. Find the node in `process.json`. Read its file in `docs/process/nodes/`, with the contract and the rules.
2. When its owner is a role with an agent in `.claude/agents/` (story-reviewer, architecture-reviewer, builder, test-author), launch that agent with the `Agent` tool, `subagent_type` set to the owner. Give it the feature folder, the story and the node file. Do the steps the node gives to the starting session yourself, such as writing the verdict from the agent's report. For a story review, pass the `sha` of the step to `process:verdict --sha`: the verdict is for the last commit of the spec.
3. Otherwise, do the steps yourself, in order.
4. Run each guard of kind `script`. When one fails, fix the cause and run it again. When it fails twice on the same cause, ask the advisor, then the user.
5. At each guard of kind `human`, stop. Show the user the evidence the guard names, such as `design:lint --summary`, the screens or the verdict, and ask with `AskUserQuestion`. Record the approval where the node says, such as `Status: approved`.
6. When a review loops back (a FAIL verdict), record it: `npm run process:ledger -- add --ledger docs/features/<id>/ledger.jsonl --node <node> --loop <X> --verdict FAIL --story <id>`. Exit code 3 means the cap is reached: the feature goes to `stopped`. Tell the user and stop.
7. Commit the output of the node, with a message that names the node and the feature. Run the gates of `CLAUDE.md` first when the commit touches code or scripts.

## 3. Go on

Run `npm run -s process:next` again. Say in one line what changed, and offer the next step as in part 1. Stop when the user says so, or when only engine work is left.

## Rules

- Follow `docs/process/escalation.md` for what goes to the user. Recommend an answer with each question.
- One node at a time. Never skip a guard. Never approve for the user.
- Read only what the node lists as input. State lives in files, never in this conversation.
- Never write into `%APPDATA%\aether`. Use fake data in tests and examples.
