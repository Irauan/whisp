import { describe, expect, it } from 'vitest'
import { openDatabase } from '../../../building-blocks/database'
import { MIGRATIONS } from '../../../building-blocks/migrations'
import { SessionStore } from '../session.store'
import { sessionImage } from './image.contract'
import { sessionImageController } from './image.controller'

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])

function setup() {
  const opened = openDatabase(':memory:', MIGRATIONS)
  if (!opened.ok) throw new Error(opened.error.message)
  const { database } = opened.value
  database.prepare("INSERT INTO profiles (id, name, created_at) VALUES ('p1', 'Personal', '2026-01-01')").run()
  database
    .prepare("INSERT INTO sessions (id, profile_id, title, prompt, mode, source_path, model, created_at) VALUES ('s1', 'p1', 't', 'p', 'ask', 'C:\\work', 'default', '2026-01-01')")
    .run()
  const store = new SessionStore(database)
  store.insertEntryWithImages('s1', { id: 'e1', entry: { kind: 'user', text: 'Look', images: [{ id: 'i1', mimeType: 'image/png' }] } }, 0, '2026-01-02', [
    { id: 'i1', mimeType: 'image/png', bytes: PNG }
  ])
  return { store, database, image: sessionImageController({ store }) }
}

describe('sessions.image', () => {
  it('returns the type and the bytes of an image as base64', async () => {
    const { image } = setup()
    const result = await image({ id: 'i1' })
    expect(result).toEqual({ ok: true, value: { mimeType: 'image/png', data: Buffer.from(PNG).toString('base64') } })
    expect(sessionImage.output.safeParse(result).success).toBe(true)
  })

  it('answers unknown-image for an ID that no image has (P18)', async () => {
    const { image } = setup()
    const result = await image({ id: 'nope' })
    expect(result).toMatchObject({ ok: false, error: { code: 'unknown-image' } })
    expect(sessionImage.output.safeParse(result).success).toBe(true)
  })

  it('answers unknown-image for the ID of an entry, and after the session is deleted', async () => {
    const { image, store } = setup()
    expect(await image({ id: 'e1' })).toMatchObject({ ok: false, error: { code: 'unknown-image' } })
    expect(store.remove('s1')).toBe(true)
    expect(await image({ id: 'i1' })).toMatchObject({ ok: false, error: { code: 'unknown-image' } })
  })

  it('has valid and invalid examples', () => {
    for (const example of sessionImage.examples.valid) expect(sessionImage.input.safeParse(example).success).toBe(true)
    for (const example of sessionImage.examples.invalid) expect(sessionImage.input.safeParse(example).success).toBe(false)
  })
})
