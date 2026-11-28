/**
 * The images that a user message can carry (story S2 of milestone m1b-next-step). The port and the
 * contracts name the types here. It is pure, so both processes can import it.
 */

/** The four image types that Aether accepts. The type of a pasted file must be one of them. */
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const

export type ImageType = (typeof IMAGE_TYPES)[number]

/** One image of a prompt, as the agent port takes it. `data` is the base64 text of the bytes. */
export interface PromptImage {
  mimeType: ImageType
  data: string
}

/** True when `data` is base64 text with its padding: the characters of the alphabet, and a length that is a multiple of 4. */
export function isBase64(data: string): boolean {
  return data.length > 0 && data.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(data)
}

/** The number of bytes that base64 text decodes to: `length x 3 / 4`, minus the `=` padding. The text must pass `isBase64`. */
export function base64ByteLength(data: string): number {
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
  return (data.length / 4) * 3 - padding
}
