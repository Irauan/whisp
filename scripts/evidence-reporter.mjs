// The evidence reporter: a Playwright reporter that writes the tests of a run as JSON.
//
// Decision 0017: CI does not run the acceptance tests. It checks the evidence of a local run.
// `scripts/acceptance-evidence.mjs` uses this reporter twice:
// - in a real run, to record the result of each test;
// - in CI, with `playwright test --list`, to list the tests that the run had to hold.
// One reporter gives both lists, so each test has the same ID in both.
//
// The output path comes from AETHER_EVIDENCE_OUT. Without it, the reporter writes nothing.
//
// The CI job runs the copy of this file from the base branch. So it imports Node modules only.
import { writeFileSync } from 'node:fs'
import { relative } from 'node:path'

/** The ID of a test: its file under the test folder, then its titles, joined by " › ". */
export function testId(rootDir, test) {
  const file = relative(rootDir, test.location.file).replaceAll('\\', '/')
  const titles = test.titlePath().filter((title) => title !== '')
  // titlePath() starts with the project and the file. Keep the titles after the file.
  const fileIndex = titles.findIndex((title) => title.replaceAll('\\', '/') === file)
  return [file, ...(fileIndex >= 0 ? titles.slice(fileIndex + 1) : titles)].join(' › ')
}

export default class EvidenceReporter {
  rootDir = ''
  tests = []

  onBegin(config, suite) {
    this.rootDir = config.rootDir
    this.tests = suite.allTests()
  }

  printsToStdio() {
    return false
  }

  onEnd(result) {
    const out = process.env.AETHER_EVIDENCE_OUT
    if (!out) return
    const tests = this.tests.map((test) => {
      const last = test.results.at(-1)
      return {
        id: testId(this.rootDir, test),
        outcome: test.outcome(),
        status: last?.status ?? 'not-run',
        retries: Math.max(0, test.results.length - 1),
        durationMs: test.results.reduce((sum, run) => sum + run.duration, 0)
      }
    })
    tests.sort((a, b) => a.id.localeCompare(b.id))
    writeFileSync(out, `${JSON.stringify({ status: result.status, tests }, null, 2)}\n`)
  }
}
