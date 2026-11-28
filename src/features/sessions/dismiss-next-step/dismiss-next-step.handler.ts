import { err, ok, type Result } from '../../../building-blocks/result'
import { closedNextStep } from '../entry'
import { MESSAGES } from '../session'
import type { SessionStore } from '../session.store'
import type { Transcript } from '../transcript.store'
import type { DismissNextStepError } from './dismiss-next-step.contract'

export interface DismissNextStepDeps {
  store: SessionStore
  transcript: Transcript
}

/**
 * Closes the open next-step card with the outcome `dismissed`. The saved entry decides, so a card after a
 * restart of Aether closes too. It works while a turn runs: the card is not a request of the agent, and it
 * keeps no process busy (spec S1, "How a card closes").
 */
export function dismissNextStepHandler({ store, transcript }: DismissNextStepDeps, { id, entryId }: { id: string; entryId: string }): Result<Record<string, never>, DismissNextStepError> {
  if (!store.find(id)) return err('not-found', MESSAGES.unknownSession)
  const open = store.openNextStep(id)
  if (open?.id !== entryId) return err('next-step-closed', MESSAGES.nextStepClosed)
  transcript.closeNextStep(id, open, (entry) => closedNextStep(entry, 'dismissed'))
  return ok({})
}
