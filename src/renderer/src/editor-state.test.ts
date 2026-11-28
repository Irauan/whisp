import { createEmptyHistoryState, registerHistory } from '@lexical/history'
import { $createTextNode, $getRoot, $getSelection, $isParagraphNode, $isNodeSelection, $isRangeSelection, $isTextNode, createEditor, UNDO_COMMAND, type LexicalEditor } from 'lexical'
import { describe, expect, it } from 'vitest'
import { $createCommandNode, $isCommandNode, CommandNode } from './components/command-node'
import { $fill, $insertCommand, $keepTagAtStart, $readState, resetEditor } from './editor-state'

const REVIEW = { name: 'review', hint: '[pr]', description: 'Review a pull request.' }
const COMPACT = { name: 'compact', hint: '', description: 'Keep a summary.' }

/** A headless editor with the command node and the rule of the tag, filled with a text. The caret is at its end. */
function editorWith(text: string): LexicalEditor {
  const editor = createEditor({
    namespace: 'test',
    nodes: [CommandNode],
    onError: (error) => {
      throw error
    }
  })
  editor.registerNodeTransform(CommandNode, $keepTagAtStart)
  editor.update(() => $fill(text, true), { discrete: true })
  return editor
}

const read = (editor: LexicalEditor) => editor.getEditorState().read($readState)
const update = (editor: LexicalEditor, change: () => void) => editor.update(change, { discrete: true })
const type = (editor: LexicalEditor, text: string) =>
  update(editor, () => {
    const selection = $getSelection()
    if ($isRangeSelection(selection)) selection.insertText(text)
  })

/** The kinds of the children of the first paragraph: the name of a tag, or "text". */
const shape = (editor: LexicalEditor) =>
  editor.getEditorState().read(() => {
    const head = $getRoot().getFirstChild()
    return $isParagraphNode(head) ? head.getChildren().map((node) => ($isCommandNode(node) ? `tag:${node.getCommand().name}` : node.getTextContent())) : []
  })

describe('$readState', () => {
  it('S1-4: finds the slash only at the start of the text, up to the caret', () => {
    expect(read(editorWith('/re')).slash).toEqual({ query: 're' })
    expect(read(editorWith('  /re')).slash).toEqual({ query: 're' })
    expect(read(editorWith('hi /re')).slash).toBeNull()
    expect(read(editorWith('/re view')).slash).toBeNull()
  })

  it('reads the lines of the text with \\n and no tag', () => {
    expect(read(editorWith('one\ntwo'))).toEqual({ command: null, text: 'one\ntwo', slash: null })
  })
})

describe('$insertCommand', () => {
  it('B2: a pick on "/co" gives the tag and no text, with no slash and no menu', () => {
    const editor = editorWith('/co')
    update(editor, () => $insertCommand(COMPACT))
    expect(read(editor)).toEqual({ command: COMPACT, text: '', slash: null })
    expect(shape(editor)).toEqual(['tag:compact'])
  })

  it('B2: the text typed after the tag follows it, and the tag stays', () => {
    const editor = editorWith('/co')
    update(editor, () => $insertCommand(COMPACT))
    type(editor, 'now')
    expect(read(editor)).toEqual({ command: COMPACT, text: 'now', slash: null })
    expect(shape(editor)).toEqual(['tag:compact', 'now'])
  })

  it('keeps the text after the caret: a pick in "/co|mpact now" does not eat what follows', () => {
    const editor = editorWith('/compact now')
    update(editor, () => {
      const first = $getRoot().getFirstChild()
      if (!$isParagraphNode(first)) throw new Error('no paragraph')
      const text = first.getFirstChild()
      if (!$isTextNode(text)) throw new Error('no text')
      // The caret after "/co".
      text.select(3, 3)
      $insertCommand(COMPACT)
    })
    expect(read(editor).command?.name).toBe('compact')
    expect(read(editor).text).toBe('mpact now')
  })

  it('S1-11: with a tag in place, a "/" is plain text and gives no slash', () => {
    const editor = editorWith('/co')
    update(editor, () => $insertCommand(COMPACT))
    type(editor, '/')
    expect(read(editor)).toEqual({ command: COMPACT, text: '/', slash: null })
  })

  it('S1-10: the hint of the picked command stays in the value for the placeholder', () => {
    const editor = editorWith('/')
    update(editor, () => $insertCommand(REVIEW))
    expect(read(editor).command).toEqual(REVIEW)
    expect(read(editor).text).toBe('')
  })
})

describe('$keepTagAtStart', () => {
  it('rule 16: a text that comes before the tag leaves the tag at the start, and the command stays', () => {
    const editor = editorWith('/')
    update(editor, () => $insertCommand(REVIEW))
    update(editor, () => {
      const head = $getRoot().getFirstChild()
      if (!$isParagraphNode(head)) throw new Error('no paragraph')
      head.getFirstChild()?.insertBefore($createTextNode('x'))
    })
    expect(shape(editor)).toEqual(['tag:review', 'x'])
    expect(read(editor)).toEqual({ command: REVIEW, text: 'x', slash: null })
  })

  it('rule 16: a second tag is removed', () => {
    const editor = editorWith('/')
    update(editor, () => $insertCommand(REVIEW))
    update(editor, () => {
      const head = $getRoot().getFirstChild()
      if (!$isParagraphNode(head)) throw new Error('no paragraph')
      head.append($createCommandNode(COMPACT))
    })
    expect(shape(editor)).toEqual(['tag:review'])
  })

  it('moves a tag that sits in the middle of the text to the start', () => {
    const editor = editorWith('')
    update(editor, () => {
      const head = $getRoot().getFirstChild()
      if (!$isParagraphNode(head)) throw new Error('no paragraph')
      head.append($createTextNode('hello'), $createCommandNode(COMPACT))
    })
    expect(shape(editor)).toEqual(['tag:compact', 'hello'])
  })
})

describe('resetEditor', () => {
  const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

  it('L5: after a reset an undo brings back nothing, where a plain fill would bring back the sent text', async () => {
    const withHistory = (text: string) => {
      const editor = editorWith(text)
      registerHistory(editor, createEmptyHistoryState(), 0)
      return editor
    }
    // The control: a plain fill leaves the typed text in the undo history.
    const plain = withHistory('')
    type(plain, 'hello')
    await settle()
    plain.update(() => $fill('', false))
    await settle()
    plain.dispatchCommand(UNDO_COMMAND, undefined)
    await settle()
    expect(read(plain).text).toBe('hello')

    const cleared = withHistory('')
    type(cleared, 'hello')
    await settle()
    resetEditor(cleared, '', false)
    await settle()
    expect(read(cleared).text).toBe('')
    cleared.dispatchCommand(UNDO_COMMAND, undefined)
    await settle()
    expect(read(cleared).text).toBe('')
  })

  const sentThen = async (typed: string) => {
    const editor = editorWith('')
    registerHistory(editor, createEmptyHistoryState(), 0)
    type(editor, 'first message')
    await settle()
    resetEditor(editor, '', true)
    await settle()
    if (typed !== '') {
      type(editor, typed)
      await settle()
    }
    editor.dispatchCommand(UNDO_COMMAND, undefined)
    await settle()
    return read(editor).text
  }

  it('N1 (a): after Send, an undo gives an empty field and never the sent message', async () => {
    expect(await sentThen('')).toBe('')
  })

  it('N1 (b): after Send, text that the user types makes an undo step: an undo gives the empty field', async () => {
    expect(await sentThen('abc')).toBe('')
  })

  it('N1 (c): a second edit after Send is one more step: undo, then undo again, stays empty', async () => {
    const editor = editorWith('')
    registerHistory(editor, createEmptyHistoryState(), 0)
    type(editor, 'first message')
    await settle()
    resetEditor(editor, '', true)
    await settle()
    type(editor, 'ab')
    await settle()
    type(editor, 'c')
    await settle()
    editor.dispatchCommand(UNDO_COMMAND, undefined)
    await settle()
    expect(read(editor).text).toBe('ab')
    editor.dispatchCommand(UNDO_COMMAND, undefined)
    await settle()
    expect(read(editor).text).toBe('')
  })
})

describe('F2 and rule 17: the caret steps over the tag', () => {
  const moves = (editor: LexicalEditor, backward: boolean) => {
    editor.update(
      () => {
        const selection = $getSelection()
        if ($isRangeSelection(selection)) selection.modify('move', backward, 'character')
      },
      { discrete: true }
    )
    return editor.read(() => ($isNodeSelection($getSelection()) ? 'node' : 'range'))
  }

  it('an arrow key beside the tag gives a caret in the text and never a node selection of the tag, and typing continues', () => {
    const editor = editorWith('/')
    update(editor, () => $insertCommand(REVIEW))
    // ArrowLeft: the caret goes before the tag.
    expect(moves(editor, true)).toBe('range')
    // ArrowRight: the caret goes after the tag.
    expect(moves(editor, false)).toBe('range')
    type(editor, 'y')
    expect(read(editor)).toEqual({ command: REVIEW, text: 'y', slash: null })
    expect(shape(editor)).toEqual(['tag:review', 'y'])
  })

  it('the tag is not keyboard selectable', () => {
    const editor = editorWith('/')
    update(editor, () => $insertCommand(REVIEW))
    const selectable = editor.read(() => {
      const first = $getRoot().getFirstChild()
      const tag = $isParagraphNode(first) ? first.getFirstChild() : null
      return $isCommandNode(tag) ? tag.isKeyboardSelectable() : null
    })
    expect(selectable).toBe(false)
  })
})
