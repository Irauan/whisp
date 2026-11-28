import type { Result } from '../../building-blocks/result'

/** The text of the gray square of an image that cannot load (story S2 of m1b-next-step, "In the transcript"). */
export const MISSING_IMAGE = 'Image not available'

/** The name of an image by its place in the message, from 1. It is the `alt` of a thumbnail and the name of the dialog. */
export const imageName = (index: number): string => `Image ${index + 1}`

/** What a thumbnail of the transcript shows once `sessions.image` answered. */
export type ImageView = { kind: 'picture'; src: string } | { kind: 'missing' }

/**
 * Turns the answer of `sessions.image` into what the thumbnail shows. The window builds a `data:` URL, because the
 * CSP allows `img-src 'self' data:` only. A failure of any kind, for example an image whose row is gone, shows the gray
 * square: a thumbnail never shows a broken picture.
 */
export function viewOfImage(answer: Result<{ mimeType: string; data: string }, string>): ImageView {
  return answer.ok ? { kind: 'picture', src: `data:${answer.value.mimeType};base64,${answer.value.data}` } : { kind: 'missing' }
}
