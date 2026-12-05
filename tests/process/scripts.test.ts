// Tests of the process scripts beyond check, ledger and estimate. Each test runs the pure core of
// a script, or its main() with a fake git, gh or process runner, so no test touches GitHub.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
// @ts-expect-error: plain ES modules without types
import { loadProcess } from '../../scripts/process/lib.mjs'
// @ts-expect-error
import { findVerdict, makeVerdict } from '../../scripts/process/verdict.mjs'
// @ts-expect-error
import { main as mergeGuard, refusals } from '../../scripts/process/merge-guard.mjs'
// @ts-expect-error
import { isStoryBase } from '../../scripts/check-lock.mjs'
// @ts-expect-error
import { main as prepush, steps } from '../../scripts/process/prepush.mjs'
// @ts-expect-error
import { holder, parseWorktrees } from '../../scripts/process/worktree.mjs'
// @ts-expect-error
import { collect, evaluate, stateOf } from '../../scripts/process/features.mjs'
// @ts-expect-error
import { openDecisions, stoppedLoops } from '../../scripts/process/intake.mjs'
// @ts-expect-error
import { checkBacklog, main as backlog, readBacklog } from '../../scripts/process/backlog.mjs'
// @ts-expect-error
import { loopStatus, stageStatus } from '../../scripts/process/ledger.mjs'
// @ts-expect-error
import { areasAndNeeds, next } from '../../scripts/process/engine.mjs'
// @ts-expect-error
import { failures, main as regression } from '../../scripts/process/regression.mjs'
// @ts-expect-error
import { mapData, renderMap } from '../../scripts/process/map.mjs'
// @ts-expect-error
import { lintBrief, lintProjectBrief } from '../../scripts/process/brief-lint.mjs'
// @ts-expect-error
import { lintSpecs } from '../../scripts/process/spec-lint.mjs'
// @ts-expect-error
import { buildOrder, lintDesign, mockupText, readStories, SCREEN_FILE, storyId, summary } from '../../scripts/process/design-lint.mjs'
// @ts-expect-error
import { lintValidation } from '../../scripts/process/validation-lint.mjs'
// @ts-expect-error
import { main as syncCheck } from '../../scripts/process/sync-check.mjs'
// @ts-expect-error
import { advisorSection, collectDecisions } from '../../scripts/process/decisions-collect.mjs'
// @ts-expect-error
import { buildPacket } from '../../scripts/process/packet.mjs'
// @ts-expect-error
import { specIds, testTitles, untagged } from '../../scripts/process/tests-lint.mjs'
// @ts-expect-error
import { judge, results } from '../../scripts/process/tests-red.mjs'
// @ts-expect-error
import { checkDecisions } from '../../scripts/process/decisions-check.mjs'
// @ts-expect-error
import { countCitations } from '../../scripts/process/rules-usage.mjs'
// @ts-expect-error
import { stale, withContract } from '../../scripts/process/render.mjs'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
// LF, as the fixtures build on it: a Windows checkout (CI) gives the templates CRLF.
const template = (name: string) => readFileSync(join(ROOT, 'docs/process/templates', name), 'utf8').replace(/\r\n/g, '\n')
const graph = loadProcess(ROOT)
const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'

const temps: string[] = []
afterEach(() => {
  for (const t of temps.splice(0)) rmSync(t, { recursive: true, force: true })
})
const tempDir = () => {
  const d = mkdtempSync(join(tmpdir(), 'aether-scripts-'))
  temps.push(d)
  return d
}
const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' })

describe('process:verdict', () => {
  it('needs findings for a FAIL and a commit id', () => {
    expect(makeVerdict({ milestone: 'm9', story: 's1', sha: 'xyz', verdict: 'FAIL' }).errors).toEqual([
      '--sha must be a commit id',
      'a FAIL verdict needs --findings'
    ])
  })

  it('finds a verdict by a short or a long commit id', () => {
    const dir = tempDir()
    const { verdict } = makeVerdict({ milestone: 'm9', story: 's1', sha: SHA.slice(0, 12), verdict: 'PASS', checks: 'A1=pass' })
    writeFileSync(join(dir, 's1.json'), JSON.stringify(verdict))
    expect(findVerdict(dir, SHA)?.verdict).toBe('PASS')
    expect(findVerdict(dir, 'ffffffffffff')).toBeNull()
  })
})

describe('merge:guard', () => {
  const pr = { number: 7, state: 'OPEN', isDraft: false, baseRefName: 'release/m9', headRefName: 'feature/m9-s1', headRefOid: SHA, statusCheckRollup: [{ name: 'unit', conclusion: 'SUCCESS' }] }
  const pass = { verdict: 'PASS', sha: SHA }

  it('allows a green PR with a PASS verdict', () => {
    expect(refusals(pr, 'm9', pass)).toEqual([])
  })

  it('refuses a wrong base, a draft, a red check, and a missing or failing verdict', () => {
    expect(refusals({ ...pr, baseRefName: 'main' }, 'm9', pass)).toEqual(['base is main, not release/m9'])
    expect(refusals({ ...pr, isDraft: true }, 'm9', pass)).toEqual(['the PR is a draft'])
    expect(refusals({ ...pr, headRefName: 'story/m9-s1' }, 'm9', pass)).toEqual(['head story/m9-s1 is not a feature/ or bugfix/ branch'])
    expect(refusals({ ...pr, headRefName: 'prototype/m9' }, 'm9', pass)).toEqual(['a prototype branch never merges (PROTO-2)'])
    expect(refusals({ ...pr, headRefName: 'bugfix/m9-s2' }, 'm9', pass)).toEqual([])
    expect(isStoryBase('origin/release/m9')).toBe(true)
    expect(isStoryBase('origin/milestone/m2')).toBe(true)
    expect(isStoryBase('origin/main')).toBe(false)
    expect(refusals({ ...pr, statusCheckRollup: [{ name: 'lock', conclusion: 'FAILURE' }] }, 'm9', pass)).toEqual(['check lock is FAILURE'])
    expect(refusals({ ...pr, statusCheckRollup: [{ name: 'unit', conclusion: '' , state: '' }] }, 'm9', pass)).toEqual(['check unit is pending'])
    expect(refusals(pr, 'm9', null)).toEqual([`no review verdict for head ${SHA.slice(0, 12)}`])
    expect(refusals(pr, 'm9', { verdict: 'FAIL' })).toEqual([`the review verdict for head ${SHA.slice(0, 12)} is FAIL`])
  })

  it('squashes with the head commit pinned, and never merges without a verdict', () => {
    const root = tempDir()
    const calls: string[][] = []
    const fakeGh = (args: string[]) => {
      calls.push(args)
      return args[1] === 'view' ? ok(JSON.stringify(pr)) : ok()
    }
    expect(mergeGuard(['--pr', '7', '--milestone', 'm9', '--root', root], fakeGh)).toBe(2)
    expect(calls.some((c) => c[1] === 'merge')).toBe(false)
    const dir = join(root, 'docs/milestones/m9/reviews')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 's1.json'), JSON.stringify({ story: 's1', sha: SHA, verdict: 'PASS' }))
    expect(mergeGuard(['--pr', '7', '--milestone', 'm9', '--root', root], fakeGh)).toBe(0)
    expect(calls.at(-1)).toEqual(['pr', 'merge', '7', '--squash', '--match-head-commit', SHA])
  })
})

describe('process:prepush', () => {
  it('reports the approved instructions after the test-first check, before the unit tests', () => {
    const names = steps(null).map(([, a]: [string, string[]]) => a.join(' '))
    expect(names.indexOf('run -s eval:approved')).toBeGreaterThan(names.indexOf('run -s eval:first'))
    expect(names.indexOf('run -s eval:approved')).toBeLessThan(names.findIndex((n: string) => n.startsWith('test')))
  })

  it('checks the claims lists before the approved instructions, against the base when given', () => {
    const names = steps(null).map(([, a]: [string, string[]]) => a.join(' '))
    expect(names.indexOf('run -s eval:claims')).toBeGreaterThan(names.indexOf('run -s eval:first'))
    expect(names.indexOf('run -s eval:claims')).toBeLessThan(names.indexOf('run -s eval:approved'))
    expect(steps('origin/release/m9').map(([, a]: [string, string[]]) => a.join(' '))).toContain('run -s eval:claims -- --base origin/release/m9')
  })

  it('checks that new instructions came test first, before the unit tests, against the base when given', () => {
    const names = steps(null).map(([, a]: [string, string[]]) => a.join(' '))
    expect(names.indexOf('run -s eval:first')).toBeGreaterThan(names.indexOf('run -s process:check'))
    expect(names.indexOf('run -s eval:first')).toBeLessThan(names.findIndex((n: string) => n.startsWith('test')))
    expect(steps('origin/release/m9').map(([, a]: [string, string[]]) => a.join(' '))).toContain('run -s eval:first -- --base origin/release/m9')
  })

  it('adds the lock check only with a base', () => {
    expect(steps(null).some(([, a]: [string, string[]]) => a.includes('lock'))).toBe(false)
    expect(steps('origin/release/m9').at(-1)[1]).toContain('origin/release/m9')
  })

  it('stops at the first failing step', () => {
    const ran: string[] = []
    const runner = (_c: string, a: string[]) => {
      ran.push(a.join(' '))
      return { status: a.includes('lint') ? 1 : 0, stdout: '', stderr: '' }
    }
    expect(prepush([], runner)).toBe(1)
    expect(ran).toEqual(['run -s typecheck', 'run -s lint'])
  })
})

describe('worktree:check', () => {
  const list = 'worktree I:/w/main\nHEAD 1\nbranch refs/heads/main\n\nworktree I:/w/a\nHEAD 2\nbranch refs/heads/story/x\n\nworktree I:/w/b\nHEAD 3\ndetached\n'
  it('finds the worktree that holds a branch, but not the current one', () => {
    const w = parseWorktrees(list)
    expect(w).toEqual([{ path: 'I:/w/main', branch: 'main' }, { path: 'I:/w/a', branch: 'story/x' }, { path: 'I:/w/b', branch: null }])
    expect(holder(w, 'story/x', 'I:/w/main')?.path).toBe('I:/w/a')
    expect(holder(w, 'story/x', 'I:/w/a')).toBeNull()
    expect(holder(w, 'story/y', 'I:/w/main')).toBeNull()
  })
})

describe('process:features', () => {
  const fj = (id: string, state: string, owns: string[] = []) => JSON.stringify({ id, title: id, goal: 'G1', state, owns })

  it('reads the State line before 2.9 and enforces a limit when one is set', () => {
    expect(stateOf('# M\n\nState: ready\n')).toBe('ready')
    const plans = [
      { id: 'a', from: 'x', text: 'State: building' },
      { id: 'b', from: 'x', text: 'State: specifying' },
      { id: 'c', from: 'x', file: 'plan.md', text: 'no state' },
      { id: 'c2', from: 'x', text: 'no state' },
      { id: 'd', from: 'x', text: 'State: closing' }
    ]
    expect(evaluate(plans, graph.features).errors).toEqual(['c: plan.md has no State line', 'c2: feature.spec.md has no State line', 'd: unknown state closing'])
    const limited = { ...graph.features, limits: { ...graph.features.limits, building: 1 } }
    const over = evaluate([plans[0], plans[1], { id: 'e', from: 'x', text: 'State: building' }], limited)
    expect(over.errors).toEqual(['2 features are building, over the limit of 1: a, e'])
    expect(evaluate([plans[0], { id: 'e', from: 'x', text: 'State: building' }], graph.features).errors).toEqual([])
  })

  it('reads feature.json, counts no draft against a limit, and gives each domain one owner', () => {
    const limited = { ...graph.features, limits: { ...graph.features.limits, specifying: 1 } }
    const src = (id: string, state: string, owns: string[] = []) => ({ id, from: 'working tree', file: 'feature.json', text: fj(id, state, owns) })
    const r = evaluate([src('f1', 'specifying', ['users']), src('f2', 'draft', ['sessions']), src('f3', 'draft'), src('f4', 'dropped', ['users'])], limited)
    expect(r.errors).toEqual([])
    expect(r.owner.get('users')).toBe('f1')
    expect(evaluate([src('f1', 'building', ['users']), src('f2', 'draft', ['users'])], graph.features).errors).toEqual(['domain users is owned by f1 and f2; one feature owns each domain'])
    expect(evaluate([{ id: 'f9', from: 'x', file: 'feature.json', text: fj('other', 'draft') }, { id: 'f8', from: 'x', file: 'feature.json', text: '{' }], graph.features).errors.map((e: string) => e.split(' (')[0])).toEqual([
      'f9: feature.json: id other is not the folder name',
      'f8: feature.json: not JSON'
    ])
  })

  it('reads feature.json, then feature.spec.md, then plan.md, from both folders', () => {
    const root = mkdtempSync(join(tmpdir(), 'ms-'))
    for (const [base, id, file, text] of [['milestones', 'n1', 'feature.spec.md', 'State: ready'], ['milestones', 'n1', 'plan.md', 'State: done'], ['milestones', 'o1', 'plan.md', 'State: building'], ['features', 'f1', 'feature.json', fj('f1', 'draft')]]) {
      mkdirSync(join(root, 'docs', base, id), { recursive: true })
      writeFileSync(join(root, 'docs', base, id, file), text)
    }
    expect(collect(root, false).map((p: { id: string; file: string }) => `${p.id}:${p.file}`).sort()).toEqual(['f1:feature.json', 'n1:feature.spec.md', 'o1:plan.md'])
  })

  it('lets a release branch win over main for its own feature', () => {
    const r = evaluate([{ id: 'a', from: 'origin/main', text: 'State: ready' }, { id: 'a', from: 'origin/milestone/a', text: 'State: building' }], graph.features)
    expect(r.rows).toMatchObject([{ id: 'a', from: 'origin/milestone/a', state: 'building' }])
  })

  it('lets done on main win over a stale release branch', () => {
    const r = evaluate([{ id: 'a', from: 'origin/main', text: 'State: done' }, { id: 'a', from: 'origin/release/a', text: 'State: building' }], graph.features)
    expect(r.rows).toMatchObject([{ id: 'a', from: 'origin/main', state: 'done' }])
  })
})

describe('process:intake', () => {
  it('lists the open decisions and the stopped loops', () => {
    const root = tempDir()
    mkdirSync(join(root, 'docs/adr'), { recursive: true })
    mkdirSync(join(root, 'docs/records'), { recursive: true })
    writeFileSync(join(root, 'docs/adr/0001-a.md'), 'Date: 2026-01-01\nStatus: accepted\nKind: architecture\n')
    writeFileSync(join(root, 'docs/records/0002-b.md'), 'Date: 2026-01-01\nStatus: open. The user decides.\nKind: process\n')
    expect(openDecisions(root)).toEqual(['0002-b.md'])
    mkdirSync(join(root, 'docs/milestones/m9'), { recursive: true })
    const fails = Array.from({ length: 3 }, (_, i) => JSON.stringify({ run: i + 1, node: 'review', story: 's1', loop: 'C', verdict: 'FAIL' })).join('\n')
    writeFileSync(join(root, 'docs/milestones/m9/ledger.jsonl'), `${fails}\n`)
    expect(stoppedLoops(root, graph)).toEqual(['m9: loop C, story s1'])
  })
})

describe('backlog', () => {
  it('checks ids, statuses and the fields each status needs', () => {
    expect(checkBacklog([
      { id: 'B-1', status: 'open', text: 't', source: 's' },
      { id: 'B-1', status: 'taken', text: 't', source: 's' },
      { id: 'X', status: 'dropped', text: 't', source: 's' },
      { id: 'B-3', status: 'done', text: '', source: 's' }
    ])).toEqual([
      'B-1: the id is used twice',
      'B-1: a taken item needs a feature',
      'X: the id must be B-<n>',
      "X: a dropped item needs the user's reason",
      'B-3: no text',
      'B-3: a done item needs the PR or commit'
    ])
  })

  it('adds, takes and refuses to take an item twice', () => {
    const root = tempDir()
    mkdirSync(join(root, 'docs'), { recursive: true })
    expect(backlog(['add', '--text', 'Fix x', '--source', 'retro'], root)).toBe(0)
    expect(backlog(['add', '--text', 'Fix y', '--source', 'retro'], root)).toBe(0)
    expect(backlog(['take', 'B-2', '--milestone', 'm9'], root)).toBe(0)
    expect(backlog(['take', 'B-2', '--feature', 'm8'], root)).toBe(1)
    expect(backlog(['drop', 'B-1'], root)).toBe(1)
    expect(readBacklog(root)).toEqual([
      { id: 'B-1', status: 'open', text: 'Fix x', source: 'retro' },
      { id: 'B-2', status: 'taken', text: 'Fix y', source: 'retro', feature: 'm9' }
    ])
  })
})

const goodBrief = (extra = '') => {
  const t = template('feature.brief.md')
  return t
    .replace(/## (\w[^\n]*)\n/g, (m) => `${m}\nText.\n`)
    .replace('| ID | Given | When | Then |\n|---|---|---|---|', '| ID | Given | When | Then |\n|---|---|---|---|\n| A1 | g | w | t |\n| A2 | g | w | t |')
    .replace('| Item | What this feature does with it |\n|---|---|', `| Item | What this feature does with it |\n|---|---|\n${extra}`)
}

describe('brief:lint', () => {
  // B-1 uses the field of before 2.9; the lint reads both names.
  const taken = [{ id: 'B-1', status: 'taken', milestone: 'm9', text: 't', source: 's' }, { id: 'B-2', status: 'open', text: 't', source: 's' }]

  it('passes a filled brief whose carried items are taken by its feature', () => {
    expect(lintBrief(goodBrief('| B-1 | fixes it |'), template('feature.brief.md'), { backlog: taken, feature: 'm9' })).toEqual({ errors: [], ids: ['A1', 'A2'] })
  })

  it('reports a missing section and carried items that are not taken backlog items', () => {
    const brief = goodBrief('| F1 | x |\n| B-2 | y |\n| B-7 | z |').replace(/## Non-goals\n\nText.\n/, '')
    expect(lintBrief(brief, template('feature.brief.md'), { backlog: taken, feature: 'm9' }).errors).toEqual([
      'missing section "Non-goals"',
      'carried over "F1": name a backlog id such as B-3',
      'carried over B-2: take it first (npm run backlog -- take B-2 --feature m9)',
      'carried over B-7: not in the backlog',
      'backlog B-1 is taken by m9 but not in "Carried over"'
    ])
  })

  it('reports a duplicate check id and a probe without a result', () => {
    const brief = goodBrief().replace('| A2 |', '| A1 |').replace('| Assumption | Probe | Result |\n|---|---|---|', '| Assumption | Probe | Result |\n|---|---|---|\n| swc parses | run it | |')
    expect(lintBrief(brief, template('feature.brief.md')).errors).toEqual(['check id A1 is used twice', 'assumption "swc parses" has no result'])
    const unapproved = 'the brief is not approved: set "Status: approved" on the approval of the user'
    expect(lintBrief(goodBrief(), template('feature.brief.md'), { approved: true }).errors).toEqual([unapproved])
    expect(lintBrief(goodBrief().replace('Status: draft.', 'Status: approved.'), template('feature.brief.md'), { approved: true }).errors).toEqual([])
  })

  it('checks the goal and the later features of a feature brief, and skips them before 2.9', () => {
    const deferred = '| Item | Default in the skeleton | Later feature |\n|---|---|---|'
    const brief = goodBrief()
      .replace('## Goal\n\nText.', '## Goal\n\nG2: chat works.')
      .replace(deferred, `${deferred}\n| Profiles | one hardcoded profile | f2-profiles |\n| Effort | default effort | |`)
    const opts = { goals: ['G1', 'G2'], features: new Set(['f2-profiles']) }
    expect(lintBrief(brief, template('feature.brief.md'), opts).errors).toEqual(['deferred "Effort" names no later feature'])
    expect(lintBrief(brief.replace('G2: chat', 'G9: chat'), template('feature.brief.md'), { ...opts, features: new Set<string>() }).errors).toEqual([
      '"Goal" names no goal of docs/project/brief.md',
      'deferred "Profiles": feature f2-profiles has no feature.json; add it as a draft',
      'deferred "Effort" names no later feature'
    ])
    const old = brief.replace(/## (Goal|Skeleton|Deferred)\n[\s\S]*?(?=\n## )/g, '')
    expect(lintBrief(old, template('feature.brief.md'), { legacy: true }).errors).toEqual([])
    expect(lintBrief(old, template('feature.brief.md')).errors).toEqual(['missing section "Goal"', 'missing section "Skeleton"', 'missing section "Deferred"'])
  })

  it('keeps feature-level sections out of the project brief and lists every feature', () => {
    const goals = '| ID | Goal |\n|---|---|'
    const feats = '| Feature | Goal | Brief |\n|---|---|---|'
    const good = template('project.brief.md')
      .replace(/## (\w[^\n]*)\n/g, (m) => `${m}\nText.\n`)
      .replace(goals, `${goals}\n| G1 | agents work |`)
      .replace(feats, `${feats}\n| f1-chat | G1 | [brief](../features/f1-chat/brief.md) |`)
    expect(lintProjectBrief(good, template('project.brief.md'), new Set(['f1-chat']))).toEqual({ errors: [], ids: ['G1'] })
    const bad = good.replace('| G1 | agents work |', '| G1 | a |\n| G1 | b |\n| X | c |').replace('| G1 | [brief]', '| G7 | [brief]') + '\n## Acceptance checks\n\n| ID |\n|---|\n| A1 |\n'
    expect(lintProjectBrief(bad, template('project.brief.md'), new Set(['f1-chat', 'f2-x'])).errors).toEqual([
      'section "Acceptance checks" belongs in a feature brief',
      'goal id X must be G<n>',
      'goal id G1 is used twice',
      'feature f1-chat: goal G7 is not in "Goals"',
      'feature f2-x is not in "Features"'
    ])
  })
})

describe('spec:lint', () => {
  const filled = () => template('story.spec.md').replace(/## (\w[^\n]*)\n/g, (m) => `${m}\nText.\n`)
  // A spec from before 2.4: its checks, areas and needs live in the spec.
  const spec = (checks: string, extra = '') =>
    `${filled()}\n## Checks\n\n${checks}\n\n## Areas and needs\n\n| Areas it touches | Stories it needs |\n|---|---|\n| src/features/x | none |\n${extra}`

  it('passes when the specs cover every check', () => {
    expect(lintSpecs({ brief: goodBrief(), specs: [{ name: 's1.md', text: spec('A1, A2') }], template: template('story.spec.md'), mockups: new Set() })).toEqual([])
  })

  it('reports an uncovered check, an unknown check, a missing mockup and a renamed term', () => {
    const errors = lintSpecs({
      brief: goodBrief(),
      specs: [{ name: 's1.md', text: spec('A1, Z9', '\nSee s1.mockup.html. The Workspace list.') }],
      template: template('story.spec.md'),
      mockups: new Set(),
      renamed: [['Workspace', 'Profile']]
    })
    expect(errors).toEqual([
      's1.md: check Z9 is not in the brief',
      's1.md: mockup s1.mockup.html is missing',
      's1.md: still uses the renamed term "Workspace"',
      'brief check A2 is in no spec'
    ])
  })

  it('with stories.json, needs a story per spec and glossary terms in quoted UI text', () => {
    const stories = JSON.stringify({ stories: [{ id: 's1', title: 'One', checks: ['A1', 'A2'], areas: ['src/a'], needs: [], priority: 1 }] })
    const design = '## Glossary\n\n| Term | Means |\n|---|---|\n| New session | starts a session |\n'
    const ok = `${filled()}\nClick "New session". Code: \`"Not A Term"\`.\n`
    expect(lintSpecs({ brief: goodBrief(), specs: [{ name: 's1.story.spec.md', text: ok }], template: template('story.spec.md'), mockups: new Set(), stories, design })).toEqual([])
    const bad = `${filled()}\nClick "Delete session".\n`
    expect(lintSpecs({ brief: goodBrief(), specs: [{ name: 's2.story.spec.md', text: bad }, { name: 's1.md', text: ok }], template: template('story.spec.md'), mockups: new Set(), stories, design })).toEqual([
      's2.story.spec.md: is not a story in stories.json',
      's2.story.spec.md: "Delete session" is not in the glossary of feature.spec.md',
      's1.md: name it <story>.story.spec.md'
    ])
  })

  it('with stories.json, a missing path must lie in the areas of the story or its needs', () => {
    const stories = JSON.stringify({
      stories: [
        { id: 's1', title: 'One', checks: ['A1'], areas: ['src/a'], needs: [], priority: 1 },
        { id: 's2', title: 'Two', checks: ['A2'], areas: ['src/b/'], needs: ['s1'], priority: 2 }
      ]
    })
    const text = `${filled()}\nNew: \`src/b/new.ts\`, \`src\\a\\x.ts\`, \`src/c/stray.ts\`, \`src/old.ts\`, \`<story>/x.md\`, \`and/or\`, \`s1.mockup.html\`.\n`
    const exists = (p: string) => p === 'src/old.ts'
    expect(lintSpecs({ brief: goodBrief(), specs: [{ name: 's2.story.spec.md', text }], template: template('story.spec.md'), mockups: new Set(['s1.mockup.html']), stories, exists })).toEqual([
      's2.story.spec.md: `src/c/stray.ts` does not exist and is outside the areas of the story and its needs'
    ])
  })
})

describe('design:lint', () => {
  const st = (over: object = {}) => ({ id: 's1', title: 'One', checks: ['A1'], areas: ['src/a'], needs: [], priority: 1, ...over })
  const json = (...stories: object[]) => JSON.stringify({ stories })
  const design = (terms = '| Chat | the chat pane |', screens = 'None: the feature has no screen.', hidden = '') =>
    `# m: feature spec\n\nState: specifying\n\n## Screens\n\n${screens}\n\n## Glossary\n\n| Term | Means |\n|---|---|\n${terms}\n\n## Hidden behavior\n\n| Behavior | Recommendation | Your answer |\n|---|---|---|\n${hidden}\n`

  it('passes stories that map every check, with areas, priorities and no cycle', () => {
    const text = json(st(), st({ id: 's2', title: 'Two', checks: ['A2'], areas: ['src/b'], needs: ['s1', 'm1-chat/s3'], priority: 2 }))
    expect(lintDesign({ stories: text, design: design(), brief: goodBrief() }).errors).toEqual([])
    expect(readStories(text).map((s: { id: string }) => s.id)).toEqual(['s1', 's2'])
  })

  it('reports schema, coverage, unknown needs, cycles, glossary and ADR links', () => {
    expect(lintDesign({ stories: json(st({ areas: [], priority: 1.5 })), design: design(), brief: goodBrief() }).errors).toEqual([
      'stories.json: stories.0.areas lists no area',
      'stories.json: stories.0.priority must be a whole number'
    ])
    expect(lintDesign({ stories: '{', design: design(), brief: goodBrief() }).errors[0]).toMatch(/^stories.json: not JSON/)
    const text = json(st({ checks: ['A1', 'Z9'], needs: ['s2'] }), st({ id: 's2', title: 'Two', needs: ['s1', 's7'], priority: 2 }))
    expect(lintDesign({ stories: text, design: design('') + '\nSee docs/adr/0099-x.md.\n', brief: goodBrief(), adrs: new Set(['0001']) }).errors).toEqual([
      's1: check Z9 is not in the brief',
      's2: needs unknown story s7',
      'brief check A2 maps to no story',
      'needs form a cycle: s1 -> s2 -> s1',
      'feature.spec.md has no "Glossary" table with a term',
      'ADR 0099 does not exist in docs/adr/'
    ])
  })

  it('lets a story write only the domains its feature owns', () => {
    const owners = new Map([['sessions', 'f1-chat'], ['users', 'f2-profiles']])
    const stories = json(st({ writes: ['sessions'] }), st({ id: 's2', checks: ['A2'], writes: ['users', 'billing'] }))
    const errors = lintDesign({ stories, design: design(), brief: goodBrief(), feature: 'f1-chat', owners }).errors.filter((e: string) => e.includes('writes'))
    expect(errors).toEqual([
      's2: writes users, which f2-profiles owns; only reads cross features',
      's2: writes billing, which no feature owns; add it to "owns" in feature.json'
    ])
    expect(lintDesign({ stories, design: design(), brief: goodBrief(), owners }).errors.filter((e: string) => e.includes('writes'))).toEqual([])
  })

  it('checks screens, glossary terms on the mockups and hidden-behavior answers', () => {
    const two = json(st(), st({ id: 's2', checks: ['A2'] }))
    const mockups = new Map([['chat.mockup.html', '<main><h1><b>New</b> session</h1><p data-placeholder><span>Chat pane</span></p></main>']])
    const ok = design('| New session | starts one |', '| [chat](mockups/chat.mockup.html) | the chat |', '| On restart | reopen the last session | yes |')
    expect(lintDesign({ stories: two, design: ok, brief: goodBrief(), mockups, approved: true }).errors).toEqual([])
    const bad = design('| New session | starts one |\n| Chat pane | the pane |', '| [x](mockups/gone.mockup.html) | x |\n| [chat](mockups/chat.mockup.html) | the chat |', '| On restart | reopen | |')
    expect(lintDesign({ stories: two, design: bad, brief: goodBrief(), mockups, approved: true }).errors).toEqual([
      'feature.spec.md: mockup gone.mockup.html is not in mockups/',
      'glossary term "Chat pane" is on no approved screen',
      'hidden behavior "On restart" has no answer from the user'
    ])
    expect(lintDesign({ stories: two, design: bad, brief: goodBrief(), mockups }).errors).not.toContain('hidden behavior "On restart" has no answer from the user')
    expect(lintDesign({ stories: two, design: '## Glossary\n\n| Term | Means |\n|---|---|\n| A | b |\n', brief: goodBrief() }).errors).toEqual([
      'feature.spec.md: "Screens" links the mockups, or says why there are none',
      'feature.spec.md has no "Hidden behavior" section'
    ])
    const snaps = new Map([['chat-idle.snapshot.html', '<main><h1>New session</h1></main>']])
    const proto = design('| New session | starts one |', '| [chat](mockups/chat-idle.snapshot.html) | the chat, idle |', '| On restart | reopen | yes |')
    expect(lintDesign({ stories: two, design: proto, brief: goodBrief(), mockups: snaps, approved: true }).errors).toEqual([])
    expect(SCREEN_FILE.test('chat-idle.snapshot.html') && SCREEN_FILE.test('chat.mockup.html') && !SCREEN_FILE.test('chat.html')).toBe(true)
    expect(readStories(json(st({ prototype: ['src/prototypes/m9/orbs.tsx'] })))[0].prototype).toEqual(['src/prototypes/m9/orbs.tsx'])
    expect(mockupText('<style>p{}</style><button aria-label="Close">x</button><div data-placeholder><div>Lorem</div></div>A &amp; B')).toBe('x A & B Close')
  })

  it('reads a story id from either spec name', () => {
    expect(storyId('docs/milestones/m4/stories/s1-a.story.spec.md')).toBe('s1-a')
    expect(storyId(['docs', 'milestones', 'm2', 'stories', 's2-b.md'].join('\\'))).toBe('s2-b')
  })

  it('summarizes the stories in build order: needs first, then priority', () => {
    const stories = [st({ id: 'a', title: 'Alpha', priority: 1, needs: ['b'] }), st({ id: 'b', title: 'Beta', priority: 2 }), st({ id: 'c', title: 'Gamma', priority: 3 })]
    expect(buildOrder(stories).map((s: { id: string }) => s.id)).toEqual(['b', 'a', 'c'])
    expect(summary(stories)[1]).toBe(' 2. Alpha (a, priority 1, after b)')
    const hidden = design(undefined, undefined, '| On restart | reopen it | |\n| At the limit | warn | block |')
    expect(summary(stories, hidden).slice(3)).toEqual(['', 'Hidden behavior:', '- On restart: reopen it (recommended)', '- At the limit: block'])
  })
})

describe('process:verdict story review', () => {
  const ids = ['SR-1', 'SR-2']
  const base = { milestone: 'm9', story: 's1', sha: 'abcdef1', node: 'story-review' }
  it('needs a verdict on every criterion, consistent with PASS or FAIL', () => {
    expect(makeVerdict({ ...base, verdict: 'PASS', criteria: 'SR-1=pass,SR-2=pass' }, ids).errors).toEqual([])
    expect(makeVerdict({ ...base, verdict: 'PASS', criteria: 'SR-1=pass' }, ids).errors).toEqual(['criterion SR-2 has no verdict'])
    expect(makeVerdict({ ...base, verdict: 'PASS', criteria: 'SR-1=pass,SR-2=fail' }, ids).errors).toEqual(['a PASS verdict needs every criterion to pass'])
    expect(makeVerdict({ ...base, verdict: 'FAIL', findings: 'S1-F1', criteria: 'SR-1=pass,SR-2=pass' }, ids).errors).toEqual(['a FAIL verdict needs a failed criterion'])
    expect(makeVerdict({ ...base, verdict: 'PASS', criteria: 'SR-1=pass,SR-2=pass' }, ids).verdict).toMatchObject({ node: 'story-review', criteria: { 'SR-1': 'pass' } })
  })

  it('the graph gives the story review twelve criteria, each with how to check it', () => {
    const criteria = graph.nodes.find((n: { id: string }) => n.id === 'story-review').criteria as { id: string; check?: string }[]
    expect(criteria.map((c) => c.id)).toEqual(Array.from({ length: 12 }, (_, i) => `SR-${i + 1}`))
    for (const c of criteria) expect(c.check, c.id).toBeTruthy()
  })

  it('the architecture review gives each criterion how to check it', () => {
    for (const c of graph.nodes.find((n: { id: string }) => n.id === 'architecture-review').criteria as { id: string; check?: string }[]) expect(c.check, c.id).toBeTruthy()
  })

  it('agent files name only process docs in the read set of their role', () => {
    for (const [role, r] of Object.entries(graph.roles as Record<string, { reads: string[] }>)) {
      const file = join(ROOT, '.claude/agents', `${role}.md`)
      if (!existsSync(file)) continue
      for (const m of readFileSync(file, 'utf8').matchAll(/`docs\/process\/([^`]+\.md)`/g)) expect(r.reads, `${role} names ${m[1]}`).toContain(m[1])
    }
  })
})

describe('validation:lint', () => {
  const validation = (rows: string) =>
    template('validation.md').replace(/## (\w[^\n]*)\n/g, (m) => `${m}\nNone.\n`).replace('| Check | Verdict | Evidence |\n|---|---|---|', `| Check | Verdict | Evidence |\n|---|---|---|\n${rows}`)

  it('passes when every check has a verdict and evidence', () => {
    const r = lintValidation(validation('| A1 | Pass | run 1 |\n| A2 | Partial | run 2 |'), goodBrief(), template('validation.md'))
    expect(r).toEqual({ errors: [], counts: { pass: 1, partial: 1, fail: 0 } })
  })

  it('reports a missing row, a bad verdict, missing evidence and an unknown check', () => {
    expect(lintValidation(validation('| A1 | Maybe | x |\n| A9 | Pass | y |'), goodBrief(), template('validation.md')).errors).toEqual([
      'check A1: verdict must be Pass, Partial or Fail',
      'check A2 has no row',
      'check A9 is not in the brief'
    ])
    expect(lintValidation(validation('| A1 | Pass | |\n| A2 | Pass | y |'), goodBrief(), template('validation.md')).errors).toEqual(['check A1: no evidence'])
    expect(lintValidation(validation('| A1 | Pass | x |\n| A2 | Pass | y |'), goodBrief(), template('validation.md'), 'src/prototypes/m9/').errors).toEqual([
      'src/prototypes/m9/ still exists; the stories delete the prototype before validation'
    ])
  })
})

describe('backlog stories', () => {
  it('moves a story through its states and refuses a skipped state', () => {
    const root = tempDir()
    mkdirSync(join(root, 'docs'), { recursive: true })
    expect(backlog(['add', '--story', '--text', 'S1', '--source', 'dr', '--milestone', 'm9', '--spec', 'docs/s1.md', '--priority', '2'], root)).toBe(0)
    expect(backlog(['review', 'B-1'], root)).toBe(1)
    expect(backlog(['start', 'B-1'], root)).toBe(0)
    expect(backlog(['release', '--milestone', 'm9'], root)).toBe(1)
    expect(backlog(['review', 'B-1'], root)).toBe(0)
    expect(backlog(['done', 'B-1', '--by', '#70'], root)).toBe(0)
    expect(backlog(['release', '--milestone', 'm9'], root)).toBe(0)
    expect(readBacklog(root)[0]).toMatchObject({ status: 'released', by: '#70', priority: 2 })
    expect(checkBacklog(readBacklog(root))).toEqual([])
  })

  it('drafts a story with its feature only, then makes it ready', () => {
    const root = tempDir()
    mkdirSync(join(root, 'docs'), { recursive: true })
    expect(backlog(['add', '--story', '--draft', '--text', 'Effort picker', '--source', 'brief f1', '--feature', 'f2-effort'], root)).toBe(0)
    expect(readBacklog(root)[0]).toEqual({ id: 'B-1', kind: 'story', status: 'draft', text: 'Effort picker', source: 'brief f1', feature: 'f2-effort' })
    expect(checkBacklog(readBacklog(root))).toEqual([])
    expect(backlog(['start', 'B-1'], root)).toBe(1)
    expect(backlog(['ready', 'B-1', '--spec', 'docs/features/f2-effort/stories/s1.story.spec.md', '--priority', '3'], root)).toBe(0)
    expect(readBacklog(root)[0]).toMatchObject({ status: 'ready', feature: 'f2-effort', priority: 3 })
    expect(checkBacklog([{ id: 'B-5', status: 'draft', text: 't', source: 's' }])).toEqual(['B-5: only a story can be draft'])
  })

  it('needs a feature, a spec and a priority for a story', () => {
    expect(checkBacklog([{ id: 'B-1', kind: 'story', status: 'ready', text: 't', source: 's' }])).toEqual([
      'B-1: a story needs a feature',
      'B-1: a story needs a spec',
      'B-1: a story needs an integer priority'
    ])
    expect(checkBacklog([{ id: 'B-2', status: 'building', text: 't', source: 's' }])).toEqual(['B-2: only a story can be building'])
  })
})

describe('engine:next', () => {
  const story = (id: string, priority: number, status = 'ready', spec = `docs/${id}.md`) => ({ id, kind: 'story', status, priority, milestone: 'm9', spec, text: id, source: 's' })
  const specs: Record<string, { areas: string[]; needs: string[] }> = {
    'B-1': { areas: ['src/features/chat'], needs: [] },
    'B-2': { areas: ['src/features/chat/composer'], needs: [] },
    'B-3': { areas: ['src/features/usage'], needs: ['B-9'] },
    'B-4': { areas: ['src/features/usage'], needs: [] }
  }
  const specOf = (s: { id: string }) => specs[s.id] ?? { areas: [], needs: [] }

  it('picks the lowest priority number with its needs done and no shared area', () => {
    const r = next([story('B-1', 1, 'building'), story('B-2', 1), story('B-3', 2), story('B-4', 3)], 6, specOf)
    expect(r.pick.id).toBe('B-4')
    expect(r.why).toBe('skipped: B-2 shares an area with a building story; B-3 waits for B-9')
  })

  it('counts a need as done by id or by spec name, and stops when the slots are full', () => {
    expect(next([story('B-9', 1, 'done'), story('B-3', 2)], 6, specOf).pick.id).toBe('B-3')
    expect(next([story('B-1', 1, 'building'), story('B-4', 2)], 1, specOf)).toEqual({ pick: null, why: 'all 1 slots are in use' })
    expect(next([], 6, specOf)).toEqual({ pick: null, why: 'no story is ready' })
    expect(next([story('B-4', 1, 'draft')], 6, specOf)).toEqual({ pick: null, why: 'no story is ready' })
  })

  it('reads areas and needs from the spec table', () => {
    expect(areasAndNeeds('## Areas and needs\n\n| Areas it touches | Stories it needs |\n|---|---|\n| `src/a`, src/b | s1-slash-menu |\n')).toEqual({ areas: ['src/a', 'src/b'], needs: ['s1-slash-menu'] })
    expect(areasAndNeeds('## Areas and needs\n\n| Areas it touches | Stories it needs |\n|---|---|\n| src/a | none |\n').needs).toEqual([])
  })
})

describe('process:regression', () => {
  it('adds one story per failing test at the top priority of the milestone', () => {
    const root = tempDir()
    mkdirSync(join(root, 'docs'), { recursive: true })
    writeFileSync(join(root, 'docs/backlog.jsonl'), `${JSON.stringify({ id: 'B-1', kind: 'story', status: 'ready', priority: 1, milestone: 'm9', spec: 'x', text: 't', source: 's' })}\n`)
    const report = { suites: [{ title: 'a.spec.ts', specs: [{ title: 'A1', tests: [{ results: [{ status: 'failed' }] }] }, { title: 'A2', tests: [{ results: [{ status: 'passed' }] }] }] }] }
    const file = join(root, 'report.json')
    writeFileSync(file, JSON.stringify(report))
    expect(failures(report).map((t: { title: string }) => t.title)).toEqual(['a.spec.ts > A1'])
    expect(regression(['--feature', 'm9', '--report', file, '--root', root])).toBe(2)
    expect(readBacklog(root)[1]).toMatchObject({ kind: 'story', status: 'ready', priority: -1, text: 'Regression: a.spec.ts > A1' })
    expect(regression(['--milestone', 'm9', '--report', file, '--root', root])).toBe(2)
    expect(readBacklog(root)).toHaveLength(2)
  })
})

describe('process:map', () => {
  it('places every node, and the committed map is current', () => {
    const { data, errors } = mapData(ROOT)
    expect(errors).toEqual([])
    expect(data.nodes.map((n: { id: string }) => n.id)).toEqual(graph.nodes.map((n: { id: string }) => n.id))
    expect(data.edges.every((e: { a: string; b: string }) => e.a && e.b && e.a !== '*' && e.b !== '*')).toBe(true)
    expect(readFileSync(join(ROOT, 'docs/process/map.html'), 'utf8').replaceAll('\r\n', '\n')).toBe(renderMap(ROOT).html)
  })
})

describe('process:ledger stage token caps', () => {
  it('stops a stage when one run goes over its token cap, and a resume raises it', () => {
    const g = { loops: [{ id: 'C', cap: 3 }], nodes: [{ id: 'build', token_cap: 1000 }, { id: 'review', token_cap: null }] }
    const runs = [
      { run: 1, node: 'build', story: 's1', tokens: 900 },
      { run: 2, node: 'review', story: 's1', loop: 'C', verdict: 'FAIL', tokens: 99999, findings: ['F1'] },
      { run: 3, node: 'build', story: 's1', tokens: 1200 }
    ]
    expect(stageStatus(g, runs.slice(0, 2)).some((s) => s.over)).toBe(false)
    expect(stageStatus(g, runs).find((s) => s.stage === 'build')).toMatchObject({ tokens: 1200, over: true })
    const [loop] = loopStatus(g, runs)
    expect(loop).toMatchObject({ iterations: 1, stop: false })
    const after = stageStatus(g, [...runs, { kind: 'resume', stage: 'build', story: 's1', token_cap: 2000 }])
    expect(after.find((s) => s.stage === 'build')).toMatchObject({ tokenCap: 2000, over: false, resumes: 1 })
  })
})

describe('sync:check', () => {
  it('passes on an empty diff and fails when files differ', () => {
    expect(syncCheck(['--source', 'origin/main'], () => ok(''))).toBe(0)
    expect(syncCheck(['--source', 'origin/main'], () => ok('a.ts\nb.ts\n'))).toBe(2)
    expect(syncCheck([], () => ok(''))).toBe(1)
  })
})

describe('decisions:collect', () => {
  it('reads the Advisor decisions section at any level', () => {
    expect(advisorSection('## Summary\nx\n### Advisor decisions\n1. A\n2. B\n### Tests\ny')).toBe('1. A\n2. B')
    expect(advisorSection('## Advisor decisions\nNone\n')).toBe('None')
    expect(advisorSection('no section')).toBeNull()
  })

  it('lists PRs without the section, except ignored ones', () => {
    const prs = [
      { number: 3, title: 'S2', body: '## Advisor decisions\n1. Use X' },
      { number: 2, title: 'S1', body: 'nothing' },
      { number: 4, title: 'Sync', body: 'nothing' }
    ]
    const r = collectDecisions('m9', prs, new Set(['4']))
    expect(r.missing).toEqual([2])
    expect(r.text).toContain('## #3 S2\n\n1. Use X')
  })
})

describe('acceptance:packet', () => {
  it('summarises checks, loops and decisions', () => {
    const validation = '## Checks\n\n| Check | Verdict | Evidence |\n|---|---|---|\n| A1 | Pass | r |\n| A2 | Partial | only on Windows |\n\n## Regressions\n\nNone.\n\n## Deviations\n\nD1\n\n## Open for the user\n\nNone.\n'
    const ledger = [{ run: 1, node: 'review', story: 's1', loop: 'C', verdict: 'FAIL', findings: ['F1'] }]
    const text = buildPacket({ id: 'm9', validation, decisions: '## #3 S2\n', ledger, graph })
    expect(text).toContain('- Checks: 1 pass, 1 partial, 0 fail, of 2.')
    expect(text).toContain('- A2: Partial. only on Windows')
    expect(text).toContain('- Loop C, story s1: 1 of 3')
    expect(text).toContain('- Advisor decisions to review: 1.')
  })
})

describe('tests:lint', () => {
  it('finds test titles in the syntax tree and flags titles without a check id', () => {
    const src = "test('A1: shows hello', async () => {})\ntest.describe('group', () => { test(`A2 works`, () => {}) })\ntest('no id', () => {})\nconst s = 'test(\"A9 fake\")'\n"
    const titles = testTitles(src)
    expect(titles).toEqual(['A1: shows hello', 'A2 works', 'no id'])
    expect(untagged(titles, ['A1', 'A2'])).toEqual(['no id'])
    expect(untagged(['A12: x'], ['A1'])).toEqual(['A12: x'])
  })

  it('accepts the rule ids that the story specs define', () => {
    const dir = tempDir()
    writeFileSync(join(dir, 's8.md'), '# S8\n\n- S8-1: The widget sits in the dock.\n| S8-2 | folds |\n\nSee S8-9 in prose.\n')
    expect(specIds(dir).sort()).toEqual(['S8-1', 'S8-2'])
  })
})

describe('tests:red', () => {
  it('fails when a new test passes or does not run', () => {
    const report = { suites: [{ title: 'f.spec.ts', specs: [{ title: 'A1', tests: [{ results: [{ status: 'failed' }] }] }, { title: 'A2', tests: [{ results: [{ status: 'passed' }] }] }] }] }
    const r = judge(results(report))
    expect(r.ok).toBe(false)
    expect(r.passed.map((t: { title: string }) => t.title)).toEqual(['f.spec.ts > A2'])
    expect(judge([{ title: 'x', status: 'failed' }]).ok).toBe(true)
    expect(judge([]).ok).toBe(false)
  })
})

describe('decisions:check', () => {
  it('reports duplicates and missing lines, and notes gaps and open decisions', () => {
    const r = checkDecisions([
      { name: '0001-a.md', text: 'Date: 2026-01-01\nStatus: accepted' },
      { name: '0001-b.md', text: 'Date: 2026-01-01\nStatus: accepted' },
      { name: '0003-c.md', text: 'Status: open. The user decides.' }
    ])
    expect(r.errors).toEqual(['0001-b.md: number 0001 is also used by 0001-a.md', '0003-c.md: no "Date: YYYY-MM-DD" line'])
    expect(r.warnings).toEqual(['0003-c.md: open, the user decides', 'number 0002 is missing here'])
  })

  it('keeps architecture in docs/adr and process or tooling in docs/records', () => {
    const r = checkDecisions([
      { name: '0001-a.md', dir: 'docs/adr', text: 'Date: 2026-01-01\nStatus: accepted\nKind: architecture' },
      { name: '0002-b.md', dir: 'docs/adr', text: 'Date: 2026-01-01\nStatus: accepted\nKind: tooling' },
      { name: '0003-c.md', dir: 'docs/records', text: 'Date: 2026-01-01\nStatus: accepted' }
    ])
    expect(r.errors).toEqual([
      '0002-b.md: kind tooling does not belong in docs/adr; move it to docs/records',
      '0003-c.md: no "Kind:" line (process or tooling)'
    ])
  })
})

describe('rules:usage', () => {
  it('counts exact rule ids only', () => {
    expect(countCitations(['BUILD-1', 'BUILD-3'], ['BUILD-1 and BUILD-12 and xBUILD-3', 'BUILD-3.'])).toEqual({ 'BUILD-1': 1, 'BUILD-3': 1 })
  })
})

describe('process:render', () => {
  it('places the contract before the first rule, and is stable', () => {
    const node = { inputs: ['a'], outputs: ['b'], steps: ['Do x.', 'Run `y`.'], guards: [{ text: 'g', kind: 'script', script: 'lock' }] }
    const once = withContract('# N\n\nIntro.\n\n- N-1: Rule.\n', node)
    expect(once).toContain('In: a.\n\nOut: b.\n\nSteps:\n\n1. Do x.\n2. Run `y`.\n\nGuards:\n\n- g (script: `lock`)\n<!-- /contract -->\n\n- N-1: Rule.')
    expect(withContract(once, node)).toBe(once)
  })

  it('finds no stale node file in the repository', () => {
    expect(stale(ROOT)).toEqual([])
  })
})
