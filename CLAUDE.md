# Aether

Aether is a desktop workspace for agent sessions. It uses Electron, React and TypeScript.

## Rules for every session

- Read [docs/process/README.md](docs/process/README.md) first. It binds every session and names what your role reads.
- Read [docs/architecture.md](docs/architecture.md) before you change code.
- Never change an approved decision in [docs/decisions/](docs/decisions/) alone.
- State lives in files. Do not rely on the conversation of another session.

## Environment

- Windows 11. Node 24.15 or later.
- Before each commit, run `npm run typecheck`, `npm run lint`, `npm run architecture`, `npm test` and `npm run process:check`.
- Before you push a story branch, run `npm run lock -- --base origin/milestone/<id>`.
- Never write into the real Aether data folder (`%APPDATA%\aether`). Use a fake profile for probes.

## Git

- Wait for each signing or SSH approval. A story without approval waits; independent stories continue.
- Never bypass signing. Never use `--no-gpg-sign`. Never change git config.
- Use auto mode. Never use bypass mode.
- Never merge a PR unless your node says so. Only the user merges to `main`.

## Public repository

- Never write a token, a key or real account data in a file.
- Use fake data in tests and examples.
