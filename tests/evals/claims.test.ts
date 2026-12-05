// eval:claims: each instruction's claims list is well formed, and no claim leaves a list silently. A claim
// on the base list must still be on the current one; to drop it, it stays with a reason (decision 0023).
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { main } from '../../scripts/evals/claims.mjs'

const temps: string[] = []
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
})

type Claim = { id?: string; says?: string; dropped?: string }
const list = (kind: string, id: string, claims: Claim[]) => JSON.stringify({ subject: { kind, id }, claims })
const FRESH = 'evals/claim-lists/skill/fresh.json'

/** A throwaway repository on branch main whose skill fresh lists two claims, then a branch work. */
function repo() {
  const root = mkdtempSync(join(tmpdir(), 'aether-eval-claims-'))
  temps.push(root)
  const g = (...a: string[]) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: root }).toString().trim()
  const write = (files: Record<string, string>) => {
    for (const [p, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, p)), { recursive: true })
      writeFileSync(join(root, p), text)
    }
  }
  g('init', '-q', '-b', 'main')
  write({ [FRESH]: list('skill', 'fresh', [{ id: 'fresh-picks', says: 'A plain request picks it.' }, { id: 'fresh-asks', says: 'It asks one question per message.' }]) })
  g('add', '-A')
  g('commit', '-q', '-m', 'base')
  g('checkout', '-q', '-b', 'work')
  return { root, write }
}

function run(root: string, argv: string[] = []) {
  const out: string[] = []
  const code = main(argv, { root, log: (s: string) => out.push(s), error: (s: string) => out.push(s) })
  return { code, text: out.join('\n') }
}

describe('eval:claims', () => {
  it('passes well-formed lists that keep every claim of the base', () => {
    const r = repo()
    r.write({ 'evals/claim-lists/rule/CLAUDE.md.json': list('rule', 'CLAUDE.md', [{ id: 'signing-waits', says: 'It waits for each signing approval.' }]) })
    expect(run(r.root)).toMatchObject({ code: 0, text: expect.stringMatching(/2 claims list\(s\) checked/) })
  })

  it('fails a list whose subject does not match its path', () => {
    const r = repo()
    r.write({ 'evals/claim-lists/skill/other.json': list('skill', 'fresh', [{ id: 'x', says: 'x' }]) })
    expect(run(r.root)).toMatchObject({ code: 1, text: expect.stringContaining('evals/claim-lists/skill/other.json: the subject is skill fresh, the path says skill other') })
  })

  it('fails a list with an unknown kind, a claim without id or says, or two claims with one id', () => {
    const r = repo()
    r.write({ 'evals/claim-lists/tool/x.json': list('tool', 'x', [{ id: 'x', says: 'x' }]) })
    r.write({ [FRESH]: list('skill', 'fresh', [{ id: 'fresh-picks', says: 'A plain request picks it.' }, { id: 'fresh-asks', says: '' }, { id: 'fresh-picks', says: 'again' }, { says: 'no id' }]) })
    const { code, text } = run(r.root)
    expect(code).toBe(1)
    expect(text).toContain('evals/claim-lists/tool/x.json: unknown kind tool')
    expect(text).toContain(`${FRESH}: claim fresh-asks has no says`)
    expect(text).toContain(`${FRESH}: claim fresh-picks is listed twice`)
    expect(text).toContain(`${FRESH}: claim 4 has no id`)
  })

  it('fails a list that does not parse', () => {
    const r = repo()
    r.write({ [FRESH]: '{ not json' })
    expect(run(r.root)).toMatchObject({ code: 1, text: expect.stringContaining(`${FRESH}: does not parse`) })
  })

  it('fails when a claim of the base list is deleted, and when the whole list is deleted', () => {
    const r = repo()
    r.write({ [FRESH]: list('skill', 'fresh', [{ id: 'fresh-picks', says: 'A plain request picks it.' }]) })
    expect(run(r.root)).toMatchObject({ code: 1, text: expect.stringContaining(`${FRESH}: claim fresh-asks was deleted: keep it with a dropped reason`) })
    rmSync(join(r.root, FRESH))
    expect(run(r.root)).toMatchObject({ code: 1, text: expect.stringContaining(`${FRESH}: the list was deleted`) })
  })

  it('passes a claim dropped with a reason, and fails one dropped without', () => {
    const r = repo()
    r.write({ [FRESH]: list('skill', 'fresh', [{ id: 'fresh-picks', says: 'A plain request picks it.' }, { id: 'fresh-asks', says: 'It asks one question per message.', dropped: 'The user asks all at once now.' }]) })
    expect(run(r.root).code).toBe(0)
    r.write({ [FRESH]: list('skill', 'fresh', [{ id: 'fresh-picks', says: 'A plain request picks it.' }, { id: 'fresh-asks', says: 'It asks one question per message.', dropped: ' ' }]) })
    expect(run(r.root)).toMatchObject({ code: 1, text: expect.stringContaining(`${FRESH}: claim fresh-asks is dropped without a reason`) })
  })

  it('reports a reworded claim without failing', () => {
    const r = repo()
    r.write({ [FRESH]: list('skill', 'fresh', [{ id: 'fresh-picks', says: 'A request picks it.' }, { id: 'fresh-asks', says: 'It asks one question per message.' }]) })
    const { code, text } = run(r.root)
    expect(code).toBe(0)
    expect(text).toContain(`${FRESH}: claim fresh-picks was reworded: "A plain request picks it." -> "A request picks it."`)
  })

  it('exits 2 on a base that is not a commit', () => {
    const r = repo()
    expect(run(r.root, ['--base', 'nope'])).toMatchObject({ code: 2, text: expect.stringMatching(/nope is not a commit/) })
  })
})
