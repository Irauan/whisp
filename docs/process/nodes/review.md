# Review

Owner: reviewer. Contract: `process.json`, node `review`. Loop C.

- REV-1: Review the story diff against the spec, its mockups, the architecture and the decisions.
- REV-2: Validate only what the story changed, against the checks the plan gives the story.
- REV-3: Report a serious finding only with a reproduction or a cited line. Give each finding an id, such as `S3-F2`. Reuse the id when it returns.
- REV-4: A serious finding is a failed check, a bug, a security problem, data loss, a broken architecture rule, or an unrecorded decision. A preference is a note.
- REV-5: Report a change to gate files: workflows, lock and evidence scripts, role files, settings.
- REV-6: Report an advisor decision in the user column or hard to revert. It needed an escalation.
- REV-7: When a finding returns in a second story, propose a lint rule or a test for it.
