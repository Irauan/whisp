import { ArrowUp, Plus, Square } from 'lucide-react'
import { useEffect, useId, useImperativeHandle, useRef, useState, type CSSProperties, type Ref } from 'react'
import { filterCommands, keepSelection, menuKeyAction, moveSelection, stateText } from '../slash'
import { useCommands } from '../useCommands'
import type { Mode } from '../useProfiles'
import { CommandMenu, rowDomId, type MenuRow } from './CommandMenu'
import { ComposerEditor, type ComposerEditorHandle, type ComposerState, type ComposerValue, type MenuKey } from './ComposerEditor'
import styles from './ReplyComposer.module.css'
import { ModeMenu } from './ModeMenu'
import { ModelMenu } from './ModelMenu'

export type { ComposerValue }

/** The most lines of the text field before it scrolls inside. The only place of this number. */
export const COMPOSER_MAX_LINES = 8

/** What the window can ask of the composer. */
export interface ReplyComposerHandle {
  /** Empties the text field: the text and the command tag. */
  clear(): void
}

/**
 * The composer of the session window, like the composer of the GitHub app (story S8): one rounded
 * box. The text field is 2 lines high at least, and it grows up to `COMPOSER_MAX_LINES` lines. The
 * control row sits inside the box, at its bottom: "Add context" (disabled), the Mode control and the
 * model button at the left, and Send or Stop at the right. There is no row below the box.
 * Enter sends. Shift+Enter adds a line.
 *
 * The text field is an editor with inline tokens (story S1 of m2-slash-menu). A `/` at the start of
 * the text opens the menu of the commands of the agent above the box. Enter and Tab pick the selected
 * row, Escape closes the menu, and Down and Up move the selection. A pick becomes a tag at the start of
 * the text. The window gets the value: the tag and the text after it.
 */
export function ReplyComposer({
  ref,
  sessionId,
  initialText,
  mode,
  model,
  draft,
  running,
  ready,
  onValue,
  onMode,
  onModel,
  onSend,
  onStop
}: {
  ref?: Ref<ReplyComposerHandle>
  sessionId: string
  /** The text that the field starts with: the prompt of a draft. */
  initialText: string
  mode: Mode
  model: string
  /** True while the session is a draft: the user can still choose the mode and the model. */
  draft: boolean
  /** True while a turn runs: the button is Stop. */
  running: boolean
  /** True when Send can send. */
  ready: boolean
  onValue(value: ComposerValue): void
  onMode(mode: Mode): void
  onModel(model: string): void
  onSend(): void
  onStop(): void
}) {
  const editor = useRef<ComposerEditorHandle>(null)
  const menuId = useId()
  const commands = useCommands(sessionId)
  const [state, setState] = useState<ComposerState>({ command: null, text: initialText, slash: null })
  // The query on which Escape closed the menu. The menu opens again when the query changes.
  const [dismissed, setDismissed] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)

  useImperativeHandle(ref, () => ({ clear: () => editor.current?.reset('') }), [])

  const query = state.slash?.query ?? null
  useEffect(() => {
    // A new query starts at the first row. A closed menu forgets the Escape.
    setSelected(null)
    if (query === null) setDismissed(null)
  }, [query])

  const open = query !== null && dismissed !== query
  const shown = open ? filterCommands(commands.commands, query) : []
  const selectedName = keepSelection(shown, selected)
  const rows: MenuRow[] = shown.map((command) => ({
    id: command.name,
    label: `/${command.name}`,
    hint: command.hint,
    description: command.description
  }))

  const activeIndex = rows.findIndex((row) => row.id === selectedName)

  const pick = (name: string) => {
    const command = commands.commands.find((item) => item.name === name)
    if (command) editor.current?.insertCommand({ name: command.name, hint: command.hint, description: command.description })
    editor.current?.focus()
  }

  const onKey = (key: MenuKey, event: KeyboardEvent | null): boolean => {
    switch (menuKeyAction(key, event?.shiftKey === true, open, shown.length)) {
      case 'pick':
        // `pick` needs a row: the action holds only when the menu has rows.
        if (selectedName !== null) pick(selectedName)
        return true
      case 'send':
        // Enter sends, also with no match in the menu: a typed "/review" can always be sent.
        onSend()
        return true
      case 'down':
      case 'up':
        setSelected(moveSelection(shown, selectedName, key === 'down' ? 1 : -1))
        return true
      case 'close':
        setDismissed(query)
        return true
      case 'swallow':
        // With no row, Tab does nothing: the focus stays in the field.
        return true
      case 'pass':
        // Shift+Enter is a line break, also with the menu open.
        return false
    }
  }

  const text = open ? stateText(commands.state, commands.commands.length, shown.length, query) : null

  return (
    <form
      className={styles.composer}
      style={{ '--max-lines': COMPOSER_MAX_LINES } as CSSProperties}
      onSubmit={(event) => {
        event.preventDefault()
        onSend()
      }}
    >
      {open && (
        <div className={styles.menu}>
          <CommandMenu
            menuId={menuId}
            label="Commands"
            rows={rows}
            selected={selectedName}
            stateText={text}
            loading={commands.state === 'loading' && commands.commands.length === 0}
            onSelect={setSelected}
            onPick={pick}
          />
        </div>
      )}
      <div className={styles.box}>
        <ComposerEditor
          ref={editor}
          initialText={initialText}
          placeholder="Reply to Claude"
          controls={rows.length > 0 ? menuId : undefined}
          activeDescendant={activeIndex < 0 ? undefined : rowDomId(menuId, activeIndex)}
          onChange={(next) => {
            setState(next)
            onValue({ command: next.command, text: next.text })
          }}
          onKey={onKey}
        />
        <div className={styles.controls}>
          {/* The name stays "Add context". The title is its description, and its tooltip. */}
          <button type="button" className={styles.plus} aria-label="Add context" title="Coming soon" disabled>
            <Plus size={16} aria-hidden="true" />
          </button>
          <ModeMenu mode={mode} disabled={!draft} above chevron className={styles.control} onChange={onMode} />
          <ModelMenu model={model} disabled={!draft} above chevron className={styles.control} onChange={onModel} />
          <span className={styles.spacer} />
          {running ? (
            <button type="button" className={styles.send} aria-label="Stop" title="Stop" onClick={onStop}>
              <Square size={14} aria-hidden="true" />
            </button>
          ) : (
            <button type="submit" className={styles.send} aria-label="Send" title="Send" disabled={!ready}>
              <ArrowUp size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </form>
  )
}
