// N3, N4 and N20 of milestone m1b-next-step, story S1: Ctrl+Enter and the next-step card, on the
// built app. Spec: `docs/milestones/m1b-next-step/stories/s1-next-step-card.md`, "Checks" and "Keys".
//
// N3:  N1, the focus in the empty composer; Ctrl+Enter. The first label is sent. The card is answered
//      with the first label.
// N4:  N1, the composer has "other", the focus in it; Ctrl+Enter. "other" is sent. The card says
//      "Not answered: you sent another message."
// N20: an open card, then text of Claude outside a turn after it; Ctrl+Enter in the empty composer.
//      Nothing is sent. A click on the card still sends its label.
//
// `fixture.ts` describes the UI contract. No test sleeps.
import {
  ASK,
  buttonOf,
  expect,
  expectAbove,
  expectClosedCard,
  expectInTranscript,
  expectOpenCard,
  expectReady,
  expectSent,
  FIRST,
  openCards,
  promptField,
  promptTexts,
  reach,
  REASON,
  RECAP,
  replyOnly,
  SECOND,
  settle,
  startNextStep,
  test,
  TITLE,
  transcript
} from './fixture'

test.describe('N3, N4 and N20: Ctrl+Enter and the next-step card', () => {
  test('N3: Ctrl+Enter in the empty composer sends the first label, and the card is answered with it', async ({ chat }) => {
    const check = 'N3'
    const page = await startNextStep(chat, 'next-step', {}, check)
    const card = openCards(page)
    await expectOpenCard(page, card, { recap: RECAP, ask: ASK, labels: [FIRST, SECOND] }, check)
    await expect(buttonOf(card, FIRST), `${check}: the primary button must have aria-keyshortcuts="Control+Enter".`).toHaveAttribute(
      'aria-keyshortcuts',
      'Control+Enter'
    )
    await expectReady(page, check)

    await chat.control.scenario('next-step-steps', replyOnly('Committed.'))
    const field = promptField(page)
    await field.fill('')
    await field.focus()
    await page.keyboard.press('Control+Enter')

    await expectSent(chat, 2, FIRST, check)
    await expectClosedCard(page, ASK, FIRST, check)
    await expect(openCards(page), `${check}: after Ctrl+Enter, no card may stay open.`).toHaveCount(0)
    await expectInTranscript(page, 'Committed.', `${check}: the reply to the label does not show.`)
  })

  test('N4: Ctrl+Enter with "other" in the composer sends "other", and the card says "Not answered: you sent another message."', async ({ chat }) => {
    const check = 'N4'
    const page = await startNextStep(chat, 'next-step', {}, check)
    const card = openCards(page)
    await expectOpenCard(page, card, { recap: RECAP, ask: ASK, labels: [FIRST, SECOND] }, check)
    await expectReady(page, check)

    await chat.control.scenario('next-step-steps', replyOnly('Noted.'))
    const field = promptField(page)
    await field.fill('other')
    await field.focus()
    await page.keyboard.press('Control+Enter')

    await expectSent(chat, 2, 'other', check)
    await expectClosedCard(page, ASK, REASON.replaced, check)
    await expect(openCards(page), `${check}: after another message, no card may stay open.`).toHaveCount(0)
    await expectInTranscript(page, 'Noted.', `${check}: the reply to "other" does not show.`)
  })

  test('N20: with text of Claude after the open card, Ctrl+Enter in the empty composer sends nothing; a click on the card still sends its label', async ({
    chat
  }) => {
    const check = 'N20'
    const LATER = 'One more thing: the build is green.'
    const page = await startNextStep(chat, 'next-step-text-later', { later: LATER }, check)
    const card = openCards(page)
    await expectOpenCard(page, card, { recap: RECAP, ask: ASK, labels: [FIRST, SECOND] }, check)
    await expectReady(page, check)

    // Text of Claude outside a turn, after the card.
    await reach(chat.control.waitForGate('later'), `${check}: the agent did not reach the text outside the turn.`)
    await chat.control.open('later')
    await expectInTranscript(page, LATER, `${check}: the text of Claude outside the turn does not show.`)
    await expectAbove(card, transcript(page).getByText(LATER, { exact: true }), `${check}: the text outside the turn must show under the card.`)

    const field = promptField(page)
    await field.fill('')
    await field.focus()
    await page.keyboard.press('Control+Enter')
    await settle(page)
    expect(promptTexts(chat), `${check}: Ctrl+Enter must send nothing while the card is not the last entry.`).toEqual([TITLE])
    await expect(openCards(page), `${check}: Ctrl+Enter must not close the card while it is not the last entry.`).toHaveCount(1)
    await expect(buttonOf(card, FIRST), `${check}: the card must stay clickable.`).toBeVisible()

    // A click still answers the card.
    await chat.control.scenario('next-step-steps', replyOnly('Committed.'))
    await buttonOf(card, FIRST).click()
    await expectSent(chat, 2, FIRST, check)
    await expectClosedCard(page, ASK, FIRST, check)
    await expectInTranscript(page, 'Committed.', `${check}: the reply to the label does not show.`)
  })
})
