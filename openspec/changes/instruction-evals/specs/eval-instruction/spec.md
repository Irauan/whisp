# Spec Delta

## Purpose

The `/eval-instruction` skill checks that an existing instruction does what the user claims, as it is today, by starting the eval loop on it. It also lets the user work through the instructions that have no approved hash yet.

## ADDED Requirements

### Requirement: Asks the type first
The skill SHALL first ask which type of instruction to evaluate, offering exactly four: a process node, a skill, an agent and a rule of `CLAUDE.md`.

#### Scenario: Started with no detail
- **WHEN** the user starts `/eval-instruction` with no type, item or claim
- **THEN** its first question offers the four types and nothing else is asked yet

#### Scenario: The type is given
- **WHEN** the user's request already names the type
- **THEN** the skill skips the type question

### Requirement: Lists every item of the chosen type
After the type, the skill SHALL list by name every existing item of that type, read from the repository at that moment, and ask which one to evaluate. It SHALL list only items of the chosen type.

#### Scenario: Skills
- **WHEN** the user picks "skill"
- **THEN** the list holds every folder of `.claude/skills/` with a `SKILL.md`, including one added just before, and no agent or node names

#### Scenario: Rules
- **WHEN** the user picks "rule of CLAUDE.md"
- **THEN** the list holds each rule of `CLAUDE.md`, quoted short with its section

#### Scenario: Many items
- **WHEN** a type has more than 4 items
- **THEN** the skill shows them as a numbered list in chat, not as a 4-option menu

### Requirement: Asks the claim and the expected result
After the item, the skill SHALL ask for the claim about it and the result the user expects.

#### Scenario: Claim given without a result
- **WHEN** the user gives a claim but no expected result
- **THEN** the skill asks for the expected result before it goes on

### Requirement: Starts the eval loop
With the type, item and claim, the skill SHALL start the eval loop on that item: write the claim record in `evals/claims/` naming the subject and the claim, and launch the `eval-author` agent.

#### Scenario: All three answers given
- **WHEN** the user has answered the type, the item and the claim
- **THEN** a record in `evals/claims/` names the item and the claim, and an `Agent` call with `subagent_type` `eval-author` follows

### Requirement: Leaves the instruction as it is
The skill SHALL NOT edit the chosen instruction unless the loop's red run failed on a check of the claim; then it goes on as a fix.

#### Scenario: The red run passes
- **WHEN** the red run, its 2 extra runs and the hold-out pass
- **THEN** the instruction's file is unchanged and the loop closes as "already true"

### Requirement: Trigger
The skill SHALL be picked by a plain request to check, test or verify that an existing instruction does what it should, and SHALL NOT be picked by a request to create a new instruction or to change one.

#### Scenario: Check request
- **WHEN** the user writes "Can you check that the next skill really asks which feature goes first?"
- **THEN** the session picks `/eval-instruction`

#### Scenario: Change request
- **WHEN** the user writes "Make the next skill also show the cost of each feature"
- **THEN** the session does not pick `/eval-instruction`
