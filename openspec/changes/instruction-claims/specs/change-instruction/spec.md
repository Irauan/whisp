# Spec Delta

## Purpose

`/change-instruction` changes an existing instruction test first, to a claim on its claims list.

## ADDED Requirements

### Requirement: Ask for the claims list
After the user picks the item, the skill SHALL read the item's claims list. When there is none, it SHALL ask the user for every claim the item must meet after the change, write the list in the user's words, and then ask which claim the change is for. When a list exists, it SHALL show it, and the new claim SHALL be added to it, or replace a claim the user drops with a reason.

#### Scenario: The item has no list
- **WHEN** the user picks an agent that has no claims list
- **THEN** the skill asks for all of its claims before it asks for the new claim

#### Scenario: The new claim replaces an old one
- **WHEN** the user's new claim contradicts a listed claim
- **THEN** the skill asks the user to drop the old claim with a reason, and adds the new one
