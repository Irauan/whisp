// process:check validates docs/process/process.json and its files. Sizes and rule hygiene are
// warnings: they report, the user decides (2.10). Usage: npm run process:check [-- --root <folder>]
import { checkProcess, repoRoot } from './lib.mjs'
import { stale } from './render.mjs'
import { checkBacklog, readBacklog } from './backlog.mjs'
import { MAP_OUT, renderMap } from './map.mjs'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const at = process.argv.indexOf('--root')
const root = at > 0 ? process.argv[at + 1] : repoRoot()
const { errors, warnings, report } = checkProcess(root)
if (errors.length === 0) for (const f of stale(root)) errors.push(`${f}: the contract block is out of date. Run npm run process:render`)
for (const e of checkBacklog(readBacklog(root))) errors.push(`backlog: ${e}`)
if (errors.length === 0) {
  const { html, errors: mapErrors } = renderMap(root)
  errors.push(...mapErrors)
  const out = join(root, MAP_OUT)
  const now = existsSync(out) ? readFileSync(out, 'utf8').replaceAll('\r\n', '\n') : ''
  if (!mapErrors.length && now !== html) errors.push(`${MAP_OUT} is out of date. Run npm run process:map`)
}
for (const line of report) console.log(line)
for (const w of warnings) console.log(`process: warning: ${w}`)
if (errors.length) {
  for (const e of errors) console.error(`process: ${e}`)
  process.exit(1)
}
console.log('process: passed')
