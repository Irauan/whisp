// The fixture of the acceptance tests of story S3 of milestone m1b-next-step: the tool groups.
// Spec: `docs/milestones/m1b-next-step/stories/s3-tool-groups.md`, "Checks" T1 to T19, of the kind
// Acceptance: T1 to T7, T12, T13 (its acceptance part), T17 and T19. T14 is the full acceptance suite
// of step 7, with the locked change of "Locked tests"; it adds no test here. The unit checks belong to
// the builder. The visual reference is `s3-tool-groups.mockup.html`, approved by the user on 2026-11-28.
//
// The setup is the chat fixture of m1-chat S4, through the fixtures of S11, S5 and S8: the built app
// in a temporary data folder, a temporary APPDATA and home, the fake `gh`, the simulated agent as
// Claude Code in `agents.json`, and the check that the real data folder (`%APPDATA%\aether`) does
// not change. The profile "Personal" and its draft come from an old `workspace.json`, in plain folders
// under the workspace directory, so Aether asks no trust question. All data is fake. The product has
// no test hook.
//
// The simulated agent. The scenario `steps` sends each tool update through the step `update`, as it
// is, so the locked simulated agent needs no change (spec, "Locked tests"). The updates follow the
// probe of the spec ("Facts from the probe"): a `tool_call` with a general title ("Terminal"), the
// status `pending` and `_meta.claudeCode.toolName`; a `tool_call_update` with the specific title (the
// command), `rawInput.description` and the description as a text content block; a last
// `tool_call_update` with the status `completed` (or `failed`), the output as one text content block,
// no `rawInput` and no `_meta` (a later update can omit it). The content blocks have the ACP shape
// `{ type: 'content', content: { type: 'text', text } }` (`ToolCallContent` of the SDK, `textContent`
// of `claude-agent-acp`).
//
// No test sleeps. A test waits on an auto-waiting check of Playwright, or on a report of the simulated
// agent through `reach`. Each test first checks a fact that holds before S3 too (the reply of Claude,
// the end of the turn, or a gate of the agent, and the tool row by its title, with `includeHidden`),
// so a failure of the setup shows as such, and the first S3 check fails on the missing behavior.
//
// The UI that these tests expect (S3 test contract, from the spec, "Groups", "The group line", "Open
// and closed", "The call rows", "Screens", and the mockup). The m1-chat and S1 contracts stay.
// - Group line: a `button` in the log "Transcript", with `aria-expanded` ("true" open, "false" closed).
//   The chevron and the spinner are icons hidden from the name (`aria-hidden`), as the icons of today.
//   - When no call of the group runs, its accessible name is exactly the summary, for example
//     "Ran 2 commands" or "Read a file, ran a command, searched once (1 failed)".
//   - While a call runs, its name and its text start with the running summary, for example "Running a
//     command", and its text ends with the time: "<n> s", or "<m> min <n> s" from 60 s. An element in
//     it runs an animation (the spinner, `getAnimations`).
// - A click on the line, Enter or Space on it, opens or closes the group.
// - Call row: an element with the role `group`, named exactly by the title of the call, as today. The
//   group wrapper has no role and no name. A closed group hides its rows (`hidden`): they are in the
//   page but not in the accessibility tree, so only `includeHidden: true` finds them.
// - The row shows its label (the description, else the title) and the status text "Completed",
//   "Running", "Failed" or "Pending". The title shows in the row only when it is the label.
// - Row chevron: the test author chose this reading of "A row with a description or an output has a
//   chevron", because the spec gives the chevron no accessible contract. As in m1-chat S11, the tests
//   read the class that `lucide-react` gives each icon: a row with details holds an `svg` of the class
//   `lucide-chevron-right` (details closed) or `lucide-chevron-down` (details open). A row without a
//   description and without output holds neither.
// - Row details: a click on the row (on its middle) opens its details under it: the title, then the
//   output, each in a monospace font (the computed `font-family` names a monospace font). The output
//   shows without the Markdown fence. A row without details opens nothing.
import { expect, type Locator, type Page } from '@playwright/test'
import {
  DRAFT_IN_REPO_A,
  expectInTranscript,
  expectReady,
  reach,
  startImported,
  startSession,
  transcript,
  writeOldProfile,
  type ChatApp
} from '../../m1-chat/s11/fixture'

export * from '../../m1-chat/s11/fixture'

/** The title and the first message of the session of each test. */
export const TITLE = 'Check the branch of story S1'

/** The closing message of Claude in each scenario. */
export const CLOSING = 'Done.'

/** The ACP status of a tool call. */
export type ToolStatus = 'pending' | 'in_progress' | 'completed' | 'failed'

/** One tool call of a scenario, as the adapter of Claude Code reports it. */
export interface Call {
  /** The toolCallId. */
  id: string
  /** The name of the Claude tool in `_meta.claudeCode.toolName`, or undefined for no `_meta`. */
  toolName?: string
  /** The ACP kind, for example `execute`. */
  kind: string
  /** The general title of the first `tool_call`, for example "Terminal". Default: `title`. */
  general?: string
  /** The specific title of the later update, for example the command. */
  title: string
  /** `rawInput.description` of the later update, for Bash and PowerShell. */
  description?: string
  /** The text of the last update, for example a ` ```console ` fence with the stdout. */
  output?: string
  /** The status of the last update. Default: `completed`. */
  status?: 'completed' | 'failed'
}

const textBlock = (text: string) => ({ type: 'content', content: { type: 'text', text } })
const metaOf = (call: Call) => (call.toolName === undefined ? {} : { _meta: { claudeCode: { toolName: call.toolName } } })

/** A step `update` of the simulated agent: one `session/update` with this update, as it is. */
export const update = (value: Record<string, unknown>) => ({ do: 'update', update: value }) as const

/** The first `tool_call` of a call: the general title, `pending`, and the tool name. */
export const announce = (call: Call) =>
  update({
    sessionUpdate: 'tool_call',
    toolCallId: call.id,
    title: call.general ?? call.title,
    kind: call.kind,
    status: 'pending',
    rawInput: {},
    ...metaOf(call)
  })

/** The update with the specific title, `in_progress`, `rawInput.description` and the description as content. */
export const detail = (call: Call) =>
  update({
    sessionUpdate: 'tool_call_update',
    toolCallId: call.id,
    title: call.title,
    kind: call.kind,
    status: 'in_progress',
    ...(call.description === undefined
      ? {}
      : { rawInput: { command: call.title, description: call.description }, content: [textBlock(call.description)] }),
    ...metaOf(call)
  })

/** The last update: the status and the output as one text content block. No `rawInput` and no `_meta`. */
export const finish = (call: Call) =>
  update({
    sessionUpdate: 'tool_call_update',
    toolCallId: call.id,
    status: call.status ?? 'completed',
    ...(call.output === undefined ? {} : { content: [textBlock(call.output)] })
  })

/** The steps `say` and `gate` are the ones of m1-chat S5 (`say(text)`, `gate(name)`), exported above. */

/** The three updates of a call that runs and ends at once. */
export const run = (call: Call) => [announce(call), detail(call), finish(call)]

/** The two Bash calls of T1, T2 and T7: each with a description and an output in a fence. */
export const PRINT: Call = {
  id: 'bash-1',
  toolName: 'Bash',
  kind: 'execute',
  general: 'Terminal',
  title: 'echo hello-probe',
  description: 'Print probe string',
  output: '```console\nhello-probe\n```'
}
export const STATUS: Call = {
  id: 'bash-2',
  toolName: 'Bash',
  kind: 'execute',
  general: 'Terminal',
  title: 'git status --short',
  description: 'Show the changed files',
  output: '```console\nnothing to commit\n```'
}
/** The stdout of each call, without the fence. */
export const STDOUT = { print: 'hello-probe', status: 'nothing to commit' } as const

/**
 * Starts the app on one draft, sets the scenario `steps` with these prompt steps, and starts the
 * session `TITLE`. The first message of the session is `TITLE`.
 */
export async function startWith(chat: ChatApp, prompt: unknown[], check: string): Promise<Page> {
  await chat.control.scenario('steps', { prompt })
  await writeOldProfile(chat, [DRAFT_IN_REPO_A])
  const page = await startImported(chat)
  await startSession(page, TITLE, check)
  return page
}

/** Waits for the closing message and the end of the turn. A failure here is a broken setup, not S3. */
export async function expectTurnEnd(page: Page, check: string): Promise<void> {
  await expectInTranscript(page, CLOSING, `${check} (setup): the closing message "${CLOSING}" of Claude does not show.`)
  await expectReady(page, `${check} (setup)`)
}

/** Waits until the agent waits at the gate `name`. A failure here is a broken setup, not S3. */
export async function atGate(chat: ChatApp, name: string, check: string): Promise<void> {
  await reach(chat.control.waitForGate(name), `${check} (setup): the agent never reached the gate "${name}".`)
}

// The groups.

const escaped = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The group line whose name is exactly this summary (no call of the group runs). */
export const groupLine = (page: Page, summary: string) => transcript(page).getByRole('button', { name: summary, exact: true })

/** The group line of a running call, by the start of its name, for example "Running a command". */
export const runningLine = (page: Page, summary: string) => transcript(page).getByRole('button', { name: new RegExp(`^${escaped(summary)}`) })

/** A call row, by its exact title. With `hidden`, also a row of a closed group. */
export const row = (page: Page, title: string, hidden = false) =>
  transcript(page).getByRole('group', { name: title, exact: true, ...(hidden ? { includeHidden: true } : {}) })

/** The chevron of a row with details (the reading of the test author, see the head of this file). */
export const chevronOf = (scope: Locator) => scope.locator('svg.lucide-chevron-right, svg.lucide-chevron-down')

/** Exact text in the transcript. */
export const textIn = (page: Page, text: string) => transcript(page).getByText(text, { exact: true })

/** Checks that the call rows exist before S3 too: the row of each title is in the page, shown or hidden. */
export async function expectRowsExist(page: Page, titles: string[], check: string): Promise<void> {
  for (const title of titles) {
    await expect(row(page, title, true), `${check} (setup): the transcript has no tool row "${title}" at all.`).toHaveCount(1)
  }
}

/** Checks the open or closed state of a group line. */
export async function expectExpanded(line: Locator, open: boolean, what: string, message: string): Promise<void> {
  await expect(line, `${message} The transcript has no group line ${what} (a button).`).toHaveCount(1)
  await expect(line, message).toHaveAttribute('aria-expanded', open ? 'true' : 'false')
}

/** Checks that the rows of these titles are in the page but hidden, so not in the accessibility tree. */
export async function expectRowsHidden(page: Page, titles: string[], check: string): Promise<void> {
  for (const title of titles) {
    await expect(row(page, title, true), `${check}: the hidden row "${title}" must stay in the page (includeHidden finds it).`).toHaveCount(1)
    await expect(row(page, title, true), `${check}: the row "${title}" must be hidden in a closed group.`).toBeHidden()
    await expect(row(page, title), `${check}: the row "${title}" of a closed group must not be in the accessibility tree.`).toHaveCount(0)
  }
}

/** Checks that a row shows, with its label and its status text. */
export async function expectRow(page: Page, title: string, label: string, status: string, check: string): Promise<Locator> {
  const shown = row(page, title)
  await expect(shown, `${check}: the row "${title}" does not show (a group named exactly "${title}").`).toBeVisible()
  await expect(shown.getByText(label, { exact: true }), `${check}: the row "${title}" must show the label "${label}".`).toBeVisible()
  await expect(shown, `${check}: the row "${title}" must show the status "${status}".`).toContainText(status)
  return shown
}

/** The time at the end of a running group line, in seconds, or null when it shows none. */
export async function secondsOf(line: Locator): Promise<number | null> {
  const text = ((await line.textContent()) ?? '').trim()
  const match = /(?:(\d+)\s*min\s*)?(\d+)\s*s$/.exec(text)
  if (!match) return null
  return Number(match[1] ?? 0) * 60 + Number(match[2])
}

/** The computed font family of an element. */
export function fontFamilyOf(locator: Locator): Promise<string> {
  return locator.evaluate((element) => {
    const win = globalThis as unknown as { getComputedStyle(node: unknown): { fontFamily: string } }
    return win.getComputedStyle(element).fontFamily
  })
}

/** A font family that names a monospace font. */
export const MONOSPACE = /mono|consolas|courier|menlo/i

/** Checks that `upper` shows above `lower`: its top is higher. */
export async function expectAbove(upper: Locator, lower: Locator, message: string): Promise<void> {
  await expect
    .poll(
      async () => {
        const [a, b] = [await upper.boundingBox(), await lower.boundingBox()]
        return a !== null && b !== null && a.y < b.y
      },
      { message }
    )
    .toBe(true)
}

/**
 * Opens the details of a row with a click, and checks them: the chevron, the title and the output
 * in monospace, under the row, and no Markdown fence.
 */
export async function expectDetails(page: Page, call: Call, stdout: string, check: string): Promise<void> {
  const shown = row(page, call.title)
  await expect(chevronOf(shown), `${check}: the row "${call.title}" has a description or an output, so it must have a chevron.`).toHaveCount(1)
  await shown.click()
  // The label of these rows is the description, so the title shows only in the details.
  const title = textIn(page, call.title).filter({ visible: true })
  const output = textIn(page, stdout).filter({ visible: true })
  await expect(title, `${check}: a click on the row must show its details with the title "${call.title}".`).toBeVisible()
  await expect(output, `${check}: the details of "${call.title}" must show the output "${stdout}".`).toBeVisible()
  expect(await fontFamilyOf(title), `${check}: the title "${call.title}" in the details must be in a monospace font.`).toMatch(MONOSPACE)
  expect(await fontFamilyOf(output), `${check}: the output "${stdout}" must be in a monospace font.`).toMatch(MONOSPACE)
  await expectAbove(shown, title, `${check}: the details of "${call.title}" must show under its row.`)
  await expectAbove(title, output, `${check}: the output of "${call.title}" must show under its title.`)
  await expect(transcript(page).getByText('```').filter({ visible: true }), `${check}: the output must show without the Markdown fence.`).toHaveCount(0)
  await expect(transcript(page).getByText(/console/).filter({ visible: true }), `${check}: the output must show without the language of the fence ("console").`).toHaveCount(0)
}
