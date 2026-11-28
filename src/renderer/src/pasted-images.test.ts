import { describe, expect, it } from 'vitest'
import { base64Of, filesOfClipboard, LINE, planPaste, type PastedFile } from './pasted-images'

const MB = 1_048_576
const file = (name: string, type: string, size = 100): PastedFile => ({ name, type, size })
const png = (size = 100, name = 'image.png') => file(name, 'image/png', size)
const none = { count: 0, bytes: 0 }

describe('planPaste: text and images (P3)', () => {
  it('leaves a paste with plain text to the browser, also when the clipboard has an image too', () => {
    expect(planPaste({ files: [png()], text: 'Copied text from a document', ...none })).toEqual({ handle: false })
    expect(planPaste({ files: [file('drawing.svg', 'image/svg+xml')], text: 'x', ...none })).toEqual({ handle: false })
  })

  it('treats a text of white space only as no text', () => {
    expect(planPaste({ files: [png()], text: ' \n\t ', ...none })).toEqual({ handle: true, accepted: [png()], line: null })
  })

  it('leaves a paste with no file to the browser', () => {
    expect(planPaste({ files: [], text: '', ...none })).toEqual({ handle: false })
    expect(planPaste({ files: [], text: 'plain', ...none })).toEqual({ handle: false })
  })
})

describe('planPaste: the types (P4)', () => {
  it('takes PNG, JPEG, GIF and WebP files, in order', () => {
    const files = [file('a.png', 'image/png'), file('b.jpg', 'image/jpeg'), file('c.gif', 'image/gif'), file('d.webp', 'image/webp')]
    expect(planPaste({ files, text: '', ...none })).toEqual({ handle: true, accepted: files, line: null })
  })

  it('adds nothing for an SVG or a PDF, and says why', () => {
    const svg = file('drawing.svg', 'image/svg+xml')
    expect(planPaste({ files: [svg], text: '', ...none })).toEqual({ handle: true, accepted: [], line: 'Aether can add only PNG, JPEG, GIF and WebP images.' })
    expect(planPaste({ files: [file('doc.pdf', 'application/pdf')], text: '', ...none })).toMatchObject({ handle: true, accepted: [], line: LINE.types })
    expect(planPaste({ files: [file('unknown', '')], text: '', ...none })).toMatchObject({ handle: true, accepted: [], line: LINE.types })
  })

  it('adds the images of a mixed paste and says why for the first file that it refused', () => {
    const files = [png(10, 'a.png'), file('drawing.svg', 'image/svg+xml'), png(10, 'b.png')]
    expect(planPaste({ files, text: '', ...none })).toEqual({ handle: true, accepted: [files[0], files[2]], line: LINE.types })
  })
})

describe('planPaste: the limits (P5, P19)', () => {
  it('adds an image of exactly 10 MB, and refuses one byte more with its name (P19)', () => {
    expect(planPaste({ files: [png(10 * MB)], text: '', ...none })).toMatchObject({ handle: true, accepted: [png(10 * MB)], line: null })
    expect(planPaste({ files: [png(10 * MB + 1)], text: '', ...none })).toEqual({ handle: true, accepted: [], line: 'image.png is larger than 10 MB.' })
    expect(planPaste({ files: [png(10 * MB + 1, 'big shot.png')], text: '', ...none })).toMatchObject({ line: 'big shot.png is larger than 10 MB.' })
  })

  it('adds the images up to 10, and says so (P5)', () => {
    const files = [png(1, 'a.png'), png(1, 'b.png')]
    expect(planPaste({ files, text: '', count: 9, bytes: 9 })).toEqual({ handle: true, accepted: [files[0]], line: 'A message can have at most 10 images.' })
    expect(planPaste({ files, text: '', count: 10, bytes: 10 })).toEqual({ handle: true, accepted: [], line: LINE.count })
    expect(planPaste({ files, text: '', count: 8, bytes: 8 })).toEqual({ handle: true, accepted: files, line: null })
  })

  it('adds the images up to 20 MB together, and refuses the one that goes past', () => {
    expect(planPaste({ files: [png(10 * MB)], text: '', count: 1, bytes: 10 * MB })).toMatchObject({ accepted: [png(10 * MB)], line: null })
    expect(planPaste({ files: [png(1)], text: '', count: 1, bytes: 20 * MB })).toEqual({
      handle: true,
      accepted: [],
      line: 'The images of a message can have at most 20 MB together.'
    })
    // The images of one paste count together, in order. A smaller image after the refused one still fits.
    const files = [png(6 * MB, 'a.png'), png(6 * MB, 'b.png'), png(1, 'c.png')]
    expect(planPaste({ files, text: '', count: 1, bytes: 10 * MB })).toEqual({ handle: true, accepted: [files[0], files[2]], line: LINE.total })
  })

  it('names the first refusal only, when several files are refused', () => {
    const files = [png(10 * MB + 1, 'a.png'), file('drawing.svg', 'image/svg+xml')]
    expect(planPaste({ files, text: '', ...none })).toEqual({ handle: true, accepted: [], line: 'a.png is larger than 10 MB.' })
  })
})

describe('filesOfClipboard', () => {
  const blob = (name: string) => ({ name, type: 'image/png', size: 1 })

  it('takes the files of the clipboard', () => {
    expect(filesOfClipboard({ files: [blob('a.png')], items: [] })).toEqual([blob('a.png')])
  })

  it('falls back to the file items when the file list is empty, and skips the string items', () => {
    const items = [
      { kind: 'string', getAsFile: () => null },
      { kind: 'file', getAsFile: () => blob('b.png') },
      { kind: 'file', getAsFile: () => null }
    ]
    expect(filesOfClipboard({ files: [], items })).toEqual([blob('b.png')])
  })

  it('reads the files and never the system clipboard: it takes the data of the event only', () => {
    expect(filesOfClipboard({ files: [], items: [] })).toEqual([])
  })
})

describe('base64Of', () => {
  it('takes the base64 text after the comma of a data URL', () => {
    expect(base64Of('data:image/png;base64,iVBORw0KGgo=')).toBe('iVBORw0KGgo=')
  })
})
