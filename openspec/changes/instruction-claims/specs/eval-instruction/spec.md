# Spec Delta

## Purpose

`/eval-instruction` evaluates an existing instruction against one claim on its claims list.

## ADDED Requirements

### Requirement: Ask for the claims list
After the user picks the item, the skill SHALL read the item's claims list. When there is none, it SHALL ask the user for every claim the item must meet, write the list in the user's words, and then ask which claim to evaluate first. When a list exists, it SHALL show its claims that are not tested yet, and ask which one to evaluate, or which new claim to add.

#### Scenario: The item has no list
- **WHEN** the user picks a skill that has no claims list
- **THEN** the skill asks for all of its claims before it asks for the claim to evaluate

#### Scenario: The item has a list
- **WHEN** the user picks a skill whose list has an untested claim
- **THEN** the skill shows that claim and asks whether to evaluate it or add a new one
