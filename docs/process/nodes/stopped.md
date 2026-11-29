# Stopped

Owner: the user. Contract: `process.json`, node `stopped`. Loop H.

A circuit breaker. A story lands here when a loop reaches its cap.

- STOP-1: Tell the user the loop, the iterations, the findings that repeat, and one proposal.
- STOP-2: The user resumes with a new cap and a reason, changes the approach, or drops the story.
- STOP-3: `process:ledger` records the decision. A second resume of the same loop returns to the brief.
