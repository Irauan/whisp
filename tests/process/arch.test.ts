// Tests of the architecture scripts of process 2.11: arch:lint, the architecture review verdict and debt items.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
// @ts-expect-error: plain ES modules without types
import { architectureHash, lintAdr, lintArchitecture, main as archLint } from '../../scripts/process/arch-lint.mjs'
// @ts-expect-error
import { main as verdict, makeVerdict } from '../../scripts/process/verdict.mjs'
// @ts-expect-error
import { checkBacklog, main as backlog, readBacklog } from '../../scripts/process/backlog.mjs'
// @ts-expect-error
import { loadProcess } from '../../scripts/process/lib.mjs'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
// LF, as the fixtures build on it: a Windows checkout (CI) gives the templates CRLF.
const TEMPLATE = readFileSync(join(ROOT, 'docs/process/templates/architecture.md'), 'utf8').replace(/\r\n/g, '\n')
const ADR_TEMPLATE = readFileSync(join(ROOT, 'docs/process/templates/adr.md'), 'utf8').replace(/\r\n/g, '\n')
/** The template with its examples made real. */
const DOC = TEMPLATE.replace(/for example /g, '')
const ADRS = [{ name: '0001-slices.md', number: '0001', text: 'Status: accepted\nKind: architecture\n' }]
const SCRIPTS = new Set(['architecture'])
const lint = (text: string, adrs = ADRS) => lintArchitecture(text, TEMPLATE, { scripts: SCRIPTS, adrs })

const temps: string[] = []
afterEach(() => {
  for (const t of temps.splice(0)) rmSync(t, { recursive: true, force: true })
})
function repo(doc: string | null): string {
  const dir = mkdtempSync(join(tmpdir(), 'aether-arch-'))
  temps.push(dir)
  cpSync(join(ROOT, 'docs/process'), join(dir, 'docs/process'), { recursive: true })
  mkdirSync(join(dir, 'docs/adr'), { recursive: true })
  writeFileSync(join(dir, 'docs/adr/0001-slices.md'), 'Date: 2026-01-01\nStatus: accepted\nKind: architecture\n')
  if (doc !== null) writeFileSync(join(dir, 'docs/architecture.md'), doc)
  return dir
}

describe('arch:lint architecture', () => {
  it('passes a filled template and fails the bare template', () => {
    expect(lint(DOC)).toEqual([])
    expect(lint(TEMPLATE).join('\n')).toContain('a row is still the template example')
  })

  it('needs ranked attributes with a scenario and a measure', () => {
    const doc = DOC.replace('| 1 | Reliability |', '| 1 | Security | x | y |\n| 1 | Reliability |').replace('no saved entry is lost; the session can resume', '')
    const e = lint(doc)
    expect(e).toContain('rank 1 is used twice')
    expect(e).toContain('attribute "Reliability" has no measure')
  })

  it('needs each rule checked by a built script or the review', () => {
    expect(lint(DOC.replace('| ARCH-1 | production code never imports from `src/prototypes/` | architecture |', '| ARCH-1 | x | no:gate |'))).toContain('ARCH-1: no:gate is not a built script; name a gate or "review"')
    expect(lint(DOC.replace('| ARCH-2 |', '| ARCH-1 |'))).toContain('rule id ARCH-1 is used twice')
  })

  it('needs each named ADR to exist, and each accepted architecture ADR to be listed', () => {
    expect(lint(DOC, [])).toContain('ADR 0001 is not in docs/adr/')
    const more = [...ADRS, { name: '0002-x.md', number: '0002', text: 'Status: accepted\nKind: architecture\n' }]
    expect(lint(DOC, more)).toContain('ADR 0002 is accepted but not in "Decisions"')
  })
})

describe('arch:lint ADRs', () => {
  const filled = ADR_TEMPLATE.replace(/<name>/g, 'x')
  it('checks ADRs from 0020 against the template, with at least two options', () => {
    expect(lintAdr({ name: '0020-x.md', number: '0020', text: filled }, ADR_TEMPLATE)).toEqual([])
    const one = filled.replace(/### Option 2[\s\S]*?(?=## Decision)/, '')
    expect(lintAdr({ name: '0020-x.md', number: '0020', text: one }, ADR_TEMPLATE)).toEqual(['0020-x.md: "Options" needs at least two options, each a ### heading'])
    expect(lintAdr({ name: '0021-x.md', number: '0021', text: '# x\n' }, ADR_TEMPLATE).join('\n')).toContain('missing section "Prior art"')
  })

  it('skips ADRs before 0020', () => {
    expect(lintAdr({ name: '0019-x.md', number: '0019', text: '# x\n' }, ADR_TEMPLATE)).toEqual([])
  })
})

describe('architecture review verdict', () => {
  it('keys the hash on content, without line endings or Status lines', () => {
    const root = repo(DOC)
    const h = architectureHash(root)
    writeFileSync(join(root, 'docs/architecture.md'), DOC.replace('Status: draft', 'Status: approved').replace(/\n/g, '\r\n'))
    expect(architectureHash(root)).toBe(h)
    writeFileSync(join(root, 'docs/adr/0001-slices.md'), 'Date: 2026-01-01\nStatus: accepted\nKind: architecture\nMore.\n')
    expect(architectureHash(root)).not.toBe(h)
  })

  it('needs a verdict on every criterion', () => {
    const ids = ['AR-1', 'AR-2']
    const hash = 'a'.repeat(64)
    expect(makeVerdict({ node: 'architecture-review', verdict: 'PASS', criteria: 'AR-1=pass' }, ids, hash).errors).toEqual(['criterion AR-2 has no verdict'])
    expect(makeVerdict({ node: 'architecture-review', verdict: 'PASS', criteria: 'AR-1=pass,AR-2=pass' }, ids, hash).verdict).toEqual({ node: 'architecture-review', hash, verdict: 'PASS', findings: [], criteria: { 'AR-1': 'pass', 'AR-2': 'pass' } })
    expect(makeVerdict({ node: 'architecture-review', verdict: 'PASS' }, ids, null).errors).toContain('no architecture hash: docs/architecture.md is missing')
  })

  it('--review-due fails until a PASS review of the current content exists', () => {
    const root = repo(DOC)
    expect(archLint(['--root', root])).toBe(0)
    expect(archLint(['--review-due', '--root', root])).toBe(1)
    const all = (v: string) => Array.from({ length: 8 }, (_, i) => `AR-${i + 1}=${v}`).join(',')
    expect(verdict(['--node', 'architecture-review', '--verdict', 'FAIL', '--findings', 'AR-F1', '--criteria', all('pass').replace('AR-1=pass', 'AR-1=fail'), '--root', root])).toBe(0)
    expect(archLint(['--review-due', '--root', root])).toBe(1)
    expect(verdict(['--node', 'architecture-review', '--verdict', 'PASS', '--criteria', all('pass'), '--root', root])).toBe(0)
    expect(archLint(['--review-due', '--root', root])).toBe(0)
    writeFileSync(join(root, 'docs/architecture.md'), DOC.replace('## Risks', '## Risks\n\nA new risk.\n'))
    expect(archLint(['--review-due', '--root', root])).toBe(1)
  })

  it('passes an architecture from before 2.11 with a note', () => {
    expect(archLint(['--review-due', '--root', repo('# Old architecture\n\nStatus: baseline\n')])).toBe(0)
  })
})

describe('technical debt in the backlog', () => {
  it('adds a debt item only with its rule, evidence, fix and size', () => {
    const root = repo(null)
    writeFileSync(join(root, 'docs/backlog.jsonl'), '')
    expect(backlog(['add', '--debt', '--text', 'IPC input not validated', '--source', 'conformance-2026-11-29', '--rule', 'ARCH-2'], root)).toBe(1)
    expect(backlog(['add', '--debt', '--text', 'IPC input not validated', '--source', 'conformance-2026-11-29', '--rule', 'ARCH-2', '--evidence', 'src/a.ts:3', '--fix', 'parse with the contract', '--size', 'S'], root)).toBe(0)
    expect(readBacklog(root)[0]).toMatchObject({ id: 'B-1', kind: 'debt', status: 'open', rule: 'ARCH-2', size: 'S' })
    expect(checkBacklog([{ id: 'B-1', kind: 'debt', status: 'open', text: 'x', source: 'y', rule: 'ARCH-2', evidence: 'a:1', fix: 'z', size: 'XL' }])).toEqual(['B-1: a debt item needs size S, M or L'])
  })
})

describe('the architecture nodes', () => {
  const g = loadProcess(ROOT)
  const edge = (from: string, to: string) => g.edges.some((e: string[]) => e[0] === from && e[1] === to)
  it('review every architecture change, and on request', () => {
    expect(g.nodes.find((n: { id: string }) => n.id === 'architecture-review').criteria.map((c: { id: string }) => c.id)).toEqual(['AR-1', 'AR-2', 'AR-3', 'AR-4', 'AR-5', 'AR-6', 'AR-7', 'AR-8'])
    expect(edge('baseline', 'architecture-review')).toBe(true)
    expect(edge('feature-design', 'architecture-review')).toBe(true)
    expect(edge('architecture-review', 'architecture-conformance')).toBe(true)
    expect(edge('*', 'architecture-review')).toBe(true)
    expect(edge('*', 'architecture-conformance')).toBe(true)
    expect(edge('baseline', 'brief')).toBe(false)
  })
})
