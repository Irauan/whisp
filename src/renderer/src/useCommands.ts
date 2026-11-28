import { useEffect, useRef, useState } from 'react'
import { COMMANDS_CHANGED, commandsEventSchema, listCommands, type CommandList } from '../../features/sessions/list-commands/list-commands.contract'
import { invokeContract } from './invoke'

const NOTHING: CommandList = { state: 'no-agent', commands: [] }

/**
 * The commands of a session and the state of its list, for the slash menu (story S1 of
 * m2-slash-menu). The hook subscribes first, then asks, so that no event falls between. Each event
 * holds the whole list: the newest wins, and the answer of the query counts only when no event came
 * after the call. A new session ID starts again.
 */
export function useCommands(sessionId: string): CommandList {
  const [list, setList] = useState<CommandList>(NOTHING)
  // The number of events that came. An answer that started before an event is older than it.
  const events = useRef(0)

  useEffect(() => {
    events.current = 0
    setList(NOTHING)
    const stop = window.aether.subscribe(COMMANDS_CHANGED, (payload) => {
      const event = commandsEventSchema.safeParse(payload)
      if (!event.success || !('sessionId' in event.data.owner) || event.data.owner.sessionId !== sessionId) return
      events.current += 1
      setList({ state: event.data.state, commands: event.data.commands })
    })
    const seen = events.current
    let current = true
    void invokeContract(listCommands, { sessionId }).then((result) => {
      if (current && result.ok && events.current === seen) setList(result.value)
    })
    return () => {
      current = false
      stop()
    }
  }, [sessionId])

  return list
}
