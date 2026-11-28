import type { AgentCommand } from '../../features/sessions/list-commands/list-commands.contract'

/** The text before the caret that opens the slash menu: a `/` at the start of the text, with the query after it. */
export interface Slash {
  /** The text after the `/`, up to the caret. It can be empty. */
  query: string
}

/**
 * Finds the command that ends at the caret (spec S1, rule 9). The text before the caret must be
 * only spaces, a `/` and the query, with no space in the query: `^\s*\/(\S*)$`. "hi /re" and
 * "/re view" give no match. The text after the caret does not count.
 */
export function findSlash(text: string, caret: number): Slash | null {
  const match = /^\s*\/(\S*)$/.exec(text.slice(0, caret))
  return match ? { query: match[1] ?? '' } : null
}

/**
 * The commands that match the query (spec S1, rule 10): the names that start with it come first,
 * then the names that contain it. Each group keeps the order of the agent, except that a name equal
 * to the query comes first of all (so `/mcp` and Enter pick `mcp`, not `mcp:github:pr`). There is
 * no case. Only the name counts, never the description.
 */
export function filterCommands(commands: readonly AgentCommand[], query: string): AgentCommand[] {
  const needle = query.toLowerCase()
  if (needle === '') return [...commands]
  const exact: AgentCommand[] = []
  const starts: AgentCommand[] = []
  const contains: AgentCommand[] = []
  for (const command of commands) {
    const name = command.name.toLowerCase()
    if (name === needle) exact.push(command)
    else if (name.startsWith(needle)) starts.push(command)
    else if (name.includes(needle)) contains.push(command)
  }
  return [...exact, ...starts, ...contains]
}

/**
 * The selected row after the list or the query changed (spec S1, rule 22): the row with the same
 * name when it is still in the list, else the first row. `null` when there is no row.
 */
export function keepSelection(rows: readonly AgentCommand[], selected: string | null): string | null {
  if (rows.length === 0) return null
  return rows.some((row) => row.name === selected) ? selected : rows[0]!.name
}

/** The name that a key move selects: Down and Up wrap around the list. */
export function moveSelection(rows: readonly AgentCommand[], selected: string | null, step: 1 | -1): string | null {
  if (rows.length === 0) return null
  const at = rows.findIndex((row) => row.name === selected)
  const next = at === -1 ? (step === 1 ? 0 : rows.length - 1) : (at + step + rows.length) % rows.length
  return rows[next]!.name
}

/** What the menu shows when it has no row to select: the state text of the spec, "Error and empty states". */
export function stateText(state: 'loading' | 'ready' | 'no-agent', total: number, shown: number, query: string): string | null {
  if (shown > 0) return null
  // The list has commands, but none matches the query.
  if (total > 0) return `No command matches /${query}.`
  switch (state) {
    case 'loading':
      return 'Loading commands…'
    case 'ready':
      return 'Claude Code offers no commands here.'
    case 'no-agent':
      return 'Commands show when Claude Code runs.'
  }
}

/** What a key does in the composer while the menu can take keys. `pass` leaves the key to the editor. */
export type KeyAction = 'pick' | 'send' | 'down' | 'up' | 'close' | 'swallow' | 'pass'

/**
 * Decides a key of the editor (spec S1, rules 11 and 12). Shift+Enter is a line break, also with the
 * menu open (rule 11 says "Enter (without Shift)"). Enter and Tab pick the selected row. With no row
 * Enter sends the text as usual and Tab does nothing, but it keeps the focus. Down and Up move only
 * while the menu has rows. Escape closes only an open menu.
 */
export function menuKeyAction(key: 'down' | 'up' | 'enter' | 'tab' | 'escape', shift: boolean, open: boolean, rows: number): KeyAction {
  switch (key) {
    case 'enter':
      if (shift) return 'pass'
      return open && rows > 0 ? 'pick' : 'send'
    case 'tab':
      if (!open) return 'pass'
      return rows > 0 ? 'pick' : 'swallow'
    case 'down':
    case 'up':
      return open && rows > 0 ? key : 'pass'
    case 'escape':
      return open ? 'close' : 'pass'
  }
}

/**
 * True when a move of the pointer over a row must select that row. A row that is selected already
 * needs nothing, and a move event with no movement (the browser repeats one after a scroll) must not
 * take the selection back from a key.
 */
export function pointerSelect(selected: string | null, rowId: string, moved: boolean): boolean {
  return moved && selected !== rowId
}
