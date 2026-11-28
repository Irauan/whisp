import type { ImageType, PromptImage } from '../../../building-blocks/image'
import { err, ok, type Result } from '../../../building-blocks/result'
import { MESSAGES } from '../session'
import type { StoredImage } from '../session.store'

/**
 * The images of a message, checked in the main process (spec S2, "Checks in the main process"). The contract checked the
 * counts, the sizes and the base64 text. This checks the bytes: the first bytes must be those of the type that the
 * renderer named. The bytes are never a path, and the renderer never names a file.
 */

const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0))
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const JPEG = [0xff, 0xd8, 0xff]
const GIF87 = ascii('GIF87a')
const GIF89 = ascii('GIF89a')
const RIFF = ascii('RIFF')
const WEBP = ascii('WEBP')

const startsWith = (bytes: Uint8Array, signature: readonly number[], at = 0): boolean =>
  bytes.length >= at + signature.length && signature.every((value, index) => bytes[at + index] === value)

/** The type of the bytes, from their signature, or null when the bytes are none of the four types. */
export function imageTypeOfBytes(bytes: Uint8Array): ImageType | null {
  if (startsWith(bytes, PNG)) return 'image/png'
  if (startsWith(bytes, JPEG)) return 'image/jpeg'
  if (startsWith(bytes, GIF87) || startsWith(bytes, GIF89)) return 'image/gif'
  if (startsWith(bytes, RIFF) && startsWith(bytes, WEBP, 8)) return 'image/webp'
  return null
}

/** Decodes the images of a message. The first image whose bytes are not the named type gives `invalid-image`, with its place. */
export function decodeImages(images: readonly PromptImage[]): Result<Omit<StoredImage, 'id'>[], 'invalid-image'> {
  const decoded: Omit<StoredImage, 'id'>[] = []
  for (const [index, { mimeType, data }] of images.entries()) {
    const bytes = new Uint8Array(Buffer.from(data, 'base64'))
    if (imageTypeOfBytes(bytes) !== mimeType) return err('invalid-image', MESSAGES.invalidImage(index + 1))
    decoded.push({ mimeType, bytes })
  }
  return ok(decoded)
}
