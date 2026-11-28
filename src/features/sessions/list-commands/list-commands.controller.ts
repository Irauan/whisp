import type { CommandOwner } from '../commands'
import { listCommandsHandler, type ListCommandsDeps } from './list-commands.handler'

/** The input is already parsed against the contract. */
export const listCommandsController = (deps: ListCommandsDeps) => async (input: CommandOwner) => listCommandsHandler(deps, input)
