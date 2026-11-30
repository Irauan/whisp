---
name: architecture-review
description: Review the Aether architecture documents (docs/architecture.md and ADRs), or measure the code against them as technical debt. Use when the user types /architecture-review, asks for an architecture review or a conformance check, or after the architecture or an ADR changes.
---

# Architecture review

You are the starting session. The `architecture-reviewer` agent judges; you write the files it cannot.

## 1. Choose

Ask the user, unless they already said it or `process:next` asked for a review:

- **The documents**: judge `docs/architecture.md` and the ADRs (node `architecture-review`). Recommended after each change.
- **The code**: measure the code against the accepted rules and ADRs (node `architecture-conformance`).

## 2. The documents

1. Launch the `architecture-reviewer` agent with the `Agent` tool. Tell it to follow `docs/process/nodes/architecture-review.md`, and whether to review the whole document (first review, or the user asked) or the change since the last review.
2. When its report lacks the verdict file, write it: `npm run process:verdict -- --node architecture-review --verdict PASS|FAIL --criteria AR-1=pass,...` with its findings.
3. Show the user the verdict: each failed criterion and finding, in plain words. On FAIL, the findings go back to who wrote the change (`/architecture` or the feature design). On PASS, ask the user to approve; on approval set `Status: approved`.
4. Run `npm run arch:lint -- --review-due` and commit the verdict.

## 3. The code

1. Launch the `architecture-reviewer` agent. Tell it to follow `docs/process/nodes/architecture-conformance.md`.
2. Write its report to `docs/architecture-reviews/conformance-<date>.md`.
3. Add each gap as a debt item: `npm run backlog -- add --debt --text <gap> --source <report> --rule <id> --evidence <file:line> --fix <fix> --size S|M|L`.
4. Show the user the items and ask for the priority of each. Run `npm run backlog` and commit.

Then go back to `/next`. Follow `docs/process/escalation.md`. Never approve for the user.
