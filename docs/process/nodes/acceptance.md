# Acceptance

Owner: the user. Contract: `process.json`, node `acceptance`. Loop F.

- ACC-1: The coordinator builds one packet with `acceptance:packet`: check verdicts, deviations, advisor decisions, loop counts.
- ACC-2: The user accepts, accepts with deviations, or rejects.
- ACC-3: Each accepted deviation becomes a follow-up for the next intake.
- ACC-4: A rejection becomes a failing check and a new story. A second rejection for the same reason returns to the brief.
- ACC-5: Only the user merges a milestone to `main`.
