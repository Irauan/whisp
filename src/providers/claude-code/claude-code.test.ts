import { describe, expect, it } from 'vitest'
import { MODES } from '../../building-blocks/mode'
import { err, ok } from '../../building-blocks/result'
import { CLAUDE_MODES, claudeCodeRecipe, claudeFormFacts, signInSteps } from './claude-code'

describe('claudeCodeRecipe', () => {
  it('translates each mode of the port to a permission mode of Claude (decision 0012)', () => {
    expect(CLAUDE_MODES).toEqual({
      ask: 'default',
      'accept-edits': 'acceptEdits',
      plan: 'plan',
      auto: 'auto',
      'approve-all': 'bypassPermissions'
    })
    const recipe = claudeCodeRecipe()
    expect(MODES.map((mode) => recipe.modeId(mode))).toEqual(['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions'])
  })

  it('translates a permission mode of Claude back to a mode of the port, and not an ID that the port does not know', () => {
    const recipe = claudeCodeRecipe()
    expect(['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions'].map((id) => recipe.modeOf(id))).toEqual([...MODES])
    expect(recipe.modeOf('dontAsk')).toBeNull()
    expect(recipe.modeOf('')).toBeNull()
  })

  it('starts the adapter that Aether ships with, as plain Node, with no argument but its script (subscription only, decision 0011)', async () => {
    const launch = await claudeCodeRecipe().launch({})
    expect(launch.ok).toBe(true)
    if (!launch.ok) return
    expect(launch.value.command).toBe(process.execPath)
    expect(launch.value.args[0]).toMatch(/claude-agent-acp.*index\.js$/)
    expect(launch.value.args).toHaveLength(1)
    expect(launch.value.args).not.toContain('--hide-claude-auth')
    expect(launch.value.env).toEqual({ ELECTRON_RUN_AS_NODE: '1', CLAUDE_CODE_ENABLE_TODO_TOOLS: '1' })
  })

  it('turns on the task-list tools of Claude Code, so the plan widget gets plan updates', async () => {
    const launch = await claudeCodeRecipe().launch({})
    expect(launch.ok && launch.value.env.CLAUDE_CODE_ENABLE_TODO_TOOLS).toBe('1')
  })

  it('sets the Claude folder from the settings, and no Claude variable of Aether', async () => {
    const launch = await claudeCodeRecipe().launch({ configFolder: 'C:\\claude-one' })
    expect(launch.ok && launch.value.env).toEqual({ ELECTRON_RUN_AS_NODE: '1', CLAUDE_CODE_ENABLE_TODO_TOOLS: '1', CLAUDE_CONFIG_DIR: 'C:\\claude-one' })
  })

  it('ignores the old key profileName of a saved account: it gives no ANTHROPIC_PROFILE', async () => {
    const launch = await claudeCodeRecipe().launch({ configFolder: 'C:\\claude-one', profileName: 'work' })
    expect(launch.ok && launch.value.env).toEqual({ ELECTRON_RUN_AS_NODE: '1', CLAUDE_CODE_ENABLE_TODO_TOOLS: '1', CLAUDE_CONFIG_DIR: 'C:\\claude-one' })
  })

  it('lets an entry of agents.json replace only the program and the arguments', async () => {
    const recipe = claudeCodeRecipe({ override: async () => ok({ command: 'C:\\fake\\agent.exe', args: ['--test'] }) })
    const launch = await recipe.launch({ configFolder: 'C:\\claude-one' })
    expect(launch).toEqual({
      ok: true,
      value: {
        command: 'C:\\fake\\agent.exe',
        args: ['--test'],
        env: { ELECTRON_RUN_AS_NODE: '1', CLAUDE_CODE_ENABLE_TODO_TOOLS: '1', CLAUDE_CONFIG_DIR: 'C:\\claude-one' }
      }
    })
    expect(recipe.modeId('auto')).toBe('auto')
    expect(recipe.name).toBe('Claude Code')
  })

  it('refuses the start when the entry of agents.json cannot be used, and never falls back to the built-in program', async () => {
    const message = 'The entry "claude-code" in agents.json names a program that Aether cannot find: C:\\gone.exe. Fix the entry or remove it.'
    const launch = await claudeCodeRecipe({ override: async () => err('override-unavailable', message) }).launch({})
    expect(launch).toEqual({ ok: false, error: { code: 'override-unavailable', message } })
  })

  it('uses the built-in program when agents.json has no entry', async () => {
    const launch = await claudeCodeRecipe({ override: async () => ok(null) }).launch({})
    expect(launch.ok && launch.value.command).toBe(process.execPath)
  })

  it('refuses settings that the schema does not accept', async () => {
    expect(await claudeCodeRecipe().launch({ configFolder: 3 })).toMatchObject({ ok: false, error: { code: 'invalid-settings' } })
    expect(await claudeCodeRecipe().launch({ configFolder: '' })).toMatchObject({ ok: false })
  })
})

describe('signInSteps', () => {
  it('starts with the sentence of the state "Not signed in"', () => {
    expect(signInSteps({})).toMatch(/^Claude Code is not signed in\. \S/)
  })

  it('names the Claude folder of the settings and the sign-in of the Claude subscription', () => {
    const text = signInSteps({ configFolder: 'C:\\claude-one', profileName: 'work' })
    expect(text).toContain('Set CLAUDE_CONFIG_DIR to C:\\claude-one.')
    expect(text).toContain('Sign in with your Claude subscription.')
    expect(text).toContain('auth login --claudeai')
    expect(text).not.toContain('--console')
    expect(text).not.toContain('ANTHROPIC_PROFILE')
  })

  it('does not tell the user to set an API key in the environment of Aether', () => {
    expect(signInSteps({})).not.toContain('ANTHROPIC_API_KEY')
  })
})

describe('claudeFormFacts', () => {
  const text = (key: string) => ({ key, kind: 'text' as const, values: [] })
  const choice = (key: string, values: string[]) => ({ key, kind: 'choice' as const, values })

  it('knows a question of AskUserQuestion: it keeps the text, and links "Other" to its question', () => {
    expect(
      claudeFormFacts({ toolId: 't1', fields: [choice('question_0', ['a']), text('question_0_custom'), { key: 'question_1', kind: 'choices', values: ['x'] }, text('question_1_custom')] })
    ).toEqual({ recommended: null, keepsText: true, completes: { question_0_custom: 'question_0', question_1_custom: 'question_1' } })
  })

  it('links no text to a question that the form does not have', () => {
    expect(claudeFormFacts({ toolId: 't1', fields: [text('question_3_custom')] }).completes).toEqual({})
  })

  it('knows the refusal fallback: "Keep the refusal" is the recommended option', () => {
    expect(claudeFormFacts({ toolId: null, fields: [choice('choice', ['retry_fallback', 'cancelled'])] })).toEqual({ recommended: 'cancelled', keepsText: true, completes: {} })
  })

  it('treats any other form as a form of an MCP server: no recommended option, and no saved text', () => {
    const none = { recommended: null, keepsText: false, completes: {} }
    expect(claudeFormFacts({ toolId: null, fields: [text('token')] })).toEqual(none)
    // A form with the keys of a question but no tool call is not AskUserQuestion.
    expect(claudeFormFacts({ toolId: null, fields: [choice('question_0', ['a']), text('question_0_custom')] })).toEqual(none)
    expect(claudeFormFacts({ toolId: null, fields: [choice('choice', ['retry_fallback', 'other'])] })).toEqual(none)
    expect(claudeFormFacts({ toolId: 't1', fields: [choice('question_0', ['a']), text('note')] })).toEqual(none)
  })
})

describe('claudeCodeRecipe, the tool next_step of Aether (decision 0018)', () => {
  const recipe = claudeCodeRecipe().nextStep

  it('names the tool as Claude does, and allows exactly this tool, never a wildcard', () => {
    expect(recipe?.toolName).toBe('mcp__aether__next_step')
    expect(recipe?.sessionMeta).toEqual({ claudeCode: { options: { allowedTools: ['mcp__aether__next_step'] } } })
    expect(JSON.stringify(recipe?.sessionMeta)).not.toContain('*')
  })

  it('keeps the tool out of the tool search', () => {
    expect(recipe?.toolMeta).toEqual({ 'anthropic/alwaysLoad': true })
  })

  it('reads the tool name of an update from its _meta, and gives null for any other shape', () => {
    expect(claudeCodeRecipe().toolNameOf({ claudeCode: { toolName: 'mcp__aether__next_step' } })).toBe('mcp__aether__next_step')
    expect(claudeCodeRecipe().toolNameOf({ claudeCode: { toolName: 'Read' } })).toBe('Read')
    for (const meta of [undefined, null, 'x', {}, { claudeCode: null }, { claudeCode: {} }, { claudeCode: { toolName: 7 } }]) expect(claudeCodeRecipe().toolNameOf(meta)).toBeNull()
  })
})
