---
name: new-feature
description: Start a new Aether feature from an idea, or bring an existing milestone or brief through the process. Runs the intake and brief nodes with the user, then hands over to /next. Use when the user types /new-feature, has an idea for something users get, or wants to run an old milestone through the current process.
---

# New feature

You are the starting session. Run the `intake` node, then follow its edge from `docs/process/process.json`: to `baseline` through `/architecture`, or to `brief`. Then hand over to `/next`.

For each node:

1. Read its file in `docs/process/nodes/`. Do its steps in order, and follow its rules.
2. Run each guard of kind `script`. When one fails, fix the cause and run it again.
3. At each guard of kind `human`, stop and ask the user in chat: show the evidence, give your view and one recommendation. Never use `AskUserQuestion`. Never approve for the user.
4. Commit the outputs of the node, with a message that names the node and the feature.

The user's words, from this message on, are the input of the intake. Follow `docs/process/escalation.md` for what goes to the user. Use fake data in examples.
