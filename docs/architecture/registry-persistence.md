# Registry Persistence

## Purpose

Registry persistence stores the configurable company model that the desktop app will edit:

- company profile
- approval rules
- role templates
- employee profiles
- runtime settings
- model provider settings

This separates seed configuration from user-owned local state.

## Seed Flow

```text
config/default-agents.json
  -> RegistrySeed
  -> SQLiteRegistryStore.seedFromRegistry()
  -> company_profiles
  -> role_templates
  -> employee_profiles
  -> runtime_settings
  -> model_provider_settings
```

Default employees are derived from the default role templates:

```text
ceo_default
product_manager_default
developer_default
qa_delivery_default
hr_default
```

## HR-created Agents

HR still cannot register agents directly.

```text
HR creates AgentCreationProposal
  -> Boss approves proposal
  -> approveAgentProposal()
  -> SQLiteRegistryStore.saveEmployeeProfile()
```

## Model Provider Settings

Provider settings store references only. Raw API keys must not be persisted in SQLite.

Example:

```text
windows-credential://boss-agent/openai
```

## Current Files

- `src/domain/registry.ts`
- `src/persistence/sqliteRegistryStore.ts`
- `scripts/smoke-registry-persistence.ts`

Run:

```bash
npm.cmd run smoke:registry
```
