import { $applyNodeReplacement, DecoratorNode, type EditorConfig, type LexicalNode, type NodeKey, type SerializedLexicalNode, type Spread } from 'lexical'
import type { ReactNode } from 'react'
import { CommandTag } from './CommandTag'

/** The command that the user picked from the slash menu: what the tag shows, and what the placeholder needs. */
export interface PickedCommand {
  name: string
  /** The hint of the command, for the placeholder while no text follows the tag. `""` when it has none. */
  hint: string
  description: string
}

export type SerializedCommandNode = Spread<{ command: PickedCommand }, SerializedLexicalNode>

/**
 * The command tag of the editor (spec S1, rules 13 to 17): one inline token at the start of the text.
 * It is atomic: a decorator node that the caret steps over, and that one Backspace removes. It adds
 * no text to the value of the editor: the name goes to the agent as `/<name>` by the send path.
 */
export class CommandNode extends DecoratorNode<ReactNode> {
  __command: PickedCommand

  static getType(): string {
    return 'command'
  }

  static clone(node: CommandNode): CommandNode {
    return new CommandNode(node.__command, node.__key)
  }

  static importJSON(serialized: SerializedCommandNode): CommandNode {
    return $createCommandNode(serialized.command)
  }

  constructor(command: PickedCommand, key?: NodeKey) {
    super(key)
    this.__command = command
  }

  exportJSON(): SerializedCommandNode {
    return { ...super.exportJSON(), type: 'command', version: 1, command: this.__command }
  }

  getCommand(): PickedCommand {
    return this.__command
  }

  createDOM(_config: EditorConfig): HTMLElement {
    const element = document.createElement('span')
    element.contentEditable = 'false'
    element.dataset.commandTag = this.__command.name
    return element
  }

  updateDOM(): false {
    return false
  }

  getTextContent(): string {
    return ''
  }

  isInline(): true {
    return true
  }

  /**
   * False: the arrow keys step over the tag as over one character, and the caret never stops beside it
   * as a node selection that blocks typing (rule 17). Backspace after the tag still removes it.
   */
  isKeyboardSelectable(): boolean {
    return false
  }

  decorate(): ReactNode {
    return <CommandTag name={this.__command.name} description={this.__command.description} />
  }
}

export function $createCommandNode(command: PickedCommand): CommandNode {
  return $applyNodeReplacement(new CommandNode(command))
}

export function $isCommandNode(node: LexicalNode | null | undefined): node is CommandNode {
  return node instanceof CommandNode
}
