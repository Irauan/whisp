import { z } from 'zod'
import { defineContract } from '../../../building-blocks/contract'
import { base64ByteLength, IMAGE_TYPES, isBase64 } from '../../../building-blocks/image'

// The renderer takes the image types through the contract: it may import contracts, not `building-blocks` files.
export { IMAGE_TYPES, type ImageType } from '../../../building-blocks/image'

/** MB means 1,048,576 bytes, here and in the spec (story S2 of m1b-next-step). */
const MB = 1_048_576

/** The most images of one message. */
export const MAX_IMAGES = 10

/** The most bytes of one image. */
export const MAX_IMAGE_BYTES = 10 * MB

/** The most bytes of all images of one message together. */
export const MAX_IMAGES_BYTES = 20 * MB

/** One pasted image: its type and its bytes as base64. The bytes are never a path (spec S2, "Checks in the main process"). */
const imageSchema = z.strictObject({ mimeType: z.enum(IMAGE_TYPES), data: z.string().refine(isBase64, 'The data must be base64 text.') })

/**
 * Sends one message of the user to the agent of a session. The first message of a session starts
 * its agent process (flow 2 and flow 6). The call returns when Aether accepted the message. It does
 * not wait for the reply: the renderer gets the progress as events `sessions.changed`.
 *
 * The input holds the text only, and optionally `nextStep`: the ID of the open next-step card whose
 * button sent the text (decision 0018, spec S1). The main process checks that the entry is the open card
 * of the session and that the text is one of its labels, and answers `next-step-closed` if not. The
 * folder, the mode, the model and the attachments come from the saved session, never from the renderer
 * (architecture, IPC).
 */
export const sendMessage = defineContract(
  'sessions.send-message',
  z
    .strictObject({
      id: z.string().min(1),
      text: z.string().trim().max(200_000),
      nextStep: z.string().min(1).optional(),
      images: z.array(imageSchema).max(MAX_IMAGES).optional()
    })
    .superRefine((input, context) => {
      const images = input.images ?? []
      if (input.text === '' && images.length === 0) context.addIssue({ code: 'custom', message: 'A message needs a text or an image.', path: ['text'] })
      if (input.nextStep !== undefined && images.length > 0) context.addIssue({ code: 'custom', message: 'A button of a card sends its label only.', path: ['images'] })
      const sizes = images.map(({ data }) => base64ByteLength(data))
      if (sizes.some((size) => size > MAX_IMAGE_BYTES)) context.addIssue({ code: 'custom', message: 'An image has at most 10 MB.', path: ['images'] })
      if (sizes.reduce((total, size) => total + size, 0) > MAX_IMAGES_BYTES) context.addIssue({ code: 'custom', message: 'The images of a message have at most 20 MB together.', path: ['images'] })
    }),
  z.strictObject({}),
  ['unknown-session', 'turn-active', 'invalid-folder', 'unsupported-attachment', 'next-step-closed', 'images-unsupported', 'invalid-image'],
  {
    valid: [
      { id: 's1', text: 'Say hello' },
      { id: 's1', text: '  Fix the login page\nThen test it.  ' },
      { id: 's1', text: 'Commit it', nextStep: 'e1' },
      { id: 's1', text: 'What is this?', images: [{ mimeType: 'image/png', data: 'iVBORw0KGgo=' }] },
      { id: 's1', text: '', images: [{ mimeType: 'image/webp', data: 'UklGRg==' }] }
    ],
    invalid: [
      null,
      {},
      { id: 's1' },
      { id: '', text: 'Say hello' },
      { id: 's1', text: ' \n ' },
      { id: 's1', text: 7 },
      { id: 's1', text: 'Say hello', cwd: 'C:\\elsewhere' },
      { id: 's1', text: 'Say hello', mode: 'approve-all' },
      { id: 's1', text: 'Commit it', nextStep: '' },
      { id: 's1', text: 'Commit it', nextStep: 7 },
      { id: 's1', text: '', images: [] },
      { id: 's1', text: 'x', images: [{ mimeType: 'image/svg+xml', data: 'iVBORw0KGgo=' }] },
      { id: 's1', text: 'x', images: [{ mimeType: 'image/png', data: 'C:\\pictures\\a.png' }] },
      { id: 's1', text: 'Commit it', nextStep: 'e1', images: [{ mimeType: 'image/png', data: 'iVBORw0KGgo=' }] }
    ]
  }
)

/** The input of the contract, after the parse: the text is trimmed. */
export type SendMessageInput = z.output<typeof sendMessage.input>

export type SendMessageError = (typeof sendMessage.errors)[number]
