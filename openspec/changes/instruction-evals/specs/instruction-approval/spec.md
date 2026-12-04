# Spec Delta

## Purpose

The pre-push checks make sure that instructions are written test first and that only instructions whose current file passed its eval cases count as approved.

## ADDED Requirements

### Requirement: Test first for new instructions
`eval:first` SHALL fail when a skill, agent or node is new since the base and has no locked case whose red run failed while the instruction did not exist.

#### Scenario: A new skill with no red
- **WHEN** a new `SKILL.md` has locked cases but no result where they failed without it
- **THEN** `eval:first` fails and names the skill

### Requirement: Approved hash
`eval:approved` SHALL list every skill, agent and node, and `CLAUDE.md` as one item for its rules, with the hash of its file. An instruction SHALL be approved only when it has at least one locked case with a claim, and every such case has a result with the same lock where every run passed on the current hash.

#### Scenario: Passed on the current file
- **WHEN** every locked case of a skill passed on its current hash
- **THEN** the skill is listed as approved

#### Scenario: Edited after the pass
- **WHEN** the skill's file changes after its cases passed
- **THEN** the skill is no longer approved until its cases pass again

#### Scenario: One rule of CLAUDE.md changes
- **WHEN** any line of `CLAUDE.md` changes
- **THEN** `CLAUDE.md` is not approved until every rule case passes again

#### Scenario: Engine cases
- **WHEN** a case has no claim, as the engine self-checks
- **THEN** it approves nothing

### Requirement: Same hash on every system
The hash SHALL read CRLF as LF, so a Windows checkout and a Linux one give the same hash.

#### Scenario: Line endings differ
- **WHEN** the same file is checked out with CRLF and with LF
- **THEN** both give the same hash

### Requirement: Report now, strict later
`process:prepush` SHALL run `eval:approved` report-only while any instruction is not approved, and SHALL run it with `--strict`, failing on any unapproved instruction, from the commit that turns it on once every instruction is approved.

#### Scenario: Before the switch
- **WHEN** some instructions are not approved and `--strict` is off
- **THEN** `process:prepush` lists them and does not fail on them

#### Scenario: After the switch
- **WHEN** `--strict` is on and an instruction is not approved
- **THEN** `process:prepush` fails and names it
