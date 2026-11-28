import { IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_IMAGES, MAX_IMAGES_BYTES, type ImageType } from '../../features/sessions/send-message/send-message.contract'

/**
 * The rules of an image paste into a composer (story S2 of milestone m1b-next-step, "Paste rules"). They are pure, so
 * the unit tests cover them: the composer calls `planPaste` with what the paste event carries and does what it says.
 * Nothing here reads the system clipboard.
 */

/** The lines under the box that say why a paste added nothing, or less than it had. */
export const LINE = {
  types: 'Aether can add only PNG, JPEG, GIF and WebP images.',
  count: 'A message can have at most 10 images.',
  total: 'The images of a message can have at most 20 MB together.',
  tooLarge: (name: string) => `${name} is larger than 10 MB.`
} as const

/** What the rules need to know about one file of a paste. A `File` has these fields. */
export interface PastedFile {
  name: string
  type: string
  size: number
}

const isImageType = (type: string): type is ImageType => (IMAGE_TYPES as readonly string[]).includes(type)

export type PastePlan<File extends PastedFile> =
  /** The browser pastes: the clipboard has text, or no file. */
  | { handle: false }
  /** The composer takes the paste: it prevents the default, adds `accepted` in order, and shows `line` when it is not null. */
  | { handle: true; accepted: File[]; line: string | null }

/**
 * Decides what a paste does. `text` is the plain text of the clipboard, `count` and `bytes` are the images that the
 * composer holds already.
 *
 * - Plain text with a character other than white space wins: the browser pastes it, and no image is added. Word,
 *   Excel and browsers put a picture of the copied text next to the text.
 * - With no text and at least one file, the composer takes the paste. It adds each file of the four types, in order,
 *   up to 10 images, 10 MB each and 20 MB together. The first file that it refuses names the line.
 */
export function planPaste<File extends PastedFile>(input: { files: readonly File[]; text: string; count: number; bytes: number }): PastePlan<File> {
  if (input.text.trim() !== '' || input.files.length === 0) return { handle: false }
  const accepted: File[] = []
  let line: string | null = null
  let count = input.count
  let bytes = input.bytes
  for (const file of input.files) {
    let refusal: string | null = null
    if (!isImageType(file.type)) refusal = LINE.types
    else if (file.size > MAX_IMAGE_BYTES) refusal = LINE.tooLarge(file.name)
    else if (count >= MAX_IMAGES) refusal = LINE.count
    else if (bytes + file.size > MAX_IMAGES_BYTES) refusal = LINE.total
    if (refusal === null) {
      accepted.push(file)
      count += 1
      bytes += file.size
    } else line ??= refusal
  }
  return { handle: true, accepted, line }
}

/** The part of a `DataTransfer` that `filesOfClipboard` reads. */
export interface ClipboardLike<File extends PastedFile> {
  files: ArrayLike<File>
  items: ArrayLike<{ kind: string; getAsFile(): File | null }>
}

/**
 * The files of a paste event: its `files`, or when it has none, its items of the kind `file`. It reads the event only,
 * never the system clipboard, so a test can send a synthetic paste event.
 */
export function filesOfClipboard<File extends PastedFile>(data: ClipboardLike<File>): File[] {
  const files = Array.from(data.files)
  if (files.length > 0) return files
  return Array.from(data.items).flatMap((item) => {
    const file = item.kind === 'file' ? item.getAsFile() : null
    return file === null ? [] : [file]
  })
}

/** The base64 text of a data URL (`data:image/png;base64,<text>`): the part after the first comma. */
export const base64Of = (dataUrl: string): string => dataUrl.slice(dataUrl.indexOf(',') + 1)
