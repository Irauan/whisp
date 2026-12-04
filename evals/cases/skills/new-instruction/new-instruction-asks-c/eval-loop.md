# Eval loop

The eval loop checks one claim about an instruction with an eval, then fixes or writes the instruction until the eval passes. One claim per loop, one loop per session, one branch per loop.

The instruction is the **subject**: a node of `docs/process`, a skill in `.claude/skills/`, an agent in `.claude/agents/`, or a rule of `CLAUDE.md`. A claim is about behaviour (what the subject does once it runs) or about its trigger (which plain requests pick a skill or make a session delegate to an agent, and which do not). See "Trigger cases" in `evals/README.md`.

Three skills start the loop. Each holds its own questions for the subject and the claim, then runs the steps below:

| Skill | Subject | The red run shows |
|---|---|---|
| `/eval-instruction` | an existing instruction, as it is | nothing yet: it may pass, and the loop closes as "already true" |
| `/new-instruction` | a new instruction, written test first | the instruction missing |
| `/change-instruction` | an existing instruction, with a new claim | the current instruction failing the new claim |

Write no new skill, agent, node or rule, and change none, outside this loop. `npm run process:prepush` checks it:

- `eval:first`: a new skill, agent or node needs a locked case whose subject it is, and a result in `evals/results/` where that locked case ran red while the instruction did not exist.
- `eval:approved`: an instruction is approved when it has a locked case with a claim, and every such case passed on the current hash of the instruction. It reports, and fails only with `--strict` (decision 0022).

## Roles

- **The user** picks the subject, states the claim and the expected result, approves the checks before the lock, and decides at each stop.
- **The eval author** (agent `eval-author`) writes the cases from the claim alone. It never reads the subject's file, nor the skill or the role that runs it. A rule of `CLAUDE.md` is the exception: every session loads it, the eval author too, so the hold-out carries more weight.
- **The fixer** (the session) edits the subject, its role, its skill and its scripts. It never edits a locked case, never opens the hold-out, and never edits `scripts/evals/`.

## Steps

1. **Claim.** The skill that started the loop gives the subject and the claim. The fixer restates the result as observables (files, text, questions, commands, the skill or agent picked) and agrees them with the user. A new output, such as a new file, is named here. A trigger claim names requests that should pick the subject and nearby requests that should not. Claim id: `<subject>-<slug>`.
2. **Record.** Work on a branch `chore/eval-<claim id>` cut from the latest `origin/main`. Write `evals/claims/<claim id>.md` from the template below.
3. **Cases.** Launch `eval-author` with the record. It writes case a and the hold-out b in the subject's folder (`evals/cases/<node>/`, `skills/<name>/`, `agents/<name>/` or `rules/<slug>/`, see `evals/README.md`), and reports case a and the hold-out id.
4. **Approve and lock.** Show the user the checks of case a in plain words. On approval: `npm run eval:lock -- <case a> <case b>`, then commit the cases, the locks and the record. That commit is the lock commit.
5. **Red.** One run: `npm run eval -- <case a> --ref <lock commit> --runs 1 --label red`. For a new or a changed subject it must fail on a check of the expected result. For a new subject, the red shows it missing: a trigger check that picks nothing, a file that is not written, or, for an agent that runs as itself, the error that its file is missing. A failure of the case itself (an unexpected question, a timeout, a check that the claim does not cover) is a broken case: back to step 3, with the user's approval to change the lock. When it passes, the subject is already true or the case is broken. For `/eval-instruction`, run case a 2 more times and the hold-out 3 times: when all pass, the loop closes as "already true", and step 7 is done. For a new or a changed subject, the case is broken: stop and bring the user the evidence of what made it pass.
6. **Fix.** Edit the subject, or write it when it is new. Try with `npm run eval -- <case a> --from . --runs 1 --label try-<n>`. When a try passes, run it 2 more times with `--from . --runs 2 --label accept`; the fix is accepted when both pass, and a run that fails counts as a failed try. Cap: 3 tries that fail. At the cap, stop and bring the user the evidence.
7. **Hold-out and regressions.** Commit the fix. Run the hold-out on `HEAD` with 3 runs, and every other case of the subject with 1 run: each must pass on the new hash, or the subject is no longer approved. After a change to a skill's or an agent's `description`, also run the trigger cases of the other skills or agents once: a wider description can steal their requests. A hold-out failure goes to the user; it never starts a silent new loop.
8. **Close.** `npm run eval:lock -- --since <lock commit>` must pass, and `npm run eval:approved` must list the subject as approved. Run the gates of `CLAUDE.md`. Commit the results in `evals/results/`, then open a PR into `main`. Its description carries the changelog line; the version is set at merge. Never merge it.

## Hard rules

- Only `eval-author` writes or edits a case. Never open the hold-out case folder. Never edit a locked case, its `lock.json` or `scripts/evals/`. A case that must change needs the user's approval, then a new lock and a new lock commit.
- Red first: never fix or write the subject before the red run failed for the right reason.
- Keep the record up to date after each run: state lives in files.
- Edit the subject (the node file and its contract in `docs/process/process.json`, the skill, the agent, or `CLAUDE.md`), the role or the skill that runs it, or the process scripts, and nothing else. After a change to `process.json`, run `npm run process:render`.
- Run `npm run process:prepush` before each commit. Wait for each signing approval.
- Fake data only. Never write into `%APPDATA%\aether`.

## In a snapshot

- The snapshot has no git history: the INT-1 guard of `process:intake` cannot pass. A case that runs `/new-feature` answers it as passed.
- A headless run cannot use `AskUserQuestion`. It asks in its final message, and `answers` plays the user.

## Record template

```markdown
# <claim id>

Subject: <kind> <id>. Started by: /<skill>. Branch: chore/eval-<claim id>. Base: <sha of main>.

## Claim

<The claim, in the user's words.>

## Expected result

- <Each observable, one per line.>

## Cases

Case: <case a id>. Hold-out: <case b id>. Lock commit: <sha>.

## Runs

| Step | Run id | Ref | Result | Cost |
|---|---|---|---|---|

## Outcome

<Fixed, written (a new subject), changed, already true, or stopped; and why.>
```
