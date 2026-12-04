import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { describe as say, featureStatus, projectSteps, status } from '../../scripts/process/next.mjs'

const temps: string[] = []
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
})

/** A fake repository with the given files. */
function repo(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'aether-next-'))
  temps.push(root)
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true })
    writeFileSync(join(root, p), text)
  }
  return root
}

const F = 'docs/features/usage'
const base = { 'docs/project/brief.md': '# p\n', 'docs/architecture.md': '# a\n', 'docs/backlog.jsonl': '' }
const feature = (state = 'specifying') => JSON.stringify({ id: 'usage', title: 'Usage', goal: 'G1', state, owns: [] })
const stories = JSON.stringify({
  stories: [
    { id: 's2-b', title: 'B', checks: [], areas: ['src/b'], needs: [], priority: 2 },
    { id: 's1-a', title: 'A', checks: [], areas: ['src/a'], needs: [], priority: 1 }
  ]
})
type Checks = { designApproved: (d: string) => { ok: boolean; error: string }; lastCommit: (p: string) => string | null }
const checks = (over: Partial<Checks> = {}): Checks => ({ designApproved: () => ({ ok: true, error: '' }), lastCommit: () => 'abcdef1234567890', ...over })
const at = (files: Record<string, string>, c = checks()) => featureStatus(repo({ ...base, ...files }), 'usage', c)
const verdict = (story: string, v: string) => JSON.stringify({ story, sha: 'abcdef123456', verdict: v, findings: v === 'FAIL' ? ['S1-F1'] : [], node: 'story-review', criteria: {} })

describe('process:next project', () => {
  it('asks for a project brief and an architecture first', () => {
    const steps = projectSteps(repo({}))
    expect(steps.map((s: { node: string; skill: string; user: boolean }) => [s.node, s.skill, s.user])).toEqual([
      ['brief', '/new-feature', true],
      ['baseline', '/architecture', true]
    ])
  })

  it('needs nothing for a legacy architecture without the template line', () => {
    expect(projectSteps(repo(base))).toEqual([])
  })

  it('asks for a review of a templated architecture without a PASS verdict', () => {
    expect(projectSteps(repo({ ...base, 'docs/architecture.md': 'Template: architecture 2.11\n' }))[0]).toMatchObject({ node: 'architecture-review', skill: '/architecture-review' })
  })
})

describe('process:next feature', () => {
  it('starts at the brief, and waits on you for its approval', () => {
    expect(at({ [`${F}/feature.json`]: feature('draft') }).steps[0]).toMatchObject({ node: 'brief', user: false })
    expect(at({ [`${F}/feature.json`]: feature(), [`${F}/brief.md`]: '# b\n' }).steps[0]).toMatchObject({ node: 'brief', user: true })
  })

  it('offers mockup, prototype or design after an approved brief without screens', () => {
    const s = at({ [`${F}/feature.json`]: feature(), [`${F}/brief.md`]: 'Status: approved\n' })
    expect(s.steps.map((x: { node: string }) => x.node)).toEqual(['feature-mockup', 'prototype', 'feature-design'])
  })

  it('goes to the feature design when screens exist, and waits on design approval', () => {
    const files = { [`${F}/feature.json`]: feature(), [`${F}/brief.md`]: 'Status: approved\n', [`${F}/mockups/home.mockup.html`]: '<p/>' }
    expect(at(files).steps[0]).toMatchObject({ node: 'feature-design', user: true })
    const s = at({ ...files, [`${F}/stories.json`]: stories }, checks({ designApproved: () => ({ ok: false, error: 'design:lint: no answer' }) }))
    expect(s.steps[0]).toMatchObject({ node: 'feature-design', user: true })
    expect(s.steps[0].why).toContain('no answer')
  })

  it('walks each story by priority: spec, review, findings, backlog', () => {
    const files = { [`${F}/feature.json`]: feature(), [`${F}/brief.md`]: 'Status: approved\n', [`${F}/stories.json`]: stories }
    expect(at(files).steps.map((x: { node: string; why: string }) => `${x.node} ${x.why.split(':')[0]}`)).toEqual(['story-design s1-a', 'story-design s2-b'])

    const specs = { ...files, [`${F}/stories/s1-a.story.spec.md`]: '# s\n', [`${F}/stories/s2-b.story.spec.md`]: '# s\n' }
    expect(at(specs).steps.map((x: { node: string }) => x.node)).toEqual(['story-review', 'story-review'])
    expect(at(specs, checks({ lastCommit: () => null })).steps[0]).toMatchObject({ node: 'story-design' })
    expect(at(specs).steps[0]).toMatchObject({ story: 's1-a', sha: 'abcdef1234567890' })

    const reviewed = { ...specs, [`${F}/reviews/s1-a-spec-abcdef123456.json`]: verdict('s1-a', 'PASS'), [`${F}/reviews/s2-b-spec-abcdef123456.json`]: verdict('s2-b', 'FAIL') }
    const s = at(reviewed)
    expect(s.steps.map((x: { node: string; user: boolean }) => [x.node, x.user])).toEqual([['story-review', true], ['story-design', false]])
    expect(s.steps[1].why).toContain('S1-F1')

    const row = (id: string) => JSON.stringify({ id, kind: 'story', status: 'ready', text: id, source: 'x', feature: 'usage', spec: `${F}/stories/${id}.story.spec.md`, priority: 1 })
    expect(at({ ...reviewed, 'docs/backlog.jsonl': `${row('s1-a')}\n` }).steps.map((x: { node: string }) => x.node)).toEqual(['story-design'])
  })

  it('a stale verdict for an older commit asks for a new review', () => {
    const files = { [`${F}/feature.json`]: feature(), [`${F}/brief.md`]: 'Status: approved\n', [`${F}/stories.json`]: stories, [`${F}/stories/s1-a.story.spec.md`]: '# s\n', [`${F}/reviews/s1-a-spec-abcdef123456.json`]: verdict('s1-a', 'PASS') }
    expect(at(files, checks({ lastCommit: () => '0123456789ab' })).steps[0]).toMatchObject({ node: 'story-review' })
  })

  it('leaves building features to the engine and done features alone', () => {
    expect(at({ [`${F}/feature.json`]: feature('building') })).toMatchObject({ at: 'engine' })
    expect(at({ [`${F}/feature.json`]: feature('done') }).steps).toEqual([])
  })
})

describe('process:next status', () => {
  it('lists waiting-on-you first and the open milestones from before 2.9', () => {
    const root = repo({ ...base, [`${F}/feature.json`]: feature(), [`${F}/brief.md`]: '# b\n', 'docs/milestones/m3-x/plan.md': 'State: ready\n', 'docs/milestones/m0-y/plan.md': 'State: done\n' })
    const s = status(root, checks())
    expect(s.legacy).toEqual([{ id: 'm3-x', state: 'ready' }])
    const text = say(s)
    expect(text.split('\n')[0]).toBe('Waiting on you:')
    expect(text).toContain('usage (specifying): at brief')
    expect(text).toContain('- m3-x (ready)')
  })
})

describe('process skills', () => {
  const ROOT = join(__dirname, '..', '..')
  const skills = ['next', 'new-feature', 'architecture', 'architecture-review', 'eval-instruction', 'new-instruction', 'change-instruction']
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> }

  it('name only npm scripts and process files that exist', () => {
    for (const name of skills) {
      const text = readFileSync(join(ROOT, '.claude/skills', name, 'SKILL.md'), 'utf8')
      expect(text, name).toMatch(new RegExp(`^---\r?\nname: ${name}\r?\ndescription: .+\r?\n---`))
      for (const m of text.matchAll(/npm run (?:-s )?([\w:-]+)/g)) expect(pkg.scripts, `${name}: npm run ${m[1]}`).toHaveProperty([m[1]])
      for (const m of text.matchAll(/`(docs\/process\/[\w./-]+\.md)`/g)) expect(existsSync(join(ROOT, m[1])), `${name}: ${m[1]}`).toBe(true)
      for (const m of text.matchAll(/`\/([a-z-]+)`/g)) expect(skills, `${name}: /${m[1]}`).toContain(m[1])
    }
  })
})
