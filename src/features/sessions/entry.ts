import { z } from 'zod'
import type { AgentUpdate } from '../../building-blocks/agent.port'
import { IMAGE_TYPES } from '../../building-blocks/image'
import { MODE_LABELS, MODES, type Mode } from '../../building-blocks/mode'

/** The states of a tool call (ACP names them the same way). */
export const TOOL_STATUSES = ['pending', 'in_progress', 'completed', 'failed'] as const

/** The states of a step of a plan. Aether ignores the priority of a step. */
export const STEP_STATUSES = ['pending', 'in_progress', 'completed'] as const

/** The most characters of the description of a tool call that Aether saves, before the "…" that marks the cut. */
export const DESCRIPTION_LIMIT = 500

/** The most characters of the output of a tool call that Aether saves, before the line that marks the cut. */
export const OUTPUT_LIMIT = 20_000

/** The line after a cut output. */
export const OUTPUT_CUT_LINE = '… (output cut at 20,000 characters)'

/**
 * How a card of the agent ended (spec S5, "Data"). `open` is a card that waits, and the start of the
 * next run changes it to `interrupted`: Aether stopped before the card closed.
 */
export const ANSWER_OUTCOMES = ['open', 'submitted', 'skipped', 'stopped', 'withdrawn', 'exited', 'quit', 'interrupted'] as const

export type AnswerOutcome = (typeof ANSWER_OUTCOMES)[number]

/**
 * How a next-step card ended (spec S1, "Data"). `open` is a card that waits. It stays open after a
 * restart of Aether. The other outcomes name why it closed: the user pressed a button (`submitted`), the
 * close button (`dismissed`), another message of the user (`replaced`), or a new card of Claude (`superseded`).
 */
export const NEXT_STEP_OUTCOMES = ['open', 'submitted', 'dismissed', 'replaced', 'superseded'] as const

export type NextStepOutcome = (typeof NEXT_STEP_OUTCOMES)[number]

/**
 * One entry of a conversation (architecture, Terms). The database holds each entry as one row with
 * this JSON, and the main process validates it on every write and every read.
 */
export const entrySchema = z.discriminatedUnion('kind', [
  // A user message. `images` names the pasted images of the message by ID, in the order of the thumbnails (story S2
  // of m1b-next-step). The bytes live in `entry_images`, and only `sessions.image` returns them. An entry
  // without images keeps the old shape, so the old rows parse.
  z.strictObject({
    kind: z.literal('user'),
    text: z.string(),
    images: z.array(z.strictObject({ id: z.string().min(1), mimeType: z.enum(IMAGE_TYPES) })).min(1).max(10).optional()
  }),
  z.strictObject({ kind: z.literal('agent'), text: z.string() }),
  z.strictObject({ kind: z.literal('thought'), text: z.string() }),
  // A tool call. `description` is the own short text of Claude for the call, and `output` is the text that the call
  // gave (story S3 of m1b-next-step). The slice cuts both before it saves, so a write never fails on the length. An
  // entry without them keeps the old shape, so the old rows parse.
  z.strictObject({
    kind: z.literal('tool'),
    toolId: z.string(),
    title: z.string(),
    toolKind: z.string(),
    status: z.enum(TOOL_STATUSES),
    description: z.string().max(DESCRIPTION_LIMIT + 1).optional(),
    output: z.string().max(OUTPUT_LIMIT + 100).optional()
  }),
  // A plan entry keeps the state of each step, so that a later story can show the plan as a todo list.
  z.strictObject({
    kind: z.literal('plan'),
    steps: z.array(z.strictObject({ text: z.string(), status: z.enum(STEP_STATUSES) }))
  }),
  z.strictObject({
    kind: z.literal('notice'),
    tone: z.enum(['info', 'error']),
    text: z.string(),
    /** A short name for the cause, for example `not-signed-in` and `agent-stopped`. */
    code: z.string().optional()
  }),
  // A card of the agent: a permission request (`decision`) or a form (`question`). The main process saves
  // it when the card opens, with the outcome `open`, and replaces it in place when the card closes. A
  // row holds what the card shows: the question, and the answer or null when there is none. The renderer
  // turns a null answer into the text of its outcome. The format is approved (spec S5, "Data").
  z.strictObject({
    kind: z.literal('answers'),
    card: z.enum(['decision', 'question']),
    /** The tool call of the card, if any. */
    toolId: z.string().nullable(),
    outcome: z.enum(ANSWER_OUTCOMES),
    rows: z.array(z.strictObject({ question: z.string(), answer: z.string().nullable() }))
  }),
  // The next-step card of Claude (decision 0018, spec S1, "Data"). It is not a request of the agent: the main
  // process adds it at the turn end with the outcome `open`, and replaces it in place when it closes. It saves what
  // the card shows. The renderer maps the outcome to the reason text. The format is approved (hot item).
  z.strictObject({
    kind: z.literal('next-step'),
    /** The tool call of the card, if the adapter named one. */
    toolId: z.string().nullable(),
    recap: z.string(),
    ask: z.string(),
    /** The labels of the buttons, the recommended one first. */
    actions: z.array(z.string()).min(1).max(2),
    blocked: z.boolean(),
    outcome: z.enum(NEXT_STEP_OUTCOMES),
    /** The label that the user pressed, for `submitted`. Null otherwise. */
    answer: z.string().nullable()
  })
])

export type Entry = z.output<typeof entrySchema>
export type ToolEntry = Extract<Entry, { kind: 'tool' }>
export type AnswersEntry = Extract<Entry, { kind: 'answers' }>
export type NextStepEntry = Extract<Entry, { kind: 'next-step' }>
export type TextKind = 'agent' | 'thought'

/** An entry with its ID. The ID is stable, so that an event can name the entry that it changes. */
export const entryViewSchema = z.strictObject({ id: z.string(), entry: entrySchema })

export type EntryView = z.output<typeof entryViewSchema>

/** The permission mode of a session, for a change and for the snapshot. */
export const modeSchema = z.enum(MODES)

/** A permission request that waits for the user, as the window shows it. The title is resolved. */
export const permissionViewSchema = z.strictObject({
  id: z.string(),
  /** The ID of the `answers` entry that the card saved when it opened. */
  entryId: z.string(),
  toolId: z.string(),
  title: z.string(),
  toolKind: z.string().nullable(),
  locations: z.array(z.string()),
  options: z.array(
    z.strictObject({ id: z.string(), label: z.string(), kind: z.enum(['allow-once', 'allow-always', 'refuse-once', 'refuse-always']), cancel: z.boolean().optional() })
  )
})

export type PermissionView = z.output<typeof permissionViewSchema>

const choiceSchema = z.strictObject({ value: z.string(), label: z.string(), description: z.string().nullable() })

export const elicitationFieldSchema = z.discriminatedUnion('kind', [
  z.strictObject({ key: z.string(), kind: z.literal('choice'), title: z.string().nullable(), description: z.string().nullable(), options: z.array(choiceSchema) }),
  z.strictObject({ key: z.string(), kind: z.literal('choices'), title: z.string().nullable(), description: z.string().nullable(), options: z.array(choiceSchema) }),
  z.strictObject({ key: z.string(), kind: z.literal('text'), title: z.string().nullable(), description: z.string().nullable(), completes: z.string().nullable() })
])

/** A form of the agent that waits for the user, as the window shows it. */
export const elicitationViewSchema = z.strictObject({
  id: z.string(),
  entryId: z.string(),
  toolId: z.string().nullable(),
  message: z.string(),
  fields: z.array(elicitationFieldSchema),
  /** The value of the option that shows first and primary, or null. */
  recommended: z.string().nullable()
})

export type ElicitationView = z.output<typeof elicitationViewSchema>

/** The open request of a card, with its kind. */
export const cardSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('permission'), permission: permissionViewSchema }),
  z.strictObject({ kind: z.literal('elicitation'), elicitation: elicitationViewSchema })
])

export type Card = z.output<typeof cardSchema>

/** What the session does now. The main process owns it, and it lives in memory only. */
export const SESSION_STATUSES = ['idle', 'starting', 'working'] as const
export const sessionStatusSchema = z.enum(SESSION_STATUSES)
export type SessionStatus = z.output<typeof sessionStatusSchema>

/** One change of a session that the renderer can apply. The renderer cannot read the database. */
export const changeSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('entry-added'), entry: entryViewSchema }),
  /** Text that the agent added at the end of a text or thought entry. */
  z.strictObject({ type: z.literal('entry-text'), id: z.string(), text: z.string() }),
  z.strictObject({ type: z.literal('entry-replaced'), entry: entryViewSchema }),
  z.strictObject({ type: z.literal('status'), status: sessionStatusSchema }),
  /**
   * A card opens. The new `answers` entry (outcome `open`) and its request come together, so the window
   * never sees one without the other. No other change adds or replaces an `answers` entry.
   */
  z.strictObject({ type: z.literal('card-opened'), entry: entryViewSchema, card: cardSchema }),
  /** A card closes: its `answers` entry, replaced in place with the final outcome, and the ID of its request. */
  z.strictObject({ type: z.literal('card-closed'), entry: entryViewSchema, id: z.string() }),
  /** The agent uses this mode now (the live mode). */
  z.strictObject({ type: z.literal('mode'), mode: modeSchema }),
  /** The session uses this model now, after the refusal fallback. */
  z.strictObject({ type: z.literal('model'), model: z.string() }),
  /** The session has this title now: the agent named it, or the user renamed it. */
  z.strictObject({ type: z.literal('title'), title: z.string() }),
  /** The unread mark of the session changed (story S11). The session window shows nothing for it. */
  z.strictObject({ type: z.literal('unread'), unread: z.boolean() })
])

export type Change = z.output<typeof changeSchema>

/**
 * The event `sessions.changed` (decision 0002). The revision counts the changes of one session in
 * the main process, from 1. A gap in the revisions tells the renderer to load a new snapshot.
 */
export const sessionEventSchema = z.strictObject({
  sessionId: z.string(),
  revision: z.number().int().min(1),
  change: changeSchema
})

export type SessionEvent = z.output<typeof sessionEventSchema>

/** The name of the event of `sessionEventSchema`. */
export const SESSIONS_CHANGED = 'sessions.changed'

/** The next-step card of an update of the agent, as it is saved when it opens. */
export function nextStepEntry(update: Extract<AgentUpdate, { type: 'next-step' }>): NextStepEntry {
  return {
    kind: 'next-step',
    toolId: update.toolId,
    recap: update.recap,
    ask: update.ask,
    actions: [...update.actions],
    blocked: update.blocked,
    outcome: 'open',
    answer: null
  }
}

/** The entry of a next-step card that closed without an answer. */
export const closedNextStep = (entry: NextStepEntry, outcome: Exclude<NextStepOutcome, 'open' | 'submitted'>): NextStepEntry => ({ ...entry, outcome, answer: null })

/** The entry of a next-step card that the user answered with one of its labels. */
export const answeredNextStep = (entry: NextStepEntry, label: string): NextStepEntry => ({ ...entry, outcome: 'submitted', answer: label })

/** A text that Markdown fences as a whole: three or more backticks and an optional language, then the same backticks on the last line. */
const WHOLE_FENCE = /^(`{3,})[^`\r\n]*\r?\n(?:([\s\S]*?)\r?\n)?\1[ \t]*$/

/**
 * The text of a whole fence without the fence lines. Any other text stays as it is, also a text with a line of the
 * same backticks inside: that is two fences with text between them, not one.
 */
function withoutFence(text: string): string {
  const fenced = WHOLE_FENCE.exec(text.trimEnd())
  if (fenced === null) return text
  const body = fenced[2] ?? ''
  return body.split(/\r?\n/).some((line) => line.trimEnd() === fenced[1]) ? text : body
}

/** The first `length` characters, without a lone half of a surrogate pair at the cut. */
function head(text: string, length: number): string {
  const last = text.charCodeAt(length - 1)
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? length - 1 : length)
}

/**
 * The output of a tool call as Aether saves it: without a Markdown fence around the whole text, cut to its first
 * 20,000 characters with a line that says so. An empty output gives undefined: the row has nothing to show.
 */
export function savedOutput(text: string): string | undefined {
  const bare = withoutFence(text)
  if (bare.trim() === '') return undefined
  return bare.length > OUTPUT_LIMIT ? `${head(bare, OUTPUT_LIMIT)}\n${OUTPUT_CUT_LINE}` : bare
}

/** The description of a tool call as Aether saves it: cut at 500 characters, with "…" at the end. Empty gives undefined. */
export function savedDescription(text: string): string | undefined {
  if (text.trim() === '') return undefined
  return text.length > DESCRIPTION_LIMIT ? `${head(text, DESCRIPTION_LIMIT)}…` : text
}

/** The two optional fields of a tool entry, or nothing for a field that has no value. */
function detailsOf(description: string | undefined, output: string | undefined): { description?: string; output?: string } {
  return { ...(description === undefined ? {} : { description }), ...(output === undefined ? {} : { output }) }
}

/** The entry for a tool call that the agent announces. */
export function toolEntry(update: Extract<AgentUpdate, { type: 'tool' }>): ToolEntry {
  return {
    kind: 'tool',
    toolId: update.id,
    title: update.title,
    toolKind: update.toolKind,
    status: update.status,
    ...detailsOf(update.description == null ? undefined : savedDescription(update.description), update.output == null ? undefined : savedOutput(update.output))
  }
}

/** The tool entry after an update. A field that the update leaves out, or gives as null, keeps its value. */
export function mergeTool(entry: ToolEntry, update: Extract<AgentUpdate, { type: 'tool-update' }>): ToolEntry {
  const { description, output, ...rest } = entry
  return {
    ...rest,
    title: update.title ?? entry.title,
    toolKind: update.toolKind ?? entry.toolKind,
    status: update.status ?? entry.status,
    ...detailsOf(
      (update.description == null ? undefined : savedDescription(update.description)) ?? description,
      (update.output == null ? undefined : savedOutput(update.output)) ?? output
    )
  }
}

/** True for a tool call that did not finish. */
export const isOpenTool = (entry: Entry): entry is ToolEntry =>
  entry.kind === 'tool' && (entry.status === 'pending' || entry.status === 'in_progress')

/** The tool entry of a call that never finished, for example because the turn stopped. */
export const failedTool = (entry: ToolEntry): ToolEntry => ({ ...entry, status: 'failed' })

export type PlanEntry = Extract<Entry, { kind: 'plan' }>

/** The entry for a plan of the agent. */
export function planEntry(update: Extract<AgentUpdate, { type: 'plan' }>): PlanEntry {
  return { kind: 'plan', steps: update.steps.map(({ text, status }) => ({ text, status })) }
}

/**
 * True when the next plan is progress on the previous one: the same step texts, as exact strings,
 * in the same order. Only the states can differ. Any other plan is a new plan. Two plans with no
 * steps are the same plan. Progress replaces the entry in place, and a new plan adds an entry.
 */
export function isSamePlan(previous: PlanEntry, next: PlanEntry): boolean {
  return previous.steps.length === next.steps.length && previous.steps.every((step, index) => step.text === next.steps[index]?.text)
}

/** The text that the user sees for a stop reason that is not a normal end, or null for a normal end. */
export function noticeOfStop(reason: string): Extract<Entry, { kind: 'notice' }> | null {
  switch (reason) {
    case 'cancelled':
      return { kind: 'notice', tone: 'info', text: 'Stopped.', code: 'stopped' }
    case 'max_tokens':
      return { kind: 'notice', tone: 'error', text: 'The agent reached its output limit.', code: 'max-tokens' }
    case 'max_turn_requests':
      return { kind: 'notice', tone: 'error', text: 'The agent reached its limit of steps for one message.', code: 'max-steps' }
    case 'refusal':
      return { kind: 'notice', tone: 'error', text: 'The agent declined this request.', code: 'refusal' }
    default:
      return null
  }
}

/**
 * The notice for a mode that the agent uses and Aether did not ask for. Only the fallback that
 * Claude Code makes has one: a model that cannot use Auto makes Claude use Accept edits (decision
 * 0012, item 2). No other change of the mode gives a notice. The result is null then.
 */
export function noticeOfModeChange(asked: Mode, reported: Mode): Extract<Entry, { kind: 'notice' }> | null {
  if (asked !== 'auto' || reported !== 'accept-edits') return null
  return {
    kind: 'notice',
    tone: 'info',
    text: `${MODE_LABELS.auto} is not available for this model. Claude uses ${MODE_LABELS['accept-edits']}.`,
    code: 'auto-fallback'
  }
}

/**
 * A draft has no conversation yet. Its prompt waits in the composer, and the user can still change
 * its mode. A session is not a draft once it has an entry, an agent session or a turn.
 */
export function isDraft(state: { entryCount: number; agentSessionId: string | null; status: SessionStatus }): boolean {
  return state.entryCount === 0 && state.agentSessionId === null && state.status === 'idle'
}
