import { dismissNextStepHandler, type DismissNextStepDeps } from './dismiss-next-step.handler'

/** The input is already parsed against the contract. */
export const dismissNextStepController = (deps: DismissNextStepDeps) => async (input: { id: string; entryId: string }) => dismissNextStepHandler(deps, input)
