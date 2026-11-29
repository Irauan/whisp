# Milestones

A milestone is a feature. You specify its stories together and accept it in one release. Development sees only stories.

| State | What happens | Limit |
|---|---|---|
| specifying | intake, brief, feature mockup and prototype, feature design; story design and story review per story | `limits.specifying` |
| ready | its stories are ready in the backlog; none has started | `limits.ready` |
| building | at least one of its stories builds | `limits.building` |
| releasing | all its stories are done; release check and acceptance | `limits.releasing` |
| done | merged to `main` | — |

The limits live in `milestones.limits` in `process.json`. A null limit means none. The engine slots (`engine.slots`) limit the stories, across all milestones.

- MS-1: The state of a milestone is the line `State: <state>` under the title of its `feature.spec.md` (`plan.md` before 2.5). `process:milestones` reads it.
- MS-2: A release branch `release/<id>` starts from `main` when the first story of the milestone starts.
- MS-3: Each story works on `feature/<id>-<story>`, or `bugfix/<id>-<story>` for a regression or a defect. It merges into `release/<id>`.
- MS-4: When every story is done, the milestone enters `releasing`: regression, release check, acceptance.
- MS-5: After a merge to `main`, each open release branch syncs from `main` (`milestone-sync`).
- MS-6: Keep a milestone small. Each open branch costs a sync after every release.
