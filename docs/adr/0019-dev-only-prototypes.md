# 0019 Dev-only prototypes

Date: 2026-11-29
Decided by: the user, during the review of process 2.8.
Status: proposed
Kind: architecture

## Context

Process 2.7 always made static mockups, and a prototype only updated them. A static mockup cannot show motion, such as thinking orbs or a border beam. It cannot validate navigation, paths or rules either. The user wants to validate looks and behavior as the app shows them, before the change. The user also wants the builder to reuse what the prototype tested, and to check production against the prototype.

## Decision

1. A milestone that needs to see looks or behavior working gets a prototype instead of mockups. The brief routes to the mockup, the prototype, or neither.
2. The prototype lives in `src/prototypes/<milestone>/` on the branch `prototype/<milestone>`. It uses the real components, styles and effects of the app.
3. The prototype opens only in a dev build, through a dev-only route, on a fake store with fake data and a fake profile. A production build never loads it.
4. Prototype code only has to work. It need not be production ready.
5. The prototype branch never merges. A story copies what it needs from it: tested settings, styles and parts of the design.
6. Production code never imports from `src/prototypes/`.
7. Prototype code should not reach the milestone branch. When a story needs a part, its story PR brings it, and a story PR deletes it. `stories.json` lists those paths in the optional field `prototype` of the story.
8. Milestone validation fails while `src/prototypes/<milestone>/` exists. The signed evidence therefore covers a tree without the prototype.
9. The test author writes each path that the user validates as a scenario: steps, then the expected result. The scenarios run against the prototype and use the test ids and fake data of production. The builder never writes a test that it must pass.
10. The test author turns the scenarios of a story into its locked acceptance tests. They fail on production until the story is built.
11. Each state that a scenario reaches is saved as reduced HTML in `mockups/<screen>-<state>.snapshot.html`. It keeps structure, text, labels, roles, states, test ids and `data-placeholder` marks. It drops styles, scripts, class lists and SVG data. Agents read the snapshots; they are the approved record.
12. The snapshots stay after the prototype is gone. A planned script, `proto:compare`, saves the same states from production and compares them with the snapshots.
13. No screenshots are saved. They cannot show motion, and they cost agents tokens.

## Not built

The dev-only route, the fake store, the scenario runner, `proto:snapshot`, `proto:compare` and the dependency-cruiser rule for item 6. They are app code and wait for the approval of this record. Until then, a milestone uses mockups.

## Rejected

- A standalone HTML prototype. It cannot show the effects of the app as they render.
- A prototype PR that merges the whole prototype into the milestone branch. Prototype code should not reach the milestone; a story brings only a part it needs.
- Deleting the prototype after milestone validation. It adds a commit after the evidence is signed.
- The builder writes the scenarios. It would write the tests it must pass.
- Screenshots as the record. They show no motion and are costly for agents to read.
