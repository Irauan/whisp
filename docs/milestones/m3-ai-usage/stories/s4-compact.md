# S4 Compact conversation: story spec

Status: approved by the user, 2026-11-28, after design review runs 1 to 5 (each FAIL, all findings fixed).

- Milestone: m3-ai-usage.
- Checks: C13, C14.
- Mockup: `s4-compact.mockup.html`, states 1 to 3.
- Depends on: S1, and M2 S1 (the command tag and the `command` input of `sessions.send-message`).

## Facts from the adapter

- `/compact` is a command of Claude Code. The adapter lists it in `available_commands_update` (M2 S1).
- The adapter hides `/compact` on replay (`REPLAY_HIDDEN_COMMANDS`). Aether keeps its own transcript in SQLite, so the user entry stays.
- After a compaction, the next `usage_update` reports the smaller context. The live check C13 confirms it.

## Behavior

1. The menu ends with a 1 px divider and the action "Compact conversation".
2. A click, or Enter on the focused action, closes the menu and calls `sessions.send-message` with the command `compact` and no text.
3. The agent receives `/compact`. The transcript shows a user entry with the tag `compact`, as M2 S1 does for a picked command.
4. While a turn runs, or while the agent starts, the action is disabled. Its tooltip says "Wait for Claude to finish."
5. With no process, the action is enabled. Send starts the agent, as for any message (M2 S2).
6. The ring follows the next `usage_update`, as in S1.

## Screens

Mockup `s4-compact.mockup.html`:

1. The menu with "Compact conversation" enabled.
2. Disabled while a turn runs, with the tooltip.
3. After the click: the transcript with the user entry and its `compact` tag, and the ring at a lower fill.

- The action row: 32 px, the text in `--text`, hover `--hover`, like the menu rows of the app (`Menu.tsx`).

## Data

- No change. The `user` entry uses the optional `command` field of M2 S1.

## Interfaces

- `sessions.send-message` contract: `text` may be empty when `command` is set. Today `text` has `min(1)` (`send-message.contract.ts` 16). If M2 S1 does not relax it, S4 does. The handler sends `/compact`.
- `UsageMenu.tsx` calls the send path of `ReplyComposer` with the command `compact`.
- No new port or event.

## Terms

- UI: "Compact conversation", "Wait for Claude to finish.".

## Error and empty states

| Case | Action |
|---|---|
| Turn running or agent starting | Disabled, with the tooltip |
| Send fails | The failed-turn line of m1-chat, as for any message |

## Checks

| Check | Given | When | Then | Test |
| --- | --- | --- | --- | --- |
| C13, C14 | Brief | | | Acceptance; C13 also live |
| S4-1 | The menu open, agent idle | The user presses Tab to the action and Enter | The agent receives `/compact`. | Acceptance |
| S4-2 | The agent starts (no process before) | The user opens the menu | The action is disabled until the agent is ready. | Acceptance |
| S4-3 | The contract | `{ text: '', command: 'compact' }`; `{ text: '' }` | Accepted; refused. | Unit |

## Files and dependencies

- `src/renderer/src/components/UsageMenu.tsx`, `ReplyComposer.tsx`
- `src/features/sessions/send-message/send-message.contract.ts`
- `tests/acceptance/m3-ai-usage/s4/` (new), `tests/simulated-agent/` (test author only)
- S4 can run beside S2 or S3. Its builder syncs before the PR, because all three touch `UsageMenu.tsx`.

## Open choices

1. **Confirm before compact.** A (recommended): no dialog, like Copilot and Claude Code. Impact: one click compacts. B: a confirm dialog. Impact: safer, one more click. Easy to revert.
2. **Text in the entry.** A (recommended): only the tag `compact`. B: the tag and the text "Compact conversation". Impact: B sends extra text that Claude reads as compact instructions.
