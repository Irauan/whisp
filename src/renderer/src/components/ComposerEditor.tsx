import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin'
import { PlainTextPlugin } from '@lexical/react/LexicalPlainTextPlugin'
import {
  $createLineBreakNode,
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isParagraphNode,
  $isRangeSelection,
  $isTextNode,
  $setSelection,
  COMMAND_PRIORITY_HIGH,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_ENTER_COMMAND,
  KEY_ESCAPE_COMMAND,
  KEY_TAB_COMMAND,
  type LexicalEditor,
  type LexicalNode,
  type PointType
} from 'lexical'
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { findSlash, type Slash } from '../slash'
import styles from './ComposerEditor.module.css'
import { $createCommandNode, $isCommandNode, CommandNode, type PickedCommand } from './command-node'

export type { PickedCommand }

/** The content of the editor as the window sends it: the command tag, if any, and the text after it. */
export interface ComposerValue {
  /** The command tag at the start of the text, or null. */
  command: PickedCommand | null
  /** The text after the tag, or all the text when there is no tag. A line break is `\n`. */
  text: string
}

/** What the editor tells the window after each change of its content or its caret. */
export interface ComposerState extends ComposerValue {
  /** The command that ends at the caret and opens the slash menu, or null. Always null with a tag in place (rule 16). */
  slash: Slash | null
}

/** The keys that the menu can take. The editor sends them first. A line break (Shift+Enter) is not one. */
export type MenuKey = 'down' | 'up' | 'enter' | 'tab' | 'escape'

export interface ComposerEditorHandle {
  focus(): void
  /** Replaces the whole content with this text, and no tag. The caret goes to the end. */
  reset(text: string): void
  /** Replaces the slash at the start of the text, up to the caret, with the tag of the command (rule 13). */
  insertCommand(command: PickedCommand): void
}

/**
 * Fills the editor with the lines of a text: text and line breaks, in one paragraph. The caret goes
 * to the end only when `caret` is true: a selection that an update sets would give the focus to
 * an editor that does not have it. The text area of m1 never took the focus by itself.
 */
function $fill(text: string, caret: boolean): void {
  const root = $getRoot()
  root.clear()
  const paragraph = $createParagraphNode()
  text.split('\n').forEach((line, index) => {
    if (index > 0) paragraph.append($createLineBreakNode())
    if (line !== '') paragraph.append($createTextNode(line))
  })
  root.append(paragraph)
  if (caret) paragraph.selectEnd()
  else $setSelection(null)
}

/** The length of the text before a point, in the order of the document. A tag counts as no text. */
function $textBefore(point: PointType): string {
  const root = $getRoot()
  const target = point.getNode()
  let text = ''
  const paragraphs = root.getChildren()
  for (const paragraph of paragraphs) {
    if (!$isParagraphNode(paragraph)) continue
    if (paragraph.is(target) && point.type === 'element') {
      return text + paragraph.getChildren().slice(0, point.offset).map((node) => node.getTextContent()).join('')
    }
    for (const node of paragraph.getChildren()) {
      if (node.is(target)) return text + ($isTextNode(node) ? node.getTextContent().slice(0, point.offset) : '')
      text += node.getTextContent()
    }
    text += '\n'
  }
  return text
}

/** Reads the content and the caret of the editor. It runs inside `editorState.read` or `editor.update`. */
function $readState(): ComposerState {
  const root = $getRoot()
  const head = root.getFirstChild()
  const first = $isParagraphNode(head) ? head.getFirstChild() : null
  const command = $isCommandNode(first) ? first.getCommand() : null
  const text = root.getTextContent()
  const selection = $getSelection()
  let slash: Slash | null = null
  if (command === null && $isRangeSelection(selection) && selection.isCollapsed()) {
    const before = $textBefore(selection.anchor)
    slash = findSlash(before, before.length)
  }
  return { command, text, slash }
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

/**
 * Keeps the rule "a message has at most one tag, always at the start" (spec S1, rule 16). The caret
 * can stand before the tag, so a letter can come before it: the transform then moves the tag back to
 * the first place. A second tag, which no key can make, is removed.
 */
function TagAtStartPlugin() {
  const [editor] = useLexicalComposerContext()
  useEffect(
    () =>
      editor.registerNodeTransform(CommandNode, (node) => {
        const head = $getRoot().getFirstChild()
        if (!$isParagraphNode(head)) return
        const first = head.getFirstChild()
        if (first === null || first.is(node)) return
        if ($isCommandNode(first)) node.remove()
        else first.insertBefore(node)
      }),
    [editor]
  )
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
        editor.update(() => $fill(text, focused))
      },
      insertCommand: (command) => editor.update(() => $insertCommand(command))
    }),
    [editor]
  )
  return null
}

/** Removes the text before the caret, which is the slash with its query, and puts the tag there, with the caret after it. */
function $insertCommand(command: PickedCommand): void {
  const selection = $getSelection()
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) return
  const head = $getRoot().getFirstChild()
  if (!$isParagraphNode(head)) return
  const anchor = selection.anchor
  const node = anchor.getNode()
  // The nodes before the caret in the paragraph are the slash text, and maybe spaces or a line break before it.
  let before: LexicalNode[]
  if (anchor.type === 'element') before = head.getChildren().slice(0, anchor.offset)
  else {
    const siblings = node.getPreviousSiblings()
    before = siblings
    if ($isTextNode(node)) {
      const rest = node.getTextContent().slice(anchor.offset)
      if (rest === '') before = [...siblings, node]
      else node.setTextContent(rest)
    }
  }
  for (const item of before) item.remove()
  const tag = $createCommandNode(command)
  const next = head.getFirstChild()
  if (next === null) head.append(tag)
  else next.insertBefore(tag)
  tag.selectNext(0, 0)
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
