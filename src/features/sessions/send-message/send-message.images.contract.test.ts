import { describe, expect, it } from 'vitest'
import { MAX_IMAGE_BYTES, MAX_IMAGES, MAX_IMAGES_BYTES, sendMessage } from './send-message.contract'

// The contract cases of the images of a message (P14, story S2 of milestone m1b-next-step). MB is
// 1,048,576 bytes. The data of an image is base64, so a test builds the text of a given number of bytes.
const MB = 1_048_576
const png = (bytes = 8) => ({ mimeType: 'image/png', data: Buffer.alloc(bytes, 1).toString('base64') })
const parses = (input: unknown) => sendMessage.input.safeParse(input).success

describe('sessions.send-message: the images (P14)', () => {
  it('has the limits of the spec', () => {
    expect([MAX_IMAGES, MAX_IMAGE_BYTES, MAX_IMAGES_BYTES]).toEqual([10, 10 * MB, 20 * MB])
  })

  it('accepts one image with a text, an image with no text, and the four types', () => {
    expect(parses({ id: 's1', text: 'Look', images: [png()] })).toBe(true)
    expect(parses({ id: 's1', text: '', images: [png()] })).toBe(true)
    expect(parses({ id: 's1', text: '  \n ', images: [png()] })).toBe(true)
    for (const mimeType of ['image/png', 'image/jpeg', 'image/gif', 'image/webp']) {
      expect(parses({ id: 's1', text: 'x', images: [{ ...png(), mimeType }] })).toBe(true)
    }
  })

  it('needs a text or at least one image', () => {
    expect(parses({ id: 's1', text: '' })).toBe(false)
    expect(parses({ id: 's1', text: ' \n ' })).toBe(false)
    expect(parses({ id: 's1', text: '', images: [] })).toBe(false)
    expect(parses({ id: 's1', text: 'Hi', images: [] })).toBe(true)
  })

  it('trims the text and keeps the images as they are', () => {
    const parsed = sendMessage.input.parse({ id: 's1', text: '  Look  ', images: [png()] })
    expect(parsed).toEqual({ id: 's1', text: 'Look', images: [png()] })
  })

  it('refuses 11 images, and accepts 10', () => {
    expect(parses({ id: 's1', text: 'x', images: Array.from({ length: 10 }, () => png()) })).toBe(true)
    expect(parses({ id: 's1', text: 'x', images: Array.from({ length: 11 }, () => png()) })).toBe(false)
  })

  it('accepts an image of exactly 10 MB and refuses one byte more', () => {
    expect(parses({ id: 's1', text: 'x', images: [png(10 * MB)] })).toBe(true)
    expect(parses({ id: 's1', text: 'x', images: [png(10 * MB + 1)] })).toBe(false)
  })

  it('accepts images of exactly 20 MB together and refuses one byte more', () => {
    expect(parses({ id: 's1', text: 'x', images: [png(10 * MB), png(10 * MB)] })).toBe(true)
    expect(parses({ id: 's1', text: 'x', images: [png(10 * MB), png(10 * MB - 1), png(2)] })).toBe(false)
    expect(parses({ id: 's1', text: 'x', images: [png(10 * MB), png(10 * MB), png(1)] })).toBe(false)
  })

  it('refuses a type that is not one of the four, and data that is not base64', () => {
    expect(parses({ id: 's1', text: 'x', images: [{ ...png(), mimeType: 'image/svg+xml' }] })).toBe(false)
    expect(parses({ id: 's1', text: 'x', images: [{ ...png(), mimeType: 'application/pdf' }] })).toBe(false)
    expect(parses({ id: 's1', text: 'x', images: [{ mimeType: 'image/png', data: 'not base64!' }] })).toBe(false)
    expect(parses({ id: 's1', text: 'x', images: [{ mimeType: 'image/png', data: 'abc' }] })).toBe(false)
    expect(parses({ id: 's1', text: 'x', images: [{ mimeType: 'image/png', data: '' }] })).toBe(false)
    expect(parses({ id: 's1', text: 'x', images: [{ mimeType: 'image/png', data: 'a=bc' }] })).toBe(false)
  })

  it('refuses an image with another key, a path, or a data URL', () => {
    expect(parses({ id: 's1', text: 'x', images: [{ ...png(), path: 'C:\\pictures\\a.png' }] })).toBe(false)
    expect(parses({ id: 's1', text: 'x', images: [{ mimeType: 'image/png', data: `data:image/png;base64,${png().data}` }] })).toBe(false)
    expect(parses({ id: 's1', text: 'x', images: [png().data] })).toBe(false)
  })

  it('refuses images together with a next-step card, whose button sends the label only', () => {
    expect(parses({ id: 's1', text: 'Commit it', nextStep: 'e1', images: [png()] })).toBe(false)
    expect(parses({ id: 's1', text: 'Commit it', nextStep: 'e1', images: [] })).toBe(true)
    expect(parses({ id: 's1', text: 'Commit it', nextStep: 'e1' })).toBe(true)
  })

  it('has the two new error codes', () => {
    expect(sendMessage.errors).toEqual(expect.arrayContaining(['images-unsupported', 'invalid-image']))
  })
})
