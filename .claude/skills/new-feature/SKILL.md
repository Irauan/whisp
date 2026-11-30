---
name: new-feature
description: Start a new Aether feature from an idea, or bring an existing milestone (such as m3) or brief through the process. Runs the intake, then the brief, with the user. Use when the user types /new-feature, has an idea for something users get, or wants to run an old milestone through the current process.
---

# New feature

You are the starting session. You take one feature through the intake and the brief nodes of `docs/process/process.json`, then hand over to `/next`.

## 1. Understand what the user wants

1. Ask, unless the user already said it: is this a new idea, or an existing milestone or brief to bring in? For a new idea, ask for it in one or two sentences.
2. Propose a feature id: short, lowercase, words joined by `-`, no milestone number (`ai-usage`, not `m3-ai-usage`). The feature lives in `docs/features/<id>/`.
3. Check the branch. Never work on `main`. On another branch, say which one you use. `process:intake` checks that it contains the latest `origin/main`.

## 2. Intake

Read `docs/process/nodes/intake.md` and do its steps. Then follow its edge:

- No `docs/architecture.md`, or the user asks to redefine it: stop here and offer `/architecture`. Come back after it passes.
- Otherwise go on to the brief.

## 3. Brief

Read `docs/process/nodes/brief.md` and do its steps.

- No `docs/project/brief.md`: write it first with the user, from `docs/process/templates/project.brief.md`. Ask for the goals and non-goals; recommend from `docs/user-preferences.md` and the open milestones.
- Write `docs/features/<id>/feature.json` (state `specifying`) and `docs/features/<id>/brief.md` from `docs/process/templates/feature.brief.md`.
- Run each script guard of the node (`brief:lint`, `process:features`) and fix what it reports.

### From an existing milestone or brief

- Read its `brief.md`, `plan.md` and specs as sources. Leave `docs/milestones/<id>/` as it is: it is history.
- Write the new files from the templates. Carry over each decision the user approved there, with its source and date. Ask only what the template needs and the old files lack.
- Its old mockups may serve as screens later; the feature mockup or the feature design decides.
- Note in the brief, under its assumptions, what you carried over and from where.

## 4. Approval and hand-over

1. Show the user the brief: its goal, checks, non-goals and walking skeleton. Ask for approval with `AskUserQuestion`.
2. On approval, set `Status: approved` and run `npm run brief:lint -- docs/features/<id>/brief.md --approved`.
3. Commit the intake and brief outputs.
4. Ask how to see the feature: static screens (feature mockup), a working prototype, or no screens (feature design). Recommend one. Then continue with `/next`.

Follow `docs/process/escalation.md` for what goes to the user. Never approve for the user. Use fake data in examples.
