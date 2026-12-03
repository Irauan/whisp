// eval: runs eval cases. Each case runs its subject (a node with its owner role, a skill, an agent or a
// rule of CLAUDE.md), headless, several times, each time in a fresh snapshot of the repository, and
// grades each run with deterministic checks.
//
//   npm run eval -- [<case id | case folder prefix | subject id | kind:id> ...] [--ref <git ref>] [--from <folder>]
//                   [--runs <n>] [--parallel <n>] [--label <text>] [--keep] [--dry-run] [--no-write]
//
//   --ref      the commit to test (default HEAD). The nodes, roles and skills come from this commit.
//   --from     a folder to copy instead of a commit: to test node edits before they are committed.
//   --runs     runs per case (default: the case's runs, else 3). A case passes only when every run passes.
//   --dry-run  make the snapshot of each case and print the claude command; run nothing.
//   --keep     keep the snapshots (under the system temp folder) to look at what a run wrote.
//
// Results: evals/results/<run id>.json (scores, tokens, cost, versions; no transcript, no local path).
// Transcripts: evals/.runs/<run id>/ (local only, gitignored: they hold local paths).
// Exit 0 when every case passes, 1 when one does not, 2 on a usage or case error.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { claudeArgs, roleOf, runClaude } from './agent.mjs'
import { findCases, loadCase, select, subjectFile, subjectOf } from './case.mjs'
import { converse } from './dialog.mjs'
import { grade } from './grade.mjs'
import { checkCase, LOCK_FILE } from './lock.mjs'
import { diff, fileHash, makeSnapshot, manifest, resolveRef } from './snapshot.mjs'
import { repoRoot } from '../process/lib.mjs'
import { isMain, options } from '../process/md.mjs'

export const ENGINE_VERSION = 3
export const RESULTS_DIR = 'evals/results'
export const TRANSCRIPTS_DIR = 'evals/.runs'
const DEFAULT_RUNS = 3
const DEFAULT_TIMEOUT_MIN = 20

const slug = (id) => id.replace(/[^\w.-]+/g, '_')
const stamp = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-')

/** Runs `jobs` (functions returning promises) with at most `n` at once, in order of start. */
export async function pool(jobs, n) {
  const results = new Array(jobs.length)
  let next = 0
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++
      results[i] = await jobs[i]()
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, jobs.length)) }, worker))
  return results
}

/** pass: every run passed. fail: none passed. flaky: some passed. error: every run failed to run. */
export function caseStatus(runs) {
  const passes = runs.filter((r) => r.pass).length
  if (passes === runs.length) return 'pass'
  if (runs.every((r) => r.error)) return 'error'
  return passes === 0 ? 'fail' : 'flaky'
}

/**
 * One run of one case: snapshot, agent, grade. `agent` runs claude; tests pass a fake.
 * Returns the run record (no local path in it).
 */
export async function runOnce({ root, kase, n, source, work, transcripts, agent, keep, dryRun }) {
  const dir = join(work, slug(kase.id), `r${n}`)
  const rec = { n, pass: false, error: null }
  try {
    const snap = makeSnapshot({ root, source, dest: dir, kase })
    const processJson = JSON.parse(readFileSync(join(dir, 'docs/process/process.json'), 'utf8'))
    const r = roleOf(kase, processJson)
    if (r.error) throw new Error(r.error)
    const hasAgentFile = existsSync(join(dir, '.claude/agents', `${r.role}.md`))
    if (kase.agent && r.role === kase.agent && !hasAgentFile) throw new Error(`the agent file .claude/agents/${kase.agent}.md is missing`)
    // The hash of the instruction under test; null for a skill that does not exist yet.
    const subject = fileHash(dir, subjectFile(kase, processJson))
    Object.assign(rec, {
      role: r.role,
      model: r.model,
      effort: r.effort,
      versions: {
        subject,
        ...(kase.node ? { node: subject } : {}),
        role: hasAgentFile ? fileHash(dir, `.claude/agents/${r.role}.md`) : null,
        process: fileHash(dir, 'docs/process/process.json')
      },
      removed: snap.removed
    })
    const args = claudeArgs({ ...r, maxTurns: kase.max_turns, hasAgentFile })
    if (dryRun) {
      Object.assign(rec, { dry_run: true, command: `claude ${args.join(' ')}`, snapshot: keep ? dir : undefined })
      return rec
    }
    const before = manifest(dir)
    mkdirSync(transcripts, { recursive: true })
    const out = await converse({
      agent,
      answers: kase.answers,
      snapshot: dir,
      prompt: kase.prompt,
      args,
      transcript: join(transcripts, `${slug(kase.id)}-r${n}.jsonl`),
      timeoutMs: (kase.timeout_min ?? DEFAULT_TIMEOUT_MIN) * 60_000
    })
    const changes = diff(before, manifest(dir))
    // A trigger case ends at its turn cap on purpose: the pick is made, the skill need not finish.
    const capped = Boolean(kase.max_turns_ok && /^error_max_turns/.test(out.error ?? ''))
    if (capped) out.error = null
    const g = grade(kase.checks, { output: { all: out.all ?? '', final: out.final ?? '' }, tools: out.tools ?? [], calls: out.calls ?? [], dir, changes, error: out.error, dialog: out.dialog })
    Object.assign(rec, {
      pass: g.pass,
      error: out.error ?? null,
      ...(capped ? { capped } : {}),
      checks: g.checks,
      changes,
      model_reported: out.model ?? null,
      settings: out.settings ?? null,
      tokens: out.tokens ?? null,
      cost_usd: out.cost_usd ?? null,
      turns: out.turns ?? null,
      answered: out.dialog ? out.dialog.answered : undefined,
      duration_ms: out.duration_ms ?? null
    })
  } catch (e) {
    rec.error = e.message
  } finally {
    if (!keep) {
      rmSync(dir, { recursive: true, force: true })
      rmSync(`${dir}-profile`, { recursive: true, force: true })
    }
  }
  return rec
}

/** Sums tokens and cost over run records. */
export function totals(runs) {
  const t = { runs: runs.length, passes: runs.filter((r) => r.pass).length, cost_usd: 0, tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0, thinking: 0 } }
  for (const r of runs) {
    t.cost_usd += r.cost_usd ?? 0
    for (const k of Object.keys(t.tokens)) t.tokens[k] += r.tokens?.[k] ?? 0
  }
  t.cost_usd = Math.round(t.cost_usd * 10000) / 10000
  return t
}

const fmtTokens = (t) => (t ? `${Math.round((t.input + t.output + t.cache_read + t.cache_write) / 100) / 10}k tok` : '')

export async function main(argv, { agent = runClaude, root = repoRoot(), log = console.log, now = new Date() } = {}) {
  const o = options(argv)
  const errors = []
  const loaded = findCases(root).map((d) => loadCase(root, d))
  for (const l of loaded) errors.push(...l.errors)
  const cases = select(loaded.map((l) => l.case).filter(Boolean), o._)
  for (const c of cases) {
    const broken = checkCase(c.dir)
    if (broken) errors.push(`${c.id}: ${broken}. A locked case changes only on the user's approval: then run eval:lock again.`)
  }
  if (errors.length) {
    for (const e of errors) console.error(`eval: ${e}`)
    return 2
  }
  if (!cases.length) {
    console.error(o._.length ? `eval: no case matches ${o._.join(', ')}` : 'eval: no case in evals/cases')
    return 2
  }
  let source
  if (typeof o.from === 'string') {
    if (!existsSync(join(o.from, 'docs/process/process.json'))) {
      console.error(`eval: ${o.from} is not a copy of the repository (no docs/process/process.json)`)
      return 2
    }
    source = { dir: resolve(o.from) }
  } else {
    const ref = typeof o.ref === 'string' ? o.ref : 'HEAD'
    const sha = resolveRef(root, ref)
    if (!sha) {
      console.error(`eval: ${ref} is not a commit`)
      return 2
    }
    source = { ref, sha }
  }
  const runsOpt = o.runs === undefined ? null : Number(o.runs)
  if (runsOpt !== null && !(Number.isInteger(runsOpt) && runsOpt > 0)) {
    console.error('eval: --runs must be a positive whole number')
    return 2
  }
  const parallel = o.parallel === undefined ? 1 : Number(o.parallel)
  const runId = `${stamp(now)}${typeof o.label === 'string' ? `-${slug(o.label)}` : ''}`
  const work = join(tmpdir(), 'aether-evals', runId)
  const transcripts = join(root, TRANSCRIPTS_DIR, runId)
  const dryRun = Boolean(o['dry-run'])
  const keep = Boolean(o.keep)

  log(`eval ${runId}: ${cases.length} case(s) on ${source.sha ? `${source.ref} (${source.sha.slice(0, 12)})` : 'a folder copy'}${dryRun ? ', dry run' : ''}`)
  const jobs = cases.flatMap((kase) => {
    const k = dryRun ? 1 : (runsOpt ?? kase.runs ?? DEFAULT_RUNS)
    return Array.from({ length: k }, (_, i) => async () => {
      const rec = await runOnce({ root, kase, n: i + 1, source, work, transcripts, agent, keep, dryRun })
      const what = rec.dry_run ? rec.command : rec.error ? `ERROR ${rec.error}` : rec.pass ? 'PASS' : `FAIL ${rec.checks.filter((c) => !c.pass).map((c) => `${c.id}: ${c.detail}`).join('; ')}`
      log(`  ${kase.id} r${rec.n}: ${what}${rec.tokens ? ` (${fmtTokens(rec.tokens)}, $${(rec.cost_usd ?? 0).toFixed(2)})` : ''}`)
      if (rec.settings?.outputStyle && !/^default$/i.test(rec.settings.outputStyle)) log(`  warning: the run used output style "${rec.settings.outputStyle}", not the default`)
      if (rec.dry_run && rec.snapshot) log(`  snapshot: ${rec.snapshot}`)
      return { kase, rec }
    })
  })
  const done = await pool(jobs, parallel)
  if (dryRun) return done.some((d) => d.rec.error) ? 1 : 0

  const results = cases.map((kase) => {
    const runs = done.filter((d) => d.kase === kase).map((d) => d.rec)
    const first = runs.find((r) => r.role) ?? {}
    return {
      id: kase.id,
      subject: subjectOf(kase),
      // The lock of the case when it ran: eval:first ties a red run to the locked case, not to a commit.
      lock: existsSync(join(kase.dir, LOCK_FILE)) ? (JSON.parse(readFileSync(join(kase.dir, LOCK_FILE), 'utf8')).sha256 ?? null) : null,
      ...(kase.node ? { node: kase.node } : {}),
      role: first.role ?? null,
      model: first.model ?? null,
      effort: first.effort ?? null,
      versions: first.versions ?? null,
      status: caseStatus(runs),
      passes: runs.filter((r) => r.pass).length,
      runs: runs.map(({ removed, ...r }) => r),
      totals: totals(runs)
    }
  })
  const all = results.flatMap((r) => r.runs)
  const report = {
    run_id: runId,
    engine: ENGINE_VERSION,
    source: source.sha ? { ref: source.ref, sha: source.sha } : { from: 'folder' },
    started: now.toISOString(),
    finished: new Date().toISOString(),
    cases: results,
    totals: totals(all)
  }
  log('')
  for (const r of results) log(`${r.status.toUpperCase().padEnd(5)} ${r.id}  ${r.passes}/${r.runs.length}  ${fmtTokens(r.totals.tokens)}  $${r.totals.cost_usd.toFixed(2)}`)
  log(`total: ${report.totals.passes}/${report.totals.runs} runs passed, $${report.totals.cost_usd.toFixed(2)}`)
  if (!o['no-write']) {
    mkdirSync(join(root, RESULTS_DIR), { recursive: true })
    writeFileSync(join(root, RESULTS_DIR, `${runId}.json`), `${JSON.stringify(report, null, 2)}\n`)
    log(`result: ${RESULTS_DIR}/${runId}.json; transcripts: ${TRANSCRIPTS_DIR}/${runId}/`)
  }
  if (!keep) rmSync(work, { recursive: true, force: true })
  return results.every((r) => r.status === 'pass') ? 0 : 1
}

if (isMain(import.meta.url)) process.exit(await main(process.argv.slice(2)))
