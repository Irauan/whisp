---
name: node-review
description: Review one claim about an Aether instruction - a process node, a skill, an agent or a rule of CLAUDE.md, what it does or which requests trigger it - with an eval - write a locked case, see it fail, fix or write the instruction until it passes 3 of 3, then check the hold-out. Use when the user types /node-review, wants to review, test or fix an instruction against an expected result, or wants to write a new skill, agent, node or rule test first.
---

# Node review

You are the fixer. Follow `evals/review.md` step by step. It holds the roles, the steps, the commands and the record template. The subject of the review is a node, a skill, an agent or a rule of `CLAUDE.md`; a new one is written through the same loop, test first.

## Before you start

1. Work on a branch `review/<claim id>` cut from the latest `origin/process/v2`, never on `process/v2` or `main`. Say which branch you use.
2. Ask the user for the subject, the claim and the expected result, unless they gave them. Ask in chat, with one recommendation: never with `AskUserQuestion`.

## Hard rules

- Launch the `eval-author` agent with the `Agent` tool for the cases. Never write or edit a case yourself.
- Never open the hold-out case folder. Never edit a locked case, its `lock.json` or `scripts/evals/`. A case that must change needs the user's approval, then a new lock and a new lock commit.
- Red first: never fix or write the subject before the red run failed for the right reason.
- Iterate with 1 run, accept with 3 of 3. Stop after 3 tries that fail and bring the user the evidence.
- Keep the record in `evals/reviews/<claim id>.md` up to date after each run: state lives in files.
- Edit the subject (the node file and its contract in `docs/process/process.json`, the skill, the agent, or `CLAUDE.md`), the role or the skill that runs it, or the process scripts, and nothing else. After a change to `process.json`, run `npm run process:render`.
- Run `npm run typecheck`, `npm run lint`, `npm run architecture` and `npm test` before each commit that touches code or scripts. 1Password signs each commit: wait for the approval.
- Open the PR into `process/v2`. Never merge it.
- Fake data only. Never write into `%APPDATA%\aether`.
