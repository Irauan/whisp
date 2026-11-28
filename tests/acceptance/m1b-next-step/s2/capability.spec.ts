// P10a and P10b of milestone m1b-next-step, story S2: an agent without `promptCapabilities.image`,
// on the built app. Spec: `docs/milestones/m1b-next-step/stories/s2-image-paste.md`, "Checks" and
// "Send". Both use a scenario of today, which advertises no `promptCapabilities` (the default
// capabilities of the simulated agent).
//
// P10a: a running session of an agent without `promptCapabilities.image`, one thumbnail; Send. The
//       line "This agent does not accept images." No `user` entry. The composer keeps the text and
//       the thumbnail.
// P10b: a draft session of an agent without `promptCapabilities.image` (no process), with a file
//       attachment, one thumbnail and "Hi"; Send. The `user` entry shows the thumbnail and "Hi". The
//       agent gets one `session/prompt` with the text "Hi" and the link of the attachment, and no
//       `image` block. The notice "This agent does not accept images. The images were not sent."
//
// `fixture.ts` describes the UI contract and the paste. No test sleeps.
import {
  blocksOf,
  expect,
  expectAbove,
  expectInTranscript,
  expectPicture,
  expectPrompts,
  expectThumbnails,
  line,
  LINE,
  NOT_SENT,
  openSession,
  paste,
  pathOfUri,
  pngFile,
  prompts,
  promptField,
  RED,
  samePath,
  sendButton,
  sentImage,
  settle,
  startImported,
  startRunning,
  test,
  transcript,
  writeDraftWithFile
} from './fixture'

test.describe('P10a and P10b: an agent without the image capability', () => {
  test('P10a: a live agent without promptCapabilities.image: Send shows "This agent does not accept images.", adds no user entry, and the composer keeps the text and the thumbnail', async ({
    chat
  }) => {
    const check = 'P10a'
    // The scenario `text` of today: no promptCapabilities.
    const page = await startRunning(chat, 'text', check)
    const text = 'What is this?'
    await promptField(page).fill(text)
    await paste(page, [pngFile(RED)])
    await expectThumbnails(page, 1, `${check}: the paste of one PNG file must add one thumbnail to the reply composer.`)

    await sendButton(page).click()

    await expect(line(page, LINE.unsupported), `${check}: the send must show the line "${LINE.unsupported}".`).toBeVisible()
    await expect(promptField(page), `${check}: the composer must keep the text after the refused send.`).toHaveValue(text)
    await expectThumbnails(page, 1, `${check}: the composer must keep the thumbnail after the refused send.`)
    await settle(page)
    expect(prompts(chat), `${check}: the refused send must not reach the agent.`).toHaveLength(1)
    await expect(transcript(page).getByText(text, { exact: true }), `${check}: the refused send must add no user entry.`).toHaveCount(0)
  })

  test('P10b: the first message of a draft with a file attachment, an image and "Hi", to an agent without promptCapabilities.image: the user entry keeps the image, the agent gets "Hi" and the link without the image, and the notice says the images were not sent', async ({
    chat
  }) => {
    const check = 'P10b'
    const draft = 'Read the notes'
    // The scenario `text` of today: no promptCapabilities.
    await chat.control.scenario('text', { chunks: ['Read.'] })
    const file = await writeDraftWithFile(chat, draft)
    const page = await startImported(chat)
    await openSession(page, draft, check)
    await promptField(page).fill('Hi')
    await paste(page, [pngFile(RED)])
    await expectThumbnails(page, 1, `${check}: the paste of one PNG file must add one thumbnail to the reply composer of the draft.`)

    await expect(sendButton(page), `${check}: "Send" of the draft must be enabled.`).toBeEnabled()
    await sendButton(page).click()

    const sent = await expectPrompts(chat, 1, `${check}: the first message of the draft did not reach the agent (a session/prompt).`)
    const blocks = blocksOf(sent)
    expect(
      blocks.filter((block) => block.type === 'image'),
      `${check}: the prompt to an agent without promptCapabilities.image must have no image block.`
    ).toEqual([])
    expect(
      blocks.filter((block) => block.type === 'text').map((block) => block.text),
      `${check}: the prompt must have the text "Hi".`
    ).toEqual(['Hi'])
    expect(
      blocks.some((block) => block.type === 'resource_link' && samePath(pathOfUri(block.uri), file)),
      `${check}: the prompt must keep the link (resource_link) of the attachment notes.txt.`
    ).toBe(true)
    await expectInTranscript(page, NOT_SENT, `${check}: the transcript must show the notice "${NOT_SENT}".`)

    const thumbnail = sentImage(page, 1)
    await expect(thumbnail, `${check}: the user entry must keep its thumbnail "Image 1".`).toBeVisible()
    await expectPicture(thumbnail, RED, `${check}: the thumbnail of the user entry must show the saved picture.`)
    const hi = transcript(page).getByText('Hi', { exact: true })
    await expect(hi, `${check}: the user entry does not show "Hi".`).toBeVisible()
    await expectAbove(thumbnail, hi, `${check}: the thumbnail must show above "Hi".`)
    await settle(page)
    expect(prompts(chat), `${check}: the agent must get exactly one session/prompt.`).toHaveLength(1)
  })
})
