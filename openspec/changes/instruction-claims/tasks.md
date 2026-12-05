# Tasks

## 0. Before

- [x] 0.1 The user approves this proposal (PROC-1)
- [ ] 0.2 Archive `instruction-evals` into `openspec/specs/` (its task 3.4), so the MODIFIED delta has a base

## 1. Scripts, test first (own PR, before any loop)

- [x] 1.1 Unit tests in `tests/evals/`: the approval scenarios of `instruction-approval` and the list scenarios of `instruction-claims`
- [x] 1.2 `scripts/evals/approved.mjs`: read `evals/claim-lists/`, approve only when every listed claim passes, name untested and unlisted claims
- [x] 1.3 `scripts/evals/claims.mjs` (`eval:claims`): list format, subject and path, duplicate ids, deleted claims and empty `dropped` against the merge base, reworded `says` reported
- [x] 1.4 Add `eval:claims` to `package.json` and `process:prepush`
- [x] 1.5 Run `evals/cases/engine/self-check`
- [x] 1.6 Record `docs/records/0023-instruction-claims.md` (amends the approval rule of 0022), `CHANGELOG.md` entry, `docs/process/scripts.md`, `evals/README.md`
- [ ] 1.7 Pull request into `main`, for the user to merge

## 2. Loop and lists

- [ ] 2.1 `evals/eval-loop.md`: the claim is on the list before the cases; the fixer never shrinks a list
- [ ] 2.2 Claims lists for the three skills, from the user: the menu or asks claim, done, and the trigger claim, not tested yet
- [ ] 2.3 New locks for the cases that carry a copy of `evals/eval-loop.md`, with the user's approval

## 3. The three skills, through `/change-instruction`

- [ ] 3.1 `/change-instruction`: asks for the claims list (one loop)
- [ ] 3.2 `/eval-instruction`: asks for the claims list (one loop)
- [ ] 3.3 `/new-instruction`: asks for the claims list (one loop)

## 4. Close

- [ ] 4.1 `eval:lock --since <lock commit>`, `eval:claims`, `eval:approved`, `process:prepush`
- [ ] 4.2 Pull request into `main`, for the user to merge
- [ ] 4.3 Archive this change into `openspec/specs/`
