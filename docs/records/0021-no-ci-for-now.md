# 0021 No CI jobs for now

Date: 2026-12-03
Decided by: the user, in a session about PR #74 (`process/v2` into `main`).
Status: accepted, until the user brings CI back. Replaces 0017, points 1, 5, 6 and 7.
Kind: process

## Context

- Under 0017, the CI job `acceptance` checks the evidence of a local run, and the rulesets of `main` and of release branches require it with `typecheck`, `lint`, `unit`, `architecture` and `lock`.
- PR #74 changed no app code: only instructions, evals and process tooling. Its `acceptance` check failed, because the evidence was for an older tree. Only a new signed full run on Windows could fix it.
- The ruleset of `main` has no bypass, so the PR could not merge.
- The user first removed the acceptance job, then decided to remove every CI job and set CI up again later.

## Decision

1. The repository has no GitHub Actions workflow: `.github/workflows/ci.yml` is deleted.
2. The rulesets of `main` and of release branches require no status check. Signed commits, a PR, no force push and no deletion stay. The user removes the required checks from the live rulesets on GitHub; this session cannot write rulesets.
3. The script `ci` in `process.json` is `planned`. The build guard "CI is green" names it, and cannot pass until CI is back.
4. The local gates stay: `npm run process:prepush` (typecheck, lint, architecture, process check, `eval:first`, unit, lock), and the local acceptance runs with their evidence (BUILD-4, VAL-1).
5. `scripts/acceptance-evidence.mjs`, `scripts/check-lock.mjs` and record 0020 stay, so CI can come back without new tooling.

## Consequences

- A PR can merge with no check on GitHub. The gates run only where someone runs `process:prepush` and the acceptance tests.
- `merge-guard` (`process:merge`) refuses a story PR with "no CI checks reported", so the engine cannot merge stories until CI is back or the guard changes.
- The rulesets on GitHub and `.github/rulesets/*.json` must match. Until the user removes the required checks from the live rulesets, every PR to `main` and to release branches waits for checks that never run.
- When CI comes back: restore `ci.yml` from git history, set `ci` to `built`, add the required checks back to both ruleset files, and restore the test in `tests/rulesets/rulesets.test.ts` that ties the required checks to the jobs.
