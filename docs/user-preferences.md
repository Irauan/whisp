# User preferences

Status: started on 2026-11-27 from the answers of m0-gates and m1-chat. Split on 2026-11-28: the answers moved to `user-answers.jsonl`.

The advisor reads this file before each decision (`docs/process/escalation.md`). It predicts from it if the user likely disagrees.

## How to use this file

- Match a new choice to the patterns below. When one matches, predict the same answer.
- When no pattern matches, or two conflict, predict a disagreement and escalate.
- The coordinator adds each answer to `user-answers.jsonl`. A pattern changes only in the retrospective. At most 15 patterns.

## Patterns

1. The user accepts a clear recommendation with its trade-offs. In m0 and m1 the user chose the recommendation in all but two of about 60 questions.
2. The user asks for the impact when a question does not give it. Give the impact of each option in one line.
3. The user closes a security or data gap instead of accepting it.
   - Examples: the count in known violations, the base copy of the lock check, trust per profile, the trust question for a folder with hooks or MCP servers.
4. The user keeps the scope small now and extends it later, when a later extension needs no rebuild.
   - Examples: read-only drafts in S2, one account UI in m1, worktrees and projects out of m1.
5. The user prefers rules in code over rules in the database when a database rule needs a table rebuild to change.
   - Example: the check on the provider kind moved to zod.
6. The user protects data that a running or past session depends on.
   - Examples: snapshot of the provider at the first start, lock the Claude folder once used.
7. The user chooses the cost-aware model split: Sonnet builder, Opus for the checks. The user chose this over the recommendation of an Opus builder.
8. The user owns the domain terms. A rename of a domain term goes to the user.
   - Example: Workspace became Profile, and Root became Workspace directory.
9. The user wants less attention during the execution. Settle questions in the design review, not in the middle of a story.
10. The user follows the patterns of Claude Code, the Claude desktop app and the GitHub app for the chat UI.
    - Examples: a slim composer like the GitHub app, cards inline in the transcript like Claude Code, answered cards like the Claude desktop app.
11. The user wants a clean chat frame. Facts and controls stay out of the header and the dock when the transcript or the composer can hold them.
12. The user corrects a rule that a writer applied too widely. Apply a UI rule only to the case the user named.
    - Example: radio rows apply to AskUserQuestion only; permission cards keep buttons.
13. The user wants each closed question to say why: the answer, or the reason it got no answer.
