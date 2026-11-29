# Decisions and escalation

## Who decides

| User | Advisor decides, the agent records it | Agent alone |
|---|---|---|
| Brief, scope, non-goals | Interfaces between modules | Names and structure inside a module |
| Saved data format, in the design review | Additions to an approved saved format | Unit test design |
| Security, permissions, credentials | New library with a free license | Fixes of findings within the limits |
| Money and paid services | Error and empty states not in the spec | |
| Change of an approved decision | Visual details from an approved mockup | |
| A choice that is hard to revert | Other choices inside an approved spec | |
| A change of an approved hot item | | |
| Weaker gate, locked test meaning, process rule | | |
| Acceptance, merge to `main`, release | | |

- DEC-1: A choice is hard to revert when its undo needs a migration of saved data, a change in several modules, or a change of an approved decision.

## Escalation

- DEC-2: Ask the advisor first. Give the choice, the options, your recommendation and the files that apply.
- DEC-3: The advisor answers with a decision, a reason, whether it is hard to revert, and whether the user likely disagrees.
- DEC-4: Escalate to the coordinator when the item is in the user column, hard to revert, a likely disagreement, or the advisor is missing.
- DEC-5: Otherwise apply the decision. Record it in the PR under "Advisor decisions".

## Questions to the user

- DEC-6: The coordinator sends all waiting questions together.
- DEC-7: Each question gives the options, the advisor's pick, and the impact of each option in one line.
- DEC-8: Each answer goes to `docs/user-answers.jsonl`. The advisor reads only the patterns in `docs/user-preferences.md`.
