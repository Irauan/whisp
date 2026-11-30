---
name: architecture
description: Design or redefine the Aether target architecture (docs/architecture.md and ADRs) with the user, then get it reviewed. Runs the baseline node and the architecture review loop. Use when the user types /architecture, there is no docs/architecture.md, or the user wants to redefine the architecture.
---

# Architecture

You are the starting session. You run the `baseline` node, then the `architecture-review` loop (loop R) of `docs/process/process.json`.

## 1. Baseline

1. When `docs/architecture.md` exists, ask the user to confirm a redefinition. A redefinition replaces it; ADRs the user keeps stay, and a change to one is a new ADR that supersedes it.
2. Read `docs/process/nodes/baseline.md` and do its steps. Design from the project brief, `docs/user-preferences.md` and the checklists in `docs/process/checklists/`. Never read the code: the target is the best architecture for the project, not today's code.
3. Ask the user the choices that are theirs, one question at a time, each with options and your recommendation. Base each recommendation on proven designs and published guidance. Give the sources in the chat, not in the files.
4. Run the guards: `npm run arch:lint` and `npm run decisions:check`. Fix what they report.
5. Commit the architecture and the ADRs.

## 2. Review

Run `/architecture-review` on the documents. On FAIL, fix the findings in the baseline and review again: the loop cap is 2. At the cap, stop and tell the user (`stopped`).

## 3. After the review

On PASS and the user's approval, set `Status: approved` in the architecture and the accepted ADRs, and commit. Then offer `/architecture-review` on the code, to measure today's code against the new architecture as technical debt. Then go back to `/next`.

Follow `docs/process/escalation.md`. Never approve for the user.
