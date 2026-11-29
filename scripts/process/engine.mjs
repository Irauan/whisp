// engine:next names the next story to build (BL-3, MERGE-2).
//
//   engine:next [--root <folder>]
//
// A candidate is a ready story whose needs are done, that shares no area with a building story.
// The lowest priority number wins; the lower id breaks a tie. At most engine.slots stories build
// or wait for review at once. Exit 0 with the story id, 3 when nothing can start, and why.
import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { readBacklog } from './backlog.mjs'
import { readStories } from './design-lint.mjs'
import { loadProcess, repoRoot } from './lib.mjs'
import { isMain, options, sections, table } from './md.mjs'

const split = (s) => (s ?? '').split(/[,;]/).map((x) => x.trim().replace(/^`|`$/g, '')).filter((x) => x && !/^(none|—|-)$/i.test(x))

/** Areas and needs of a spec: from its "Areas and needs" table. */
export function areasAndNeeds(specText) {
  const rows = table(sections(specText).get('Areas and needs') ?? '')
  return { areas: rows.flatMap((r) => split(r['Areas it touches'])), needs: rows.flatMap((r) => split(r['Stories it needs'])) }
}

const overlaps = (a, b) => a.some((x) => b.some((y) => x === y || x.startsWith(`${y}/`) || y.startsWith(`${x}/`)))

/** stories: backlog items; specOf(item) -> { areas, needs }. Needs name a backlog id or a spec file name. */
export function next(stories, slots, specOf) {
  const active = stories.filter((s) => s.kind === 'story' && ['building', 'review'].includes(s.status))
  if (active.length >= slots) return { pick: null, why: `all ${slots} slots are in use` }
  const finished = new Set(stories.filter((s) => ['done', 'released'].includes(s.status)).flatMap((s) => [s.id, (s.spec ?? '').split('/').pop().replace(/\.md$/, '')]))
  const busy = active.flatMap((s) => specOf(s).areas)
  const ready = stories.filter((s) => s.kind === 'story' && s.status === 'ready')
    .sort((a, b) => a.priority - b.priority || Number(a.id.slice(2)) - Number(b.id.slice(2)))
  const skipped = []
  for (const s of ready) {
    const { areas, needs } = specOf(s)
    const waiting = needs.filter((n) => !finished.has(n.replace(/\.md$/, '')))
    if (waiting.length) skipped.push(`${s.id} waits for ${waiting.join(', ')}`)
    else if (overlaps(areas, busy)) skipped.push(`${s.id} shares an area with a building story`)
    else return { pick: s, why: skipped.length ? `skipped: ${skipped.join('; ')}` : '' }
  }
  return { pick: null, why: ready.length ? skipped.join('; ') : 'no story is ready' }
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const slots = loadProcess(root).engine.slots
  // Areas and needs come from the stories.json of the milestone (feature design), else from the spec (before 2.5).
  const specOf = (s) => {
    const f = join(root, s.spec ?? '')
    if (!s.spec || !existsSync(f)) return { areas: [], needs: [] }
    const sj = join(dirname(dirname(f)), 'stories.json')
    const row = existsSync(sj) ? readStories(readFileSync(sj, 'utf8')).find((r) => r.id === basename(f, '.md')) : null
    return row ? { areas: row.areas, needs: row.needs } : areasAndNeeds(readFileSync(f, 'utf8'))
  }
  const { pick, why } = next(readBacklog(root), slots, specOf)
  if (!pick) {
    console.error(`engine:next: nothing can start: ${why}`)
    return 3
  }
  console.log(pick.id)
  console.error(`engine:next: ${pick.id} (${pick.milestone}, priority ${pick.priority}) ${pick.text}${why ? `; ${why}` : ''}`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
