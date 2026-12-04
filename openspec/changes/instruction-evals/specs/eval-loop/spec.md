# Spec Delta

## Purpose

The eval loop checks one claim about one instruction with locked eval cases, then fixes, writes or changes the instruction until the cases pass. It is the only way an instruction is added or changed.

## ADDED Requirements

### Requirement: One claim, one subject
A loop SHALL check exactly one claim about exactly one subject: a process node, a skill, an agent or a rule of `CLAUDE.md`. The user SHALL state the claim and the expected result; the session SHALL NOT invent them.

#### Scenario: The user gives two claims
- **WHEN** the user states two claims in one request
- **THEN** the session runs one loop for the first and records the second as the next loop to run

#### Scenario: The claim is missing
- **WHEN** a loop starts without a claim
- **THEN** the session asks the user for the claim and the expected result before any record or case is written

### Requirement: Observables agreed first
Before the cases are written, the session SHALL restate the expected result as observables (files, text, questions, commands, the skill or agent picked) and get the user's agreement.

#### Scenario: The user corrects an observable
- **WHEN** the user rejects one of the restated observables
- **THEN** the session changes it and asks again before it launches the eval author

### Requirement: Record in a file
Each loop SHALL keep a record in `evals/claims/<claim id>.md` with the subject, the claim, the expected result, the cases, every run and the outcome, and SHALL update it after each run.

#### Scenario: A run finishes
- **WHEN** an eval run of the loop ends
- **THEN** the record lists its run id, ref, result and cost

### Requirement: Branch and pull request
A loop SHALL work on a branch `chore/eval-<claim id>` cut from the latest `origin/main`, and SHALL end with a pull request into `main` that the session never merges.

#### Scenario: The loop closes
- **WHEN** the loop's checks pass
- **THEN** the session opens a pull request into `main` and stops

### Requirement: Cases approved and locked before the subject changes
The eval author SHALL write the cases. The session SHALL show the user the checks of case a in plain words, and on approval SHALL lock both cases and commit them before it edits or writes the subject.

#### Scenario: The user rejects a check
- **WHEN** the user rejects a check of case a
- **THEN** the session sends the correction to the eval author and shows the new checks; nothing is locked

#### Scenario: A locked case needs a change
- **WHEN** a locked case turns out to be wrong
- **THEN** the session changes it only through the eval author, with the user's approval and a new lock

### Requirement: One red run
After the lock, the session SHALL run case a once on the lock commit, before touching the subject. For a new or changed subject the run SHALL fail on a check of the expected result.

#### Scenario: Red for a new subject
- **WHEN** the subject does not exist and the red run fails on a check of the claim
- **THEN** the red is valid and the session writes the subject

#### Scenario: Red passes for a new or changed subject
- **WHEN** the red run passes although the subject is missing or unchanged
- **THEN** the case is broken: the session stops and brings the user the evidence of what made it pass

#### Scenario: Red passes for an existing subject
- **WHEN** `/eval-instruction` started the loop and the red run passes
- **THEN** the session runs case a 2 more times and the hold-out 3 times, and the loop closes as "already true" when all pass

#### Scenario: Red fails for the wrong reason
- **WHEN** the red run fails on an unexpected question, a timeout or a check the claim does not cover
- **THEN** the case is broken, and the session goes back to the eval author with the user's approval

### Requirement: Tries of one run, acceptance by 3 in a row
The session SHALL try each fix with 1 run of case a. When a try passes, it SHALL run case a 2 more times; the fix is accepted when both pass. A failing run SHALL count as a failed try. After 3 failed tries the session SHALL stop and bring the user the evidence.

#### Scenario: A try passes and both extra runs pass
- **WHEN** a 1-run try passes and the 2 extra runs pass
- **THEN** the fix is accepted

#### Scenario: An extra run fails
- **WHEN** a 1-run try passes and one of the 2 extra runs fails
- **THEN** it counts as a failed try and the session fixes again

#### Scenario: The cap
- **WHEN** 3 tries have failed
- **THEN** the session stops and shows the user the failing checks of each try

### Requirement: Hold-out and regressions
After the fix is committed, the session SHALL run the hold-out 3 times and every other case of the subject once. After a change to a skill's or an agent's description, it SHALL also run once the trigger cases of the other skills or agents.

#### Scenario: The hold-out fails
- **WHEN** a hold-out run fails
- **THEN** the session reports it to the user and starts no new loop on its own

#### Scenario: A description changed
- **WHEN** the fix changed the description of a skill
- **THEN** every other skill's trigger cases run once, and a failure goes to the user

### Requirement: The fixer never sees the hold-out
The session SHALL NOT open the hold-out case folder, and SHALL NOT edit a locked case, its lock or `scripts/evals/` during a loop.

#### Scenario: The hold-out fails and the session wants to know why
- **WHEN** the hold-out fails
- **THEN** the session reports the failed check ids from the result file, without opening the case folder
