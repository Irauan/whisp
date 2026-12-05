# Spec Delta

## Purpose

Each instruction has a claims list: every claim the user says it must meet. Approval is measured against that list.

## ADDED Requirements

### Requirement: One claims list per instruction
Each instruction SHALL have at most one claims list, in `evals/claim-lists/<kind>/<id>.json` (`kind` is `node`, `skill`, `agent` or `rule`; `CLAUDE.md` is `rule/CLAUDE.md.json`). The list SHALL name its subject and hold its claims, each with an `id` (the claim id the cases use) and `says` (the claim in the user's words).

#### Scenario: A skill with a list
- **WHEN** `evals/claim-lists/skill/next.json` names the subject `skill next` and two claims
- **THEN** both claims belong to `/next`

#### Scenario: The list names another subject
- **WHEN** a list's `subject` does not match its path
- **THEN** `eval:claims` fails and names the file

#### Scenario: Two claims with one id
- **WHEN** a list holds the same claim id twice
- **THEN** `eval:claims` fails and names the id

### Requirement: The user states the claims
The claims on a list SHALL come from the user. The session SHALL NOT write a claim it derived from the instruction's file, its role or its skill.

#### Scenario: The user asks the session to fill the list
- **WHEN** the user asks the session to write the claims for an instruction
- **THEN** the session asks the user what the instruction must do, and writes only what the user says

### Requirement: A claim is dropped, never deleted
A claim SHALL stay on its list once added. To drop it, the list SHALL keep it with a non-empty `dropped` reason, given by the user. A dropped claim SHALL NOT count for approval.

#### Scenario: The user drops a claim
- **WHEN** the user says a claim no longer applies
- **THEN** the claim stays on the list with `dropped` and the user's reason, and its cases no longer count

#### Scenario: A claim is deleted
- **WHEN** a claim id on the list at the merge base is missing from the current list
- **THEN** `eval:claims` fails and names the list and the claim

#### Scenario: Dropped without a reason
- **WHEN** a claim has `dropped` set to an empty string
- **THEN** `eval:claims` fails and names the claim

### Requirement: Reworded claims are reported
`eval:claims` SHALL report a claim whose `says` changed since the merge base, without failing.

#### Scenario: A claim is reworded
- **WHEN** the `says` of a claim differs from the merge base
- **THEN** `eval:claims` prints the old and new text and exits 0
