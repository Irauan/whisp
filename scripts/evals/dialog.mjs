// The scripted user of a case: runs the agent turn by turn, and answers each question with the case's
// next answer, in the same session, until the run asks nothing more.
//
// A headless run cannot use AskUserQuestion (claude -p disables it), so a role asks in its final message.
// A turn's question is its AskUserQuestion attempts plus its final message.

const TOKENS = ['input', 'output', 'cache_read', 'cache_write', 'thinking']

/** The question text of one turn: what it tried to ask with AskUserQuestion, then its final message. */
export const questionOf = (turn) => [...(turn.questions ?? []), turn.final ?? ''].join('\n')

/**
 * Whether a turn ends on a question: it tried AskUserQuestion, or the last paragraph of its final
 * message has a "?". The second is a heuristic: a closing offer ("Want me to...?") counts as a question.
 */
export function endsOnQuestion(turn) {
  if (turn.questions?.length) return true
  const paragraphs = String(turn.final ?? '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
  return paragraphs.length > 0 && paragraphs.at(-1).includes('?')
}

/** One run record from the turns of a dialog: the text and tools of every turn, the usage summed. */
export function combine(turns) {
  const first = turns[0] ?? {}
  const last = turns.at(-1) ?? {}
  const sum = (k) => (turns.some((t) => typeof t[k] === 'number') ? turns.reduce((s, t) => s + (t[k] ?? 0), 0) : null)
  const tokens = Object.fromEntries(TOKENS.map((k) => [k, turns.reduce((s, t) => s + (t.tokens?.[k] ?? 0), 0)]))
  return {
    final: last.final ?? '',
    all: turns.map((t) => t.all ?? '').filter(Boolean).join('\n\n'),
    tools: turns.flatMap((t) => t.tools ?? []),
    model: first.model ?? null,
    settings: first.settings ?? null,
    error: turns.find((t) => t.error)?.error ?? null,
    turns: sum('turns'),
    duration_ms: sum('duration_ms'),
    cost_usd: sum('cost_usd'),
    tokens: turns.some((t) => t.tokens) ? tokens : null,
    exit: last.exit
  }
}

/** The transcript of turn `k` (1-based): the first keeps the run's name, the next get .t2, .t3... */
export const turnTranscript = (transcript, k) => (k === 1 ? transcript : transcript.replace(/\.jsonl$/, `.t${k}.jsonl`))

/**
 * Runs a case's dialog. Without answers it is one turn, as before. With answers, after each turn:
 * - the next answer's `when` matches the turn's question: resume the session with the answer;
 * - else, the turn ends on a question: fail "unexpected question", and stop;
 * - else the run is over. Answers left unused fail "expected question not asked".
 * An agent error stops the dialog; the run fails on the error alone. One timeout covers every turn.
 * Failures name turns and `when` patterns only, never the question text: it may hold local paths.
 * Returns combine(turns) plus `dialog`: { answered, failures } (null without answers).
 */
export async function converse({ agent, answers, prompt, transcript, timeoutMs, now = Date.now, ...rest }) {
  const deadline = now() + timeoutMs
  const turns = []
  const failures = []
  let next = 0
  let message = prompt
  let resume = null
  for (;;) {
    const remaining = deadline - now()
    if (turns.length && remaining <= 0) {
      turns.push({ error: `timed out after ${Math.round(timeoutMs / 60000)} min` })
      break
    }
    const turn = await agent({ ...rest, prompt: message, resume, transcript: turnTranscript(transcript, turns.length + 1), timeoutMs: remaining })
    turns.push(turn ?? {})
    if (!answers?.length || turn?.error) break
    const a = answers[next]
    if (a && new RegExp(a.when, 'i').test(questionOf(turn))) {
      if (!turn.session_id) {
        turns.push({ error: `turn ${turns.length} has no session id to resume` })
        break
      }
      next++
      resume = turn.session_id
      message = a.answer
      continue
    }
    if (endsOnQuestion(turn)) failures.push(`turn ${turns.length}: unexpected question${a ? ` (the next answer waits for /${a.when}/)` : ' (no answer left)'}`)
    break
  }
  const out = combine(turns)
  if (answers?.length && !out.error) for (const a of answers.slice(next)) failures.push(`expected question not asked: /${a.when}/`)
  return { ...out, dialog: answers?.length ? { answered: next, failures } : null }
}
