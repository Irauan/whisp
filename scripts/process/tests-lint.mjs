// tests:lint checks that each acceptance test names a check of its milestone's brief (TEST-1).
//
//   tests:lint <milestone> [--root <folder>]
//
// It parses each spec under tests/acceptance/<milestone>/ with swc (a syntax tree, not a regex),
// finds each test(...) call with a literal title, and needs a brief check id in the title.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, relative } from 'node:path'
import { repoRoot } from './lib.mjs'
import { isMain, options, sections, table } from './md.mjs'

/** Titles of test(...) and test.<x>(...) calls with a literal first argument. */
export function testTitles(source, typescript = true) {
  const swc = createRequire(import.meta.url)('@swc/core')
  const tree = swc.parseSync(source, { syntax: typescript ? 'typescript' : 'ecmascript', target: 'es2023' })
  const titles = []
  const isTest = (c) =>
    (c?.type === 'Identifier' && ['test', 'it'].includes(c.value)) ||
    (c?.type === 'MemberExpression' && c.object?.type === 'Identifier' && ['test', 'it'].includes(c.object.value) && c.property?.value !== 'describe' && c.property?.value !== 'beforeEach' && c.property?.value !== 'afterEach' && c.property?.value !== 'beforeAll' && c.property?.value !== 'afterAll' && c.property?.value !== 'use' && c.property?.value !== 'extend' && c.property?.value !== 'step')
  const walk = (n) => {
    if (!n || typeof n !== 'object') return
    if (Array.isArray(n)) return n.forEach(walk)
    if (n.type === 'CallExpression' && isTest(n.callee)) {
      const a = n.arguments?.[0]?.expression
      if (a?.type === 'StringLiteral') titles.push(a.value)
      else if (a?.type === 'TemplateLiteral' && a.expressions.length === 0) titles.push(a.quasis.map((q) => q.cooked ?? q.raw).join(''))
    }
    for (const k of Object.keys(n)) if (k !== 'span') walk(n[k])
  }
  walk(tree.body)
  return titles
}

/** The titles that name no check id of the brief. */
export function untagged(titles, ids) {
  return titles.filter((t) => !ids.some((id) => new RegExp(`(^|[^A-Za-z0-9-])${id.replace(/[-]/g, '\\-')}([^0-9]|$)`).test(t)))
}

/** Rule ids that the story specs define, such as S8-1: an id at the start of a list item or a table cell. */
export function specIds(dir) {
  if (!existsSync(dir)) return []
  const ids = new Set()
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.md'))) {
    const text = readFileSync(join(dir, f), 'utf8')
    for (const m of text.matchAll(/(?:^\s*(?:[-*]|\d+\.)\s+\**|^\|\s*)([A-Z]{1,4}\d*-\d+[a-z]?)\b/gm)) ids.add(m[1])
  }
  return [...ids]
}

function specs(dir) {
  const out = []
  for (const e of readdirSync(dir)) {
    const p = join(dir, e)
    if (statSync(p).isDirectory()) out.push(...specs(p))
    else if (/\.spec\.(ts|mts|js|mjs)$/.test(e)) out.push(p)
  }
  return out
}

export function main(argv) {
  const o = options(argv)
  const root = typeof o.root === 'string' ? o.root : repoRoot()
  const id = o._[0]
  const brief = join(root, 'docs/milestones', id ?? '', 'brief.md')
  const dir = join(root, 'tests/acceptance', id ?? '')
  if (!id || !existsSync(brief) || !existsSync(dir)) {
    console.error('tests:lint: a milestone with a brief and acceptance tests is required')
    return 1
  }
  const ids = [...table(sections(readFileSync(brief, 'utf8')).get('Acceptance checks') ?? '').map((r) => r.ID).filter(Boolean), ...specIds(join(root, 'docs/milestones', id, 'stories'))]
  let bad = 0
  let count = 0
  for (const f of specs(dir)) {
    const titles = testTitles(readFileSync(f, 'utf8'), /\.m?ts$/.test(f))
    count += titles.length
    for (const t of untagged(titles, ids)) {
      console.error(`tests:lint: ${relative(root, f).replaceAll('\\', '/')}: "${t}" names no brief check`)
      bad++
    }
  }
  if (bad) return 1
  console.log(`tests:lint: passed, ${count} tests`)
  return 0
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)))
