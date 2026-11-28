import { z } from 'zod'
import { defineContract } from '../../../building-blocks/contract'

/**
 * Sends one message of the user to the agent of a session. The first message of a session starts
 * its agent process (flow 2 and flow 6). The call returns when Aether accepted the message. It does
 * not wait for the reply: the renderer gets the progress as events `sessions.changed`.
 *
 * The input holds the text only. The folder, the mode, the model and the attachments come from the
 * saved session, never from the renderer (architecture, IPC).
 *
 * `command` is the name of a command that the user picked from the slash menu (story S1 of
 * m2-slash-menu). The agent then gets `/<command> <text>`, or `/<command>` when the text is empty.
 * Only a message with a command can have an empty text.
 */
export const sendMessage = defineContract(
  'sessions.send-message',
  z
    .strictObject({
      id: z.string().min(1),
      text: z.string().trim().max(200_000),
      command: z.string().min(1).max(200).optional()
    })
    .refine((input) => input.command !== undefined || input.text !== ''),
  z.strictObject({}),
  ['unknown-session', 'turn-active', 'invalid-folder', 'unsupported-attachment', 'invalid-command'],
  {
    valid: [
      { id: 's1', text: 'Say hello' },
      { id: 's1', text: '  Fix the login page\nThen test it.  ' },
      { id: 's1', text: 'now', command: 'compact' },
      { id: 's1', text: '', command: 'compact' }
    ],
    invalid: [
      null,
      {},
      { id: 's1' },
      { id: '', text: 'Say hello' },
      { id: 's1', text: ' \n ' },
      { id: 's1', text: '' },
      { id: 's1', text: 7 },
      { id: 's1', text: 'Say hello', cwd: 'C:\\elsewhere' },
      { id: 's1', text: 'Say hello', mode: 'approve-all' },
      { id: 's1', text: 'now', command: '' },
      { id: 's1', text: 'now', command: 7 }
    ]
  }
)

export type SendMessageError = (typeof sendMessage.errors)[number]
