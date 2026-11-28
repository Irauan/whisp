import { X } from 'lucide-react'
import type { ComposerImage } from '../useComposerImages'
import { imageName } from '../image-view'
import styles from './ImageStrip.module.css'

/**
 * The thumbnails of the images that the user pasted into a composer (story S2 of m1b-next-step). The row sits inside the
 * composer box, above the text, and wraps to more rows. Each thumbnail is a 56 px square with its picture (a `data:` URL,
 * as the CSP allows) and a button "Remove image <n>" at its top right. The button shows on hover and on focus, but it
 * stays in the tab order and in the accessibility tree.
 */
export function ImageStrip({ images, onRemove }: { images: readonly ComposerImage[]; onRemove(key: string): void }) {
  if (images.length === 0) return null
  return (
    <ul className={styles.strip} aria-label="Images">
      {images.map((image, index) => (
        <li key={image.key} className={styles.thumb} title={image.name}>
          {image.dataUrl !== null && <img className={styles.picture} src={image.dataUrl} alt={imageName(index)} />}
          <button type="button" className={styles.remove} aria-label={`Remove ${imageName(index).toLowerCase()}`} onClick={() => onRemove(image.key)}>
            <X size={11} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * The line under the composer box that says why a paste or a send did not take an image. It has its own × ("Close").
 * The text sits in its own element, so a test finds the line by its text and its button together.
 */
export function ImageLine({ text, onClose }: { text: string; onClose(): void }) {
  return (
    <div className={styles.line} role="alert">
      <span className={styles.text}>{text}</span>
      <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
        <X size={12} aria-hidden="true" />
      </button>
    </div>
  )
}
