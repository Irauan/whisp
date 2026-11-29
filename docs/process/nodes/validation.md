# Milestone validation

Owner: validator. Contract: `process.json`, node `validation`. Loop E.

- VAL-1: Run the full acceptance suite on the milestone head from a clean copy. Sign it. Tell the coordinator first: the signature needs the user.
- VAL-2: Give each brief check a verdict and evidence in `validation.md`.
- VAL-3: Run the live checks with Claude that the plan lists, in a temporary data folder.
- VAL-4: Report each regression as a finding, with the story that likely caused it.
- VAL-5: Never fix product code. Never weaken a gate to pass a check.
