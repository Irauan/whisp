# <Project> architecture

Template: architecture 2.11
Status: draft

This document is the target architecture. It comes from the project brief, never from the current code. A gap between it and the code is technical debt, found by the architecture conformance node.

## Goals and quality attributes

The quality attributes in rank order. When two conflict, the higher rank wins. Each has a scenario that can be tested and a measure.

| Rank | Attribute | Scenario | Measure |
|---|---|---|---|
| 1 | for example Reliability | for example an agent process dies in the middle of a turn | no saved entry is lost; the session can resume |

## Constraints

What the architecture cannot choose: platform, runtime, licences, team, rules of the user and of the project brief.

## Context and scope

What the system is, what is outside it, and each external system it talks to, with the protocol.

## Stack

| Part | Choice | Version policy | ADR |
|---|---|---|---|
| for example Desktop shell | for example Electron | for example the current stable major, upgraded within one month | 0001 |

## Solution strategy

The few decisions that shape everything else: the architectural style, the process model, how parts talk. Each names its ADR.

## Structure

The main parts and the modules inside them. For each module: what it owns, what it exposes, and what it may depend on. Then the dependency rule as one sentence.

## Data and ownership

Each domain, the feature that owns its writes, where it is saved, and its schema rules. Reads cross features; writes do not.

## Runtime

The key scenarios as sequences: start, the main use case, a failure and its recovery.

## Cross-cutting concepts

One subsection for each: state, inter-process communication, errors, persistence and migrations, security, configuration, logging, and accessibility. Each says the pattern and where it lives.

## Tests

The test levels, what each one proves, and where it lives.

## Checkable rules

Each rule has an id, and a gate or the code review checks it. A rule checked by the code review is a code-review criterion: the reviewer cites its id.

| ID | Rule | Checked by |
|---|---|---|
| ARCH-1 | for example production code never imports from `src/prototypes/` | architecture |
| ARCH-2 | for example each IPC input is validated by its contract before the handler runs | review |

## Decisions

Each accepted architecture ADR, with one line on what it decides.

| ADR | Decides |
|---|---|
| 0001 | for example feature-first slices |

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| for example the agent protocol changes | sessions break | one adapter module owns the protocol |

## Glossary

| Term | Meaning |
|---|---|
| for example Slice | one use case, from the UI to the saved data, in one folder |
