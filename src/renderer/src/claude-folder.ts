/**
 * The Claude folder field of the profile dialog. The field shows the default Claude folder
 * (`<home>\.claude`) until the user picks another folder. The default saves as null, so Aether
 * does not set `CLAUDE_CONFIG_DIR` and Claude Code reads its config as it does without Aether.
 * A typed or picked path equal to the default is the default too. A path that a profile already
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

/** The field after the user typed or picked a path. */
export const typedClaudeFolder = (path: string, defaultFolder: string | null): ClaudeFolderField =>
  defaultFolder !== null && samePath(path, defaultFolder)
    ? { useDefault: true, custom: '' }
    : { useDefault: false, custom: path }

/** The text in the field. While the default folder is not known yet, the field is empty. */
export const shownClaudeFolder = (field: ClaudeFolderField, defaultFolder: string | null): string =>
  field.useDefault ? (defaultFolder ?? '') : field.custom

/** The value to save. The default folder and a blank field save as null. */
export const savedClaudeFolder = (field: ClaudeFolderField): string | null =>
  field.useDefault || field.custom.trim() === '' ? null : field.custom.trim()
