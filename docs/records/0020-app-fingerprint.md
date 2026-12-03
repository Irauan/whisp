# 0020 An app fingerprint for the acceptance evidence

Date: 2026-12-03
Status: proposed. The user decides. Amends 0017, point 4, once accepted.
Kind: process

## Context

- Under 0017, the evidence fingerprint covers every file in git except `docs/**` and `tests/evidence/**`.
- So a change that only touches instructions, evals or process tooling makes the evidence stale. Examples are a skill in `.claude/skills/`, an eval case or `scripts/evals/`.
- PR #74 (`process/v2` into `main`) changed nothing in the app, and its `acceptance` check still failed: "The evidence is for other code". It needs a new signed full run of about 6 minutes.
- Neither the app nor the acceptance tests read these paths:
  - `.claude/` (the `.claude` paths in `src/` and `tests/acceptance/` are fixture workspaces, not this repository's folder);
  - `evals/`, `scripts/evals/`, `scripts/process/`, `tests/evals/`, `tests/process/`;
  - `CLAUDE.md`, `README.md`.

## Options

1. **Keep 0017 as it is.** Each instruction or tooling change to `main` needs a new signed full run. It is simple and costs about 6 minutes per such PR.
2. **A second fingerprint of what the app reads.** The evidence holds when either fingerprint matches. Instruction-only PRs keep their evidence.
3. **Replace the fingerprint with the app fingerprint.** This is the same as 2, but evidence written before this record would stop holding at once, and the transition PR could not pass the old checker.

## Decision

Option 2.

1. The evidence gets `app_fingerprint`, next to `fingerprint`. It is the hash of the git tree without the paths of 0017 and without:
   - `.claude/`, `evals/`, `scripts/evals/`, `scripts/process/`, `tests/evals/`, `tests/process/`;
   - `CLAUDE.md`, `README.md`.
2. In `package.json`, the app fingerprint leaves out each npm script that only runs one file under `scripts/evals/` or `scripts/process/`, with plain arguments (`node scripts/evals/first.mjs`). Every other field and script counts, dependencies included.
3. The CI check holds when `fingerprint` or `app_fingerprint` matches the PR head. Evidence without `app_fingerprint` (written before this record) holds only on `fingerprint`.
4. `scripts/acceptance-evidence.mjs` stays inside both fingerprints, so a change to the check still needs a new run.
5. A new path that the app or the acceptance tests read must never be added under an excluded path.

## Consequences

- An instruction, eval or process-tooling PR keeps the evidence of the last full run. The signature still covers the evidence file, so the user's approval of that run still counts.
- A test, `tests/architecture/acceptance-evidence.test.ts`, keeps each excluded path out of the app fingerprint, and keeps `src/`, `tests/acceptance/`, the checker and the rest of `package.json` in.
- 0017, point 7: CI runs the checker from the base branch. So the app fingerprint helps only after this record reaches `main`. The PR that brings it still needs a full signed run. That run writes both fingerprints, so the old checker on `main` passes it.
- Risk: someone moves code that the app reads under an excluded path. Point 5 and the review guard against it.
- Applied to the history: `985fc05` (the last signed run), `main` and `process/v2` (with #73) have the same app fingerprint.
