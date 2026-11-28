import { describe, expect, it } from 'vitest'
import { filterCommands, findSlash, keepSelection, moveSelection, stateText } from './slash'

const command = (name: string) => ({ name, description: '', hint: '' })
const ROWS = ['review', 'compact', 'mcp'].map(command)

describe('findSlash', () => {
  it('reads only the text before the caret', () => {
    expect(findSlash('/re view', 3)).toEqual({ query: 're' })
    expect(findSlash('/', 1)).toEqual({ query: '' })
    expect(findSlash('', 0)).toBeNull()
  })

  it('S1-11: a text with other text before the slash is no command', () => {
    expect(findSlash('review /', 8)).toBeNull()
    expect(findSlash('a\n/re', 5)).toBeNull()
    expect(findSlash('\n/re', 4)).toEqual({ query: 're' })
  })
})

describe('filterCommands', () => {
  it('gives every command for an empty query, as a new array', () => {
    const result = filterCommands(ROWS, '')
    expect(result).toEqual(ROWS)
    expect(result).not.toBe(ROWS)
  })
})

describe('keepSelection and moveSelection', () => {
  it('S1-7: keeps the name while it is in the list, else goes to the first row', () => {
    expect(keepSelection(ROWS, 'compact')).toBe('compact')
    expect(keepSelection(ROWS.filter((row) => row.name !== 'compact'), 'compact')).toBe('review')
    expect(keepSelection(ROWS, null)).toBe('review')
    expect(keepSelection([], 'compact')).toBeNull()
  })

  it('wraps at both ends', () => {
    expect(moveSelection(ROWS, 'mcp', 1)).toBe('review')
    expect(moveSelection(ROWS, 'review', -1)).toBe('mcp')
    expect(moveSelection(ROWS, 'review', 1)).toBe('compact')
    expect(moveSelection(ROWS, null, -1)).toBe('mcp')
    expect(moveSelection([], 'review', 1)).toBeNull()
  })
})

describe('stateText', () => {
  it('names each state with no row, as the spec table does', () => {
    expect(stateText('ready', 3, 2, 're')).toBeNull()
    expect(stateText('ready', 3, 0, 'zzz')).toBe('No command matches /zzz.')
    expect(stateText('loading', 3, 0, 'zzz')).toBe('No command matches /zzz.')
    expect(stateText('loading', 0, 0, '')).toBe('Loading commands…')
    expect(stateText('ready', 0, 0, '')).toBe('Claude Code offers no commands here.')
    expect(stateText('no-agent', 0, 0, '')).toBe('Commands show when Claude Code runs.')
  })
})
