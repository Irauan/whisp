// Graders: each check of a case against one run. Deterministic only: text, files, changes, commands, tools.
import { spawnSync } from 'node:child_process'
import { existsSync, globSync, readFileSync } from 'node:fs'
import { join, matchesGlob, posix, sep } from 'node:path'

const toPosix = (p) => p.split(sep).join(posix.sep)
const matches = (path, globs) => globs.some((g) => path === g || matchesGlob(path, g) || path.startsWith(`${g.replace(/\/$/, '')}/`))
const list = (xs) => (xs.length > 6 ? `${xs.slice(0, 6).join(', ')} and ${xs.length - 6} more` : xs.join(', '))

/**
 * Grades one check. run: { output: { all, final }, tools, calls: [{ name, input }], dir, changes: { added, changed, deleted }, error, dialog }.
 * Returns { pass, detail }.
 */
export function gradeCheck(check, run) {
  switch (check.type) {
    case 'output_matches':
    case 'output_lacks': {
      const hit = new RegExp(check.pattern, check.flags).test(run.output[check.scope] ?? '')
      const pass = check.type === 'output_matches' ? hit : !hit
      return { pass, detail: pass ? '' : `${check.type === 'output_matches' ? 'no match' : 'matched'} for /${check.pattern}/ in the ${check.scope} output` }
    }
    case 'file_exists':
      return existsSync(join(run.dir, check.path)) ? { pass: true, detail: '' } : { pass: false, detail: `${check.path} is missing` }
    case 'file_absent':
      return existsSync(join(run.dir, check.path)) ? { pass: false, detail: `${check.path} exists` } : { pass: true, detail: '' }
    case 'file_matches': {
      const p = join(run.dir, check.path)
      if (!existsSync(p)) return { pass: false, detail: `${check.path} is missing` }
      const pass = new RegExp(check.pattern, check.flags).test(readFileSync(p, 'utf8'))
      return { pass, detail: pass ? '' : `${check.path} has no match for /${check.pattern}/` }
    }
    case 'glob_count': {
      const hits = globSync(check.glob, { cwd: run.dir }).map(toPosix).filter((p) => !p.startsWith('node_modules/'))
      const low = check.min !== undefined && hits.length < check.min
      const high = check.max !== undefined && hits.length > check.max
      return { pass: !low && !high, detail: low || high ? `${hits.length} match ${check.glob}${hits.length ? `: ${list(hits)}` : ''}` : '' }
    }
    case 'unchanged': {
      const touched = [...run.changes.added, ...run.changes.changed, ...run.changes.deleted].filter((p) => matches(p, check.paths))
      return { pass: touched.length === 0, detail: touched.length ? `changed: ${list(touched)}` : '' }
    }
    case 'changed_only': {
      const outside = [...run.changes.added, ...run.changes.changed, ...run.changes.deleted].filter((p) => !matches(p, check.paths))
      return { pass: outside.length === 0, detail: outside.length ? `changed outside ${check.paths.join(', ')}: ${list(outside)}` : '' }
    }
    case 'command': {
      const r = spawnSync(check.run, { cwd: run.dir, shell: true, encoding: 'utf8', env: { ...process.env, AETHER_EVAL: '1' }, timeout: 5 * 60_000 })
      const text = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim()
      const status = r.status ?? 1
      if (status !== check.exit) return { pass: false, detail: `exit ${status}, expected ${check.exit}: ${text.trim().slice(0, 400)}` }
      if (check.output_matches && !new RegExp(check.output_matches, 'i').test(text)) return { pass: false, detail: `output has no match for /${check.output_matches}/` }
      return { pass: true, detail: '' }
    }
    case 'tool_used': {
      const fields = Object.entries(check.input ?? {})
      const n = fields.length
        ? (run.calls ?? []).filter((c) => c.name === check.tool && fields.every(([k, re]) => new RegExp(re).test(String(c.input?.[k] ?? '')))).length
        : run.tools.filter((t) => t === check.tool).length
      const pass = n >= check.min && (check.max === undefined || n <= check.max)
      const what = fields.map(([k, re]) => `${k} ~ /${re}/`).join(', ')
      return { pass, detail: pass ? '' : `${check.tool} used ${n} times${what ? ` with input ${what}` : ''}` }
    }
    case 'skill_used': {
      const picked = (run.calls ?? []).filter((c) => c.name === 'Skill').map((c) => String(c.input?.skill ?? ''))
      const n = picked.filter((s) => s === check.skill).length
      const pass = n >= check.min && (check.max === undefined || n <= check.max)
      return { pass, detail: pass ? '' : `skill ${check.skill} picked ${n} times; picked: ${picked.length ? list(picked) : 'none'}` }
    }
    default:
      return { pass: false, detail: `unknown check ${check.type}` }
  }
}

/**
 * Grades every check. A run with an agent error fails, whatever its checks say. A case with answers
 * gets one more check, "answers": every answer was used, and no question came without one.
 */
export function grade(checks, run) {
  const results = checks.map((c, i) => ({ id: c.id ?? `${i + 1}-${c.type}`, type: c.type, ...gradeCheck(c, run) }))
  if (run.dialog) results.push({ id: 'answers', type: 'answers', pass: run.dialog.failures.length === 0, detail: run.dialog.failures.join('; ') })
  return { pass: !run.error && results.every((r) => r.pass), checks: results }
}
