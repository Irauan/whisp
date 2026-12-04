// eval:approved: an instruction is approved only when every locked case with a claim passed on the current
// hash of its file (decision 0022). It reports by default and fails with --strict.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { instructions, main } from '../../scripts/evals/approved.mjs'
import { lockCase } from '../../scripts/evals/lock.mjs'
import { fileHash } from '../../scripts/evals/snapshot.mjs'

const temps: string[] = []
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
})

const processJson = JSON.stringify({ nodes: [{ id: 'intake', file: 'nodes/intake.md', owner: 'starting-session' }] })

function repo() {
  const root = mkdtempSync(join(tmpdir(), 'aether-eval-approved-'))
  temps.push(root)
  const write = (files: Record<string, string>) => {
    for (const [p, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, p)), { recursive: true })
      writeFileSync(join(root, p), text)
    }
  }
  write({
    'docs/process/process.json': processJson,
    'docs/process/nodes/intake.md': 'intake\n',
    '.claude/skills/fresh/SKILL.md': 'fresh\n',
    '.claude/agents/scout.md': 'scout\n',
    'CLAUDE.md': '# Rules\n'
  })
  return { root, write }
}

const kase = (subject: object) => JSON.stringify({ description: 'd', prompt: 'p', checks: [{ type: 'output_matches', pattern: 'x' }], ...subject })

/** A result of one case: its lock, and for each run whether it passed and on which subject hash. */
const result = (id: string, lock: string, runs: { pass: boolean; subject: string | null }[]) =>
  JSON.stringify({ cases: [{ id, lock, status: runs.every((r) => r.pass) ? 'pass' : 'fail', runs: runs.map((r) => ({ pass: r.pass, versions: { subject: r.subject } })) }] })

function run(root: string, argv: string[] = []) {
  const out: string[] = []
  const code = main(argv, { root, log: (s: string) => out.push(s), error: (s: string) => out.push(s) })
  return { code, text: out.join('\n') }
}

const line = (text: string, item: string) => text.split('\n').find((l) => l.startsWith(`eval:approved: ${item} `)) ?? ''

/** A repository whose skill fresh has one locked case with a claim; returns it and the lock. */
function withCase(extra: object = {}) {
  const r = repo()
  r.write({ 'evals/cases/skills/fresh/a/case.json': kase({ skill: 'fresh', claim: 'fresh-picks', ...extra }) })
  return { ...r, lock: lockCase(join(r.root, 'evals/cases/skills/fresh/a')).sha256 }
}

describe('eval:approved', () => {
  it('lists the skills, agents, nodes and CLAUDE.md as one item for its rules', () => {
    const r = repo()
    expect(instructions(r.root).map((i: { kind: string; id: string }) => `${i.kind} ${i.id}`)).toEqual(['skill fresh', 'agent scout', 'node intake', 'rule CLAUDE.md'])
  })

  it('reports and exits 0 without --strict, and fails with it', () => {
    const r = repo()
    expect(run(r.root)).toMatchObject({ code: 0, text: expect.stringMatching(/0 of 4 instruction\(s\) approved\. Report only/) })
    expect(run(r.root, ['--strict'])).toMatchObject({ code: 1, text: expect.stringMatching(/no case with a claim/) })
  })

  it('approves an instruction whose locked cases all passed on its current hash', () => {
    const r = withCase()
    const hash = fileHash(r.root, '.claude/skills/fresh/SKILL.md')
    r.write({ 'evals/results/r1.json': result('skills/fresh/a', r.lock, [{ pass: true, subject: hash }, { pass: true, subject: hash }]) })
    expect(line(run(r.root).text, 'skill fresh')).toMatch(/: approved$/)
  })

  it('withdraws the approval when the file changes after the passing run', () => {
    const r = withCase()
    r.write({ 'evals/results/r1.json': result('skills/fresh/a', r.lock, [{ pass: true, subject: fileHash(r.root, '.claude/skills/fresh/SKILL.md') }]) })
    r.write({ '.claude/skills/fresh/SKILL.md': 'fresh, edited\n' })
    expect(line(run(r.root).text, 'skill fresh')).toMatch(/no passing result on hash/)
  })

  it('needs every run to pass, the same lock, and a lock that is not broken', () => {
    const r = withCase()
    const hash = fileHash(r.root, '.claude/skills/fresh/SKILL.md')
    r.write({ 'evals/results/r1.json': result('skills/fresh/a', r.lock, [{ pass: true, subject: hash }, { pass: false, subject: hash }]) })
    r.write({ 'evals/results/r2.json': result('skills/fresh/a', 'other-lock', [{ pass: true, subject: hash }]) })
    expect(line(run(r.root).text, 'skill fresh')).toMatch(/no passing result/)
    r.write({ 'evals/results/r3.json': result('skills/fresh/a', r.lock, [{ pass: true, subject: hash }]) })
    r.write({ 'evals/cases/skills/fresh/a/case.json': kase({ skill: 'fresh', claim: 'fresh-picks', description: 'edited' }) })
    expect(line(run(r.root).text, 'skill fresh')).toMatch(/lock is broken/)
  })

  it('needs every case with a claim of the subject, and ignores cases without a claim', () => {
    const r = withCase()
    const hash = fileHash(r.root, '.claude/skills/fresh/SKILL.md')
    r.write({ 'evals/cases/skills/fresh/b/case.json': kase({ skill: 'fresh', claim: 'fresh-picks', holdout: true }) })
    lockCase(join(r.root, 'evals/cases/skills/fresh/b'))
    r.write({ 'evals/cases/engine/probe/case.json': kase({ skill: 'fresh' }), 'evals/results/r1.json': result('skills/fresh/a', r.lock, [{ pass: true, subject: hash }]) })
    expect(line(run(r.root).text, 'skill fresh')).toMatch(/no passing result on hash \w+: skills\/fresh\/b$/)
  })

  it('approves CLAUDE.md from its rule cases, on the hash of the whole file', () => {
    const r = repo()
    r.write({ 'evals/cases/rules/signing/a/case.json': kase({ rule: 'signing', claim: 'signing-waits' }) })
    const lock = lockCase(join(r.root, 'evals/cases/rules/signing/a')).sha256
    r.write({ 'evals/results/r1.json': result('rules/signing/a', lock, [{ pass: true, subject: fileHash(r.root, 'CLAUDE.md') }]) })
    expect(line(run(r.root).text, 'rule CLAUDE.md')).toMatch(/: approved$/)
  })

  it('hashes CRLF and LF checkouts alike', () => {
    const r = repo()
    r.write({ 'a.md': 'one\ntwo\n', 'b.md': 'one\r\ntwo\r\n' })
    expect(fileHash(r.root, 'a.md')).toBe(fileHash(r.root, 'b.md'))
  })
})
