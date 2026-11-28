// P2, P7, P8, P9, P20 and P22 of milestone m1b-next-step, story S2: a message with images, on the
// built app. Spec: `docs/milestones/m1b-next-step/stories/s2-image-paste.md`, "Checks", "Send",
// "Image-only message", "Checks in the main process", "In the transcript" and "Restart, resume, delete".
//
// P2:  P1; the user types "What is this?" and sends. The agent gets a prompt with the text block and
//      one `image` block with the bytes and `image/png`. The `user` entry shows the thumbnail above
//      the text.
// P7:  one thumbnail and no text, reply composer; Send. The prompt has only the `image` block. The
//      `user` entry shows only the thumbnail.
// P8:  one thumbnail and no text, composer of a new session. Send is disabled.
// P9:  P2; Aether restarts. The `user` entry shows the thumbnail. A click opens the dialog "Image 1";
//      Escape closes it.
// P20: one thumbnail; the main process refuses the bytes (a file that says PNG and has other bytes);
//      Send. The line "Image 1 is not a valid PNG, JPEG, GIF or WebP image." The composer keeps
//      everything.
// P22: the composer of a new session, "Look" and one thumbnail; Send. The session window opens. The
//      `user` entry shows the thumbnail and "Look". The agent gets the text and the image.
//
// `fixture.ts` describes the UI contract and the paste. No test sleeps.
import {
  blocksOf,
  DRAFT_IN_REPO_A,
  entryTextOf,
  expect,
  expectAbove,
  expectInTranscript,
  expectPicture,
  expectPrompts,
  expectThumbnails,
  FIRST_REPLY,
  imageBlock,
  imageDialog,
  line,
  LINE,
  main,
  openNewSession,
  paste,
  pngFile,
  prompts,
  promptField,
  RED,
  restartAndOpen,
  sendButton,
  sentImage,
  SESSION,
  settle,
  startImported,
  startRunning,
  startSession,
  test,
  transcript,
  writeOldProfile,
  type ChatApp
} from './fixture'

const QUESTION = 'What is this?'
const ANSWER = 'A red square.'

/** P1 and P2: pastes one PNG into the reply composer of a running session and sends it with `QUESTION`. */
async function sendQuestionWithImage(chat: ChatApp, check: string) {
  const page = await startRunning(chat, 'image', check)
  await paste(page, [pngFile(RED)])
  await expectThumbnails(page, 1, `${check}: the paste of one PNG file must add one thumbnail to the reply composer.`)
  await chat.control.scenario('image', { chunks: [ANSWER] })
  await promptField(page).fill(QUESTION)
  await expect(sendButton(page), `${check}: "Send" must be enabled with text and an image.`).toBeEnabled()
  await sendButton(page).click()
  const sent = await expectPrompts(chat, 2, `${check}: Aether sent no message with the image to the agent (a second session/prompt).`)
  await expectInTranscript(page, ANSWER, `${check}: the reply to the message with the image does not show.`)
  return { page, sent }
}

test.describe('P2, P7, P8, P9, P20 and P22: a message with images', () => {
  test('P2: the message "What is this?" with one PNG reaches the agent as a text block and one image block, and the user entry shows the thumbnail above the text', async ({
    chat
  }) => {
    const check = 'P2'
    const { page, sent } = await sendQuestionWithImage(chat, check)

    expect(blocksOf(sent), `${check}: the prompt must be the text block "${QUESTION}", then one image block with the bytes of the PNG and image/png.`).toEqual([
      { type: 'text', text: QUESTION },
      imageBlock(RED)
    ])
    const thumbnail = sentImage(page, 1)
    await expect(thumbnail, `${check}: the user entry shows no thumbnail "Image 1" in the transcript.`).toBeVisible()
    await expectPicture(thumbnail, RED, `${check}: the thumbnail of the user entry must show the sent picture.`)
    const text = transcript(page).getByText(QUESTION, { exact: true })
    await expect(text, `${check}: the user entry does not show its text "${QUESTION}".`).toBeVisible()
    await expectAbove(thumbnail, text, `${check}: the thumbnail must show above the text of the user entry.`)
    await expectAbove(transcript(page).getByText(FIRST_REPLY, { exact: true }), thumbnail, `${check}: the thumbnail must belong to the new user entry, under the first reply.`)
  })

  test('P7: one thumbnail and no text in the reply composer: Send sends only the image block, and the user entry shows only the thumbnail', async ({ chat }) => {
    const check = 'P7'
    const page = await startRunning(chat, 'image', check)
    await paste(page, [pngFile(RED)])
    await expectThumbnails(page, 1, `${check}: the paste of one PNG file must add one thumbnail to the reply composer.`)
    await expect(promptField(page), `${check}: the text field must stay empty.`).toHaveValue('')

    await chat.control.scenario('image', { chunks: [ANSWER] })
    await expect(sendButton(page), `${check}: "Send" of the reply composer must be enabled with an image and no text.`).toBeEnabled()
    await sendButton(page).click()

    const sent = await expectPrompts(chat, 2, `${check}: Aether sent no image-only message to the agent.`)
    expect(blocksOf(sent), `${check}: the prompt must be only the image block, with no text block.`).toEqual([imageBlock(RED)])
    const thumbnail = sentImage(page, 1)
    await expect(thumbnail, `${check}: the user entry shows no thumbnail "Image 1" in the transcript.`).toBeVisible()
    await expectPicture(thumbnail, RED, `${check}: the thumbnail of the user entry must show the sent picture.`)
    await expectInTranscript(page, ANSWER, `${check}: the reply to the image-only message does not show.`)
    expect(await entryTextOf(thumbnail), `${check}: the user entry must show only the thumbnail, with no text.`).toBe('')
  })

  test('P8: one thumbnail and no text in the composer of a new session: "Start session" is disabled', async ({ chat }) => {
    const check = 'P8'
    await chat.control.scenario('image')
    await writeOldProfile(chat, [DRAFT_IN_REPO_A])
    const page = await startImported(chat)
    await openNewSession(page)
    await promptField(page).fill('')

    await paste(page, [pngFile(RED)])

    await expectThumbnails(page, 1, `${check}: the paste of one PNG file must add one thumbnail to the composer of a new session.`)
    const start = main(page).getByRole('button', { name: 'Start session', exact: true })
    await expect(start, `${check}: "Start session" must be disabled with an image and no text.`).toBeDisabled()
    await settle(page)
    expect(prompts(chat), `${check}: nothing may reach the agent.`).toEqual([])
  })

  test('P9: after a restart of Aether the user entry shows its thumbnail; a click opens the dialog "Image 1", and Escape closes it', async ({ chat }) => {
    const check = 'P9'
    await sendQuestionWithImage(chat, check)

    const page = await restartAndOpen(chat, SESSION, check)
    const thumbnail = sentImage(page, 1)
    await expect(thumbnail, `${check}: after a restart, the user entry shows no thumbnail "Image 1".`).toBeVisible()
    await expectPicture(thumbnail, RED, `${check}: after a restart, the thumbnail must show the saved picture.`)
    await expectAbove(thumbnail, transcript(page).getByText(QUESTION, { exact: true }), `${check}: after a restart, the thumbnail must show above the text.`)

    await thumbnail.click()
    const dialog = imageDialog(page, 1)
    await expect(dialog, `${check}: a click on the thumbnail must open a dialog named "Image 1".`).toBeVisible()
    await expectPicture(dialog.getByRole('img').or(dialog.locator('img')).first(), RED, `${check}: the dialog must show the image.`)
    await expect(dialog.getByRole('button', { name: 'Close', exact: true }), `${check}: the dialog must have a button "Close".`).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog, `${check}: Escape must close the dialog "Image 1".`).toHaveCount(0)
  })

  test('P20: a file that says PNG and has other bytes: Send shows "Image 1 is not a valid PNG, JPEG, GIF or WebP image." and the composer keeps the text and the thumbnail', async ({
    chat
  }) => {
    const check = 'P20'
    const page = await startRunning(chat, 'image', check)
    const text = 'Check this screenshot'
    await promptField(page).fill(text)
    await paste(page, [{ name: 'image.png', type: 'image/png', data: Buffer.from('These bytes are no image.').toString('base64') }])
    await expectThumbnails(page, 1, `${check}: the paste of a file of the type image/png must add one thumbnail.`)

    await sendButton(page).click()

    const refused = LINE.invalid(1)
    await expect(line(page, refused), `${check}: the send must show the line "${refused}".`).toBeVisible()
    await expect(promptField(page), `${check}: the composer must keep the text after the refused send.`).toHaveValue(text)
    await expectThumbnails(page, 1, `${check}: the composer must keep the thumbnail after the refused send.`)
    await settle(page)
    expect(prompts(chat), `${check}: the refused send must not reach the agent.`).toHaveLength(1)
    await expect(transcript(page).getByText(text, { exact: true }), `${check}: the refused send must add no user entry.`).toHaveCount(0)
  })

  test('P22: "Look" and one thumbnail in the composer of a new session: the session window opens, the user entry shows the thumbnail and "Look", and the agent gets the text and the image', async ({
    chat
  }) => {
    const check = 'P22'
    await chat.control.scenario('image', { chunks: [ANSWER] })
    await writeOldProfile(chat, [DRAFT_IN_REPO_A])
    const page = await startImported(chat)
    await openNewSession(page)
    await promptField(page).fill('Look')
    await paste(page, [pngFile(RED)])
    await expectThumbnails(page, 1, `${check}: the paste of one PNG file must add one thumbnail to the composer of a new session.`)

    await startSession(page, 'Look', check)

    const sent = await expectPrompts(chat, 1, `${check}: the new session sent no first message to the agent.`)
    expect(blocksOf(sent), `${check}: the first message must be the text block "Look", then the image block.`).toEqual([{ type: 'text', text: 'Look' }, imageBlock(RED)])
    const thumbnail = sentImage(page, 1)
    await expect(thumbnail, `${check}: the user entry of the new session shows no thumbnail "Image 1".`).toBeVisible()
    await expectPicture(thumbnail, RED, `${check}: the thumbnail of the user entry must show the sent picture.`)
    const look = transcript(page).getByText('Look', { exact: true })
    await expect(look, `${check}: the user entry does not show "Look".`).toBeVisible()
    await expectAbove(thumbnail, look, `${check}: the thumbnail must show above "Look".`)
    await expectInTranscript(page, ANSWER, `${check}: the reply of the new session does not show.`)
  })
})
