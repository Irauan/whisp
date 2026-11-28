import { describe, expect, it } from 'vitest'
import { filterCommands, menuKeyAction, pointerSelect } from './slash'

const command = (name: string) => ({ name, description: '', hint: '' })

describe('filterCommands, an exact name', () => {
  it('L6: puts the exact name first inside the group of the names that start with the query', () => {
    const list = ['mcp:github:pr', 'mcp-tools', 'mcp', 'MCP-other'].map(command)
    expect(filterCommands(list, 'mcp').map((item) => item.name)).toEqual(['mcp', 'mcp:github:pr', 'mcp-tools', 'MCP-other'])
    expect(filterCommands(list, 'MCP').map((item) => item.name)[0]).toBe('mcp')
  })

  it('keeps the agent order when no name is exact', () => {
    const list = ['x-pr', 'preview', 'pr-b', 'pr-a'].map(command)
    expect(filterCommands(list, 'pr').map((item) => item.name)).toEqual(['preview', 'pr-b', 'pr-a', 'x-pr'])
  })
})

describe('menuKeyAction', () => {
  it('F3: Shift+Enter is a line break, also with the menu open and rows to pick', () => {
    expect(menuKeyAction('enter', true, true, 3)).toBe('pass')
    expect(menuKeyAction('enter', true, false, 0)).toBe('pass')
  })

  it('picks with Enter and Tab when the menu has rows, and sends with Enter when it has none', () => {
    expect(menuKeyAction('enter', false, true, 3)).toBe('pick')
    expect(menuKeyAction('tab', false, true, 3)).toBe('pick')
    expect(menuKeyAction('enter', false, true, 0)).toBe('send')
    expect(menuKeyAction('enter', false, false, 0)).toBe('send')
  })

  it('swallows Tab with no row, so that the focus stays', () => {
    expect(menuKeyAction('tab', false, true, 0)).toBe('swallow')
    expect(menuKeyAction('tab', false, false, 0)).toBe('pass')
  })

  it('moves with Down and Up only while the menu has rows, and closes with Escape only while it is open', () => {
    expect(menuKeyAction('down', false, true, 2)).toBe('down')
    expect(menuKeyAction('up', false, true, 2)).toBe('up')
    expect(menuKeyAction('down', false, true, 0)).toBe('pass')
    expect(menuKeyAction('down', false, false, 2)).toBe('pass')
    expect(menuKeyAction('escape', false, true, 0)).toBe('close')
    expect(menuKeyAction('escape', false, false, 0)).toBe('pass')
  })
})

describe('pointerSelect', () => {
  it('F1: a hover on the row that is already selected selects nothing, so a later key move still scrolls', () => {
    expect(pointerSelect('a', 'a', true)).toBe(false)
  })

  it('selects the row under a pointer that moved, and ignores a move event with no movement', () => {
    expect(pointerSelect('a', 'b', true)).toBe(true)
    expect(pointerSelect('a', 'b', false)).toBe(false)
  })
})
