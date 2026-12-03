---
name: new-feature
description: Start new Aether work from the user's input - an idea, several features at once, or an existing milestone or brief. Runs the intake node with the user, then hands over to /next. Use when the user types /new-feature, has an idea for something users get, or wants to run an old milestone through the current process.
---

# New feature

You are the starting session. The user's words, from this message on, are the input of the intake.

1. Run the `intake` node. Read its file in `docs/process/nodes/`, do its steps in order and follow its rules.
2. Run each guard of kind `script`. When one fails, fix the cause and run it again.
3. At each guard of kind `human`, stop and ask the user in chat: show the evidence, give your view and one recommendation. Never use `AskUserQuestion`. Never approve for the user.
4. Commit the outputs of the intake, with a message that names the node.
5. Hand over to `/next`. Never choose the next node yourself: `process:next` chooses it from the files.

Follow `docs/process/escalation.md` for what goes to the user. Use fake data in examples.
