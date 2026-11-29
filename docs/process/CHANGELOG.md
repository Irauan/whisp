# Process changelog

Each entry: version, date, what changed, why, and who approved it.

## 2.0.0-draft, 2026-11-28

- The process becomes a graph: `process.json` with nodes, edges, loops, roles and budgets. One file per node.
- Budgets move from the whole milestone to the loops. Reason: the milestone cap rose seven times in m0, m1 and m1b.
- New budgets for instructions (words per file and per role) and for learnings (rules per node, per milestone and in total).
- Deterministic guards become scripts. `scripts.md` lists the planned ones.
- New nodes: intake, fix, hotfix, process change, milestone sync, waiting, stopped.
- Every rule gets an id.
- Asked by the user on 2026-11-28. Not active until the user approves the cutover.
