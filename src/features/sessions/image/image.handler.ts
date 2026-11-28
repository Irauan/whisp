import { err, ok, type Result } from '../../../building-blocks/result'
import type { ImageType } from '../../../building-blocks/image'
import type { SessionStore } from '../session.store'
import type { SessionImageError } from './image.contract'

export interface SessionImageDeps {
  store: SessionStore
}

/** The image as the window gets it: the type and the base64 text of the bytes. */
export interface ImageData {
  mimeType: ImageType
  data: string
}

export function sessionImageHandler({ store }: SessionImageDeps, { id }: { id: string }): Result<ImageData, SessionImageError> {
  const found = store.imageOf(id)
  if (!found) return err('unknown-image', 'This image does not exist.')
  return ok({ mimeType: found.mimeType, data: Buffer.from(found.bytes).toString('base64') })
}
