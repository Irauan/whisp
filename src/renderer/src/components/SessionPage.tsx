import { Loader } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { sendMessage } from '../../../features/sessions/send-message/send-message.contract'
import { setMode } from '../../../features/sessions/set-mode/set-mode.contract'
import { setModel } from '../../../features/sessions/set-model/set-model.contract'
import { stopSession } from '../../../features/sessions/stop/stop.contract'
import { invokeContract } from '../invoke'
import { useComposerImages } from '../useComposerImages'
import { idleHiddenPlan, latestPlan, oldestOpenCard, planKey, shownMode, shownModel, type SessionSnapshot } from '../session-view'
import type { Mode } from '../useProfiles'
import { AttachmentIcon } from './AttachmentIcon'
import { Dock } from './Dock'
import { PlanWidget } from './PlanWidget'
import { ReplyComposer } from './ReplyComposer'
import { SessionTitle } from './SessionTitle'
import { Transcript, type TranscriptHandle } from './Transcript'

/**
 * A session in its window (brief, Session window). The window is a fixed frame (story S8): the
 * title strip at the top, the transcript as the only scroll area, and the bottom dock, always in view,
 * with the status line, the plan widget and the composer. The title and its menu are in the title
 * strip of the shell (story S10): this page draws them into `stripSlot`. The main process owns the conversation:
 * this window shows the snapshot and its events, and sends the commands Send, Stop and the change
 * of the mode and the model of a draft. The composer holds only the text that the user has not sent.
 * `onSettingsSaved` tells the app to load a new snapshot of the sessions, because the mode and the
 * model of a new session depend on the newest one.
 */
export function SessionPage({
  view,
  asking,
  stripSlot,
  onSettingsSaved,
  onDelete
}: {
  view: SessionSnapshot
  /** True while a question waits for the user. The agent has not started, so the page does not say so. */
  asking: boolean
  /** The place of the title in the title strip of the shell, or null while the shell has not drawn it. */
  stripSlot: HTMLElement | null
  onSettingsSaved(): void
  onDelete(): void
}) {
  const { session, status, draft } = view
  // The cards that wait for the user (story S5). They show in the transcript, never in the dock.
  const openCards = view.permissions.length + view.elicitations.length
  // View state: the text of the composer. A draft starts with its prompt (flow 6).
  const [text, setText] = useState(draft ? session.prompt : '')
  // View state: the mode and the model that the user chose in a draft, until the snapshot shows them.
  const [chosenMode, setChosenMode] = useState<Mode | null>(null)
  const [chosenModel, setChosenModel] = useState<string | null>(null)
  // View state: the text of the last command that failed, or null.
  const [problem, setProblem] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  // View state: whether the transcript shows its end. The button "Show request" shows only when it does not.
  const [atBottom, setAtBottom] = useState(true)
  // The plan that the user closed, as `planKey`. A change of the plan shows the widget again.
  const [closedPlan, setClosedPlan] = useState<string | null>(null)
  // The plan that the rules hid while no turn ran, as `planKey`. It stays hidden until it changes.
  const [hiddenPlan, setHiddenPlan] = useState<string | null>(null)
  const transcript = useRef<TranscriptHandle>(null)
  // View state: the images that the user pasted and has not sent, with the line under the box (story S2). Like the text.
  const images = useComposerImages()

  // After the refusal fallback the agent moves the session to another model. The choice of a draft
  // then makes way for the model of the window.
  useEffect(() => setChosenModel(null), [session.model])

  // A card also keeps the session busy outside a turn: Stop shows, and the status line says that Claude waits.
  const running = status !== 'idle' || openCards > 0
  const ready = !running && !sending && (text.trim() !== '' || images.images.length > 0) && images.loaded
  // The plan rules look at the turn only: a card outside a turn does not make the plan of a turn show again.
  const turnRuns = status !== 'idle'
  const plan = latestPlan(view.entries, turnRuns)
  const idleHidden = turnRuns ? null : idleHiddenPlan(view.entries)
  useEffect(() => {
    if (idleHidden !== null) setHiddenPlan(idleHidden)
  }, [idleHidden])
  const shownPlan = plan && ![closedPlan, hiddenPlan, idleHidden].includes(planKey(plan)) ? plan : null

  const send = () => {
    if (!ready) return
    setSending(true)
    setProblem(null)
    images.setLine(null)
    const attached = images.toMessage()
    void invokeContract(sendMessage, { id: session.id, text, ...(attached.length > 0 ? { images: attached } : {}) }).then((result) => {
      setSending(false)
      if (result.ok) {
        setText('')
        images.clear()
      } else if (result.error.code === 'images-unsupported' || result.error.code === 'invalid-image') {
        // The composer keeps the text and the images. The line under the box says why (spec S2, "Send").
        images.setLine(result.error.message)
      } else setProblem(result.error.message)
    })
  }

  const showRequest = () => {
    const entryId = oldestOpenCard(view)
    if (entryId !== null) transcript.current?.reveal(entryId)
  }

  const stop = () => {
    void invokeContract(stopSession, { id: session.id }).then((result) => {
      if (!result.ok) setProblem(result.error.message)
    })
  }

  const changeMode = (mode: Mode) => {
    setProblem(null)
    setChosenMode(mode)
    void invokeContract(setMode, { id: session.id, mode }).then((result) => {
      if (result.ok) {
        // The mode that a new session starts with depends on the newest session (decision 0012).
        onSettingsSaved()
      } else {
        // The saved mode stays. Show it again.
        setChosenMode(null)
        setProblem(result.error.message)
      }
    })
  }

  const changeModel = (model: string) => {
    setProblem(null)
    setChosenModel(model)
    void invokeContract(setModel, { id: session.id, model }).then((result) => {
      if (result.ok) {
        // The model that a new session starts with depends on the newest session.
        onSettingsSaved()
      } else {
        setChosenModel(null)
        setProblem(result.error.message)
      }
    })
  }

  // The attachments belong to the first message. They show at the top of the scroll area.
  const attachments =
    session.attachments.length > 0 ? (
      <section className="panel">
        <h2>Attachments</h2>
        <ul>
          {session.attachments.map((item) => (
            <li key={item.kind + item.ref} className="attachment" title={item.ref}>
              <AttachmentIcon kind={item.kind} size={16} />
              <span>{item.label}</span>
            </li>
          ))}
        </ul>
      </section>
    ) : null

  return (
    <div className="session-frame">
      {stripSlot &&
        createPortal(
          <SessionTitle sessionId={session.id} title={session.title} draft={draft} onDelete={onDelete} onProblem={setProblem} />,
          stripSlot
        )}
      {draft ? (
        <div className="session-body">
          {attachments}
          <p className="muted description">This session has not started. Send starts it with the prompt below.</p>
        </div>
      ) : (
        <Transcript
          ref={transcript}
          sessionId={session.id}
          entries={view.entries}
          permissions={view.permissions}
          elicitations={view.elicitations}
          status={status}
          lead={attachments}
          onAtBottom={setAtBottom}
        />
      )}
      <Dock>
        {openCards === 0 && status === 'starting' && !asking && (
          <p className="agent-status muted">
            <Loader size={16} className="spin" aria-hidden="true" />
            <span>Starting Claude Code</span>
          </p>
        )}
        {openCards === 0 && status === 'working' && (
          <p className="agent-status muted">
            <Loader size={16} className="spin" aria-hidden="true" />
            <span>Working</span>
          </p>
        )}
        {openCards > 0 && (
          <p className="agent-status muted">
            <Loader size={16} className="spin" aria-hidden="true" />
            <span>Waiting for your answer</span>
            {!atBottom && (
              <button type="button" className="jump" onClick={showRequest}>
                Show request
              </button>
            )}
          </p>
        )}
        {shownPlan && <PlanWidget steps={shownPlan.steps} onClose={() => setClosedPlan(planKey(shownPlan))} />}
        {problem && (
          <p className="error composer-error" role="alert">
            {problem}
          </p>
        )}
        <ReplyComposer
          text={text}
          // The mode that the agent reports (the live mode) beats the choice of the draft.
          mode={shownMode(view.liveMode, chosenMode, session.mode)}
          // The chosen model stays after Send: the snapshot of this window holds the model of its load.
          model={shownModel(chosenModel, session.model)}
          draft={draft}
          running={running}
          ready={ready}
          images={images}
          onText={setText}
          onMode={changeMode}
          onModel={changeModel}
          onSend={send}
          onStop={stop}
          onPressCard={() => transcript.current?.pressPrimary() ?? false}
        />
      </Dock>
    </div>
  )
}
