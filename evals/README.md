# Evals

The eval engine runs one node of the process with its owner role, headless, on a snapshot of the repository. It grades each run with deterministic checks. Use it to check that a node does what it should, before and after a change to the node, its role, the model or the effort.

## Run

```
npm run eval                              # every case, on HEAD
npm run eval -- intake                    # the cases of one node, or one case id
npm run eval -- --ref process/v2          # the nodes as they are on another commit
npm run eval -- --from ../process-v2      # the nodes of a folder, uncommitted edits included
npm run eval -- intake --runs 1           # one run per case, for a quick look
npm run eval -- --dry-run --keep          # make the snapshots, print the claude command, run nothing
```

Each run:

1. Copies the repository at the ref, with no git history. It removes `evals/` and the evidence of past work (`docs/milestones`, reviews, ledgers, `tests/evidence`), so the agent cannot read the answer.
2. Runs `claude -p` in the copy as the node's owner role. A role with a file in `.claude/agents/` runs as that agent; the starting session runs as the main session. The model and the effort come from `process.json` unless the case sets them. Only the project settings load, and `APPDATA` points to a fake profile.
3. Grades the checks of the case against the copy and the transcript.

A case passes only when every run passes (3 by default). A case is `pass`, `flaky` (some runs pass), `fail` or `error`.

- Results: `evals/results/<run id>.json`, with scores, tokens, cost and the hash of the node, role and `process.json` that ran. Commit them.
- Transcripts: `evals/.runs/<run id>/`. They stay local: they hold local paths.
- Exit code: 0 when every case passes, 1 when one does not, 2 on a usage or case error.

## Write a case

One folder per case: `evals/cases/<node>/<case>/case.json`. The id is the folder under `evals/cases`.

```json
{
  "description": "One input with two features gives two draft briefs and a question on which goes first.",
  "node": "intake",
  "prompt_file": "input.md",
  "files": { "docs/project/brief.md": "project.brief.md" },
  "checks": [
    { "id": "two-briefs", "type": "glob_count", "glob": "docs/features/*/brief.md", "min": 2, "max": 2 },
    { "id": "asks-order", "type": "output_matches", "pattern": "which .* first", "scope": "all" },
    { "id": "lint", "type": "command", "run": "npm run -s brief:lint -- docs/features/usage-ring/brief.md" },
    { "id": "no-code", "type": "unchanged", "paths": ["src", "tests", "docs/process"] }
  ]
}
```

| Field | Meaning |
|---|---|
| `node` | The node id in `process.json`. Its owner is the role, unless `role` is set. |
| `claim`, `holdout` | The node review that wrote the case (`evals/reviews/<claim>.md`), and whether it is the hold-out. See `evals/review.md`. |
| `prompt` or `prompt_file` | What the role receives. For the starting session, a skill works: `/new-feature ...`. |
| `files` | Files to add to the snapshot: snapshot path → file in the case folder. Fake data only. |
| `remove` | More paths or globs to remove from the snapshot. |
| `ref` | Not read yet: every case runs on `--ref` or `--from`. |
| `model`, `effort` | Override the role's row in `process.json`. |
| `answers` | The user's answers: `{ "when": "<regex>", "answer": "<reply>", "optional": false }`. See below. |
| `runs`, `max_turns`, `timeout_min` | Defaults: 3 runs, no turn cap, 20 minutes. `max_turns` counts per turn of the dialog; `timeout_min` covers the whole dialog. |
| `node_modules` | Default true: the snapshot links the repository's `node_modules`, so `npm run` scripts work. |

Checks (each may have an `id` and a `why`):

| Type | Passes when |
|---|---|
| `output_matches`, `output_lacks` | A regex matches, or does not, the run's text: `scope` `all` (every message and question, the default) or `final`. |
| `file_exists`, `file_absent` | A path exists, or does not, after the run. |
| `file_matches` | A file matches a regex. |
| `glob_count` | The number of paths a glob matches is within `min` and `max`. |
| `unchanged` | The run changed nothing under these paths or globs. |
| `changed_only` | The run changed only files under these paths or globs. |
| `command` | A command in the snapshot exits with `exit` (default 0), and its output matches `output_matches`. |
| `tool_used` | The run used a tool (`AskUserQuestion`, `Agent`...) between `min` and `max` times. |

## Questions to the user

A headless run cannot use `AskUserQuestion`: `claude -p` disables it, and the role then asks in its final message. `tool_used` still counts the attempt.

Without `answers`, a question ends the run unanswered, and the checks grade what the run wrote and what it asked.

With `answers`, the case plays the user, so the run goes end to end. After each turn:

1. When unused answers match the turn's question (`when` against its `AskUserQuestion` attempts and its final message, case-insensitive), the run goes on in the same session (`claude -p --resume`). The reply is those answers, in case order, in plain text. Order does not matter: a node may ask in any order, or several things at once.
2. Else, when the turn ends on a question, the run fails: "unexpected question". A turn ends on a question when it tried `AskUserQuestion`, or when the last paragraph of its final message has a `?`. A closing offer ("Want me to...?") counts: give it an answer, or end the node without one.
3. Else the run is over. A required answer not used fails the run: "expected question not asked". Mark an answer `optional` when the node may decide without asking.

Each answer is used once, so the list also caps the turns. These two failures appear as one more check, `answers`. The other checks grade the snapshot and the text of every turn at the end. The tokens and cost of a run add up every turn; each turn costs more. A run's transcripts are `<case>-r<n>.jsonl`, then `.t2.jsonl`, `.t3.jsonl` for the next turns.

```json
"answers": [
  { "when": "which feature .* first", "answer": "usage-ring" },
  { "when": "approve", "answer": "Approve" }
]
```

## Lock

`npm run eval:lock -- <case id> ...` writes `lock.json` in each case folder: the hash of every file of the case. `npm run eval` refuses a locked case whose files changed. `npm run eval:lock` checks every lock; `--since <commit>` also fails when anything under `evals/cases` or `scripts/evals` changed since that commit. A locked case changes only on the user's approval, with a new lock. The node review (`evals/review.md`, skill `/node-review`) locks its cases before it fixes the node.

`evals/cases/engine/self-check` checks the engine itself: run it after a change to `scripts/evals/`.
