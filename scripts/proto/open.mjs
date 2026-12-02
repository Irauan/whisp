// proto: opens the prototype of a milestone in a dev window, on the fake store (ADR 0019).
//   npm run proto -- <milestone> [--data <name>] [--prototypes <folder>]
// It starts the dev server of the renderer with the dev-only route and opens Electron on it.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { options } from '../process/md.mjs'
import { PROTOTYPES } from './plugin.mjs'
import { startPrototypeServer, WINDOW_SCRIPT } from './server.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const require = createRequire(import.meta.url)

export async function main(argv) {
  const o = options(argv)
  const milestone = o._[0]
  const dir = resolve(ROOT, typeof o.prototypes === 'string' ? o.prototypes : PROTOTYPES)
  if (!milestone || !existsSync(join(dir, milestone))) {
    console.error(`proto: no prototype folder ${join(dir, milestone ?? '<milestone>')}`)
    return 1
  }
  const server = await startPrototypeServer({ root: ROOT, prototypesDir: dir })
  const url = server.url(milestone, typeof o.data === 'string' ? o.data : 'default')
  console.log(`proto: ${url}`)
  /** @type {string} */
  const electron = require('electron')
  const profile = mkdtempSync(join(tmpdir(), 'aether-prototype-'))
  const child = spawn(electron, [join(ROOT, WINDOW_SCRIPT), url, `--aether-profile=${profile}`], { stdio: 'inherit' })
  return new Promise((done) => child.on('exit', async (code) => {
    await server.close()
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    done(code ?? 0)
  }))
}

process.exitCode = await main(process.argv.slice(2))
