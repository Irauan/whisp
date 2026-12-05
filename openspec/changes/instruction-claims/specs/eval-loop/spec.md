# Spec Delta

## Purpose

The eval loop checks one claim about one instruction. The claim is on the instruction's claims list.

## ADDED Requirements

### Requirement: The claim is on the list
Before the eval author writes the cases, the session SHALL make sure that the loop's claim is on the subject's claims list, with the same id as the claim record, and SHALL commit the list with the cases in the lock commit.

#### Scenario: The claim is already listed
- **WHEN** the loop's claim id is on the list and not dropped
- **THEN** the session uses its `says` as the claim, and confirms it with the user

#### Scenario: A new claim
- **WHEN** the user states a claim that is not on the list
- **THEN** the session adds it to the list in the user's words before it launches the eval author

#### Scenario: A dropped claim
- **WHEN** the user picks a claim that is dropped
- **THEN** the session asks the user whether to bring it back, and starts no loop until they say yes

### Requirement: The fixer never shrinks the list
During a loop, the session SHALL NOT drop, delete or reword a claim of any list, except the loop's own claim when adding it.

#### Scenario: A listed claim keeps failing
- **WHEN** the fix reaches the cap of 3 failed tries
- **THEN** the session stops and brings the user the evidence, and leaves the list as it is
