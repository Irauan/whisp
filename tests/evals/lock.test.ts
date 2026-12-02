import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { changedSince, checkCase, lockCase, main } from '../../scripts/evals/lock.mjs'
import { main as runMain } from '../../scripts/evals/run.mjs'

const temps: string[] = []
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
})

function folder(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'aether-eval-lock-'))
  temps.push(root)
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true })
    writeFileSync(join(root, p), text)
  }
  return root
}

const caseJson = JSON.stringify({ description: 'd', node: 'intake', prompt_file: 'input.md', checks: [{ type: 'file_exists', path: 'a' }] })
const files = { 'evals/cases/intake/x-a/case.json': caseJson, 'evals/cases/intake/x-a/input.md': 'fake idea\n' }
const quiet = { log: () => {}, error: () => {} }

describe('eval:lock', () => {
  it('locks every file of the case and holds until one changes', () => {
    const root = folder(files)
    const dir = join(root, 'evals/cases/intake/x-a')
    expect(Object.keys(lockCase(dir).files)).toEqual(['case.json', 'input.md'])
    expect(checkCase(dir)).toBeNull()
    writeFileSync(join(dir, 'input.md'), 'fake idea\r\n')
    expect(checkCase(dir), 'CRLF does not count').toBeNull()
    writeFileSync(join(dir, 'input.md'), 'another idea\n')
    expect(checkCase(dir)).toMatch(/changed since its lock: input\.md/)
    writeFileSync(join(dir, 'extra.md'), 'x')
    expect(checkCase(dir)).toMatch(/extra\.md/)
  })

  it('a case with no lock passes the check', () => {
    expect(checkCase(join(folder(files), 'evals/cases/intake/x-a'))).toBeNull()
  })

  it('locks by id and checks all locks', () => {
    const root = folder(files)
    expect(main(['intake/x-a'], { root, ...quiet })).toBe(0)
    expect(main([], { root, ...quiet })).toBe(0)
    expect(main(['intake/none'], { root, ...quiet })).toBe(2)
    writeFileSync(join(root, 'evals/cases/intake/x-a/case.json'), caseJson.replace('"d"', '"e"'))
    expect(main([], { root, ...quiet })).toBe(1)
  })

  it('the eval refuses a locked case that changed', async () => {
    const root = folder({ ...files, 'docs/process/process.json': '{"nodes":[],"roles":{}}' })
    lockCase(join(root, 'evals/cases/intake/x-a'))
    writeFileSync(join(root, 'evals/cases/intake/x-a/input.md'), 'weaker\n')
    const errors: string[] = []
    const err = console.error
    console.error = (m: string) => errors.push(m)
    try {
      expect(await runMain(['--dry-run'], { root, log: () => {} })).toBe(2)
    } finally {
      console.error = err
    }
    expect(errors.join('\n')).toMatch(/intake\/x-a: changed since its lock/)
  })

  it('--since finds changes under the cases and the engine, committed or not', () => {
    const root = folder(files)
    const g = (...a: string[]) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: root })
    g('init', '-q')
    g('add', '.')
    g('commit', '-qm', 'lock')
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root }).toString().trim()
    expect(changedSince(root, sha).files).toEqual([])
    writeFileSync(join(root, 'evals/cases/intake/x-a/input.md'), 'weaker\n')
    mkdirSync(join(root, 'scripts/evals'), { recursive: true })
    writeFileSync(join(root, 'scripts/evals/grade.mjs'), '')
    writeFileSync(join(root, 'docs.md'), 'not guarded')
    expect(changedSince(root, sha).files).toEqual(['evals/cases/intake/x-a/input.md', 'scripts/evals/grade.mjs'])
    expect(main(['--since', sha], { root, ...quiet })).toBe(1)
    expect(changedSince(root, 'nope').error).toMatch(/not a commit/)
  })
})
