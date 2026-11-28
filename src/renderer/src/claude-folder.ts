/**
 * The Claude folder field of the profile dialog. The field shows the default Claude folder
 * (`<home>\.claude`) until the user picks another folder. The default saves as null, so Aether
 * does not set `CLAUDE_CONFIG_DIR` and Claude Code reads its config as it does without Aether.
 * A picked path equal to the default is the default too, and so is a typed one on save. Typing
 * keeps the raw text, so a subfolder of the default can be typed. A path that a profile already
 * saved stays a saved path, also when it equals the default.
 */
export interface ClaudeFolderField {
  /** True while the field shows the default folder. */
  useDefault: boolean
  /** The path that the user typed or picked, or the saved path. Not used while `useDefault` is true. */
  custom: string
}

export const claudeFolderField = (saved: string | null | undefined): ClaudeFolderField =>
  saved ? { useDefault: false, custom: saved } : { useDefault: true, custom: '' }

/** Windows paths match without case and without a trailing separator. */
const samePath = (a: string, b: string) => {
  const normal = (path: string) => path.trim().replace(/[\\/]+$/, '').toLowerCase()
  return normal(a) === normal(b)
}

/** The field after the user typed in it: the raw text, also when it equals the default. */
export const typedClaudeFolder = (text: string): ClaudeFolderField => ({ useDefault: false, custom: text })

/** The field after the user picked a folder with Browse. */
export const pickedClaudeFolder = (path: string, defaultFolder: string | null): ClaudeFolderField =>
  defaultFolder !== null && samePath(path, defaultFolder)
    ? { useDefault: true, custom: '' }
    : { useDefault: false, custom: path }

/** The text in the field. While the default folder is not known yet, the field is empty. */
export const shownClaudeFolder = (field: ClaudeFolderField, defaultFolder: string | null): string =>
  field.useDefault ? (defaultFolder ?? '') : field.custom

/**
 * The value to save. The default folder, a blank field and a typed default path save as null.
 * `saved` is the folder that the profile has now: it is kept, also when it equals the default.
 */
export function savedClaudeFolder(field: ClaudeFolderField, defaultFolder: string | null, saved: string | null = null): string | null {
  const path = field.custom.trim()
  if (field.useDefault || path === '') return null
  if (path !== saved && defaultFolder !== null && samePath(path, defaultFolder)) return null
  return path
}
