# Fix

Owner: builder, then reviewer. Contract: `process.json`, node `fix`.

A fix is a small story. It keeps the roles apart.

- FIX-1: Write a failing test for the defect first. Then fix the code.
- FIX-2: A reviewer checks the fix. It merges through `merge:guard`.
- FIX-3: A fix that changes behavior beyond the defect is a story. Send it to the design node.
