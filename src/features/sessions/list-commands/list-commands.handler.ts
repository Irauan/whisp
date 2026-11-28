import { err, ok, type Result } from '../../../building-blocks/result'
import type { CommandList, CommandOwner } from '../commands'
import type { CommandsStore } from '../commands.store'
import { MESSAGES } from '../session'
import type { SessionStore } from '../session.store'
import type { ListCommandsError } from './list-commands.contract'

export interface ListCommandsDeps {
  commands: CommandsStore
  store: SessionStore
}

/**
 * The commands of an owner and the state of its list (spec S1, rule 7). A session that Aether knows
 * always has an answer: with no process yet it is `no-agent`, with the last list of its pair or an
 * empty list. A draft ID is known only while the store holds it (story S3).
 */
export function listCommandsHandler({ commands, store }: ListCommandsDeps, owner: CommandOwner): Result<CommandList, ListCommandsError> {
  const known = 'sessionId' in owner ? store.find(owner.sessionId) !== null : commands.has(owner)
  if (!known) return err('unknown-owner', MESSAGES.unknownSession)
  return ok(commands.of(owner))
}
