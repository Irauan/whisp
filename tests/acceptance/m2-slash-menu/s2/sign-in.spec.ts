// A start on open that fails, story S2 of milestone m2-slash-menu, on the built app.
//
// S2-4: a profile without sign-in. The user opens a started session. "Claude Code is not signed
//      in." shows once (rule 11: the same notice as a failed start for a message).
//
// "Without sign-in": the agent answers `initialize` with the error -32000 "Authentication
// required", as an ACP agent does when nobody is signed in (the same scenario as the S11 unread test
// of m1-chat). The session first runs once with a signed-in agent, so it is a started session.
// "Once": the window stays open, and the failed start does not start again by itself (rule 3). The
// next Send starts the agent, and it gets its reply. The notice still shows once after that reply.
//
// `fixture.ts` describes the setup and the UI contract. No test sleeps.
import {
  alerts,
  expect,
  expectReady,
  NOT_SIGNED_IN,
  openSession,
  processNumber,
  REPLY_CHUNKS,
  restart,
  sayAll,
  send,
  SESSION,
  startAether,
  startRunningSession,
  stopButton,
  test,
  transcript
} from './fixture'

test.describe('S2: a start on open that fails shows its notice', () => {
  test('S2-4: the open of a started session in a profile without sign-in shows "Claude Code is not signed in." once; the next Send starts the agent and the notice still shows once', async ({
    chat
  }) => {
    const check = 'S2-4'
    const { control } = chat
    await control.scenario('steps', { prompt: sayAll(REPLY_CHUNKS) })
    let page = await startAether(chat)
    await startRunningSession(chat, page, check, SESSION)

    // Nobody is signed in now: each start fails at `initialize`.
    await control.scenario('steps', { initialize: [{ do: 'fail', code: -32000, message: 'Authentication required' }], prompt: [] })
    page = await restart(chat, check)
    await openSession(page, SESSION, check)
    await processNumber(chat, 2, `${check}: the open of the session "${SESSION}" started no agent process.`)

    const notice = alerts(page).filter({ hasText: NOT_SIGNED_IN })
    await expect(notice, `${check}: the failed start on open must show the notice "${NOT_SIGNED_IN}" in the session window.`).toBeVisible()
    await expect(notice, `${check}: the notice "${NOT_SIGNED_IN}" must show once.`).toHaveCount(1)
    await expect(notice, `${check} (rule 11): the notice must show the sign-in steps after the sentence, as a failed start for a message does.`).toHaveText(
      /Claude Code is not signed in\.\s*\S[\s\S]{10,}/
    )
    await expectReady(page, check)

    // The user signs in. The next Send starts the agent again and gets its reply.
    await control.scenario('steps', { prompt: sayAll(['Welcome ', 'back.']) })
    await send(page, 'Are you there?', check)
    await expect(transcript(page).getByText('Welcome back.', { exact: true }), `${check}: after the sign-in, the next Send gets no reply.`).toBeVisible()
    await expect(stopButton(page), `${check}: the turn of the next Send does not end.`).toHaveCount(0)
    await expect(notice, `${check}: the notice "${NOT_SIGNED_IN}" must still show once after the next turn.`).toHaveCount(1)
    expect(control.pids, `${check}: the failed start and the next Send must start exactly one agent process each.`).toHaveLength(3)
  })
})
