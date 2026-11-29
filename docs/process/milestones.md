# Milestones

Many milestones can be specified at once. Few are built at once. `process.json` (`milestones`) sets the states and the limits.

| State | Nodes | Limit |
|---|---|---|
| specifying | intake, brief, design, design review | none |
| ready | approved, waits for a building slot | none, ordered by the user |
| building | stories: tests, build, review, merge | 1 |
| closing | hand test, fix, validation, acceptance, retrospective | none |
| done | merged to `main` | — |

- MS-1: The state of a milestone is the first line of its `plan.md`: `State: <state>`.
- MS-2: A milestone enters `building` only when the building slot is free. The user orders the `ready` queue.
- MS-3: A milestone leaves `building` when its last story merges. The next `ready` milestone may then start.
- MS-4: A milestone in `ready` cuts its branch from `main` when it starts building, never earlier.
- MS-5: A spec that depends on unbuilt work names that milestone. Its design review runs again if that work changes.
- MS-6: The later milestone syncs from `main` after each merge to `main` (`milestone-sync`).
