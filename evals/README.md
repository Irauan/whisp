# Evals

The eval engine runs one instruction, headless, on a snapshot of the repository, and grades each run with deterministic checks. The instruction is the case's **subject**: a node of the process, a skill, an agent or a rule of `CLAUDE.md`. Use it to check that an instruction does what it should, before and after a change to it, its role, the model or the effort, and to check that a plain request picks the right skill or agent (a trigger case).

## Run

```
npm run eval                              # every case, on HEAD
npm run eval -- intake                    # the cases of one subject (node, skill, agent or rule id), or one case id
npm run eval -- skill:next                # the cases of one subject, by kind and id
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

One folder per case. The id is the folder under `evals/cases`:

- a node: `evals/cases/<node>/<case>/case.json`;
- a skill, an agent or a rule: `evals/cases/skills/<name>/<case>/`, `evals/cases/agents/<name>/<case>/`, `evals/cases/rules/<slug>/<case>/`.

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
| `node`, `skill`, `agent` or `rule` | The subject: exactly one. A node runs as its owner in `process.json`. A skill (`.claude/skills/<name>/SKILL.md`) and a rule of `CLAUDE.md` (a slug you choose) run as the starting session. An agent (`.claude/agents/<name>.md`) runs as itself, with its row in `process.json` when it has one, else with its own frontmatter; its file must exist when it runs as itself. `role` runs any subject as that role. |
| `claim`, `holdout` | The eval loop that wrote the case (`evals/claims/<claim>.md`), and whether it is the hold-out. See `evals/eval-loop.md`. Only a case with a `claim` approves its subject. |
| `prompt` or `prompt_file` | What the role receives. For the starting session, a skill works: `/new-feature ...`. |
| `files` | Files to add to the snapshot: snapshot path → file in the case folder. Fake data only. |
| `remove` | More paths or globs to remove from the snapshot. |
| `ref` | Not read yet: every case runs on `--ref` or `--from`. |
| `model`, `effort` | Override the role's row in `process.json`. |
| `answers` | The user's answers: `{ "when": "<regex>", "answer": "<reply>", "optional": false }`. See below. |
| `max_turns_ok` | The turn cap ends the run without an error. Needs `max_turns`. For trigger cases. |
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
| `tool_used` | The run used a tool (`AskUserQuestion`, `Agent`...) between `min` and `max` times. With `input`, only the calls whose input fields match these regexes count: `{ "subagent_type": "^reviewer$" }`. |
| `skill_used` | The run picked the skill `skill` with the Skill tool between `min` (default 1) and `max` times. The name must match exactly. A prompt that types `/name` is not a pick. |

## Trigger cases

A trigger case checks the `description` of a skill or an agent: does a plain request pick it, and does a nearby request leave it alone? Write the prompt as a user would, never as `/name`. Write both kinds: requests that should pick the subject (`skill_used` with `min: 1`) and requests that should not (`max: 0`), so a description that grabs everything fails too.

Set `max_turns: 1` and `max_turns_ok: true`: the run stops right after the pick, so a trigger case costs a few cents and the skill never runs to the end. For an agent, the trigger is the session that should delegate to it: set `"role": "starting-session"` (or the role that delegates) and check its `Agent` call, `{ "type": "tool_used", "tool": "Agent", "input": { "subagent_type": "^reviewer$" } }`. Its `max_turns` must leave room for the turns before the call.

```json
{
  "description": "Asking where the features stand picks /next.",
  "skill": "next",
  "prompt": "Where are we with the usage ring? What do I do now?",
  "max_turns": 1,
  "max_turns_ok": true,
  "checks": [{ "id": "picks-next", "type": "skill_used", "skill": "next", "why": "A status question picks /next." }]
}
```

A run sees the project's skills and the built-in ones, not the user's own: the competition is the same on every machine.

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

`npm run eval:lock -- <case id> ...` writes `lock.json` in each case folder: the hash of every file of the case. `npm run eval` refuses a locked case whose files changed. `npm run eval:lock` checks every lock; `--since <commit>` also fails when anything under `evals/cases` or `scripts/evals` changed since that commit. A locked case changes only on the user's approval, with a new lock. The eval loop (`evals/eval-loop.md`, skills `/eval-instruction`, `/new-instruction` and `/change-instruction`) locks its cases before it fixes or writes the instruction.

## Test first

`npm run eval:first` (a step of `process:prepush`) fails when a skill, agent or node is new since the base (the merge base with `origin/main`, or `--base`) and did not come test first. It needs:

1. a case whose subject is the new instruction, locked, and its lock unbroken;
2. a red run of that locked case while the instruction did not exist: a result in `evals/results/` whose case has the same `lock` hash, with a run that did not pass, whose `versions.subject` is null, and that failed on its checks or on the missing file (a timeout is no red).

The evidence is content, not commits: a squash or a rebase keeps it. Each result records the `lock` of each case for this.

A new rule of `CLAUDE.md` is not checked: the loop in `evals/eval-loop.md` still applies to it.

## Claims lists

Each instruction has at most one claims list: every claim the user says it must meet (decision 0023). The user states each claim; never derive one from the instruction's file.

```json
{
  "subject": { "kind": "skill", "id": "next" },
  "claims": [
    { "id": "next-status", "says": "Asking where the features stand picks /next." },
    { "id": "next-old", "says": "...", "dropped": "Replaced by next-status, on the user's word, 2026-12-05." }
  ]
}
```

- The file is `evals/claim-lists/<kind>/<id>.json`, `kind` one of `node`, `skill`, `agent`, `rule`. `CLAUDE.md` is `rule/CLAUDE.md.json`, one list for all its rules.
- `id` is the claim id the cases carry in `claim`, and the name of the loop record `evals/claims/<id>.md`. A listed claim with no case yet is not tested.
- A claim never leaves a list. To drop it, keep it with `dropped` and the user's reason; it no longer counts.

`npm run eval:claims` (a step of `process:prepush`) fails on a list that does not parse, whose `subject` does not match its path, with a claim without `id` or `says`, an id twice, or `dropped` empty; and on a claim or a list that is on the base (the merge base with `origin/main`, or `--base`) and gone now. It reports a reworded `says` without failing.

## Approved instructions

`npm run eval:approved` (a step of `process:prepush`) lists every instruction and whether it is approved: the skills, the agents, the nodes of `process.json`, and `CLAUDE.md` as one item for its rules. An instruction is approved when:

1. it has a claims list with at least one claim that is not dropped;
2. every such claim has at least one locked case with that `claim` whose subject it is (for `CLAUDE.md`, a rule case), its lock unbroken;
3. each such case has a result in `evals/results/` with the same `lock` hash, every run passed, and every run recorded the current hash of the instruction (`versions.subject`);
4. no case of the instruction has a `claim` that is not on its list.

The hash is the first 12 hex digits of the SHA-256 of the file, with CRLF read as LF, so Windows and Linux checkouts agree. Any edit to the file needs its cases to pass again; an edit to `CLAUDE.md` needs every rule case to pass again. The engine cases in `evals/cases/engine/` have no claim and approve nothing.

Without `--strict` it reports and exits 0. With `--strict` it exits 1 when one instruction is not approved. `process:prepush` runs it without `--strict` until every instruction is approved; then one commit adds `--strict` (decision 0022).

`evals/cases/engine/self-check` checks the engine itself: run it after a change to `scripts/evals/`.
