# Node review

A node review checks one claim about a process node with an eval, then fixes the node until the eval passes. The `/node-review` skill runs it. One claim per review, one review per session, one branch per review.

## Roles

- **The user** states the claim and the expected result, approves the checks before the lock, and decides at each stop.
- **The eval author** (agent `eval-author`) writes the cases from the claim alone. It never reads the node file, the skill or the role under review.
- **The fixer** (the session) edits the node, its role, its skill and its scripts. It never edits a locked case, never opens the hold-out, and never edits `scripts/evals/`.

## Steps

1. **Claim.** The user gives the claim and the expected result. The fixer restates the result as observables (files, text, questions, commands) and agrees them with the user. A new output, such as a new file, is named here. Claim id: `<node>-<slug>`.
2. **Record.** Write `evals/reviews/<claim>.md` from the template below.
3. **Cases.** Launch `eval-author` with the record. It writes `evals/cases/<node>/<slug>-a` and the hold-out `<slug>-b`, and reports case a and the hold-out id.
4. **Approve and lock.** Show the user the checks of case a in plain words. On approval: `npm run eval:lock -- <case a> <case b>`, then commit the cases, the locks and the record. That commit is the lock commit.
5. **Red.** `npm run eval -- <case a> --ref <lock commit> --label red`. It must fail on a check of the expected result. A failure of the case itself (an unexpected question, a timeout, a check that the claim does not cover) is a broken case: back to step 3, with the user's approval to change the lock. When it passes 3 of 3, run the hold-out the same way: when it passes too, the review closes as "already true".
6. **Fix.** Edit the node. Try with `npm run eval -- <case a> --from . --runs 1 --label try-<n>`. When a try passes, accept with `--from . --runs 3 --label accept`; a run that fails counts as a try. Cap: 3 tries that fail. At the cap, stop and bring the user the evidence.
7. **Hold-out and regressions.** Commit the fix. Run the hold-out on `HEAD` with 3 runs, and every other case of the node with 1 run. A hold-out failure goes to the user; it never starts a silent new loop.
8. **Close.** `npm run eval:lock -- --since <lock commit>` must pass. Run the gates of `CLAUDE.md`. Commit the results in `evals/results/`, then open a PR into `process/v2`. Its description carries the changelog line; the version is set at merge.

## In a snapshot

- The snapshot has no git history: the INT-1 guard of `process:intake` cannot pass. A case that runs `/new-feature` answers it as passed.
- A headless run cannot use `AskUserQuestion`. It asks in its final message, and `answers` plays the user.

## Record template

```markdown
# <claim id>

Node: <node>. Branch: review/<claim id>. Base: <sha of process/v2>.

## Claim

<The claim, in the user's words.>

## Expected result

- <Each observable, one per line.>

## Cases

Case: <node>/<slug>-a. Hold-out: <node>/<slug>-b. Lock commit: <sha>.

## Runs

| Step | Run id | Ref | Result | Cost |
|---|---|---|---|---|

## Outcome

<Fixed, already true, or stopped; and why.>
```
