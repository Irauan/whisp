import type { z } from 'zod'
import type { openSession, sessionEventSchema } from '../../features/sessions/open/open.contract'
import { splitLog } from '../../shared/log-marker'

/** The snapshot of `sessions.open`: the view of one session window. */
export type SessionSnapshot = z.output<typeof openSession.result>

export type SessionEvent = z.output<typeof sessionEventSchema>
type Change = SessionEvent['change']

/** The view state of a session window. The main process owns the data (decision 0002). */
export interface SessionWindowState {
  /** The last snapshot with the events applied to it. Null before the first snapshot. */
  view: SessionSnapshot | null
  /** Events that came before the first snapshot. They apply after it. */
  pending: SessionEvent[]
  /** True when an event did not fit: the window must load a new snapshot. */
  needsSnapshot: boolean
}

export type SessionWindowAction = { type: 'snapshot'; snapshot: SessionSnapshot } | { type: 'event'; event: SessionEvent }

export const emptyWindowState: SessionWindowState = { view: null, pending: [], needsSnapshot: false }

/** Applies one change to a view. It returns null when the change does not fit the view: a gap in the data. */
export function applyChange(view: SessionSnapshot, change: Change): SessionSnapshot | null {
  switch (change.type) {
    case 'entry-added':
      return { ...view, draft: false, entries: [...view.entries, change.entry] }
    case 'entry-text': {
      const index = view.entries.findIndex((item) => item.id === change.id)
      const entry = view.entries[index]?.entry
      if (entry?.kind !== 'agent' && entry?.kind !== 'thought') return null
      const joined = { ...entry, text: entry.text + change.text }
      return { ...view, entries: view.entries.map((item, at) => (at === index ? { ...item, entry: joined } : item)) }
    }
    case 'entry-replaced': {
      if (!view.entries.some((item) => item.id === change.entry.id)) return null
      return { ...view, entries: view.entries.map((item) => (item.id === change.entry.id ? change.entry : item)) }
    }
    case 'status':
      return { ...view, status: change.status, draft: view.draft && change.status === 'idle' }
    case 'card-opened': {
      // The entry and its request come together, so the view never holds an open entry without its request.
      const { card } = change
      return {
        ...view,
        draft: false,
        entries: [...view.entries, change.entry],
        permissions: card.kind === 'permission' ? [...view.permissions, card.permission] : view.permissions,
        elicitations: card.kind === 'elicitation' ? [...view.elicitations, card.elicitation] : view.elicitations
      }
    }
    case 'card-closed': {
      if (!view.entries.some((item) => item.id === change.entry.id)) return null
      return {
        ...view,
        entries: view.entries.map((item) => (item.id === change.entry.id ? change.entry : item)),
        permissions: view.permissions.filter((item) => item.id !== change.id),
        elicitations: view.elicitations.filter((item) => item.id !== change.id)
      }
    }
    case 'mode':
      return { ...view, liveMode: change.mode }
    case 'model':
      // The model of the refusal fallback shows at once.
      return { ...view, session: { ...view.session, model: change.model } }
    case 'title':
      // The title of the agent, or of a rename, shows at once. The `model` and `title` events change the session row.
      return { ...view, session: { ...view.session, title: change.title } }
    case 'unread':
      // The unread mark belongs to the sidebar. The window only moves its revision on.
      return view
  }
}

/**
 * Applies an event, in the order of its revision. An old event changes nothing. The next revision
 * applies. A later revision is a gap: the state asks for a new snapshot (architecture, State).
 */
function applyEvent(state: SessionWindowState, view: SessionSnapshot, event: SessionEvent): SessionWindowState {
  if (event.revision <= view.revision) return { ...state, view }
  if (event.revision !== view.revision + 1) return { view, pending: [], needsSnapshot: true }
  const next = applyChange(view, event.change)
  if (next === null) return { view, pending: [], needsSnapshot: true }
  return { ...state, view: { ...next, revision: event.revision } }
}

export function reduceSessionWindow(state: SessionWindowState, action: SessionWindowAction): SessionWindowState {
  if (action.type === 'event') {
    if (state.view === null) return { ...state, pending: [...state.pending, action.event] }
    return applyEvent(state, state.view, action.event)
  }
  // A snapshot that is older than the view is stale: a newer load already answered.
  if (state.view !== null && action.snapshot.revision < state.view.revision) return { ...state, needsSnapshot: false }
  let next: SessionWindowState = { view: action.snapshot, pending: [], needsSnapshot: false }
  for (const event of state.pending.toSorted((a, b) => a.revision - b.revision)) {
    if (next.view === null || next.needsSnapshot) break
    next = applyEvent(next, next.view, event)
  }
  return next
}

type EntryView = SessionSnapshot['entries'][number]
type Step = Extract<EntryView['entry'], { kind: 'plan' }>['steps'][number]

/** The plan that the widget shows: the ID of its entry and its steps. */
export type ShownPlan = { id: string; steps: Step[] }

/**
 * The plan that the plan widget shows (story S8), or null. The widget shows the latest plan entry of
 * the session, except when:
 * - the latest plan has no steps (the agent cleared it);
 * - the turn has ended and every step is completed (the plan is done);
 * - the agent did not update the plan in the last turn, and that turn has ended (the agent left the plan).
 * A turn starts at an entry of the user. While a turn runs, the plan of the turn before it still shows
 * (unless it is done), so that the agent can update it. `running` is true while a turn runs (the session
 * status is not `idle`). A card outside a turn does not count.
 */
export function latestPlan(entries: readonly EntryView[], running: boolean): ShownPlan | null {
  const planIndex = entries.findLastIndex((item) => item.entry.kind === 'plan')
  const latest = entries[planIndex]
  if (latest?.entry.kind !== 'plan' || latest.entry.steps.length === 0) return null
  const steps = latest.entry.steps
  const done = steps.every((step) => step.status === 'completed')
  const lastUser = entries.findLastIndex((item) => item.entry.kind === 'user')
  if (planIndex > lastUser) return done && !running ? null : { id: latest.id, steps }
  const userBefore = entries.slice(0, lastUser).findLastIndex((item) => item.entry.kind === 'user')
  return running && !done && planIndex > userBefore ? { id: latest.id, steps } : null
}

/**
 * The key of the latest plan when the rules of `latestPlan` hide it while no turn runs, else null. The
 * session window keeps this key, and the plan stays hidden until it changes. So a plan that the window
 * hid does not show again when a turn starts: the status of the turn arrives before the entry of the
 * user, and a card can keep the session busy outside a turn.
 */
export function idleHiddenPlan(entries: readonly EntryView[]): string | null {
  const latest = entries.findLast((item) => item.entry.kind === 'plan')
  if (latest?.entry.kind !== 'plan' || latest.entry.steps.length === 0) return null
  return latestPlan(entries, false) === null ? planKey({ id: latest.id, steps: latest.entry.steps }) : null
}

/** The key of a plan that the user closed: a later change of the plan shows the widget again. */
export function planKey(plan: ShownPlan): string {
  return `${plan.id}:${JSON.stringify(plan.steps)}`
}

/** The count of the header "Plan N of M": N completed steps of M steps. */
export function planCount(steps: readonly Step[]): { done: number; total: number } {
  return { done: steps.filter((step) => step.status === 'completed').length, total: steps.length }
}

/**
 * The IDs of the plan entries that the transcript marks with "Updated the plan": each plan entry
 * except the first one of the session, and except an entry with the same step texts as the plan entry
 * before it. The main process writes a new entry for a new plan, and for the progress of a plan of an
 * earlier turn (so that the widget knows the turn of the update). Progress adds no marker.
 */
export function markedPlanIds(entries: readonly EntryView[]): Set<string> {
  const marked = new Set<string>()
  let previous: Step[] | null = null
  for (const item of entries) {
    if (item.entry.kind !== 'plan') continue
    if (previous !== null && !sameStepTexts(previous, item.entry.steps)) marked.add(item.id)
    previous = item.entry.steps
  }
  return marked
}

function sameStepTexts(previous: readonly Step[], next: readonly Step[]): boolean {
  return previous.length === next.length && previous.every((step, index) => step.text === next[index]?.text)
}

/**
 * The line of a failed turn or a failed start, and the fold-out under it. The provider writes the
 * last log lines of the agent after the marker line `LOG_MARKER`, for a stopped agent (exit code) and
 * for a start that failed. A notice without the marker stays whole: the sign-in steps stay visible.
 */
export function splitFailedTurn(notice: { text: string }): { line: string; log: string | null } {
  const { message, log } = splitLog(notice.text)
  return { line: message, log }
}

/**
 * The model that the model button shows. The user chose it in a draft, and the window keeps it as
 * view state until the snapshot shows it. After Send the model is fixed, so the choice stays, except
 * after the refusal fallback: the event `model` changes the model of the window, and the window then
 * drops the choice of the draft (see `SessionPage`).
 */
export const shownModel = (chosen: string | null, saved: string): string => chosen ?? saved

/**
 * The mode that the Mode control shows: the mode that the agent reports, else the mode that the user
 * chose in a draft, else the saved mode (spec S5, "Live mode"). The agent beats the choice of the draft.
 */
export const shownMode = <Mode extends string>(live: Mode | null, chosen: Mode | null, saved: Mode): Mode => live ?? chosen ?? saved

/** The oldest open card of the view, by the order of its entry among the entries, or null. */
export function oldestOpenCard(view: Pick<SessionSnapshot, 'entries' | 'permissions' | 'elicitations'>): string | null {
  const open = new Set([...view.permissions.map((item) => item.entryId), ...view.elicitations.map((item) => item.entryId)])
  return view.entries.find((item) => open.has(item.id))?.id ?? null
}

/** True when a scroll area shows the end of its content. The tolerance is for the rounding of the browser. */
export function isAtBottom(area: { scrollTop: number; scrollHeight: number; clientHeight: number }): boolean {
  return area.scrollTop + area.clientHeight >= area.scrollHeight - 2
}
