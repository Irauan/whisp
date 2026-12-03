// The subject of a case: a node, a skill, an agent or a rule of CLAUDE.md. And trigger checks:
// whether a plain request picks a skill or an agent, read from the tool calls of the run.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parseStream, roleOf } from '../../scripts/evals/agent.mjs'
import { findCases, loadCase, select, subjectFile, subjectOf } from '../../scripts/evals/case.mjs'
import { combine } from '../../scripts/evals/dialog.mjs'
import { gradeCheck } from '../../scripts/evals/grade.mjs'
import { main } from '../../scripts/evals/run.mjs'

const temps: string[] = []
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
})

function folder(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'aether-eval-subject-'))
  temps.push(root)
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true })
    writeFileSync(join(root, p), text)
  }
  return root
}

const processJson = JSON.stringify({
  nodes: [{ id: 'intake', file: 'nodes/intake.md', owner: 'starting-session' }],
  roles: { 'starting-session': { model: 'opus', effort: 'medium' }, reviewer: { model: 'opus', effort: 'medium' } }
})
const p = JSON.parse(processJson)

const base = { description: 'd', prompt: 'p', checks: [{ type: 'file_exists', path: 'a' }] }
const caseJson = (c: object) => JSON.stringify({ ...base, ...c })

const run = (over: object = {}) => ({ output: { all: '', final: '' }, tools: [], calls: [], dir: '.', changes: { added: [], changed: [], deleted: [] }, error: null, ...over })

describe('eval subjects', () => {
  it('takes exactly one subject: node, skill, agent or rule', () => {
    const root = folder({
      'evals/cases/intake/a/case.json': caseJson({ node: 'intake' }),
      'evals/cases/skills/next/b/case.json': caseJson({ skill: 'next' }),
      'evals/cases/agents/reviewer/c/case.json': caseJson({ agent: 'reviewer' }),
      'evals/cases/rules/signing/d/case.json': caseJson({ rule: 'signing' }),
      'evals/cases/none/case.json': caseJson({}),
      'evals/cases/two/case.json': caseJson({ node: 'intake', skill: 'next' })
    })
    const loaded = Object.fromEntries(findCases(root).map((d) => loadCase(root, d)).map((l, i) => [l.case?.id ?? `err${i}`, l]))
    expect(subjectOf(loaded['intake/a'].case)).toEqual({ kind: 'node', id: 'intake' })
    expect(subjectOf(loaded['skills/next/b'].case)).toEqual({ kind: 'skill', id: 'next' })
    expect(subjectOf(loaded['agents/reviewer/c'].case)).toEqual({ kind: 'agent', id: 'reviewer' })
    expect(subjectOf(loaded['rules/signing/d'].case)).toEqual({ kind: 'rule', id: 'signing' })
    const errors = findCases(root).flatMap((d) => loadCase(root, d).errors).join('\n')
    expect(errors).toMatch(/^none: .*exactly one of node, skill, agent and rule/m)
    expect(errors).toMatch(/^two: .*exactly one of node, skill, agent and rule/m)
  })

  it('selects by subject id, or kind and id', () => {
    const cases = [
      { id: 'skills/next/a', skill: 'next' },
      { id: 'intake/a', node: 'intake' },
      { id: 'agents/reviewer/a', agent: 'reviewer' }
    ]
    expect(select(cases, ['next']).map((c) => c.id)).toEqual(['skills/next/a'])
    expect(select(cases, ['agent:reviewer']).map((c) => c.id)).toEqual(['agents/reviewer/a'])
    expect(select(cases, ['skills']).map((c) => c.id)).toEqual(['skills/next/a'])
    expect(select(cases, ['intake']).map((c) => c.id)).toEqual(['intake/a'])
  })

  it('names the file of each subject', () => {
    expect(subjectFile({ node: 'intake' }, p)).toBe('docs/process/nodes/intake.md')
    expect(subjectFile({ skill: 'next' }, p)).toBe('.claude/skills/next/SKILL.md')
    expect(subjectFile({ agent: 'reviewer' }, p)).toBe('.claude/agents/reviewer.md')
    expect(subjectFile({ rule: 'signing' }, p)).toBe('CLAUDE.md')
    expect(subjectFile({ node: 'nope' }, p)).toBeNull()
  })

  it('runs a skill or a rule as the starting session, and an agent as itself', () => {
    expect(roleOf({ skill: 'next' }, p)).toEqual({ role: 'starting-session', model: 'opus', effort: 'medium' })
    expect(roleOf({ rule: 'signing' }, p)).toEqual({ role: 'starting-session', model: 'opus', effort: 'medium' })
    expect(roleOf({ skill: 'next', role: 'reviewer', effort: 'low' }, p)).toEqual({ role: 'reviewer', model: 'opus', effort: 'low' })
    // An agent with a row in process.json takes it; one without takes its own frontmatter (no flags).
    expect(roleOf({ agent: 'reviewer' }, p)).toEqual({ role: 'reviewer', model: 'opus', effort: 'medium' })
    expect(roleOf({ agent: 'eval-author' }, p)).toEqual({ role: 'eval-author', model: null, effort: null })
    expect(roleOf({ agent: 'eval-author', model: 'sonnet' }, p)).toEqual({ role: 'eval-author', model: 'sonnet', effort: null })
    // A trigger case of an agent runs the session that should delegate to it.
    expect(roleOf({ agent: 'eval-author', role: 'starting-session' }, p)).toEqual({ role: 'starting-session', model: 'opus', effort: 'medium' })
  })
})

describe('eval trigger checks', () => {
  const lines = [
    { type: 'system', subtype: 'init', model: 'm' },
    { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Skill', input: { skill: 'next', args: 'usage-ring' } }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Agent', input: { subagent_type: 'reviewer', prompt: 'x' } }] } },
    { type: 'result', subtype: 'error_max_turns', is_error: true, num_turns: 2 }
  ]

  it('reads each tool call with its input', () => {
    const r = parseStream(lines.map((l) => JSON.stringify(l)).join('\n'))
    expect(r.tools).toEqual(['Skill', 'Agent'])
    expect(r.calls).toEqual([
      { name: 'Skill', input: { skill: 'next', args: 'usage-ring' } },
      { name: 'Agent', input: { subagent_type: 'reviewer', prompt: 'x' } }
    ])
    expect(combine([{ calls: [{ name: 'Read', input: {} }] }, { calls: [{ name: 'Skill', input: { skill: 'next' } }] }]).calls).toHaveLength(2)
  })

  it('counts the skills a run picked', () => {
    const r = run({ calls: [{ name: 'Skill', input: { skill: 'next' } }, { name: 'Skill', input: { skill: 'plugin:next' } }] })
    expect(gradeCheck({ type: 'skill_used', skill: 'next', min: 1 }, r)).toEqual({ pass: true, detail: '' })
    expect(gradeCheck({ type: 'skill_used', skill: 'next', min: 1, max: 1 }, r).pass).toBe(true)
    expect(gradeCheck({ type: 'skill_used', skill: 'new-feature', min: 1 }, r)).toEqual({ pass: false, detail: 'skill new-feature picked 0 times; picked: next, plugin:next' })
    expect(gradeCheck({ type: 'skill_used', skill: 'next', min: 0, max: 0 }, r).pass).toBe(false)
  })

  it('counts tool calls whose input matches', () => {
    const r = run({ tools: ['Agent', 'Agent'], calls: [{ name: 'Agent', input: { subagent_type: 'reviewer' } }, { name: 'Agent', input: { subagent_type: 'builder' } }] })
    expect(gradeCheck({ type: 'tool_used', tool: 'Agent', input: { subagent_type: '^reviewer$' }, min: 1, max: 1 }, r).pass).toBe(true)
    expect(gradeCheck({ type: 'tool_used', tool: 'Agent', input: { subagent_type: '^validator$' }, min: 1 }, r).detail).toBe('Agent used 0 times with input subagent_type ~ /^validator$/')
    expect(gradeCheck({ type: 'tool_used', tool: 'Agent', min: 2 }, r).pass).toBe(true)
  })

  it('rejects a bad input pattern', () => {
    const root = folder({ 'evals/cases/x/case.json': caseJson({ skill: 'next', checks: [{ type: 'tool_used', tool: 'Agent', input: { subagent_type: '(' } }] }) })
    expect(loadCase(root, findCases(root)[0]).errors.join('\n')).toMatch(/bad pattern/)
  })
})

describe('eval run of a subject', () => {
  const capped = { all: '', final: '', tools: ['Skill'], calls: [{ name: 'Skill', input: { skill: 'next' } }], error: 'error_max_turns: ', tokens: null, cost_usd: 0.01 }

  it('takes the turn cap as the end of a trigger case, and records the subject and its hash', async () => {
    const root = folder({
      'docs/process/process.json': processJson,
      '.claude/skills/next/SKILL.md': '---\nname: next\n---\n',
      'evals/cases/skills/next/t/case.json': caseJson({ skill: 'next', runs: 1, max_turns: 1, max_turns_ok: true, checks: [{ type: 'skill_used', skill: 'next' }] }),
      'evals/cases/skills/next/u/case.json': caseJson({ skill: 'next', runs: 1, max_turns: 1, checks: [{ type: 'skill_used', skill: 'next' }] })
    })
    const code = await main(['--from', root, '--label', 's'], { agent: async () => capped, root, log: () => {}, now: new Date('2026-12-03T10:00:00Z') })
    expect(code).toBe(1)
    const report = JSON.parse(readFileSync(join(root, 'evals/results/20261203-100000-s.json'), 'utf8'))
    const [t, u] = report.cases
    expect(t).toMatchObject({ id: 'skills/next/t', subject: { kind: 'skill', id: 'next' }, status: 'pass', role: 'starting-session' })
    expect(t.runs[0]).toMatchObject({ pass: true, error: null, capped: true })
    expect(t.versions.subject).toMatch(/^[0-9a-f]{12,}$/)
    // Without max_turns_ok the cap is an error, as before.
    expect(u).toMatchObject({ status: 'error' })
  })

  it('needs max_turns for max_turns_ok', () => {
    const root = folder({ 'evals/cases/x/case.json': caseJson({ skill: 'next', max_turns_ok: true }) })
    expect(loadCase(root, findCases(root)[0]).errors.join('\n')).toMatch(/max_turns_ok needs max_turns/)
  })

  it('fails a run whose agent or skill file is missing, and runs a new skill that is missing', async () => {
    const root = folder({
      'docs/process/process.json': processJson,
      'evals/cases/agents/scout/a/case.json': caseJson({ agent: 'scout', runs: 1 }),
      'evals/cases/agents/scout/t/case.json': caseJson({ agent: 'scout', role: 'starting-session', runs: 1, checks: [{ type: 'tool_used', tool: 'Agent', input: { subagent_type: '^scout$' } }] }),
      'evals/cases/skills/fresh/a/case.json': caseJson({ skill: 'fresh', runs: 1, checks: [{ type: 'skill_used', skill: 'fresh' }] })
    })
    let calls = 0
    const agent = async () => ((calls += 1), { all: '', final: 'ok', tools: [], calls: [], error: null })
    await main(['--from', root, '--label', 'm'], { agent, root, log: () => {}, now: new Date('2026-12-03T10:00:00Z') })
    const report = JSON.parse(readFileSync(join(root, 'evals/results/20261203-100000-m.json'), 'utf8'))
    const byId = Object.fromEntries(report.cases.map((c: { id: string }) => [c.id, c]))
    // An agent cannot run without its file: an error that names it.
    expect(byId['agents/scout/a'].runs[0].error).toMatch(/\.claude\/agents\/scout\.md is missing/)
    // Its trigger case runs the starting session, so a new agent's red is a request that delegates to nothing.
    expect(byId['agents/scout/t']).toMatchObject({ status: 'fail', role: 'starting-session' })
    // A skill that does not exist yet still runs: its red is a request that picks nothing.
    expect(byId['skills/fresh/a']).toMatchObject({ status: 'fail' })
    expect(byId['skills/fresh/a'].versions.subject).toBeNull()
    expect(calls).toBe(2)
  })
})
