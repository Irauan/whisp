// N1, N2, N5 and N6 of milestone m1b-next-step, story S1: the next-step card, on the built app.
// Spec: `docs/milestones/m1b-next-step/stories/s1-next-step-card.md`, "Checks".
//
// N1: a running session; the agent calls `next_step` with a recap, an ask and 2 labels, then writes
//     "Done.". When the turn ends, under "Done." an `article` named "Claude asks you" shows the
//     recap, the question in bold, the two buttons (the first primary) and "Close". No tool row for
//     `next_step`.
// N2: N1; the user clicks the second button. A `user` message with the label goes to the agent. The
//     card becomes "Claude asked you": the question, then the label.
// N5: N1; the user clicks "Close". The card says "Not answered: you closed it." No message is sent.
// N6: the agent calls `next_step` with a recap only. When the turn ends: no card. The tool result
//     says "No card: nothing waits on the user."
//
// `fixture.ts` describes the UI contract. No test sleeps.
import {
  ASK,
  buttonOf,
  CLOSE,
  CLOSING,
  closedCards,
  expect,
  expectAbove,
  expectClosedCard,
  expectInTranscript,
  expectOpenCard,
  expectReady,
  expectSent,
  expectToolResult,
  FIRST,
  openCards,
  promptTexts,
  REASON,
  RECAP,
  replyOnly,
  RESULT,
  SECOND,
  settle,
  startNextStep,
  test,
  TITLE,
  TOOL,
  transcript
} from './fixture'

test.describe('N1, N2, N5 and N6: the next-step card', () => {
  test('N1: after a next_step call and "Done.", the card "Claude asks you" shows under "Done." with the recap, the bold question, the two buttons (the first primary) and "Close"; no tool row', async ({
    chat
  }) => {
    const check = 'N1'
    const page = await startNextStep(chat, 'next-step', {}, check)
    await expectInTranscript(page, CLOSING, `${check}: the closing message "${CLOSING}" of Claude does not show.`)
    await expectReady(page, check)

    const card = openCards(page)
    await expectOpenCard(page, card, { recap: RECAP, ask: ASK, labels: [FIRST, SECOND] }, check)
    await expectAbove(
      transcript(page).getByText(CLOSING, { exact: true }),
      card,
      `${check}: the card must show under the closing message "${CLOSING}", not above it.`
    )
    await expectToolResult(chat, 'next-1', RESULT.shown, check)

    // The call is not a tool row of the transcript.
    await settle(page)
    await expect(transcript(page).getByRole('group', { name: TOOL }), `${check}: the transcript must show no tool row for ${TOOL}.`).toHaveCount(0)
    await expect(transcript(page).getByRole('group', { name: /next_step/ }), `${check}: the transcript must show no tool row for next_step.`).toHaveCount(0)
    await expect(transcript(page).getByText(TOOL), `${check}: the transcript must not name the tool ${TOOL}.`).toHaveCount(0)
  })

  test('N2: a click on the second button sends its label as the next user message; the card becomes "Claude asked you" with the question, then the label', async ({
    chat
  }) => {
    const check = 'N2'
    const page = await startNextStep(chat, 'next-step', {}, check)
    const card = openCards(page)
    await expectOpenCard(page, card, { recap: RECAP, ask: ASK, labels: [FIRST, SECOND] }, check)
    expect(promptTexts(chat), `${check}: before the click, the agent must have only the first message.`).toEqual([TITLE])

    // The next turn only replies, so it adds no other card.
    await chat.control.scenario('next-step-steps', replyOnly('Checked in the app.'))
    await buttonOf(card, SECOND).click()

    await expectSent(chat, 2, SECOND, check)
    await expectClosedCard(page, ASK, SECOND, check)
    await expect(openCards(page), `${check}: after the click, no card may stay open.`).toHaveCount(0)
    await expectInTranscript(page, 'Checked in the app.', `${check}: the reply to the label does not show.`)
    // The label shows twice: in the closed card, and as the user message under it.
    await expect(transcript(page).getByText(SECOND, { exact: true }), `${check}: the transcript must show the label "${SECOND}" in the card and as the user message.`).toHaveCount(2)
    await expectAbove(closedCards(page), transcript(page).getByText(SECOND, { exact: true }).last(), `${check}: the user message must show under the closed card.`)
  })

  test('N5: a click on "Close" closes the card with "Not answered: you closed it." and sends no message', async ({ chat }) => {
    const check = 'N5'
    const page = await startNextStep(chat, 'next-step', {}, check)
    const card = openCards(page)
    await expectOpenCard(page, card, { recap: RECAP, ask: ASK, labels: [FIRST, SECOND] }, check)

    await buttonOf(card, CLOSE).click()

    await expectClosedCard(page, ASK, REASON.dismissed, check)
    await expect(openCards(page), `${check}: after "Close", no card may stay open.`).toHaveCount(0)
    await expectReady(page, check)
    await settle(page)
    expect(promptTexts(chat), `${check}: "Close" must send no message to the agent.`).toEqual([TITLE])
  })

  test('N6: a next_step call with a recap only shows no card, and its tool result says "No card: nothing waits on the user."', async ({ chat }) => {
    const check = 'N6'
    const page = await startNextStep(chat, 'next-step-recap', {}, check)
    await expectToolResult(chat, 'next-1', RESULT.noCard, check)
    await expectInTranscript(page, CLOSING, `${check}: the closing message "${CLOSING}" of Claude does not show.`)
    await expectReady(page, check)
    await settle(page)
    await expect(openCards(page), `${check}: a recap-only call must show no open card.`).toHaveCount(0)
    await expect(closedCards(page), `${check}: a recap-only call must show no card at all.`).toHaveCount(0)
    await expect(transcript(page).getByText(RECAP, { exact: true }), `${check}: the recap of a recap-only call must not show.`).toHaveCount(0)
  })
})
