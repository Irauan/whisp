// acceptance:packet builds one file for the user's acceptance (ACC-1): check verdicts,
// regressions, deviations, open items, advisor decisions and loop counts.
//
//   acceptance:packet <milestone folder> [--root <folder>]
//
// It reads validation.md, decisions-to-review.md and ledger.jsonl, and writes acceptance.md.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadProcess, repoRoot } from './lib.mjs'
import { loopStatus, readLedger } from './ledger.mjs'
import { isMain, options, sections, table } from './md.mjs'

export function buildPacket({ id, validation, decisions, ledger, graph }) {
  const v = sections(validation)
  const rows = table(v.get('Checks') ?? '')
  const tally = (re) => rows.filter((r) => re.test(r.Verdict ?? '')).length
  const loops = loopStatus(graph, ledger)
  const runs = ledger.filter((e) => e.kind !== 'resume').length
  const decisionCount = (decisions.match(/^## #/gm) ?? []).length
  const out = [
    `# ${id}: acceptance packet`,
    '',
    'Written by `acceptance:packet`. The user accepts, accepts with deviations, or rejects (ACC-2).',
    '',
    '## Summary',
    '',
    `- Checks: ${tally(/^pass/i)} pass, ${tally(/^partial/i)} partial, ${tally(/^fail/i)} fail, of ${rows.length}.`,
    `- Agent runs in the ledger: ${runs}.`,
    `- Loops that reached a cap: ${loops.filter((l) => l.atCap).length}. Resumes: ${loops.reduce((t, l) => t + l.resumes, 0)}.`,
    `- Advisor decisions to review: ${decisionCount}.`,
    '',
    '## Checks that are not Pass',
    '',
    ...(rows.filter((r) => !/^pass/i.test(r.Verdict ?? '')).map((r) => `- ${r.Check}: ${r.Verdict}. ${r.Evidence}`)),
    ...(rows.every((r) => /^pass/i.test(r.Verdict ?? '')) ? ['None.'] : []),
    '',
    '## Regressions',
    '',
    v.get('Regressions') || 'None.',
    '',
    '## Deviations',
    '',
    v.get('Deviations') || 'None.',
    '',
    '## Open for the user',
    '',
    v.get('Open for the user') || 'None.',
    '',
    '## Loops',
    '',
    ...(loops.length ? loops.map((l) => `- Loop ${l.loop}, story ${l.story}: ${l.iterations} of ${l.cap}${l.resumes ? `, resumed ${l.resumes}` : ''}`) : ['No loop iterations.']),
    '',
    '## Advisor decisions',
    '',
    decisionCount ? 'See `decisions-to-review.md`.' : 'None collected. Run `decisions:collect`.'
  ]
  return `${out.join('\n')}\n`
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const dir = o._[0]
  if (!dir || !existsSync(join(dir, 'validation.md'))) {
    console.error('acceptance:packet: a milestone folder with validation.md is required')
    return 1
  }
  const read = (f) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : '')
  const id = dir.replaceAll('\\', '/').replace(/\/$/, '').split('/').pop()
  const text = buildPacket({ id, validation: read('validation.md'), decisions: read('decisions-to-review.md'), ledger: readLedger(join(dir, 'ledger.jsonl')), graph: loadProcess(root) })
  writeFileSync(join(dir, 'acceptance.md'), text)
  console.log(`acceptance:packet: wrote ${join(dir, 'acceptance.md')}`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
