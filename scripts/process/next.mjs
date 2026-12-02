// process:next reads the files of the project and says where each feature stands in the design lane,
// what waits on the user, and which node runs next. The /next skill shows it; the starting session runs it.
//
//   process:next [--json] [--root <folder>]
//
// It reads, never writes:
// - the project: docs/project/brief.md, docs/architecture.md and its review verdict;
// - each feature in docs/features/<id>/: feature.json, brief.md and its approval, mockups/, stories.json,
//   feature.spec.md (design:lint --approved), each story spec, its story-review verdict and its backlog row.
// Features in docs/milestones/ come before 2.9; it lists the open ones and says how to bring them in.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readBacklog } from './backlog.mjs'
import { isApproved } from './brief-lint.mjs'
import { ARCH_DOC, architectureHash, isTemplated, reviewFor } from './arch-lint.mjs'
import { readStories, SCREEN_FILE } from './design-lint.mjs'
import { stateOf } from './features.mjs'
import { itemFeature, repoRoot } from './lib.mjs'
import { git, isMain, options, run } from './md.mjs'

export const PROJECT_BRIEF = 'docs/project/brief.md'
const DONE = new Set(['done', 'dropped'])
const ENGINE = new Set(['building', 'releasing'])

/** A step: the node to run, why, the skill that runs it, and whether it waits on the user. */
const step = (node, why, skill = '/next', user = false) => ({ node, why, skill, user })

/** The default checks, run on the real repository. Tests replace them. */
export function realChecks(root) {
  return {
    designApproved: (dir) => {
      const r = run(process.execPath, [join(repoRoot(), 'scripts/process/design-lint.mjs'), dir, '--approved', '--root', root], { cwd: root })
      return { ok: r.status === 0, error: (r.stderr || r.stdout).split(/\r?\n/).find(Boolean) ?? '' }
    },
    lastCommit: (path) => {
      if (git(['status', '--porcelain', '--', path], root).stdout.trim()) return null
      return git(['log', '-1', '--format=%H', '--', path], root).stdout.trim() || null
    }
  }
}

/** The project steps: a project brief, an architecture, a review of it. */
export function projectSteps(root) {
  const steps = []
  if (!existsSync(join(root, PROJECT_BRIEF))) steps.push(step('brief', 'There is no project brief yet. /new-feature writes it with you first.', '/new-feature', true))
  const arch = join(root, ARCH_DOC)
  if (!existsSync(arch)) steps.push(step('baseline', 'There is no architecture yet.', '/architecture', true))
  else if (isTemplated(readFileSync(arch, 'utf8')) && reviewFor(root, architectureHash(root))?.verdict !== 'PASS') {
    steps.push(step('architecture-review', 'The architecture changed since its last PASS review.', '/architecture-review'))
  }
  return steps
}

/** The latest story-review verdict of a story spec at a commit, or null. */
function specVerdict(dir, story, sha) {
  const reviews = join(dir, 'reviews')
  if (!sha || !existsSync(reviews)) return null
  const found = readdirSync(reviews)
    .filter((f) => f.startsWith(`${story}-spec-`) && f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(reviews, f), 'utf8')))
    .filter((v) => v.node === 'story-review' && v.sha && sha.startsWith(v.sha))
  return found.find((v) => v.verdict === 'PASS') ?? found[0] ?? null
}

/** Where one feature of docs/features stands: { id, state, at, steps }. */
export function featureStatus(root, id, checks) {
  const rel = `docs/features/${id}`
  const dir = join(root, rel)
  const read = (f) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : null)
  let state = null
  try {
    state = JSON.parse(read('feature.json') ?? '{}').state ?? null
  } catch {
    return { id, state: null, at: 'brief', steps: [step('brief', 'feature.json is not valid JSON.')] }
  }
  if (DONE.has(state)) return { id, state, at: state, steps: [] }
  if (ENGINE.has(state)) return { id, state, at: 'engine', steps: [step('backlog', 'Its stories are with the engine: `npm run engine:next`.', 'engine')] }
  const brief = read('brief.md')
  if (state === 'draft' || !brief) return { id, state, at: 'brief', steps: [step('brief', 'It has no feature brief yet.')] }
  if (!isApproved(brief)) return { id, state, at: 'brief', steps: [step('brief', 'Approve the brief and the walking skeleton.', '/next', true)] }

  const stories = read('stories.json')
  if (!stories) {
    const screens = existsSync(join(dir, 'mockups')) ? readdirSync(join(dir, 'mockups')).filter((f) => SCREEN_FILE.test(f)) : []
    if (screens.length) return { id, state, at: 'feature-design', steps: [step('feature-design', `Approve the ${screens.length} screens, then cut the stories.`, '/next', true)] }
    return {
      id, state, at: 'brief',
      steps: [
        step('feature-mockup', 'Static screens to look at and approve.'),
        step('prototype', 'Looks or behavior to try in the real app.'),
        step('feature-design', 'No screens: cut the stories from the brief.')
      ]
    }
  }
  const design = checks.designApproved(rel)
  if (!design.ok) return { id, state, at: 'feature-design', steps: [step('feature-design', `Approve the stories and answer the hidden behavior. ${design.error}`.trim(), '/next', true)] }

  const backlog = readBacklog(root)
  const steps = []
  for (const s of readStories(stories).sort((a, b) => a.priority - b.priority)) {
    const spec = `${rel}/stories/${s.id}.story.spec.md`
    if (!existsSync(join(root, spec))) {
      steps.push(step('story-design', `${s.id}: write its spec.`))
      continue
    }
    const sha = checks.lastCommit(spec)
    const v = specVerdict(dir, s.id, sha)
    if (!sha) steps.push(step('story-design', `${s.id}: commit its spec; the review is for a commit.`))
    else if (!v) steps.push({ ...step('story-review', `${s.id}: review its spec at ${sha.slice(0, 12)} (process:verdict --sha ${sha}).`), story: s.id, sha })
    else if (v.verdict !== 'PASS') steps.push(step('story-design', `${s.id}: fix the findings of its review (${(v.findings ?? []).join(', ') || 'see the verdict'}).`))
    else if (!backlog.some((i) => i.kind === 'story' && itemFeature(i) === id && i.spec && i.spec.replace(/\\/g, '/').endsWith(`${s.id}.story.spec.md`))) {
      steps.push({ ...step('story-review', `${s.id}: approve its hot items; then add it to the backlog (step 4 of the story review).`, '/next', true), story: s.id })
    }
  }
  if (steps.length) return { id, state, at: steps[0].node, steps }
  return { id, state, at: 'backlog', steps: state === 'ready' ? [] : [step('story-review', 'Every story is in the backlog. Set its state to ready in feature.json (features.md).')] }
}

/** The open features from before 2.9, in docs/milestones. */
export function legacyFeatures(root) {
  const base = join(root, 'docs/milestones')
  if (!existsSync(base)) return []
  return readdirSync(base)
    .map((id) => {
      const f = ['feature.spec.md', 'plan.md'].map((x) => join(base, id, x)).find(existsSync)
      return { id, state: f ? stateOf(readFileSync(f, 'utf8')) : null }
    })
    .filter((x) => !DONE.has(x.state))
}

export function status(root, checks = realChecks(root)) {
  const base = join(root, 'docs/features')
  const ids = existsSync(base) ? readdirSync(base).filter((id) => existsSync(join(base, id, 'feature.json'))) : []
  return { project: projectSteps(root), features: ids.map((id) => featureStatus(root, id, checks)), legacy: legacyFeatures(root) }
}

/** The status in plain words, waiting-on-you first. */
export function describe(s) {
  const lines = []
  const all = [...s.project.map((x) => ({ ...x, where: 'project' })), ...s.features.flatMap((f) => f.steps.map((x) => ({ ...x, where: f.id })))]
  const yours = all.filter((x) => x.user)
  if (yours.length) lines.push('Waiting on you:', ...yours.map((x) => `- ${x.where}: ${x.why} (${x.node}, ${x.skill})`), '')
  const project = s.project.filter((x) => !x.user)
  if (project.length) lines.push('Project:', ...project.map((x) => `- ${x.node}: ${x.why} (${x.skill})`), '')
  for (const f of s.features) {
    lines.push(`${f.id} (${f.state ?? '?'}): at ${f.at}`)
    lines.push(...(f.steps.length ? f.steps.map((x) => `- next ${x.node}: ${x.why}`) : ['- nothing to do in the design lane']))
  }
  if (!s.features.length) lines.push('No feature in docs/features yet. Start one with /new-feature.')
  if (s.legacy.length) lines.push('', 'Before 2.9, in docs/milestones (bring one in with /new-feature):', ...s.legacy.map((x) => `- ${x.id} (${x.state ?? '?'})`))
  return lines.join('\n')
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const s = status(root)
  console.log(o.json ? JSON.stringify(s, null, 2) : describe(s))
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
