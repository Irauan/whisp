# Scripts

A deterministic step runs as a script, not as prose. `process.json` lists each script and whether it is built.

## Built

| Script | Guard |
|---|---|
| `npm run typecheck`, `lint`, `architecture`, `test` | Code gates |
| `npm run lock` | Locked tests unchanged |
| `npm run acceptance:story` | Story evidence |
| `npm run acceptance -- --sign` | Signed full evidence |
| `npm run process:check` | Graph shape, instruction and learning budgets |
| `npm run process:ledger -- add\|resume\|status --ledger <file>` | Loop caps; exit 3 means stop, exit 4 means back to the brief |
| `npm run process:estimate -- --stories <n> [--ledger <file>]` | Forecast for the brief |

## Planned, in build order

| # | Script | Replaces this prose today | Node |
|---|---|---|---|
| 3 | `merge:guard` | "Merge after a reviewer PASS" | merge |
| 4 | `process:verdict` | Reviewer report in the conversation | review |
| 5 | `process:prepush` | Four "run X before each commit" lines | build |
| 6 | `process:intake` | "Read the files first", branch checks | intake |
| 7 | `brief:lint`, `spec:lint` | "All sections filled", coverage map | brief, design |
| 8 | `decisions:collect` | Copy advisor decisions by hand | acceptance |
| 9 | `acceptance:packet` | Evidence, deviations and decisions in many files | acceptance |
| 10 | `sync:check` | "git diff must be empty" | milestone sync |
| 12 | `worktree:check` | "Never switch to a branch another worktree holds" | all |
| 13 | `tests:lint`, `validation:lint`, `decisions:check`, `rules:usage` | Smaller checks | tests, validation, retrospective |

- SCR-1: Until a script is built, the owner of its node runs the check by hand and says so in the PR.
- SCR-2: Each script has a vitest test in `tests/process/`, and the `unit` job runs it.
- SCR-3: A script change is a code PR. It needs a signed full acceptance run before it merges to `main`.
