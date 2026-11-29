# Design, plan and specs

Owner: starting session. Contract: `process.json`, node `design`. Template: `templates/spec.md`.

Settle the choices the user would question before execution starts.

- DES-1: Write one spec per story in `docs/milestones/<id>/stories/<story>.md`.
- DES-2: Show each screen change as a static HTML mockup with fake data. Show the empty, loading, error and filled states. Mark each change.
- DES-3: Each story lists the areas it touches and the stories it needs. The coordinator dispatches from this list.
- DES-4: List each open choice with options, a recommendation, the impact of each, and whether it is hard to revert.
- DES-5: An architecture change is part of the plan. Update `docs/architecture.md` in the same PR.
- DES-6: When the user renames a term, search every spec for the old term before the test author starts.
- DES-7: The first stories form a walking skeleton. After it merges, the coordinator sends the user a demo and continues.
