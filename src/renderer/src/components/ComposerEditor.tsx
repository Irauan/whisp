import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin'
import { PlainTextPlugin } from '@lexical/react/LexicalPlainTextPlugin'
import {
  COMMAND_PRIORITY_HIGH,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_ENTER_COMMAND,
  KEY_ESCAPE_COMMAND,
  KEY_TAB_COMMAND,
  type LexicalEditor
} from 'lexical'
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { $fill, $insertCommand, resetEditor, $keepTagAtStart, $readState, type ComposerState, type ComposerValue } from '../editor-state'
import styles from './ComposerEditor.module.css'
import { CommandNode, type PickedCommand } from './command-node'

export type { ComposerState, ComposerValue, PickedCommand }

/** The keys that the menu can take. The editor sends them first. A line break (Shift+Enter) is not one. */
export type MenuKey = 'down' | 'up' | 'enter' | 'tab' | 'escape'

export interface ComposerEditorHandle {
  focus(): void
  /** Replaces the whole content with this text, and no tag. The caret goes to the end. */
  reset(text: string): void
  /** Replaces the slash at the start of the text, up to the caret, with the tag of the command (rule 13). */
  insertCommand(command: PickedCommand): void
}

/** Sends the state of the editor to the window after each update of the editor. */
function StatePlugin({ onChange }: { onChange(state: ComposerState): void }) {
  const [editor] = useLexicalComposerContext()
  const last = useRef<ComposerState | null>(null)
  const callback = useRef(onChange)
  callback.current = onChange
  useEffect(() => {
    const report = (state: ComposerState) => {
      const before = last.current
      if (before && before.text === state.text && before.command?.name === state.command?.name && before.slash?.query === state.slash?.query && (before.slash === null) === (state.slash === null)) return
      last.current = state
      callback.current(state)
    }
    report(editor.getEditorState().read($readState))
    return editor.registerUpdateListener(({ editorState }) => report(editorState.read($readState)))
  }, [editor])
  return null
}

/** Gives the keys of the menu to the window first. The window answers true when it took the key. */
function KeysPlugin({ onKey }: { onKey(key: MenuKey, event: KeyboardEvent | null): boolean }) {
  const [editor] = useLexicalComposerContext()
  const callback = useRef(onKey)
  callback.current = onKey
  useEffect(() => {
    const take = (key: MenuKey) => (event: KeyboardEvent | null) => {
      // A key of an input method (an IME) is never a key of the menu.
      if (event?.isComposing) return false
      const taken = callback.current(key, event)
      if (taken) event?.preventDefault()
      return taken
    }
    const unregister = [
      editor.registerCommand(KEY_ARROW_DOWN_COMMAND, take('down'), COMMAND_PRIORITY_HIGH),
      editor.registerCommand(KEY_ARROW_UP_COMMAND, take('up'), COMMAND_PRIORITY_HIGH),
      editor.registerCommand(KEY_ENTER_COMMAND, take('enter'), COMMAND_PRIORITY_HIGH),
      editor.registerCommand(KEY_TAB_COMMAND, take('tab'), COMMAND_PRIORITY_HIGH),
      editor.registerCommand(KEY_ESCAPE_COMMAND, take('escape'), COMMAND_PRIORITY_HIGH)
    ]
    return () => unregister.forEach((stop) => stop())
  }, [editor])
  return null
}

/** Keeps the rule "at most one tag, always at the start" (spec S1, rule 16). */
function TagAtStartPlugin() {
  const [editor] = useLexicalComposerContext()
  useEffect(() => editor.registerNodeTransform(CommandNode, $keepTagAtStart), [editor])
  return null
}

/** The handle for the window: focus, reset and the insert of the tag. */
function HandlePlugin({ handle }: { handle: Ref<ComposerEditorHandle> | undefined }) {
  const [editor] = useLexicalComposerContext()
  useImperativeHandle(
    handle,
    () => ({
      focus: () => editor.focus(),
      reset: (text) => {
        const root = editor.getRootElement()
        const focused = root !== null && root.contains(document.activeElement)
        resetEditor(editor, text, focused)
      },
      insertCommand: (command) => editor.update(() => $insertCommand(command))
    }),
    [editor]
  )
  return null
}

export function ComposerEditor({
  ref,
  initialText,
  placeholder,
  controls,
  activeDescendant,
  onChange,
  onKey
}: {
  ref?: Ref<ComposerEditorHandle>
  /** The text that the editor starts with. The window calls `reset` for a later change. */
  initialText: string
  /** The text of the empty editor, with no tag. */
  placeholder: string
  /** The `id` of the menu listbox, while it has rows. */
  controls: string | undefined
  /** The `id` of the selected row of the menu, or undefined. */
  activeDescendant: string | undefined
  onChange(state: ComposerState): void
  onKey(key: MenuKey, event: KeyboardEvent | null): boolean
}) {
  const [command, setCommand] = useState<ComposerValue>({ command: null, text: initialText })
  const field = useRef<HTMLDivElement>(null)
  // The place of the hint: right after the tag, on its line.
  const [hintLeft, setHintLeft] = useState<number | null>(null)

  const showHint = command.command !== null && command.command.hint !== '' && command.text === ''
  useLayoutEffect(() => {
    const tag = field.current?.querySelector<HTMLElement>('[data-command-tag]')
    if (!showHint || !tag || !field.current) return setHintLeft(null)
    setHintLeft(tag.offsetLeft + tag.offsetWidth + 6)
  }, [showHint, command.command?.name])

  return (
    <div className={styles.wrap}>
      <LexicalComposer
        initialConfig={{
          namespace: 'aether-composer',
          nodes: [CommandNode],
          onError: (error: Error) => {
            throw error
          },
          editorState: (editor: LexicalEditor) => editor.update(() => $fill(initialText, false))
        }}
      >
        <PlainTextPlugin
          contentEditable={
            <ContentEditable
              ref={field}
              className={styles.field}
              aria-label="Prompt"
              aria-multiline="true"
              aria-placeholder={placeholder}
              aria-controls={controls}
              aria-activedescendant={activeDescendant}
              aria-autocomplete="list"
              placeholder={<div className={styles.placeholder}>{placeholder}</div>}
            />
          }
          ErrorBoundary={LexicalErrorBoundary}
        />
        <HistoryPlugin />
        <StatePlugin
          onChange={(state) => {
            setCommand({ command: state.command, text: state.text })
            onChange(state)
          }}
        />
        <TagAtStartPlugin />
        <KeysPlugin onKey={onKey} />
        <HandlePlugin handle={ref} />
      </LexicalComposer>
      {showHint && hintLeft !== null && (
        <div className={styles.hint} style={{ left: hintLeft }}>
          {command.command?.hint}
        </div>
      )}
    </div>
  )
}
