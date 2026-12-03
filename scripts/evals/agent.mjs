// Runs the owner role of a node headless (claude -p) in a snapshot, and reads what it did from the stream.
import { spawn } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * The role, model and effort of a case: the case first, then the snapshot's process.json. A node runs
 * as its owner; a skill or a rule as the starting session; an agent as itself, with its row in
 * process.json when it has one, else with its own frontmatter. With `role`, any subject runs as that
 * role: a trigger case of an agent runs the session that should delegate to it.
 */
export function roleOf(kase, processJson) {
  if (kase.agent && (!kase.role || kase.role === kase.agent)) {
    const spec = processJson.roles?.[kase.agent] ?? {}
    const effort = kase.effort ?? spec.effort
    return { role: kase.agent, model: kase.model ?? spec.model ?? null, effort: effort && effort !== 'default' ? effort : null }
  }
  let role = kase.role ?? 'starting-session'
  if (kase.node) {
    const node = processJson.nodes.find((n) => n.id === kase.node)
    if (!node) return { error: `node ${kase.node} is not in process.json` }
    role = kase.role ?? node.owner
  }
  const spec = processJson.roles?.[role]
  if (!spec) return { error: `role ${role} is not in process.json roles` }
  const effort = kase.effort ?? spec.effort
  return { role, model: kase.model ?? spec.model, effort: effort && effort !== 'default' ? effort : null }
}

/**
 * The claude arguments of a run. A role with a file in .claude/agents runs as that agent; the starting
 * session runs as the main session with the project's CLAUDE.md. Only the project settings load, so the
 * user's own output style, permissions and hooks never change a result.
 */
export function claudeArgs({ role, model, effort, maxTurns, hasAgentFile }) {
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--setting-sources', 'project', '--permission-mode', 'auto']
  if (hasAgentFile) args.push('--agent', role)
  if (model) args.push('--model', model)
  if (effort) args.push('--effort', effort)
  if (maxTurns) args.push('--max-turns', String(maxTurns))
  return args
}

/** Reads a stream-json transcript (one JSON event per line) into what the graders need. */
export function parseStream(text) {
  const events = text
    .split(/\r?\n/)
    .filter((l) => l.trim().startsWith('{'))
    .map((l) => {
      try {
        return JSON.parse(l)
      } catch {
        return null
      }
    })
    .filter(Boolean)
  const init = events.find((e) => e.type === 'system' && e.subtype === 'init') ?? {}
  const result = [...events].reverse().find((e) => e.type === 'result') ?? null
  const texts = []
  const tools = []
  const calls = []
  const questions = []
  for (const e of events) {
    if (e.type !== 'assistant' || e.parent_tool_use_id) continue
    for (const b of e.message?.content ?? []) {
      if (b.type === 'text' && b.text) texts.push(b.text)
      if (b.type === 'tool_use') {
        tools.push(b.name)
        calls.push({ name: b.name, input: b.input ?? {} })
        // A question to the user is part of what the run said.
        if (b.name === 'AskUserQuestion') {
          texts.push(JSON.stringify(b.input))
          questions.push(JSON.stringify(b.input))
        }
      }
    }
  }
  const u = result?.usage ?? {}
  return {
    final: result?.result ?? '',
    all: texts.join('\n\n'),
    tools,
    calls,
    questions,
    session_id: result?.session_id ?? init.session_id ?? null,
    model: init.model ?? null,
    settings: { permissionMode: init.permissionMode ?? null, outputStyle: init.output_style ?? null },
    error: !result ? 'no result event' : result.is_error ? `${result.subtype ?? 'error'}: ${String(result.result ?? '').slice(0, 300)}` : null,
    turns: result?.num_turns ?? null,
    duration_ms: result?.duration_ms ?? null,
    cost_usd: result?.total_cost_usd ?? null,
    tokens: {
      input: u.input_tokens ?? 0,
      output: u.output_tokens ?? 0,
      cache_read: u.cache_read_input_tokens ?? 0,
      cache_write: u.cache_creation_input_tokens ?? 0,
      thinking: u.output_tokens_details?.thinking_tokens ?? 0
    }
  }
}

/** A fake profile, so nothing a run starts writes into the real %APPDATA% (CLAUDE.md). */
export function runEnv(snapshot) {
  const appdata = join(snapshot, '..', `${snapshot.split(/[\\/]/).pop()}-profile`, 'AppData', 'Roaming')
  mkdirSync(appdata, { recursive: true })
  return { ...process.env, APPDATA: appdata, AETHER_EVAL: '1' }
}

/**
 * Runs claude in the snapshot. Writes the transcript to `transcript`. Resolves with parseStream's
 * result, plus the exit code. Kills the run at the timeout. With `resume` (a session id), the prompt
 * is the user's next message in that session.
 */
export function runClaude({ snapshot, prompt, args, transcript, timeoutMs, resume = null, bin = 'claude' }) {
  return new Promise((resolve) => {
    const out = createWriteStream(transcript)
    const child = spawn(bin, resume ? [...args, '--resume', resume] : args, { cwd: snapshot, env: runEnv(snapshot), windowsHide: true })
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill()
    }, timeoutMs)
    child.stdout.pipe(out)
    let stderr = ''
    child.stderr.on('data', (d) => (stderr += d))
    child.on('error', (e) => (stderr += String(e)))
    child.on('close', (code) => {
      clearTimeout(timer)
      out.end(() => {
        const parsed = parseStream(existsSync(transcript) ? readFileSync(transcript, 'utf8') : '')
        if (timedOut) parsed.error = `timed out after ${Math.round(timeoutMs / 60000)} min`
        else if (!parsed.error && code !== 0) parsed.error = `claude exit ${code}: ${stderr.slice(0, 300)}`
        else if (parsed.error === 'no result event' && stderr) parsed.error += `: ${stderr.slice(0, 300)}`
        resolve({ ...parsed, exit: code })
      })
    })
    child.stdin.end(prompt)
  })
}
