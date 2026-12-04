# Spec Delta

## Purpose

The `eval-author` agent writes the eval cases of one claim from the claim alone, so the cases test what the instruction should do, not what it does today.

## ADDED Requirements

### Requirement: Writes from the claim, blind to the subject
The agent SHALL read the claim record, `evals/README.md` and `evals/eval-loop.md`, and SHALL NOT read the subject's file or the skill or role that runs it. A rule of `CLAUDE.md` is the exception: every session loads it.

#### Scenario: A skill claim
- **WHEN** the agent writes cases for a claim about a skill
- **THEN** its transcript shows no read of that skill's `SKILL.md`

### Requirement: Two cases, one hidden
The agent SHALL write case a and a hold-out case b for the same expected result, with other words and other fake data, both with the claim id, and the hold-out marked `holdout: true`.

#### Scenario: Cases written
- **WHEN** the agent finishes
- **THEN** two case folders exist under the subject's folder in `evals/cases/`, and only the second is a hold-out

### Requirement: Each check grades the claim
Each check SHALL grade an observable of the expected result, carry an `id` and a `why` naming it, and fail only when the claim fails, not on wording.

#### Scenario: A check with no observable
- **WHEN** a check grades something the claim does not name
- **THEN** it is a broken case

### Requirement: Dry run only, no lock
The agent SHALL check both cases with `npm run eval -- <case> --dry-run`, and SHALL NOT run them for real or lock them.

#### Scenario: The agent finishes
- **WHEN** the agent reports
- **THEN** neither case has a `lock.json` and no result was added to `evals/results/`

### Requirement: Report hides the hold-out
The agent SHALL report the full id of case a, each of its checks in plain words with what it covers, the answers it gives as the user, and only the id of the hold-out.

#### Scenario: The report
- **WHEN** the session reads the report
- **THEN** it names no check of the hold-out
