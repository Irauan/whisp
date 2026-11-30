# Models

Status: set by the user on 2026-11-26; effort changed by the user on 2026-11-29. `docs/process/process.json` holds the model and effort of each role. This document keeps the reasons.

## Rules

- The test author, the reviewer and the validator rank above the builder.
- When the builder uses the top model, the other roles use a higher effort.
- The coordinator chooses the model and the effort per run. The coordinator may raise or lower them.
- The coordinator records the model, the effort and the reason of each run in `metrics.md` of the milestone.
- The starting session never uses a light model (Haiku).

## Roles

| Role | Model | Effort | Why |
|---|---|---|---|
| Test author | Opus 5.5 | medium | A weak test lets a wrong build pass. |
| Builder | Sonnet 5.5 | high | Bounded work with locked tests and an advisor. |
| Reviewer | Opus 5.5 | medium | It must find what the builder missed. |
| Validator | Opus 5.5 | medium | It judges the whole milestone against the brief. |
| Story reviewer | Opus 5.5 | medium | A wrong spec becomes a wrong test and a wrong build. |
| Architecture reviewer | Opus 5.5 | medium | It judges the architecture and measures the code against it. |
| Advisor | Fable 5.2 | not set | Senior engineer for the builder. |

- Opus 5.5 runs at medium (the user, 2026-11-29). Medium is its default; in Anthropic's testing it matches or beats Opus 5 at high on coding and code review, with fewer tokens, and Opus 5.5 thinks more at each level. A role goes back to high only when its ledger shows missed findings or extra loops.

- The role files in `.claude/agents/` set the model and the effort of each role.
- The aliases `opus` and `sonnet` follow the latest version.
- The coordinator records the exact version in the same place.

## Advisor

- Every agent can use the advisor.
- `.claude/settings.json` sets `advisorModel` to `fable`. Each new session in this repository starts with the Fable advisor.
- On some plans, Fable needs the usage-credits consent first. Run `/model fable` once and accept it.
- A choice made through Remote Control applies only to that session.
- `/advisor` in a running conversation keeps the old advisor model until `/clear` or `/compact`.
- Subagents inherit the advisor from the coordinator.
- Every agent asks the advisor first. `docs/process/escalation.md` says what goes to the user.

## Changing a row

- A change of a row in the table above goes to the user.
- A change for one run follows the rules above.
