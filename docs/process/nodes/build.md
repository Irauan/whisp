# Build

Owner: builder. Contract: `process.json`, node `build`. Loops B and C.

- BUILD-1: Make the locked tests pass through TDD. Write unit tests first.
- BUILD-2: Never change a locked file. Dispute a test through the coordinator (loop B).
- BUILD-3: Before you open or update the PR, run `process:prepush`. Then review your own diff against the spec once.
- BUILD-4: Run the story scope of the acceptance tests from a clean working copy. Commit the evidence last.
- BUILD-5: Ask the advisor when the documents do not settle a choice (`decisions.md`). Record each decision in the PR.
- BUILD-6: Never write into the real Aether data folder. Use a fake profile in a temporary folder.
- BUILD-7: Never merge. Never bypass signing. Never change git config.
