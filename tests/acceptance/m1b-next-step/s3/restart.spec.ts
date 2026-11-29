// T7 and T13 (its acceptance part) of milestone m1b-next-step, story S3: the groups after a restart.
// Spec: `docs/milestones/m1b-next-step/stories/s3-tool-groups.md`, "Checks".
//
// T7: T1; Aether restarts. The group line "Ran 2 commands" shows, closed. Opening it and a row shows
//     the saved description and output.
// T13: tool entries without a description and an output. When the session opens, the group shows,
//      and the rows have no chevron. The entries come from tool calls with no `rawInput`, no content
//      and no `_meta`: Aether saves them without the two new fields, in the shape of today's entries.
//      The unit part (the entry schema reads an old row) belongs to the builder.
//
// `fixture.ts` describes the UI contract. No test sleeps.
import {
  chevronOf,
  CLOSING,
  expect,
  expectDetails,
  expectExpanded,
  expectRow,
  expectRowsExist,
  expectTurnEnd,
  groupLine,
  PRINT,
  restartAndOpen,
  row,
  run,
  say,
  settle,
  startWith,
  STATUS,
  STDOUT,
  test,
  textIn,
  TITLE,
  update
} from './fixture'

test.describe('T7 and T13: the groups after a restart', () => {
  test('T7: after a restart, the group line "Ran 2 commands" shows closed; opening it and a row shows the saved description and output', async ({ chat }) => {
    const check = 'T7'
    const page = await startWith(chat, [...run(PRINT), ...run(STATUS), say(CLOSING)], check)
    await expectTurnEnd(page, check)
    await expectRowsExist(page, [PRINT.title, STATUS.title], check)

    const after = await restartAndOpen(chat, TITLE, check)
    await expect(textIn(after, CLOSING), `${check} (setup): after the restart, the closing message "${CLOSING}" does not show.`).toBeVisible()
    await expectRowsExist(after, [PRINT.title, STATUS.title], check)

    const line = groupLine(after, 'Ran 2 commands')
    await expectExpanded(line, false, '"Ran 2 commands"', `${check}: after a restart, the group of the two commands must show as one closed line "Ran 2 commands".`)
    await line.click()
    await expect(line, `${check}: after a click, the group line must be open.`).toHaveAttribute('aria-expanded', 'true')
    await expectRow(after, PRINT.title, PRINT.description!, 'Completed', `${check}: after a restart, the saved description`)
    await expectRow(after, STATUS.title, STATUS.description!, 'Completed', `${check}: after a restart, the saved description`)
    await expectDetails(after, PRINT, STDOUT.print, `${check}: after a restart, the saved output`)
    await expectDetails(after, STATUS, STDOUT.status, `${check}: after a restart, the saved output`)
  })

  test('T13: tool entries without a description and an output show in a group after a restart, and their rows have no chevron', async ({ chat }) => {
    const check = 'T13'
    const plain = (id: string, title: string, kind: string) => [
      update({ sessionUpdate: 'tool_call', toolCallId: id, title, kind, status: 'pending' }),
      update({ sessionUpdate: 'tool_call_update', toolCallId: id, status: 'completed' })
    ]
    const calls = [
      { id: 'read-1', title: 'Read notes.txt', kind: 'read' },
      { id: 'bash-1', title: 'git status', kind: 'execute' }
    ]
    const page = await startWith(chat, [...calls.flatMap((call) => plain(call.id, call.title, call.kind)), say(CLOSING)], check)
    await expectTurnEnd(page, check)

    const after = await restartAndOpen(chat, TITLE, check)
    await expect(textIn(after, CLOSING), `${check} (setup): after the restart, the closing message "${CLOSING}" does not show.`).toBeVisible()
    await expectRowsExist(
      after,
      calls.map((call) => call.title),
      check
    )

    const line = groupLine(after, 'Read a file, ran a command')
    await expectExpanded(line, false, '"Read a file, ran a command"', `${check}: after a restart, the calls without description and output must show as one closed group line "Read a file, ran a command".`)
    await line.click()
    await expect(line, `${check}: after a click, the group line must be open.`).toHaveAttribute('aria-expanded', 'true')
    for (const call of calls) {
      const shown = await expectRow(after, call.title, call.title, 'Completed', `${check}: a call without a description shows its title as the label`)
      await expect(chevronOf(shown), `${check}: the row "${call.title}" has no description and no output, so it must have no chevron.`).toHaveCount(0)
      await shown.click()
      await settle(after)
      await expect(textIn(after, call.title).filter({ visible: true }), `${check}: a click on the row "${call.title}" must open no details (the title shows once, as the label).`).toHaveCount(1)
    }
    await expect(row(after, 'Read notes.txt'), `${check}: the rows must stay shown in the open group.`).toBeVisible()
  })
})
