// The trust question at the open of a session, story S2 of milestone m2-slash-menu, on the built app.
//
// B10: a session in an untrusted repository, after a restart. The user opens the session. The trust
//      question shows. No agent process exists before the answer. Cancel starts no process. The
//      notice "Aether did not start the agent in this repository." shows, and the menu shows
//      "Commands show when Claude Code runs.".
// S2-2: a start on open waits at the trust dialog. A second start (a second `sessions.set-viewing`
//      with the same ID, spec open choice 3, A) and a Send through `invoke`. One dialog. After
//      "Trust", one process. Rule 6: the Send uses the process of the start on open.
// S2-3 (trust gate): a start on open waits at the trust dialog. The session is deleted. The start
//      ends: no process and no dialog stay. The dialog is modal, so the delete goes through `invoke`.
//      The sidebar does not follow a delete through `invoke`, so the test reads `sessions.list`.
//
// "An untrusted repository after a restart": see `fixture.ts`. No test sleeps.
import {
  agentProcessIds,
  button,
  expect,
  expectResumedIn,
  hookRan,
  HOOK_COMMAND,
  idOf,
  invoke,
  makeRepoAUntrusted,
  main,
  messagesOf,
  NO_AGENT,
  openSession,
  processNumber,
  questionsOf,
  REPLY_CHUNKS,
  restart,
  sayAll,
  savedAgentSession,
  SESSION,
  startAether,
  statusesOf,
  startRunningSession,
  stopButton,
  test,
  transcript,
  trustQuestion,
  trustRefused,
  TRUST_REFUSED,
  typeInComposer,
  type ChatApp
} from './fixture'

/** Runs the session "Say hello" once in the plain folder R/repo-a, quits, and makes R/repo-a an untrusted repository. Returns the saved agent session ID and the repository. */
async function untrustedAfterRestart(chat: ChatApp, check: string) {
  await chat.control.scenario('steps', { prompt: sayAll(REPLY_CHUNKS) })
  const page = await startAether(chat)
  await startRunningSession(chat, page, check, SESSION)
  await chat.stop()
  const saved = await savedAgentSession(chat, check)
  const repository = await makeRepoAUntrusted(chat)
  return { saved, repository }
}

/** Checks that no agent process started after the first run, and that none runs. */
function expectNoNewProcess(chat: ChatApp, repositoryHookRan: boolean, check: string, when: string): void {
  expect(chat.control.pids, `${check}: an agent process started ${when}.`).toHaveLength(1)
  expect(agentProcessIds(chat), `${check}: an agent process runs ${when}.`).toEqual([])
  expect(repositoryHookRan, `${check}: the SessionStart hook of repo-a ran ${when}.`).toBe(false)
}

test.describe('S2: the trust question at the open of a started session', () => {
  test('B10: after a restart, the open of a session in an untrusted repository shows the trust question before any agent process; Cancel starts no process, shows the notice, and the menu shows "Commands show when Claude Code runs."', async ({
    chat
  }) => {
    const check = 'B10'
    const { repository } = await untrustedAfterRestart(chat, check)
    const page = await restart(chat, check)
    await openSession(page, SESSION, check)

    const question = trustQuestion(page)
    await expect(question, `${check}: the open of a session in the untrusted repository repo-a must show the dialog "Trust this repository?" before the user types.`).toBeVisible()
    await expect(question, `${check}: the trust question does not name the repository repo-a.`).toContainText('repo-a')
    await expect(question, `${check}: the trust question does not list the hook command "${HOOK_COMMAND}".`).toContainText(HOOK_COMMAND)
    expectNoNewProcess(chat, await hookRan(repository), check, 'before the trust answer')

    await button(question, 'Cancel').click()
    await expect(question, `${check}: the trust question stays open after "Cancel".`).toBeHidden()
    await expect(trustRefused(page), `${check}: after Cancel, the session window must show "${TRUST_REFUSED}".`).toBeVisible()
    expectNoNewProcess(chat, await hookRan(repository), check, 'after Cancel')

    await typeInComposer(page, '/', check)
    await expect(main(page).getByText(NO_AGENT, { exact: true }), `${check}: after Cancel, "/" must show "${NO_AGENT}".`).toBeVisible()
    expectNoNewProcess(chat, await hookRan(repository), check, 'after Cancel and "/"')
  })

  test('S2-2: while the start on open waits at the trust dialog, a second open signal and a Send through invoke give one dialog; after "Trust", one process resumes and gets the one prompt', async ({
    chat
  }) => {
    const check = 'S2-2'
    const { saved, repository } = await untrustedAfterRestart(chat, check)
    await chat.control.scenario('steps', { prompt: sayAll(['Welcome ', 'back.']) })
    const page = await restart(chat, check)
    const id = await idOf(page, SESSION, check)
    await openSession(page, SESSION, check)
    const question = trustQuestion(page)
    await expect(question, `${check}: the open of the session in the untrusted repository repo-a shows no trust question.`).toBeVisible()

    // A second open signal of the same session, and a Send, both while the dialog is open.
    const viewed = await invoke(page, 'sessions.set-viewing', { sessionId: id })
    expect(viewed, `${check}: a second sessions.set-viewing must be accepted.`).toEqual({ ok: true, value: {} })
    const sent = await invoke(page, 'sessions.send-message', { id, text: 'Are you there?' })
    expect(sent, `${check}: Aether must accept a message while the start on open waits at the trust dialog.`).toEqual({ ok: true, value: {} })
    // Rule 6, as today: while the trust question is open, the line "Starting Claude Code" hides. The
    // turn of the Send runs in the state Starting: "Stop" shows, and the live status is `starting`.
    await expect(stopButton(page), `${check} (rule 6): while the Send waits for the start, the turn of the Send must show "Stop".`).toBeVisible()
    await expect
      .poll(async () => (await statusesOf(page))[id], { message: `${check} (rule 6): while the Send waits for the start, the status of the session must be starting.` })
      .toBe('starting')

    await expect(question, `${check}: exactly one trust dialog must show.`).toHaveCount(1)
    await expect
      .poll(async () => (await questionsOf(page, id)).map((open) => open.kind), { message: `${check}: the main process must hold exactly one question for the session: the trust question.` })
      .toEqual(['trust'])
    expect(chat.control.pids, `${check}: an agent process started before the trust answer.`).toHaveLength(1)
    expect(await hookRan(repository), `${check}: the SessionStart hook of repo-a ran before the trust answer.`).toBe(false)

    await button(question, 'Trust').click()
    await expect(transcript(page).getByText('Welcome back.', { exact: true }), `${check}: after "Trust", the Send gets no reply.`).toBeVisible()
    await expect(stopButton(page), `${check}: the turn of the Send does not end.`).toHaveCount(0)
    await expect(question, `${check}: after "Trust", no second trust dialog may show.`).toHaveCount(0)
    expect(await questionsOf(page, id), `${check}: after "Trust", no question may stay open for the session.`).toEqual([])
    expect(chat.control.pids, `${check}: after "Trust", exactly one agent process must start.`).toHaveLength(2)
    const pid = await processNumber(chat, 2, check)
    await expectResumedIn(chat, pid, saved, check)
    expect(messagesOf(chat, 'session/prompt', pid).map((message) => message.params), `${check}: the process must get exactly one prompt: the Send.`).toMatchObject([
      { sessionId: saved, prompt: [{ type: 'text', text: 'Are you there?' }] }
    ])
    expect(await hookRan(repository), `${check}: after "Trust", the SessionStart hook of repo-a did not run, so the launcher of the fixture does not work.`).toBe(true)
  })

  test('S2-3 (trust gate): a delete of the session while its start on open waits at the trust dialog ends the start: the dialog closes, and no agent process starts or runs', async ({
    chat
  }) => {
    const check = 'S2-3 (trust gate)'
    const { repository } = await untrustedAfterRestart(chat, check)
    const page = await restart(chat, check)
    const id = await idOf(page, SESSION, check)
    await openSession(page, SESSION, check)
    const question = trustQuestion(page)
    await expect(question, `${check}: the open of the session in the untrusted repository repo-a shows no trust question.`).toBeVisible()
    expectNoNewProcess(chat, await hookRan(repository), check, 'before the trust answer')

    const deleted = await invoke(page, 'sessions.delete', { id })
    expect(deleted, `${check}: sessions.delete must delete the session while its start waits at the trust dialog.`).toEqual({ ok: true, value: {} })
    await expect(question, `${check}: the trust dialog must close when the session is deleted.`).toHaveCount(0)
    await expect.poll(() => questionsOf(page, id), { message: `${check}: no question may stay open for the deleted session.` }).toEqual([])
    expect(Object.keys(await statusesOf(page)), `${check}: sessions.list still lists the deleted session.`).not.toContain(id)
    expectNoNewProcess(chat, await hookRan(repository), check, 'after the delete')
  })
})
