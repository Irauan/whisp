// The fixture of the S2 tests of milestone m2-slash-menu: the agent starts when a session opens.
// Brief: `docs/milestones/m2-slash-menu/brief.md`, checks B9, B10 and B14. Spec:
// `docs/milestones/m2-slash-menu/stories/s2-start-on-open.md` (approved by the user on 2026-11-28),
// rules 1 to 14 and the checks S2-1 to S2-8. S2 has no mockup and no new screen.
//
// The setup is the S6 fixture of m1-chat (`../../m1-chat/s6/fixture.ts`): the built app in a
// temporary data folder, a temporary APPDATA and home, the fake `gh`, the check that the real data
// folder (`%APPDATA%\aether`) does not change, and the launcher `claude-hooks.mjs` as Claude Code.
// The launcher runs the simulated agent, and it runs the `SessionStart` hooks of the session folder
// before each `session/new` and `session/resume`, as Claude does. So "no agent process before the
// trust answer" has a meaning: a hook that runs leaves its marker file. All data is fake.
// At the end of each test, the fixture stops the app and ends each process whose command line names
// the control pipe of the test, so no process of a test outlives it.
//
// The data. The old `workspace.json` holds the profile "Personal" and the draft "Rename the old
// files" in the plain folder R/repo-a (S4 fixture). A plain folder without a hook asks nothing (S6).
//
// "A started session" (spec, "Scope"): a session with an agent run. Each test starts the session
// "Say hello" from the "New session" page with a first message, and waits for the reply and the end
// of the turn. The session then has an agent run. A restart of Aether then gives "a started session
// that has no process" (rule 1). The draft "Rename the old files" has no agent run: an open of it
// starts nothing (spec, "Interfaces": "A draft ... gives ok and starts nothing").
//
// "An untrusted repository after a restart" (B10, S2-2, S2-3). A "Trust" answer stays for the
// profile, also after a restart (m1-chat S6, A9 Trust). So the session starts first in the plain
// folder R/repo-a, which asks nothing. While Aether does not run, the test makes R/repo-a a Git
// repository with a `SessionStart` hook. After the restart, R/repo-a is an untrusted repository.
//
// The open and leave signal (spec, open choice 3, A): `sessions.set-viewing`, which the window sends
// at each change of the view (m1-chat S11). A click on a session in the sidebar opens it. A click on
// another session leaves it. A test can also send `sessions.set-viewing` through the bridge.
//
// The scenario of the simulated agent. A start on open runs the scenario that is current at the
// click, so each test chooses the scenario before the open. The agent gives the session IDs `s1`,
// `s2`... in each process, so an equal ID alone proves nothing. The tests read the process ID of
// each ACP message (`receivedBy`), and compare a resume with the ID that the database saved
// (`agent_sessions.external_id`).
//
// The ready signal (test author, 2026-11-28; advisor: not hard to revert). Rule 4 cancels a start
// when the user leaves before `ready`. So a test that opens the next session must first know that
// the start is ready. The model of these sessions is `default`, so the last request before `ready` is
// `session/set_mode`. The test waits for the report of `session/set_mode` of the new process, then
// makes one call through the bridge. The answer of the agent reaches Aether before that call returns.
//
// No test sleeps. A test waits on an auto-waiting check of Playwright, on a report of the simulated
// agent through `reach`, or on `expect.poll` with a message. A check that something does not happen
// comes after a positive check in the same test, so it cannot pass while the behavior is missing.
//
// The UI that these tests expect (S2 test contract). The contracts of m1-chat and of S1 stay.
// - No new screen and no new text (spec, "Screens").
// - During a start on open: no text "Starting Claude Code", no button "Stop", and "Prompt" takes
//   text (rule 7). The menu shows "Loading commands…" when no last list exists (S1).
// - A Send during a start on open shows "Starting Claude Code" until the start is ready (rule 6).
//   As today, the line hides while a question is open: the window then shows "Stop", and the live
//   status of the session in `sessions.list` is `starting` (`SessionPage.tsx`, m1-chat S11).
// - The trust question of S6: the `dialog` "Trust this repository?" with "Trust" and "Cancel".
//   Cancel shows "Aether did not start the agent in this repository." (B10).
// - The menu without an agent and without a last list: "Commands show when Claude Code runs." (S1).
// - A start that fails as "not signed in": an element with the role `alert` in the session window
//   with "Claude Code is not signed in." (m1-chat S4, A8).
import { spawnSync } from 'node:child_process'
import type { Page } from '@playwright/test'
import { createRepository, test as trustTest } from '../../m1-chat/s6/fixture'
import { expect, folderPath, ofProcess, sessionEntry, sessionIdOf, type ChatApp } from '../../m1-chat/s4/fixture'
import { invoke } from '../../m1-chat/s7/fixture'
import { sessionIds } from '../../m1-chat/s11/fixture'
import type { AcpCommand } from '../s1/fixture'

export { agentProcessIds, button, createRepository, hookRan, HOOK_COMMAND, trustQuestion, trustRefused, TRUST_REFUSED } from '../../m1-chat/s6/fixture'
export {
  alerts,
  DRAFT_IN_REPO_A,
  expect,
  expectInTranscript,
  expectReady,
  folderPath,
  inOrder,
  main,
  ofProcess,
  openNewSession,
  promptField,
  reach,
  send,
  sessionEntry,
  sessionIdOf,
  starting,
  stopButton,
  transcript,
  type ChatApp
} from '../../m1-chat/s4/fixture'
export { invoke } from '../../m1-chat/s7/fixture'
export { deleteOpenSession, sessionIds } from '../../m1-chat/s11/fixture'
export {
  clearComposer,
  commandMenu,
  expectRows,
  LOADING,
  listStep,
  menuRows,
  REPLY,
  REPLY_CHUNKS,
  startAether,
  startRunningSession,
  typeInComposer,
  type AcpCommand
} from '../s1/fixture'

/** Whether a process runs. Signal 0 only checks it. */
export function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** The IDs of the running processes whose command line names the control pipe of the test. Windows lists them through CIM. */
function processesOfTest(chat: ChatApp): number[] {
  const id = chat.control.pipeName.slice(-36) // The UUID at the end of the pipe name.
  const script = `Get-CimInstance Win32_Process -Filter "CommandLine LIKE '%${id}%'" | Where-Object { $_.ProcessId -ne $PID } | ForEach-Object { $_.ProcessId }`
  const run = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true })
  if (run.error || run.status !== 0) return []
  return run.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map(Number)
}

/** The S6 app fixture with the launcher. At the end it stops the app and ends each process of the test that still runs. */
export const test = trustTest.extend<{ chat: ChatApp }>({
  chat: async ({ chat }, use) => {
    try {
      await use(chat)
    } finally {
      await chat.stop()
      for (const pid of processesOfTest(chat)) {
        try {
          if (isRunning(pid)) process.kill(pid)
        } catch {
          // It ended in the meantime.
        }
      }
    }
  }
})

/** The title of the started session of each test: the first message. */
export const SESSION = 'Say hello'
/** The title of a second started session, for the tests that open another session. */
export const OTHER = 'Say goodbye'

/** The text of the menu with no agent and no last list (S1, "States"). */
export const NO_AGENT = 'Commands show when Claude Code runs.'
/** The notice of a start that fails as "not signed in" (m1-chat S4, A8). */
export const NOT_SIGNED_IN = 'Claude Code is not signed in.'

/** The command list of the agent after a restart. It differs from the list of the first run, so the rows prove that the new process sent it. Fake data. */
export const LIST_AFTER_RESTART: AcpCommand[] = [
  { name: 'deploy', description: 'Deploy the fake app to the test stage.', input: null },
  { name: 'compact', description: 'Keep a summary of the conversation and clear the rest.', input: null }
]
/** The command list of the first run. Fake data. */
export const FIRST_LIST: AcpCommand[] = [{ name: 'review', description: 'Review a pull request and report the problems.', input: { hint: '[pr]' } }]

/** The steps of a session start that send a command list (the `afterSession` of the scenario `steps`). */
export const sendList = (commands: AcpCommand[]) => ({ do: 'update', update: { sessionUpdate: 'available_commands_update', availableCommands: commands } }) as const

/** The step of the simulated agent that waits at a gate. */
export const waitAt = (name: string) => ({ do: 'gate', name }) as const
/** The steps of a reply. */
export const sayAll = (chunks: readonly string[]) => chunks.map((text) => ({ do: 'say', text }) as const)

/** Quits and starts Aether. The sidebar then lists the session. No session is open: the window starts on the New page. */
export async function restart(chat: ChatApp, check: string): Promise<Page> {
  await chat.stop()
  const page = await chat.start()
  await expect(sessionEntry(page, SESSION), `${check}: after a restart, the sidebar does not list the session "${SESSION}".`).toBeVisible()
  return page
}

/** Opens a session from the sidebar: a click on its row. */
export async function openSession(page: Page, title: string, check: string): Promise<void> {
  const entry = sessionEntry(page, title)
  await expect(entry, `${check}: the sidebar does not list the session "${title}".`).toBeVisible()
  await entry.click()
  await expect(entry, `${check}: the session "${title}" does not open.`).toHaveAttribute('aria-current', 'page')
}

/** Waits until agent process number `count` (from 1, in the order of their hello) connected, and returns its process ID. */
export async function processNumber(chat: ChatApp, count: number, message: string): Promise<number> {
  await expect.poll(() => chat.control.pids.length, { message }).toBeGreaterThanOrEqual(count)
  return chat.control.pids[count - 1]!
}

/** The ACP messages of one method that the agent process `pid` received. */
export const messagesOf = (chat: ChatApp, method: string, pid: number) => ofProcess(chat.control.receivedBy(method), pid).map(({ message }) => message)

/** Waits until the start of the agent process `pid` is ready (see "The ready signal" above). */
export async function expectReadyStart(chat: ChatApp, page: Page, pid: number, check: string): Promise<void> {
  await expect
    .poll(() => messagesOf(chat, 'session/set_mode', pid).length, {
      message: `${check}: the agent process ${pid} got no session/set_mode, so its start did not reach the last step before ready.`
    })
    .toBeGreaterThanOrEqual(1)
  const answer = await invoke(page, 'profiles.list', {})
  expect(answer.ok, `${check}: the call through the bridge after the start failed.`).toBe(true)
}

/** Checks that the agent process `pid` resumed the agent session `saved`, with one session/resume and no session/new. */
export async function expectResumedIn(chat: ChatApp, pid: number, saved: string, check: string): Promise<void> {
  await expect
    .poll(() => messagesOf(chat, 'session/resume', pid).length, { message: `${check}: the agent process ${pid} got no session/resume.` })
    .toBeGreaterThanOrEqual(1)
  expect(
    messagesOf(chat, 'session/resume', pid).map(sessionIdOf),
    `${check}: the agent process ${pid} must get exactly one session/resume, with the saved agent session ID "${saved}".`
  ).toEqual([saved])
  expect(messagesOf(chat, 'session/new', pid), `${check}: the agent process ${pid} must not create a new agent session.`).toHaveLength(0)
}

/** The saved agent session ID of the session with this title: its one `agent_sessions.external_id`. Call it while Aether does not run. */
export async function savedAgentSession(chat: ChatApp, check: string, title = SESSION): Promise<string> {
  const data = await chat.readDatabase()
  const session = data.rowsOf('sessions').find((row) => row.values.title === title)
  expect(session, `${check}: the database holds no session "${title}".
${data.describe()}`).toBeDefined()
  const runs = data.rowsOf('agent_sessions').filter((row) => row.values.session_id === session!.values.id)
  expect(runs, `${check}: the database must hold exactly one agent run (agent_sessions) of the session "${title}".
${data.describe()}`).toHaveLength(1)
  const external = runs[0]!.values.external_id
  expect(external, `${check}: the agent run of the session "${title}" has no external_id.
${data.describe()}`).toEqual(expect.any(String))
  return String(external)
}

/** Makes R/repo-a an untrusted Git repository with a `SessionStart` hook. Call it while Aether does not run. */
export async function makeRepoAUntrusted(chat: ChatApp): Promise<string> {
  return createRepository(folderPath(chat, 'repo-a'), { hook: true })
}

/** The ID of the session with this title, through `sessions.list`. */
export async function idOf(page: Page, title: string, check: string): Promise<string> {
  const id = (await sessionIds(page))[title]
  if (!id) throw new Error(`${check}: sessions.list does not list the session "${title}".`)
  return id
}

/** The live status of each session of the current profile, by ID, through `sessions.list` (m1-chat S11: `status`). */
export async function statusesOf(page: Page): Promise<Record<string, unknown>> {
  const profiles = await invoke(page, 'profiles.list', {})
  if (!profiles.ok) throw new Error(`profiles.list failed: ${profiles.error.message}`)
  const listed = await invoke(page, 'sessions.list', { profileId: profiles.value.currentId })
  if (!listed.ok) throw new Error(`sessions.list failed: ${listed.error.message}`)
  return Object.fromEntries((listed.value.sessions as { id: string; status?: unknown }[]).map((session) => [session.id, session.status]))
}

/** The open questions of the main process for one session, through `repositories.list-questions`. */
export async function questionsOf(page: Page, sessionId: string): Promise<{ kind: string }[]> {
  const answer = await invoke(page, 'repositories.list-questions', {})
  if (!answer.ok) throw new Error(`repositories.list-questions failed: ${answer.error.message}`)
  return (answer.value.questions as { kind: string; sessionId: string }[]).filter((question) => question.sessionId === sessionId)
}
