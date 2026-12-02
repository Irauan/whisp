// The shared steps of proto:snapshot and proto:compare (ADR 0019): run the scenarios of a milestone
// on one target, read the saved states, and compare two sets of states.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { snapshotBody } from './reduce.mjs'

const require = createRequire(import.meta.url)
export const SNAPSHOT = /^([\w.-]+)\.snapshot\.html$/
export const CONFIG = 'playwright.scenarios.config.ts'

/** The scenario files of a folder, relative to nothing: full paths, sorted. */
export function scenarioFiles(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { recursive: true })
    .map(String)
    .filter((f) => f.endsWith('.scenario.ts'))
    .map((f) => join(dir, f))
    .sort()
}

/** The states of a folder: Map of state (`<screen>-<name>`) to the reduced body. */
export function readStates(dir) {
  const states = new Map()
  if (!existsSync(dir)) return states
  for (const f of readdirSync(dir).sort()) {
    const m = SNAPSHOT.exec(f)
    if (m) states.set(m[1], snapshotBody(readFileSync(join(dir, f), 'utf8')))
  }
  return states
}

/**
 * Runs the scenarios on one target with Playwright. The output streams to the console.
 * @param {{ root: string, project: 'prototype' | 'production', targets: string[], env: Record<string, string> }} run
 * @returns {number} The exit status of Playwright.
 */
export function runScenarios({ root, project, targets, env }) {
  const cli = require.resolve('@playwright/test/cli')
  const args = [cli, 'test', '-c', CONFIG, `--project=${project}`, ...targets.map((t) => t.replaceAll('\\', '/'))]
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } })
  return result.status ?? 1
}

/** The first line where two texts differ, as "line N: expected ... / found ...". */
export function firstDifference(expected, found) {
  const a = expected.split('\n')
  const b = found.split('\n')
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) return `line ${i + 1}: snapshot ${JSON.stringify(a[i] ?? '(end)')}, production ${JSON.stringify(b[i] ?? '(end)')}`
  }
  return 'no difference'
}

/**
 * Compares the production states with the snapshots.
 * - Each production state must have a snapshot, with the same reduced body.
 * - Without `partial`, each snapshot must be reached in production. With `partial` (some scenarios
 *   only, for one story), a snapshot that the run did not reach is not checked.
 * @param {Map<string, string>} snapshots
 * @param {Map<string, string>} production
 * @param {{ partial?: boolean }} options
 * @returns {{ errors: string[], matched: string[] }}
 */
export function compareStates(snapshots, production, { partial = false } = {}) {
  const errors = []
  const matched = []
  for (const [state, body] of production) {
    const expected = snapshots.get(state)
    if (expected === undefined) errors.push(`${state}: production reaches a state that has no snapshot`)
    else if (expected !== body) errors.push(`${state}: production differs from the snapshot, ${firstDifference(expected, body)}`)
    else matched.push(state)
  }
  if (!partial) {
    for (const state of snapshots.keys()) if (!production.has(state)) errors.push(`${state}: production does not reach this state`)
  }
  return { errors, matched }
}
