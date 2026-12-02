// Small helpers for the process scripts: Markdown sections and tables, and process runners.
import { spawnSync } from 'node:child_process'

/** Level-2 sections of a Markdown text: Map of heading -> body. Text before the first heading is ''. */
export function sections(text) {
  const out = new Map()
  let name = ''
  let body = []
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const m = /^## (.+?)\s*$/.exec(line)
    if (m) {
      out.set(name, body.join('\n').trim())
      name = m[1]
      body = []
    } else body.push(line)
  }
  out.set(name, body.join('\n').trim())
  return out
}

/** Headings of a level (2 by default), in order. */
export const headings = (text, level = 2) =>
  [...text.replace(/\r\n/g, '\n').matchAll(new RegExp(`^${'#'.repeat(level)} (.+?)\\s*$`, 'gm'))].map((m) => m[1])

/** The first Markdown table of a text, as rows keyed by header. */
export function table(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim().startsWith('|'))
  if (lines.length < 2) return []
  const cells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
  const head = cells(lines[0])
  return lines.slice(2).map((l) => Object.fromEntries(cells(l).map((c, i) => [head[i] ?? `col${i}`, c])))
}

/** Bullet items of a text ("- x" or "1. x"), without the marker. */
export const bullets = (text) =>
  [...text.replace(/\r\n/g, '\n').matchAll(/^\s*(?:[-*]|\d+\.)\s+(.+)$/gm)].map((m) => m[1].trim())

/** A section is empty when it has no text, or only a placeholder line. */
export const isEmpty = (body) => !body || /^\s*$/.test(body)

/** Runs a command. Returns { status, stdout, stderr }. Never throws. */
export function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', shell: process.platform === 'win32' && cmd === 'npm', ...opts })
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error) : '') }
}

/** git and gh with a working folder. */
export const git = (args, cwd) => run('git', args, { cwd })
export const gh = (args, cwd) => run('gh', args, { cwd })

/** Option parser: --key value and --flag. Positional arguments go to `_`. */
export function options(argv) {
  const o = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const next = argv[i + 1]
      o[a.slice(2)] = next === undefined || next.startsWith('--') ? true : (i++, next)
    } else o._.push(a)
  }
  return o
}

/** True when this module is the script that node started. */
export const isMain = (url) =>
  Boolean(process.argv[1]) && url.replaceAll('\\', '/').endsWith(process.argv[1].replaceAll('\\', '/').split('/').pop())
