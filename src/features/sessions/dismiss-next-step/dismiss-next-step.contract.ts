import { z } from 'zod'
import { defineContract } from '../../../building-blocks/contract'

/**
 * Closes the open next-step card of a session with the close button (decision 0018, spec S1). The card
 * stays in the transcript with the outcome `dismissed`: "Not answered: you closed it." No message goes to
 * the agent. A card that is not the open next-step card of the session answers `next-step-closed`.
 */
export const dismissNextStep = defineContract(
  'sessions.dismiss-next-step',
  z.strictObject({ id: z.string().min(1), entryId: z.string().min(1) }),
  z.strictObject({}),
  ['not-found', 'next-step-closed'],
  {
    valid: [{ id: 's1', entryId: 'e1' }],
    invalid: [null, {}, { id: 's1' }, { entryId: 'e1' }, { id: '', entryId: 'e1' }, { id: 's1', entryId: '' }, { id: 's1', entryId: 1 }, { id: 's1', entryId: 'e1', extra: true }]
  }
)

export type DismissNextStepError = (typeof dismissNextStep.errors)[number]
