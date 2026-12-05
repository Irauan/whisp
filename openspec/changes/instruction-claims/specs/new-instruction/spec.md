# Spec Delta

## Purpose

`/new-instruction` writes a new instruction test first, against a claims list the user states.

## ADDED Requirements

### Requirement: Ask for the claims list
After the user names the new instruction, the skill SHALL ask for every claim it must meet, write its claims list in the user's words, and then ask which claim the first loop checks. The other claims SHALL stay on the list as not tested.

#### Scenario: A new skill with three claims
- **WHEN** the user names a new skill and states three claims
- **THEN** the skill writes a list of three, and runs the loop for the claim the user picks first
