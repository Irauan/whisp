// proto:selftest runs the whole prototype tooling on its fixture (ADR 0019), with Electron:
// proto:snapshot on the fixture prototype (the real app on the fake store), then proto:compare on
// the built app. The fixture scenarios reach the same states on both. The snapshots go to a
// temporary folder. npm test leaves this out, because it launches Electron.
//
//   proto:selftest [--no-build]
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { main as compare } from './compare.mjs'
import { main as snapshot } from './snapshot.mjs'

const MILESTONE = 'proto-fixture'
const SCENARIOS = 'tests/scenarios/fixtures/proto-fixture'
const PROTOTYPES = 'tests/scenarios/fixtures/prototypes'

const out = mkdtempSync(join(tmpdir(), 'aether-proto-selftest-'))
try {
  let status = snapshot([MILESTONE, '--scenarios', SCENARIOS, '--prototypes', PROTOTYPES, '--out', out])
  if (status === 0) {
    const build = process.argv.includes('--no-build') ? ['--no-build'] : []
    status = compare([MILESTONE, '--scenarios', SCENARIOS, '--snapshots', out, ...build])
  }
  console.log(status === 0 ? 'proto:selftest: passed' : 'proto:selftest: FAILED')
  process.exitCode = status
} finally {
  rmSync(out, { recursive: true, force: true })
}
