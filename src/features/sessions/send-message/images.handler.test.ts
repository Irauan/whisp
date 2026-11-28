import { describe, expect, it } from 'vitest'
import { decodeImages, imageTypeOfBytes } from './images.handler'

// The magic bytes of the four types (P13, story S2 of milestone m1b-next-step).
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0))
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const JPEG = [0xff, 0xd8, 0xff, 0xe0]
const GIF87 = ascii('GIF87a')
const GIF89 = ascii('GIF89a')
const WEBP = [...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WEBP')]
const base64 = (bytes: readonly number[]) => Buffer.from(bytes).toString('base64')

describe('imageTypeOfBytes', () => {
  it.each([
    ['image/png', PNG],
    ['image/jpeg', JPEG],
    ['image/gif', GIF87],
    ['image/gif', GIF89],
    ['image/webp', WEBP]
  ])('knows %s by its first bytes', (type, bytes) => {
    expect(imageTypeOfBytes(Uint8Array.from([...bytes, 9, 9]))).toBe(type)
  })

  it.each([
    ['no bytes', []],
    ['text', ascii('These bytes are no image.')],
    ['a PNG signature that is cut', PNG.slice(0, 7)],
    ['a JPEG signature that is cut', [0xff, 0xd8]],
    ['RIFF with another form', [...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WAVE')]],
    ['an SVG', ascii('<svg xmlns="http://www.w3.org/2000/svg"/>')]
  ])('gives no type for %s', (_name, bytes) => {
    expect(imageTypeOfBytes(Uint8Array.from(bytes))).toBeNull()
  })
})

describe('decodeImages', () => {
  it('decodes each image and keeps its type and its bytes', () => {
    const result = decodeImages([
      { mimeType: 'image/png', data: base64(PNG) },
      { mimeType: 'image/jpeg', data: base64(JPEG) }
    ])
    expect(result).toEqual({
      ok: true,
      value: [
        { mimeType: 'image/png', bytes: Uint8Array.from(PNG) },
        { mimeType: 'image/jpeg', bytes: Uint8Array.from(JPEG) }
      ]
    })
  })

  it('refuses JPEG bytes that say image/png, and names the image by its place', () => {
    const result = decodeImages([
      { mimeType: 'image/png', data: base64(PNG) },
      { mimeType: 'image/png', data: base64(JPEG) }
    ])
    expect(result).toEqual({ ok: false, error: { code: 'invalid-image', message: 'Image 2 is not a valid PNG, JPEG, GIF or WebP image.' } })
  })

  it('refuses bytes that are no image', () => {
    const data = Buffer.from('These bytes are no image.').toString('base64')
    expect(decodeImages([{ mimeType: 'image/png', data }])).toEqual({
      ok: false,
      error: { code: 'invalid-image', message: 'Image 1 is not a valid PNG, JPEG, GIF or WebP image.' }
    })
  })

  it('returns no image for no image', () => {
    expect(decodeImages([])).toEqual({ ok: true, value: [] })
  })
})
