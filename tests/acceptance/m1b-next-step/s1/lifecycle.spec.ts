// N8, N9, N10 and N14 of milestone m1b-next-step, story S1: the life of a next-step card, on the
// built app. Spec: `docs/milestones/m1b-next-step/stories/s1-next-step-card.md`, "Checks", "When the
// slice adds the card", "One open card per session", "How a card closes" and "A click on a button".
//
// N8:  N1; Aether restarts, then the user clicks the first button. The card is still open after the
//      restart. The click resumes the agent and sends the label.
// N9:  N1, then the agent asks a permission outside a turn; the user clicks a button. The card stays
//      open and shows "Answer the open question first."
// N10: the agent calls `next_step`, then the user presses Stop. When the turn ends: no card.
// N14: an open card; the agent calls `next_step` again outside a turn. The older card says "Not
//      answered: Claude asked again." The new card shows at once.
//
// `fixture.ts` describes the UI contract. No test sleeps.
import {
  ANSWER_FIRST,
  ASK,
  buttonOf,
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
  openDecisions,
  promptTexts,
  reach,
  REASON,
  RECAP,
  replyOnly,
  restartAndOpen,
  RESULT,
  SECOND,
  settle,
  startNextStep,
  stopButton,
  test,
  TITLE,
  transcript
} from './fixture'

test.describe('N8, N9, N10 and N14: the life of a next-step card', () => {
  test('N8: after a restart of Aether the card is still open; a click on the first button resumes the agent and sends the label', async ({ chat }) => {
    const check = 'N8'
    let page = await startNextStep(chat, 'next-step', {}, check)
    await expectOpenCard(page, openCards(page), { recap: RECAP, ask: ASK, labels: [FIRST, SECOND] }, `${check}: before the restart`)
    await expectReady(page, check)

    page = await restartAndOpen(chat, TITLE, check)
    const card = openCards(page)
    await expectOpenCard(page, card, { recap: RECAP, ask: ASK, labels: [FIRST, SECOND] }, `${check}: after the restart`)

    await chat.control.scenario('next-step-steps', replyOnly('Committed.'))
    await buttonOf(card, FIRST).click()

    await expect
      .poll(() => chat.control.received('session/resume').length, { message: `${check}: the click did not resume the agent session (session/resume).` })
      .toBe(1)
    await expectSent(chat, 2, FIRST, check)
    expect(chat.control.pids.length, `${check}: the click must start a new agent process after the restart.`).toBe(2)
    await expectClosedCard(page, ASK, FIRST, check)
    await expectInTranscript(page, 'Committed.', `${check}: the reply to the label does not show after the resume.`)
  })

  test('N9: while a permission card that came outside a turn is open, a click on a button of the card is refused: the card stays open with "Answer the open question first."', async ({
    chat
  }) => {
    const check = 'N9'
    const page = await startNextStep(chat, 'next-step-permission', {}, check)
    const card = openCards(page)
    await expectOpenCard(page, card, { recap: RECAP, ask: ASK, labels: [FIRST, SECOND] }, check)
    await expectReady(page, check)

    // A permission request outside the turn.
    await reach(chat.control.waitForGate('ask'), `${check}: the agent did not reach the permission request outside the turn.`)
    await chat.control.open('ask')
    await expect(openDecisions(page), `${check}: the permission request outside the turn shows no card "Permission request".`).toHaveCount(1)

    await buttonOf(card, SECOND).click()

    await expect(card.getByText(ANSWER_FIRST, { exact: true }), `${check}: the card must show "${ANSWER_FIRST}" after the refused click.`).toBeVisible()
    await expect(openCards(page), `${check}: the refused click must leave the card open.`).toHaveCount(1)
    await expect(buttonOf(card, FIRST), `${check}: the open card must keep its buttons after the refused click.`).toBeVisible()
    await expect(buttonOf(card, SECOND), `${check}: the open card must keep its buttons after the refused click.`).toBeVisible()
    await expect(closedCards(page), `${check}: the refused click must not close the card.`).toHaveCount(0)
    await settle(page)
    expect(promptTexts(chat), `${check}: the refused click must send no message.`).toEqual([TITLE])
  })

  test('N10: a next_step call, then Stop: the turn ends with no card', async ({ chat }) => {
    const check = 'N10'
    const page = await startNextStep(chat, 'next-step-stop', {}, check)
    await reach(chat.control.waitForGate('stop'), `${check}: the turn did not reach the gate after the call.`)
    // The call took place, and Aether accepted it as a card, before the Stop.
    await expectToolResult(chat, 'next-1', RESULT.shown, check)

    await stopButton(page).click()
    await expectInTranscript(page, 'Stopped.', `${check}: the transcript does not show "Stopped." after Stop.`)
    await expectReady(page, check)
    await settle(page)
    await expect(openCards(page), `${check}: after Stop, the transcript must show no open card.`).toHaveCount(0)
    await expect(closedCards(page), `${check}: after Stop, the transcript must show no card at all.`).toHaveCount(0)
    await expect(transcript(page).getByText(ASK, { exact: true }), `${check}: after Stop, the question of the call must not show.`).toHaveCount(0)
  })

  test('N14: a second next_step call outside a turn closes the open card with "Not answered: Claude asked again." and shows the new card at once', async ({
    chat
  }) => {
    const check = 'N14'
    const later = { recap: 'The tests ran once, and one test is flaky.', ask: 'Run the tests again?', actions: [{ label: 'Run them' }] }
    const page = await startNextStep(chat, 'next-step-later', { later }, check)
    await expectOpenCard(page, openCards(page), { recap: RECAP, ask: ASK, labels: [FIRST, SECOND] }, `${check}: the first card`)
    await expectReady(page, check)

    // The second call, outside a turn.
    await reach(chat.control.waitForGate('later'), `${check}: the agent did not reach the call outside the turn.`)
    await chat.control.open('later')
    await expectToolResult(chat, 'next-2', RESULT.shown, check)

    const older = await expectClosedCard(page, ASK, REASON.superseded, check)
    const newer = openCards(page)
    await expectOpenCard(page, newer, { recap: later.recap, ask: later.ask, labels: ['Run them'] }, `${check}: the new card`)
    await expectAbove(older, newer, `${check}: the new card must show under the older card.`)
    await settle(page)
    expect(promptTexts(chat), `${check}: the second call must send no message.`).toEqual([TITLE])
  })
})
