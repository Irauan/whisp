// process:verdict writes the verdict of a review for one commit, so a script can check it later.
//
//   process:verdict --feature <id> --story <id> --sha <commit> --verdict PASS|FAIL
//                   [--findings S3-F1,S3-F2] [--checks A1=pass,A2=fail] [--root <folder>]
//                   [--node story-review --criteria SR-1=pass,...,SR-8=pass]
//   process:verdict --node architecture-review --verdict PASS|FAIL --criteria AR-1=pass,...,AR-8=pass [--findings AR-F1]
//
// An architecture review (2.11) has no story and no commit. Its file is docs/architecture-reviews/<hash12>.json,
// keyed on the content of docs/architecture.md and the ADRs, so the verdict can be committed in the PR it gates.
//
// A story review (SRV-1) needs a verdict on every criterion of the node in process.json. PASS
// needs every criterion to pass; FAIL needs one to fail. Its file ends in -spec-<sha12>.json, and
// merge:guard never reads it.
//
// The file is docs/features/<id>/reviews/<story>-<sha12>.json (docs/milestones/<id>/ before 2.9). --milestone works for --feature. The reviewer cannot write files,
// so the engine runs this with the reviewer's report.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { featureDir, featureOption, loadProcess, repoRoot } from './lib.mjs'
import { ARCH_DOC, architectureHash, REVIEWS_DIR } from './arch-lint.mjs'
import { isMain, options } from './md.mjs'

export const reviewsDir = (root, feature) => join(featureDir(root, feature), 'reviews')

/** The nodes whose verdict needs a verdict on every criterion. */
const CRITERIA_NODES = { 'story-review': 'the story review', 'architecture-review': 'the architecture review' }

export function makeVerdict(o, criteriaIds = [], hash = null) {
  const errors = []
  const arch = o.node === 'architecture-review'
  if (arch) {
    if (!/^[0-9a-f]{64}$/.test(String(hash))) errors.push('no architecture hash: docs/architecture.md is missing')
  } else {
    if (!featureOption(o)) errors.push('--feature <id> is required')
    if (!o.story || o.story === true) errors.push('--story <id> is required')
    if (!/^[0-9a-f]{7,40}$/.test(String(o.sha))) errors.push('--sha must be a commit id')
  }
  if (!['PASS', 'FAIL'].includes(o.verdict)) errors.push('--verdict must be PASS or FAIL')
  const list = (v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : [])
  const findings = list(o.findings)
  if (o.verdict === 'FAIL' && findings.length === 0) errors.push('a FAIL verdict needs --findings')
  const checks = Object.fromEntries(list(o.checks).map((c) => c.split('=').map((s) => s.trim())))
  for (const [id, v] of Object.entries(checks)) if (!['pass', 'fail', 'partial'].includes(v)) errors.push(`check ${id}: ${v} is not pass, fail or partial`)
  const criteria = Object.fromEntries(list(o.criteria).map((c) => c.split('=').map((s) => s.trim())))
  if (o.node in CRITERIA_NODES) {
    for (const id of criteriaIds) if (!(id in criteria)) errors.push(`criterion ${id} has no verdict`)
    for (const [id, v] of Object.entries(criteria)) {
      if (!criteriaIds.includes(id)) errors.push(`${id} is not a criterion of ${CRITERIA_NODES[o.node]}`)
      if (!['pass', 'fail'].includes(v)) errors.push(`criterion ${id}: ${v} is not pass or fail`)
    }
    const failed = Object.values(criteria).includes('fail')
    if (o.verdict === 'PASS' && failed) errors.push('a PASS verdict needs every criterion to pass')
    if (o.verdict === 'FAIL' && !failed) errors.push('a FAIL verdict needs a failed criterion')
  }
  if (arch) return { errors, verdict: { node: 'architecture-review', hash, verdict: o.verdict, findings, criteria } }
  const node = o.node === 'story-review' ? { node: 'story-review', criteria } : {}
  return { errors, verdict: { story: o.story, sha: String(o.sha), verdict: o.verdict, findings, checks, ...node } }
}

/** The verdict for a commit: the file whose sha matches the start of the commit id. */
export function findVerdict(dir, sha) {
  if (!existsSync(dir)) return null
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const v = JSON.parse(readFileSync(join(dir, f), 'utf8'))
    if (v.node === 'story-review') continue
    if (v.sha && (sha.startsWith(v.sha) || v.sha.startsWith(sha))) return v
  }
  return null
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const ids = (loadProcess(root).nodes.find((n) => n.id === (o.node ?? 'story-review'))?.criteria ?? []).map((c) => c.id)
  const arch = o.node === 'architecture-review'
  const hash = arch && existsSync(join(root, ARCH_DOC)) ? architectureHash(root) : null
  const { errors, verdict } = makeVerdict(o, ids, hash)
  if (errors.length) {
    for (const e of errors) console.error(`verdict: ${e}`)
    return 1
  }
  if (arch) {
    mkdirSync(join(root, REVIEWS_DIR), { recursive: true })
    const file = join(root, REVIEWS_DIR, `${hash.slice(0, 12)}.json`)
    writeFileSync(file, `${JSON.stringify(verdict, null, 2)}\n`)
    console.log(`verdict: ${verdict.verdict} for the architecture at ${hash.slice(0, 12)} -> ${file}`)
    return 0
  }
  const dir = reviewsDir(root, featureOption(o))
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${verdict.story}-${verdict.node ? 'spec-' : ''}${verdict.sha.slice(0, 12)}.json`)
  writeFileSync(file, `${JSON.stringify(verdict, null, 2)}\n`)
  console.log(`verdict: ${verdict.verdict} for ${verdict.story} at ${verdict.sha.slice(0, 12)} -> ${file}`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
