# Acceptance tests

Owner: test author. Contract: `process.json`, node `tests`. Skipped when the story changes no behavior.

- TEST-1: Derive each test from a brief check. Name the check id in the test.
- TEST-2: Use the spec and the mockups for flows, states and names.
- TEST-3: Each test must fail because the behavior is missing, not because of a typo or a broken setup. Put each failure message in the PR.
- TEST-4: Commit the tests and their lock entries before any code commit.
- TEST-5: Change a test locked on the base branch only after the coordinator approves. Use the trailer `Locked-Test-Change: <reason>` in the last paragraph of the message.
- TEST-6: A change of the meaning of a test goes to the user.
- TEST-7: Never write product code. Never change a check, a scope or a non-goal.
