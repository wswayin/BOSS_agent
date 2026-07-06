# Model Provider Adapters

## Purpose

Model provider adapters convert BOSS Agent runtime context into provider request/response shapes.

The implemented adapters are:

- `OpenAICompatibleModelAdapter`, which targets Chat Completions-compatible HTTP gateways through an injected transport.
- `ClaudeMessagesModelAdapter`, which targets Anthropic Claude Messages API shape through the same injected transport.
- `providerRuntime`, which selects an enabled registry provider, checks env-var or Windows Credential Manager credential availability, and creates the matching adapter.

## Boundary

The adapter:

- builds chat messages from `AgentRunContext`
- includes available `ToolDefinition` records as function tools
- omits tool fields when no tools are available, which keeps health checks compatible with stricter gateways
- converts provider `tool_calls` into `ModelStep.type = "tool_call"`
- converts Claude `tool_use` blocks into `ModelStep.type = "tool_call"`
- converts completed tool results into OpenAI `tool` messages or Claude `tool_result` blocks
- converts plain assistant content into `ModelStep.type = "final"`
- reads credentials through `CredentialResolver`

The adapter does not:

- store raw secrets
- print secrets
- own approval policy
- execute tools
- require live network access for smoke tests

`providerRuntime` keeps provider selection outside `AgentRunHarness` and `CEOOrchestrator`. It treats Anthropic/Claude providers as Claude Messages adapters and all other enabled providers as OpenAI-compatible adapters. A provider must be enabled, have a `defaultModel`, and have a resolvable credential reference before it can be used.

## Transport

`JsonTransport` is injected so tests can use `MockJsonTransport`, while runtime code can use `FetchJsonTransport`.

This keeps provider mapping testable without real API keys or network calls. Runtime code can use `FetchJsonTransport` behind the same interface.

`FetchJsonTransport` performs POST JSON requests with timeout support and safe transport errors. Error messages do not include request headers, request body, or credential values.

## Live Smoke

`scripts/smoke-live-openai-compatible.ts` runs a one-turn health check against a custom OpenAI-compatible endpoint only when explicitly enabled through environment variables.

It is intentionally separate from `npm.cmd run verify` so default verification remains deterministic and offline-safe.

## Current Files

- `src/model-providers/openAICompatibleAdapter.ts`
- `src/model-providers/claudeMessagesAdapter.ts`
- `src/model-providers/jsonTransport.ts`
- `src/model-providers/providerRuntime.ts`
- `scripts/smoke-model-provider.ts`
- `scripts/smoke-claude-provider.ts`
- `scripts/smoke-http-transport.ts`
- `scripts/smoke-provider-runtime.ts`
- `scripts/smoke-live-openai-compatible.ts`

Run:

```bash
npm.cmd run smoke:model-provider
npm.cmd run smoke:claude-provider
npm.cmd run smoke:http-transport
npm.cmd run smoke:provider-runtime
npm.cmd run smoke:live-openai-compatible
```
