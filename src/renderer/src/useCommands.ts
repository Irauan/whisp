import { useEffect, useState } from 'react'
import { COMMANDS_CHANGED, commandsEventSchema, listCommands, type CommandList } from '../../features/sessions/list-commands/list-commands.contract'
import { acceptsEvent, acceptsReply } from './commands-view'
import { invokeContract } from './invoke'

const NOTHING: CommandList = { state: 'no-agent', commands: [], revision: 0 }

/**
 * The commands of a session and the state of its list, for the slash menu (story S1 of
 * m2-slash-menu). The hook subscribes first, then asks, so that no event falls between. Each event
 * and the answer hold the whole list and the revision of the session (decision 0002): the window
 * drops what is older than the revision that it has. A new session ID starts again.
 */
export function useCommands(sessionId: string): CommandList {
  const [list, setList] = useState<CommandList>(NOTHING)

  useEffect(() => {
    // The newest revision that this effect took. It lives in the closure, so a new session starts at 0.
    let have = 0
    let current = true
    const take = (next: CommandList) => {
      have = next.revision
      setList(next)
    }
    setList(NOTHING)
    const stop = window.aether.subscribe(COMMANDS_CHANGED, (payload) => {
      const event = commandsEventSchema.safeParse(payload)
      if (!event.success || !('sessionId' in event.data.owner) || event.data.owner.sessionId !== sessionId) return
      if (current && acceptsEvent(have, event.data)) take({ state: event.data.state, commands: event.data.commands, revision: event.data.revision })
    })
    void invokeContract(listCommands, { sessionId }).then((result) => {
      if (current && result.ok && acceptsReply(have, result.value)) take(result.value)
    })
    return () => {
      current = false
      stop()
    }
  }, [sessionId])

  return list
}
