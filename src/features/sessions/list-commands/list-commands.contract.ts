import { defineContract } from '../../../building-blocks/contract'
import { COMMANDS_CHANGED, commandListSchema, commandOwnerSchema, commandsEventSchema, type AgentCommand, type CommandList, type CommandOwner, type CommandsEvent, type CommandsState } from '../commands'

// The renderer imports only contracts, so the contract of the query carries the formats and the event name.
export { COMMANDS_CHANGED, commandsEventSchema, type AgentCommand, type CommandList, type CommandOwner, type CommandsEvent, type CommandsState }

/**
 * The commands of a session, for the slash menu of its composer. The renderer subscribes to
 * `sessions.commands-changed` first, then calls this query. Each event holds the whole list, so
 * the window needs no revision: the newest event wins.
 */
export const listCommands = defineContract('sessions.list-commands', commandOwnerSchema, commandListSchema, ['unknown-owner'], {
  valid: [{ sessionId: 's1' }, { draftId: 'd1' }],
  invalid: [null, {}, { sessionId: '' }, { sessionId: 's1', draftId: 'd1' }, { id: 's1' }, 'all']
})

export type ListCommandsError = (typeof listCommands.errors)[number]
