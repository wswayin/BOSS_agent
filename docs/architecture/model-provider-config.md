# Model Provider Configuration

## Purpose

Provider settings support default OpenAI and Claude endpoints plus custom OpenAI-compatible endpoints.

The registry stores configuration metadata only. Raw API keys must not be stored in SQLite, project files, logs, or task events.

## Provider Fields

`ModelProviderSetting` supports:

- `providerId`: stable provider id, for example `openai`, `anthropic`, or `custom_openai_compatible`
- `displayName`: user-facing name
- `enabled`: whether the provider is available for agent selection
- `baseUrl`: provider API base URL
- `defaultModel`: default model id
- `apiKeyEnvName`: environment variable name to read at runtime
- `apiKeyRef`: optional external credential reference, such as `env://CUSTOM_OPENAI_API_KEY` or `wincred://BOSS%20Agent%2FCustom%20Provider`

## Custom URL And Key

Users can configure:

```text
baseUrl=https://llm-gateway.example.test/v1
defaultModel=custom-chat-model
apiKeyEnvName=CUSTOM_OPENAI_API_KEY
apiKeyRef=env://CUSTOM_OPENAI_API_KEY
```

Then keep the actual secret outside the database:

```text
CUSTOM_OPENAI_API_KEY=<secret value>
```

Alternatively, advanced local configuration can store only a Windows Credential Manager target reference:

```text
apiKeyEnvName=
apiKeyRef=wincred://BOSS%20Agent%2FCustom%20Provider
```

The target name is URL-decoded before lookup. The credential value is read from Windows Credential Manager at runtime and is not stored in SQLite or printed in logs.

For local live smoke testing, `.env.local` may contain:

```text
BOSS_RUN_LIVE_PROVIDER_SMOKE=1
CUSTOM_OPENAI_BASE_URL=https://llm-gateway.example.test/v1
CUSTOM_OPENAI_MODEL=custom-chat-model
CUSTOM_OPENAI_API_KEY=<secret value>
```

`CUSTOM_OPENAI_BASE_URL` is the API base URL. `OpenAICompatibleModelAdapter` appends `/chat/completions`.
If the key is stored in a different variable, set `CUSTOM_OPENAI_API_KEY_ENV` to that variable name instead of putting the key in `CUSTOM_OPENAI_API_KEY`.

## Credential Resolver

`EnvCredentialResolver` can check whether an env var is present and resolve it for runtime use.

`WindowsCredentialResolver` can resolve `wincred://...` references on Windows through Windows Credential Manager. The default provider runtime resolver checks env-style credentials first, then Windows Credential Manager references.

Resolvers never write secrets and smoke tests do not print secret values.

The app can read existing Windows Credential Manager targets, but it cannot create or update Credential Manager secrets.

Provider URL validation permits HTTPS URLs. Plain HTTP is accepted only for localhost or loopback development endpoints. Embedded credentials, query strings, and URL fragments are rejected.

## Desktop Configuration UI

The Electron Provider panel can update registry-backed provider settings through `workspace:update-model-provider`.

The UI can save:

- provider enablement
- `baseUrl`
- `defaultModel`
- `apiKeyEnvName`
- derived `apiKeyRef` in `env://...` form
- current-session CEO runtime Provider selection, separate from the Provider being edited

The UI does not accept raw API key values. The desktop workspace snapshot exposes only whether the configured credential reference is present. The current Provider panel writes env-var credential references; `wincred://...` references can be preserved when already present in registry data.

Desktop task execution no longer uses offline scripted fallback. A task can start only when a provider is enabled, has a default model, has an available credential reference, and live execution is enabled through `BOSS_DESKTOP_USE_LIVE_PROVIDER=1` or the session toggle. Missing configuration, unavailable credentials, invalid CEO model plans, and provider request failures are surfaced as errors to the UI.

## Live Smoke Command

The live provider smoke command is opt-in and is not part of the deterministic `npm.cmd run verify` chain.

Run:

```bash
npm.cmd run smoke:live-openai-compatible
```

Without `BOSS_RUN_LIVE_PROVIDER_SMOKE=1`, the command exits successfully after printing a skip message.
With the flag enabled, it requires `CUSTOM_OPENAI_BASE_URL`, `CUSTOM_OPENAI_MODEL`, and the configured API key environment variable.

## Current Files

- `src/domain/registry.ts`
- `electron/desktopWorkspace.ts`
- `src/renderer/App.tsx`
- `src/security/credentialResolver.ts`
- `src/model-providers/providerRuntime.ts`
- `scripts/smoke-registry-persistence.ts`
- `scripts/smoke-provider-runtime.ts`
- `scripts/smoke-desktop-workspace.ts`
- `scripts/smoke-live-openai-compatible.ts`
- `.env.example`
