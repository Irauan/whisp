// Starts the dev server of the renderer with the dev-only route (ADR 0019), on a free local port.
// proto (the try-out), proto:snapshot and the scenario runner use it.
import { join, resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { createServer } from 'vite'
import { PROTOTYPE_PATH, PROTOTYPES, prototypes } from './plugin.mjs'

export { PROTOTYPES }

// No import.meta here: Playwright loads this file from the scenario runner as CommonJS.

/** The Electron main script of the route, relative to the root: a window without preload, on a fake profile. */
export const WINDOW_SCRIPT = 'scripts/proto/window.cjs'

/**
 * @param {{ root: string, prototypesDir?: string }} options The repository root, and the folder with
 *   one folder per prototype (default src/prototypes).
 * @returns {Promise<{ url: (milestone: string, data?: string) => string, close: () => Promise<void> }>}
 */
export async function startPrototypeServer({ root, prototypesDir }) {
  const ROOT = resolve(root)
  prototypesDir = resolve(ROOT, prototypesDir ?? PROTOTYPES)
  const server = await createServer({
    configFile: false,
    root: join(ROOT, 'src/renderer'),
    logLevel: 'warn',
    clearScreen: false,
    plugins: [react(), prototypes({ dir: resolve(prototypesDir) })],
    server: {
      host: '127.0.0.1',
      port: 0,
      strictPort: false,
      // The route reads a prototype folder outside the renderer root, for example a test fixture.
      fs: { allow: [ROOT, resolve(prototypesDir)] }
    }
  })
  await server.listen()
  const address = server.httpServer?.address()
  if (!address || typeof address === 'string') throw new Error('The prototype server has no port.')
  const base = `http://127.0.0.1:${address.port}`
  return {
    url: (milestone, data = 'default') =>
      `${base}${PROTOTYPE_PATH}?${new URLSearchParams({ milestone, data })}`,
    close: () => server.close()
  }
}
