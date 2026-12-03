# 0017 Acceptance evidence instead of acceptance runs in CI

Date: 2026-11-28
Decided by: the user, in a coordinator session about the speed of stories. The advisor (Fable) reviewed the design.
Status: accepted
Kind: process

## Context

CI ran the acceptance tests on every push of a story PR. A run took 6 to 13 minutes. Story M2.S1 had four pushes, so CI waits added about 30 minutes. The builder and the reviewer also ran the same scope on their machines. The user wants unit-level gates in CI and one run of the acceptance tests.

## Decision

1. CI does not run the acceptance tests. The CI job `acceptance` checks evidence of a local run. The job keeps its name, so the rulesets stay as they are.
2. One role runs each scope. The builder runs the story scope (`npm run acceptance:story`). The validator runs the full suite (`npm run acceptance -- --sign`). The reviewer checks the evidence and runs no acceptance tests.
3. A run writes `tests/evidence/<branch>.json` for a story, or `tests/evidence/full.json` for the full suite. The reporter `scripts/evidence-reporter.mjs` writes the tests. Nobody writes evidence by hand.
4. The evidence holds a fingerprint of the code: the git tree without `docs/**` and `tests/evidence/**`. A run writes no evidence when the working copy has changes.
5. The CI check (`scripts/acceptance-evidence.mjs check`) fails when:
   - the fingerprint differs from the PR head;
   - the scope differs from the scope that CI computes;
   - a test of the scope is missing, or an extra test is present;
   - a test did not pass on the first try.
6. On a PR to `main`, the evidence is the full suite. It needs a signature of a key in `.github/allowed_signers`. The signature uses the SSH signing key of git, with the namespace `aether-regression`. 1Password asks the user to approve it.
7. The job runs the base copies of the checker, the reporter, the scope script and the signers. So a PR cannot weaken the check that judges it. When the base has no checker, the job runs the tests of the PR, as before.
8. A push and a manual run check no evidence. The PR checked the same code before the merge.
9. The builder guard blocks `Edit` and `Write` on the evidence and on the files that write and check it.
   - Replaced by the user on 2026-11-29: the guard hook never ran, so it is removed. The CI job and the reviewer (REV-5) protect these files.
10. Replaced by the user on 2026-12-03: CI has no `acceptance` job, and the rulesets do not require it. Points 1, 5, 6 and 7 no longer apply. See record 0021.

## Consequences

- A story PR needs a new run after each code change. A change of `docs/**` only keeps the evidence.
- A regression between two stories shows at the next story run or in step 7, not at the merge.
- Evidence makes faking hard, not impossible. An agent could forge a well-formed file. For `main`, the signature prompt makes that visible to the user.
- Each story leaves one small file in `tests/evidence/`.
