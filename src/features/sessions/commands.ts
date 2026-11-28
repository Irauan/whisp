import { z } from 'zod'

/**
 * One command of the agent. `hint` is the text that shows after the name while the user has typed
 * no argument: `""` when the agent gives none. The shape is the same as `AgentCommand` of the agent
 * port, which the renderer cannot import.
 */
export const agentCommandSchema = z.strictObject({ name: z.string(), description: z.string(), hint: z.string() })

export type AgentCommand = z.output<typeof agentCommandSchema>

/**
 * Who owns a list. A session has an ID. The "New session" page has a draft ID (story S3 of
 * m2-slash-menu), so the format holds both forms today.
 */
export const commandOwnerSchema = z.union([z.strictObject({ sessionId: z.string().min(1) }), z.strictObject({ draftId: z.string().min(1) })])

export type CommandOwner = z.output<typeof commandOwnerSchema>

/**
 * `ready`: the process of the owner sent a list. `loading`: its process starts or runs and has sent
 * none. `no-agent`: the owner has no process. In the last two states the list is the last list of
 * the pair of account and folder, or empty.
 */
export const COMMANDS_STATES = ['loading', 'ready', 'no-agent'] as const
export const commandsStateSchema = z.enum(COMMANDS_STATES)

export type CommandsState = z.output<typeof commandsStateSchema>

/**
 * The revision counts the changes of one owner, from 1 in memory (decision 0002). A window drops an
 * event or an answer that is older than the revision that it has. The count starts again after a restart.
 */
const revisionSchema = z.number().int().min(0)

export const commandListSchema = z.strictObject({ state: commandsStateSchema, commands: z.array(agentCommandSchema), revision: revisionSchema })

export type CommandList = z.output<typeof commandListSchema>

/** The name of the event that carries each change of a list or of its state. */
export const COMMANDS_CHANGED = 'sessions.commands-changed'

export const commandsEventSchema = z.strictObject({ owner: commandOwnerSchema, state: commandsStateSchema, commands: z.array(agentCommandSchema), revision: revisionSchema })

export type CommandsEvent = z.output<typeof commandsEventSchema>

/** The key of an owner in a map. A session ID and a draft ID never collide. */
export function commandKey(owner: CommandOwner): string {
  return 'sessionId' in owner ? `session:${owner.sessionId}` : `draft:${owner.draftId}`
}

/** The pair of provider account and folder that a start gives with `loading`. The store never reads it. */
export function pairKeyOf(providerId: string, folder: string): string {
  return `${providerId}|${folder.replaceAll('/', '\\').replace(/\\+$/, '').toLowerCase()}`
}
