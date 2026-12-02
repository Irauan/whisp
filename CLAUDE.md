# Aether

Aether is a desktop workspace for agent sessions. It uses Electron, React and TypeScript.

## Rules for every session

- Read [docs/process/README.md](docs/process/README.md) first. It binds every session and names what your role reads.
- Read [docs/architecture.md](docs/architecture.md) before you change code.
- Never change an approved decision in [docs/adr/](docs/adr/) (architecture) or [docs/records/](docs/records/) (process and tooling) alone.
- State lives in files. Do not rely on the conversation of another session.

## Environment

- Windows 11. Node 24.15 or later.
- Before each commit, run `npm run process:prepush`. Before you push a story branch, add `-- --base origin/release/<id>`.
- Before you check out a branch, run `npm run worktree:check -- <branch>`.
- Never write into the real Aether data folder (`%APPDATA%\aether`). Use a fake profile for probes.

## Git

- Wait for each signing or SSH approval. A story without approval waits; independent stories continue.
- Never bypass signing. Never use `--no-gpg-sign`. Never change git config.
- Use auto mode. Never use bypass mode.
- Name branches `feature/`, `bugfix/`, `hotfix/`, `chore/`, `spike/` or `release/` (`docs/process/process.json`, `branches`).
- Never merge a PR unless your node says so. Only the user merges to `main`.

## Public repository

- Never write a token, a key or real account data in a file.
- Use fake data in tests and examples.
