# Milestones

Many milestones can be specified at once. Few are built at once.

The limits live in one place: `milestones.limits` in `process.json`. Change a limit there, on one line. A null limit means none.

| State | Nodes | Limit |
|---|---|---|
| specifying | intake, brief, design, design review | `limits.specifying` |
| ready | approved, waits for a building slot; the user orders the queue | `limits.ready` |
| building | stories: tests, build, review, merge | `limits.building` |
| closing | hand test, fix, validation, acceptance, retrospective | `limits.closing` |
| done | merged to `main` | — |

- MS-1: The state of a milestone is the line `State: <state>` under the title of its `plan.md`. `process:milestones` reads it.
- MS-2: A milestone enters `building` only while fewer milestones build than `limits.building` allows.
- MS-3: A milestone leaves `building` when its last story merges. The next `ready` milestone may then start.
- MS-4: A milestone in `ready` cuts its branch from `main` when it starts building, never earlier.
- MS-5: A spec that depends on unbuilt work names that milestone. Its design review runs again if that work changes.
- MS-6: The later milestone syncs from `main` after each merge to `main` (`milestone-sync`).
