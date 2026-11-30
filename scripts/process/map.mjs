// process:map generates docs/process/map.html from process.json (structure) and map.json
// (positions, curves, review notes). The map never drifts: process:check fails when it is stale.
//
//   process:map [--check] [--out <file>] [--root <folder>]
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PROCESS_DIR, loadProcess, repoPath, repoRoot, ruleIds } from './lib.mjs'
import { isMain, options } from './md.mjs'

export const MAP_OUT = `${PROCESS_DIR}/map.html`

const color = (n) => (n.kind === 'hub' ? 'hub' : n.kind === 'auto' ? 'auto' : n.owner === 'user' ? 'human' : n.owner === 'engine' ? 'coord' : 'agent')
const tags = { interrupt: 'interrupt', breaker: 'breaker', auto: 'automatic', lane: 'lane' }

export function mapData(root) {
  const p = loadProcess(root)
  const m = JSON.parse(readFileSync(join(root, PROCESS_DIR, 'map.json'), 'utf8'))
  const errors = []
  const nodes = p.nodes.map((n) => {
    const pos = m.positions[n.id]
    if (!pos) errors.push(`map.json: no position for node ${n.id}`)
    const text = existsSync(join(root, repoPath(n.file))) ? readFileSync(join(root, repoPath(n.file)), 'utf8').replace(/\r\n/g, '\n') : ''
    const label = /^# (.+)$/m.exec(text)?.[1] ?? n.id
    const rules = ruleIds(text).map((id) => ({ id, text: new RegExp(`^- ${id}: (.+)$`, 'm').exec(text)?.[1] ?? '' }))
    const r = m.review?.[n.id] ?? {}
    return {
      id: n.id, label, lane: n.lane, kind: n.kind, owner: n.owner, file: repoPath(n.file), color: color(n), tag: tags[n.kind] ?? '',
      inputs: n.inputs, outputs: n.outputs, guards: n.guards, rules,
      when: n.when ?? '', steps: n.steps ?? [], criteria: n.criteria ?? [],
      x: pos?.[0] ?? 0, y: pos?.[1] ?? 0, status: r.status ?? 'warn', notes: r.notes ?? [], open: r.open ?? []
    }
  })
  for (const id of Object.keys(m.positions)) if (!p.nodes.some((n) => n.id === id)) errors.push(`map.json: position for unknown node ${id}`)
  for (const id of Object.keys(m.review ?? {})) if (!p.nodes.some((n) => n.id === id)) errors.push(`map.json: review note for unknown node ${id}`)
  const edges = p.edges.map(([a, b, label, loop]) => {
    const from = a === '*' ? m.star?.[b] : a
    const to = b === '*' ? m.star?.[a] : b
    if (!from || !to) errors.push(`map.json: no star anchor for edge ${a} -> ${b}`)
    const side = !loop && [from, to].some((x) => ['lane'].includes(p.nodes.find((n) => n.id === x)?.kind) || x === 'release-sync')
    return { a: from, b: to, label, loop: loop ?? '', bend: m.bends?.[`${a}>${b}`] ?? 0, side }
  })
  for (const k of Object.keys(m.bends ?? {})) if (!p.edges.some(([a, b]) => `${a}>${b}` === k)) errors.push(`map.json: bend for unknown edge ${k}`)
  const data = { version: p.version, slots: p.engine.slots, lanes: m.lanes, nodes, edges, loops: p.loops, decided: m.decided ?? [], open: m.open ?? [], start: m.start ?? 'feature-design' }
  return { data, errors }
}

export function renderMap(root) {
  const { data, errors } = mapData(root)
  const template = readFileSync(join(root, PROCESS_DIR, 'map.template.html'), 'utf8').replace(/\r\n/g, '\n')
  const json = JSON.stringify(data).replace(/</g, '\\u003c')
  return { html: template.replace('/*DATA*/null', json), errors }
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const out = typeof o.out === 'string' ? o.out : join(root, MAP_OUT)
  const { html, errors } = renderMap(root)
  for (const e of errors) console.error(`process:map: ${e}`)
  if (errors.length) return 1
  if (o.check) {
    const now = existsSync(out) ? readFileSync(out, 'utf8').replace(/\r\n/g, '\n') : ''
    if (now !== html) {
      console.error(`process:map: ${MAP_OUT} is out of date. Run npm run process:map.`)
      return 1
    }
    return 0
  }
  writeFileSync(out, html)
  console.log(`process:map: wrote ${out}`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
