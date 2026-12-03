// The acceptance evidence. Decision 0017: CI does not run the acceptance tests. One local run
// writes evidence, and the CI job `acceptance` checks it.
//
// Record (from scripts/acceptance-scope.mjs): the run writes `tests/evidence/<branch>.json` for a
// story, or `tests/evidence/full.json` for the full suite. `--sign` signs the full run with the
// user's SSH key (`full.json.sig`). 1Password asks the user to approve the signature.
//
// Check (`node scripts/acceptance-evidence.mjs check ...`, the CI job):
// - the fingerprint of the code matches the evidence, so the evidence is for this code;
// - the scope of the evidence is the scope that CI computes;
// - the tests of the evidence are exactly the tests that `playwright test --list` finds;
// - every test passed on the first try;
// - on a PR to `main`, the full run has a valid signature of a key in `.github/allowed_signers`.
//
// The fingerprint covers every file in git except `docs/**` and `tests/evidence/**`. It uses the
// git blob IDs, so line endings of the working copy do not change it.
//
// The app fingerprint (record 0020) also leaves out what neither the app nor the acceptance tests
// read: the instructions (`.claude/`, `CLAUDE.md`, `README.md`), the evals and the process tooling
// with their tests, and the npm scripts of package.json that only run that tooling. The evidence holds when either fingerprint matches. Evidence from before record
// 0020 has no app fingerprint, so only the full one counts for it.
//
// The CI job runs the copy of this file from the base branch. So it imports Node modules only.
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const EVIDENCE_DIR = 'tests/evidence'
export const FULL_FILE = `${EVIDENCE_DIR}/full.json`
export const NAMESPACE = 'aether-regression'
const EXCLUDED = ['docs/', `${EVIDENCE_DIR}/`]
/** Record 0020: paths that neither the app nor the acceptance tests read. Root-level paths only. */
export const APP_EXCLUDED = [...EXCLUDED, '.claude/', 'evals/', 'scripts/evals/', 'scripts/process/', 'tests/evals/', 'tests/process/', 'CLAUDE.md', 'README.md']
const HERE = dirname(fileURLToPath(import.meta.url))

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
}

/** True for a path that the fingerprint leaves out. */
export function isExcluded(path) {
  return EXCLUDED.some((prefix) => path.startsWith(prefix))
}

/** Record 0020: an npm script that only runs one file of the excluded tooling, with plain arguments. */
const TOOLING_SCRIPT = /^node scripts\/(evals|process)\/[^\s&|;<>`$()]+( [^&|;<>`$()]*)?$/

/**
 * The package.json of a blob, without the npm scripts that only run excluded tooling: they cannot
 * change the app. Every other field and script counts. A file that does not parse counts as it is.
 */
function appPackageEntry(entry, cwd) {
  const blob = entry.split('\t')[0].split(' ')[2]
  try {
    const pkg = JSON.parse(git(['cat-file', 'blob', blob], cwd))
    const scripts = Object.fromEntries(Object.entries(pkg.scripts ?? {}).filter(([, run]) => !TOOLING_SCRIPT.test(String(run))))
    return `package.json ${createHash('sha256').update(JSON.stringify({ ...pkg, scripts })).digest('hex')}`
  } catch {
    return entry
  }
}

/** The SHA-256 of the git tree of `rev`, without the paths that start with one of `excluded`. */
function treeHash(rev, cwd, excluded, app = false) {
  const entries = git(['ls-tree', '-r', '--full-tree', '-z', rev], cwd)
    .split('\0')
    .filter(Boolean)
    .filter((entry) => {
      const path = entry.slice(entry.indexOf('\t') + 1)
      return !excluded.some((prefix) => path === prefix || path.startsWith(prefix))
    })
    .map((entry) => (app && entry.endsWith('\tpackage.json') ? appPackageEntry(entry, cwd) : entry))
  return createHash('sha256').update(entries.join('\n')).digest('hex')
}

/** The SHA-256 of the git tree of `rev`, without the excluded paths. */
export function fingerprint(rev = 'HEAD', cwd = process.cwd()) {
  return treeHash(rev, cwd, EXCLUDED)
}

/** Record 0020: the fingerprint of what the app and the acceptance tests read. */
export function appFingerprint(rev = 'HEAD', cwd = process.cwd()) {
  return treeHash(rev, cwd, APP_EXCLUDED, true)
}

/** The changed and untracked paths of the working copy, without the excluded paths. */
export function dirtyPaths(cwd = process.cwd()) {
  const entries = git(['status', '--porcelain=v1', '-z', '--untracked-files=all'], cwd).split('\0')
  const paths = []
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]
    if (!entry) continue
    paths.push(entry.slice(3))
    // A rename or a copy has its old path in the next entry.
    if (entry[0] === 'R' || entry[0] === 'C') i++
  }
  return paths.filter((path) => !isExcluded(path))
}

/** The evidence file of a scope. */
export function evidencePath(scope, branch) {
  if (scope.all) return FULL_FILE
  return `${EVIDENCE_DIR}/${(branch || 'detached').replace(/[^A-Za-z0-9._-]+/g, '-')}.json`
}

const sameFolders = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())

/**
 * Compares evidence with what CI expects. Returns the problems; none means the evidence holds.
 * @param {{ evidence: any, fingerprint: string, appFingerprint?: string, scope: { all: boolean, folders: string[] }, expectedIds: string[] }} input
 */
export function compare({ evidence, fingerprint: expected, appFingerprint: expectedApp, scope, expectedIds }) {
  if (!evidence) return ['There is no evidence file. Run the acceptance tests and commit the evidence.']
  if (evidence.version !== 1) return [`The evidence has version ${evidence.version}. This check reads version 1.`]
  const problems = []
  const sameApp = Boolean(evidence.app_fingerprint) && evidence.app_fingerprint === expectedApp
  if (evidence.fingerprint !== expected && !sameApp) {
    problems.push('The evidence is for other code. Run the tests again after the last change and commit the new evidence.')
  }
  if (Boolean(evidence.scope?.all) !== scope.all || !sameFolders(evidence.scope?.folders ?? [], scope.folders)) {
    problems.push(
      `The evidence covers ${JSON.stringify(evidence.scope)}, but CI expects ${JSON.stringify(scope)}.`
    )
  }
  const tests = Array.isArray(evidence.tests) ? evidence.tests : []
  const seen = new Set()
  for (const test of tests) {
    if (seen.has(test.id)) problems.push(`The evidence lists "${test.id}" twice.`)
    seen.add(test.id)
  }
  const wanted = new Set(expectedIds)
  for (const id of wanted) if (!seen.has(id)) problems.push(`The evidence misses "${id}".`)
  for (const id of seen) if (!wanted.has(id)) problems.push(`The evidence has "${id}", which is not in the scope.`)
  for (const test of tests) {
    if (test.outcome !== 'expected' || test.status !== 'passed') {
      problems.push(`"${test.id}" did not pass (${test.status}, ${test.outcome}).`)
    } else if (test.retries !== 0) {
      problems.push(`"${test.id}" passed only after ${test.retries} retries.`)
    }
  }
  return problems
}

/** Runs `playwright test` with the evidence reporter and returns the status and the tests. */
export function runPlaywright({ folders, list = false, reporter = join(HERE, 'evidence-reporter.mjs'), cwd = process.cwd() }) {
  const out = join(mkdtempSync(join(tmpdir(), 'aether-evidence-')), 'tests.json')
  const reporters = list ? reporter : `list,${reporter}`
  const args = ['playwright', 'test', ...(list ? ['--list'] : []), `"--reporter=${reporters}"`, ...folders]
  const result = spawnSync('npx', args, {
    cwd,
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, AETHER_EVIDENCE_OUT: out }
  })
  const tests = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')).tests : []
  rmSync(dirname(out), { recursive: true, force: true })
  return { status: result.status ?? 1, tests }
}

function playwrightVersion(cwd) {
  try {
    return JSON.parse(readFileSync(join(cwd, 'node_modules/@playwright/test/package.json'), 'utf8')).version
  } catch {
    return 'unknown'
  }
}

/** Signs `file` with the SSH signing key of git. The program writes `<file>.sig`. */
export function sign(file, cwd = process.cwd()) {
  const config = (key) => spawnSync('git', ['config', '--get', key], { cwd, encoding: 'utf8' }).stdout.trim()
  const program = config('gpg.ssh.program') || 'ssh-keygen'
  let key = config('user.signingkey')
  if (!key) throw new Error('acceptance-evidence: git has no user.signingkey, so the run cannot be signed.')
  let keyDir
  if (key.startsWith('key::') || key.startsWith('ssh-')) {
    keyDir = mkdtempSync(join(tmpdir(), 'aether-key-'))
    const keyFile = join(keyDir, 'signing.pub')
    writeFileSync(keyFile, `${key.replace(/^key::/, '')}\n`)
    key = keyFile
  }
  // ssh-keygen writes `full.json.sig`. 1Password (op-ssh-sign) replaces the extension: `full.sig`.
  const otherName = file.replace(/\.json$/, '.sig')
  rmSync(`${file}.sig`, { force: true })
  rmSync(otherName, { force: true })
  const result = spawnSync(program, ['-Y', 'sign', '-n', NAMESPACE, '-f', key, file], { cwd, stdio: 'inherit' })
  if (keyDir) rmSync(keyDir, { recursive: true, force: true })
  if (!existsSync(`${file}.sig`) && existsSync(otherName)) renameSync(otherName, `${file}.sig`)
  if (result.status !== 0 || !existsSync(`${file}.sig`)) {
    throw new Error(`acceptance-evidence: ${program} did not sign ${file}.`)
  }
}

/** Checks the signature of `file` against an allowed signers file. Returns the problems. */
export function verify(file, signers) {
  const signature = `${file}.sig`
  if (!existsSync(signature)) return [`${signature} is missing. A full run for main must be signed (--sign).`]
  if (!existsSync(signers)) return [`${signers} is missing, so no signature can be checked.`]
  const found = spawnSync('ssh-keygen', ['-Y', 'find-principals', '-s', signature, '-f', signers], { encoding: 'utf8' })
  const principals = found.status === 0 ? found.stdout.split('\n').map((line) => line.trim()).filter(Boolean) : []
  if (principals.length === 0) return [`No key in ${signers} made the signature ${signature}.`]
  for (const principal of principals) {
    const checked = spawnSync(
      'ssh-keygen',
      ['-Y', 'verify', '-f', signers, '-I', principal, '-n', NAMESPACE, '-s', signature],
      { input: readFileSync(file), encoding: 'utf8' }
    )
    if (checked.status === 0) return []
  }
  return [`The signature ${signature} does not match ${file}.`]
}

/** Why a run cannot write evidence, or undefined when it can. */
function noEvidenceReason({ scope, branch, write, cwd }) {
  if (!write) return 'this run has no fixed scope (no --base and no --all)'
  if (!scope.all && (!branch || branch === 'HEAD')) return 'the working copy has no branch'
  const dirty = dirtyPaths(cwd)
  if (dirty.length > 0) return `the working copy has changes (${dirty.slice(0, 5).join(', ')}). Commit first`
  return undefined
}

/**
 * Runs the tests of a scope and writes the evidence. Returns the exit status of Playwright.
 * `write: false` runs the tests and writes no evidence. `runner` replaces Playwright in tests.
 * @param {{ scope: { all: boolean, folders: string[] }, branch: string, sign?: boolean, write?: boolean, cwd?: string, runner?: typeof runPlaywright }} input
 */
export function record({ scope, branch, sign: signRun = false, write = true, cwd = process.cwd(), runner = runPlaywright }) {
  const why = noEvidenceReason({ scope, branch, write, cwd })
  if (why) {
    console.warn(`acceptance-evidence: ${why}, so no evidence is written.`)
    return runner({ folders: scope.folders, cwd }).status
  }
  const before = fingerprint('HEAD', cwd)
  const app = appFingerprint('HEAD', cwd)
  const commit = git(['rev-parse', 'HEAD'], cwd).trim()
  const startedAt = new Date().toISOString()
  const { status, tests } = runner({ folders: scope.folders, cwd })
  if (fingerprint('HEAD', cwd) !== before || dirtyPaths(cwd).length > 0) {
    console.warn('acceptance-evidence: the code changed during the run, so no evidence is written.')
    return status === 0 ? 1 : status
  }
  const evidence = {
    version: 1,
    fingerprint: before,
    app_fingerprint: app,
    commit,
    branch,
    scope: { all: scope.all, folders: [...scope.folders].sort() },
    startedAt,
    endedAt: new Date().toISOString(),
    node: process.version,
    playwright: playwrightVersion(cwd),
    os: `${process.platform} ${process.arch}`,
    tests
  }
  const file = resolve(cwd, evidencePath(scope, branch))
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(evidence, null, 2)}\n`)
  console.log(`acceptance-evidence: wrote ${evidencePath(scope, branch)} (${tests.length} tests). Commit it as the last commit.`)
  // A signature of an older run would no longer match.
  if (signRun) sign(file, cwd)
  else rmSync(`${file}.sig`, { force: true })
  return status
}

function parseArgs(argv) {
  const args = { full: false, base: undefined, branch: undefined, scopeScript: undefined, reporter: undefined, signers: undefined }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--full') args.full = true
    else if (arg === '--base') args.base = argv[++i]
    else if (arg === '--branch') args.branch = argv[++i]
    else if (arg === '--scope-script') args.scopeScript = argv[++i]
    else if (arg === '--reporter') args.reporter = argv[++i]
    else if (arg === '--signers') args.signers = argv[++i]
    else throw new Error(`acceptance-evidence: unknown argument ${arg}`)
  }
  return args
}

/** The CI check. Exits 1 with the problems. */
function check(args) {
  let scope = { all: true, folders: [] }
  if (!args.full) {
    const script = args.scopeScript ?? join(HERE, 'acceptance-scope.mjs')
    const output = execFileSync(process.execPath, [script, '--base', args.base, '--branch', args.branch ?? '', '--json'], {
      encoding: 'utf8'
    })
    scope = JSON.parse(output.trim().split('\n').at(-1))
  }
  if (!scope.all && scope.folders.length === 0) {
    console.log('acceptance-evidence: the change touches no acceptance scenario, so it needs no evidence.')
    return
  }
  const file = evidencePath(scope, args.branch)
  const evidence = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined
  const listed = runPlaywright({ folders: scope.folders, list: true, reporter: args.reporter })
  if (listed.status !== 0) {
    console.error('acceptance-evidence: `playwright test --list` failed, so the expected tests are not known.')
    process.exit(1)
  }
  const problems = compare({
    evidence,
    fingerprint: fingerprint('HEAD'),
    appFingerprint: appFingerprint('HEAD'),
    scope,
    expectedIds: listed.tests.map((test) => test.id)
  })
  if (args.full && evidence) problems.push(...verify(file, args.signers ?? '.github/allowed_signers'))
  if (problems.length > 0) {
    console.error(`acceptance-evidence: ${file} does not hold:`)
    for (const problem of problems) console.error(`- ${problem}`)
    process.exit(1)
  }
  console.log(`acceptance-evidence: ${file} holds for this code (${listed.tests.length} tests passed).`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...rest] = process.argv.slice(2)
  if (command !== 'check') {
    console.error('Usage: node scripts/acceptance-evidence.mjs check [--full] --base <ref> --branch <name> [--scope-script <path>] [--reporter <path>] [--signers <path>]')
    process.exit(2)
  }
  check(parseArgs(rest))
}
