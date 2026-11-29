# Hotfix lane

Owner: builder, then reviewer. Contract: `process.json`, node `hotfix`.

For a defect found after acceptance.

- HOT-1: Branch from `main`. Write a failing test, then the fix.
- HOT-2: A reviewer checks it. The user merges it to `main`.
- HOT-3: Sync `main` into each open milestone through `milestone-sync`.
- HOT-4: Count it as a defect after acceptance in the next retrospective.
