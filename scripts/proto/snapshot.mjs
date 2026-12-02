// proto:snapshot runs the scenarios of a milestone on its prototype and saves each state (ADR 0019).
//
//   proto:snapshot <milestone> [--scenarios <folder>] [--prototypes <folder>] [--out <folder>]
//
// Defaults: tests/scenarios/<feature>, src/prototypes, docs/features/<feature>/mockups (docs/milestones/ before 2.9).
// Each `state(name)` of a scenario becomes `<screen>-<name>.snapshot.html`: reduced HTML, the
// approved record. The run writes into a temporary folder first. Only when every scenario passes
// does it replace the snapshots of the out folder, so a failed run keeps the approved ones.
// design:lint reads the snapshots as screens (`mockupText`).
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { featureDir } from '../process/lib.mjs'
import { isMain, options } from '../process/md.mjs'
import { PROTOTYPES, prototypeEntry } from './plugin.mjs'
import { runScenarios, scenarioFiles, SNAPSHOT } from './states.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

export function main(argv, { run = runScenarios } = {}) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? resolve(o.root) : ROOT
  const milestone = o._[0]
  if (!milestone) {
    console.error('proto:snapshot: name a milestone: npm run proto:snapshot -- <milestone>')
    return 1
  }
  const at = (key, fallback) => resolve(root, typeof o[key] === 'string' ? o[key] : fallback)
  const scenarios = at('scenarios', `tests/scenarios/${milestone}`)
  const prototypes = at('prototypes', PROTOTYPES)
  const out = at('out', join(featureDir(root, milestone), 'mockups'))
  if (!prototypeEntry(join(prototypes, milestone))) {
    console.error(`proto:snapshot: no prototype in ${relative(root, join(prototypes, milestone))} (index.tsx). Check out prototype/${milestone}.`)
    return 1
  }
  const files = scenarioFiles(scenarios)
  if (files.length === 0) {
    console.error(`proto:snapshot: no *.scenario.ts in ${relative(root, scenarios)}. The test author writes them (PROTO-2).`)
    return 1
  }
  const temp = mkdtempSync(join(tmpdir(), 'aether-proto-snapshot-'))
  try {
    const status = run({ root, project: 'prototype', targets: [scenarios], env: { PROTO_OUT: temp, PROTO_PROTOTYPES_DIR: prototypes } })
    if (status !== 0) {
      console.error('proto:snapshot: a scenario failed on the prototype. The snapshots did not change.')
      return 1
    }
    const saved = readdirSync(temp).filter((f) => SNAPSHOT.test(f)).sort()
    if (saved.length === 0) {
      console.error('proto:snapshot: the scenarios saved no state. Call state(name) at each approved state.')
      return 1
    }
    mkdirSync(out, { recursive: true })
    const old = readdirSync(out).filter((f) => SNAPSHOT.test(f))
    for (const f of old) if (!saved.includes(f)) rmSync(join(out, f))
    for (const f of saved) copyFileSync(join(temp, f), join(out, f))
    const removed = old.filter((f) => !saved.includes(f))
    console.log(`proto:snapshot: ${saved.length} states in ${relative(root, out)}`)
    for (const f of saved) console.log(`  ${f}`)
    for (const f of removed) console.log(`  removed ${f}: no scenario reaches it`)
    return 0
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2))
