// The idle limit with starts on open, story S2 of milestone m2-slash-menu, on the built app.
//
// B14: 8 sessions without a process. The user opens them one after the other. At most 6 idle
//      processes stay open. The oldest idle one closes first. (Regression of A22 of m1-chat.)
// Spec rules 8 and 9: the idle time starts at `ready`, and the rule of the idle limit runs when a
//      start on open is ready, as at a turn end. So the seventh ready start closes the process of
//      the first opened session, and the eighth closes the process of the second.
//
// The setup. 8 drafts of the old file, in R/repo-a and R/repo-b in turn (the S9 fixture of m1-chat).
// Each runs one turn, so each is a started session. The idle limit already works during the setup.
// A restart then ends all processes: 8 sessions without a process.
// The process of each open is the next agent process that connects, because the test opens one
// session at a time and waits until its start is ready (see "The ready signal" in `fixture.ts`).
// No clock: the release time of 30 minutes never passes. No test sleeps.
import { runDraft, writeDrafts } from '../../m1-chat/s9/fixture'
import { startImported } from '../../m1-chat/s4/fixture'
import {
  expect,
  expectReadyStart,
  expectResumedIn,
  isRunning,
  openSession,
  processNumber,
  REPLY_CHUNKS,
  sayAll,
  savedAgentSession,
  sessionEntry,
  test
} from './fixture'

const SESSIONS = ['Session one', 'Session two', 'Session three', 'Session four', 'Session five', 'Session six', 'Session seven', 'Session eight'] as const

test.describe('B14: the idle limit counts the processes of the starts on open', () => {
  test('B14: the user opens 8 sessions without a process one after the other; at most 6 idle processes stay open, and the oldest idle one closes first', async ({
    chat
  }) => {
    // 16 agent processes start one after the other.
    test.slow()
    const check = 'B14'
    const { control } = chat
    await control.scenario('steps', { prompt: sayAll(REPLY_CHUNKS) })
    await writeDrafts(chat, SESSIONS)
    let page = await startImported(chat)
    for (const title of SESSIONS) await runDraft(page, title, `${check} (setup)`)

    // The restart: no session has a process.
    await chat.stop()
    const saved: string[] = []
    for (const title of SESSIONS) saved.push(await savedAgentSession(chat, check, title))
    const before = control.pids.length
    page = await chat.start()
    await expect(sessionEntry(page, SESSIONS[0]), `${check}: after a restart, the sidebar does not list "${SESSIONS[0]}".`).toBeVisible()

    // The user opens each session, and waits until its start is ready.
    const pids: number[] = []
    for (const [index, title] of SESSIONS.entries()) {
      await openSession(page, title, check)
      const pid = await processNumber(chat, before + index + 1, `${check}: the open of the session "${title}" started no agent process.`)
      pids.push(pid)
      await expectResumedIn(chat, pid, saved[index]!, `${check} (session "${title}")`)
      await expectReadyStart(chat, page, pid, `${check} (session "${title}")`)

      const opened = index + 1
      // Up to 6 idle processes, none closes. The seventh closes the oldest idle one, of the first
      // opened session, and the eighth the next oldest. Each other process stays.
      const closes = opened <= 6 ? 0 : opened - 6
      for (let gone = 0; gone < closes; gone += 1) {
        await expect
          .poll(() => isRunning(pids[gone]!), {
            message: `${check}: with ${opened} opened sessions, the oldest idle process, of "${SESSIONS[gone]}", must close first, but it still runs.`
          })
          .toBe(false)
      }
      for (let stays = closes; stays < pids.length; stays += 1) {
        expect(
          isRunning(pids[stays]!),
          `${check}: with ${opened} opened sessions, only the ${closes} oldest idle process(es) may close, but the process of "${SESSIONS[stays]}" ended.`
        ).toBe(true)
      }
    }

    expect(pids.filter(isRunning), `${check}: at most 6 idle processes may stay open.`).toHaveLength(6)
    expect(control.pids, `${check}: each open must start exactly one agent process.`).toHaveLength(before + SESSIONS.length)
  })
})
