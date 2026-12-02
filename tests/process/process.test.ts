// Tests of the process scripts: process:check, process:ledger and process:estimate.
// The checks run on a copy of the process files in a temporary folder, so a test can break one rule.
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
// @ts-expect-error: a plain ES module without types
import { checkProcess, loadProcess } from '../../scripts/process/lib.mjs'
// @ts-expect-error: a plain ES module without types
import { estimate } from '../../scripts/process/estimate.mjs'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const LEDGER = fileURLToPath(new URL('../../scripts/process/ledger.mjs', import.meta.url))
const COPY = ['docs/process', 'docs/user-preferences.md', 'CLAUDE.md', '.claude/agents', 'scripts', '.github/workflows']

const temps: string[] = []
afterEach(() => {
  for (const t of temps.splice(0)) rmSync(t, { recursive: true, force: true })
})

function copy(): string {
  const dir = mkdtempSync(join(tmpdir(), 'aether-process-'))
  temps.push(dir)
  for (const p of COPY) cpSync(join(ROOT, p), join(dir, p), { recursive: true })
  return dir
}

const graphFile = (root: string) => join(root, 'docs/process/process.json')
function editGraph(root: string, change: (g: any) => void) {
  const g = JSON.parse(readFileSync(graphFile(root), 'utf8'))
  change(g)
  writeFileSync(graphFile(root), JSON.stringify(g, null, 2))
}
const errorsOf = (root: string): string[] => checkProcess(root).errors
const warningsOf = (root: string): string[] => checkProcess(root).warnings

describe('process:check', () => {
  it('passes on the repository', () => {
    expect(errorsOf(ROOT)).toEqual([])
  })

  it('fails when a node file is missing', () => {
    const root = copy()
    rmSync(join(root, 'docs/process/nodes/build.md'))
    expect(errorsOf(root).join('\n')).toContain('node build: file docs/process/nodes/build.md is missing')
  })

  it('fails when a guard names an unknown script', () => {
    const root = copy()
    editGraph(root, (g) => { g.nodes[0].guards[0].script = 'no:such' })
    expect(errorsOf(root).join('\n')).toContain('unknown script no:such')
  })

  it('fails when an edge names an unknown node', () => {
    const root = copy()
    editGraph(root, (g) => { g.edges.push(['build', 'nowhere', 'x']) })
    expect(errorsOf(root).join('\n')).toContain('unknown node nowhere')
  })

  it('fails when a loop has no edge', () => {
    const root = copy()
    editGraph(root, (g) => { g.loops.push({ id: 'Z', name: 'z', verifier: 'v', iteration: 'i', cap: 1, on_cap: 'stopped' }) })
    expect(errorsOf(root).join('\n')).toContain('loop Z: no edge belongs to it')
  })

  it('fails when a loop has no cap', () => {
    const root = copy()
    editGraph(root, (g) => { delete g.loops[0].cap })
    expect(errorsOf(root).join('\n')).toContain('process.json is not valid')
  })

  it('fails when a rule id appears twice', () => {
    const root = copy()
    const f = join(root, 'docs/process/nodes/waiting.md')
    writeFileSync(f, `${readFileSync(f, 'utf8')}- BUILD-1: A copy.\n`)
    expect(errorsOf(root).join('\n')).toContain('rule BUILD-1 is in')
  })

  it('warns, and does not fail, when a file grows over its word mark', () => {
    const root = copy()
    const f = join(root, 'docs/process/nodes/waiting.md')
    writeFileSync(f, `${readFileSync(f, 'utf8')}\n${'word '.repeat(400)}\n`)
    expect(warningsOf(root).join('\n')).toContain('docs/process/nodes/waiting.md has')
    expect(errorsOf(root).join('\n')).not.toContain('waiting.md has')
  })

  it('warns about too many rules, rules that repeat and rules that name a script', () => {
    const root = copy()
    const f = join(root, 'docs/process/nodes/waiting.md')
    const extra = Array.from({ length: 9 }, (_, i) => `- WAIT-${i + 10}: Rule.`).join('\n')
    const more = [
      '- WAIT-30: Park the story with its open question and continue the independent stories.',
      '- WAIT-31: Park each story with its open question; continue the independent stories.',
      '- WAIT-32: Run `npm run engine:next` first.'
    ].join('\n')
    writeFileSync(f, `${readFileSync(f, 'utf8')}${extra}\n${more}\n`)
    const w = warningsOf(root).join('\n')
    expect(w).toContain('docs/process/nodes/waiting.md has 15 rules')
    expect(w).toContain('WAIT-30 and WAIT-31 say nearly the same')
    expect(w).toContain('WAIT-32 names engine:next')
    expect(errorsOf(root).join('\n')).not.toContain('15 rules')
  })

  it('fails when a milestone limit names an unknown state', () => {
    const root = copy()
    editGraph(root, (g) => { g.features.limits.testing = 1 })
    expect(errorsOf(root).join('\n')).toContain('features: limit for unknown state testing')
  })

  it('fails when the changelog has no entry for the version', () => {
    const root = copy()
    editGraph(root, (g) => { g.version = '9.9.9' })
    expect(errorsOf(root).join('\n')).toContain('CHANGELOG.md has no entry for version 9.9.9')
  })
})

describe('process:ledger', () => {
  const run = (...args: string[]) => spawnSync(process.execPath, [LEDGER, ...args], { encoding: 'utf8' })
  const ledger = () => {
    const dir = mkdtempSync(join(tmpdir(), 'aether-ledger-'))
    temps.push(dir)
    return join(dir, 'ledger.jsonl')
  }
  const fail = (l: string, story: string, findings?: string) =>
    run('add', '--ledger', l, '--node', 'review', '--story', story, '--loop', 'C', '--verdict', 'FAIL', ...(findings ? ['--findings', findings] : []))

  it('stops a loop at its cap', () => {
    const l = ledger()
    expect(fail(l, 's1').status).toBe(0)
    expect(fail(l, 's1').status).toBe(0)
    const third = fail(l, 's1')
    expect(third.status).toBe(3)
    expect(third.stdout).toContain('STOP: cap reached')
  })

  it('counts each story apart', () => {
    const l = ledger()
    fail(l, 's1')
    fail(l, 's1')
    expect(fail(l, 's2').status).toBe(0)
  })

  it('stops a loop when one finding repeats', () => {
    const l = ledger()
    fail(l, 's1', 'S1-F1')
    const second = fail(l, 's1', 'S1-F1')
    expect(second.status).toBe(3)
    expect(second.stdout).toContain('repeated S1-F1')
  })

  it('refuses a run on a stopped loop until a resume', () => {
    const l = ledger()
    fail(l, 's1', 'S1-F1')
    fail(l, 's1', 'S1-F1')
    expect(fail(l, 's1').status).toBe(1)
    expect(run('resume', '--ledger', l, '--loop', 'C', '--story', 's1', '--cap', '4', '--reason', 'new approach').status).toBe(0)
    expect(fail(l, 's1').status).toBe(0)
  })

  it('sends a second resume of the same loop back to the brief', () => {
    const l = ledger()
    for (let i = 0; i < 3; i++) fail(l, 's1')
    expect(run('resume', '--ledger', l, '--loop', 'C', '--story', 's1', '--cap', '4', '--reason', 'r').status).toBe(0)
    fail(l, 's1')
    expect(run('resume', '--ledger', l, '--loop', 'C', '--story', 's1', '--cap', '6', '--reason', 'r').status).toBe(4)
  })

  it('needs a verdict for a loop run and refuses an unknown node', () => {
    const l = ledger()
    expect(run('add', '--ledger', l, '--node', 'review', '--loop', 'C').status).toBe(1)
    expect(run('add', '--ledger', l, '--node', 'nowhere').status).toBe(1)
  })
})

describe('process:estimate', () => {
  it('forecasts from node runs and one rework per story by default', () => {
    const r = estimate(loadProcess(ROOT), { stories: 4 })
    // 5 runs per story (story design, story review, tests, build, review), 3 linear runs (the mockup or the
    // prototype, feature design, validation), rework 1 FAIL per story at 2 runs each, and 1 run each for loops A and E.
    expect(r.storyRuns).toBe(20)
    expect(r.linear).toBe(3)
    expect(r.loops).toEqual({ A: 1, C: 8, E: 1 })
    expect(r.total).toBe(33)
  })
})
