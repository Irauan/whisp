# 0018 The next-step tool of Aether

Date: 2026-11-28
Decided by: the user, in the design review of m1b-next-step (2026-11-28: "Allow this one tool").
Status: accepted

## Context

The user wants Claude to ask a decision with a card, like the next-step box of the Claude desktop app. The desktop app gives Claude an MCP tool for the box (`wrap_up`) and adds system prompt text that says when to call it. Claude in Aether has no such tool. A live probe on 2026-11-28 showed that the Claude adapter serves an MCP server that the client declares with the type `acp` (MCP over ACP), and that a tool of such a server opens a permission request in the default mode.

## Decision

- Aether serves its own MCP server `aether` over the ACP connection, with one tool `next_step`. The tool fields follow `wrap_up`: `recap`, `ask`, `actions[].label`, `blocked`.
- Aether declares the server only to an agent that reports `mcpCapabilities.acp` and `sessionCapabilities.systemPrompt`.
- Aether appends one system prompt text that says when Claude calls the tool. Aether owns the text.
- Aether allows the one tool without a permission request: `allowedTools: ['mcp__aether__next_step']`. The rule names exactly this tool. It never names a wildcard for the server, and no other tool of Aether gets a rule this way.
- The tool has no side effect: it only shows a card. A click on a button sends the label as a message of the user.
- This server is part of Aether. It is not the shared library of decision 0008.

## Rejected

- A stdio MCP child process or a local HTTP server of Aether: a new process or a port, and a secret for Aether to guard. With MCP over ACP, the adapter opens its own 127.0.0.1 endpoint with a bearer token for Claude Code; Aether opens nothing.
- A permission card before each next-step card: two cards for one decision.
- The card from the `rawInput` of the ACP tool call: Aether cannot answer the call or refuse a bad input.

## Consequences

- Each start sends `mcpServers`, `systemPrompt` and `_meta.claudeCode.options` (decision 0007 sets the mode; this adds one allow rule).
- `providers/acp` imports the unstable entry of the ACP SDK.
- When Claude changes `wrap_up`, Aether can follow it field by field.
