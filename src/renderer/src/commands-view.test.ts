import { describe, expect, it } from 'vitest'
import { acceptsEvent, acceptsReply } from './commands-view'

describe('K1: the window drops what is older than the revision that it has', () => {
  it('takes an event only when its revision is higher', () => {
    expect(acceptsEvent(3, { revision: 4 })).toBe(true)
    expect(acceptsEvent(3, { revision: 3 })).toBe(false)
    expect(acceptsEvent(3, { revision: 2 })).toBe(false)
    expect(acceptsEvent(0, { revision: 1 })).toBe(true)
  })

  it('takes an answer of the query when its revision is not lower', () => {
    expect(acceptsReply(3, { revision: 3 })).toBe(true)
    expect(acceptsReply(3, { revision: 4 })).toBe(true)
    expect(acceptsReply(3, { revision: 2 })).toBe(false)
    expect(acceptsReply(0, { revision: 0 })).toBe(true)
  })
})
