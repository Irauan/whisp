import { Package } from 'lucide-react'
import styles from './CommandTag.module.css'

/**
 * The tag of a command: a pill with a border, one icon for all commands and the name as the agent
 * gives it, without the `/` (spec S1, rules 13 and 14, choice 5A). The tooltip is the description.
 * The composer and the transcript show the same tag.
 */
export function CommandTag({ name, description }: { name: string; description: string }) {
  return (
    <span className={styles.tag} title={description === '' ? undefined : description}>
      <Package size={13} aria-hidden="true" />
      {name}
    </span>
  )
}
