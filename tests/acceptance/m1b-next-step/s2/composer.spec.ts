// P1, P3, P4, P5, P6, P19 and P24 of milestone m1b-next-step, story S2: the paste into the reply
// composer, on the built app. Spec: `docs/milestones/m1b-next-step/stories/s2-image-paste.md`,
// "Checks", "Paste rules" and "The composer with images".
//
// P1:  a running session, empty reply composer; a paste event with one PNG file and no text. One
//      thumbnail shows in the composer. The text is unchanged.
// P3:  a paste event with plain text and a PNG file. No thumbnail. The handler does not prevent the
//      default (`defaultPrevented` is false), so the browser pastes the text.
// P4:  a paste event with one SVG file. No thumbnail. The line "Aether can add only PNG, JPEG, GIF
//      and WebP images."
// P5:  9 thumbnails; a paste with 2 PNG files. 10 thumbnails. The line "A message can have at most
//      10 images."
// P6:  two thumbnails; a click on "Remove image 1". One thumbnail, the second image.
// P19: a paste of a PNG of 10,485,761 bytes. No thumbnail. The line "image.png is larger than 10 MB."
// P24: an error line under the box; the next paste, a send, or a click on its ×. The line goes away.
//
// `fixture.ts` describes the UI contract and the paste. No test sleeps.
import {
  blocksOf,
  composerImage,
  expect,
  expectAbove,
  expectPicture,
  expectPrompts,
  expectThumbnails,
  GREEN,
  imageBlock,
  line,
  LINE,
  lineClose,
  MB,
  paste,
  pngFile,
  promptField,
  RED,
  removeButton,
  send,
  settle,
  startRunning,
  SVG_FILE,
  test
} from './fixture'

test.describe('P1, P3, P4, P5, P6, P19 and P24: the paste into the reply composer', () => {
  test('P1: a paste with one PNG file and no text adds one thumbnail above the text; the text does not change', async ({ chat }) => {
    const check = 'P1'
    const page = await startRunning(chat, 'image', check)
    const field = promptField(page)
    await expect(field, `${check}: the reply composer must start empty.`).toHaveValue('')

    const prevented = await paste(page, [pngFile(RED)])

    await expectThumbnails(page, 1, `${check}: the paste of one PNG file must add one thumbnail (a button "Remove image 1") to the reply composer.`)
    await expect(composerImage(page, 1), `${check}: the thumbnail must be an image named "Image 1" in the composer.`).toBeVisible()
    await expectPicture(composerImage(page, 1), RED, `${check}: the thumbnail must show the pasted picture (an img with a data: URL of its bytes).`)
    await expectAbove(composerImage(page, 1), field, `${check}: the thumbnail must show above the text field, inside the box.`)
    expect(prevented, `${check}: an image paste must prevent the default paste.`).toBe(true)
    await expect(field, `${check}: the paste of an image must not change the text.`).toHaveValue('')
  })

  test('P3: a paste with plain text and a PNG file adds no thumbnail and does not prevent the default, so the text pastes', async ({ chat }) => {
    const check = 'P3'
    const page = await startRunning(chat, 'image', check)

    const prevented = await paste(page, [pngFile(RED)], 'Copied text from a document')
    expect(prevented, `${check}: a paste with plain text must not prevent the default (defaultPrevented must be false).`).toBe(false)

    // The later fact: a paste of the image alone adds its thumbnail. So the first paste added none.
    const anchored = await paste(page, [pngFile(GREEN)])
    await expectThumbnails(page, 1, `${check}: a later paste of one PNG file alone must add exactly one thumbnail; the paste with text must add none.`)
    expect(anchored, `${check}: the later paste of an image alone must prevent the default.`).toBe(true)
    await settle(page)
    await expectThumbnails(page, 1, `${check}: the paste with plain text must add no thumbnail.`)
    await expectPicture(composerImage(page, 1), GREEN, `${check}: the one thumbnail must be the image of the later paste, not the one of the paste with text.`)
  })

  test('P4: a paste with one SVG file adds no thumbnail and shows "Aether can add only PNG, JPEG, GIF and WebP images." under the box', async ({ chat }) => {
    const check = 'P4'
    const page = await startRunning(chat, 'image', check)

    await paste(page, [SVG_FILE])

    await expect(line(page, LINE.types), `${check}: the paste of an SVG file must show the line "${LINE.types}".`).toBeVisible()
    await expectAbove(promptField(page), line(page, LINE.types), `${check}: the line must show under the composer box.`)
    await settle(page)
    await expectThumbnails(page, 0, `${check}: the paste of an SVG file must add no thumbnail.`)
  })

  test('P5: with 9 thumbnails, a paste with 2 PNG files gives 10 thumbnails and the line "A message can have at most 10 images."', async ({ chat }) => {
    const check = 'P5'
    const page = await startRunning(chat, 'image', check)

    await paste(page, Array.from({ length: 9 }, () => pngFile(RED)))
    await expectThumbnails(page, 9, `${check}: a paste of 9 PNG files must add 9 thumbnails.`)
    await expect(line(page, LINE.count), `${check}: 9 images are within the limit, so the line must not show yet.`).toHaveCount(0)

    await paste(page, [pngFile(GREEN), pngFile(GREEN)])

    await expect(line(page, LINE.count), `${check}: a paste past 10 images must show the line "${LINE.count}".`).toBeVisible()
    await settle(page)
    await expectThumbnails(page, 10, `${check}: a paste past the limit must add the images up to 10, and no more.`)
  })

  test('P6: with two thumbnails, a click on "Remove image 1" leaves one thumbnail, the second image', async ({ chat }) => {
    const check = 'P6'
    const page = await startRunning(chat, 'image', check)

    await paste(page, [pngFile(RED), pngFile(GREEN)])
    await expectThumbnails(page, 2, `${check}: a paste of two PNG files must add two thumbnails.`)

    await removeButton(page, 1).click()

    await expectThumbnails(page, 1, `${check}: a click on "Remove image 1" must leave one thumbnail.`)
    await expectPicture(composerImage(page, 1), GREEN, `${check}: the thumbnail that stays must show the second image.`)

    // The image that stays is the one that goes with the message.
    await chat.control.scenario('image', { chunks: ['Seen.'] })
    await send(page, 'Which one is left?', check)
    const sent = await expectPrompts(chat, 2, `${check}: Aether sent no message with the image that stays.`)
    const images = blocksOf(sent).filter((block) => block.type === 'image')
    expect(images, `${check}: the message must have one image block, the second image.`).toEqual([imageBlock(GREEN)])
  })

  test('P19: a paste of a PNG of 10,485,761 bytes adds no thumbnail and shows "image.png is larger than 10 MB."', async ({ chat }) => {
    const check = 'P19'
    const page = await startRunning(chat, 'image', check)

    await paste(page, [{ name: 'image.png', type: 'image/png', size: 10 * MB + 1 }])

    const text = LINE.tooLarge('image.png')
    await expect(line(page, text), `${check}: the paste of a PNG of 10,485,761 bytes must show the line "${text}".`).toBeVisible()
    await settle(page)
    await expectThumbnails(page, 0, `${check}: an image larger than 10 MB must not be added.`)
  })

  test('P24: the error line goes away at a click on its ×, at the next paste, and at the next send', async ({ chat }) => {
    const check = 'P24'
    const page = await startRunning(chat, 'image', check)

    // A click on its ×.
    await paste(page, [SVG_FILE])
    await expect(line(page, LINE.types), `${check}: the paste of an SVG file must show the line "${LINE.types}".`).toBeVisible()
    await expect(lineClose(page, LINE.types), `${check}: the line must have its × (a button "Close").`).toBeVisible()
    await lineClose(page, LINE.types).click()
    await expect(line(page, LINE.types), `${check}: a click on the × of the line must make the line go away.`).toHaveCount(0)

    // The next paste.
    await paste(page, [SVG_FILE])
    await expect(line(page, LINE.types), `${check}: a second SVG paste must show the line again.`).toBeVisible()
    await paste(page, [pngFile(RED)])
    await expectThumbnails(page, 1, `${check}: the next paste of a PNG file must add its thumbnail.`)
    await expect(line(page, LINE.types), `${check}: the next paste must make the line go away.`).toHaveCount(0)

    // The next send.
    await paste(page, [SVG_FILE])
    await expect(line(page, LINE.types), `${check}: a third SVG paste must show the line again.`).toBeVisible()
    await chat.control.scenario('image', { chunks: ['Seen.'] })
    await send(page, 'Look at this', check)
    await expectPrompts(chat, 2, `${check}: the send must reach the agent.`)
    await expect(line(page, LINE.types), `${check}: the next send must make the line go away.`).toHaveCount(0)
  })
})
