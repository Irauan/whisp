// The host of the dev-only route `/__prototype?milestone=<id>&data=<name>` (ADR 0019 item 3).
// Only the dev server serves it (scripts/proto/plugin.mjs). It refuses to run next to a real
// bridge, so a prototype never reaches the main process, the database or a real profile.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { prototypes } from 'virtual:aether-prototypes'
import { createFakeBridge, type Prototype } from './fake-store'
import '../styles.css'

function fail(message: string): never {
  document.body.dataset.prototypeError = message
  document.body.textContent = message
  throw new Error(message)
}

async function start(): Promise<void> {
  const query = new URLSearchParams(location.search)
  const milestone = query.get('milestone') ?? ''
  const load = prototypes[milestone]
  if (!load) fail(`No prototype "${milestone}". Prototypes: ${Object.keys(prototypes).join(', ') || 'none'}.`)
  if ('aether' in window) fail('A real bridge is present. A prototype runs only on the fake store.')
  const prototype = (await load()).default as Prototype<unknown> | undefined
  if (typeof prototype?.App !== 'function' || typeof prototype.data !== 'object') {
    fail(`The prototype "${milestone}" must export default definePrototype({ data, App }).`)
  }
  const { bridge } = createFakeBridge(prototype, query.get('data') ?? 'default')
  Object.defineProperty(window, 'aether', { value: bridge, configurable: false, writable: false })
  document.documentElement.dataset.platform = bridge.platform
  document.documentElement.dataset.prototype = milestone
  const root = document.getElementById('root') ?? fail('The page has no root element.')
  createRoot(root).render(
    <StrictMode>
      <prototype.App />
    </StrictMode>
  )
  document.body.dataset.prototypeReady = 'true'
}

void start()
