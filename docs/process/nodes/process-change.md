# Process change

Owner: coordinator. Contract: `process.json`, node `process-change`.

- PROC-1: Change the process only after the user approves the rule.
- PROC-2: Change `process.json` and the node file in one PR to `main`. Add a `CHANGELOG.md` entry with the rule id, the reason and the cases.
- PROC-3: `process:check` must pass. A rule that breaks a budget replaces another rule.
