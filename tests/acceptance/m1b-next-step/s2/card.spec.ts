// P11 and P12 of milestone m1b-next-step, story S2: images and the next-step card of S1, on the
// built app. Spec: `docs/milestones/m1b-next-step/stories/s2-image-paste.md`, "Checks" and "The
// composer with images"; S1 spec, "Keys" and "How a card closes".
//
// P11: an open next-step card (S1), one thumbnail, no text; Ctrl+Enter. The image is sent as a
//      message. The card closes as `replaced`.
// P12: an open next-step card, one thumbnail; a click on a card button. The label is sent without the
//      image. The thumbnail stays.
//
// The scenario `image-next-step` advertises the capabilities of the card and `promptCapabilities.image`.
// `fixture.ts` describes the UI contract and the paste. No test sleeps.
import {
  ASK,
  blocksOf,
  buttonOf,
  CLOSING,
  expect,
  expectClosedCard,
  expectInTranscript,
  expectOpenCard,
  expectPrompts,
  expectSent,
  expectThumbnails,
  FIRST,
  imageBlock,
  openCards,
  paste,
  pngFile,
  promptField,
  REASON,
  RECAP,
  RED,
  SECOND,
  settle,
  startRunning,
  test
} from './fixture'

test.describe('P11 and P12: images and the next-step card', () => {
  test('P11: with an open card, one thumbnail and no text, Ctrl+Enter sends the image as a message, and the card closes with "Not answered: you sent another message."', async ({
    chat
  }) => {
    const check = 'P11'
    const page = await startRunning(chat, 'image-next-step', check)
    await expectInTranscript(page, CLOSING, `${check}: the closing message "${CLOSING}" of Claude does not show.`)
    await expectOpenCard(page, openCards(page), { recap: RECAP, ask: ASK, labels: [FIRST, SECOND] }, check)

    const field = promptField(page)
    await field.fill('')
    await paste(page, [pngFile(RED)])
    await expectThumbnails(page, 1, `${check}: the paste of one PNG file must add one thumbnail to the reply composer.`)
    await chat.control.scenario('image-steps', { nextStep: true, prompt: [{ do: 'say', text: 'Seen.' }] })
    await field.focus()
    await page.keyboard.press('Control+Enter')

    const sent = await expectPrompts(chat, 2, `${check}: Ctrl+Enter with an image and no text sent no message to the agent.`)
    expect(blocksOf(sent), `${check}: Ctrl+Enter must send the image as the message (one image block), not the label of the card.`).toEqual([imageBlock(RED)])
    await expectClosedCard(page, ASK, REASON.replaced, check)
    await expect(openCards(page), `${check}: after the image message, no card may stay open.`).toHaveCount(0)
    await expectInTranscript(page, 'Seen.', `${check}: the reply to the image message does not show.`)
  })

  test('P12: with an open card and one thumbnail, a click on a card button sends the label without the image, and the thumbnail stays', async ({ chat }) => {
    const check = 'P12'
    const page = await startRunning(chat, 'image-next-step', check)
    await expectInTranscript(page, CLOSING, `${check}: the closing message "${CLOSING}" of Claude does not show.`)
    const card = openCards(page)
    await expectOpenCard(page, card, { recap: RECAP, ask: ASK, labels: [FIRST, SECOND] }, check)

    await paste(page, [pngFile(RED)])
    await expectThumbnails(page, 1, `${check}: the paste of one PNG file must add one thumbnail to the reply composer.`)
    await chat.control.scenario('image-steps', { nextStep: true, prompt: [{ do: 'say', text: 'Committed.' }] })
    await buttonOf(card, FIRST).click()

    await expectSent(chat, 2, FIRST, check)
    await expectClosedCard(page, ASK, FIRST, check)
    await expectInTranscript(page, 'Committed.', `${check}: the reply to the label does not show.`)
    await settle(page)
    await expectThumbnails(page, 1, `${check}: the thumbnail must stay in the composer after a click on a card button.`)
  })
})
