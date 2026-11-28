import type { Result } from '../../building-blocks/result'

/**
 * The problem line of a new session whose first message `sessions.send-message` refused (story S2 of m1b-next-step,
 * check P23). `App.tsx` created the session first, so the draft keeps its prompt, but not its images: the composer of
 * a new session is gone and the draft does not save images. The line says the reason, and with images it says that
 * they are lost. It is null when Aether accepted the message.
 */
export function problemOfFirstSend(sent: Result<unknown, string>, imageCount: number): string | null {
  if (sent.ok) return null
  return imageCount > 0 ? `${sent.error.message} The images were not sent.` : sent.error.message
}
