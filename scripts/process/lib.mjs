// Shared code of the process scripts. The process is a graph in docs/process/process.json.
// Each function takes the repository root, so the tests can run it on a copy.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

export const PROCESS_DIR = 'docs/process'

const Guard = z.object({
  text: z.string().min(1),
  kind: z.enum(['script', 'judgment', 'human']),
  script: z.string().optional()
})

const Node = z.object({
  id: z.string().regex(/^[a-z-]+$/),
  file: z.string(),
  owner: z.string(),
  kind: z.enum(['linear', 'per-story', 'per-finding', 'lane', 'interrupt', 'breaker', 'hub', 'auto']),
  lane: z.enum(['project', 'design', 'engine', 'release']),
  runs: z.number().int().min(0),
  inputs: z.array(z.string()).min(1),
  outputs: z.array(z.string()).min(1),
  guards: z.array(Guard).min(1),
  steps: z.array(z.string().min(1)).min(1)
}).passthrough()

const Loop = z.object({
  id: z.string().regex(/^[A-Z]$/),
  name: z.string(),
  verifier: z.string().min(1),
  iteration: z.string().min(1),
  cap: z.number().int().min(1),
  same_item_cap: z.number().int().min(1).optional(),
  on_cap: z.string().min(1)
}).passthrough()

const Script = z.object({
  name: z.string(),
  state: z.enum(['built', 'planned']),
  file: z.string().optional(),
  does: z.string().optional()
})

export const ProcessSchema = z.object({
  version: z.string(),
  roles: z.record(z.string(), z.object({ model: z.string(), effort: z.string(), reads: z.array(z.string()).min(1) })),
  nodes: z.array(Node).min(1),
  edges: z.array(z.tuple([z.string(), z.string(), z.string()]).rest(z.string())),
  loops: z.array(Loop),
  budgets: z.object({
    instructions: z.object({
      files: z.record(z.string(), z.number().int().positive()),
      read_set: z.record(z.string(), z.number().int().positive())
    }).passthrough(),
    learnings: z.object({
      rules_per_node: z.number().int().positive(),
      rules_total: z.number().int().positive(),
      new_rules_per_feature: z.number().int().positive(),
      preference_patterns: z.number().int().positive()
    }).passthrough()
  }).passthrough(),
  scripts: z.array(Script),
  engine: z.object({ slots: z.number().int().positive() }).passthrough(),
  features: z.object({
    states: z.array(z.string()).min(2),
    limits: z.record(z.string(), z.number().int().positive().nullable()),
    file: z.string()
  }).passthrough()
}).passthrough()

/** The folders that hold features: docs/features/<id>, and docs/milestones/<id> for those specified before 2.9. */
export const FEATURE_ROOTS = ['docs/features', 'docs/milestones']

/** The folder of a feature: docs/features/<id>, or docs/milestones/<id> before 2.9. */
export function featureDir(root, id) {
  const f = join(root, 'docs/features', id)
  if (existsSync(f)) return f
  const m = join(root, 'docs/milestones', id)
  return existsSync(m) ? m : f
}

/** The feature of a backlog item: `feature`, or `milestone` before 2.9. */
export const itemFeature = (i) => i.feature ?? i.milestone ?? null

/** The feature id of a command line: --feature, or --milestone before 2.9. */
export const featureOption = (o) => [o.feature, o.milestone].find((v) => typeof v === 'string' && v.trim())?.trim() ?? null

/** Reads and validates the graph. Throws with the zod issues when it is not valid. */
export function loadProcess(root) {
  const raw = JSON.parse(readFileSync(join(root, PROCESS_DIR, 'process.json'), 'utf8'))
  const parsed = ProcessSchema.safeParse(raw)
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)
    throw new Error(`process.json is not valid:\n  ${issues.join('\n  ')}`)
  }
  return parsed.data
}

/** Words, as a script counts them: runs of non-space characters. */
export const words = (text) => text.split(/\s+/).filter(Boolean).length

/** The rule ids of a file: lines that start with "- ID-n:". */
export const ruleIds = (text) => [...text.matchAll(/^- ([A-Z]+-\d+):/gm)].map((m) => m[1])

/** A path from process.json, relative to docs/process, as a repository path. */
export const repoPath = (p) => posix.normalize(posix.join(PROCESS_DIR, p))

/** Repository paths that match a pattern with at most one `*` in the file name. */
export function expand(root, pattern) {
  const path = repoPath(pattern)
  if (!path.includes('*')) return existsSync(join(root, path)) ? [path] : []
  const dir = posix.dirname(path)
  const re = new RegExp(`^${posix.basename(path).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace('*', '.*')}$`)
  if (!existsSync(join(root, dir))) return []
  return readdirSync(join(root, dir)).filter((f) => re.test(f)).map((f) => `${dir}/${f}`).sort()
}

const read = (root, path) => readFileSync(join(root, path), 'utf8')

/** The rules of a file: { id, text } for each line "- ID-n: text". */
export const rulesOf = (text) => [...text.matchAll(/^- ([A-Z]+-\d+): (.+)$/gm)].map((m) => ({ id: m[1], text: m[2] }))

const wordSet = (t) => new Set(t.toLowerCase().replace(/`[^`]*`/g, ' ').match(/[a-z]{3,}/g) ?? [])

/** How alike two rule texts are: shared words over all words (0 to 1). */
export function likeness(a, b) {
  const x = wordSet(a)
  const y = wordSet(b)
  const shared = [...x].filter((w) => y.has(w)).length
  return shared / (new Set([...x, ...y]).size || 1)
}

/** Every check of the graph. Errors fail; warnings report sizes and rule hygiene and never fail (2.10). */
export function checkProcess(root) {
  const errors = []
  const warnings = []
  const report = []
  let p
  try {
    p = loadProcess(root)
  } catch (e) {
    return { errors: [e.message], warnings, report }
  }

  const nodeIds = new Set(p.nodes.map((n) => n.id))
  const loopIds = new Set(p.loops.map((l) => l.id))
  const scripts = new Map(p.scripts.map((s) => [s.name, s]))

  // Graph shape
  const seen = new Set()
  for (const n of p.nodes) {
    if (seen.has(n.id)) errors.push(`node ${n.id}: the id is used twice`)
    seen.add(n.id)
    if (!existsSync(join(root, repoPath(n.file)))) errors.push(`node ${n.id}: file ${repoPath(n.file)} is missing`)
    for (const g of n.guards) {
      if (g.kind === 'script' && !g.script) errors.push(`node ${n.id}: script guard "${g.text}" names no script`)
      if (g.script && !scripts.has(g.script)) errors.push(`node ${n.id}: guard names unknown script ${g.script}`)
    }
  }
  const usedLoops = new Set()
  for (const [from, to, , loop] of p.edges) {
    for (const end of [from, to]) if (end !== '*' && !nodeIds.has(end)) errors.push(`edge ${from} -> ${to}: unknown node ${end}`)
    if (loop) {
      if (!loopIds.has(loop)) errors.push(`edge ${from} -> ${to}: unknown loop ${loop}`)
      usedLoops.add(loop)
    }
  }
  for (const l of p.loops) if (!usedLoops.has(l.id)) errors.push(`loop ${l.id}: no edge belongs to it`)
  // BUD-1: loops cap executions; each agent stage caps its tokens per run.
  for (const l of p.loops) if ('token_cap' in l) errors.push(`loop ${l.id}: a loop has an execution cap only; put the token cap on its nodes`)
  for (const n of p.nodes) if (p.roles[n.owner] && !('token_cap' in n)) errors.push(`node ${n.id}: an agent stage needs a token_cap (null until set)`)
  const states = new Set(p.features.states)
  for (const s of Object.keys(p.features.limits)) if (!states.has(s)) errors.push(`features: limit for unknown state ${s}`)
  if (!existsSync(join(root, repoPath(p.features.file)))) errors.push(`features: file ${repoPath(p.features.file)} is missing`)
  for (const s of p.scripts) {
    if (s.state === 'built' && (!s.file || !existsSync(join(root, s.file)))) errors.push(`script ${s.name}: built, but its file is missing`)
  }

  // Instruction budget: files
  const { files, read_set } = p.budgets.instructions
  const capOf = new Map()
  for (const [pattern, cap] of Object.entries(files)) {
    for (const path of expand(root, pattern)) {
      capOf.set(path, cap)
      const n = words(read(root, path))
      if (n > cap) warnings.push(`instructions: ${path} has ${n} words, over its mark of ${cap}`)
    }
  }

  // Instruction budget: read sets
  for (const [role, def] of Object.entries(p.roles)) {
    let total = 0
    for (const f of def.reads) {
      const path = repoPath(f)
      if (!existsSync(join(root, path))) {
        errors.push(`role ${role}: reads missing file ${path}`)
        continue
      }
      total += words(read(root, path))
    }
    const cap = read_set[role] ?? read_set.default
    report.push(`read set ${role}: ${total} words (mark ${cap})`)
    if (total > cap) warnings.push(`instructions: role ${role} reads ${total} words, over its mark of ${cap}`)
  }

  // Learning budget: rule ids
  const learn = p.budgets.learnings
  const ruleFiles = [...new Set([...expand(root, 'nodes/*.md'), ...expand(root, '*.md')])]
  const owner = new Map()
  let total = 0
  for (const path of ruleFiles) {
    const ids = ruleIds(read(root, path))
    total += ids.length
    if (path.startsWith(`${PROCESS_DIR}/nodes/`) && ids.length > learn.rules_per_node) {
      warnings.push(`learnings: ${path} has ${ids.length} rules, over its mark of ${learn.rules_per_node}`)
    }
    for (const id of ids) {
      if (owner.has(id)) errors.push(`learnings: rule ${id} is in ${owner.get(id)} and ${path}`)
      owner.set(id, path)
    }
  }
  report.push(`rules: ${total} (mark ${learn.rules_total})`)
  if (total > learn.rules_total) warnings.push(`learnings: ${total} rules, over the mark of ${learn.rules_total}`)

  // Rule hygiene: near-duplicates, and rules that restate a script (move them into steps or the script's message).
  const all = ruleFiles.flatMap((path) => rulesOf(read(root, path)).map((r) => ({ ...r, path })))
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      if (likeness(all[i].text, all[j].text) >= 0.7) warnings.push(`rules: ${all[i].id} and ${all[j].id} say nearly the same; keep one`)
    }
  }
  const built = new Set(p.scripts.filter((s) => s.state === 'built').map((s) => s.name))
  for (const r of all) {
    const named = [...r.text.matchAll(/`(?:npm run )?([a-z]+:[a-z:]+)`/g)].map((m) => m[1]).filter((n) => built.has(n))
    if (named.length) warnings.push(`rules: ${r.id} names ${named.join(', ')}; a script step belongs in "steps", its check in the script`)
  }

  // Preference patterns
  const prefs = 'docs/user-preferences.md'
  if (existsSync(join(root, prefs))) {
    const patterns = [...read(root, prefs).matchAll(/^\d+\. /gm)].length
    report.push(`preference patterns: ${patterns} of ${learn.preference_patterns}`)
    if (patterns > learn.preference_patterns) warnings.push(`learnings: ${patterns} preference patterns, over ${learn.preference_patterns}`)
  }

  // Changelog
  const log = `${PROCESS_DIR}/CHANGELOG.md`
  if (!existsSync(join(root, log)) || !read(root, log).includes(`## ${p.version}`)) {
    errors.push(`CHANGELOG.md has no entry for version ${p.version}`)
  }

  const builtCount = p.scripts.filter((s) => s.state === 'built').length
  report.push(`scripts: ${builtCount} built, ${p.scripts.length - builtCount} planned`)
  return { errors, warnings, report }
}

/** The repository root: two folders above this file. */
export const repoRoot = () => join(dirname(fileURLToPath(import.meta.url)), '..', '..')
