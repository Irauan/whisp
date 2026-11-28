import { ChevronDown, Loader, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react'
import { answerPermission } from '../../../features/sessions/answer-permission/answer-permission.contract'
import { dismissNextStep } from '../../../features/sessions/dismiss-next-step/dismiss-next-step.contract'
import { sendMessage } from '../../../features/sessions/send-message/send-message.contract'
import { answerText, buttonGroups, nextStepAnswerText, nextStepProblem, type AnswersEntry, type ButtonGroup, type NextStepEntry, type Option, type PermissionView } from '../card-view'
import { invokeContract } from '../invoke'
import styles from './Cards.module.css'
import { useStackedWhenWrapping } from './useStackedWhenWrapping'

/** The row of buttons of a card. It stacks the buttons at full width when they would wrap. */
export function ActionRow({ children }: { children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null)
  useStackedWhenWrapping(row, styles.stacked ?? 'stacked')
  return (
    <div ref={row} className={styles.actions}>
      {children}
    </div>
  )
}

/**
 * A compact button of a card. A `hint` is the key that presses it: it shows after the label and is hidden from
 * the accessible name, and `shortcut` names the key for assistive technology (`aria-keyshortcuts`).
 */
export function CardButton(props: {
  label: string
  primary?: boolean
  disabled?: boolean
  title?: string | undefined
  hint?: string
  shortcut?: string
  onClick(): void
}) {
  return (
    <button
      type="button"
      className={props.primary ? `${styles.button} ${styles.primary}` : styles.button}
      disabled={props.disabled}
      title={props.title}
      aria-keyshortcuts={props.shortcut}
      onClick={props.onClick}
    >
      {props.label}
      {props.hint !== undefined && (
        <span className={styles.hint} aria-hidden="true">
          {props.hint}
        </span>
      )}
    </button>
  )
}

/**
 * One group of options: a plain button for one option, a split button for more. The main part of the
 * split button is the recommended option. The dropdown part opens a menu with the other options.
 */
function GroupButtons({ group, onChoose }: { group: ButtonGroup; onChoose(option: Option): void }) {
  const [open, setOpen] = useState(false)
  const holder = useRef<HTMLSpanElement>(null)

  // Escape and a click outside close the menu.
  useEffect(() => {
    if (!open) return
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !holder.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', close)
    document.addEventListener('pointerdown', close)
    return () => {
      document.removeEventListener('keydown', close)
      document.removeEventListener('pointerdown', close)
    }
  }, [open])

  const main = <CardButton label={group.main.label} primary={group.primary} onClick={() => onChoose(group.main)} />
  if (group.more.length === 0) return main
  const word = group.kind === 'allow' ? 'allow' : 'refuse'
  return (
    <span ref={holder} className={styles.split}>
      {main}
      <button
        type="button"
        className={group.primary ? `${styles.button} ${styles.primary} ${styles.more}` : `${styles.button} ${styles.more}`}
        aria-label={`More ${word} options`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ChevronDown size={12} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" aria-label={`More ${word} options`} className={styles.menu}>
          {group.more.map((option) => (
            <button
              key={option.id}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onChoose(option)
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
    </span>
  )
}

/** The two sources of a decision card (user decision, 2026-11-28: "One card, two sources"). */
export type DecisionSource =
  /** A permission request of the agent (spec S5). The request is open while the card shows its buttons. */
  | { kind: 'permission'; view: PermissionView; entry: AnswersEntry }
  /** A `next_step` call of Claude (decision 0017, spec S1). The saved entry is the card, also after a restart. */
  | { kind: 'next-step'; entryId: string; entry: NextStepEntry; otherCardOpen: boolean }

/**
 * The decision card in the transcript, at the place of its entry. It has the frame, the compact buttons, the
 * sizing rule, the sending state and the error line of both sources. A permission request (spec S5) shows the
 * context (tool kind, title, locations) in the secondary color, the question in the primary color, then the allow
 * group and the refuse group, each with its recommended option as the main part. A next-step card (spec S1) shows
 * the head "Next step" with a close button, the recap in the secondary color, the question in bold, and 1 or 2
 * buttons: the first is primary, with the hint "Ctrl+Enter".
 *
 * An answer switches the card to its answered layout at once, with a spinner, and no disabled button shows. The
 * card keeps its name until main accepts the answer: then the event replaces it. A refused answer brings the
 * buttons back, with the reason under them. `primaryRef` lets the window press the first button of a next-step
 * card with Ctrl+Enter: the card sets it while it can be pressed.
 */
export function DecisionCard({
  sessionId,
  source,
  primaryRef,
  ref
}: {
  sessionId: string
  source: DecisionSource
  primaryRef?: RefObject<(() => void) | null>
  ref?: Ref<HTMLElement>
}) {
  const [sending, setSending] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  // A next-step card sends its label as the next message of the user, and names the card.
  const sendLabel = (label: string) => {
    if (sending !== null || source.kind !== 'next-step') return
    setSending(label)
    setProblem(null)
    void invokeContract(sendMessage, { id: sessionId, text: label, nextStep: source.entryId })
      .then((result) => {
        if (result.ok) return
        setSending(null)
        // The card closed already: the event shows its closed state, so there is nothing more to show.
        if (result.error.code !== 'next-step-closed') setProblem(nextStepProblem(result.error, source.otherCardOpen))
      })
      .catch(() => {
        setSending(null)
        setProblem('Aether cannot send this answer.')
      })
  }

  const close = () => {
    if (sending !== null || source.kind !== 'next-step') return
    setProblem(null)
    void invokeContract(dismissNextStep, { id: sessionId, entryId: source.entryId })
      .then((result) => {
        if (!result.ok && result.error.code !== 'next-step-closed') setProblem(result.error.message)
      })
      .catch(() => setProblem('Aether cannot close this card.'))
  }

  const choose = (option: Option) => {
    if (sending !== null || source.kind !== 'permission') return
    setSending(option.label)
    setProblem(null)
    void invokeContract(answerPermission, { id: sessionId, requestId: source.view.id, optionId: option.id })
      .then((result) => {
        if (result.ok) return
        setSending(null)
        // The card closed already: the event removes it, so there is nothing more to show.
        if (result.error.code !== 'unknown-request') setProblem(result.error.message)
      })
      .catch(() => {
        // The call itself failed: the buttons come back, with the error line of a refused answer.
        setSending(null)
        setProblem('Aether cannot send this answer.')
      })
  }

  // Ctrl+Enter in the empty composer presses the first button. The latest closure is always the one that runs.
  const first = source.kind === 'next-step' ? source.entry.actions[0] : undefined
  const press = useRef<() => void>(() => undefined)
  press.current = () => {
    if (first !== undefined) sendLabel(first)
  }
  useEffect(() => {
    if (!primaryRef || source.kind !== 'next-step') return
    primaryRef.current = () => press.current()
    return () => {
      primaryRef.current = null
    }
  }, [primaryRef, source.kind])

  const frame = source.kind === 'permission' ? 'Permission request' : 'Claude asks you'
  const entryId = source.kind === 'permission' ? source.view.entryId : source.entryId
  const question = source.kind === 'permission' ? (source.entry.rows[0]?.question ?? '') : source.entry.ask

  return (
    <article aria-label={frame} ref={ref} tabIndex={-1} data-entry-id={entryId} className={styles.card}>
      {sending !== null ? (
        <>
          <p className={styles.question}>{question}</p>
          <p className={styles.chosen}>
            <span>{sending}</span>
            <Loader size={14} className="spin" role="img" aria-label="Sending" />
          </p>
        </>
      ) : source.kind === 'permission' ? (
        <>
          <p className={styles.ctx}>
            {source.view.toolKind !== null && `${source.view.toolKind} · `}
            <span className={styles.mono}>{source.view.title}</span>
          </p>
          <p className={styles.ask}>{question}</p>
          {source.view.locations.length > 0 && (
            <ul className={styles.locations}>
              {source.view.locations.map((location) => (
                <li key={location} className={styles.mono}>
                  {location}
                </li>
              ))}
            </ul>
          )}
          <ActionRow>
            {buttonGroups(source.view.options).map((group) => (
              <GroupButtons key={group.kind} group={group} onChoose={choose} />
            ))}
          </ActionRow>
          {problem !== null && (
            <p className={styles.error} role="alert">
              {problem}
            </p>
          )}
        </>
      ) : (
        <>
          <div className={styles.nextHead}>
            <p className={styles.heading}>Next step</p>
            <button type="button" className={styles.close} aria-label="Close" title="Close" onClick={close}>
              <X size={14} aria-hidden="true" />
            </button>
          </div>
          <p className={styles.recap}>{source.entry.recap}</p>
          <p className={styles.nextAsk}>{question}</p>
          <ActionRow>
            {source.entry.actions.map((label, index) => (
              <CardButton
                key={label}
                label={label}
                primary={index === 0}
                {...(index === 0 ? { hint: 'Ctrl+Enter', shortcut: 'Control+Enter' } : {})}
                onClick={() => sendLabel(label)}
              />
            ))}
          </ActionRow>
          {problem !== null && (
            <p className={styles.error} role="alert">
              {problem}
            </p>
          )}
        </>
      )}
    </article>
  )
}

/**
 * A decision card that closed: the question in the secondary color, then the chosen label, or the reason that
 * the card has no answer, in the primary color. It has no button, also no disabled one. A permission request
 * is "Permission answered", a next-step card is "Claude asked you".
 */
export function ClosedDecision({ entry }: { entry: AnswersEntry | NextStepEntry }) {
  if (entry.kind === 'next-step') {
    return (
      <article aria-label="Claude asked you" className={`${styles.card} ${styles.answered}`}>
        <p className={styles.question}>{entry.ask}</p>
        <p className={styles.chosen}>{nextStepAnswerText(entry)}</p>
      </article>
    )
  }
  const row = entry.rows[0]
  return (
    <article aria-label="Permission answered" className={`${styles.card} ${styles.answered}`}>
      <p className={styles.question}>{row?.question ?? ''}</p>
      <p className={styles.chosen}>{answerText(entry, row?.answer ?? null)}</p>
    </article>
  )
}
