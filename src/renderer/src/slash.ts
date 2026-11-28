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
 * then the names that contain it. Each group keeps the order of the agent. There is no case. Only
 * the name counts, never the description.
 */
export function filterCommands(commands: readonly AgentCommand[], query: string): AgentCommand[] {
  const needle = query.toLowerCase()
  if (needle === '') return [...commands]
  const starts: AgentCommand[] = []
  const contains: AgentCommand[] = []
  for (const command of commands) {
    const name = command.name.toLowerCase()
    if (name.startsWith(needle)) starts.push(command)
    else if (name.includes(needle)) contains.push(command)
  }
  return [...starts, ...contains]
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
