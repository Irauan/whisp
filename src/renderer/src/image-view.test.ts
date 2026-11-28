import { describe, expect, it } from 'vitest'
import { imageName, MISSING_IMAGE, viewOfImage } from './image-view'

// P21: a `user` entry whose image row is missing shows a gray square with "Image not available".
describe('viewOfImage', () => {
  it('builds a data URL from the type and the base64 text of the image', () => {
    expect(viewOfImage({ ok: true, value: { mimeType: 'image/png', data: 'iVBORw0KGgo=' } })).toEqual({ kind: 'picture', src: 'data:image/png;base64,iVBORw0KGgo=' })
    expect(viewOfImage({ ok: true, value: { mimeType: 'image/webp', data: 'UklGRg==' } })).toEqual({ kind: 'picture', src: 'data:image/webp;base64,UklGRg==' })
  })

  it('shows a missing image for an image that has no row (P21)', () => {
    expect(viewOfImage({ ok: false, error: { code: 'unknown-image', message: 'This image does not exist.' } })).toEqual({ kind: 'missing' })
  })

  it('shows a missing image for any other failure of the call, never a broken picture', () => {
    expect(viewOfImage({ ok: false, error: { code: 'defect', message: 'Aether could not reach the main process.' } })).toEqual({ kind: 'missing' })
    expect(viewOfImage({ ok: false, error: { code: 'invalid-input', message: 'x' } })).toEqual({ kind: 'missing' })
  })

  it('names the thumbnails by their place, and the gray square by its text', () => {
    expect(imageName(0)).toBe('Image 1')
    expect(imageName(2)).toBe('Image 3')
    expect(MISSING_IMAGE).toBe('Image not available')
  })
})
