# Story merge

Owner: coordinator. Contract: `process.json`, node `merge`. Loop I.

- MERGE-1: Merge only through `merge:guard`. It squashes to `milestone/<id>`.
- MERGE-2: Start a story when the stories it needs are merged. At most three build at once.
- MERGE-3: Stories that touch the same areas merge one at a time. The later one updates its branch and reruns CI.
- MERGE-4: A story that needs an unmerged story waits for its squash, or plans one rebuild after it.
- MERGE-5: Give each worktree its own branch, pushed to GitHub. Never check out a branch another worktree holds.
