# Checklist: code review

The story review uses it with the rules of `docs/architecture.md` that the code review checks.

- Design: the change belongs in this module, and its parts interact as the architecture says.
- Function: it does what the spec says. Check the edge cases, errors and concurrency.
- Complexity: each function can be understood quickly. No speculative feature, no layer the story does not need.
- Tests: present, correct, and they fail when the code breaks.
- Names and comments: names say what a thing is; comments say why.
- Consistency: follows the existing patterns and the style rules. A pure preference is a note, never a finding.
- Documentation: user and build documentation change with the code.
- Read each changed line in the context of its whole file.
- Do not accept a change that leaves the code harder to change than it was.
