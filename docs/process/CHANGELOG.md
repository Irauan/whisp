# Process changelog

Each entry: version, date, what changed, why, and who approved it.

## Unreleased (the version is set at merge)

- A node review (`/node-review`, `evals/review.md`) checks any instruction, not only a node: its subject is a node, a skill, an agent or a rule of `CLAUDE.md`. A skill or a rule runs as the starting session; an agent runs as itself, or as the role that should delegate to it. A new instruction goes through the same loop, test first: claim, locked cases, red run, then the instruction.
- Trigger evals: a case checks whether a plain request picks a skill (`skill_used`) or makes a session delegate to an agent (`tool_used` with `input`), and whether nearby requests leave it alone. `max_turns_ok` stops the run right after the pick. New engine case `engine/trigger`.
- `process:prepush` runs `eval:first`: a skill, agent or node that is new since the base needs a locked case whose subject it is, and a result where that locked case ran red while the instruction did not exist. Each result records the lock of each case, so the evidence survives a squash or a rebase. New rules of `CLAUDE.md` are not checked.
- Record 0020 (proposed, amends 0017): the acceptance evidence also records an app fingerprint, which leaves out the instructions, the evals, the process tooling and the npm scripts that only run that tooling. The CI check holds when either fingerprint matches, so a change to instructions or evals no longer needs a new signed full run.
- Record 0021: no CI jobs for now. `.github/workflows/ci.yml` is deleted, the rulesets of `main` and of release branches require no status check, and the script `ci` is `planned`. The local gates (`process:prepush`, the acceptance runs) stay. Decided by the user on 2026-12-03, after PR #74 could not merge; CI comes back later.
- Record 0022: every instruction is evaluated, and only approved hashes count. The loop moves to `evals/eval-loop.md` (was `evals/review.md`), its records to `evals/claims/`. Three skills start it: `/eval-instruction` (an existing instruction), `/new-instruction` (a new one, test first) and `/change-instruction` (a new claim for an existing one); `/node-review` is removed. A loop branch is `chore/eval-<claim>` from `main`, and its PR goes into `main`. `eval:approved` lists every instruction and approves it only when every locked case with a claim passed on its current hash; `process:prepush` runs it report-only until every instruction is approved, then with `--strict`. The subject hash reads CRLF as LF. Decided by the user on 2026-12-04.
- Why: the user wants verification-driven development for every new instruction, as the code has TDD, and the description of a skill decides when it runs, so it needs its own eval.
- Asked for by the user on 2026-12-03.
- Record 0023 (amends decision 4 of 0022): each instruction has a claims list, `evals/claim-lists/<kind>/<id>.json`, with the claims the user states. `eval:approved` approves an instruction only when every claim on its list that is not dropped has locked cases that passed on its current hash; a case whose claim is not listed blocks approval. A claim is dropped with a reason, never deleted: new step `eval:claims` in `process:prepush` fails on a deleted claim or list, or a list that is not well formed, and reports a reworded claim. Why: one passing claim approved a whole instruction, so "approved" did not mean "does what the user wants". Decided by the user on 2026-12-05.

## 2.13.0 (2026-11-30)

- Four skills in `.claude/skills/` run the design lane with the user: `/new-feature` runs the intake and the brief, from an idea or from an old milestone, which stays in `docs/milestones/` as history; `/next` shows where each feature stands and runs the next node, launching the owning agent and stopping at each human guard; `/architecture` runs the baseline and the review loop; `/architecture-review` judges the documents or measures the code.
- `process:next` reads the files and says where each feature stands in the design lane: brief and its approval, screens, `stories.json` and `design:lint --approved`, each spec, its story-review verdict at the commit of the spec, and its backlog row. It lists what waits on the user first.
- Why: the user should not need node ids or commands to run the process. A skill per intent starts work; one skill moves it.
- Asked for by the user on 2026-11-30.

## 2.12.0 (2026-11-30)

- The story review has twelve criteria, each with how to check it. SR-3 now judges flows and controls; error, empty, limit and restart cases move to the new SR-10 (Edge cases). New: SR-9 Small (a split goes back to the feature design), SR-11 Quality needs (rules with a measure for the ranked quality attributes), SR-12 Bounded ("Not in this story" covers the nearby behaviors). Valuable stays with the feature design (FD-6), so the review does not judge it twice.
- Criteria may carry `check`: how to check them. AR-1 to AR-8 of the architecture review have it too. `process:render` adds the column; the map panel shows it.
- `spec:lint` fails a path that a spec names in backticks when it does not exist and lies outside the areas of the story and the stories it needs (SR-4, SR-6). Specs before `stories.json` are not checked.
- The story review reads `stories.json`, the brief and `docs/architecture.md`. The edge to the feature design now reads "needs a shared change or a split". The starting session adds the story to the backlog; SRV-4 is removed, since step 4 says it.
- The builder, test author, reviewer, story reviewer and validator files no longer name `README.md`, which left their read sets in 2.10. A test keeps each agent file within its read set.
- Why: the user found that the criteria said what fails but not how to judge it, and that INVEST and edge cases were missing.
- Asked for by the user on 2026-11-30.

## 2.11.0 (2026-11-29)

- Three architecture nodes. The baseline designs the target architecture from the project brief, the user preferences and the checklists; it never reads the code (BASE-1 to BASE-6). The architecture review judges `docs/architecture.md` and the ADRs, never the code, on criteria AR-1 to AR-8: complete, traceable, decided, backed by proven designs, consistent, checkable, true to the stack, risks known (AREV-1 to AREV-5, loop R, cap 2). The architecture conformance measures the code against the accepted rules and ADRs; each gap is a technical debt item in the backlog (CONF-1 to CONF-4).
- The review runs on every change to the architecture or an ADR: after the baseline, and after each ADR that the feature design proposes. The user can ask for the review or the conformance at any time. The conformance runs after each change that passes its review.
- New templates: `templates/architecture.md` (goals and ranked quality attributes with scenarios and measures, constraints, context, stack, strategy, structure, data and ownership, runtime, cross-cutting concepts, tests, checkable rules, decisions, risks, glossary) and `templates/adr.md` (context, at least two options, decision, consequences, confirmation, prior art).
- Checklists in `docs/process/checklists/`: architecture, Electron, React, TypeScript and code review. The code-review criteria are the checkable rules of `docs/architecture.md` that name "review"; the story review reads them with `checklists/code-review.md`.
- `arch:lint` checks the architecture and the ADRs from 0020 against their templates. With `--review-due`, it fails without a PASS verdict for their content; CI runs it in the architecture job. `process:verdict --node architecture-review` writes `docs/architecture-reviews/<hash12>.json`. `backlog add --debt` records a debt item with its rule, evidence, fix and size.
- Why: the old baseline wrote the architecture as the code was, and nothing judged whether the architecture was good. The user wants the architecture designed for the project and backed by proven practice, reviewed on each change, and the code measured against it.
- Every Opus role runs at effort medium instead of high: the starting session, test author, reviewer, story reviewer, validator and architecture reviewer. Medium is the default of Opus 5.5 and, in Anthropic's testing, matches or beats Opus 5 at high on coding and code review with fewer tokens. A role goes back to high only when its ledger shows missed findings or extra loops (`docs/models.md`).
- Asked for by the user on 2026-11-29: the three nodes, the review on every change and on request, the name technical debt, and effort medium. Approved by the user on 2026-11-29: the architecture reviewer role, the loop cap of 2, verdicts keyed on the content hash without "Status:" lines, the legacy pass for an `architecture.md` without the template line and for ADRs before 0020, and the read-set marks 3,700 (starting session) and 2,000 (architecture reviewer).

## 2.10.0 (2026-11-29)

- Sizes are marks, not caps. Word counts per file and per read set, and rule counts per node and in total, are warnings in `process:check`; it never fails on size. Caps pushed rules to compress, and compressed rules lose meaning. The marks now sit above today's sizes; the retrospective reports the trend and the user decides when a node splits (BUD-7 to BUD-10).
- Each node lists ordered `steps` in `process.json`; `process:render` copies them into the node's contract. Rules keep only the judgment that steps cannot express.
- Rule hygiene: `process:check` warns about near-duplicate rules and about rules that name a built script. Eighteen rules lost their script commands, which now live in the steps (ACC-1, BL-3, BUILD-3, INT-1, INT-5, MERGE-1, MERGE-2, PROC-3, REG-1, SYNC-2, RETRO-4, STOP-3, SD-2, BUD-3, BUD-9, BUD-12, MS-1).
- Agent roles no longer read `README.md`; each reads its role file, `escalation.md` and its node files.
- New judgment rules: INT-6 (confirm drafts), BRIEF-7 to BRIEF-10 (route, skeleton challenge, observable checks, approval status), FM-3 and FM-4 (missed states, design tokens), PROTO-4 and PROTO-5 (no hidden scope, behavior record), FD-6 to FD-9 (vertical slices, `writes`, drafts resolved, deferred items), SD-4 and SD-5 (not in this story, hidden-behavior rules).
- The feature brief has one "Assumptions and probes" table; each row needs a result. `brief:lint --approved` checks `Status: approved`. The story spec has "Not in this story". `spec:lint` now accepts prototype snapshots in specs.
- Approved by the user on 2026-11-29.

## 2.9.1 (2026-11-29)

- A feature found while prototyping gets a full feature brief, written from what the prototype settled. When `brief:lint` fails, the feature goes to the brief node with the prototype as input; the brief completes only the gaps. Its screens are already prototype snapshots, so it goes from the brief to the feature design. The parent feature does not wait for it.
- Approved by the user on 2026-11-29.

## 2.9.0 (2026-11-29)

- Projects, features and stories replace milestones. A project has goals in `docs/project/brief.md`. A feature serves one goal, ships on its own and lives in `docs/features/<id>/` with `feature.json` (id, title, goal, state, owns). `milestones.md` is now `features.md`; `process:features` replaces `process:milestones`.
- Two briefs. The project brief holds vision, users, goals, constraints, non-goals and the features; `brief:lint` fails on any feature-level section, and on a feature missing from it. Each feature brief (`templates/feature.brief.md`) names its project goal and adds "Skeleton" and "Deferred": what the skeleton leaves out, the default it uses, and the draft feature that picks it up. No word cap on either brief: only intake and the brief node read the project brief.
- The brief drafts features (state `draft`) and their stories (backlog status `draft`). The engine never starts a draft; the design makes a draft story ready or drops it. A feature found while prototyping gets a short brief, approved with the prototype.
- Ownership: one feature owns the writes of each domain (`owns`). `process:features` fails when two features own one domain; `design:lint` fails when a story `writes` a domain its feature does not own (MS-5). Reads are free. The script checks the declarations; the reviewer checks the code.
- Backlog items name their `feature`. Items and briefs from before 2.9 keep `milestone` and `docs/milestones/`; the scripts read both, and `--milestone` still works for `--feature`.
- BRIEF-3 and BRIEF-4 merge into BRIEF-3; BRIEF-4 now drafts the features and the skeleton. The lane "Milestone" is now "Project and feature"; `milestone-sync` is now `release-sync`.
- Why: the user ships each feature on its own. Features found while trying the prototype (context ring, effort) need checks, not a new intake. Domain ownership keeps one feature in control of each write.
- Approved by the user on 2026-11-29.

## 2.8.1 (2026-11-29)

- The prototype tooling of ADR 0019 is built. `proto:snapshot` and `proto:compare` are now `built`.
- The dev-only route `/__prototype` opens `src/prototypes/<milestone>/` on a fake store and fake data. Only the dev server serves it; a production build has neither the route nor a prototype. `npm run proto -- <milestone>` opens it in a window with a temporary profile.
- The scenario runner runs `tests/scenarios/<milestone>/*.scenario.ts` on the prototype and on the built app (`playwright.scenarios.config.ts`).
- `proto:snapshot` saves each state as reduced HTML that `design:lint` reads. `proto:compare` fails on a state that differs, is missing, or has no snapshot.
- Two dependency-cruiser rules: production code imports neither `src/prototypes/` nor the dev-only route. The build guard now names them.
- Why: ADR 0019 listed this tooling as not built, so milestones had to use mockups.
- Requested by the user through ADR 0019. No rule changed. The user approves it with the 2.8 PR.

## 2.8.0 (2026-11-29)

- The brief routes to the mockup (static screens), the prototype (looks or behavior to see working), or the feature design (no screens). The prototype no longer updates mockups.
- The prototype runs in the real app from `src/prototypes/<milestone>/`, on a fake store and fake data (ADR 0019, accepted). Its scenarios save each state as reduced HTML in `mockups/<screen>-<state>.snapshot.html`; no screenshots.
- PROTO-1 to PROTO-3 are rewritten. `prototype/<milestone>` replaces `spike/<milestone>` and never merges (`merge:guard`). A story copies from it.
- Prototype code should not reach the milestone. When a story PR brings a part, a story PR deletes it; `stories.json` lists those paths (optional field `prototype`). `validation:lint` fails while the prototype folder exists, so the signed evidence never needs a later commit.
- The test author writes the scenarios, so the builder never writes the tests it must pass. Then the test author turns the scenarios of a story into its locked tests (TEST-2). `design:lint` and `spec:lint` accept snapshots as screens. Loop M also returns to the prototype.
- Planned, not built: `proto:snapshot`, `proto:compare`, the dev-only route and fake store, and the dependency-cruiser rule. They are app work for a later change.
- Approved by the user on 2026-11-29.

## 2.7.0 (2026-11-29)

- Mockups come before the feature design. A new node, feature mockup (FM-1, FM-2), mocks every screen and state in `mockups/` on fake data. A prototype, when a flow needs one, ends by updating the mockups. A feature without screens goes from the brief to the feature design.
- The feature spec is for agents. The user approves the screens, then `design:lint --summary`: the stories and the hidden behavior. `feature.spec.md` has "Screens", "Glossary", "Hidden behavior", shared data and interfaces, and ADRs.
- `design:lint` checks that each glossary term is in the final text of the mockups (outside `data-placeholder`), that "Screens" links existing mockups or says why there are none, and, with `--approved`, that each hidden behavior has an answer.
- Loop M: the feature design returns to the mockups when a screen is missing or the flow does not split (cap 2).
- Story design links the approved screens and mocks only a missing one (SD-1). A story is ready when its review passes (BL-2). SR-6 checks the approved screens and answers. PROTO-3 is removed; FD-5 now lists the hidden behavior.
- `ui:terms` is planned: fail when the UI code shows a label that is on no approved mockup.
- Approved by the user on 2026-11-29.

## 2.6.0 (2026-11-29)

- Each design writes the spec of its level: the feature design writes `feature.spec.md` (was design.md); the story design writes `stories/<story>.story.spec.md`.
- Templates: `templates/feature.spec.md` and `templates/story.spec.md`. `spec:lint` asks for the suffix in milestones with stories.json.
- Approved by the user on 2026-11-29.

## 2.5.0 (2026-11-29)

- Data for scripts lives in JSON; documents are prose for the user. The breakdown writes `stories.json` (id, title, checks, areas, needs, priority) and `design.md`, the feature spec. They replace plan.md.
- `design:lint` replaces `plan:lint`. It checks the stories.json schema, coverage, needs and cycles, and the design.md glossary and ADR links. `--summary` prints the stories in build order for approval (BRK-4).
- `spec:lint` and `engine:next` read stories.json. The builder gets design.md and the story spec, and writes no plan file.
- Breakdown is now feature design (FD-1 to FD-5); specify is now story design (SD-1 to SD-3).
- `process:milestones` reads the State line of design.md, or of plan.md for milestones designed before 2.5.
- Approved by the user on 2026-11-29.

## 2.4.0 (2026-11-29)

- Design is a lane. Breakdown runs once per milestone (BRK-1 to BRK-5); specify (SPEC-1 to SPEC-3) and story review (SRV-1 to SRV-4) run per story. They replace DES-1 to DES-7 and DR-1 to DR-6.
- plan.md holds the Stories table (checks, areas, needs, priority) and the Glossary. `plan:lint` checks it. The spec template drops Checks, Terms, and Areas and needs.
- `spec:lint` flags quoted UI text that is not a glossary term. `engine:next` reads areas and needs from the plan row; milestones specified before 2.4 keep them in the spec.
- Story review criteria SR-1 to SR-8 live in process.json. `process:verdict --node story-review` refuses a verdict without one per criterion. A new role, story reviewer, reads only its node.
- An architecture change is never part of a design: it is a proposed ADR (BRK-3, BASE-3, ESC-1).
- docs/decisions splits: architecture ADRs in docs/adr/, process and tooling records in docs/records/. Each record has a Kind line; `decisions:check` checks it. Numbers stay one sequence.
- docs/process/decisions.md is now escalation.md; DEC-n rules are now ESC-n.
- Approved by the user on 2026-11-29.

## 2.3.0 (2026-11-29)

- No coordinator session. The engine is a script: it owns backlog, merge, regression and milestone sync. `engine:run` is planned.
- Retrospective and process change move to the starting session. Test disputes go to the test author, escalations to the user (DEC-4, DEC-6, loop B).
- Loops cap executions only. Each agent stage has a token cap per run; `process:ledger` stops a run over it (BUD-1, BUD-3, BUD-4).
- The ledger and the review verdicts stay in the engine's copy; the validation PR commits them to `release/<id>`.
- Regression: the full suite runs locally at validation and is signed; CI checks the evidence. A nightly run is optional (REG-1, REG-2).
- A spike branch never merges (PROTO-2), now decided.
- Approved by the user on 2026-11-29.

## 2.2.0, 2026-11-29

- Conventional branch names (user, 2026-11-29, option A): `release/<milestone>` collects stories; `feature/<milestone>-<story>` and `bugfix/<milestone>-<story>` for stories; `hotfix/`, `chore/`, and `spike/<milestone>` for prototypes. `process.json` lists them under `branches`.
- merge:guard needs base `release/<id>` and a `feature/` or `bugfix/` head, and refuses `spike/`.
- The ruleset `milestone.json` becomes `release.json`. It protects `release/**`, and `milestone/**` until the open milestones migrate. CI runs on pushes to both. The lock check treats both as story bases.

## 2.1.0, 2026-11-29

- A milestone is a feature: you specify its stories together and accept it in one release. Development sees only stories. User, 2026-11-29.
- New nodes: prototype, backlog (the engine hub), regression. Removed: hand test (the prototype replaces it) and fix (defects become backlog stories).
- engine:next picks the next ready story: priority, needs, no shared area. `engine.slots` (6) is one line in process.json. User, 2026-11-29.
- Each milestone keeps its branch `milestone/<id>`; stories merge there; the user merges it to main. Milestone sync stays.
- The backlog holds stories with states ready, building, review, done, released.
- process:regression runs the full suite on a milestone branch and adds failures as stories.
- process:map generates map.html from process.json and map.json; process:check fails when it is stale.
- Removed seven rules a script or CLAUDE.md already enforces: BL-1, BL-4, MERGE-5, BUILD-6, BUILD-7, BUD-6, REG-3. The rule budget stays at 120.

## 2.0.0, 2026-11-28

- The process becomes a graph: `process.json` with nodes, edges, loops, roles and budgets. One file per node.
- Budgets move from the whole milestone to the loops. Reason: the milestone cap rose seven times in m0, m1 and m1b.
- New budgets for instructions (words per file and per role) and for learnings (rules per node, per milestone and in total).
- Deterministic guards become scripts. `scripts.md` lists the built and planned ones.
- New nodes: intake, fix, hotfix, process change, milestone sync, waiting, stopped.
- Every rule gets an id.
- Built: all 20 process scripts in scripts/process/, with tests in tests/process/. No guard of kind script is prose any more.
- Node files show their contract, rendered from process.json by process:render. process:check fails on a stale block.
- CLAUDE.md: one command before each commit (process:prepush) and worktree:check before a checkout.
- Cutover: CLAUDE.md and the role files point to docs/process/. docs/process.md is removed. user-preferences.md keeps the patterns; the answers move to user-answers.jsonl.
- Milestone states: many specifying, one building, any closing. The user set the building limit to 1 on 2026-11-29, as one line of config (`milestones.limits.building`).
- Every open milestone migrates to 2.0. Asked by the user on 2026-11-29.
- Review of the intake stage (user, 2026-11-29): a backlog (docs/backlog.jsonl, script backlog) holds open items; intake needs the latest origin/main; intake carries open decisions and stopped loops; the forecast moves to the design review.
- User decisions of 2026-11-29: the coordinator never builds; the builder guard hook is removed; the loop caps hold; each loop gets a token cap (values after a probe).
- Asked by the user on 2026-11-28. Active when the user merges it to main.
