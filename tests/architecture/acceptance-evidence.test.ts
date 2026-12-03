// Tests of the acceptance evidence (decision 0017): scripts/acceptance-evidence.mjs and
// scripts/evidence-reporter.mjs. The git tests run on small repositories in a temporary folder.
// Each one sets `commit.gpgsign=false` in its own config. The config of this repository stays as
// it is. The signature tests make a throwaway key in a temporary folder.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { appFingerprint, compare, dirtyPaths, evidencePath, fingerprint, NAMESPACE, record, verify } from '../../scripts/acceptance-evidence.mjs'
import { testId } from '../../scripts/evidence-reporter.mjs'

vi.setConfig({ testTimeout: 60_000 })

const folders: string[] = []
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

function temp(): string {
  const folder = mkdtempSync(join(tmpdir(), 'aether-evidence-test-'))
  folders.push(folder)
  return folder
}

function write(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), text)
}

function git(root: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' })
}

function repo(files: Record<string, string>): string {
  const root = temp()
  git(root, 'init', '-q', '-b', 'main')
  git(root, 'config', 'commit.gpgsign', 'false')
  git(root, 'config', 'user.name', 'Test')
  git(root, 'config', 'user.email', 'test@example.invalid')
  for (const [path, text] of Object.entries(files)) write(root, path, text)
  commitAll(root)
  return root
}

function commitAll(root: string): void {
  git(root, 'add', '-A')
  git(root, 'commit', '-q', '-m', 'change', '--allow-empty')
}

const SCOPE = { all: false, folders: ['tests/acceptance/m1-chat/s5'] }
const IDS: [string, string] = ['m1-chat/s5/a.spec.ts › A4 › one', 'm1-chat/s5/a.spec.ts › A4 › two']
const passed = (id: string) => ({ id, outcome: 'expected', status: 'passed', retries: 0, durationMs: 10 })
const evidence = (overrides: Record<string, unknown> = {}) => ({
  version: 1,
  fingerprint: 'f1',
  scope: SCOPE,
  tests: IDS.map(passed),
  ...overrides
})

describe('compare', () => {
  it('holds when the code, the scope and every test match', () => {
    expect(compare({ evidence: evidence(), fingerprint: 'f1', scope: SCOPE, expectedIds: IDS })).toEqual([])
  })

  it('fails without evidence', () => {
    expect(compare({ evidence: undefined, fingerprint: 'f1', scope: SCOPE, expectedIds: IDS })).toHaveLength(1)
  })

  it('fails on evidence of other code (a stale tree)', () => {
    const problems = compare({ evidence: evidence(), fingerprint: 'f2', scope: SCOPE, expectedIds: IDS })
    expect(problems.join()).toMatch(/other code/)
  })

  it('holds on evidence of other files when the app fingerprint matches (record 0020)', () => {
    const withApp = evidence({ app_fingerprint: 'a1' })
    expect(compare({ evidence: withApp, fingerprint: 'f2', appFingerprint: 'a1', scope: SCOPE, expectedIds: IDS })).toEqual([])
    expect(compare({ evidence: withApp, fingerprint: 'f2', appFingerprint: 'a2', scope: SCOPE, expectedIds: IDS }).join()).toMatch(/other code/)
    // Evidence from before record 0020 has no app fingerprint: only the full fingerprint counts.
    expect(compare({ evidence: evidence(), fingerprint: 'f2', appFingerprint: 'a1', scope: SCOPE, expectedIds: IDS }).join()).toMatch(/other code/)
  })

  it('fails on another scope than the scope that CI computes', () => {
    const problems = compare({
      evidence: evidence({ scope: { all: false, folders: [] } }),
      fingerprint: 'f1',
      scope: SCOPE,
      expectedIds: IDS
    })
    expect(problems.join()).toMatch(/CI expects/)
  })

  it('fails when a test of the scope is missing', () => {
    const problems = compare({
      evidence: evidence({ tests: [passed(IDS[0])] }),
      fingerprint: 'f1',
      scope: SCOPE,
      expectedIds: IDS
    })
    expect(problems.join()).toMatch(/misses/)
  })

  it('fails on a test that the scope does not hold', () => {
    const problems = compare({
      evidence: evidence({ tests: [...IDS, 'other › x'].map(passed) }),
      fingerprint: 'f1',
      scope: SCOPE,
      expectedIds: IDS
    })
    expect(problems.join()).toMatch(/not in the scope/)
  })

  it('fails on a skipped, a failed or a retried test', () => {
    const tests = [
      { ...passed(IDS[0]), outcome: 'skipped', status: 'skipped' },
      { ...passed(IDS[1]), retries: 1 }
    ]
    const problems = compare({ evidence: evidence({ tests }), fingerprint: 'f1', scope: SCOPE, expectedIds: IDS })
    expect(problems.join()).toMatch(/did not pass/)
    expect(problems.join()).toMatch(/retries/)
  })

  it('fails on a test listed twice and on another version', () => {
    expect(
      compare({ evidence: evidence({ tests: [...IDS, IDS[0]].map(passed) }), fingerprint: 'f1', scope: SCOPE, expectedIds: IDS }).join()
    ).toMatch(/twice/)
    expect(compare({ evidence: evidence({ version: 2 }), fingerprint: 'f1', scope: SCOPE, expectedIds: IDS })).toHaveLength(1)
  })
})

describe('fingerprint and the working copy', () => {
  it('ignores docs and the evidence, and changes with any other file', () => {
    const root = repo({ 'src/a.ts': 'one\n', 'docs/a.md': 'x\n' })
    const before = fingerprint('HEAD', root)
    write(root, 'docs/a.md', 'y\n')
    write(root, 'tests/evidence/full.json', '{}\n')
    commitAll(root)
    expect(fingerprint('HEAD', root)).toBe(before)
    write(root, 'src/a.ts', 'two\n')
    commitAll(root)
    expect(fingerprint('HEAD', root)).not.toBe(before)
  })

  it('leaves the instructions, the evals and the process tooling out of the app fingerprint (record 0020)', () => {
    const root = repo({ 'src/a.ts': 'one\n', 'package.json': '{}\n', 'scripts/acceptance-evidence.mjs': 'x\n' })
    const full = fingerprint('HEAD', root)
    const app = appFingerprint('HEAD', root)
    for (const path of ['.claude/skills/x/SKILL.md', '.claude/agents/x.md', 'evals/cases/x/case.json', 'scripts/evals/run.mjs', 'scripts/process/prepush.mjs', 'tests/evals/x.test.ts', 'tests/process/x.test.ts', 'CLAUDE.md', 'README.md', 'docs/a.md']) {
      write(root, path, 'x\n')
    }
    commitAll(root)
    expect(fingerprint('HEAD', root)).not.toBe(full)
    expect(appFingerprint('HEAD', root)).toBe(app)
    for (const path of ['src/a.ts', 'package.json', 'scripts/acceptance-evidence.mjs', 'tests/acceptance/x.spec.ts', 'src/.claude/x.json']) {
      const before = appFingerprint('HEAD', root)
      write(root, path, `changed ${path}\n`)
      commitAll(root)
      expect(appFingerprint('HEAD', root), path).not.toBe(before)
    }
  })

  it('leaves out the npm scripts that run only excluded tooling, and nothing else of package.json (record 0020)', () => {
    const pkg = (scripts: Record<string, string>, deps: Record<string, string> = {}) => `${JSON.stringify({ name: 'x', scripts, dependencies: deps }, null, 2)}\n`
    const root = repo({ 'src/a.ts': 'one\n', 'package.json': pkg({ build: 'electron-vite build' }) })
    const app = appFingerprint('HEAD', root)
    write(root, 'package.json', pkg({ build: 'electron-vite build', 'eval:first': 'node scripts/evals/first.mjs', 'process:next': 'node scripts/process/next.mjs' }))
    commitAll(root)
    expect(appFingerprint('HEAD', root)).toBe(app)
    for (const next of [
      pkg({ build: 'electron-vite build --mode x' }),
      pkg({ build: 'electron-vite build', 'eval:first': 'node scripts/evals/first.mjs && npm run build' }),
      pkg({ build: 'electron-vite build' }, { left: '1.0.0' })
    ]) {
      const before = appFingerprint('HEAD', root)
      write(root, 'package.json', next)
      commitAll(root)
      expect(appFingerprint('HEAD', root), next).not.toBe(before)
    }
  })

  it('reports changed and untracked files, but not docs or evidence', () => {
    const root = repo({ 'src/a.ts': 'one\n' })
    expect(dirtyPaths(root)).toEqual([])
    write(root, 'src/a.ts', 'two\n')
    write(root, 'src/new.ts', 'x\n')
    write(root, 'docs/n.md', 'x\n')
    write(root, 'tests/evidence/x.json', '{}\n')
    expect(dirtyPaths(root).sort()).toEqual(['src/a.ts', 'src/new.ts'])
  })

  it('names one file per story branch, and one file for the full suite', () => {
    expect(evidencePath({ all: true, folders: [] }, 'story/x')).toBe('tests/evidence/full.json')
    expect(evidencePath(SCOPE, 'story/m1-s5-permission-queue')).toBe('tests/evidence/story-m1-s5-permission-queue.json')
  })
})

describe('record', () => {
  const BRANCH = 'story/m1-s5-permission-queue'
  const FILE = 'tests/evidence/story-m1-s5-permission-queue.json'
  const fakeRun = (status = 0) => () => ({ status, tests: IDS.map(passed) })

  it('writes the evidence of a clean working copy, with its fingerprint and scope', () => {
    const root = repo({ 'src/a.ts': 'one\n' })
    expect(record({ scope: SCOPE, branch: BRANCH, cwd: root, runner: fakeRun() })).toBe(0)
    const written = JSON.parse(readFileSync(join(root, FILE), 'utf8'))
    expect(written.fingerprint).toBe(fingerprint('HEAD', root))
    expect(written.app_fingerprint).toBe(appFingerprint('HEAD', root))
    expect(written.scope).toEqual(SCOPE)
    expect(compare({ evidence: written, fingerprint: fingerprint('HEAD', root), scope: SCOPE, expectedIds: IDS })).toEqual([])
  })

  it('writes the evidence of a failed run too, so CI shows the failure', () => {
    const root = repo({ 'src/a.ts': 'one\n' })
    expect(record({ scope: SCOPE, branch: BRANCH, cwd: root, runner: fakeRun(1) })).toBe(1)
    expect(existsSync(join(root, FILE))).toBe(true)
  })

  it('writes nothing from a working copy with changes, without a branch, or without a fixed scope', () => {
    const root = repo({ 'src/a.ts': 'one\n' })
    record({ scope: SCOPE, branch: 'HEAD', cwd: root, runner: fakeRun() })
    record({ scope: { all: true, folders: [] }, branch: BRANCH, write: false, cwd: root, runner: fakeRun() })
    write(root, 'src/a.ts', 'two\n')
    record({ scope: SCOPE, branch: BRANCH, cwd: root, runner: fakeRun() })
    expect(existsSync(join(root, 'tests/evidence'))).toBe(false)
  })

  it('writes nothing when the code changes during the run, and fails the run', () => {
    const root = repo({ 'src/a.ts': 'one\n' })
    const changing = () => {
      write(root, 'src/a.ts', 'two\n')
      return { status: 0, tests: IDS.map(passed) }
    }
    expect(record({ scope: SCOPE, branch: BRANCH, cwd: root, runner: changing })).toBe(1)
    expect(existsSync(join(root, FILE))).toBe(false)
  })

  it('removes the signature of an older full run when the new run is not signed', () => {
    const root = repo({ 'src/a.ts': 'one\n', 'tests/evidence/full.json.sig': 'old\n' })
    record({ scope: { all: true, folders: [] }, branch: BRANCH, cwd: root, runner: fakeRun() })
    expect(existsSync(join(root, 'tests/evidence/full.json'))).toBe(true)
    expect(existsSync(join(root, 'tests/evidence/full.json.sig'))).toBe(false)
  })
})

describe('signature of a full run', () => {
  function keyPair(root: string, name: string): string {
    const key = join(root, name)
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', '', '-f', key])
    return key
  }

  function signed(root: string, key: string, text: string): string {
    const file = join(root, 'full.json')
    writeFileSync(file, text)
    // ssh-keygen asks before it overwrites a signature, and exits 0 without writing.
    rmSync(`${file}.sig`, { force: true })
    const result = spawnSync('ssh-keygen', ['-Y', 'sign', '-n', NAMESPACE, '-f', key, file])
    expect(result.status).toBe(0)
    return file
  }

  function signers(root: string, key: string): string {
    const file = join(root, 'allowed_signers')
    const publicKey = execFileSync('ssh-keygen', ['-y', '-f', key], { encoding: 'utf8' }).trim()
    writeFileSync(file, `aether-user namespaces="${NAMESPACE}" ${publicKey}\n`)
    return file
  }

  it('holds for a file signed by an allowed key', () => {
    const root = temp()
    const key = keyPair(root, 'user')
    expect(verify(signed(root, key, '{"a":1}\n'), signers(root, key))).toEqual([])
  })

  it('fails for a changed file, another key, or no signature', () => {
    const root = temp()
    const key = keyPair(root, 'user')
    const other = keyPair(root, 'other')
    const allowed = signers(root, key)

    const changed = signed(root, key, '{"a":1}\n')
    writeFileSync(changed, '{"a":2}\n')
    expect(verify(changed, allowed)).toHaveLength(1)

    expect(verify(signed(root, other, '{"a":1}\n'), allowed)).toHaveLength(1)

    rmSync(`${changed}.sig`)
    expect(verify(changed, allowed).join()).toMatch(/missing/)
  })
})

describe('the ID of a test', () => {
  it('is the file under the test folder, then the titles after the file', () => {
    const root = process.platform === 'win32' ? 'C:\\repo\\tests\\acceptance' : '/repo/tests/acceptance'
    const file = join(root, 'm1-chat', 's5', 'a.spec.ts')
    const test = {
      location: { file },
      titlePath: () => ['', '', 'm1-chat/s5/a.spec.ts', 'A4', 'one']
    }
    expect(testId(root, test)).toBe('m1-chat/s5/a.spec.ts › A4 › one')
  })
})
