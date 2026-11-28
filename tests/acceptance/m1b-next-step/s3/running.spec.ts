// T5, T12 and T17 of milestone m1b-next-step, story S3: a running call and the choice of the user.
// Spec: `docs/milestones/m1b-next-step/stories/s3-tool-groups.md`, "Checks" and "Open and closed".
//
// T5: an `execute` call in progress. The open group line shows a spinner, "Running a command" and a
//     time that grows ("0 s", then "1 s"). The test reads the time when the line first shows and waits
//     for a larger value: the first read can come after 0 s, so a literal "0 s" would race.
// T12: an open group of a running call; the user closes it by hand. When the call ends, the group stays
//     closed. The test checks it while the turn still runs (the default would then be open), and after.
// T17: a running call; the user opens its group by hand, then closes it. When the turn ends, the group
//     stays as the user left it. The group starts open while the turn runs, so the test author reads
//     both orders of the hand choice: closed, then opened again (left open: it stays open after the
//     turn, where the default closes it), and closed, opened, closed (left closed: it stays closed
//     while the turn runs after the call ends, and after the turn).
//
// `fixture.ts` describes the UI contract. No test sleeps.
import {
  animates,
  announce,
  atGate,
  CLOSING,
  detail,
  expect,
  expectExpanded,
  expectRow,
  expectRowsExist,
  expectRowsHidden,
  expectTurnEnd,
  finish,
  gate,
  groupLine,
  row,
  runningLine,
  say,
  secondsOf,
  startWith,
  stopButton,
  test,
  type Call
} from './fixture'

/** The running call of these tests: `npm test`, with Claude's description. */
const TESTS: Call = {
  id: 'bash-1',
  toolName: 'Bash',
  kind: 'execute',
  general: 'Terminal',
  title: 'npm test',
  description: 'Run the unit tests',
  output: '```console\n12 passed\n```'
}

/** The call starts and runs, the agent waits at `running`, the call ends, the agent waits at `ended`, then "Done.". */
const RUNNING_THEN_ENDED = [announce(TESTS), detail(TESTS), gate('running'), finish(TESTS), gate('ended'), say(CLOSING)]

test.describe('T5, T12 and T17: a running call, and the choice of the user', () => {
  test('T5: while an execute call runs, its open group line shows a spinner, "Running a command" and a time in seconds that grows', async ({ chat }) => {
    const check = 'T5'
    const page = await startWith(chat, [announce(TESTS), detail(TESTS), gate('running'), finish(TESTS), say(CLOSING)], check)
    await atGate(chat, 'running', check)
    await expectRowsExist(page, [TESTS.title], check)

    const line = runningLine(page, 'Running a command')
    await expectExpanded(line, true, 'that starts with "Running a command"', `${check}: while the call runs, its group line must be open and start with "Running a command".`)
    await expectRow(page, TESTS.title, TESTS.description!, 'Running', check)
    await expect.poll(() => animates(line), { message: `${check}: the running group line must show a spinner (an element in it runs an animation).` }).toBe(true)

    let first: number | null = null
    await expect
      .poll(
        async () => {
          first = await secondsOf(line)
          return first
        },
        { message: `${check}: the running group line must end with the time in seconds, for example "0 s".` }
      )
      .not.toBeNull()
    await expect
      .poll(() => secondsOf(line), { message: `${check}: the time of the running group line must grow (it showed ${String(first)} s).` })
      .toBeGreaterThan(first!)

    await chat.control.open('running')
    await expectTurnEnd(page, check)
  })

  test('T12: the user closes the open group of a running call; when the call ends, the group stays closed, during the turn and after it', async ({ chat }) => {
    const check = 'T12'
    const page = await startWith(chat, RUNNING_THEN_ENDED, check)
    await atGate(chat, 'running', check)
    await expectRowsExist(page, [TESTS.title], check)

    const running = runningLine(page, 'Running a command')
    await expectExpanded(running, true, 'that starts with "Running a command"', `${check}: while the call runs, its group must be open.`)
    await running.click()
    await expect(running, `${check}: a click on the open group line must close it.`).toHaveAttribute('aria-expanded', 'false')

    await chat.control.open('running')
    await atGate(chat, 'ended', check)
    await expect(stopButton(page), `${check} (setup): the turn must still run after the call ended.`).toBeVisible()
    const done = groupLine(page, 'Ran a command')
    await expectExpanded(done, false, '"Ran a command"', `${check}: the user closed the group, so it must stay closed when the call ends, while the turn runs.`)
    await expectRowsHidden(page, [TESTS.title], check)

    await chat.control.open('ended')
    await expectTurnEnd(page, check)
    await expectExpanded(done, false, '"Ran a command"', `${check}: the user closed the group, so it must stay closed after the turn.`)
  })

  test('T17 (left open): the user closes the group of a running call, then opens it again; when the turn ends, the group stays open', async ({ chat }) => {
    const check = 'T17'
    const page = await startWith(chat, RUNNING_THEN_ENDED, check)
    await atGate(chat, 'running', check)
    await expectRowsExist(page, [TESTS.title], check)

    const running = runningLine(page, 'Running a command')
    await expectExpanded(running, true, 'that starts with "Running a command"', `${check}: while the call runs, its group must be open.`)
    await running.click()
    await expect(running, `${check}: a click on the open group line must close it.`).toHaveAttribute('aria-expanded', 'false')
    await running.click()
    await expect(running, `${check}: a second click must open the group again.`).toHaveAttribute('aria-expanded', 'true')

    await chat.control.open('running')
    await atGate(chat, 'ended', check)
    await chat.control.open('ended')
    await expectTurnEnd(page, check)
    const done = groupLine(page, 'Ran a command')
    await expectExpanded(done, true, '"Ran a command"', `${check}: the user left the group open, so it must stay open after the turn (the user's choice wins over the close at the turn end).`)
    await expect(row(page, TESTS.title), `${check}: the row "${TESTS.title}" must show in the group that the user left open.`).toBeVisible()
  })

  test('T17 (left closed): the user closes the group of a running call, opens it, then closes it; it stays closed when the call ends and when the turn ends', async ({
    chat
  }) => {
    const check = 'T17'
    const page = await startWith(chat, RUNNING_THEN_ENDED, check)
    await atGate(chat, 'running', check)
    await expectRowsExist(page, [TESTS.title], check)

    const running = runningLine(page, 'Running a command')
    await expectExpanded(running, true, 'that starts with "Running a command"', `${check}: while the call runs, its group must be open.`)
    for (const open of [false, true, false]) {
      await running.click()
      await expect(running, `${check}: a click on the group line must ${open ? 'open' : 'close'} it.`).toHaveAttribute('aria-expanded', String(open))
    }

    await chat.control.open('running')
    await atGate(chat, 'ended', check)
    await expect(stopButton(page), `${check} (setup): the turn must still run after the call ended.`).toBeVisible()
    const done = groupLine(page, 'Ran a command')
    await expectExpanded(done, false, '"Ran a command"', `${check}: the user left the group closed, so it must stay closed when the call ends, while the turn runs.`)

    await chat.control.open('ended')
    await expectTurnEnd(page, check)
    await expectExpanded(done, false, '"Ran a command"', `${check}: the user left the group closed, so it must stay closed after the turn.`)
  })
})
