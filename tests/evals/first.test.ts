// eval:first: a new skill, agent or node comes after its locked cases and their red run (test first).
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { main, newSubjects } from '../../scripts/evals/first.mjs'
import { lockCase } from '../../scripts/evals/lock.mjs'

const temps: string[] = []
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
})

const processJson = JSON.stringify({ nodes: [{ id: 'intake', file: 'nodes/intake.md', owner: 'starting-session' }], roles: {} })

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
const red = (sha: string, id: string, status = 'fail') => JSON.stringify({ run_id: 'r', source: { ref: sha, sha }, cases: [{ id, status }] })

function run(root: string, argv: string[] = []) {
  const out: string[] = []
  const code = main(argv, { root, log: (s: string) => out.push(s), error: (s: string) => out.push(s) })
  return { code, text: out.join('\n') }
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

  it('fails when the lock is not committed, or comes with the skill', () => {
    const r = repo()
    r.write({ 'evals/cases/skills/fresh/a/case.json': kase({ skill: 'fresh' }) })
    lockCase(join(r.root, 'evals/cases/skills/fresh/a'))
    r.write({ '.claude/skills/fresh/SKILL.md': 'x' })
    expect(run(r.root).text).toMatch(/skill fresh .*commit the locked cases first/)
    const sha = r.commit('cases and skill together')
    r.write({ [`evals/results/red.json`]: red(sha, 'skills/fresh/a') })
    expect(run(r.root)).toMatchObject({ code: 1, text: expect.stringMatching(/skill fresh .*came before or with its lock/) })
  })

  it('passes a skill written after its lock commit and a red run on it', () => {
    const r = repo()
    r.write({ 'evals/cases/skills/fresh/a/case.json': kase({ skill: 'fresh' }) })
    lockCase(join(r.root, 'evals/cases/skills/fresh/a'))
    const lock = r.commit('lock')
    r.write({ '.claude/skills/fresh/SKILL.md': 'x' })
    expect(run(r.root)).toMatchObject({ code: 1, text: expect.stringMatching(/skill fresh .*no red run/) })
    r.write({ 'evals/results/green.json': red(lock, 'skills/fresh/a', 'pass') })
    expect(run(r.root).code, 'a passing run on the lock is not a red').toBe(1)
    r.write({ 'evals/results/red.json': red(lock, 'skills/fresh/a') })
    expect(run(r.root)).toMatchObject({ code: 0, text: expect.stringMatching(/skill fresh: test first/) })
    r.commit('skill')
    expect(run(r.root).code, 'and once the skill is committed after the lock').toBe(0)
  })

  it('counts an agent trigger case, and checks a broken lock', () => {
    const r = repo()
    r.write({ 'evals/cases/agents/scout/t/case.json': kase({ agent: 'scout', role: 'starting-session' }) })
    lockCase(join(r.root, 'evals/cases/agents/scout/t'))
    const lock = r.commit('lock')
    r.write({ '.claude/agents/scout.md': 'x', 'evals/results/red.json': red(lock, 'agents/scout/t') })
    expect(run(r.root).code).toBe(0)
    r.write({ 'evals/cases/agents/scout/t/case.json': kase({ agent: 'scout', role: 'reviewer' }) })
    expect(run(r.root)).toMatchObject({ code: 1, text: expect.stringMatching(/agent scout .*no locked case/) })
  })

  it('takes --base, and reports a bad one', () => {
    const r = repo()
    expect(run(r.root, ['--base', 'nope'])).toMatchObject({ code: 2, text: expect.stringMatching(/nope is not a commit/) })
    expect(run(r.root, ['--base', 'main']).code).toBe(0)
  })
})
