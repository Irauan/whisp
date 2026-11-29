import { Check, ChevronDown, ChevronRight, CircleDashed, Loader, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { elapsedText, hasDetails, isRunningTool, labelOf, summaryOf, type Tool, type ToolCall } from '../tool-groups'

const TOOL_STATUS: Record<Tool['status'], string> = {
  pending: 'Pending',
  in_progress: 'Running',
  completed: 'Completed',
  failed: 'Failed'
}

function ToolIcon({ status, running }: { status: Tool['status']; running: boolean }) {
  switch (status) {
    case 'completed':
      return <Check size={14} aria-hidden="true" />
    case 'failed':
      return <X size={14} aria-hidden="true" />
    case 'in_progress':
      // A call that no turn runs (left open by a crash) shows no spinner.
      return running ? <Loader size={14} className="spin" aria-hidden="true" /> : <CircleDashed size={14} aria-hidden="true" />
    case 'pending':
      return <CircleDashed size={14} aria-hidden="true" />
  }
}

/**
 * One call of a group. The row keeps the role `group` and the name of the title, so a locator that finds a row by its
 * title finds only this element. A row with a description or an output is a button that opens its details under it:
 * the title (for a command, the command) and the output, both in monospace.
 */
function ToolRow({ call, live }: { call: ToolCall; live: boolean }) {
  const [open, setOpen] = useState(false)
  const { entry } = call
  const label = labelOf(entry)
  const expandable = hasDetails(entry)
  const content = (
    <>
      {expandable ? open ? <ChevronDown size={14} className="tool-chevron" aria-hidden="true" /> : <ChevronRight size={14} className="tool-chevron" aria-hidden="true" /> : <span className="tool-chevron" aria-hidden="true" />}
      <ToolIcon status={entry.status} running={isRunningTool(entry, live)} />
      <span className={label === entry.title ? 'tool-title' : 'tool-label'}>{label}</span>
      <span className="tool-status">{TOOL_STATUS[entry.status]}</span>
    </>
  )
  return (
    <>
      <div
        role="group"
        aria-label={entry.title}
        className={`tool ${entry.status === 'completed' ? 'tool-done' : entry.status === 'failed' ? 'tool-failed' : ''}`}
      >
        {expandable ? (
          <button type="button" className="tool-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
            {content}
          </button>
        ) : (
          <div className="tool-toggle">{content}</div>
        )}
      </div>
      {expandable && open && (
        <div className="tool-details">
          <pre className="tool-command">{entry.title}</pre>
          {entry.output !== undefined && entry.output !== '' && <pre className={`tool-output ${entry.status === 'failed' ? 'tool-output-failed' : ''}`}>{entry.output}</pre>}
        </div>
      )}
    </>
  )
}

/**
 * The seconds that a group shows while a call of it runs, as the text "4 s". It counts from the moment this window
 * first saw a running call of the group, and the group keeps no time of its own: Aether saves none. Null when no call
 * runs.
 */
function useRunningTime(running: boolean): string | null {
  const [since, setSince] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (!running) {
      setSince(null)
      return
    }
    const start = Date.now()
    setSince(start)
    setNow(start)
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [running])
  if (!running) return null
  return elapsedText(since === null ? 0 : now - since)
}

/**
 * A run of tool calls as one line (story S3 of m1b-next-step): a chevron, the summary and, while a call runs, a spinner
 * and the time. The line is a button with `aria-expanded`. The rows stay in the page when the group is closed, with the
 * attribute `hidden`, so they are out of the accessibility tree. The group wrapper has no role and no name.
 */
export function ToolGroup({ calls, live, open, onToggle }: { calls: ToolCall[]; live: boolean; open: boolean; onToggle(open: boolean): void }) {
  const entries = calls.map((call) => call.entry)
  const running = entries.some((entry) => isRunningTool(entry, live))
  const time = useRunningTime(running)
  return (
    <div className="tool-group">
      <button type="button" className="tool-group-line" aria-expanded={open} onClick={() => onToggle(!open)}>
        {open ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
        {running && <Loader size={14} className="spin" aria-hidden="true" />}
        <span>{summaryOf(entries, live)}</span>
        {time !== null && (
          <>
            {' '}
            <span className="tool-time">{time}</span>
          </>
        )}
      </button>
      <div className="tool-group-body" hidden={!open}>
        {calls.map((call) => (
          <ToolRow key={call.id} call={call} live={live} />
        ))}
      </div>
    </div>
  )
}
