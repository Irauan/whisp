# Process changelog

Each entry: version, date, what changed, why, and who approved it.

## 2.0.0, 2026-11-28

- The process becomes a graph: `process.json` with nodes, edges, loops, roles and budgets. One file per node.
- Budgets move from the whole milestone to the loops. Reason: the milestone cap rose seven times in m0, m1 and m1b.
- New budgets for instructions (words per file and per role) and for learnings (rules per node, per milestone and in total).
- Deterministic guards become scripts. `scripts.md` lists the built and planned ones.
- New nodes: intake, fix, hotfix, process change, milestone sync, waiting, stopped.
- Every rule gets an id.
- Built: all 20 process scripts in scripts/process/, with tests in tests/process/. No guard of kind script is prose any more.
- Node files show their contract, rendered from process.json by process:render. process:check fails on a stale block.
- CLAUDE.md: one command before each commit (process:prepush) and worktree:check before a checkout.
- Cutover: CLAUDE.md and the role files point to docs/process/. docs/process.md is removed. user-preferences.md keeps the patterns; the answers move to user-answers.jsonl.
- Milestone states: many specifying, one building, any closing. The user set the building limit to 1 on 2026-11-29, as one line of config (`milestones.limits.building`).
- Every open milestone migrates to 2.0. Asked by the user on 2026-11-29.
- Asked by the user on 2026-11-28. Active when the user merges it to main.
