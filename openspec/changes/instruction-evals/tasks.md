# Tasks

## 1. Loop and checks

- [x] 1.1 Rename `evals/review.md` to `evals/eval-loop.md`; records to `evals/claims/`
- [x] 1.2 Remove `/node-review`; point `eval-author` and the eval scripts at the new loop
- [x] 1.3 Add `eval:approved` (report-only in `process:prepush`) with unit tests
- [x] 1.4 Hash instruction files with CRLF read as LF
- [x] 1.5 Record 0022, changelog entry, process README and `scripts.md`
- [x] 1.6 Loop: one red run; acceptance by a passing try plus 2 runs (`evals/eval-loop.md`)
- [x] 1.7 Keep the skills' questions only in the skills: shorten record 0022, decision 2

## 2. The three skills, test first

- [x] 2.1 Claim records for `/eval-instruction`, `/new-instruction`, `/change-instruction`
- [x] 2.2 Cases by `eval-author`, approved by the user and locked
- [x] 2.3 Red runs: `/new-instruction` and `/eval-instruction` failed on the claim; `/change-instruction` passed (broken red, see design 3)
- [x] 2.4 After 1.7, on the new lock commit b1d1c3ef7190 (openspec/ left out of the snapshot), run the `/change-instruction` red once again
- [x] 2.5 Write the three skills; tries of 1 run, then 2 more runs
- [x] 2.6 Hold-outs (3 runs each). /eval-instruction and /new-instruction failed theirs; after a fix, fresh hold-outs (-c) passed 3/3 and the old ones 1/1. No other skill has trigger cases yet
- [ ] 2.7 Trigger claims for the three skills (the `Trigger` requirements), each through the loop

## 3. Close

- [x] 3.1 `eval:lock --since <lock commit>`, `eval:first`, `process:prepush`
- [x] 3.2 Pull request into `main`, for the user to merge
- [ ] 3.3 Evaluate the other 33 instructions with `/eval-instruction`, then turn on `--strict`
- [ ] 3.4 Archive this change into `openspec/specs/`
