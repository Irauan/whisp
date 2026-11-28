// T1, T2, T3, T4, T6 and T19 of milestone m1b-next-step, story S3: the tool groups, on the built app.
// Spec: `docs/milestones/m1b-next-step/stories/s3-tool-groups.md`, "Checks".
//
// T1: the agent runs two `execute` calls in a row, both completed, then writes "Done.". When the turn
//     ends: one closed group line "Ran 2 commands" above "Done.". No call row is visible.
// T2: T1; a click on the group line. Two rows with their labels and "Completed". The line has
//     `aria-expanded="true"`.
// T3: an `execute` call with `rawInput.description` "Print probe string", the title "echo hello-probe"
//     and the output "```console\nhello-probe\n```". The group is open; a click on the row. The row
//     label is "Print probe string". The details show "echo hello-probe" and "hello-probe", without
//     the fence.
// T4: a `read`, an `execute` and a `search` call, the `execute` call failed. When the turn ends, the
//     line is "Read a file, ran a command, searched once (1 failed)".
// T6: two calls, a permission card between them. While the cards show: two groups, and tool A, card
//     A, tool B, card B, in this order (m1 S5-3 order).
// T19: the calls of the turn arrive already `completed` while the turn runs. The group is open, and
//     each row shows.
//
// `fixture.ts` describes the UI contract. No test sleeps.
import {
  answers,
  ask,
  atGate,
  buttonIn,
  CLOSING,
  expect,
  expectAbove,
  expectDetails,
  expectExpanded,
  expectInTranscript,
  expectReady,
  expectRow,
  expectRowsExist,
  expectRowsHidden,
  expectTurnEnd,
  gate,
  groupLine,
  openDecision,
  PRINT,
  row,
  run,
  runningLine,
  say,
  startWith,
  STATUS,
  STDOUT,
  test,
  textIn,
  toolCall,
  topOf,
  transcript,
  update,
  type Call
} from './fixture'

test.describe('T1, T2, T3, T4, T6 and T19: the tool groups', () => {
  test('T1: two completed execute calls in a row, then "Done.": when the turn ends, one closed group line "Ran 2 commands" shows above "Done.", and no call row is visible', async ({
    chat
  }) => {
    const check = 'T1'
    const page = await startWith(chat, [...run(PRINT), ...run(STATUS), say(CLOSING)], check)
    await expectTurnEnd(page, check)
    await expectRowsExist(page, [PRINT.title, STATUS.title], check)

    const line = groupLine(page, 'Ran 2 commands')
    await expectExpanded(line, false, '"Ran 2 commands"', `${check}: after the turn, the group of the two commands must be one closed line "Ran 2 commands" (aria-expanded="false").`)
    await expect(
      transcript(page).getByRole('button', { name: /^Ran (a|\d+) commands?$/ }),
      `${check}: the two calls in a row must make one group line, not more.`
    ).toHaveCount(1)
    await expectAbove(line, textIn(page, CLOSING), `${check}: the group line must show above "${CLOSING}".`)
    await expectRowsHidden(page, [PRINT.title, STATUS.title], check)
    for (const label of [PRINT.description!, STATUS.description!, PRINT.title, STATUS.title]) {
      await expect(textIn(page, label).filter({ visible: true }), `${check}: "${label}" of a call row must not be visible while the group is closed.`).toHaveCount(0)
    }
  })

  test('T2: a click on the closed group line "Ran 2 commands" opens it: aria-expanded="true", two rows with their labels and "Completed"; Enter and Space close and open it', async ({
    chat
  }) => {
    const check = 'T2'
    const page = await startWith(chat, [...run(PRINT), ...run(STATUS), say(CLOSING)], check)
    await expectTurnEnd(page, check)
    await expectRowsExist(page, [PRINT.title, STATUS.title], check)

    const line = groupLine(page, 'Ran 2 commands')
    await expectExpanded(line, false, '"Ran 2 commands"', `${check}: after the turn, the group line "Ran 2 commands" must be closed.`)
    await line.click()
    await expect(line, `${check}: after a click, the group line must have aria-expanded="true".`).toHaveAttribute('aria-expanded', 'true')
    const first = await expectRow(page, PRINT.title, PRINT.description!, 'Completed', check)
    const second = await expectRow(page, STATUS.title, STATUS.description!, 'Completed', check)
    await expectAbove(line, first, `${check}: the rows must show under the group line.`)
    await expectAbove(first, second, `${check}: the rows must show in the order of the calls.`)
    // The m1 lookup of a row (`toolCall`: a group whose name holds the title) finds only the row, never the line or the wrapper.
    for (const title of [PRINT.title, STATUS.title]) {
      await expect(
        toolCall(page, title),
        `${check}: a group named with "${title}" must be only its row (the line is a button, and the wrapper has no role and no name).`
      ).toHaveCount(1)
    }

    // Enter and Space on the line.
    await line.focus()
    await page.keyboard.press('Enter')
    await expect(line, `${check}: Enter on the open group line must close it.`).toHaveAttribute('aria-expanded', 'false')
    await expect(row(page, PRINT.title), `${check}: the rows of a closed group must not be in the accessibility tree.`).toHaveCount(0)
    await page.keyboard.press('Space')
    await expect(line, `${check}: Space on the closed group line must open it.`).toHaveAttribute('aria-expanded', 'true')
    await expect(row(page, PRINT.title), `${check}: the rows must show again when the group opens.`).toBeVisible()
  })

  test('T3: the row of a call with a description shows the description as its label; a click on it shows the command "echo hello-probe" and the output "hello-probe", in monospace, without the fence', async ({
    chat
  }) => {
    const check = 'T3'
    const page = await startWith(chat, [...run(PRINT), say(CLOSING)], check)
    await expectTurnEnd(page, check)
    await expectRowsExist(page, [PRINT.title], check)

    const line = groupLine(page, 'Ran a command')
    await expectExpanded(line, false, '"Ran a command"', `${check}: after the turn, the group of one command must be a closed line "Ran a command".`)
    await line.click()
    await expect(line, `${check}: after a click, the group line must be open.`).toHaveAttribute('aria-expanded', 'true')
    await expectRow(page, PRINT.title, PRINT.description!, 'Completed', check)
    await expect(textIn(page, PRINT.title).filter({ visible: true }), `${check}: the label of the row is the description "${PRINT.description}", so the title must not show before the details open.`).toHaveCount(0)
    await expect(textIn(page, STDOUT.print).filter({ visible: true }), `${check}: the output must not show before the details open.`).toHaveCount(0)

    await expectDetails(page, PRINT, STDOUT.print, check)
  })

  test('T4: a read, a failed execute and a search call: when the turn ends, the line is "Read a file, ran a command, searched once (1 failed)"', async ({ chat }) => {
    const check = 'T4'
    const read: Call = { id: 'read-1', toolName: 'Read', kind: 'read', general: 'Read File', title: 'Read notes.txt', output: '```\nalpha\nbeta\n```' }
    const lint: Call = {
      id: 'bash-1',
      toolName: 'Bash',
      kind: 'execute',
      general: 'Terminal',
      title: 'npm run lint',
      description: 'Run the linter',
      output: "```console\nsrc/app.ts:12 'value' is never used.\n```",
      status: 'failed'
    }
    const grep: Call = { id: 'grep-1', toolName: 'Grep', kind: 'search', general: 'grep', title: 'grep "beta"', output: 'notes.txt' }
    const page = await startWith(chat, [...run(read), ...run(lint), ...run(grep), say(CLOSING)], check)
    await expectTurnEnd(page, check)
    await expectRowsExist(page, [read.title, lint.title, grep.title], check)

    const summary = 'Read a file, ran a command, searched once (1 failed)'
    await expectExpanded(groupLine(page, summary), false, `"${summary}"`, `${check}: after the turn, the group must be one closed line "${summary}".`)
  })

  test('T6: two calls with a permission card between them make two groups, in the order tool A, card A, tool B, card B', async ({ chat }) => {
    const check = 'T6'
    const runTests = { id: 'run-tests', title: 'npm test', kind: 'execute' }
    const readLog = { id: 'read-log', title: 'Read last-run.txt', kind: 'read' }
    const page = await startWith(chat, [ask(runTests, readLog), answers, say(CLOSING)], check)
    const [cardA, cardB] = [openDecision(page, runTests.title), openDecision(page, readLog.title)]
    await expect(cardA, `${check} (setup): the permission card of "${runTests.title}" does not show.`).toHaveCount(1)
    await expect(cardB, `${check} (setup): the permission card of "${readLog.title}" does not show.`).toHaveCount(1)
    await expectRowsExist(page, [runTests.title, readLog.title], check)

    // While the cards wait, the turn runs: both calls run, and each group is open.
    const [lineA, lineB] = [runningLine(page, 'Running a command'), runningLine(page, 'Reading a file')]
    await expectExpanded(lineA, true, 'that starts with "Running a command"', `${check}: the call "${runTests.title}" must be its own open group "Running a command…" while its card waits.`)
    await expectExpanded(lineB, true, 'that starts with "Reading a file"', `${check}: the call "${readLog.title}" must be its own open group "Reading a file…" while its card waits.`)
    await expect(runningLine(page, 'Running 2 tools'), `${check}: the card between the calls must end the group, so no line "Running 2 tools" may show.`).toHaveCount(0)
    const [rowA, rowB] = [row(page, runTests.title), row(page, readLog.title)]
    await expect(rowA, `${check}: the row "${runTests.title}" must show in its open group.`).toBeVisible()
    await expect(rowB, `${check}: the row "${readLog.title}" must show in its open group.`).toBeVisible()

    const places = [
      ['group line A', await topOf(lineA, `${check}: the group line A`)],
      ['tool A', await topOf(rowA, `${check}: the row "${runTests.title}"`)],
      ['card A', await topOf(cardA, `${check}: the card of "${runTests.title}"`)],
      ['group line B', await topOf(lineB, `${check}: the group line B`)],
      ['tool B', await topOf(rowB, `${check}: the row "${readLog.title}"`)],
      ['card B', await topOf(cardB, `${check}: the card of "${readLog.title}"`)]
    ] as const
    const order = [...places].sort((a, b) => a[1] - b[1]).map(([name]) => name)
    expect(order, `${check}: the log must read: group line A, tool A, card A, group line B, tool B, card B.`).toEqual(places.map(([name]) => name))

    await buttonIn(cardA, 'Allow').click()
    await buttonIn(cardB, 'Allow').click()
    await expectInTranscript(page, CLOSING, `${check}: the turn does not go on after both answers.`)
    await expectReady(page, check)
  })

  test('T19: calls that arrive already completed while the turn runs show in an open group, each row with "Completed"; the group closes when the turn ends', async ({
    chat
  }) => {
    const check = 'T19'
    const done = (id: string, title: string) =>
      update({ sessionUpdate: 'tool_call', toolCallId: id, title, kind: 'read', status: 'completed', _meta: { claudeCode: { toolName: 'Read' } } })
    const page = await startWith(chat, [done('read-1', 'Read notes.txt'), done('read-2', 'Read todo.txt'), gate('hold'), say(CLOSING)], check)
    await atGate(chat, 'hold', check)
    await expectRowsExist(page, ['Read notes.txt', 'Read todo.txt'], check)

    const line = groupLine(page, 'Read 2 files')
    await expectExpanded(line, true, '"Read 2 files"', `${check}: while the turn runs, the group "Read 2 files" must be open, also when all its calls are done.`)
    await expectRow(page, 'Read notes.txt', 'Read notes.txt', 'Completed', check)
    await expectRow(page, 'Read todo.txt', 'Read todo.txt', 'Completed', check)

    await chat.control.open('hold')
    await expectTurnEnd(page, check)
    await expect(line, `${check}: when the turn ends, the group must close by itself.`).toHaveAttribute('aria-expanded', 'false')
  })
})
