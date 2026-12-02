// Tests of the prototype tooling (ADR 0019): the reducer, the comparison, proto:snapshot and
// proto:compare with a fake scenario runner, the dev-only route on the dev server, and the
// production build without the route. No test launches Electron: `npm run proto:selftest` runs the
// fixture scenarios on the fixture prototype and on the built app.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error: plain ES modules without types
import { keepAttribute, reduceHtml, snapshotBody, snapshotFile } from '../../scripts/proto/reduce.mjs'
// @ts-expect-error
import { compareStates, firstDifference, readStates } from '../../scripts/proto/states.mjs'
// @ts-expect-error
import { main as snapshot } from '../../scripts/proto/snapshot.mjs'
// @ts-expect-error
import { main as compare } from '../../scripts/proto/compare.mjs'
// @ts-expect-error
import { listPrototypes, PROTOTYPE_PATH, prototypes, virtualModule } from '../../scripts/proto/plugin.mjs'
// @ts-expect-error
import { startPrototypeServer } from '../../scripts/proto/server.mjs'
// @ts-expect-error
import { mockupText, SCREEN_FILE, lintDesign } from '../../scripts/process/design-lint.mjs'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const FIXTURE_PROTOTYPES = join(ROOT, 'tests/scenarios/fixtures/prototypes')
const FIXTURE_SCENARIOS = join(ROOT, 'tests/scenarios/fixtures/proto-fixture')

const temps: string[] = []
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'aether-proto-test-'))
  temps.push(dir)
  return dir
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})
const quiet = <T,>(run: () => T): T => {
  const { log, error } = console
  console.log = () => undefined
  console.error = () => undefined
  try {
    return run()
  } finally {
    console.log = log
    console.error = error
  }
}

describe('reduceHtml (ADR 0019 item 11)', () => {
  const page = `<html><head><title>Aether</title><style>.a{color:red}</style></head><body class="dark">
    <div id="root" class="app" style="color: red" data-reactroot="">
      <script>window.x = "<b>not text</b>"</script>
      <nav aria-label="Main" class="nav" id=":r1:">
        <button type="button" class="btn" aria-labelledby=":r2:" aria-pressed="true" data-testid="new-session" onclick="go()" disabled="">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M0 0h24v24"></path></svg><span class="label">New &amp; shiny</span>
        </button>
        <input placeholder="Search &quot;sessions&quot;" value="Fake &lt;x&gt;" tabindex="0">
        <img alt="Fake avatar" src="data:image/png;base64,AAAA">
      </nav>
      <p title="Hint">Line one
         and <em>two</em>.</p>
      <div data-placeholder="">Sample text</div>
      <dialog open="" role="dialog" aria-modal="true" data-state="open" class="x"><h2>Search</h2></dialog>
    </div></body></html>`

  it('keeps structure, text, labels, roles, states and test ids, and drops the rest', () => {
    expect(reduceHtml(page)).toBe(
      [
        '<div>',
        '  <nav aria-label="Main">',
        '    <button aria-pressed="true" data-testid="new-session" disabled type="button">',
        '      <svg aria-hidden="true"></svg>',
        '      <span>New &amp; shiny</span>',
        '    </button>',
        '    <input placeholder="Search &quot;sessions&quot;" value="Fake &lt;x&gt;">',
        '    <img alt="Fake avatar">',
        '  </nav>',
        '  <p title="Hint">Line one and <em>two</em>.</p>',
        '  <div data-placeholder>Sample text</div>',
        '  <dialog aria-modal="true" data-state="open" open role="dialog">',
        '    <h2>Search</h2>',
        '  </dialog>',
        '</div>'
      ].join('\n')
    )
  })

  it('is deterministic and gives the same output for its own output', () => {
    const once = reduceHtml(page)
    expect(reduceHtml(page)).toBe(once)
    expect(reduceHtml(once)).toBe(once)
  })

  it('drops attributes that point at ids, and keeps the other aria attributes', () => {
    for (const name of ['aria-labelledby', 'aria-describedby', 'aria-controls', 'id', 'class', 'style', 'onclick', 'src', 'href'])
      expect(keepAttribute(name)).toBe(false)
    for (const name of ['aria-label', 'aria-expanded', 'role', 'title', 'placeholder', 'alt', 'data-testid', 'data-placeholder'])
      expect(keepAttribute(name)).toBe(true)
  })

  it('writes a file that design:lint reads as a screen, without the data-placeholder text', () => {
    const file = snapshotFile({ milestone: 'm9', scenario: 'a -- path', state: 'home-empty', html: page })
    expect(SCREEN_FILE.test('home-empty.snapshot.html')).toBe(true)
    const text = mockupText(file)
    expect(text).toContain('New & shiny')
    expect(text).toContain('Search "sessions"')
    expect(text).toContain('Fake <x>')
    expect(text).toContain('Fake avatar')
    expect(text).toContain('Line one and two.')
    expect(text).not.toContain('Sample text')
    expect(text).not.toContain('not text')
    expect(text).not.toContain('a -- path')
    expect(snapshotBody(file)).toBe(reduceHtml(page))
  })

  it('lets design:lint find each glossary term on a snapshot', () => {
    const file = snapshotFile({ milestone: 'm9', scenario: 's', state: 'home-empty', html: page })
    const design = [
      '# Feature', '', '## Screens', '', '- [home](mockups/home-empty.snapshot.html)', '',
      '## Glossary', '', '| Term | Meaning |', '|---|---|', '| New & shiny | a button |', '| Sample text | hidden |', '',
      '## Hidden behavior', '', '| Behavior | Recommendation | Your answer |', '|---|---|---|'
    ].join('\n')
    const stories = JSON.stringify({ stories: [{ id: 's1', title: 'One', checks: ['A1'], areas: ['x'], needs: [], priority: 1 }] })
    const { errors } = lintDesign({ stories, design, brief: '- A1: a check', mockups: new Map([['home-empty.snapshot.html', file]]) })
    const glossaryErrors = errors.filter((e: string) => e.startsWith('glossary term'))
    expect(glossaryErrors).toEqual(['glossary term "Sample text" is on no approved screen'])
  })
})

describe('compareStates (ADR 0019 item 12)', () => {
  const snapshots = new Map([['home-empty', '<p>a</p>'], ['home-full', '<p>b</p>']])

  it('passes when each state matches', () => {
    expect(compareStates(snapshots, new Map(snapshots))).toEqual({ errors: [], matched: ['home-empty', 'home-full'] })
  })

  it('names a state that differs, with the first different line', () => {
    const { errors } = compareStates(snapshots, new Map([['home-empty', '<p>a</p>'], ['home-full', '<p>c</p>']]))
    expect(errors).toEqual(['home-full: production differs from the snapshot, line 1: snapshot "<p>b</p>", production "<p>c</p>"'])
    expect(firstDifference('a\nb', 'a')).toBe('line 2: snapshot "b", production "(end)"')
  })

  it('names a snapshot that production does not reach, except in a partial run', () => {
    const production = new Map([['home-empty', '<p>a</p>']])
    expect(compareStates(snapshots, production).errors).toEqual(['home-full: production does not reach this state'])
    expect(compareStates(snapshots, production, { partial: true }).errors).toEqual([])
  })

  it('names a production state without a snapshot, also in a partial run', () => {
    const production = new Map([['home-new', '<p>a</p>']])
    expect(compareStates(snapshots, production, { partial: true }).errors).toEqual([
      'home-new: production reaches a state that has no snapshot'
    ])
  })
})

/** A repository root with a prototype and a scenario, and a fake runner that saves states. */
function fakeRepo() {
  const root = temp()
  mkdirSync(join(root, 'src/prototypes/m9'), { recursive: true })
  writeFileSync(join(root, 'src/prototypes/m9/index.tsx'), 'export default {}\n')
  mkdirSync(join(root, 'tests/scenarios/m9'), { recursive: true })
  writeFileSync(join(root, 'tests/scenarios/m9/home.scenario.ts'), '// a scenario\n')
  return root
}
const saving = (states: Record<string, string>, status = 0) => {
  const calls: { project: string; targets: string[]; env: Record<string, string> }[] = []
  const run = (r: { project: string; targets: string[]; env: Record<string, string> }) => {
    calls.push(r)
    for (const [state, html] of Object.entries(states))
      writeFileSync(join(r.env.PROTO_OUT ?? '', `${state}.snapshot.html`), snapshotFile({ milestone: 'm9', scenario: 's', state, html }))
    return status
  }
  return { run, calls }
}

describe('proto:snapshot', () => {
  it('saves each state in the mockups folder and removes a state that no scenario reaches', () => {
    const root = fakeRepo()
    const mockups = join(root, 'docs/milestones/m9/mockups')
    mkdirSync(mockups, { recursive: true })
    writeFileSync(join(mockups, 'home-old.snapshot.html'), 'old')
    writeFileSync(join(mockups, 'home.mockup.html'), 'a static mockup')
    const { run, calls } = saving({ 'home-empty': '<p>Empty</p>' })
    expect(quiet(() => snapshot(['m9', '--root', root], { run }))).toBe(0)
    expect(calls[0]?.project).toBe('prototype')
    expect(calls[0]?.env.PROTO_PROTOTYPES_DIR).toBe(join(root, 'src/prototypes'))
    expect(readdirSync(mockups).sort()).toEqual(['home-empty.snapshot.html', 'home.mockup.html'])
    expect(readStates(mockups).get('home-empty')).toBe('<p>Empty</p>')
  })

  it('keeps the approved snapshots when a scenario fails', () => {
    const root = fakeRepo()
    const mockups = join(root, 'docs/milestones/m9/mockups')
    mkdirSync(mockups, { recursive: true })
    writeFileSync(join(mockups, 'home-empty.snapshot.html'), 'approved')
    const { run } = saving({ 'home-empty': '<p>New</p>' }, 1)
    expect(quiet(() => snapshot(['m9', '--root', root], { run }))).toBe(1)
    expect(readFileSync(join(mockups, 'home-empty.snapshot.html'), 'utf8')).toBe('approved')
  })

  it('fails without a prototype, without scenarios, or when no state is saved', () => {
    const root = fakeRepo()
    const { run } = saving({})
    expect(quiet(() => snapshot(['m9', '--root', root], { run }))).toBe(1)
    expect(quiet(() => snapshot(['m8', '--root', root], { run }))).toBe(1)
    rmSync(join(root, 'tests/scenarios/m9'), { recursive: true })
    expect(quiet(() => snapshot(['m9', '--root', root], { run: saving({ 'home-empty': 'x' }).run }))).toBe(1)
    expect(quiet(() => snapshot([], { run }))).toBe(1)
  })
})

describe('proto:compare', () => {
  function withSnapshots() {
    const root = fakeRepo()
    const mockups = join(root, 'docs/milestones/m9/mockups')
    mkdirSync(mockups, { recursive: true })
    for (const [state, html] of [['home-empty', '<p>Empty</p>'], ['home-full', '<p>Full</p>']])
      writeFileSync(join(mockups, `${state}.snapshot.html`), snapshotFile({ milestone: 'm9', scenario: 'other title', state, html }))
    return root
  }
  const build = () => 0

  it('passes when production reaches each state with the same HTML, and builds first', () => {
    const root = withSnapshots()
    let built = 0
    const { run, calls } = saving({ 'home-empty': '<p>Empty</p>', 'home-full': '<p>Full</p>' })
    expect(quiet(() => compare(['m9', '--root', root], { run, build: () => ++built && 0 }))).toBe(0)
    expect(built).toBe(1)
    expect(calls[0]?.project).toBe('production')
    expect(calls[0]?.env.PROTO_OUT).toBe(join(root, 'test-results/proto-compare/m9'))
  })

  it('fails on a different state, a missing state, a failed scenario or a failed build', () => {
    const root = withSnapshots()
    expect(quiet(() => compare(['m9', '--root', root], { run: saving({ 'home-empty': '<p>Other</p>', 'home-full': '<p>Full</p>' }).run, build }))).toBe(1)
    expect(quiet(() => compare(['m9', '--root', root], { run: saving({ 'home-empty': '<p>Empty</p>' }).run, build }))).toBe(1)
    expect(quiet(() => compare(['m9', '--root', root], { run: saving({ 'home-empty': '<p>Empty</p>', 'home-full': '<p>Full</p>' }, 1).run, build }))).toBe(1)
    expect(quiet(() => compare(['m9', '--root', root], { run: saving({}).run, build: () => 1 }))).toBe(1)
  })

  it('checks only the states that the named scenarios reach, and skips the build with --no-build', () => {
    const root = withSnapshots()
    const { run, calls } = saving({ 'home-empty': '<p>Empty</p>' })
    const args = ['m9', 'tests/scenarios/m9/home.scenario.ts', '--root', root, '--no-build']
    expect(quiet(() => compare(args, { run, build: () => 1 }))).toBe(0)
    expect(calls[0]?.targets).toEqual([join(root, 'tests/scenarios/m9/home.scenario.ts')])
  })

  it('fails without snapshots or with a scenario file that does not exist', () => {
    const root = fakeRepo()
    expect(quiet(() => compare(['m9', '--root', root], { run: saving({}).run, build }))).toBe(1)
    const other = withSnapshots()
    expect(quiet(() => compare(['m9', 'tests/scenarios/m9/none.scenario.ts', '--root', other], { run: saving({}).run, build }))).toBe(1)
  })
})

describe('the dev-only route (ADR 0019 item 3)', () => {
  it('applies only to the dev server and lists each prototype folder with an entry file', () => {
    expect(prototypes({ dir: FIXTURE_PROTOTYPES }).apply).toBe('serve')
    expect(listPrototypes(FIXTURE_PROTOTYPES).map((p: { id: string }) => p.id)).toEqual(['proto-fixture'])
    expect(virtualModule(FIXTURE_PROTOTYPES)).toMatch(/"proto-fixture": \(\) => import\("\/@fs\/.*proto-fixture\/index\.tsx"\)/)
    expect(listPrototypes(join(ROOT, 'no-such-folder'))).toEqual([])
  })

  describe('on the dev server', () => {
    let server: { url: (m: string, d?: string) => string; close: () => Promise<void> }
    beforeAll(async () => {
      server = await startPrototypeServer({ root: ROOT, prototypesDir: FIXTURE_PROTOTYPES })
    }, 60_000)
    afterAll(() => server?.close())

    it('serves the page, the host and the loaders of the prototypes', async () => {
      const url = new URL(server.url('proto-fixture', 'default'))
      expect(url.pathname).toBe(PROTOTYPE_PATH)
      expect(url.searchParams.get('milestone')).toBe('proto-fixture')
      const page = await (await fetch(url)).text()
      expect(page).toContain('src="/src/dev/host.tsx"')
      const host = await (await fetch(new URL('/src/dev/host.tsx', url))).text()
      expect(host).toContain('A real bridge is present')
      const loaders = await (await fetch(new URL('/@id/__x00__virtual:aether-prototypes', url))).text()
      expect(loaders).toContain('proto-fixture')
    })
  })

  it('is absent from a production build', () => {
    const out = temp()
    const cli = join(ROOT, 'node_modules/electron-vite/bin/electron-vite.js')
    const run = spawnSync(process.execPath, [cli, 'build', '--outDir', out, '--logLevel', 'error'], { cwd: ROOT, encoding: 'utf8' })
    expect(run.status, `${run.stdout}${run.stderr}`).toBe(0)
    expect(existsSync(join(out, 'renderer/index.html'))).toBe(true)
    const files = readdirSync(out, { recursive: true }).map(String).filter((f) => /\.(js|cjs|html|css)$/.test(f))
    const text = files.map((f) => readFileSync(join(out, f), 'utf8')).join('\n')
    for (const marker of [PROTOTYPE_PATH, 'aether-prototypes', 'A real bridge is present', 'answers no contract', 'src/prototypes'])
      expect(text, `the build holds "${marker}"`).not.toContain(marker)
  }, 120_000)
})

describe('the fixtures of the self-test', () => {
  it('have a prototype and scenarios that save states', () => {
    expect(existsSync(join(FIXTURE_PROTOTYPES, 'proto-fixture/index.tsx'))).toBe(true)
    const scenarios = readdirSync(FIXTURE_SCENARIOS).filter((f) => f.endsWith('.scenario.ts'))
    expect(scenarios.length).toBeGreaterThan(0)
    for (const f of scenarios) {
      const source = readFileSync(join(FIXTURE_SCENARIOS, f), 'utf8')
      expect(source).toContain('state(')
      expect(source, 'a scenario never imports a prototype').not.toMatch(/from '[^']*prototypes/)
    }
  })
})
