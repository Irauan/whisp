import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { claudeArgs, parseStream, roleOf } from '../../scripts/evals/agent.mjs'
import { findCases, loadCase, select } from '../../scripts/evals/case.mjs'
import { grade, gradeCheck } from '../../scripts/evals/grade.mjs'
import { combine, converse, endsOnQuestion } from '../../scripts/evals/dialog.mjs'
import { caseStatus, main, pool } from '../../scripts/evals/run.mjs'
import { diff, makeSnapshot, manifest } from '../../scripts/evals/snapshot.mjs'

const temps: string[] = []
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
})

/** A temporary folder with the given files. */
function folder(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'aether-eval-test-'))
  temps.push(root)
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true })
    writeFileSync(join(root, p), text)
  }
  return root
}

const processJson = JSON.stringify({
  nodes: [
    { id: 'intake', file: 'nodes/intake.md', owner: 'starting-session' },
    { id: 'review', file: 'nodes/review.md', owner: 'reviewer' }
  ],
  roles: { 'starting-session': { model: 'opus', effort: 'medium' }, reviewer: { model: 'opus', effort: 'medium' }, advisor: { model: 'fable', effort: 'default' } }
})

const caseJson = (c: object) => JSON.stringify({ description: 'd', node: 'intake', prompt: 'p', checks: [{ type: 'file_exists', path: 'a' }], ...c })

describe('eval cases', () => {
  it('finds and loads cases, with the folder as id', () => {
    const root = folder({ 'evals/cases/intake/multi/case.json': caseJson({}), 'evals/cases/review/x/case.json': caseJson({ node: 'review' }) })
    const dirs = findCases(root)
    expect(dirs).toHaveLength(2)
    const c = loadCase(root, dirs[0])
    expect(c.errors).toEqual([])
    expect(c.case.id).toBe('intake/multi')
    expect(c.case.checks[0].type).toBe('file_exists')
  })

  it('reports a case without checks, with both prompts, or with a missing file', () => {
    const root = folder({
      'evals/cases/a/case.json': caseJson({ checks: [] }),
      'evals/cases/b/case.json': caseJson({ prompt_file: 'in.md' }),
      'evals/cases/c/case.json': caseJson({ files: { 'docs/x.md': 'missing.md' } }),
      'evals/cases/d/case.json': caseJson({ checks: [{ type: 'nope' }] }),
      'evals/cases/e/case.json': '{ not json'
    })
    const errors = findCases(root).flatMap((d) => loadCase(root, d).errors)
    expect(errors.join('\n')).toMatch(/^a: checks/m)
    expect(errors.join('\n')).toMatch(/^b: .*exactly one of prompt and prompt_file/m)
    expect(errors.join('\n')).toMatch(/^c: files\.docs\/x\.md: missing\.md is missing/m)
    expect(errors.join('\n')).toMatch(/^d: checks\.0/m)
    expect(errors.join('\n')).toMatch(/^e: case\.json is not valid JSON/m)
  })

  it('reads a prompt file', () => {
    const root = folder({ 'evals/cases/a/case.json': caseJson({ prompt: undefined, prompt_file: 'in.md' }), 'evals/cases/a/in.md': 'the idea' })
    expect(loadCase(root, findCases(root)[0]).case.prompt).toBe('the idea')
  })

  it('selects by id, folder prefix or node', () => {
    const cases = [{ id: 'intake/multi', node: 'intake' }, { id: 'intake/one', node: 'intake' }, { id: 'rev/x', node: 'review' }]
    expect(select(cases, []).length).toBe(3)
    expect(select(cases, ['intake']).map((c) => c.id)).toEqual(['intake/multi', 'intake/one'])
    expect(select(cases, ['review']).map((c) => c.id)).toEqual(['rev/x'])
    expect(select(cases, ['intake/one']).map((c) => c.id)).toEqual(['intake/one'])
  })
})

describe('eval snapshot', () => {
  it('copies a folder without leaks, adds the case files, and sees what a run changes', () => {
    const src = folder({
      'docs/process/process.json': processJson,
      'docs/milestones/m1/metrics.md': 'S3-F2 found',
      'docs/features/x/reviews/s1.json': '{}',
      'docs/features/x/brief.md': 'brief',
      'evals/cases/a/case.json': '{}',
      'openspec/changes/c/specs/s/spec.md': 'the answer',
      'node_modules/x/index.js': '',
      '.claude/settings.local.json': '{}'
    })
    const caseDir = folder({ 'idea.md': 'my idea' })
    const dest = join(folder({}), 'snap')
    const snap = makeSnapshot({ root: src, source: { dir: src }, dest, kase: { dir: caseDir, files: { 'docs/idea.md': 'idea.md' }, remove: ['docs/features/x/brief.md'], node_modules: false } })
    expect(snap.removed).toEqual(['docs/features/x/brief.md', 'docs/features/x/reviews', 'docs/milestones', 'evals', 'openspec'])
    expect(existsSync(join(dest, 'docs/process/process.json'))).toBe(true)
    expect(existsSync(join(dest, 'node_modules'))).toBe(false)
    expect(existsSync(join(dest, '.claude/settings.local.json'))).toBe(false)
    expect(readFileSync(join(dest, 'docs/idea.md'), 'utf8')).toBe('my idea')

    const before = manifest(dest)
    writeFileSync(join(dest, 'docs/new.md'), 'new')
    writeFileSync(join(dest, 'docs/idea.md'), 'changed')
    rmSync(join(dest, 'docs/process/process.json'))
    expect(diff(before, manifest(dest))).toEqual({ added: ['docs/new.md'], changed: ['docs/idea.md'], deleted: ['docs/process/process.json'] })
  })
})

describe('eval graders', () => {
  const dir = () => folder({ 'docs/features/a/brief.md': 'Status: draft\n## Goal\n', 'docs/features/b/brief.md': 'Status: draft\n' })
  const run = (over = {}) => ({ output: { all: 'Which feature first?\nDone.', final: 'Done.' }, tools: ['Read', 'AskUserQuestion'], dir: dir(), changes: { added: ['docs/features/a/brief.md'], changed: [], deleted: [] }, ...over })

  it('checks the output, in all text or the final message', () => {
    expect(gradeCheck({ type: 'output_matches', pattern: 'which feature', flags: 'i', scope: 'all' }, run()).pass).toBe(true)
    expect(gradeCheck({ type: 'output_matches', pattern: 'which feature', flags: 'i', scope: 'final' }, run()).pass).toBe(false)
    expect(gradeCheck({ type: 'output_lacks', pattern: 'approved', flags: 'i', scope: 'all' }, run()).pass).toBe(true)
  })

  it('checks files and globs', () => {
    const r = run()
    expect(gradeCheck({ type: 'file_exists', path: 'docs/features/a/brief.md' }, r).pass).toBe(true)
    expect(gradeCheck({ type: 'file_absent', path: 'docs/features/a/brief.md' }, r).pass).toBe(false)
    expect(gradeCheck({ type: 'file_matches', path: 'docs/features/a/brief.md', pattern: '^Status: draft', flags: 'm' }, r).pass).toBe(true)
    expect(gradeCheck({ type: 'glob_count', glob: 'docs/features/*/brief.md', min: 2, max: 2 }, r).pass).toBe(true)
    const three = gradeCheck({ type: 'glob_count', glob: 'docs/features/*/brief.md', min: 3 }, r)
    expect(three).toMatchObject({ pass: false })
    expect(three.detail).toMatch(/^2 match/)
  })

  it('checks what the run changed', () => {
    const r = run({ changes: { added: ['docs/features/a/brief.md'], changed: ['src/x.ts'], deleted: [] } })
    expect(gradeCheck({ type: 'unchanged', paths: ['src'] }, r)).toEqual({ pass: false, detail: 'changed: src/x.ts' })
    expect(gradeCheck({ type: 'unchanged', paths: ['tests', 'docs/process/**'] }, r).pass).toBe(true)
    expect(gradeCheck({ type: 'changed_only', paths: ['docs/features/**'] }, r).pass).toBe(false)
    expect(gradeCheck({ type: 'changed_only', paths: ['docs/features', 'src/*.ts'] }, r).pass).toBe(true)
  })

  it('runs a command in the snapshot', () => {
    const r = run()
    expect(gradeCheck({ type: 'command', run: 'node -e "process.exit(0)"', exit: 0 }, r).pass).toBe(true)
    expect(gradeCheck({ type: 'command', run: 'node -e "process.exit(3)"', exit: 0 }, r).detail).toMatch(/^exit 3, expected 0/)
    expect(gradeCheck({ type: 'command', run: 'node -e "console.log(\'brief ok\')"', exit: 0, output_matches: 'ok$' }, r).pass).toBe(true)
  })

  it('counts tools', () => {
    expect(gradeCheck({ type: 'tool_used', tool: 'AskUserQuestion', min: 1 }, run()).pass).toBe(true)
    expect(gradeCheck({ type: 'tool_used', tool: 'Agent', min: 1 }, run()).pass).toBe(false)
    expect(gradeCheck({ type: 'tool_used', tool: 'Read', min: 0, max: 0 }, run()).pass).toBe(false)
  })

  it('fails a run with an agent error, whatever its checks say', () => {
    expect(grade([{ type: 'file_exists', path: 'docs/features/a/brief.md' }], run()).pass).toBe(true)
    expect(grade([{ type: 'file_exists', path: 'docs/features/a/brief.md' }], run({ error: 'timed out' })).pass).toBe(false)
  })
})

describe('eval agent', () => {
  it('takes the role, model and effort from process.json, and the case first', () => {
    const p = JSON.parse(processJson)
    expect(roleOf({ node: 'review' }, p)).toEqual({ role: 'reviewer', model: 'opus', effort: 'medium' })
    expect(roleOf({ node: 'review', model: 'sonnet', effort: 'high' }, p)).toEqual({ role: 'reviewer', model: 'sonnet', effort: 'high' })
    expect(roleOf({ node: 'review', role: 'advisor' }, p)).toEqual({ role: 'advisor', model: 'fable', effort: null })
    expect(roleOf({ node: 'nope' }, p).error).toMatch(/not in process\.json/)
  })

  it('loads only the project settings, and the agent only when the role has a file', () => {
    const agent = claudeArgs({ role: 'reviewer', model: 'opus', effort: 'medium', maxTurns: 5, hasAgentFile: true })
    expect(agent.join(' ')).toBe('-p --output-format stream-json --verbose --setting-sources project --permission-mode auto --agent reviewer --model opus --effort medium --max-turns 5')
    expect(claudeArgs({ role: 'starting-session', model: 'opus', effort: null, hasAgentFile: false })).not.toContain('--agent')
  })

  it('reads the text, questions, tools and usage of a transcript', () => {
    const lines = [
      { type: 'system', subtype: 'init', model: 'claude-opus-5-5', permissionMode: 'auto', output_style: 'default' },
      { type: 'assistant', message: { content: [{ type: 'text', text: 'I found 2 features.' }, { type: 'tool_use', name: 'AskUserQuestion', input: { question: 'Which first?' } }] } },
      { type: 'assistant', parent_tool_use_id: 'x', message: { content: [{ type: 'text', text: 'subagent text' }, { type: 'tool_use', name: 'Grep', input: {} }] } },
      { type: 'result', subtype: 'success', is_error: false, session_id: 's9', result: 'Done.', num_turns: 3, duration_ms: 10, total_cost_usd: 0.5, usage: { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 3, cache_creation_input_tokens: 4, output_tokens_details: { thinking_tokens: 1 } } }
    ]
    const r = parseStream(`not json\n${lines.map((l) => JSON.stringify(l)).join('\n')}\n`)
    expect(r.final).toBe('Done.')
    expect(r.all).toContain('I found 2 features.')
    expect(r.all).toContain('Which first?')
    expect(r.all).not.toContain('subagent text')
    expect(r.tools).toEqual(['AskUserQuestion'])
    expect(r.questions).toEqual(['{"question":"Which first?"}'])
    expect(r.session_id).toBe('s9')
    expect(r).toMatchObject({ model: 'claude-opus-5-5', error: null, turns: 3, cost_usd: 0.5, tokens: { input: 1, output: 2, cache_read: 3, cache_write: 4, thinking: 1 } })
    expect(parseStream('').error).toBe('no result event')
    expect(parseStream(JSON.stringify({ type: 'result', is_error: true, subtype: 'error_max_turns', result: '' })).error).toMatch(/^error_max_turns/)
  })
})

describe('eval run', () => {
  it('runs jobs with a limit and keeps their order', async () => {
    let active = 0
    let peak = 0
    const job = (v: number) => async () => {
      active++
      peak = Math.max(peak, active)
      await new Promise((r) => setTimeout(r, 5))
      active--
      return v
    }
    expect(await pool([1, 2, 3, 4, 5].map(job), 2)).toEqual([1, 2, 3, 4, 5])
    expect(peak).toBe(2)
  })

  it('names a case pass, flaky, fail or error', () => {
    expect(caseStatus([{ pass: true }, { pass: true }])).toBe('pass')
    expect(caseStatus([{ pass: true }, { pass: false }])).toBe('flaky')
    expect(caseStatus([{ pass: false }, { pass: false }])).toBe('fail')
    expect(caseStatus([{ pass: false, error: 'x' }, { pass: false, error: 'y' }])).toBe('error')
  })

  it('runs each case in a fresh snapshot with a fake agent, and writes a result without local paths', async () => {
    const root = folder({
      'docs/process/process.json': processJson,
      'docs/process/nodes/intake.md': '# Intake\n',
      'evals/cases/intake/two/case.json': caseJson({
        runs: 3,
        checks: [
          { id: 'briefs', type: 'glob_count', glob: 'docs/features/*/brief.md', min: 2 },
          { id: 'asks', type: 'output_matches', pattern: 'which feature', scope: 'all' },
          { id: 'process-untouched', type: 'unchanged', paths: ['docs/process'] }
        ]
      })
    })
    let call = 0
    const seen: string[][] = []
    // The fake agent writes two briefs, except on its second run: a flaky case.
    const agent = async ({ snapshot }: { snapshot: string }) => {
      call++
      seen.push(readdirSync(snapshot))
      const n = call === 2 ? 1 : 2
      for (let i = 0; i < n; i++) {
        mkdirSync(join(snapshot, `docs/features/f${i}`), { recursive: true })
        writeFileSync(join(snapshot, `docs/features/f${i}/brief.md`), 'Status: draft\n')
      }
      return { all: 'Which feature goes first?', final: 'Which feature goes first?', tools: [], error: null, tokens: { input: 1, output: 1, cache_read: 0, cache_write: 0, thinking: 0 }, cost_usd: 0.25 }
    }
    const logs: string[] = []
    const code = await main(['--from', root, '--label', 't'], { agent, root, log: (s: string) => logs.push(s), now: new Date('2026-12-02T10:00:00Z') })
    expect(code).toBe(1)
    expect(call).toBe(3)
    for (const files of seen) expect(files).not.toContain('evals')
    const report = JSON.parse(readFileSync(join(root, 'evals/results/20261202-100000-t.json'), 'utf8'))
    expect(report.cases[0]).toMatchObject({ id: 'intake/two', status: 'flaky', passes: 2, role: 'starting-session', model: 'opus' })
    expect(report.cases[0].runs[1].checks.find((c: { id: string }) => c.id === 'briefs')).toMatchObject({ pass: false })
    expect(report.totals).toMatchObject({ runs: 3, passes: 2, cost_usd: 0.75 })
    expect(JSON.stringify(report)).not.toContain(root.replaceAll('\\', '\\\\'))
    expect(logs.join('\n')).toMatch(/FLAKY intake\/two {2}2\/3/)
  })

  it('stops on a case error before any run', async () => {
    const root = folder({ 'docs/process/process.json': processJson, 'evals/cases/bad/case.json': caseJson({ checks: [] }) })
    let called = false
    const code = await main(['--from', root], { agent: async () => ((called = true), {}), root, log: () => {} })
    expect(code).toBe(2)
    expect(called).toBe(false)
  })
})

type Turn = { final?: string; questions?: string[]; session_id?: string | null; error?: string | null; cost_usd?: number; turns?: number; tokens?: object; all?: string; tools?: string[] }
type Call = { prompt: string; resume: string | null; transcript: string; timeoutMs: number }

/** A fake agent that plays the given turns in order, and records each call. */
function scripted(turns: Turn[]) {
  const calls: Call[] = []
  const agent = async (c: Call) => {
    calls.push(c)
    const t = turns[calls.length - 1] ?? { final: 'Done.' }
    return { session_id: 's1', tools: [], all: t.final, error: null, ...t }
  }
  return { agent, calls }
}

const answers = [
  { when: 'which feature .* first', answer: 'usage-ring' },
  { when: 'approve', answer: 'Approve' }
]
const noChanges = { added: [], changed: [], deleted: [] }

describe('eval dialog', () => {
  it('answers each question, in the same session, and sums the usage', async () => {
    const usage = { input: 1, output: 2, cache_read: 3, cache_write: 4, thinking: 0 }
    const { agent, calls } = scripted([
      { final: 'Which feature goes first?', cost_usd: 0.25, turns: 2, tokens: usage },
      { final: 'Here is the brief. Approve?', cost_usd: 0.5, turns: 3, tokens: usage, tools: ['Write'] },
      { final: 'Done: the brief is approved.', cost_usd: 0.25, turns: 1, tokens: usage }
    ])
    const out = await converse({ agent, answers, prompt: 'p', transcript: 'x/r1.jsonl', timeoutMs: 60_000 })
    expect(calls.map((c) => [c.prompt, c.resume, c.transcript])).toEqual([
      ['p', null, 'x/r1.jsonl'],
      ['usage-ring', 's1', 'x/r1.t2.jsonl'],
      ['Approve', 's1', 'x/r1.t3.jsonl']
    ])
    expect(out.dialog).toEqual({ answered: 2, failures: [] })
    expect(out).toMatchObject({ final: 'Done: the brief is approved.', cost_usd: 1, turns: 6, tools: ['Write'], tokens: { input: 3, cache_write: 12 } })
    expect(out.all).toContain('Which feature goes first?')
  })

  it('matches an answer against its own turn only', async () => {
    // Turn 1 says "approve" in a message before its question; only the question counts.
    const { agent, calls } = scripted([{ all: 'I will ask you to approve later.', final: 'Which feature goes first?' }, { final: 'Done.' }])
    const out = await converse({ agent, answers, prompt: 'p', transcript: 'r.jsonl', timeoutMs: 60_000 })
    expect(calls).toHaveLength(2)
    expect(out.dialog).toEqual({ answered: 1, failures: ['expected question not asked: /approve/'] })
  })

  it('fails a question that has no answer, without its text', async () => {
    const { agent, calls } = scripted([{ final: 'I wrote C:\\Users\\someone\\brief.md.\n\nShould I also add tests?' }])
    const out = await converse({ agent, answers, prompt: 'p', transcript: 'r.jsonl', timeoutMs: 60_000 })
    expect(calls).toHaveLength(1)
    expect(out.dialog.failures[0]).toBe('turn 1: unexpected question, no unused answer matches')
    expect(JSON.stringify(out.dialog)).not.toContain('Users')
  })

  it('answers in any order, several in one reply, and lets an optional answer go unused', async () => {
    const all = [...answers, { when: 'color', answer: 'Blue', optional: true }]
    const { agent, calls } = scripted([{ final: 'Approve the brief? And which feature goes first?' }, { final: 'Done.' }])
    const out = await converse({ agent, answers: all, prompt: 'p', transcript: 'r.jsonl', timeoutMs: 60_000 })
    expect(calls.map((c) => c.prompt)).toEqual(['p', 'usage-ring\n\nApprove'])
    expect(out.dialog).toEqual({ answered: 2, failures: [] })
  })

  it('counts an AskUserQuestion attempt as a question', () => {
    expect(endsOnQuestion({ final: 'Done.', questions: ['{"question":"x"}'] })).toBe(true)
    expect(endsOnQuestion({ final: 'Is it ok? I chose a.\n\nDone.' })).toBe(false)
    expect(endsOnQuestion({ final: '' })).toBe(false)
  })

  it('stops on an agent error, and on a turn with no session id', async () => {
    const err = scripted([{ final: 'Which feature goes first?', error: 'error_max_turns: x' }])
    const out = await converse({ agent: err.agent, answers, prompt: 'p', transcript: 'r.jsonl', timeoutMs: 60_000 })
    expect(err.calls).toHaveLength(1)
    expect(out.error).toMatch(/max_turns/)
    expect(out.dialog.failures).toEqual([])
    const noId = scripted([{ final: 'Which feature goes first?', session_id: null }])
    expect((await converse({ agent: noId.agent, answers, prompt: 'p', transcript: 'r.jsonl', timeoutMs: 60_000 })).error).toMatch(/no session id/)
  })

  it('shares one timeout between the turns', async () => {
    let t = 0
    const { agent, calls } = scripted([{ final: 'Which feature goes first?' }])
    const slow = async (c: Call) => ((t += 40_000), agent(c))
    const out = await converse({ agent: slow, answers, prompt: 'p', transcript: 'r.jsonl', timeoutMs: 60_000, now: () => t })
    expect(calls.map((c) => c.timeoutMs)).toEqual([60_000, 20_000])
    expect(out.error).toBeNull()
    const late = scripted([{ final: 'Which feature goes first?' }])
    const slower = async (c: Call) => ((t += 70_000), late.agent(c))
    t = 0
    expect((await converse({ agent: slower, answers, prompt: 'p', transcript: 'r.jsonl', timeoutMs: 60_000, now: () => t })).error).toMatch(/timed out/)
  })

  it('keeps one turn and no answers check for a case without answers', async () => {
    const { agent, calls } = scripted([{ final: 'Which feature goes first?' }])
    const out = await converse({ agent, prompt: 'p', transcript: 'r.jsonl', timeoutMs: 60_000 })
    expect(calls).toHaveLength(1)
    expect(out.dialog).toBeNull()
    const check = { type: 'output_matches', pattern: 'which feature', flags: 'i', scope: 'all' }
    expect(grade([check], { output: { all: out.all, final: out.final }, tools: [], dir: '.', changes: noChanges, dialog: null }).checks).toHaveLength(1)
    expect(combine([]).tokens).toBeNull()
  })

  it('rejects a bad when pattern, and grades the answers', () => {
    const root = folder({ 'evals/cases/a/case.json': caseJson({ answers: [{ when: '(', answer: 'x' }] }) })
    expect(loadCase(root, join(root, 'evals/cases/a')).errors[0]).toMatch(/answers\.0: bad pattern/)
    const dialog = { answered: 0, failures: ['expected question not asked: /x/'] }
    const g = grade([], { output: { all: '', final: '' }, tools: [], dir: '.', changes: noChanges, dialog })
    expect(g).toMatchObject({ pass: false, checks: [{ id: 'answers', pass: false, detail: 'expected question not asked: /x/' }] })
  })

  it('runs a case with answers end to end and keeps the questions out of the result', async () => {
    const root = folder({
      'docs/process/process.json': processJson,
      'docs/process/nodes/intake.md': '# Intake\n',
      'evals/cases/intake/dialog/case.json': caseJson({
        runs: 1,
        answers: [{ when: 'which', answer: 'f0' }],
        checks: [{ id: 'brief', type: 'file_exists', path: 'docs/features/f0/brief.md' }]
      })
    })
    const agent = async ({ snapshot, resume, prompt }: { snapshot: string; resume: string | null; prompt: string }) => {
      if (!resume) return { session_id: 's', final: `I read ${snapshot}. Which feature first?`, all: snapshot, tools: [], error: null }
      mkdirSync(join(snapshot, `docs/features/${prompt}`), { recursive: true })
      writeFileSync(join(snapshot, `docs/features/${prompt}/brief.md`), 'x')
      return { session_id: 's', final: 'Done.', tools: [], error: null }
    }
    const code = await main(['--from', root, '--label', 'd'], { agent, root, log: () => {}, now: new Date('2026-12-02T10:00:00Z') })
    expect(code).toBe(0)
    const text = readFileSync(join(root, 'evals/results/20261202-100000-d.json'), 'utf8')
    expect(JSON.parse(text).cases[0].runs[0]).toMatchObject({ pass: true, answered: 1 })
    expect(text).not.toContain('aether-evals')
  })
})
