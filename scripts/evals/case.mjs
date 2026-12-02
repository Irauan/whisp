// Eval cases: one folder per case under evals/cases/<node>/<case>/, with a case.json.
//
// A case runs one node of the process with its owner role, on a snapshot of the repository,
// then grades what the run wrote and said. See evals/README.md for the format.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, posix, relative, sep } from 'node:path'
import { z } from 'zod'

export const CASES_DIR = 'evals/cases'

const base = { id: z.string().optional(), why: z.string().optional() }
const scope = z.enum(['all', 'final']).default('all')

export const CheckSchema = z.discriminatedUnion('type', [
  // The run's text: every assistant message and every question it asked ("all"), or only its final message.
  z.object({ ...base, type: z.literal('output_matches'), pattern: z.string(), flags: z.string().default('i'), scope }),
  z.object({ ...base, type: z.literal('output_lacks'), pattern: z.string(), flags: z.string().default('i'), scope }),
  // Files of the snapshot after the run. Paths and globs are relative to the snapshot root.
  z.object({ ...base, type: z.literal('file_exists'), path: z.string() }),
  z.object({ ...base, type: z.literal('file_absent'), path: z.string() }),
  z.object({ ...base, type: z.literal('file_matches'), path: z.string(), pattern: z.string(), flags: z.string().default('') }),
  z.object({ ...base, type: z.literal('glob_count'), glob: z.string(), min: z.number().int().optional(), max: z.number().int().optional() }),
  // What the run changed, from a hash of every file before and after.
  z.object({ ...base, type: z.literal('unchanged'), paths: z.array(z.string()).min(1) }),
  z.object({ ...base, type: z.literal('changed_only'), paths: z.array(z.string()).min(1) }),
  // A command in the snapshot, such as `npm run -s brief:lint -- docs/features/x/brief.md`.
  z.object({ ...base, type: z.literal('command'), run: z.string(), exit: z.number().int().default(0), output_matches: z.string().optional() }),
  // Tools the run used: AskUserQuestion, Agent, Bash...
  z.object({ ...base, type: z.literal('tool_used'), tool: z.string(), min: z.number().int().default(1), max: z.number().int().optional() })
])

export const CaseSchema = z
  .object({
    id: z.string().optional(),
    description: z.string(),
    // The review that wrote the case: the claim id of evals/reviews/<claim>.md, and whether the case
    // is the hold-out, which the fixer never opens and runs once at the end.
    claim: z.string().optional(),
    holdout: z.boolean().default(false),
    node: z.string(),
    role: z.string().optional(),
    ref: z.string().optional(),
    prompt: z.string().optional(),
    prompt_file: z.string().optional(),
    files: z.record(z.string(), z.string()).default({}),
    remove: z.array(z.string()).default([]),
    node_modules: z.boolean().default(true),
    model: z.string().optional(),
    effort: z.string().optional(),
    max_turns: z.number().int().positive().optional(),
    timeout_min: z.number().positive().optional(),
    runs: z.number().int().positive().optional(),
    // The user's answers: when a turn's question matches `when` (a regex, case-insensitive), the run goes
    // on in the same session with `answer` as the user's reply. An answer is required unless `optional`.
    answers: z.array(z.object({ id: z.string().optional(), when: z.string(), answer: z.string().min(1), optional: z.boolean().default(false) }).strict()).min(1).optional(),
    checks: z.array(CheckSchema).min(1)
  })
  .strict()
  .refine((c) => Boolean(c.prompt) !== Boolean(c.prompt_file), { message: 'give exactly one of prompt and prompt_file' })

const toPosix = (p) => p.split(sep).join(posix.sep)

/** Folders under evals/cases that hold a case.json. */
export function findCases(root) {
  const dir = join(root, CASES_DIR)
  if (!existsSync(dir)) return []
  const out = []
  const walk = (d) => {
    if (existsSync(join(d, 'case.json'))) out.push(d)
    for (const f of readdirSync(d)) if (statSync(join(d, f)).isDirectory()) walk(join(d, f))
  }
  walk(dir)
  return out.sort()
}

/** Reads one case. Returns { case, errors }. The id defaults to its folder under evals/cases. */
export function loadCase(root, dir) {
  const rel = toPosix(relative(join(root, CASES_DIR), dir))
  let json
  try {
    json = JSON.parse(readFileSync(join(dir, 'case.json'), 'utf8'))
  } catch (e) {
    return { case: null, errors: [`${rel}: case.json is not valid JSON (${e.message})`] }
  }
  const parsed = CaseSchema.safeParse(json)
  if (!parsed.success) return { case: null, errors: parsed.error.issues.map((i) => `${rel}: ${i.path.join('.') || 'case'}: ${i.message}`) }
  const c = { ...parsed.data, id: parsed.data.id ?? rel, dir, raw: readFileSync(join(dir, 'case.json'), 'utf8') }
  const errors = []
  if (c.prompt_file && !existsSync(join(dir, c.prompt_file))) errors.push(`${c.id}: prompt_file ${c.prompt_file} is missing`)
  for (const [to, from] of Object.entries(c.files)) if (!existsSync(join(dir, from))) errors.push(`${c.id}: files.${to}: ${from} is missing`)
  for (const check of c.checks) {
    for (const p of [check.pattern, check.output_matches].filter(Boolean)) {
      try {
        new RegExp(p)
      } catch (e) {
        errors.push(`${c.id}: check ${check.id ?? check.type}: bad pattern (${e.message})`)
      }
    }
  }
  for (const [i, a] of (c.answers ?? []).entries()) {
    try {
      new RegExp(a.when)
    } catch (e) {
      errors.push(`${c.id}: answers.${i}: bad pattern in when (${e.message})`)
    }
  }
  c.prompt = c.prompt ?? (c.prompt_file && existsSync(join(dir, c.prompt_file)) ? readFileSync(join(dir, c.prompt_file), 'utf8') : '')
  return { case: errors.length ? null : c, errors }
}

/** Cases whose id or node starts with one of the filters; all cases without a filter. */
export const select = (cases, filters) =>
  filters.length ? cases.filter((c) => filters.some((f) => c.id === f || c.id.startsWith(`${f}/`) || c.node === f)) : cases
