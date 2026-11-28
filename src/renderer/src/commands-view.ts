/*
 * The rules of the window for the revisions of a command list (decision 0002, story S1 of
 * m2-slash-menu). The window subscribes first, then calls the query, so an event can come before the
 * answer, and the answer can be older than an event.
 */

/** An event counts only when it is newer than what the window has. */
export function acceptsEvent(have: number, event: { revision: number }): boolean {
  return event.revision > have
}

/** An answer of the query counts when it is not older than what the window has. */
export function acceptsReply(have: number, reply: { revision: number }): boolean {
  return reply.revision >= have
}
