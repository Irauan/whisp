// The fixture of the acceptance tests of story S1 of milestone m1b-next-step: the next-step card.
// Spec: `docs/milestones/m1b-next-step/stories/s1-next-step-card.md`, "Checks" N1 to N20, of the
// kind Acceptance: N1 to N6, N8 to N11, N14 and N20. The unit checks belong to the builder. The
// visual reference is `s1-next-step-card.mockup.html`, approved by the user on 2026-11-28.
//
// The setup is the chat fixture of m1-chat S4, through the fixtures of S11, S5 and S8: the built app
// in a temporary data folder, a temporary APPDATA and home, the fake `gh`, the simulated agent as
// Claude Code in `agents.json`, and the check that the real data folder (`%APPDATA%\aether`) does
// not change. The profile "Personal" and its drafts come from an old `workspace.json`, in plain
// folders under the workspace directory, so Aether asks no trust question. All data is fake. The
// product has no test hook.
//
// The simulated agent. A test uses the scenarios `next-step…` of `tests/simulated-agent/scenarios.mjs`.
// Only they advertise `mcpCapabilities.acp` and `sessionCapabilities.systemPrompt`, so Aether declares
// its MCP server `aether` only to them (spec, "Flow", step 1). The scenario is set before the session
// starts, because Aether reads the capabilities at `initialize`. The agent calls the tool `next_step`
// over MCP over ACP (`mcp/message` with `tools/call`), with the toolCallId `next-1` (then `next-2`),
// and reports the tool result that Aether returned (`waitForMcp`). When Aether declared no server
// `aether`, the agent reports that, sends no tool call, and the turn goes on, so a test then fails on
// the missing card or on the missing tool result, not on a broken turn.
//
// A check that something does not show, or that nothing is sent, first waits for a later fact: the
// end of the turn, then `settle` (one call through the bridge, then three frames). A check that no
// card shows is anchored on the tool result of the call, so it cannot pass when no call took place.
// No test sleeps. A test waits on an auto-waiting check of Playwright, or on a report of the
// simulated agent through `reach`.
//
// The UI that these tests expect (S1 test contract, from the spec, "Screens", "How a card closes",
// "A click on a button", "Keys" and "`blocked`", and the mockup). The m1-chat contracts stay.
// - Place: the card is an `article` inside the log "Transcript", under the last entry of its turn:
//   under the closing message of Claude.
// - Open card: an `article` named exactly "Claude asks you". It holds the head "Next step", the
//   recap in the secondary color (`--muted`), the question in bold, the buttons of the labels in the
//   order of Claude (the first is primary: its background is `--fill`; the second is not), and a
//   button named exactly "Close". Each label button is named exactly with its label. The primary
//   button has `aria-keyshortcuts="Control+Enter"`; its hint "Ctrl+Enter" is hidden from the name.
// - Closed card: an `article` named exactly "Claude asked you", with no button. It shows the question
//   in the secondary color, then the answer (the label) or the reason in the primary color (`--text`):
//   see `REASON`.
// - A refused send: the card stays open and shows the reason in it, for example "Answer the open
//   question first." while a permission card is open.
// - Keys: Ctrl+Enter with the focus in the empty text field "Prompt" presses the first button of the
//   open card, while the card is the last entry of the transcript. With text in the field, Ctrl+Enter
//   sends the text.
// - A click on a button sends its label as the next user message: a `session/prompt` with the one
//   text block of the label. The transcript shows the label as a user message under the card.
// - Sidebar: while the open card of a session has `blocked: true`, its row has the accessible
//   description "Needs your answer" (m1-chat S11 contract).
import { expect, type Locator, type Page } from '@playwright/test'
import { isToolError, toolResultText, type AcpMessage, type ScenarioName } from '../../../simulated-agent/control'
import { NEXT_STEP_INPUT } from '../../../simulated-agent/scenarios.mjs'
import {
  colorOf,
  DRAFT_IN_REPO_A,
  paramsOf,
  reach,
  resolvedColor,
  startImported,
  startSession,
  transcript,
  writeOldProfile,
  type ChatApp
} from '../../m1-chat/s11/fixture'

export * from '../../m1-chat/s11/fixture'
export { NEXT_STEP_INPUT }

/** The accessible names of the card (spec, "Screens"). */
export const CARD = { open: 'Claude asks you', closed: 'Claude asked you' } as const

/** The head of an open card. */
export const HEAD = 'Next step'

/** The name of the close button of an open card. */
export const CLOSE = 'Close'

/** The text of a card that closed without an answer (spec, "How a card closes"). */
export const REASON = {
  dismissed: 'Not answered: you closed it.',
  replaced: 'Not answered: you sent another message.',
  superseded: 'Not answered: Claude asked again.'
} as const

/** The error line of a send that `send-message` refused while a card of S5 is open (spec, "A click on a button"). */
export const ANSWER_FIRST = 'Answer the open question first.'

/** The tool results of a valid call (spec, "Flow", step 4). */
export const RESULT = {
  shown: 'The card is shown. Do not wait for the answer. Write your closing message now.',
  noCard: 'No card: nothing waits on the user.'
} as const

/** The full name of the tool, as Claude Code names it, and the title of its ACP tool call. */
export const TOOL = 'mcp__aether__next_step'

/** The recap, the question and the two labels of the default input of the simulated agent. */
export const RECAP = NEXT_STEP_INPUT.recap
export const ASK = NEXT_STEP_INPUT.ask
export const FIRST = NEXT_STEP_INPUT.actions[0]!.label
export const SECOND = NEXT_STEP_INPUT.actions[1]!.label

/** The closing message of Claude in the scenarios `next-step…`. */
export const CLOSING = 'Done.'

/** The title and the first message of the session of each test. */
export const TITLE = 'Add the theme toggle'

// The cards.

export const openCards = (page: Page) => transcript(page).getByRole('article', { name: CARD.open, exact: true })
export const closedCards = (page: Page) => transcript(page).getByRole('article', { name: CARD.closed, exact: true })
/** A button of a card, by its exact accessible name. */
export const buttonOf = (card: Locator, name: string) => card.getByRole('button', { name, exact: true })

/** The computed font weight of an element, as a number. */
export function fontWeightOf(locator: Locator): Promise<number> {
  return locator.evaluate((element) => {
    const win = globalThis as unknown as { getComputedStyle(node: unknown): { fontWeight: string } }
    return Number.parseInt(win.getComputedStyle(element).fontWeight, 10)
  })
}

/** The box of an element. Fails with the check when it has none. */
export async function boxOf(locator: Locator, what: string, check: string): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await locator.boundingBox()
  if (!box) throw new Error(`${check}: ${what} has no box.`)
  return box
}

/** Checks that `upper` shows above `lower`: its top is higher. */
export async function expectAbove(upper: Locator, lower: Locator, message: string): Promise<void> {
  await expect.poll(async () => {
    const [a, b] = [await upper.boundingBox(), await lower.boundingBox()]
    return a !== null && b !== null && a.y < b.y
  }, { message }).toBe(true)
}

/**
 * Checks the layout of an open card (N1): the head, the recap in the secondary color, the question in
 * bold, the label buttons in order (the first primary, the others not), and "Close". `labels` are the
 * labels of the call, in the order of Claude.
 */
export async function expectOpenCard(page: Page, card: Locator, input: { recap: string; ask: string; labels: string[] }, check: string): Promise<void> {
  await expect(card, `${check}: the transcript shows no open next-step card (an article named exactly "${CARD.open}").`).toHaveCount(1)
  await expect(card.getByText(HEAD, { exact: true }), `${check}: the open card has no head "${HEAD}".`).toBeVisible()
  const recap = card.getByText(input.recap, { exact: true })
  await expect(recap, `${check}: the open card does not show the recap "${input.recap}".`).toBeVisible()
  const muted = await resolvedColor(page, 'var(--muted)')
  expect(await colorOf(recap), `${check}: the recap must have the secondary color (--muted).`).toBe(muted)
  const question = card.getByText(input.ask, { exact: true })
  await expect(question, `${check}: the open card does not show the question "${input.ask}".`).toBeVisible()
  expect(await fontWeightOf(question), `${check}: the question must be bold (a font weight of 600 or more).`).toBeGreaterThanOrEqual(600)
  await expect(card.getByRole('button'), `${check}: the open card must have ${input.labels.length + 1} buttons: ${input.labels.join(', ')} and "${CLOSE}".`).toHaveCount(
    input.labels.length + 1
  )
  await expect(buttonOf(card, CLOSE), `${check}: the open card has no button named exactly "${CLOSE}".`).toBeVisible()
  const fill = await resolvedColor(page, 'var(--fill)')
  for (const [index, label] of input.labels.entries()) {
    const button = buttonOf(card, label)
    await expect(button, `${check}: the open card has no button named exactly "${label}".`).toBeVisible()
    const primary = index === 0
    await expect
      .poll(async () => (await backgroundColorOf(button)) === fill, {
        message: primary ? `${check}: the first button "${label}" must be primary (its background is --fill).` : `${check}: the button "${label}" must not be primary.`
      })
      .toBe(primary)
  }
  // The order of Claude is the order of the page: on one line and stacked alike.
  for (let index = 1; index < input.labels.length; index++) {
    const later = await buttonOf(card, input.labels[index]!).elementHandle()
    const inOrder = await buttonOf(card, input.labels[index - 1]!).evaluate((first, second) => {
      const node = first as unknown as { compareDocumentPosition(other: unknown): number }
      // Node.DOCUMENT_POSITION_FOLLOWING
      return (node.compareDocumentPosition(second) & 4) !== 0
    }, later)
    expect(inOrder, `${check}: the button "${input.labels[index - 1]}" must come before "${input.labels[index]}", in the order of Claude.`).toBe(true)
  }
}

/** The computed background color of an element. */
function backgroundColorOf(locator: Locator): Promise<string> {
  return locator.evaluate((element) => {
    const win = globalThis as unknown as { getComputedStyle(node: unknown): { backgroundColor: string } }
    return win.getComputedStyle(element).backgroundColor
  })
}

/**
 * Checks a closed card (N2, N3, N4, N5, N14): exactly one card "Claude asked you" holds the question
 * in the secondary color and then `text` (the label or the reason) in the primary color, with no button.
 */
export async function expectClosedCard(page: Page, ask: string, text: string, check: string): Promise<Locator> {
  const card = closedCards(page).filter({ hasText: ask })
  await expect(card, `${check}: the transcript shows no closed next-step card (an article named exactly "${CARD.closed}") with the question "${ask}".`).toHaveCount(1)
  const question = card.getByText(ask, { exact: true })
  const answer = card.getByText(text, { exact: true })
  await expect(question, `${check}: the closed card does not show the question "${ask}".`).toBeVisible()
  await expect(answer, `${check}: the closed card does not show "${text}".`).toBeVisible()
  expect(await colorOf(question), `${check}: the question of a closed card must have the secondary color (--muted).`).toBe(await resolvedColor(page, 'var(--muted)'))
  expect(await colorOf(answer), `${check}: "${text}" must have the primary color (--text).`).toBe(await resolvedColor(page, 'var(--text)'))
  await expectAbove(question, answer, `${check}: the question must show above "${text}" in the closed card.`)
  await expect(card.getByRole('button'), `${check}: a closed card must have no button.`).toHaveCount(0)
  return card
}

// The simulated agent.

/**
 * Starts the app on one draft and starts the session `TITLE` with the scenario `name`. The first
 * message of the session is `TITLE`.
 */
export async function startNextStep(chat: ChatApp, name: ScenarioName, options: Record<string, unknown>, check: string): Promise<Page> {
  await chat.control.scenario(name, options)
  await writeOldProfile(chat, [DRAFT_IN_REPO_A])
  const page = await startImported(chat)
  await startSession(page, TITLE, check)
  return page
}

/**
 * Waits for the tool result of the `next_step` call `id` and checks that Aether answered it with
 * `text`, as a result and not as a tool error. Fails with the check when Aether declared no server,
 * refused the call, or answered with another text.
 */
export async function expectToolResult(chat: ChatApp, id: string, text: string, check: string): Promise<void> {
  const answer = await reach(chat.control.waitForMcp(id), `${check}: the simulated agent never reported the result of its next_step call "${id}".`)
  if (answer.failure) {
    throw new Error(
      `${check}: Aether did not answer the next_step call "${id}" of an agent with mcpCapabilities.acp and sessionCapabilities.systemPrompt: ${answer.failure.message} (code ${String(answer.failure.code)}).`
    )
  }
  expect(isToolError(answer), `${check}: Aether answered the next_step call "${id}" with a tool error: ${JSON.stringify(answer.outcome)}.`).toBe(false)
  expect(toolResultText(answer), `${check}: the tool result of the next_step call "${id}" must say "${text}".`).toBe(text)
}

/** The text blocks of a `session/prompt`, joined. */
export function promptTextOf(message: AcpMessage | undefined): string {
  const prompt = paramsOf(message).prompt
  if (!Array.isArray(prompt)) return ''
  return prompt
    .filter((block): block is { type: 'text'; text: string } => typeof block === 'object' && block !== null && (block as { type?: unknown }).type === 'text')
    .map((block) => block.text)
    .join('')
}

/** The text of each `session/prompt` that the agents received so far, in order. */
export const promptTexts = (chat: ChatApp) => chat.control.received('session/prompt').map(promptTextOf)

/** Checks that the agent got `text` as the next user message: the prompt texts end with it. */
export async function expectSent(chat: ChatApp, count: number, text: string, check: string): Promise<void> {
  await expect
    .poll(() => promptTexts(chat).length, { message: `${check}: Aether sent no new message to the agent (a session/prompt).` })
    .toBe(count)
  expect(promptTexts(chat).at(-1), `${check}: the user message to the agent must be "${text}".`).toBe(text)
  expect(paramsOf(chat.control.received('session/prompt').at(-1)).prompt, `${check}: the message must be one text block "${text}".`).toEqual([{ type: 'text', text }])
}

/** The steps of a later turn that only replies, with the capabilities of the card. */
export const replyOnly = (text: string) => ({ prompt: [{ do: 'say', text }] })
