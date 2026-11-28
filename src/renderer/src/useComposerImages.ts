import { useRef, useState, type ClipboardEvent } from 'react'
import type { ImageType } from '../../features/sessions/send-message/send-message.contract'
import { base64Of, filesOfClipboard, planPaste } from './pasted-images'

/** One pasted image of a composer. `dataUrl` is null while the file is read. */
export interface ComposerImage {
  key: string
  name: string
  mimeType: ImageType
  size: number
  dataUrl: string | null
}

/** One image as `sessions.send-message` takes it. */
export interface MessageImage {
  mimeType: ImageType
  data: string
}

/** What a composer holds and does for its images: the paste, the thumbnails, the line under the box. */
export interface ComposerImages {
  images: readonly ComposerImage[]
  /** The line under the box, or null. It goes away at the next paste, the next send, or a click on its ×. */
  line: string | null
  /** True when every image is read. A message waits for the last read. */
  loaded: boolean
  /** The handler of the paste, for `onPasteCapture` of the composer box. */
  onPasteCapture(event: ClipboardEvent<HTMLElement>): void
  remove(key: string): void
  /** Shows a line under the box, or hides it with null. */
  setLine(line: string | null): void
  /** Drops every image, after a message went. */
  clear(): void
  /** The images as the message takes them, in the order of the thumbnails. */
  toMessage(): MessageImage[]
}

/** Reads a file as a `data:` URL. The CSP allows `img-src 'self' data:`, so a thumbnail never uses a `blob:` URL. */
function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('The file gave no data URL.')))
    reader.onerror = () => reject(reader.error ?? new Error('The file could not be read.'))
    reader.readAsDataURL(file)
  })
}

/**
 * The images of a composer (story S2 of milestone m1b-next-step). The paste rules are in `pasted-images.ts`.
 *
 * The list lives in a ref as well as in the state, so two pastes in one moment count the images of the first one: the
 * limits hold. An image joins the list at once, before its file is read, so the order of the thumbnails is the order of
 * the paste. The handler reads the paste event only, never the system clipboard.
 */
export function useComposerImages(): ComposerImages {
  const [images, setImages] = useState<readonly ComposerImage[]>([])
  const [line, setLine] = useState<string | null>(null)
  const current = useRef<readonly ComposerImage[]>([])
  const counter = useRef(0)

  const commit = (next: readonly ComposerImage[]) => {
    current.current = next
    setImages(next)
  }

  const remove = (key: string) => commit(current.current.filter((image) => image.key !== key))

  const onPasteCapture = (event: ClipboardEvent<HTMLElement>) => {
    const data = event.clipboardData
    // A paste always ends the line of an earlier paste or send.
    setLine(null)
    const plan = planPaste({
      files: filesOfClipboard(data),
      text: data.getData('text/plain'),
      count: current.current.length,
      bytes: current.current.reduce((total, image) => total + image.size, 0)
    })
    if (!plan.handle) return
    // Handled here, before a handler inside the box: the browser pastes nothing.
    event.preventDefault()
    event.stopPropagation()
    setLine(plan.line)
    const added: ComposerImage[] = plan.accepted.map((file) => ({ key: `image-${(counter.current += 1)}`, name: file.name, mimeType: file.type as ImageType, size: file.size, dataUrl: null }))
    if (added.length === 0) return
    commit([...current.current, ...added])
    plan.accepted.forEach((file, index) => {
      const key = added[index]!.key
      readAsDataUrl(file).then(
        (dataUrl) => commit(current.current.map((image) => (image.key === key ? { ...image, dataUrl } : image))),
        () => {
          remove(key)
          setLine(`Aether could not read ${file.name}.`)
        }
      )
    })
  }

  return {
    images,
    line,
    loaded: images.every((image) => image.dataUrl !== null),
    onPasteCapture,
    remove,
    setLine,
    clear: () => commit([]),
    toMessage: () => current.current.flatMap((image) => (image.dataUrl === null ? [] : [{ mimeType: image.mimeType, data: base64Of(image.dataUrl) }]))
  }
}
