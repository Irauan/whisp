# S6 Thinking orb: story spec

Status: approved by the user, 2026-11-28, after design review runs 1 to 5 (each FAIL, all findings fixed).

- Milestone: m3-ai-usage.
- Checks: C22, C23, C24.
- Mockup: `s6-thinking-orb.mockup.html`, states 1 to 7.
- Depends on: nothing of M3. It touches `SessionPage.tsx`, which M2 and S1 also touch, so its builder syncs before the PR.

## User decisions (2026-11-28)

- Add the library `thinking-orbs` and replace the spinner while the agent works.
- The orb replaces only the spinner of the dock status line. The other spinners stay.
- The orb state follows the activity of the agent.

## Facts

- `thinking-orbs` 0.3.2 on npm: MIT, peer dependency React 18 or later, no other dependencies, 130 KB unpacked, one maintainer, first release 2026-07-21. Repository: `github.com/Jakubantalik/Libraries.dev`.
- `<ThinkingOrb state size theme speed paused aria-label />`. It draws on a 2D canvas. States: `working`, `searching`, `solving`, `listening`, `connecting`, `weaving`, `composing`, `breathing`, `shaping`. Sizes 64 and 20.
- It is monochrome. `theme="dark"` draws light dots for a dark background.
- It has `role="img"` and an `aria-label` per state. With `prefers-reduced-motion: reduce`, it draws one still frame. It pauses offscreen and in a hidden tab.
- Aether shows the dock line today (`SessionPage.tsx` 158-180): "Starting Claude Code", "Working" and "Waiting for your answer", each with the `lucide-react` `Loader` that spins.
- ACP tool calls carry a `kind`: `read`, `edit`, `delete`, `move`, `search`, `execute`, `think`, `fetch`, `other`.

## Behavior

1. Aether adds `thinking-orbs` at the exact version 0.3.2 (no range).
2. The dock status line shows `<ThinkingOrb size={20} theme="dark">` in the place of the `Loader`. The text of the line stays.
3. The orb state follows the activity:

| Activity | Orb state |
|---|---|
| The agent starts ("Starting Claude Code") | `connecting` |
| The last update of the turn is thought text | `solving` |
| A tool runs with kind `read`, `search` or `fetch` | `searching` |
| A tool runs with kind `edit`, `delete` or `move` | `shaping` |
| A tool runs with kind `execute` | `working` |
| The last update of the turn is answer text | `composing` |
| A card waits for the user ("Waiting for your answer") | `breathing` |
| Any other activity, or none yet | `working` |

4. "The running turn" is the entries after the last user entry. "The last update" is the newest of these entries. A running tool wins over text: while a tool is open (`isOpenTool` of `entry.ts`: `pending` or `in_progress`), its kind decides. With two open tools, the newest decides. A waiting card wins over an open tool: the state is `breathing`.
5. The state changes at most every 600 ms, so the orb does not flicker between short updates (open choice 2).
6. The orb has no label of its own: the text of the line names it. The library sets `role="img"`, so `AgentOrb` puts the orb inside a `span` with `aria-hidden="true"`, as the `Loader` today.
6a. That `span` has `data-state` with the orb state that shows. Tests read it; the canvas shows no state that a test can read.
7. The orb is light on the dark theme of Aether (`theme="dark"`). Aether has only a dark theme.
8. Reduced motion: the library draws one still frame. Aether adds nothing.
9. A pure function `orbState(view)` in `src/renderer/src/orb-state.ts` maps the session view to the state. The component only renders it.

## Screens

Mockup `s6-thinking-orb.mockup.html` (the orb is a static drawing; the real one animates):

1. Starting: `connecting`, "Starting Claude Code".
2. Thinking: `solving`, "Working".
3. Reading files: `searching`, "Working".
4. Editing: `shaping`, "Working".
5. Running a command: `working`, "Working".
6. Writing the answer: `composing`, "Working".
7. Waiting for the user: `breathing`, "Waiting for your answer".

- The orb is 20 px, at the place of the 16 px `Loader`. The line keeps its height; the gap to the text stays 8 px.

## Data

- No saved data, no IPC change. The view already has the entries and the status.

## Interfaces

- `package.json`: `thinking-orbs` 0.3.2 in `dependencies`.
- `src/renderer/src/orb-state.ts` (new, pure) and its test.
- `src/renderer/src/components/AgentOrb.tsx` (new): the orb with the 600 ms rule.
- `SessionPage.tsx`: the three dock lines use `AgentOrb`.
- The architecture tests: the renderer may import `thinking-orbs`. Canvas is allowed; oxlint has no rule against it.

## Terms

- UI: no new text.
- Code: `AgentOrb`, `orbState`, orb state.

## Error and empty states

| Case | Orb |
|---|---|
| No update yet in the turn | `working` |
| A tool with kind `other` or none | `working` |
| Reduced motion | One still frame of the state |
| The canvas cannot draw | The line shows its text only |

## Checks

| Check | Given | When | Then | Test |
| --- | --- | --- | --- | --- |
| C22 to C24 | Brief. The simulated agent holds each step until the test sees the `data-state`, and closes each tool before the next step. The C22 tools ask no permission, else the orb shows `breathing`. The tests do not sleep and do not measure 600 ms. | | | Acceptance |
| S6-1 | `orbState` | Each row of the table of rule 3 | The state of that row. | Unit |
| S6-2 | `orbState` | A running `read` tool and newer answer text | `searching`. | Unit |
| S6-3 | `AgentOrb` | Three state changes within 600 ms | One change shows, then the last state. | Unit (renderer, fake timers) |
| S6-4 | The dock line "Working" | — | No element with the class `spin` in `.agent-status`. The plan widget keeps its spinner. | Acceptance |

## Files and dependencies

- `package.json`, `package-lock.json`
- `src/renderer/src/orb-state.ts`, `components/AgentOrb.tsx` (new), `components/SessionPage.tsx`
- `tests/acceptance/m3-ai-usage/s6/` (new)
- Locked m1 tests that look for the dock spinner: the test author checks them. If one changes meaning, it goes to the user.

## Open choices

1. **The new library.** The advisor decides a library with a free license (`docs/process.md`, "Decisions"). Recommendation: accept, pinned at 0.3.2. Impact: a young package with one maintainer; the pin and the lock file limit the risk. B: draw our own dots. Impact: no new package, much more work.
2. **The 600 ms rule.** A (recommended): at most one change each 600 ms. Impact: a calm orb. B: change at each update. Impact: the orb can flicker during fast tool runs. Easy to revert.
3. **The size.** A (recommended): 20, the inline preset. B: 64, the avatar preset, above the line. Impact: B is more visible but takes room from the transcript.
