# 0018 A GitHub account for the agents

Date: 2026-11-29
Status: open. The user decides.
Kind: process

## Context

- All agents use the user's GitHub account and SSH key. 1Password asks the user to approve each signature and each SSH connection.
- So GitHub cannot tell the user from an agent. "Only the user merges to `main`" is a text rule, not a rule GitHub enforces.
- Required reviews were rejected in m0, because GitHub does not let an author approve their own PR.
- The prompts led to commits through `gh` with GitHub signing in m1 (user answer of 2026-11-27).
- The user considers a separate GitHub account for Claude.

## Options

1. **Machine user account** for the agents.
   - A collaborator with the Write role, not Maintain or Admin.
   - Its own SSH signing key, registered on that account.
   - A fine-grained token for `gh`, limited to this repository.
2. **GitHub App** installed on this repository.
   - Short-lived installation tokens and narrow permissions.
   - Commits through the API show as verified. Needs a script that mints tokens. Has no SSH signing key.
3. **Keep the user's account.** The present state.

## Recommendation

Option 1. It works with `git` and `gh` as the agents use them today, and it lets GitHub enforce the rules.

With it, the rulesets change:

- `main`: a PR needs one approval from the user and the required checks. The agent account cannot approve its own PR, so only the user can merge to `main`.
- `milestone/*`: the agent account merges a story after the checks. No approval is needed.
- No bypass for the agent account on either ruleset.

## Consequences

- The accepted gap of m0 "CI cannot tell who changed a locked test" narrows: GitHub tells the user from the agents. It still cannot tell one role from another.
- Where the agent's signing key lives decides how many prompts remain. That is a security choice for the user.
- Check GitHub's terms for machine accounts before you create it.
- The user creates the account, the key and the token. No agent creates accounts or handles the token in a file.
