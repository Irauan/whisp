// The scenario runner of ADR 0019 items 9 to 12. A scenario is a path the user validated: steps on
// the page, then the expected result. The same steps run on two targets (Playwright projects):
// - `prototype`: the dev-only route on the fake store (scripts/proto/server.mjs, window.cjs).
// - `production`: the built app (`npm run build`), in a temporary data folder.
// Each `state(name)` saves the reduced HTML of the page as `<screen>-<name>.snapshot.html` in the
// folder PROTO_OUT. proto:snapshot and proto:compare set it; without it, `state` saves nothing.
//
// A scenario lives in tests/scenarios/<milestone>/<name>.scenario.ts. It never imports from
// src/prototypes/: the scenarios outlive the prototype.
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { _electron, expect, test as base, type ElectronApplication, type Page } from '@playwright/test'
import { windowArgs } from '../../acceptance/support/windows'
import { liveBodyHtml, snapshotFile } from '../../../scripts/proto/reduce.mjs'
import { startPrototypeServer, WINDOW_SCRIPT } from '../../../scripts/proto/server.mjs'

const ROOT = resolve(__dirname, '../../..')
const BUILT_MAIN = join(ROOT, 'out/main/index.js')
/** A screen or state name: lower case words with dashes. */
const NAME = /^[a-z0-9][a-z0-9-]*$/

export type Target = 'prototype' | 'production'

export interface ScenarioOptions {
  /** The screen of the states: the first part of each snapshot file name. */
  screen: string
  /** The fake data set of the prototype. Default `default`. */
  data?: string
  /** Prepares the data folder of the production run before the app starts. */
  seed?: (dataDir: string) => Promise<void>
}

export interface ScenarioContext {
  page: Page
  target: Target
  /** Saves the reduced HTML of the page as the state `<screen>-<name>`. */
  state: (name: string) => Promise<void>
}

/** The real data folder of the person who runs the scenarios. A run must not touch it. */
function realDataDir(): string {
  const roaming = process.env.APPDATA
  if (!roaming) throw new Error('APPDATA is not set in the test process.')
  return join(roaming, 'aether')
}

/** The files of the real data folder that the product writes, with their sizes and times. */
async function listing(folder: string): Promise<string[]> {
  const found: string[] = []
  const visit = async (path: string): Promise<void> => {
    let info
    try {
      info = await stat(path)
    } catch {
      return
    }
    found.push(`${relative(folder, path)}|${info.isDirectory() ? 'dir' : info.size}|${info.mtimeMs}`)
    if (info.isDirectory()) for (const name of (await readdir(path)).sort()) await visit(join(path, name))
  }
  for (const name of ['agents.json', 'workspace.json', 'runs', 'aether.db']) await visit(join(folder, name))
  return found
}

/** The environment of an app process: no variable that moves the data folder or loads a dev server. */
function appEnvironment(root: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [name, value] of Object.entries(process.env)) if (value !== undefined) env[name] = value
  for (const name of ['ELECTRON_RUN_AS_NODE', 'ELECTRON_RENDERER_URL', 'AETHER_DATA_DIR']) delete env[name]
  env.APPDATA = join(root, 'appdata')
  return env
}

/** The milestone of a scenario file: the name of its folder. */
export const milestoneOf = (file: string) => basename(dirname(file))

/** The scenario file that calls `scenario`. Playwright reports this support file as the file of the test. */
function callerFile(): string {
  for (const frame of (new Error().stack ?? '').split('\n').slice(1)) {
    const path = /((?:[a-zA-Z]:)?[^\s():]*\.scenario\.ts):\d+/.exec(frame)?.[1]
    if (path) return path
  }
  throw new Error('A scenario must be declared in a tests/scenarios/<milestone>/*.scenario.ts file.')
}

type PrototypeServer = Awaited<ReturnType<typeof startPrototypeServer>>
type WorkerFixtures = { prototypeServer: PrototypeServer | null }
type Declared = ScenarioOptions & { file: string }
type TestFixtures = { scenarioOptions: Declared; target: Target; app: ElectronApplication; page: Page }

const test = base.extend<TestFixtures, WorkerFixtures>({
  scenarioOptions: [{ screen: 'screen', file: '' }, { option: true }],
  // Playwright needs the destructured first argument, even when it is empty.
  target: async ({}, use, info) => {
    const name = info.project.name
    if (name !== 'prototype' && name !== 'production') throw new Error(`Unknown scenario target "${name}".`)
    await use(name)
  },
  prototypeServer: [
    async ({}, use, info) => {
      if (info.project.name !== 'prototype') return use(null)
      const server = await startPrototypeServer({ root: ROOT, prototypesDir: process.env.PROTO_PROTOTYPES_DIR || undefined })
      await use(server)
      await server.close()
    },
    { scope: 'worker' }
  ],
  app: async ({ target, prototypeServer, scenarioOptions }, use) => {
    const root = await mkdtemp(join(tmpdir(), `aether-scenario-${target}-`))
    const dataDir = join(root, 'data')
    await mkdir(dataDir, { recursive: true })
    await mkdir(join(root, 'appdata'), { recursive: true })
    const realBefore = await listing(realDataDir())
    let app: ElectronApplication
    if (target === 'prototype') {
      if (!prototypeServer) throw new Error('The prototype target has no dev server.')
      const url = prototypeServer.url(milestoneOf(scenarioOptions.file), scenarioOptions.data)
      const profile = join(root, 'profile')
      await mkdir(profile)
      app = await _electron.launch({ args: windowArgs([join(ROOT, WINDOW_SCRIPT), url, `--aether-profile=${profile}`]), cwd: ROOT, env: appEnvironment(root) })
    } else {
      if (!existsSync(BUILT_MAIN)) throw new Error('The production target needs the built app. Run npm run build.')
      await scenarioOptions.seed?.(dataDir)
      app = await _electron.launch({
        args: windowArgs([ROOT, `--user-data-dir=${dataDir}`]),
        cwd: ROOT,
        env: { ...appEnvironment(root), AETHER_DATA_DIR: dataDir }
      })
    }
    try {
      await use(app)
    } finally {
      await app.close().catch(() => undefined)
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined)
      expect(await listing(realDataDir()), 'The scenario run changed the real user data folder.').toEqual(realBefore)
    }
  },
  page: async ({ app, target }, use) => {
    const page = await app.firstWindow()
    await page.waitForLoadState('domcontentloaded')
    if (target === 'prototype') {
      await expect(page.locator('body'), 'The prototype did not start.').toHaveAttribute('data-prototype-ready', 'true')
    }
    await use(page)
  }
})

/** Saves one state of a scenario. Two scenarios that reach the same state must agree on it. */
async function saveState(page: Page, file: string, options: ScenarioOptions, scenarioTitle: string, name: string) {
  if (!NAME.test(name)) throw new Error(`The state name "${name}" must be lower case words with dashes.`)
  const out = process.env.PROTO_OUT
  if (!out) return
  const html = await page.evaluate(liveBodyHtml)
  const state = `${options.screen}-${name}`
  const text = snapshotFile({ milestone: milestoneOf(file), scenario: scenarioTitle, state, html })
  const path = join(out, `${state}.snapshot.html`)
  await mkdir(out, { recursive: true })
  if (existsSync(path)) {
    const body = (t: string) => t.slice(t.indexOf('<html>'))
    if (body(await readFile(path, 'utf8')) !== body(text)) {
      throw new Error(`Two scenarios reach the state ${state} with different HTML.`)
    }
    return
  }
  await writeFile(path, text)
}

/**
 * Declares a scenario: the path the user validated, as steps and expected results.
 * Call `state(name)` at each state the user approved.
 */
export function scenario(title: string, options: ScenarioOptions, body: (context: ScenarioContext) => Promise<void>) {
  if (!NAME.test(options.screen)) throw new Error(`The screen name "${options.screen}" must be lower case words with dashes.`)
  const file = callerFile()
  test.describe(() => {
    test.use({ scenarioOptions: { ...options, file } })
    test(title, async ({ page, target }) => {
      await body({ page, target, state: (name) => saveState(page, file, options, title, name) })
    })
  })
}

export { expect }
