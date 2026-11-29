// merge:guard merges a story PR only when the process allows it, then squashes it.
//
//   merge:guard --pr <n> --milestone <id> [--dry-run] [--root <folder>]
//
// It refuses when the base is not release/<id>, the PR is a draft, or a check is not green.
// A feature/ or bugfix/ head needs a PASS verdict (process:verdict) for the head commit.
// A prototype/<id> head needs no verdict: the user approves the prototype. It may change only
// src/prototypes/<id>/, tests/scenarios/<id>/ and docs/milestones/<id>/mockups/ (ADR 0019).
// A timer never calls it.
import { repoRoot } from './lib.mjs'
import { gh, isMain, options } from './md.mjs'
import { findVerdict, reviewsDir } from './verdict.mjs'

const GREEN = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED'])

/** The folders a prototype PR of a milestone may change. */
export const prototypePaths = (milestone) => [`src/prototypes/${milestone}/`, `tests/scenarios/${milestone}/`, `docs/milestones/${milestone}/mockups/`]

/** The reasons to refuse a merge. Empty when the merge may go ahead. */
export function refusals(pr, milestone, verdict) {
  const out = []
  if (pr.baseRefName !== `release/${milestone}`) out.push(`base is ${pr.baseRefName}, not release/${milestone}`)
  const head = String(pr.headRefName ?? '')
  const prototype = head.startsWith('prototype/')
  if (prototype) {
    if (head !== `prototype/${milestone}`) out.push(`head ${head} is not prototype/${milestone}`)
    const allowed = prototypePaths(milestone)
    if (!pr.files?.length) out.push('the prototype PR lists no files')
    for (const file of pr.files ?? []) if (!allowed.some((a) => file.path.startsWith(a))) out.push(`a prototype PR may not change ${file.path}`)
  } else if (head && !/^(feature|bugfix)\//.test(head)) out.push(`head ${head} is not a feature/, bugfix/ or prototype/ branch`)
  if (pr.isDraft) out.push('the PR is a draft')
  if (pr.state && pr.state !== 'OPEN') out.push(`the PR is ${pr.state}`)
  const checks = pr.statusCheckRollup ?? []
  if (checks.length === 0) out.push('no CI checks reported')
  for (const c of checks) {
    const result = c.conclusion || c.state
    if (!GREEN.has(String(result).toUpperCase())) out.push(`check ${c.name ?? c.context} is ${result || 'pending'}`)
  }
  if (prototype) return out
  if (!verdict) out.push(`no review verdict for head ${pr.headRefOid.slice(0, 12)}`)
  else if (verdict.verdict !== 'PASS') out.push(`the review verdict for head ${pr.headRefOid.slice(0, 12)} is ${verdict.verdict}`)
  return out
}

export function main(argv, runGh = gh) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  if (!o.pr || !o.milestone) {
    console.error('merge:guard: --pr <n> and --milestone <id> are required')
    return 1
  }
  const view = runGh(['pr', 'view', String(o.pr), '--json', 'number,state,isDraft,baseRefName,headRefName,headRefOid,statusCheckRollup,files'], root)
  if (view.status !== 0) {
    console.error(`merge:guard: gh pr view failed: ${view.stderr.trim()}`)
    return 1
  }
  const pr = JSON.parse(view.stdout)
  const verdict = findVerdict(reviewsDir(root, o.milestone), pr.headRefOid)
  const no = refusals(pr, o.milestone, verdict)
  if (no.length) {
    for (const r of no) console.error(`merge:guard: refused: ${r}`)
    return 2
  }
  if (o['dry-run']) {
    console.log(`merge:guard: PR #${pr.number} may merge (dry run)`)
    return 0
  }
  const merge = runGh(['pr', 'merge', String(o.pr), '--squash', '--match-head-commit', pr.headRefOid], root)
  if (merge.status !== 0) {
    console.error(`merge:guard: gh pr merge failed: ${merge.stderr.trim()}`)
    return 1
  }
  console.log(`merge:guard: PR #${pr.number} squashed into release/${o.milestone}`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
