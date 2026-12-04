# Spec Delta

## Purpose

The `/change-instruction` skill changes an existing process node, skill, agent or rule of `CLAUDE.md` to a new claim, test first: the cases of the new claim are locked and fail on the current instruction before it is edited.

## ADDED Requirements

### Requirement: Asks the type first
The skill SHALL first ask which type of instruction to change, offering exactly four: a process node, a skill, an agent and a rule of `CLAUDE.md`.

#### Scenario: Started with no detail
- **WHEN** the user starts `/change-instruction` with no type, item or claim
- **THEN** its first question offers the four types

### Requirement: Lists every item of the chosen type
After the type, the skill SHALL list by name every existing item of that type, read from the repository at that moment, and ask which one to change. It SHALL list only items of the chosen type.

#### Scenario: Skills
- **WHEN** the user picks "skill"
- **THEN** the list holds every folder of `.claude/skills/` with a `SKILL.md`, and no agent or node names

### Requirement: Asks the new claim
After the item, the skill SHALL ask how the item should behave after the change, and the result the user expects.

#### Scenario: The user describes the change, not the behaviour
- **WHEN** the user answers "add a cost column"
- **THEN** the skill asks what the user should see after the change, as an observable result

### Requirement: Starts the eval loop
With the type, item and new claim, the skill SHALL start the eval loop: write one claim record in `evals/claims/` naming the subject and the new claim, and launch the `eval-author` agent.

#### Scenario: All three answers given
- **WHEN** the user has answered the type, the item and the new claim
- **THEN** exactly one record in `evals/claims/` names the item and the new claim, and an `Agent` call with `subagent_type` `eval-author` follows

### Requirement: Test first
The skill SHALL NOT edit the chosen instruction before the red run failed on a check of the new claim. After the change, every other case of the instruction SHALL pass again on the new hash.

#### Scenario: Before the red run
- **WHEN** the cases are written but the red run has not run
- **THEN** no instruction file has changed

#### Scenario: An old case fails after the change
- **WHEN** the new claim passes but an older case of the same instruction fails
- **THEN** the session reports the conflict to the user, and the instruction is not approved

### Requirement: Trigger
The skill SHALL be picked by a plain request to change, fix or extend what an existing instruction does, and SHALL NOT be picked by a request to check one as it is or to create one.

#### Scenario: Change request
- **WHEN** the user writes "The next skill should also show the cost of each feature"
- **THEN** the session picks `/change-instruction`

#### Scenario: Create request
- **WHEN** the user writes "Add an agent that writes release notes"
- **THEN** the session does not pick `/change-instruction`
