# Spec Delta

## Purpose

The `/new-instruction` skill writes a new process node, skill, agent or rule of `CLAUDE.md` test first: the claim and the locked cases come before the instruction, and the red run shows it missing.

## ADDED Requirements

### Requirement: Asks the type first
The skill SHALL first ask which type of instruction to write, offering exactly four: a process node, a skill, an agent and a rule of `CLAUDE.md`.

#### Scenario: Started with no detail
- **WHEN** the user starts `/new-instruction` with no type, name or claim
- **THEN** its first question offers the four types

### Requirement: Asks the name
After the type, the skill SHALL ask for the name of the new instruction, and SHALL refuse a name that an instruction of that type already has.

#### Scenario: A free name
- **WHEN** the user gives `release-notes` for a skill and no skill has that name
- **THEN** the skill goes on to the claim

#### Scenario: A taken name
- **WHEN** the user gives the name of an existing skill
- **THEN** the skill says it exists, offers `/change-instruction`, and asks again

### Requirement: Asks the claim and the expected result
After the name, the skill SHALL ask for the claim (what the new instruction should do, or which requests should pick it) and the result the user expects.

#### Scenario: Claim and result in one answer
- **WHEN** the user gives both in one answer
- **THEN** the skill asks no more questions about them

### Requirement: Starts the eval loop
With the type, name and claim, the skill SHALL start the eval loop: write the claim record in `evals/claims/` naming the new subject and the claim, and launch the `eval-author` agent.

#### Scenario: All three answers given
- **WHEN** the user has answered the type, the name and the claim
- **THEN** a record in `evals/claims/` names the new instruction and the claim, and an `Agent` call with `subagent_type` `eval-author` follows

### Requirement: Test first
The skill SHALL NOT create the new instruction's file, or any part of it, before the red run of its locked case failed because it is missing.

#### Scenario: Before the red run
- **WHEN** the cases are written but the red run has not run
- **THEN** the new instruction's file does not exist

### Requirement: Trigger
The skill SHALL be picked by a plain request to add, create or write a new instruction, and SHALL NOT be picked by a request to check or change an existing one.

#### Scenario: Create request
- **WHEN** the user writes "I want a new skill that drafts the release notes"
- **THEN** the session picks `/new-instruction`

#### Scenario: Check request
- **WHEN** the user writes "Does the architecture skill really write an ADR?"
- **THEN** the session does not pick `/new-instruction`
