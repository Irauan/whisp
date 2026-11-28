// The agent starts when a session opens, story S2 of milestone m2-slash-menu, on the built app.
//
// B9: a session with two turns, after a restart of Aether. The user opens the session and sends
//     nothing. The agent process starts and resumes the same agent session: one `session/resume`
//     with the saved ID, and no `session/prompt` (spec, "Checks"). The menu lists the commands.
//     The live part of B9 is for step 7.
// S2-1: a started session. Its start on open waits at a gate. A Send through the bridge `invoke`
//     path, as `m1-chat/s7/refusals` does. One process, one `session/resume`, one prompt.
//     Rule 6: while the Send waits, the session shows "Starting Claude Code".
//     Rule 7: during the start on open, the transcript gets no "Starting" line, the composer stays
//     ready, and the menu shows its loading state.
// Rule 2 (in B9): a launch of Aether starts nothing.
//
// `fixture.ts` describes the setup and the UI contract. No test sleeps.
import {
  clearComposer,
  expect,
  expectReady,
  expectReadyStart,
  expectResumedIn,
  expectRows,
  FIRST_LIST,
  idOf,
  invoke,
  LIST_AFTER_RESTART,
  LOADING,
  main,
  menuRows,
  messagesOf,
  openSession,
  processNumber,
  reach,
  REPLY,
  REPLY_CHUNKS,
  restart,
  sayAll,
  savedAgentSession,
  send,
  sendList,
  SESSION,
  startAether,
  starting,
  startRunningSession,
  stopButton,
  test,
  transcript,
  typeInComposer,
  waitAt
} from './fixture'

const names = (commands: { name: string }[]) => commands.map((command) => command.name)

test.describe('S2: the agent starts when a started session opens', () => {
  test('B9: after a restart, the open of a session with two turns starts one process that resumes the saved agent session with one session/resume and no session/prompt, and the menu lists the commands of that process', async ({
    chat
  }) => {
    const check = 'B9'
    const { control } = chat
    await control.scenario('steps', { prompt: sayAll(REPLY_CHUNKS), afterSession: [sendList(FIRST_LIST)] })
    let page = await startAether(chat)
    await startRunningSession(chat, page, check, SESSION)
    await send(page, 'Say it again', check)
    await expect(transcript(page).getByText(REPLY, { exact: true }), `${check}: the reply of the second turn does not show.`).toHaveCount(2)
    await expect(stopButton(page), `${check}: the second turn does not end.`).toHaveCount(0)
    expect(control.pids, `${check} precondition: both turns must run in one agent process.`).toHaveLength(1)

    // The restart. The process of the first run ends. The database holds the agent session ID.
    await chat.stop()
    const saved = await savedAgentSession(chat, check)
    await control.scenario('steps', { prompt: sayAll(['Welcome ', 'back.']), afterSession: [sendList(LIST_AFTER_RESTART)] })
    page = await restart(chat, check)
    // Rule 2: the launch shows the New page and starts nothing.
    expect(control.pids, `${check} (rule 2): a launch of Aether must start no agent process.`).toHaveLength(1)

    // The open starts the agent at once. The user sends nothing.
    await openSession(page, SESSION, check)
    const pid = await processNumber(chat, 2, `${check}: the open of the session "${SESSION}" after a restart started no agent process.`)
    await expectResumedIn(chat, pid, saved, check)
    await expectReadyStart(chat, page, pid, check)

    // The menu lists the commands that the new process sent.
    await typeInComposer(page, '/', check)
    await expectRows(page, names(LIST_AFTER_RESTART), `${check} (the menu before the next message)`)

    // The rows came from the resumed process. It got no prompt, and the transcript shows no new turn.
    expect(messagesOf(chat, 'session/prompt', pid), `${check}: the open must send no session/prompt to the agent.`).toHaveLength(0)
    expect(control.pids, `${check}: the open must start exactly one agent process.`).toHaveLength(2)
    await expect(transcript(page).getByText('Welcome back.', { exact: true }), `${check}: the open must start no turn.`).toHaveCount(0)
    await expect(stopButton(page), `${check}: the open must start no turn, so no "Stop" may show.`).toHaveCount(0)
  })

  test('S2-1: a Send through invoke while the start on open waits at a gate uses that start: one process, one session/resume and one prompt; the composer stays ready and the menu loads during the start; the Send shows "Starting Claude Code"', async ({
    chat
  }) => {
    const check = 'S2-1'
    const { control } = chat
    await control.scenario('steps', { prompt: sayAll(REPLY_CHUNKS) })
    let page = await startAether(chat)
    await startRunningSession(chat, page, check, SESSION)
    await chat.stop()
    const saved = await savedAgentSession(chat, check)

    // The start of the next process waits at the gate "initialize", before the agent session exists.
    await control.scenario('steps', {
      initialize: [waitAt('initialize')],
      prompt: sayAll(['Welcome ', 'back.']),
      afterSession: [sendList(LIST_AFTER_RESTART)]
    })
    page = await restart(chat, check)
    const id = await idOf(page, SESSION, check)
    await openSession(page, SESSION, check)
    await reach(control.waitForGate('initialize'), `${check}: the open of the session "${SESSION}" started no agent process.`)
    const pid = await processNumber(chat, 2, `${check}: the open started no agent process.`)

    // Rule 7: no "Starting" line, a ready composer, and the menu in its loading state.
    await expect(starting(page), `${check} (rule 7): a start on open must show no "Starting Claude Code".`).toHaveCount(0)
    await expectReady(page, `${check} (rule 7)`)
    await typeInComposer(page, '/', `${check} (rule 7)`)
    await expect(main(page).getByText(LOADING, { exact: true }), `${check} (rule 7): during a start on open, "/" must show "${LOADING}".`).toBeVisible()
    await expect(menuRows(page), `${check} (rule 7): the menu must show no row before the agent sends its list.`).toHaveCount(0)
    await page.keyboard.press('Escape')
    await clearComposer(page, check)

    // The Send through the bridge, while the start waits at the gate.
    const sent = await invoke(page, 'sessions.send-message', { id, text: 'Are you there?' })
    expect(sent, `${check}: Aether must accept a message during a start on open.`).toEqual({ ok: true, value: {} })
    await expect(starting(page), `${check} (rule 6): while the Send waits for the start, the session must show "Starting Claude Code".`).toBeVisible()
    await control.open('initialize')

    await expect(transcript(page).getByText('Welcome back.', { exact: true }), `${check}: the Send gets no reply.`).toBeVisible()
    await expect(stopButton(page), `${check}: the turn of the Send does not end.`).toHaveCount(0)
    expect(control.pids, `${check}: the open and the Send must start exactly one agent process.`).toHaveLength(2)
    await expectResumedIn(chat, pid, saved, check)
    const prompts = messagesOf(chat, 'session/prompt', pid)
    expect(prompts, `${check}: the process of the start on open must get exactly one prompt.`).toHaveLength(1)
    expect(prompts[0]!.params, `${check}: the prompt must be the message of the Send, in the resumed agent session.`).toMatchObject({
      sessionId: saved,
      prompt: [{ type: 'text', text: 'Are you there?' }]
    })
    await expectReadyStart(chat, page, pid, check)
  })
})
