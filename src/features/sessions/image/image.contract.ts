import { z } from 'zod'
import { defineContract } from '../../../building-blocks/contract'
import { IMAGE_TYPES } from '../../../building-blocks/image'

/**
 * Returns the bytes of one image of a `user` entry (story S2 of m1b-next-step). The entry names its images by ID;
 * the snapshot and the events never carry the bytes. The window asks for each thumbnail with this call and builds
 * a `data:` URL from the answer (the CSP allows `img-src 'self' data:` only). The call checks only that the image
 * exists, like `sessions.open` checks that the session exists.
 */
export const sessionImage = defineContract(
  'sessions.image',
  z.strictObject({ id: z.string().min(1) }),
  z.strictObject({
    mimeType: z.enum(IMAGE_TYPES),
    /** The bytes as base64 text. */
    data: z.string()
  }),
  ['unknown-image'],
  {
    valid: [{ id: 'i1' }],
    invalid: [null, {}, { id: '' }, { id: 7 }, { id: 'i1', path: 'C:\\pictures\\a.png' }]
  }
)

export type SessionImageError = (typeof sessionImage.errors)[number]
