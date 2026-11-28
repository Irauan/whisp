// The cancel of a start on open, story S2 of milestone m2-slash-menu, on the built app.
//
// S2-3 (agent gate): a start on open waits at a gate. The user deletes the session. The start ends;
//      no process and no dialog stay (rule 10). The gate is the gate "initialize" of the simulated
//      agent: the process runs, and its agent session does not exist yet.
// S2-6: a start on open waits at a gate. The user opens another session. The first start ends; no
//      process of it stays (rule 4: "clicking through sessions leaves no starts behind"). The other
//      session is a second started session, which starts its own agent. The test does not use a
//      draft: story S3 owns the drafts. The next open of the first session starts it again, so the
//      check of the cancel has a meaning.
//
// `fixture.ts` describes the setup and the UI contract. No test sleeps.
import {
  agentProcessIds,
  deleteOpenSession,
  expect,
  expectReadyStart,
  expectResumedIn,
  expectRows,
  isRunning,
  LIST_AFTER_RESTART,
  messagesOf,
  openNewSession,
  openSession,
  OTHER,
  processNumber,
  reach,
  REPLY_CHUNKS,
  restart,
  sayAll,
  savedAgentSession,
  sendList,
  SESSION,
  sessionEntry,
  startAether,
  startRunningSession,
  test,
  trustQuestion,
  typeInComposer,
  waitAt,
  type ChatApp
} from './fixture'

/** Runs the session "Say hello" once, quits, and chooses the scenario whose start waits at the gate "initialize". Returns the saved agent session ID. */
async function startedSessionWithSlowStart(chat: ChatApp, check: string): Promise<string> {
  await chat.control.scenario('steps', { prompt: sayAll(REPLY_CHUNKS) })
  const page = await startAether(chat)
  await startRunningSession(chat, page, check, SESSION)
  await chat.stop()
  const saved = await savedAgentSession(chat, check)
  await chat.control.scenario('steps', {
    initialize: [waitAt('initialize')],
    prompt: sayAll(['Welcome ', 'back.']),
    afterSession: [sendList(LIST_AFTER_RESTART)]
  })
  return saved
}

test.describe('S2: a start on open ends when the user deletes or leaves the session', () => {
  test('S2-3 (agent gate): a delete of the session while its start on open waits at a gate ends the agent process, and no process and no dialog stay', async ({
    chat
  }) => {
    const check = 'S2-3 (agent gate)'
    await startedSessionWithSlowStart(chat, check)
    const page = await restart(chat, check)
    await openSession(page, SESSION, check)
    await reach(chat.control.waitForGate('initialize'), `${check}: the open of the session "${SESSION}" started no agent process.`)
    const pid = await processNumber(chat, 2, `${check}: the open started no agent process.`)
    expect(isRunning(pid), `${check}: the agent process of the start on open must run while it waits at the gate.`).toBe(true)

    await deleteOpenSession(page, check)
    await expect(sessionEntry(page, SESSION), `${check}: the sidebar still lists the deleted session.`).toHaveCount(0)
    await expect.poll(() => isRunning(pid), { message: `${check}: the agent process of the start on open still runs after the delete.` }).toBe(false)
    await expect.poll(() => agentProcessIds(chat), { message: `${check}: a process of the agent still runs after the delete.` }).toEqual([])
    await expect(trustQuestion(page), `${check}: a dialog of the start stays after the delete.`).toHaveCount(0)
    expect(messagesOf(chat, 'session/resume', pid), `${check}: the deleted session must not resume.`).toHaveLength(0)
    expect(chat.control.pids, `${check}: the delete must start no other agent process.`).toHaveLength(2)
  })

  test('S2-6: the open of another session while the start on open waits at a gate ends that start and its process; the next open of the session starts it again', async ({
    chat
  }) => {
    const check = 'S2-6'
    // Two started sessions: "Say hello" and "Say goodbye". Each has its own agent run.
    await chat.control.scenario('steps', { prompt: sayAll(REPLY_CHUNKS) })
    let page = await startAether(chat)
    await startRunningSession(chat, page, check, SESSION)
    await openNewSession(page)
    await startRunningSession(chat, page, check, OTHER)
    await chat.stop()
    const saved = await savedAgentSession(chat, check, SESSION)
    const savedOther = await savedAgentSession(chat, check, OTHER)
    await chat.control.scenario('steps', {
      initialize: [waitAt('initialize')],
      prompt: sayAll(['Welcome ', 'back.']),
      afterSession: [sendList(LIST_AFTER_RESTART)]
    })
    page = await restart(chat, check)

    await openSession(page, SESSION, check)
    await reach(chat.control.waitForGate('initialize'), `${check}: the open of the session "${SESSION}" started no agent process.`)
    const first = await processNumber(chat, 3, `${check}: the open started no agent process.`)
    expect(isRunning(first), `${check}: the agent process of the start on open must run while it waits at the gate.`).toBe(true)

    // The user leaves before the start is ready: a click on the other session, which starts its own agent.
    await openSession(page, OTHER, check)
    await reach(chat.control.waitForGate('initialize'), `${check}: the open of the session "${OTHER}" started no agent process.`)
    const other = await processNumber(chat, 4, `${check}: the open of the other session started no agent process.`)
    await expect
      .poll(() => isRunning(first), { message: `${check}: the agent process of the first start still runs after the user opened another session.` })
      .toBe(false)
    expect(isRunning(other), `${check}: the agent process of the session that the user opened must run.`).toBe(true)
    expect(messagesOf(chat, 'session/resume', first), `${check}: the cancelled start must not resume the agent session.`).toHaveLength(0)

    // The gate opens for good. The other session resumes. Then the next open of the first session starts one new process, which resumes.
    await chat.control.open('initialize')
    await expectResumedIn(chat, other, savedOther, `${check} (the other session)`)
    await expectReadyStart(chat, page, other, `${check} (the other session)`)
    await openSession(page, SESSION, `${check} (the next open)`)
    const again = await processNumber(chat, 5, `${check}: the next open of the session started no agent process.`)
    await expectResumedIn(chat, again, saved, `${check} (the next open)`)
    await expectReadyStart(chat, page, again, `${check} (the next open)`)
    await typeInComposer(page, '/', check)
    await expectRows(page, LIST_AFTER_RESTART.map((command) => command.name), `${check} (the menu after the next open)`)
    expect(chat.control.pids, `${check}: each open must start exactly one agent process.`).toHaveLength(5)
    expect(messagesOf(chat, 'session/resume', first), `${check}: the process of the cancelled start must never resume.`).toHaveLength(0)
    expect(isRunning(first), `${check}: the process of the cancelled start must not run.`).toBe(false)
  })
})
