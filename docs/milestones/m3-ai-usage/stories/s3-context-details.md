# S3 Context details: story spec

Status: approved by the user, 2026-11-28, after design review runs 1 to 5 (each FAIL, all findings fixed).

- Milestone: m3-ai-usage.
- Checks: C11, C12.
- Mockup: `s3-context-details.mockup.html`, states 1 to 5.
- Depends on: S2 (the hidden report), M2 S2 (the agent starts when a session opens) merged and synced.

## Facts from the adapter

Live probe of 2026-11-28:

- The prompt `/context` runs as a local command, with 0 tokens.
- Its synthetic assistant message has `context_usage` (`SDKContextUsage`, `sdk.d.ts` 4135):
  - `model`, `total_tokens`, `raw_max_tokens`, `percentage` (0 to 100 and more), optional `over_limit`.
  - `categories[]`: `name`, `tokens`, `kind` (`used`, `free`, `buffer`, `deferred`) only (`sdk.d.ts` 4201-4211). No `id` and no `color`. Probe order: System prompt, System tools, System tools (deferred), Memory files, Skills, Messages, Autocompact buffer, Free space.
  - `memory_files[]`: `path`, `type`, `tokens`.
  - `mcp_tools[]`: `name`, `server_name`, `tokens`.
  - `agents[]`: the custom agents and their tokens.
- The SDK says: classify a row on `kind`, never on the English name.
- `raw_max_tokens` is the compaction window. It can be 200K on a 1M model (`sdk.d.ts` 4148-4150). `usage_update.size` is the model window.

## Behavior

1. `AgentProcess.report('context')` sends `/context` as a hidden prompt, as S2 does for `/usage`.
2. The provider matches the twin by `local_command_run` (`/context`). zod validates `context_usage`. The report is `{ percent, used, size, model, categories, memoryFiles, mcpTools, agents }`. `used` is `total_tokens`, `size` is `raw_max_tokens`.
3. The store keeps the last context report of each session and its time. When the session has no `usage` yet (after a restart), the ring of S1 uses `total_tokens / raw_max_tokens` of the report. The first `usage_update` then replaces it. Accepted: the ring can move a little at that moment.
4. The context row of the menu has a chevron. A click, or Enter on the focused row, expands it. A second click folds it.
5. On expand, the renderer calls `refresh-usage { kind: 'context' }`. The rules of S2 apply: idle, wanted or no process.
6. The details, like the reference image 4:
   - "<percent>% used" and "<used> / <size>" on one line;
   - a segmented bar: one segment for each `used` row and for the `buffer` row, in the order of Claude, each with the width of its share; the rest is the track;
   - one row for each category that is not `deferred`: a color dot, the name, the tokens and the share of `size`;
   - the `deferred` rows after a "Deferred, not in context" subtitle, in `--muted`, without a dot.
7. Colors: by `kind` and order (open choice 1). The `used` rows take the colors of a fixed list in order: `--fill`, `--project`, `--accent`, then grey shades. `buffer` is dark grey. `free` has an empty dot. `deferred` rows have no dot.
8. Folds under the rows: "MCP tools", "Memory files", "Custom agents", each with its count. A fold shows only when its list has items. Each item: the name (or path), and its tokens.
9. After an agent start for a session that has at least one message, the main process asks for `report('context')` once, when the process is ready. The composition root connects it as a callback of the start, as `turnEnded` does today; no use case calls another. The ring then fills without a new message (C12). The title lock of S2 applies: a process without the lock from Claude gets no report, and its ring waits for the first `usage_update`.
10. A failed report keeps the last details and shows the line of S2.

## Screens

Mockup `s3-context-details.mockup.html`:

1. The menu with the context row folded (S1, with a chevron).
2. Expanded, filled: the segmented bar, 8 rows, deferred rows apart.
3. A fold open: "MCP tools" with 3 tools.
4. Expanded while a refresh runs: the last details and a spinner.
5. Expanded with no details yet and the agent busy: "Details show when Claude is idle."

- Rows: 28 px high, name in `--text`, tokens and share right-aligned in `--muted`, like the reference image 4.
- Segmented bar: 8 px high, 1 px gap between segments.
- Folds: a chevron, the title and the count, like the reference image 4.
- The menu grows upward; at most 70% of the window height, then it scrolls.

## Data

- No table, no column, no migration, no saved format.
- File paths of memory files show in the menu only. They are never logged.

## Interfaces

- Port: `report('context')` and `ContextReport`.
- Provider: the zod schema of `context_usage` in `usage-report.ts`.
- Store: `setContextReport(sessionId, report)`.
- Agent start (`agent-start.ts` of M2 S2): a new optional callback `started(sessionId)`. `composition.ts` connects it to the report.
- Query: `context.details: { …, at } | null`.
- Renderer: `components/ContextDetails.tsx` (new), `usage-view.ts` (the colors by kind and order, the shares).

## Terms

- UI: "Context", "% used", "Deferred, not in context", "MCP tools", "Memory files", "Custom agents", "Details show when Claude is idle.".
- Code: `ContextReport`, category, `kind`, deferred.
- The category names are Claude's. Aether does not translate them.

## Error and empty states

| Case | Details |
|---|---|
| No details, agent idle | Spinner, then the details |
| No details, agent busy | "Details show when Claude is idle." |
| No details, no agent | "Shows when Claude Code runs." |
| Failed | The last details and "Could not update. Claude did not answer." |
| `over_limit` | The bar is full and `--danger`; the line says "<percent>% used". |

## Checks

| Check | Given | When | Then | Test |
| --- | --- | --- | --- | --- |
| C11, C12 | Brief | | | Acceptance; both also live |
| S3-1 | The provider | A `/context` report with the twin of the probe | One report with 8 categories in order; no chunk reaches the port. | Unit (provider) |
| S3-2 | `usage-view` | Categories of kinds `used`, `buffer`, `deferred`, `free` | Bar segments for `used` and `buffer`; `deferred` rows apart. | Unit |
| S3-3 | The store | A context report and no `usage`; then a `usage` | The ring uses the report, then the `usage`. A report after a `usage` does not change the ring. | Unit |
| S3-4 | A session with no message, after a restart | The agent starts | No `/context` prompt. | Acceptance |
| S3-5 | Details with no MCP tools | Expand | No "MCP tools" fold. | Unit (renderer) |
| S3-6 | A report with `over_limit` and percentage 104 | Expand | The bar is full and `--danger`; the line says "104% used". | Unit (renderer) |
| S3-7 | A session with `title_source` `prompt`, after a restart | The agent starts | No `session/set_title` and no `/context` prompt. With `title_source` `agent`: `session/set_title`, then one `/context` prompt. | Acceptance |

## Files and dependencies

- `src/building-blocks/agent.port.ts`
- `src/providers/acp/usage-report.ts`, `acp-agents.ts` and its test
- `src/features/sessions/usage.store.ts`, `agent-start.ts` (M2 S2), `get-usage/`
- `src/renderer/src/usage-view.ts`, `components/ContextDetails.tsx` (new), `components/UsageMenu.tsx`
- `tests/acceptance/m3-ai-usage/s3/` (new), `tests/simulated-agent/` (test author only)

## Open choices

1. **Category colors.** A (recommended): by `kind` and order, from a fixed list of app colors. Impact: stable and true to the SDK rule; the same category can get another color if Claude changes its order. B: by the English name. Impact: fixed colors per category, but the SDK says not to use the name. Easy to revert.
2. **Deferred rows.** A (recommended): show them apart, under a subtitle. Impact: the user sees that they are not in the context. Claude Code's own table puts them inline. B: inline, like Claude Code. C: hide them. Easy to revert.
3. **Skills fold-out.** A (recommended): none, as in the reference image 4. B: add it. Easy to add later.
