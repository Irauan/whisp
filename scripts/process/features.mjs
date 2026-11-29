// process:features reads the state of each feature and enforces the limits of
// docs/process/process.json (features.limits) and the ownership of domains.
//
//   process:features [--no-remote] [--root <folder>]
//
// A feature is a folder docs/features/<id>/ with feature.json: id, title, goal, state, owns.
// Features specified before 2.9 live in docs/milestones/<id>/; their state is the line
// `State: <state>` in feature.spec.md, or in plan.md before 2.5.
// It reads the working tree, origin/main and each origin/release/<id>. A release branch wins for its own
// feature, and `done` anywhere wins. A draft feature counts against no limit.
// Each domain has one owner: two features that own the same domain fail (ownership of writes).
// Exit 0 within the limits, 2 otherwise.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { loadProcess, repoRoot } from './lib.mjs'
import { git, isMain, options } from './md.mjs'

export const FeatureSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'is the folder name'),
  title: z.string().min(1),
  goal: z.string().regex(/^G\d+$/, 'is a project goal id such as G1'),
  state: z.string().min(1),
  owns: z.array(z.string().min(1))
}).strict()

export const stateOf = (text) => /^State:\s*([a-z]+)/m.exec(text)?.[1] ?? null

/** One source of a feature: { id, from, file, text }. Its state and its owned domains. */
export function readSource(src) {
  if (src.file !== 'feature.json') return { state: stateOf(src.text), owns: [], error: null }
  try {
    const r = FeatureSchema.safeParse(JSON.parse(src.text))
    if (!r.success) return { state: null, owns: [], error: r.error.issues.map((i) => `${i.path.join('.') || 'file'} ${i.message}`).join('; ') }
    if (r.data.id !== src.id) return { state: r.data.state, owns: r.data.owns, error: `id ${r.data.id} is not the folder name` }
    return { state: r.data.state, owns: r.data.owns, error: null }
  } catch (e) {
    return { state: null, owns: [], error: `not JSON (${e.message})` }
  }
}

// Which source wins for a feature: `done` anywhere, then its own release branch, then the working tree, then origin/main.
const rank = (p) => (readSource(p).state === 'done' ? 4 : /^origin\/(release|milestone)\//.test(p.from) ? 3 : p.from === 'working tree' ? 2 : 1)

/** Count states, compare with the limits, and check that each domain has one owner. */
export function evaluate(sources, features) {
  const byId = new Map()
  for (const p of sources) if (!byId.has(p.id) || rank(p) >= rank(byId.get(p.id))) byId.set(p.id, p)
  const rows = [...byId.values()].map((p) => ({ id: p.id, from: p.from, file: p.file ?? 'feature.spec.md', ...readSource(p) }))
  const errors = []
  for (const r of rows) {
    if (r.error) errors.push(`${r.id}: ${r.file}: ${r.error}`)
    else if (!r.state) errors.push(`${r.id}: ${r.file} has no State line`)
    else if (!features.states.includes(r.state)) errors.push(`${r.id}: unknown state ${r.state}`)
  }
  const counts = {}
  for (const r of rows) if (r.state) counts[r.state] = (counts[r.state] ?? 0) + 1
  for (const [state, limit] of Object.entries(features.limits)) {
    if (limit !== null && (counts[state] ?? 0) > limit) {
      errors.push(`${counts[state]} features are ${state}, over the limit of ${limit}: ${rows.filter((r) => r.state === state).map((r) => r.id).join(', ')}`)
    }
  }
  const owner = new Map()
  for (const r of rows.filter((x) => x.state !== 'dropped')) {
    for (const d of r.owns) {
      if (owner.has(d)) errors.push(`domain ${d} is owned by ${owner.get(d)} and ${r.id}; one feature owns each domain`)
      else owner.set(d, r.id)
    }
  }
  return { rows: rows.sort((a, b) => a.id.localeCompare(b.id)), counts, owner, errors }
}

const NEW = /^docs\/features\/([^/]+)\/feature\.json$/
const OLD = /^docs\/milestones\/([^/]+)\/(feature\.spec|plan)\.md$/

/** The feature sources of a list of paths: feature.json, else feature.spec.md, else plan.md. */
export function pickFiles(paths) {
  const out = new Map()
  for (const f of paths) {
    const m = NEW.exec(f) ?? OLD.exec(f)
    if (!m) continue
    const file = f.split('/')[3]
    const prev = out.get(m[1])
    const order = ['feature.json', 'feature.spec.md', 'plan.md']
    if (!prev || order.indexOf(file) < order.indexOf(prev.file)) out.set(m[1], { id: m[1], file, path: f })
  }
  return [...out.values()]
}

function sourcesFromRef(root, ref, only) {
  const ls = git(['ls-tree', '-r', '--name-only', ref, 'docs/features', 'docs/milestones'], root)
  if (ls.status !== 0) return []
  return pickFiles(ls.stdout.split(/\r?\n/)).filter((x) => !only || x.id === only)
    .map((x) => ({ id: x.id, from: ref, file: x.file, text: git(['show', `${ref}:${x.path}`], root).stdout }))
}

export function collect(root, remote = true) {
  const sources = []
  if (remote) {
    sources.push(...sourcesFromRef(root, 'origin/main'))
    const refs = git(['for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin/release/', 'refs/remotes/origin/milestone/'], root).stdout.split(/\r?\n/).filter(Boolean)
    for (const ref of refs) sources.push(...sourcesFromRef(root, ref, ref.split('/').pop()))
  }
  const paths = []
  for (const base of ['docs/features', 'docs/milestones']) {
    const dir = join(root, base)
    if (!existsSync(dir)) continue
    for (const id of readdirSync(dir)) for (const f of ['feature.json', 'feature.spec.md', 'plan.md']) if (existsSync(join(dir, id, f))) paths.push(`${base}/${id}/${f}`)
  }
  for (const x of pickFiles(paths)) sources.push({ id: x.id, from: 'working tree', file: x.file, text: readFileSync(join(root, x.path), 'utf8') })
  return sources
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const { features } = loadProcess(root)
  const r = evaluate(collect(root, !o['no-remote']), features)
  for (const row of r.rows) console.log(`${row.id.padEnd(24)} ${String(row.state ?? '?').padEnd(11)} ${row.from}`)
  if (r.errors.length) {
    for (const e of r.errors) console.error(`features: ${e}`)
    return 2
  }
  console.log('features: within the limits; each domain has one owner')
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
