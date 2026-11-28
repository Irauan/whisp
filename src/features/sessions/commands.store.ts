import { commandKey, type AgentCommand, type CommandOwner, type CommandsEvent, type CommandsState } from './commands'

interface Held {
  owner: CommandOwner
  /** The count of the events of this owner (decision 0002). */
  revision: number
  state: CommandsState
  /** The list that the process of the owner sent, or null while it has sent none. */
  commands: AgentCommand[] | null
  /** The pair of account and folder that the owner started with. Kept after the process ends. */
  pairKey: string | null
}

/**
 * The commands of each owner, in memory only (spec S1, rules 4 to 8). An owner is a session ID, or a
 * draft ID of story S3. The store also keeps the last list of each pair of provider account and
 * folder, so that a menu has rows while its own process starts, and after the process ends. A
 * change of the list or the state goes to `emit`. Nothing is saved: a restart drops all of it.
 */
export class CommandsStore {
  private readonly owners = new Map<string, Held>()
  private readonly pairs = new Map<string, AgentCommand[]>()

  constructor(private readonly emit: (event: CommandsEvent) => void = () => undefined) {}

  /** The process of the owner sent a list: the owner is `ready`, and the list is the last list of the pair. */
  set(owner: CommandOwner, pairKey: string, commands: AgentCommand[]): void {
    const held = this.held(owner)
    held.commands = commands
    held.pairKey = pairKey
    held.state = 'ready'
    this.pairs.set(pairKey, commands)
    this.announce(owner)
    // The other owners of the pair that show its last list (loading, or no agent) get the new list too.
    for (const other of this.owners.values()) {
      if (other !== held && other.pairKey === pairKey && other.state !== 'ready') this.announce(other.owner)
    }
  }

  /**
   * Sets the state. A start gives its pair key with `loading`. Without a pair key, the owner keeps
   * the one that it has. A state other than `ready` forgets the list of the process, which ended or
   * has not sent one yet.
   */
  state(owner: CommandOwner, state: CommandsState, pairKey?: string): void {
    const held = this.held(owner)
    if (pairKey !== undefined) held.pairKey = pairKey
    if (state !== 'ready') held.commands = null
    held.state = state
    this.announce(owner)
  }

  /** The state and the list of the owner. Without a list of its own, the last list of its pair, or an empty list. */
  of(owner: CommandOwner): { state: CommandsState; commands: AgentCommand[] } {
    const held = this.owners.get(commandKey(owner))
    if (!held) return { state: 'no-agent', commands: [] }
    return { state: held.state, commands: this.commandsOf(held) }
  }

  /** The last list that any owner of the pair sent, or null. */
  lastOf(pairKey: string): AgentCommand[] | null {
    return this.pairs.get(pairKey) ?? null
  }

  /** The number of events that the owner had. 0 for an owner that never had one. */
  revisionOf(owner: CommandOwner): number {
    return this.owners.get(commandKey(owner))?.revision ?? 0
  }

  /**
   * Gives an owner that has no pair key its pair, with no event: a session that did not start in this
   * run of Aether takes it from its saved agent run. The owner then follows the last list of the pair.
   * An owner that has a pair keeps it.
   */
  attach(owner: CommandOwner, pairKey: string): void {
    const held = this.held(owner)
    if (held.pairKey === null) held.pairKey = pairKey
  }

  /** The pair key that the start of the owner gave, or null. */
  pairKeyOf(owner: CommandOwner): string | null {
    return this.owners.get(commandKey(owner))?.pairKey ?? null
  }

  /** True when the store knows the owner. */
  has(owner: CommandOwner): boolean {
    return this.owners.has(commandKey(owner))
  }

  /** Forgets an owner that is gone for good, for example a deleted session. The last list of its pair stays. */
  forget(owner: CommandOwner): void {
    this.owners.delete(commandKey(owner))
  }

  private commandsOf(held: Held): AgentCommand[] {
    if (held.state === 'ready' && held.commands !== null) return held.commands
    return held.pairKey === null ? [] : (this.pairs.get(held.pairKey) ?? [])
  }

  private held(owner: CommandOwner): Held {
    const key = commandKey(owner)
    const found = this.owners.get(key)
    if (found) return found
    const created: Held = { owner, revision: 0, state: 'no-agent', commands: null, pairKey: null }
    this.owners.set(key, created)
    return created
  }

  private announce(owner: CommandOwner): void {
    const held = this.held(owner)
    held.revision += 1
    const { state, commands } = this.of(owner)
    this.emit({ owner, state, commands, revision: held.revision })
  }
}
