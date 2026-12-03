// eval:first: a new skill, agent or node has a locked case that ran red while the instruction did not
// exist yet (test first). The evidence is content, not commits: it survives a squash or a rebase.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { main, newSubjects } from '../../scripts/evals/first.mjs'
import { lockCase } from '../../scripts/evals/lock.mjs'
import { main as runMain } from '../../scripts/evals/run.mjs'

const temps: string[] = []
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
})

const processJson = JSON.stringify({ nodes: [{ id: 'intake', file: 'nodes/intake.md', owner: 'starting-session' }], roles: { 'starting-session': { model: 'opus' } } })

/** A throwaway repository on branch main with one commit, then a branch work. */
function repo() {
  const root = mkdtempSync(join(tmpdir(), 'aether-eval-first-'))
  temps.push(root)
  const g = (...a: string[]) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: root }).toString().trim()
  const write = (files: Record<string, string>) => {
    for (const [p, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, p)), { recursive: true })
      writeFileSync(join(root, p), text)
    }
  }
  const commit = (msg: string) => {
    g('add', '-A')
    g('commit', '-q', '-m', msg)
    return g('rev-parse', 'HEAD')
  }
  g('init', '-q', '-b', 'main')
  write({ 'docs/process/process.json': processJson, '.claude/skills/old/SKILL.md': 'old\n', 'docs/process/nodes/old.md': 'old\n' })
  commit('base')
  g('checkout', '-q', '-b', 'work')
  return { root, g, write, commit }
}

const kase = (subject: object) => JSON.stringify({ description: 'd', prompt: 'p', checks: [{ type: 'skill_used', skill: 'fresh' }], ...subject })

/** A result of one run of a case: its lock, whether the subject existed, and how it ended. */
const result = (id: string, lock: string | null, { subject = null as string | null, pass = false, error = null as string | null } = {}) =>
  JSON.stringify({ source: { from: 'folder' }, cases: [{ id, lock, status: pass ? 'pass' : error ? 'error' : 'fail', versions: { subject }, runs: [{ pass, error, versions: { subject } }] }] })

function run(root: string, argv: string[] = []) {
  const out: string[] = []
  const code = main(argv, { root, log: (s: string) => out.push(s), error: (s: string) => out.push(s) })
  return { code, text: out.join('\n') }
}

/** A repository with a locked case of skill fresh; returns it and the lock hash. */
function locked() {
  const r = repo()
  r.write({ 'evals/cases/skills/fresh/a/case.json': kase({ skill: 'fresh' }) })
  const lock = lockCase(join(r.root, 'evals/cases/skills/fresh/a')).sha256
  return { ...r, lock }
}

describe('eval:first', () => {
  it('finds new skills, agents and nodes, committed or not', () => {
    const r = repo()
    r.write({ '.claude/skills/fresh/SKILL.md': 'x', 'docs/process/nodes/scout.md': 'x' })
    r.commit('add')
    r.write({ '.claude/agents/scout.md': 'x', '.claude/skills/old/SKILL.md': 'changed\n', 'docs/process/process.json': JSON.stringify({ nodes: [{ id: 'intake', file: 'nodes/intake.md' }, { id: 'scouting', file: 'nodes/scout.md' }] }) })
    expect(newSubjects(r.root, 'main')).toEqual([
      { kind: 'skill', id: 'fresh', file: '.claude/skills/fresh/SKILL.md' },
      { kind: 'agent', id: 'scout', file: '.claude/agents/scout.md' },
      { kind: 'node', id: 'scouting', file: 'docs/process/nodes/scout.md' }
    ])
  })

  it('passes with no new instruction, and takes main as the base by default', () => {
    const r = repo()
    r.write({ '.claude/skills/old/SKILL.md': 'changed\n' })
    expect(run(r.root)).toMatchObject({ code: 0, text: expect.stringMatching(/no new skill, agent or node/) })
  })

  it('fails a new skill with no case, or with no locked case', () => {
    const r = repo()
    r.write({ '.claude/skills/fresh/SKILL.md': 'x' })
    expect(run(r.root)).toMatchObject({ code: 1, text: expect.stringMatching(/skill fresh .*no case/) })
    r.write({ 'evals/cases/skills/fresh/a/case.json': kase({ skill: 'fresh' }) })
    expect(run(r.root)).toMatchObject({ code: 1, text: expect.stringMatching(/skill fresh .*no locked case/) })
  })

  it('passes a skill whose locked case ran red before it existed, even squashed into one commit', () => {
    const r = locked()
    r.write({ '.claude/skills/fresh/SKILL.md': 'x' })
    expect(run(r.root)).toMatchObject({ code: 1, text: expect.stringMatching(/skill fresh .*no red run/) })
    r.write({ 'evals/results/red.json': result('skills/fresh/a', r.lock) })
    expect(run(r.root)).toMatchObject({ code: 0, text: expect.stringMatching(/skill fresh: test first/) })
    r.commit('cases, red run and skill in one commit')
    expect(run(r.root).code).toBe(0)
  })

  it('takes no run as red that passed, ran with the skill, ran another lock, or failed to run', () => {
    const r = locked()
    r.write({ '.claude/skills/fresh/SKILL.md': 'x' })
    const not = (body: string) => {
      r.write({ 'evals/results/x.json': body })
      return run(r.root).code
    }
    expect(not(result('skills/fresh/a', r.lock, { pass: true })), 'passed').toBe(1)
    expect(not(result('skills/fresh/a', r.lock, { subject: 'abc123abc123' })), 'the skill existed').toBe(1)
    expect(not(result('skills/fresh/a', 'another-lock')), 'the case changed since').toBe(1)
    expect(not(result('skills/fresh/a', r.lock, { error: 'timed out after 20 min' })), 'a timeout is no red').toBe(1)
    expect(not(result('skills/fresh/a', r.lock, { error: 'the agent file .claude/agents/fresh.md is missing' })), 'a missing file is a red').toBe(0)
  })

  it('counts an agent trigger case, and checks a broken lock', () => {
    const r = repo()
    r.write({ 'evals/cases/agents/scout/t/case.json': kase({ agent: 'scout', role: 'starting-session' }) })
    const lock = lockCase(join(r.root, 'evals/cases/agents/scout/t')).sha256
    r.write({ '.claude/agents/scout.md': 'x', 'evals/results/red.json': result('agents/scout/t', lock) })
    expect(run(r.root).code).toBe(0)
    r.write({ 'evals/cases/agents/scout/t/case.json': kase({ agent: 'scout', role: 'reviewer' }) })
    expect(run(r.root)).toMatchObject({ code: 1, text: expect.stringMatching(/agent scout .*no locked case/) })
  })

  it('takes --base, and reports a bad one', () => {
    const r = repo()
    expect(run(r.root, ['--base', 'nope'])).toMatchObject({ code: 2, text: expect.stringMatching(/nope is not a commit/) })
    expect(run(r.root, ['--base', 'main']).code).toBe(0)
  })

  it('is fed by the engine: a result records the lock of each case', async () => {
    const r = locked()
    const code = await runMain(['--from', r.root, '--label', 'red', '--runs', '1'], {
      root: r.root,
      agent: async () => ({ all: '', final: 'ok', tools: [], calls: [], error: null }),
      log: () => {},
      now: new Date('2026-12-03T10:00:00Z')
    })
    expect(code).toBe(1)
    const report = JSON.parse(readFileSync(join(r.root, 'evals/results/20261203-100000-red.json'), 'utf8'))
    expect(report.cases[0]).toMatchObject({ id: 'skills/fresh/a', lock: r.lock, status: 'fail' })
    r.write({ '.claude/skills/fresh/SKILL.md': 'x' })
    expect(run(r.root).code).toBe(0)
  })
})
