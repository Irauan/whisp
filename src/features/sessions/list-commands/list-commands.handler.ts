import { err, ok, type Result } from '../../../building-blocks/result'
import { pairKeyOf, type CommandList, type CommandOwner } from '../commands'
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
 * empty list. A session that did not start in this run takes its pair from its saved agent run (the
 * account of the run and the folder), so a window that opens it shows the last list of that pair,
 * also when a trust question refused the start. A draft ID is known only while the store holds it (story S3).
 */
export function listCommandsHandler({ commands, store }: ListCommandsDeps, owner: CommandOwner): Result<CommandList, ListCommandsError> {
  if ('sessionId' in owner) {
    const session = store.find(owner.sessionId)
    if (!session) return err('unknown-owner', MESSAGES.unknownSession)
    const run = commands.pairKeyOf(owner) === null ? store.agentRunOf(owner.sessionId) : null
    if (run) commands.attach(owner, pairKeyOf(run.providerId, session.sourcePath))
  } else if (!commands.has(owner)) {
    return err('unknown-owner', MESSAGES.unknownSession)
  }
  return ok({ ...commands.of(owner), revision: commands.revisionOf(owner) })
}
