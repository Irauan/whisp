// proto:compare runs the scenarios of a milestone on the built app and compares each state with
// the prototype snapshots (ADR 0019 item 12).
//
//   proto:compare <milestone> [scenario files...] [--scenarios <folder>] [--snapshots <folder>]
//                 [--out <folder>] [--no-build]
//
// Defaults: tests/scenarios/<feature>, docs/features/<feature>/mockups (docs/milestones/ before 2.9),
// test-results/proto-compare/<milestone>. It builds the app first (electron-vite build), unless
// --no-build. With scenario files, it runs only those (one story) and checks only the states they
// reach. Without them, each snapshot must be reached too. It fails on a scenario that fails in
// production, on a state that differs, and on a state without a snapshot.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { featureDir } from '../process/lib.mjs'
import { isMain } from '../process/md.mjs'
import { compareStates, readStates, runScenarios, scenarioFiles } from './states.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const require = createRequire(import.meta.url)

/** Builds the app into out/ without the typecheck, as `npm run build` does after it. */
function buildApp(root) {
  const cli = join(dirname(require.resolve('electron-vite/package.json')), 'bin/electron-vite.js')
  return spawnSync(process.execPath, [cli, 'build'], { cwd: root, stdio: 'inherit' }).status ?? 1
}

/** Options with flags that take no value (`--no-build`) and files after the milestone. */
function parse(argv) {
  const o = { _: [], build: true }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--no-build') o.build = false
    else if (a.startsWith('--')) o[a.slice(2)] = argv[++i]
    else o._.push(a)
  }
  return o
}

export function main(argv, { run = runScenarios, build = buildApp } = {}) {
  const o = parse(argv)
  const root = typeof o.root === 'string' ? resolve(o.root) : ROOT
  const [milestone, ...only] = o._
  if (!milestone) {
    console.error('proto:compare: name a milestone: npm run proto:compare -- <milestone> [scenario files]')
    return 1
  }
  const at = (key, fallback) => resolve(root, typeof o[key] === 'string' ? o[key] : fallback)
  const scenarios = at('scenarios', `tests/scenarios/${milestone}`)
  const snapshotsDir = at('snapshots', join(featureDir(root, milestone), 'mockups'))
  const out = at('out', `test-results/proto-compare/${milestone}`)
  const snapshots = readStates(snapshotsDir)
  if (snapshots.size === 0) {
    console.error(`proto:compare: no *.snapshot.html in ${relative(root, snapshotsDir)}. Run proto:snapshot on the prototype first.`)
    return 1
  }
  const files = only.length ? only.map((f) => resolve(root, f)) : scenarioFiles(scenarios)
  const missing = files.filter((f) => !existsSync(f))
  if (files.length === 0 || missing.length) {
    console.error(`proto:compare: no scenario ${missing.length ? missing.map((f) => relative(root, f)).join(', ') : `in ${relative(root, scenarios)}`}`)
    return 1
  }
  if (o.build && build(root) !== 0) {
    console.error('proto:compare: the build failed.')
    return 1
  }
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  const status = run({ root, project: 'production', targets: only.length ? files : [scenarios], env: { PROTO_OUT: out } })
  const { errors, matched } = compareStates(snapshots, readStates(out), { partial: only.length > 0 })
  if (status !== 0) errors.unshift('a scenario failed in production')
  for (const state of matched) console.log(`  ${state}: matches`)
  if (errors.length) {
    for (const e of errors) console.error(`proto:compare: ${e}`)
    console.error(`proto:compare: FAILED. The production states are in ${relative(root, out)}.`)
    return 1
  }
  console.log(`proto:compare: ${matched.length} states match the snapshots`)
  return 0
}

if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2))
