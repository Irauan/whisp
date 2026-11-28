import {
  CLEAR_HISTORY_COMMAND,
  type LexicalEditor,
  $createLineBreakNode,
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isParagraphNode,
  $isRangeSelection,
  $isTextNode,
  $setSelection,
  type LexicalNode,
  type PointType
} from 'lexical'
import { $createCommandNode, $isCommandNode, type CommandNode, type PickedCommand } from './components/command-node'
import { findSlash, type Slash } from './slash'

/*
 * The functions of the composer editor that read and change its content (story S1 of m2-slash-menu).
 * They run inside `editor.update` or `editorState.read` and use no DOM, so a unit test runs them
 * with a headless editor.
 */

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

/**
 * Fills the editor with the lines of a text: text and line breaks, in one paragraph. The caret goes
 * to the end only when `caret` is true: a selection that an update sets would give the focus to
 * an editor that does not have it. The text area of m1 never took the focus by itself.
 */
export function $fill(text: string, caret: boolean): void {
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

/**
 * Replaces the whole content with a text, and clears the undo history: after Send, an undo must not
 * bring back the message that was sent. The history clears BEFORE the update. The history plugin then
 * takes the new state as its current state, so the next edit of the user makes an undo step back to it.
 * A clear after the update would leave no current state, and the next edit would make no step (N1).
 */
export function resetEditor(editor: LexicalEditor, text: string, caret: boolean): void {
  editor.dispatchCommand(CLEAR_HISTORY_COMMAND, undefined)
  editor.update(() => $fill(text, caret))
}

/** The text before a point, in the order of the document. A tag counts as no text. */
export function $textBefore(point: PointType): string {
  const root = $getRoot()
  const target = point.getNode()
  let text = ''
  for (const paragraph of root.getChildren()) {
    if (!$isParagraphNode(paragraph)) continue
    if (paragraph.is(target) && point.type === 'element') {
      return (
        text +
        paragraph
          .getChildren()
          .slice(0, point.offset)
          .map((node) => node.getTextContent())
          .join('')
      )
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
export function $readState(): ComposerState {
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

/** Removes the text before the caret, which is the slash with its query, and puts the tag there, with the caret after it. */
export function $insertCommand(command: PickedCommand): void {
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

/**
 * The transform of a tag (spec S1, rule 16: a message has at most one tag, always at the start). The
 * caret can stand before the tag, so a letter can come before it: this moves the tag back to the
 * first place. A second tag, which no key can make, is removed.
 */
export function $keepTagAtStart(node: CommandNode): void {
  const head = $getRoot().getFirstChild()
  if (!$isParagraphNode(head)) return
  const first = head.getFirstChild()
  if (first === null || first.is(node)) return
  if ($isCommandNode(first)) node.remove()
  else first.insertBefore(node)
}
