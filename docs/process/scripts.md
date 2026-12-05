# Scripts

A deterministic step runs as a script, not as prose. `process.json` lists each script. Each one has tests in `tests/process/`, and the `unit` job runs them.

| Script | Node | What it enforces |
|---|---|---|
| `process:check` | all | Graph shape, contracts, map, backlog, budgets |
| `process:next` | all | Where each feature stands, what waits on the user, the next node |
| `process:map` | all | Generates `map.html` from `process.json` and `map.json` |
| `backlog` | backlog | Items and stories with their states and priorities |
| `engine:next` | backlog | The next story: priority, needs done, no shared area, a free slot |
| `process:regression` | regression | Full suite on a release branch; failures become stories |
| `process:render` | all | Copies each node's contract from `process.json` into its file |
| `process:intake` | intake | Fresh checkout, feature states, open items to carry over |
| `process:features` | intake, merge | states against `features.limits`; one owner per domain |
| `process:estimate` | intake | Forecast of runs |
| `brief:lint` | brief | Project or feature template; goals, check ids, deferred features, carried items, probes |
| `design:lint` | feature design | stories.json schema, coverage, cycles, glossary on screens, owned writes, answers (`--approved`), ADRs; `--summary` |
| `spec:lint` | story design | Spec sections, the story in stories.json, glossary terms, mockups, renamed terms, named paths in the areas |
| `tests:lint` | tests | Each acceptance test names a brief check |
| `tests:red` | tests | Each new acceptance test fails |
| `process:prepush` | build | Typecheck, lint, architecture, process check, test first for new instructions (`eval:first`), claims lists keep their claims (`eval:claims`, decision 0023), approved instructions (`eval:approved`, report only until decision 0022 turns it strict), unit, lock |
| `process:verdict` | review | Writes the review verdict for one commit |
| `merge:guard` | merge, fix, prototype | PASS verdict for the head, green CI, milestone base, then squash; never a prototype branch |
| `proto:snapshot` | prototype | Scenarios on the prototype; each state as reduced HTML |
| `proto:compare` | review | Same scenarios on the built app match the snapshots |
| `worktree:check` | all | No checkout of a branch another worktree holds |
| `process:ledger` | all loops | Run records; loop caps (exit 3 stop, exit 4 brief) |
| `sync:check` | milestone sync | The sync tree equals the source |
| `validation:lint` | validation | Each brief check has a verdict and evidence |
| `decisions:collect` | acceptance | Advisor decisions of merged PRs, in one file |
| `acceptance:packet` | acceptance | One file for the user's decision |
| `decisions:check` | baseline | Decision names, dates and statuses |
| `arch:lint` | baseline, architecture review | Templates hold; `--review-due` needs a PASS review |
| `rules:usage` | retrospective | Citations per rule; rules to remove |

The code gates stay as they were: `typecheck`, `lint`, `architecture`, `test`, `lock`, `acceptance:story`, `acceptance`.

- SCR-1: Run the script, not a hand copy of it. When a script is wrong, fix the script.
- SCR-2: A new deterministic rule becomes a script with a test, not a text rule.
- SCR-3: A script change is a code PR. It needs a signed full acceptance run before it merges to `main`.
