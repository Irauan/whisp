// N11 of milestone m1b-next-step, story S1: a blocked next-step card in the sidebar, on the built app.
// Spec: `docs/milestones/m1b-next-step/stories/s1-next-step-card.md`, "Checks" and "`blocked`"
// (open choice 4, option A).
//
// N11: the agent calls `next_step` with `blocked: true`; the user looks at another session. When the
//      turn ends, the row of the first session shows "Needs your answer". After a click on a button
//      it does not.
//
// The sidebar contract is the one of m1-chat S11: the state of a row is its accessible description,
// and "Needs your answer" shows the hand (`lucide-hand`). `fixture.ts` describes the UI contract of
// the card. No test sleeps.
import {
  ASK,
  buttonOf,
  day,
  expect,
  expectClosedCard,
  expectInTranscript,
  expectOpenCard,
  expectReady,
  expectSent,
  expectShown,
  expectState,
  expectToolResult,
  FIRST,
  icon,
  openCards,
  openSession,
  reach,
  RECAP,
  replyOnly,
  RESULT,
  SECOND,
  send,
  sessionEntry,
  setWindowFocus,
  settle,
  startImported,
  STATE,
  test,
  writeOldProfile
} from './fixture'

const A = 'Add the theme toggle'
const B = 'Sort the notes'

test.describe('N11: a blocked next-step card in the sidebar', () => {
  test('N11: a card with blocked: true in a session that is not open gives its row "Needs your answer"; after a click on a button it does not', async ({
    chat
  }) => {
    const check = 'N11'
    await writeOldProfile(chat, [
      { prompt: B, folder: 'repo-a', createdAt: day(1) },
      { prompt: A, folder: 'repo-a', createdAt: day(2) }
    ])
    const page = await startImported(chat)
    await setWindowFocus(chat, true)

    // The turn of A calls next_step with blocked: true after the gate, while the user looks at B.
    await chat.control.scenario('next-step-blocked', { gate: 'call-a' })
    await openSession(page, A, check)
    await send(page, `A message to ${A}`, check)
    await reach(chat.control.waitForGate('call-a'), `${check}: the turn of "${A}" never reached the gate "call-a".`)
    await openSession(page, B, check)
    await chat.control.open('call-a')
    await expectToolResult(chat, 'next-1', RESULT.shown, check)

    await expectState(page, A, STATE.attention, `${check}: after the turn of A ended with a blocked card`)
    await expectShown(icon(sessionEntry(page, A), 'hand'), true, `${check}: the row "${A}" shows no hand (lucide-hand).`)
    await expectState(page, B, '', `${check}: the open session B`)

    // The user opens A and answers the card.
    await openSession(page, A, check)
    const card = openCards(page)
    await expectOpenCard(page, card, { recap: RECAP, ask: ASK, labels: [FIRST, SECOND] }, check)
    await chat.control.scenario('next-step-steps', replyOnly('Committed.'))
    await buttonOf(card, FIRST).click()

    await expectSent(chat, 2, FIRST, check)
    await expectClosedCard(page, ASK, FIRST, check)
    await expect(sessionEntry(page, A), `${check}: after the click, the row "${A}" must not say "${STATE.attention}".`).not.toHaveAccessibleDescription(STATE.attention)
    await expectInTranscript(page, 'Committed.', `${check}: the reply to the label does not show.`)
    await expectReady(page, check)
    await settle(page)
    await expectState(page, A, '', `${check}: after the click and the end of the turn of the open, focused session A`)
    await expectShown(icon(sessionEntry(page, A), 'hand'), false, `${check}: after the click, the row "${A}" still shows the hand.`)
  })
})
