# Projects, features and stories

A project has goals (`docs/project/brief.md`). A feature serves one and ships usable on its own.

| State | What happens | Limit |
|---|---|---|
| draft | proposed; no brief yet | none |
| specifying | brief, mockup or prototype, feature design, story design and review | `limits.specifying` |
| ready | its stories are ready in the backlog; none has started | `limits.ready` |
| building | at least one of its stories builds | `limits.building` |
| releasing | all stories done; release check and acceptance | `limits.releasing` |
| done | merged to `main` | none |
| dropped | the user dropped it | none |

Limits live in `features.limits` in `process.json`; null means none. `engine.slots` limits the stories across all features.

- MS-1: A feature is a folder `docs/features/<id>/` with `feature.json`: id, title, goal, state, owns. `process:features` reads it.
- MS-2: A release branch `release/<id>` starts from `main` when the first story of the feature starts.
- MS-3: Each story works on `feature/<id>-<story>`, or `bugfix/<id>-<story>`. It merges into `release/<id>`.
- MS-4: When every story is done, the feature enters `releasing`: regression, release check, acceptance.
- MS-5: One feature owns the writes of each domain in `owns`. Other features only read it.
- MS-6: Keep features small: skeleton first. Open branches cost syncs.
