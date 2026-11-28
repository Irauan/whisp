import { describe, expect, it } from 'vitest'
import { problemOfFirstSend } from './first-send'

// P23: the composer of a new session; `sessions.create` passes and the first send refuses.
describe('problemOfFirstSend', () => {
  const refused = (message: string) => ({ ok: false as const, error: { code: 'invalid-folder', message } })

  it('is null when the first message was accepted', () => {
    expect(problemOfFirstSend({ ok: true, value: {} }, 0)).toBeNull()
    expect(problemOfFirstSend({ ok: true, value: {} }, 2)).toBeNull()
  })

  it('gives the reason of the refusal when the message had no image', () => {
    expect(problemOfFirstSend(refused('The session folder does not exist any more.'), 0)).toBe('The session folder does not exist any more.')
  })

  it('adds "The images were not sent." when the message had images, because the draft keeps its prompt and no image (P23)', () => {
    expect(problemOfFirstSend(refused('The session folder does not exist any more.'), 1)).toBe(
      'The session folder does not exist any more. The images were not sent.'
    )
    expect(problemOfFirstSend({ ok: false, error: { code: 'invalid-image', message: 'Image 1 is not a valid PNG, JPEG, GIF or WebP image.' } }, 2)).toBe(
      'Image 1 is not a valid PNG, JPEG, GIF or WebP image. The images were not sent.'
    )
  })
})
