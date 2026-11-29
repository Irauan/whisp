// tests:red runs the new acceptance tests of a story and confirms that each one fails (TEST-3).
//
//   tests:red --base origin/milestone/<id> [--report <playwright.json>] [--root <folder>]
//
// It finds the spec files the branch adds against the base, runs them with Playwright's JSON
// reporter, and fails when a test passes. Whether each failure has the expected reason stays a
// judgment: the test author puts each failure message in the PR.
import { readFileSync } from 'node:fs'
import { repoRoot } from './lib.mjs'
import { git, isMain, options, run } from './md.mjs'

/** Each test of a Playwright JSON report: { title, status } with status passed, failed, skipped... */
export function results(report) {
  const out = []
  const walk = (suite, path) => {
    for (const s of suite.suites ?? []) walk(s, [...path, s.title])
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests ?? []) {
        const last = t.results?.[t.results.length - 1]
        out.push({ title: [...path, spec.title].filter(Boolean).join(' > '), status: last?.status ?? t.status ?? 'unknown' })
      }
    }
  }
  walk(report, [])
  return out
}

export function judge(list) {
  const passed = list.filter((t) => t.status === 'passed')
  const notRun = list.filter((t) => t.status === 'skipped')
  return { passed, notRun, ok: list.length > 0 && passed.length === 0 && notRun.length === 0 }
}

export function main(argv, runner = run) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  let report
  if (typeof o.report === 'string') report = JSON.parse(readFileSync(o.report, 'utf8'))
  else {
    if (typeof o.base !== 'string') {
      console.error('tests:red: --base <ref> is required')
      return 1
    }
    const added = git(['diff', '--name-only', '--diff-filter=A', `${o.base}...HEAD`, '--', 'tests/acceptance'], root).stdout
      .split(/\r?\n/).filter((f) => /\.spec\.(ts|mts|js|mjs)$/.test(f))
    if (added.length === 0) {
      console.error('tests:red: the branch adds no acceptance spec')
      return 1
    }
    const r = runner('npx', ['playwright', 'test', '--reporter=json', ...added], { cwd: root, shell: process.platform === 'win32' })
    try {
      report = JSON.parse(r.stdout)
    } catch {
      console.error(`tests:red: Playwright gave no JSON report.\n${r.stderr.slice(0, 2000)}`)
      return 1
    }
  }
  const list = results(report)
  const { passed, notRun, ok } = judge(list)
  for (const t of passed) console.error(`tests:red: passes before the code exists: ${t.title}`)
  for (const t of notRun) console.error(`tests:red: did not run: ${t.title}`)
  if (!ok) {
    if (list.length === 0) console.error('tests:red: no test ran')
    return 2
  }
  console.log(`tests:red: all ${list.length} new tests fail. Put each failure message in the PR.`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
