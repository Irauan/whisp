import { describe, expect, it } from 'vitest'
import { claudeFolderField, savedClaudeFolder, shownClaudeFolder, typedClaudeFolder } from './claude-folder'

const DEFAULT = 'C:\\Users\\example\\.claude'

describe('Claude folder field', () => {
  it('shows the default folder for a profile without a Claude folder, and saves null', () => {
    const field = claudeFolderField(null)
    expect(shownClaudeFolder(field, DEFAULT)).toBe(DEFAULT)
    expect(savedClaudeFolder(field)).toBeNull()
  })

  it('shows an empty field while the default folder is not known', () => {
    expect(shownClaudeFolder(claudeFolderField(undefined), null)).toBe('')
  })

  it('shows and saves the saved folder of a profile', () => {
    const field = claudeFolderField('D:\\claude-work')
    expect(shownClaudeFolder(field, DEFAULT)).toBe('D:\\claude-work')
    expect(savedClaudeFolder(field)).toBe('D:\\claude-work')
  })

  it('turns a typed or picked default folder into the default, without case or a trailing separator', () => {
    for (const path of [DEFAULT, 'c:\\users\\EXAMPLE\\.claude\\', ` ${DEFAULT}/ `]) {
      const field = typedClaudeFolder(path, DEFAULT)
      expect(field.useDefault).toBe(true)
      expect(savedClaudeFolder(field)).toBeNull()
    }
    expect(savedClaudeFolder(typedClaudeFolder('D:\\claude', DEFAULT))).toBe('D:\\claude')
    expect(savedClaudeFolder(typedClaudeFolder(DEFAULT, null))).toBe(DEFAULT)
  })

  it('keeps a folder that a profile already saved, also when it equals the default folder', () => {
    expect(savedClaudeFolder(claudeFolderField(DEFAULT))).toBe(DEFAULT)
  })

  it('saves null for a blank field and trims a typed folder', () => {
    expect(savedClaudeFolder({ useDefault: false, custom: '  ' })).toBeNull()
    expect(savedClaudeFolder({ useDefault: false, custom: ' D:\\claude ' })).toBe('D:\\claude')
  })
})
