import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CommandMenu, rowDomId } from './CommandMenu'

const row = (id: string) => ({ id, label: `/${id}`, hint: '', description: '' })

describe('CommandMenu', () => {
  it('L1: the ids of the rows differ, also for names that only differ in a character that an id cannot hold', () => {
    expect(rowDomId('m', 0)).not.toBe(rowDomId('m', 1))
    const html = renderToStaticMarkup(
      createElement(CommandMenu, {
        menuId: 'menu',
        label: 'Commands',
        rows: [row('mcp:x'), row('mcp_x')],
        selected: 'mcp:x',
        stateText: null,
        loading: false,
        onSelect: () => undefined,
        onPick: () => undefined
      })
    )
    const ids = [...html.matchAll(/role="option"/g)].length === 2 ? [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]!) : []
    // The listbox has its own id, and each row has one.
    expect(ids).toHaveLength(3)
    expect(new Set(ids).size).toBe(3)
  })

  it('marks only the selected row, and shows the state text when there is no row', () => {
    const html = renderToStaticMarkup(
      createElement(CommandMenu, { menuId: 'menu', label: 'Commands', rows: [row('a'), row('b')], selected: 'b', stateText: null, loading: false, onSelect: () => undefined, onPick: () => undefined })
    )
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1)
    expect(html.match(/aria-selected="false"/g)).toHaveLength(1)
    const empty = renderToStaticMarkup(
      createElement(CommandMenu, { menuId: 'menu', label: 'Commands', rows: [], selected: null, stateText: 'No command matches /zzz.', loading: false, onSelect: () => undefined, onPick: () => undefined })
    )
    expect(empty).toContain('No command matches /zzz.')
  })
})
