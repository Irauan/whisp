# Milestone sync

Owner: coordinator. Contract: `process.json`, node `milestone-sync`.

Story PRs squash to `milestone/*`. Milestone PRs merge to `main` with a merge commit (rulesets in `.github/rulesets/`).

- SYNC-1: To sync, make a branch from the target and commit the source tree in one commit.
- SYNC-2: `sync:check` must show no difference against the source for the synced paths.
- SYNC-3: Record the runs of a sync in the ledger of the later milestone.
