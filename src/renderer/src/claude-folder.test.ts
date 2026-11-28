import { describe, expect, it } from 'vitest'
import { claudeFolderField, pickedClaudeFolder, savedClaudeFolder, shownClaudeFolder, typedClaudeFolder } from './claude-folder'

const DEFAULT = 'C:\\Users\\example\\.claude'
const DEFAULT_VARIANTS = [DEFAULT, 'c:\\users\\EXAMPLE\\.claude\\', ` ${DEFAULT}/ `]

describe('Claude folder field', () => {
  it('shows the default folder for a profile without a Claude folder, and saves null', () => {
    const field = claudeFolderField(null)
    expect(shownClaudeFolder(field, DEFAULT)).toBe(DEFAULT)
    expect(savedClaudeFolder(field, DEFAULT)).toBeNull()
  })

  it('shows an empty field while the default folder is not known', () => {
    expect(shownClaudeFolder(claudeFolderField(undefined), null)).toBe('')
  })

  it('shows and saves the saved folder of a profile', () => {
    const field = claudeFolderField('D:\\claude-work')
    expect(shownClaudeFolder(field, DEFAULT)).toBe('D:\\claude-work')
    expect(savedClaudeFolder(field, DEFAULT, 'D:\\claude-work')).toBe('D:\\claude-work')
  })

  it('keeps each typed key, so a subfolder of the default folder can be typed key by key', () => {
    let field = claudeFolderField(null)
    for (const key of '\\work') field = typedClaudeFolder(shownClaudeFolder(field, DEFAULT) + key)
    expect(shownClaudeFolder(field, DEFAULT)).toBe(`${DEFAULT}\\work`)
    expect(savedClaudeFolder(field, DEFAULT)).toBe(`${DEFAULT}\\work`)
  })

  it('saves a typed default folder as null, without case or a trailing separator', () => {
    for (const path of DEFAULT_VARIANTS) expect(savedClaudeFolder(typedClaudeFolder(path), DEFAULT)).toBeNull()
    expect(savedClaudeFolder(typedClaudeFolder('D:\\claude'), DEFAULT)).toBe('D:\\claude')
    expect(savedClaudeFolder(typedClaudeFolder(DEFAULT), null)).toBe(DEFAULT)
  })

  it('turns a picked default folder into the default', () => {
    for (const path of DEFAULT_VARIANTS) {
      const field = pickedClaudeFolder(path, DEFAULT)
      expect(field.useDefault).toBe(true)
      expect(savedClaudeFolder(field, DEFAULT)).toBeNull()
    }
    expect(savedClaudeFolder(pickedClaudeFolder('D:\\claude', DEFAULT), DEFAULT)).toBe('D:\\claude')
  })

  it('keeps a folder that a profile already saved, also when it equals the default folder', () => {
    expect(savedClaudeFolder(claudeFolderField(DEFAULT), DEFAULT, DEFAULT)).toBe(DEFAULT)
  })

  it('saves null for a blank field and trims a typed folder', () => {
    expect(savedClaudeFolder(typedClaudeFolder('  '), DEFAULT)).toBeNull()
    expect(savedClaudeFolder(typedClaudeFolder(' D:\\claude '), DEFAULT)).toBe('D:\\claude')
  })
})
