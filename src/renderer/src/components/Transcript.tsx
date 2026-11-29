import { Info } from 'lucide-react'
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react'
import { sessionImage } from '../../../features/sessions/image/image.contract'
import { lastOpenNextStep } from '../card-view'
import { imageName, MISSING_IMAGE, viewOfImage, type ImageView } from '../image-view'
import { invokeContract } from '../invoke'
import { isAtBottom, markedPlanIds, splitFailedTurn, type SessionSnapshot } from '../session-view'
import { groupEntries, liveGroupIds } from '../tool-groups'
import { ElicitationCard, AnsweredQuestion } from './ElicitationCard'
import { ClosedDecision, DecisionCard } from './DecisionCard'
import { Modal } from './Dialogs'
import { ToolGroup } from './ToolGroup'

type EntryView = SessionSnapshot['entries'][number]
type Entry = EntryView['entry']

/**
 * A failed turn: one muted line with an info icon, at its point in the transcript. It keeps the role
 * `alert`. The last log lines of the agent, if the notice has them, are in a fold-out that starts closed.
 * The log stays in the text of the alert.
 */
function FailedLine({ entry }: { entry: Extract<Entry, { kind: 'notice' }> }) {
  const { line, log } = splitFailedTurn(entry)
  return (
    <div role="alert" className="notice failed-line">
      <Info size={16} aria-hidden="true" />
      <div className="failed-body">
        <p>{line}</p>
        {log !== null && (
          <details>
            <summary>Show log</summary>
            <pre>{log}</pre>
          </details>
        )}
      </div>
    </div>
  )
}

type UserEntry = Extract<Entry, { kind: 'user' }>

/**
 * One image of a `user` entry (story S2 of m1b-next-step). The entry names the image by ID, and `sessions.image` gives
 * its bytes: the thumbnail asks once, builds a `data:` URL (the CSP allows no other source) and shows it. A click, or
 * Enter, opens the image at full size in a dialog. An image that cannot load shows a gray square with its reason.
 */
function SentImage({ id, index }: { id: string; index: number }) {
  const [view, setView] = useState<ImageView | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let current = true
    void invokeContract(sessionImage, { id }).then((answer) => {
      if (current) setView(viewOfImage(answer))
    })
    return () => {
      current = false
    }
  }, [id])
  const name = imageName(index)
  // The square keeps its place while the image loads, so the transcript does not jump.
  if (view === null) return <span className="shot shot-loading" aria-hidden="true" />
  if (view.kind === 'missing') {
    return (
      <div className="shot shot-missing" role="img" aria-label={name}>
        {MISSING_IMAGE}
      </div>
    )
  }
  return (
    <>
      <button type="button" className="shot" onClick={() => setOpen(true)}>
        <img src={view.src} alt={name} />
      </button>
      {open && (
        <Modal label={name} className="image-dialog" onClose={() => setOpen(false)}>
          <div className="image-dialog-head">
            <h2>{name}</h2>
            <button type="button" className="button" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
          <img className="image-dialog-picture" src={view.src} alt={name} />
        </Modal>
      )}
    </>
  )
}

/**
 * The message of the user. With images, the thumbnails show above the text, right-aligned like the bubble. An entry
 * with no text shows no bubble. An entry with no image keeps its old shape.
 */
function UserMessage({ entry }: { entry: UserEntry }) {
  if (entry.images === undefined) {
    return (
      <div className="msg user">
        <p>{entry.text}</p>
      </div>
    )
  }
  return (
    <div className="user-message">
      <div className="user-images">
        {entry.images.map((image, index) => (
          <SentImage key={image.id} id={image.id} index={index} />
        ))}
      </div>
      {entry.text !== '' && (
        <div className="msg user">
          <p>{entry.text}</p>
        </div>
      )}
    </div>
  )
}

/** What a row needs to draw a card: the open requests of the session, in place of their entries. */
interface Cards {
  sessionId: string
  permissions: SessionSnapshot['permissions']
  elicitations: SessionSnapshot['elicitations']
  /** The ID of the open next-step card that is the last entry, or null. Only this card takes Ctrl+Enter. */
  pressableId: string | null
  /** The way that the window presses the first button of the pressable card. */
  primaryRef: RefObject<(() => void) | null>
}

function EntryRow({ id, entry, marked, cards }: { id: string; entry: Entry; marked: boolean; cards: Cards }) {
  switch (entry.kind) {
    case 'user':
      return <UserMessage entry={entry} />
    case 'agent':
      return (
        <div className="msg">
          <p>{entry.text}</p>
        </div>
      )
    case 'thought':
      return (
        <details className="msg thought">
          <summary>Thought</summary>
          <p>{entry.text}</p>
        </details>
      )
    case 'tool':
      // A tool call shows in its group (`ToolGroup`), never as an entry of its own.
      return null
    case 'plan':
      // The plan widget of the dock shows the steps. The transcript marks only a new plan: the first
      // plan of the session and the progress of a plan add no marker (story S8).
      return marked ? <p className="notice">Updated the plan</p> : null
    case 'notice':
      return entry.tone === 'error' ? <FailedLine entry={entry} /> : <p className="notice">{entry.text}</p>
    case 'answers': {
      // An open card shows as the live card of its request, never from the entry alone. A closed card, and
      // an entry that no request holds, show from the entry (spec S5, "How a live card and its entry connect").
      const permission = cards.permissions.find((item) => item.entryId === id)
      if (permission) return <DecisionCard sessionId={cards.sessionId} source={{ kind: 'permission', view: permission, entry }} />
      const form = cards.elicitations.find((item) => item.entryId === id)
      if (form) return <ElicitationCard sessionId={cards.sessionId} view={form} entry={entry} />
      return entry.card === 'decision' ? <ClosedDecision entry={entry} /> : <AnsweredQuestion entry={entry} />
    }
    case 'next-step':
      // The saved entry is the card: an open one shows its buttons, also after a restart. It is no request of the agent.
      return entry.outcome === 'open' ? (
        <DecisionCard
          sessionId={cards.sessionId}
          source={{ kind: 'next-step', entryId: id, entry, otherCardOpen: cards.permissions.length + cards.elicitations.length > 0 }}
          {...(cards.pressableId === id ? { primaryRef: cards.primaryRef } : {})}
        />
      ) : (
        <ClosedDecision entry={entry} />
      )
  }
}

/** What the window can ask of the transcript. */
export interface TranscriptHandle {
  /** Brings the open card of an entry into view and moves the focus to it. */
  reveal(entryId: string): void
  /**
   * Presses the first button of the open next-step card, when that card is the last entry of the transcript
   * (Ctrl+Enter in an empty composer, spec S1 "Keys"). Returns true when a card took the key.
   */
  pressPrimary(): boolean
}

/**
 * The conversation of a session: user text, agent text, thoughts (folded), tool calls with their
 * status, and notices. The log is the scroll element of the session window and the only one. It
 * follows new entries and streamed text while it shows the end. When the user scrolls up, it keeps
 * the position. When the user scrolls back to the end, it follows again. `lead` shows before the
 * first entry, inside the log. The cards of the agent (story S5) show in the log at the place of their
 * entry. `onAtBottom` tells the window when the log shows its end or not, for the button "Show request".
 */
export function Transcript({
  sessionId,
  entries,
  permissions,
  elicitations,
  status,
  lead,
  onAtBottom,
  ref
}: {
  sessionId: string
  entries: EntryView[]
  permissions: SessionSnapshot['permissions']
  elicitations: SessionSnapshot['elicitations']
  /** What the session does now. The groups of the turn that runs are open while it runs (story S3 of m1b-next-step). */
  status: SessionSnapshot['status']
  lead?: ReactNode
  onAtBottom?(atBottom: boolean): void
  ref?: Ref<TranscriptHandle>
}) {
  const log = useRef<HTMLDivElement>(null)
  // True while the log shows its end. Only a scroll of the log changes it.
  const following = useRef(true)
  const marked = markedPlanIds(entries)
  const blocks = groupEntries(entries, marked)
  const live = liveGroupIds(blocks, status)
  // View state: the groups that the user opened or closed by hand, by the ID of the first call. A choice wins over the
  // default (open while the turn runs) until the window closes.
  const [chosen, setChosen] = useState<ReadonlyMap<string, boolean>>(() => new Map())
  const primaryRef = useRef<(() => void) | null>(null)
  const cards: Cards = { sessionId, permissions, elicitations, pressableId: lastOpenNextStep(entries)?.id ?? null, primaryRef }

  useImperativeHandle(ref, () => ({
    pressPrimary() {
      const press = primaryRef.current
      press?.()
      return press !== null
    },
    reveal(entryId) {
      const card = log.current?.querySelector<HTMLElement>(`[data-entry-id="${CSS.escape(entryId)}"]`)
      if (!card) return
      card.scrollIntoView({ block: 'center' })
      card.focus()
    }
  }))

  const toEnd = () => {
    const element = log.current
    if (element) element.scrollTop = element.scrollHeight
  }

  // New entries and streamed text arrive as a new `entries` array.
  useLayoutEffect(() => {
    if (following.current) toEnd()
  }, [entries])

  // The dock grows and shrinks (the plan, the status line, a long prompt), and the log with it.
  useEffect(() => {
    const element = log.current
    if (!element) return
    const observer = new ResizeObserver(() => {
      if (following.current) toEnd()
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={log}
      role="log"
      aria-label="Transcript"
      className="transcript"
      onScroll={(event) => {
        const atBottom = isAtBottom(event.currentTarget)
        if (atBottom !== following.current) onAtBottom?.(atBottom)
        following.current = atBottom
      }}
    >
      {lead}
      {blocks.map((block) =>
        block.kind === 'tools' ? (
          <ToolGroup
            key={block.id}
            calls={block.calls}
            live={live.has(block.id)}
            open={chosen.get(block.id) ?? live.has(block.id)}
            onToggle={(open) => setChosen((before) => new Map(before).set(block.id, open))}
          />
        ) : (
          <EntryRow key={block.item.id} id={block.item.id} entry={block.item.entry} marked={marked.has(block.item.id)} cards={cards} />
        )
      )}
    </div>
  )
}
