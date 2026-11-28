import { z } from 'zod'
import { defineContract } from '../../../building-blocks/contract'

/**
 * Sends one message of the user to the agent of a session. The first message of a session starts
 * its agent process (flow 2 and flow 6). The call returns when Aether accepted the message. It does
 * not wait for the reply: the renderer gets the progress as events `sessions.changed`.
 *
 * The input holds the text only, and optionally `nextStep`: the ID of the open next-step card whose
 * button sent the text (decision 0017, spec S1). The main process checks that the entry is the open card
 * of the session and that the text is one of its labels, and answers `next-step-closed` if not. The
 * folder, the mode, the model and the attachments come from the saved session, never from the renderer
 * (architecture, IPC).
 */
export const sendMessage = defineContract(
  'sessions.send-message',
  z.strictObject({
    id: z.string().min(1),
    text: z.string().trim().min(1).max(200_000),
    nextStep: z.string().min(1).optional()
  }),
  z.strictObject({}),
  ['unknown-session', 'turn-active', 'invalid-folder', 'unsupported-attachment', 'next-step-closed'],
  {
    valid: [
      { id: 's1', text: 'Say hello' },
      { id: 's1', text: '  Fix the login page\nThen test it.  ' },
      { id: 's1', text: 'Commit it', nextStep: 'e1' }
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
      { id: 's1', text: 'Commit it', nextStep: 7 }
    ]
  }
)

export type SendMessageError = (typeof sendMessage.errors)[number]
