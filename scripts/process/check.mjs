// process:check validates docs/process/process.json, its files, and the instruction and
// learning budgets. Usage: npm run process:check [-- --root <folder>]
import { checkProcess, repoRoot } from './lib.mjs'

const at = process.argv.indexOf('--root')
const root = at > 0 ? process.argv[at + 1] : repoRoot()
const { errors, report } = checkProcess(root)
for (const line of report) console.log(line)
if (errors.length) {
  for (const e of errors) console.error(`process: ${e}`)
  process.exit(1)
}
console.log('process: passed')
