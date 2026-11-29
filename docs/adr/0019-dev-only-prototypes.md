# 0019 Dev-only prototypes

Date: 2026-11-29
Decided by: the user, during the review of process 2.8. The section "Proposed by the session" lists the points that the user did not decide.
Status: proposed
Kind: architecture

## Context

Process 2.7 always made static mockups, and a prototype only updated them. A static mockup cannot show motion, such as thinking orbs or a border beam. It cannot validate navigation, paths or rules either. The user wants to validate looks and behavior as the app shows them, before the change. The user also wants the builder to reuse what the prototype tested, and to check production against the prototype.

## Decision

1. A milestone that needs to see looks or behavior working gets a prototype instead of mockups. The brief routes to the mockup, the prototype, or neither.
2. The prototype lives in `src/prototypes/<milestone>/`. It uses the real components, styles and effects of the app.
3. The prototype opens only in a dev build, through a dev-only route, on a fake store with fake data and a fake profile. A production build never loads it.
4. Prototype code only has to work. It need not be production ready.
5. Production code never imports from `src/prototypes/`. The builder copies tested settings, styles and parts of the design instead.
6. Each validated path is a scenario: steps, then the expected result. The scenarios use the same test ids and fake data as production.
7. Each state that a scenario reaches is saved as reduced HTML in `mockups/<screen>-<state>.snapshot.html`. It keeps structure, text, labels, roles, states, test ids and `data-placeholder` marks. It drops styles, scripts, class lists and SVG data. Agents read the snapshots; they are the approved record.
8. No screenshots are saved. They cannot show motion, and they cost agents tokens.
9. Each story PR deletes the prototype parts that it implements. A part that several stories use goes with the last of them.
10. Milestone validation fails while `src/prototypes/<milestone>/` exists. The signed evidence therefore covers a tree without the prototype.

## Proposed by the session

The user did not decide these points. They follow from the decision and from the process rules.

- The prototype reaches `release/<milestone>` through one PR from `prototype/<milestone>`. `merge:guard` merges it only when it changes files in `src/prototypes/<milestone>/`, `tests/scenarios/<milestone>/` and the milestone `mockups/` alone. It needs no review verdict: the user approves the prototype.
- The builder writes the scenarios in `tests/scenarios/<milestone>/`. They are not locked. The test author turns the scenarios of a story into its locked acceptance tests, so the builder never writes the tests it must pass. The scenarios go with the prototype.
- The snapshots stay after the prototype is deleted. They are what production is compared against. A planned script, `proto:compare`, saves the same states from production and compares them with the snapshots.
- `stories.json` names the prototype paths of each story in an optional field `prototype`. The reviewer checks that a story deletes only those paths.

## Not built

The dev-only route, the fake store, the scenario runner, `proto:snapshot`, `proto:compare` and the dependency-cruiser rule for decision item 5. They are app code and wait for the approval of this record. Until then, a milestone uses mockups.

## Rejected

- A standalone HTML prototype. It cannot show the effects of the app as they render.
- A prototype on its own branch that never merges. Reuse would need cherry-picks, and scenarios could not run against it later.
- Deleting the prototype after milestone validation. It adds a commit after the evidence is signed.
- Screenshots as the record. They show no motion and are costly for agents to read.
