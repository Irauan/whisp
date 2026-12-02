// brief:lint checks a project brief or a feature brief against its template.
//
//   brief:lint <path to brief.md> [--approved] [--root <folder>]
//
// docs/project/brief.md is the project brief (templates/project.brief.md):
// - Every section is present and not empty. "Goals" has unique ids such as G1.
// - No feature-level section: acceptance checks, skeleton, deferred items, carried-over items, tool probes.
// - "Features" lists each folder docs/features/<id>/ with feature.json, and only those.
// Any other brief.md is a feature brief (templates/feature.brief.md):
// - Every section is present and not empty. Briefs under docs/milestones/ (before 2.9) skip Goal, Skeleton, Deferred.
// - Each acceptance check has a unique id. "Goal" names a goal of the project brief.
// - Each later feature of "Deferred" is a feature folder (a draft is enough).
// - Each carried-over item is a backlog item taken by this feature, and each item it took is listed.
// - Each row of "Assumptions and probes" has a result ("Tool probes" before 2.10).
// - With --approved: the line `Status: approved` (BRIEF-10).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { itemFeature, repoRoot } from './lib.mjs'
import { readBacklog } from './backlog.mjs'
import { headings, isEmpty, isMain, options, sections, table } from './md.mjs'

export const PROJECT_BRIEF = 'docs/project/brief.md'
export const FEATURE_ONLY = ['Acceptance checks', 'Skeleton', 'Deferred', 'Carried over', 'Tool probes', 'Assumptions and probes']
const SINCE_2_9 = ['Goal', 'Skeleton', 'Deferred', 'Assumptions and probes']

/** Whether a brief says `Status: approved`. */
export const isApproved = (text) => /^Status:\s*approved\b/im.test(text)

const missing = (s, template, skip = []) => {
  const errors = []
  for (const h of headings(template).filter((x) => !skip.includes(x))) {
    if (!s.has(h)) errors.push(`missing section "${h}"`)
    else if (isEmpty(s.get(h))) errors.push(`section "${h}" is empty; say why it does not apply`)
  }
  return errors
}

/** The goal ids of a project brief. */
export const goalsOf = (text) => table(sections(text).get('Goals') ?? '').map((r) => r.ID).filter(Boolean)

/** The feature ids on disk: each docs/features/<id>/ with feature.json. */
export function featureIds(root) {
  const dir = join(root, 'docs/features')
  return new Set(existsSync(dir) ? readdirSync(dir).filter((id) => existsSync(join(dir, id, 'feature.json'))) : [])
}

export function lintProjectBrief(text, template, features = null, { approved = false } = {}) {
  const s = sections(text)
  const errors = missing(s, template)
  if (approved && !isApproved(text)) errors.push('the brief is not approved: set "Status: approved" on the approval of the user')
  for (const h of FEATURE_ONLY) if (s.has(h)) errors.push(`section "${h}" belongs in a feature brief`)
  const goals = goalsOf(text)
  if (s.has('Goals') && goals.length === 0) errors.push('"Goals" has no goal with an ID')
  for (const g of goals) if (!/^G\d+$/.test(g)) errors.push(`goal id ${g} must be G<n>`)
  for (const g of goals.filter((x, i) => goals.indexOf(x) !== i)) errors.push(`goal id ${g} is used twice`)
  const listed = table(s.get('Features') ?? '').map((r) => (r.Feature ?? '').replace(/^`|`$/g, '').trim()).filter(Boolean)
  for (const r of table(s.get('Features') ?? '')) if (r.Goal && !goals.includes(r.Goal.trim())) errors.push(`feature ${r.Feature}: goal ${r.Goal} is not in "Goals"`)
  if (features) {
    for (const f of listed) if (!features.has(f)) errors.push(`feature ${f} has no docs/features/${f}/feature.json`)
    for (const f of features) if (!listed.includes(f)) errors.push(`feature ${f} is not in "Features"`)
  }
  return { errors, ids: goals }
}

export function lintBrief(text, template, { backlog = null, feature = null, milestone = null, legacy = false, goals = null, features = null, approved = false } = {}) {
  feature = feature ?? milestone
  const s = sections(text)
  const errors = missing(s, template, legacy ? SINCE_2_9 : [])
  if (approved && !isApproved(text)) errors.push('the brief is not approved: set "Status: approved" on the approval of the user')
  const checks = table(s.get('Acceptance checks') ?? '')
  const ids = checks.map((r) => r.ID).filter(Boolean)
  if (s.has('Acceptance checks') && ids.length === 0) errors.push('"Acceptance checks" has no check with an ID')
  for (const id of ids.filter((x, i) => ids.indexOf(x) !== i)) errors.push(`check id ${id} is used twice`)
  if (!legacy && goals && s.has('Goal')) {
    const named = (s.get('Goal').match(/\bG\d+\b/g) ?? [])
    if (!named.some((g) => goals.includes(g))) errors.push(`"Goal" names no goal of ${PROJECT_BRIEF}`)
  }
  if (!legacy && features) {
    for (const r of table(s.get('Deferred') ?? '')) {
      const later = (r['Later feature'] ?? '').replace(/^`|`$/g, '').trim()
      if (r.Item && !later) errors.push(`deferred "${r.Item}" names no later feature`)
      else if (later && !features.has(later)) errors.push(`deferred "${r.Item}": feature ${later} has no feature.json; add it as a draft`)
    }
  }
  const carried = table(s.get('Carried over') ?? '').map((r) => r.Item).filter(Boolean)
  for (const item of carried) {
    if (!/^B-\d+$/.test(item)) errors.push(`carried over "${item}": name a backlog id such as B-3`)
    else if (backlog) {
      const b = backlog.find((x) => x.id === item)
      if (!b) errors.push(`carried over ${item}: not in the backlog`)
      else if (b.status !== 'taken' || (feature && itemFeature(b) !== feature)) {
        errors.push(`carried over ${item}: take it first (npm run backlog -- take ${item} --feature ${feature ?? '<id>'})`)
      }
    }
  }
  if (backlog && feature) {
    for (const b of backlog.filter((x) => x.status === 'taken' && itemFeature(x) === feature)) {
      if (!carried.includes(b.id)) errors.push(`backlog ${b.id} is taken by ${feature} but not in "Carried over"`)
    }
  }
  for (const r of [...table(s.get('Assumptions and probes') ?? ''), ...table(s.get('Tool probes') ?? '')]) {
    if (r.Assumption && !r.Result) errors.push(`assumption "${r.Assumption}" has no result`)
  }
  return { errors, ids }
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const file = o._[0]
  if (!file) {
    console.error('brief:lint: a path to brief.md is required')
    return 1
  }
  const path = file.replaceAll('\\', '/')
  const tpl = (name) => readFileSync(join(root, 'docs/process/templates', name), 'utf8')
  const features = featureIds(root)
  let r
  const approved = Boolean(o.approved)
  if (path.endsWith(PROJECT_BRIEF)) r = lintProjectBrief(readFileSync(file, 'utf8'), tpl('project.brief.md'), features, { approved })
  else {
    const project = join(root, PROJECT_BRIEF)
    r = lintBrief(readFileSync(file, 'utf8'), tpl('feature.brief.md'), {
      backlog: readBacklog(root),
      feature: path.split('/').slice(-2, -1)[0] ?? null,
      legacy: path.includes('docs/milestones/'),
      goals: existsSync(project) ? goalsOf(readFileSync(project, 'utf8')) : null,
      features,
      approved
    })
  }
  if (r.errors.length) {
    for (const e of r.errors) console.error(`brief:lint: ${e}`)
    return 1
  }
  console.log(`brief:lint: passed, ${r.ids.length} ${path.endsWith(PROJECT_BRIEF) ? 'goals' : 'checks'}`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
