# 0021 No acceptance job in CI

Date: 2026-12-03
Decided by: the user, in a session about PR #74 (`process/v2` into `main`).
Status: accepted. Replaces 0017, points 1, 5, 6 and 7.
Kind: process

## Context

- Under 0017, the CI job `acceptance` checks the evidence of a local run, and the rulesets of `main` and of release branches require it.
- PR #74 changed no app code: only instructions, evals and process tooling. Its `acceptance` check failed, because the evidence was for an older tree. Only a new signed full run on Windows could fix it.
- The ruleset of `main` has no bypass, so the PR could not merge. The user decided to remove the check from CI.

## Decision

1. CI has no `acceptance` job. The workflow runs `typecheck`, `lint`, `unit`, `architecture` and `lock`.
2. The rulesets of `main` and of release branches no longer require `acceptance`. The user removes it from the live rulesets on GitHub. This session cannot write rulesets.
3. The acceptance tests still run locally, as the build and the validation nodes say: the story scope (`npm run acceptance:story`) and the signed full suite (`npm run acceptance -- --sign`). Their evidence files stay; nothing checks them in CI.
4. `scripts/acceptance-evidence.mjs` and record 0020 stay, so a CI check can come back without new tooling.

## Consequences

- A PR can merge without proof that the acceptance tests passed on its code. The reviewer and the user must ask for the evidence.
- A regression in the app shows at the next local run, not at the merge.
- The rulesets on GitHub and `.github/rulesets/*.json` must match. Until the user removes `acceptance` from the live rulesets, every PR waits for a check that never runs.
