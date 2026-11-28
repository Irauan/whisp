import { Loader } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import styles from './CommandMenu.module.css'

/** One row of the menu. The slash menu and, later, the file menu of story S4 share it. */
export interface MenuRow {
  /** Unique in the list. It names the row for the selection. */
  id: string
  /** The bold text, with its `/` or `@`. */
  label: string
  /** The muted text after the label, or `""`. */
  hint: string
  /** The muted text after the hint, or `""`. One line, with the full text as its tooltip. */
  description: string
  icon?: ReactNode
}

/** The id of the row `id` in the page. The editor points at it with `aria-activedescendant`. */
export const rowDomId = (menuId: string, id: string) => `${menuId}-row-${id.replaceAll(/[^A-Za-z0-9_-]/g, '_')}`

/**
 * The menu above the composer box, at its full width (spec S1, "Screens"). With rows it is a
 * listbox named `label`. With no row it shows a state text: a spinner and "Loading commands…", or
 * a sentence. A key move scrolls the selected row into view. The mouse never moves the caret out of
 * the text field: a press on the menu does not take the focus.
 */
export function CommandMenu({
  menuId,
  label,
  rows,
  selected,
  stateText,
  loading,
  onSelect,
  onPick
}: {
  menuId: string
  label: string
  rows: readonly MenuRow[]
  /** The `id` of the selected row, or null. */
  selected: string | null
  /** The text to show when `rows` is empty. */
  stateText: string | null
  /** True when the state text is a wait: it shows a spinner. */
  loading: boolean
  /** The pointer is over a row: it becomes the selected row. */
  onSelect(id: string): void
  onPick(id: string): void
}) {
  // The row that the pointer selected last. A hover selects a row, and it must not scroll the list. Only a key move scrolls.
  const byPointer = useRef<string | null>(null)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (selected === null) return
    if (byPointer.current === selected) {
      byPointer.current = null
      return
    }
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  if (rows.length === 0) {
    return (
      <div className={styles.state} role="status" onMouseDown={(event) => event.preventDefault()}>
        {loading && <Loader size={16} className="spin" aria-hidden="true" />}
        <span>{stateText}</span>
      </div>
    )
  }

  return (
    <div ref={list} id={menuId} className={styles.menu} role="listbox" aria-label={label} onMouseDown={(event) => event.preventDefault()}>
      {rows.map((row) => (
        <div
          key={row.id}
          id={rowDomId(menuId, row.id)}
          className={styles.row}
          role="option"
          aria-selected={row.id === selected}
          onMouseMove={(event) => {
            // A pointer that rests over a row while a key scrolls the list must not take the selection back:
            // the browser then repeats a move event with no movement.
            if ((event.movementX === 0 && event.movementY === 0) || byPointer.current === row.id) return
            byPointer.current = row.id
            onSelect(row.id)
          }}
          onClick={() => onPick(row.id)}
        >
          {row.icon}
          <span className={styles.label}>{row.label}</span>
          {row.hint !== '' && <span className={styles.hint}>{row.hint}</span>}
          {row.description !== '' && (
            <span className={styles.description} title={row.description}>
              {row.description}
            </span>
          )}
        </div>
      ))}
    </div>
  )
}
