import { sessionImageHandler, type SessionImageDeps } from './image.handler'

/** The input is already parsed against the contract. */
export const sessionImageController = (deps: SessionImageDeps) => async (input: { id: string }) => sessionImageHandler(deps, input)
