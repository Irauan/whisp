# Spec Delta

## Purpose

The pre-push checks make sure that instructions are written test first and that only instructions whose current file passed every listed claim count as approved.

## MODIFIED Requirements

### Requirement: Approved hash
`eval:approved` SHALL list every skill, agent and node, and `CLAUDE.md` as one item for its rules, with the hash of its file. An instruction SHALL be approved only when it has a claims list with at least one claim that is not dropped, every such claim has at least one locked case with that claim whose subject is the instruction, and every such case has a result with the same lock where every run passed on the current hash. A case with a claim that is not on the list SHALL block approval.

#### Scenario: Every listed claim passed on the current file
- **WHEN** a skill's list holds two claims and the cases of both passed on its current hash
- **THEN** the skill is listed as approved

#### Scenario: A listed claim has no case yet
- **WHEN** a skill's list holds two claims and only one has passing cases
- **THEN** the skill is not approved, and `eval:approved` names the claim that is not tested

#### Scenario: No list
- **WHEN** an instruction has passing claim cases but no claims list
- **THEN** it is not approved, and `eval:approved` says to write its claims list

#### Scenario: A case's claim is not listed
- **WHEN** a locked case of the skill has a claim that is not on its list
- **THEN** the skill is not approved, and `eval:approved` names the claim to add

#### Scenario: Only dropped claims
- **WHEN** every claim on a list is dropped
- **THEN** the instruction is not approved

#### Scenario: Edited after the pass
- **WHEN** the skill's file changes after its cases passed
- **THEN** the skill is no longer approved until its cases pass again

#### Scenario: One rule of CLAUDE.md changes
- **WHEN** any line of `CLAUDE.md` changes
- **THEN** `CLAUDE.md` is not approved until every case of every listed rule claim passes again

#### Scenario: Engine cases
- **WHEN** a case has no claim, as the engine self-checks
- **THEN** it approves nothing and blocks nothing

## ADDED Requirements

### Requirement: Claims lists are checked before push
`process:prepush` SHALL run `eval:claims`, which compares each claims list with the merge base (`origin/main`, or `--base`) and fails as `instruction-claims` says.

#### Scenario: A claim was deleted on the branch
- **WHEN** a branch removes a claim id from a list
- **THEN** `process:prepush` fails and names the list and the claim
