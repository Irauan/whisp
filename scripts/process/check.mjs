// process:check validates docs/process/process.json, its files, and the instruction and
// learning budgets. Usage: npm run process:check [-- --root <folder>]
import { checkProcess, repoRoot } from './lib.mjs'
import { stale } from './render.mjs'
import { checkBacklog, readBacklog } from './backlog.mjs'

const at = process.argv.indexOf('--root')
const root = at > 0 ? process.argv[at + 1] : repoRoot()
const { errors, report } = checkProcess(root)
if (errors.length === 0) for (const f of stale(root)) errors.push(`${f}: the contract block is out of date. Run npm run process:render`)
for (const e of checkBacklog(readBacklog(root))) errors.push(`backlog: ${e}`)
for (const line of report) console.log(line)
if (errors.length) {
  for (const e of errors) console.error(`process: ${e}`)
  process.exit(1)
}
console.log('process: passed')
