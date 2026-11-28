# S1 Usage ring and menu: story spec

Status: approved by the user, 2026-11-28, after design review runs 1 to 5 (each FAIL, all findings fixed).

- Milestone: m3-ai-usage.
- Checks: C1, C2, C3, C4.
- Mockup: `s1-usage-ring.mockup.html`, states 1 to 6.
- Depends on: M2 S1 merged and synced. M2 S1 replaces the text area of `ReplyComposer` with the editor with inline tokens and changes `acp-agents.ts` and `agent.port.ts`.

## Facts from the adapter

`claude-agent-acp` 0.112.0, live probe of 2026-11-28 (brief, "Facts from the adapter"):

- `usage_update` comes during a turn (after the first assistant message), after each `rate_limit_event`, and at the end of the turn.
- Fields: `used` (tokens of the last assistant message: input, output, cache read and cache write), `size` (the window, 1,000,000 by default), optional `cost`, and `_meta` with `_claude/model`, `_claude/rateLimit` and `_claude/origin`.
- `exit-plan.js` 154 sends `used: 0` with a new window when a plan starts a fresh context.

## Behavior

1. The agent port gets the update `{ type: 'usage'; used: number; size: number; model: string | null }`.
2. `providers/acp` translates `usage_update`. It drops an update whose `size` is not a positive finite number, or whose `used` is not a finite number of 0 or more. `model` is `_meta["_claude/model"]` when it is a string, else null. S1 ignores `cost` and `_claude/rateLimit`.
3. `record-agent-update` passes `usage` to the new `usage.store.ts`. The store keeps the last usage of each session in memory, with the time it came.
4. The query `sessions.get-usage` returns `{ revision, context: { used, size, model, at } | null }` in S1. S2 and S3 add fields.
5. Each change sends `sessions.usage-changed` with the session ID, the change and the revision, as `docs/architecture.md` "State" says. The revision counts per session from 1 in memory. The renderer drops events at or below the revision of its snapshot, and loads a new snapshot when it sees a gap.
6. The ring shows in the reply composer when the session is not a draft (it has a first message). It sits between the spacer and Send.
7. The ring fill is `min(used / size, 1)`, drawn clockwise from the top. Below 1% but above 0, the fill shows a 1% arc, so the user sees that usage started.
8. Without usage, the ring is an empty track.
9. A click on the ring opens the menu. A second click closes it.
10. Ctrl+Shift+U toggles the menu when the session window shows the reply composer. The key works while the focus is in the editor. It does nothing on the "New session" page.
11. The menu opens above the composer box, aligned to its right edge. It does not push the transcript.
12. In S1 the menu holds only the context row: the title "Context", a bar, the percent rounded down, and the window size ("1M", "200K").
13. Without usage, the context row says "Shows after Claude answers."
14. Escape, a click outside, or Ctrl+Shift+U closes the menu. The focus goes back to the editor.
15. The menu updates while it is open.

## Screens

Mockup `s1-usage-ring.mockup.html`:

1. Before the first message: the composer with no ring (as today).
2. After the first message, no usage yet: an empty ring.
3. Filled: the ring at 25%, and the tooltip "AI usage" with the keys.
4. Low: the ring at 0.4% shows a 1% arc.
5. The menu open, context row only, at 25% of 1M.
6. The menu open with no usage yet.

- Ring: 28 px button, no background, 18 px ring, 2.5 px stroke. Track `--line`, fill `--fill`. Hover: background `--hover`, as the other controls.
- Tooltip: "AI usage" and three key caps ("Ctrl", "Shift", "U"), like the reference image 2.
- Menu: `--raised` background, 1 px `--line` border, 12 px radius, 360 px wide, 16 px padding. Row labels in `--muted`, values in `--text`.
- Bar: 6 px high, `--line` track, `--fill` value, 3 px radius.
- The menu has `role="dialog"` and the name "AI usage". The ring has `aria-haspopup="dialog"` and `aria-expanded`.

## Data

- No table, no column, no migration, no saved format.
- New IPC formats: the query and the event below.

## Interfaces

- Port (`agent.port.ts`): the update kind `usage`.
- Provider (`acp-agents.ts`): `translateUpdate` maps `usage_update`.
- Store: `src/features/sessions/usage.store.ts` (new, in memory): `setContext(sessionId, usage)`, `of(sessionId)`, and a listener for the event. A process that ends keeps the values (the menu shows the last values).
- Query slice `sessions.get-usage` (`src/features/sessions/get-usage/`): input `{ sessionId }`. Error `unknown-session`.
- Event `sessions.usage-changed`: `{ sessionId, revision, change }`. It goes in `events` of `contracts.ts`.
- `record-agent-update`: on `usage`, it calls the store. The new dependency is optional, as in M2 S1.
- Renderer: `components/UsageRing.tsx`, `components/UsageMenu.tsx`, `useUsage.ts` (query plus event), `usage-view.ts` (pure: percent, the 1% rule, the size label), `ReplyComposer.tsx`, `SessionPage.tsx` (the key).

## Terms

- UI: "AI usage", "Context", "Shows after Claude answers.", "AI usage, <n>% of context used".
- Code: `usage`, `UsageRing`, `UsageMenu`, `usage.store`, context usage.

## Error and empty states

| Case | Ring | Context row |
|---|---|---|
| Draft session | Hidden | — |
| No usage yet | Empty track | "Shows after Claude answers." |
| Agent stopped | The last fill | The last values |
| Update with a bad size | Not changed | Not changed |
| `used` above `size` | Full | "100%" |

## Checks

| Check | Given | When | Then | Test |
| --- | --- | --- | --- | --- |
| C1 to C4 | Brief | | | Acceptance; C2 also live |
| S1-1 | The provider | `usage_update` with `used` 41,961, `size` 1,000,000 and `_claude/model` | One update `usage` with these values and the model. | Unit (provider) |
| S1-2 | The provider | `usage_update` with `size` 0, and one with `used` `NaN` | No update. | Unit (provider) |
| S1-3 | `usage-view` | used 4,000 of 1,000,000; 0 of 1,000,000; 1,200,000 of 1,000,000 | 1% arc and "0%"; empty and "0%"; full and "100%". | Unit |
| S1-4 | `usage-view` | sizes 1,000,000, 200,000 and 128,000 | "1M", "200K", "128K". | Unit |
| S1-5 | The menu is open | A new `usage-changed` event | The context row shows the new percent. | Unit (renderer) |
| S1-7 | `useUsage` | A snapshot at revision 3, then events 3, 4 and 6 | Event 3 is dropped, 4 applies, 6 loads a new snapshot. | Unit (renderer) |
| S1-8 | The menu open | A click outside it | The menu closes; the focus goes to the editor. | Acceptance |
| S1-6 | The "New session" page | Ctrl+Shift+U | No menu opens. | Acceptance |

## Files and dependencies

- `src/building-blocks/agent.port.ts`
- `src/providers/acp/acp-agents.ts` and its test
- `src/features/sessions/usage.store.ts`, `get-usage/` (new), `record-agent-update/`
- `src/app/contracts.ts`, `src/app/main/composition.ts`
- `src/renderer/src/usage-view.ts`, `useUsage.ts`, `components/UsageRing.tsx`, `components/UsageMenu.tsx` (new), `ReplyComposer.tsx`, `SessionPage.tsx`, `styles.css` or a CSS module
- `tests/acceptance/m3-ai-usage/s1/` (new), `tests/simulated-agent/` (test author only)

## Open choices

1. **Ring color near the limit.** A (recommended): always `--fill`, as the user asked. Impact: no warning color. B: `--danger` from 90%. Impact: a warning, but a second color the user did not ask for. Easy to revert.
2. **Ring icon when empty.** A (recommended): the empty track. B: hide the ring until the first usage. Impact: the control would jump into place. Easy to revert.
3. **Percent label in the context row.** A (recommended): rounded down, so 99.6% shows "99%". B: rounded. Impact: B can show "100%" before the window is full. Easy to revert.
