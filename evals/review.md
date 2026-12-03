# Node review

A node review checks one claim about an instruction with an eval, then fixes the instruction until the eval passes. The `/node-review` skill runs it. One claim per review, one review per session, one branch per review.

The instruction under review is the **subject**: a node of `docs/process`, a skill in `.claude/skills/`, an agent in `.claude/agents/`, or a rule of `CLAUDE.md`. A claim is about behaviour (what the subject does once it runs) or about its trigger (which plain requests pick a skill or make a session delegate to an agent, and which do not). See "Trigger cases" in `evals/README.md`.

A new instruction goes through the same loop: the claim and the locked cases come first, and the red run shows the instruction missing. Write no new skill, agent, node or rule without one. `npm run process:prepush` checks it for skills, agents and nodes with `eval:first`: a new one needs a locked case whose subject it is, a lock commit before the commit that adds it, and a red run on that lock commit in `evals/results/`.

## Roles

- **The user** states the claim and the expected result, approves the checks before the lock, and decides at each stop.
- **The eval author** (agent `eval-author`) writes the cases from the claim alone. It never reads the subject's file, nor the skill or the role that runs it. A rule of `CLAUDE.md` is the exception: every session loads it, the eval author too, so the hold-out carries more weight.
- **The fixer** (the session) edits the subject, its role, its skill and its scripts. It never edits a locked case, never opens the hold-out, and never edits `scripts/evals/`.

## Steps

1. **Claim.** The user gives the claim and the expected result. The fixer restates the result as observables (files, text, questions, commands, the skill or agent picked) and agrees them with the user. A new output, such as a new file, is named here. A trigger claim names requests that should pick the subject and nearby requests that should not. Claim id: `<subject>-<slug>`.
2. **Record.** Write `evals/reviews/<claim>.md` from the template below.
3. **Cases.** Launch `eval-author` with the record. It writes case a and the hold-out b in the subject's folder (`evals/cases/<node>/`, `skills/<name>/`, `agents/<name>/` or `rules/<slug>/`, see `evals/README.md`), and reports case a and the hold-out id.
4. **Approve and lock.** Show the user the checks of case a in plain words. On approval: `npm run eval:lock -- <case a> <case b>`, then commit the cases, the locks and the record. That commit is the lock commit.
5. **Red.** `npm run eval -- <case a> --ref <lock commit> --label red`. It must fail on a check of the expected result. For a new subject, the red shows it missing: a trigger check that picks nothing, a file that is not written, or, for an agent that runs as itself, the error that its file is missing. A failure of the case itself (an unexpected question, a timeout, a check that the claim does not cover) is a broken case: back to step 3, with the user's approval to change the lock. When it passes 3 of 3, run the hold-out the same way: when it passes too, the review closes as "already true".
6. **Fix.** Edit the subject, or write it when it is new. Try with `npm run eval -- <case a> --from . --runs 1 --label try-<n>`. When a try passes, accept with `--from . --runs 3 --label accept`; a run that fails counts as a try. Cap: 3 tries that fail. At the cap, stop and bring the user the evidence.
7. **Hold-out and regressions.** Commit the fix. Run the hold-out on `HEAD` with 3 runs, and every other case of the subject with 1 run. After a change to a skill's or an agent's `description`, also run the trigger cases of the other skills or agents once: a wider description can steal their requests. A hold-out failure goes to the user; it never starts a silent new loop.
8. **Close.** `npm run eval:lock -- --since <lock commit>` must pass. Run the gates of `CLAUDE.md`. Commit the results in `evals/results/`, then open a PR into `process/v2`. Its description carries the changelog line; the version is set at merge.

## In a snapshot

- The snapshot has no git history: the INT-1 guard of `process:intake` cannot pass. A case that runs `/new-feature` answers it as passed.
- A headless run cannot use `AskUserQuestion`. It asks in its final message, and `answers` plays the user.

## Record template

```markdown
# <claim id>

Subject: <kind> <id>. Branch: review/<claim id>. Base: <sha of process/v2>.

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

<Fixed, written (a new subject), already true, or stopped; and why.>
```
