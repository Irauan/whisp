// Tests of the ruleset files (S7). Record 0021: no CI jobs for now, so the rulesets require no
// status check. When CI comes back, its required checks must equal its jobs again.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const read = (path: string) => readFileSync(`${ROOT}${path}`, 'utf8').replaceAll('\r\n', '\n')

type Rule = { type: string; parameters?: Record<string, unknown> }
type Ruleset = {
  name: string
  target: string
  enforcement: string
  bypass_actors: unknown[]
  conditions: { ref_name: { include: string[]; exclude: string[] } }
  rules: Rule[]
}

const load = (file: string) => JSON.parse(read(`.github/rulesets/${file}`)) as Ruleset
const FILES = { main: load('main.json'), milestone: load('release.json') }
const ruleOf = (ruleset: Ruleset, type: string) => ruleset.rules.find((rule) => rule.type === type)

describe('no CI jobs for now (record 0021)', () => {
  it('has no workflow in .github/workflows', () => {
    expect(existsSync(`${ROOT}.github/workflows`) ? readdirSync(`${ROOT}.github/workflows`) : []).toEqual([])
  })

  for (const [label, ruleset] of Object.entries(FILES)) {
    it(`requires no status check in ${label}.json, so no PR waits for a check that never runs`, () => {
      expect(ruleOf(ruleset, 'required_status_checks')).toBeUndefined()
    })
  }
})

describe('both rulesets', () => {
  for (const [label, ruleset] of Object.entries(FILES)) {
    describe(`${label}.json`, () => {
      it('is active, on branches, and has no bypass actor', () => {
        expect(ruleset.target).toBe('branch')
        expect(ruleset.enforcement).toBe('active')
        expect(ruleset.bypass_actors).toEqual([])
      })

      it('forbids force push and deletion', () => {
        expect(ruleOf(ruleset, 'non_fast_forward')).toBeDefined()
        expect(ruleOf(ruleset, 'deletion')).toBeDefined()
      })

      it('requires signed commits', () => {
        expect(ruleOf(ruleset, 'required_signatures')).toBeDefined()
      })

      it('requires a PR with no approval', () => {
        const parameters = ruleOf(ruleset, 'pull_request')?.parameters
        expect(parameters).toBeDefined()
        expect(parameters?.required_approving_review_count).toBe(0)
        expect(parameters?.require_code_owner_review).toBe(false)
      })

      it('has each rule type once', () => {
        const types = ruleset.rules.map((rule) => rule.type)
        expect(new Set(types).size).toBe(types.length)
      })
    })
  }

  it('protects main and release branches, and the milestone branches until their migration', () => {
    expect(FILES.main.conditions.ref_name).toEqual({ include: ['refs/heads/main'], exclude: [] })
    expect(FILES.milestone.conditions.ref_name).toEqual({
      include: ['refs/heads/release/**', 'refs/heads/milestone/**'],
      exclude: []
    })
  })

  it('allows merge commits only on main', () => {
    expect(ruleOf(FILES.main, 'pull_request')?.parameters?.allowed_merge_methods).toEqual(['merge'])
  })

  it('allows squash only on release branches', () => {
    expect(ruleOf(FILES.milestone, 'pull_request')?.parameters?.allowed_merge_methods).toEqual([
      'squash'
    ])
  })

  it('uses two different names', () => {
    expect(FILES.main.name).not.toBe(FILES.milestone.name)
  })
})
