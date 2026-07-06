import type { ModelProviderSetting } from "../domain/registry.ts";
import { createDefaultCredentialResolver, type CredentialResolver, type CredentialSource } from "../security/credentialResolver.ts";
import type { ModelAdapter } from "../runtime/events.ts";
import { ClaudeMessagesModelAdapter } from "./claudeMessagesAdapter.ts";
import { FetchJsonTransport, type JsonTransport } from "./jsonTransport.ts";
import { OpenAICompatibleModelAdapter } from "./openAICompatibleAdapter.ts";

export type ProviderAdapterKind = "openai_compatible" | "claude_messages";

export interface ProviderBackedModelAdapterOptions {
  provider: ModelProviderSetting;
  transport?: JsonTransport;
  credentialResolver?: CredentialResolver;
  timeoutMs?: number;
}

export interface ResolveProviderBackedModelAdapterOptions {
  providers: ModelProviderSetting[];
  preferredProviderId?: string;
  transport?: JsonTransport;
  credentialResolver?: CredentialResolver;
  timeoutMs?: number;
}

export interface ProviderRuntimeAvailability {
  providerId: string;
  displayName: string;
  enabled: boolean;
  adapterKind: ProviderAdapterKind;
  credentialOk: boolean;
  credentialSource?: CredentialSource;
  credentialName?: string;
  credentialEnvName?: string;
  credentialTargetName?: string;
  reason?: string;
}

export type ProviderBackedModelAdapterResolution =
  | {
      ok: true;
      provider: ModelProviderSetting;
      adapter: ModelAdapter;
      availability: ProviderRuntimeAvailability[];
    }
  | {
      ok: false;
      reason: string;
      availability: ProviderRuntimeAvailability[];
    };

export function resolveProviderBackedModelAdapter(
  options: ResolveProviderBackedModelAdapterOptions
): ProviderBackedModelAdapterResolution {
  const credentialResolver = options.credentialResolver ?? createDefaultCredentialResolver();
  const candidates = options.preferredProviderId
    ? options.providers.filter((provider) => provider.providerId === options.preferredProviderId)
    : options.providers;
  const availability = candidates.map((provider) => inspectProviderRuntimeAvailability(provider, credentialResolver));

  for (const provider of candidates) {
    const status = availability.find((candidate) => candidate.providerId === provider.providerId);
    if (status?.enabled && status.credentialOk) {
      return {
        ok: true,
        provider,
        adapter: createProviderBackedModelAdapter({
          provider,
          transport: options.transport,
          credentialResolver,
          timeoutMs: options.timeoutMs
        }),
        availability
      };
    }
  }

  return {
    ok: false,
    reason: buildUnavailableReason(options, availability),
    availability
  };
}

export function createProviderBackedModelAdapter(options: ProviderBackedModelAdapterOptions): ModelAdapter {
  const credentialResolver = options.credentialResolver ?? createDefaultCredentialResolver();
  const status = inspectProviderRuntimeAvailability(options.provider, credentialResolver);

  if (!status.enabled || !status.credentialOk) {
    throw new Error(
      `Model provider is not runnable: ${options.provider.providerId}. ${status.reason ?? "Provider credential is unavailable."}`
    );
  }

  const transport = options.transport ?? new FetchJsonTransport({ timeoutMs: options.timeoutMs });

  if (status.adapterKind === "claude_messages") {
    return new ClaudeMessagesModelAdapter({
      provider: options.provider,
      transport,
      credentialResolver
    });
  }

  return new OpenAICompatibleModelAdapter({
    provider: options.provider,
    transport,
    credentialResolver
  });
}

export function inspectProviderRuntimeAvailability(
  provider: ModelProviderSetting,
  credentialResolver: CredentialResolver = createDefaultCredentialResolver()
): ProviderRuntimeAvailability {
  const adapterKind = resolveProviderAdapterKind(provider);

  if (!provider.enabled) {
    return {
      providerId: provider.providerId,
      displayName: provider.displayName,
      enabled: false,
      adapterKind,
      credentialOk: false,
      reason: "Provider is disabled."
    };
  }

  if (!provider.defaultModel?.trim()) {
    return {
      providerId: provider.providerId,
      displayName: provider.displayName,
      enabled: true,
      adapterKind,
      credentialOk: false,
      reason: "Provider defaultModel is not configured."
    };
  }

  const credential = credentialResolver.check(provider);
  return {
    providerId: provider.providerId,
    displayName: provider.displayName,
    enabled: true,
    adapterKind,
    credentialOk: credential.ok,
    credentialSource: credential.source,
    credentialName: credential.envName ?? credential.targetName,
    credentialEnvName: credential.envName,
    credentialTargetName: credential.targetName,
    reason: credential.ok ? undefined : credential.reason
  };
}

export function resolveProviderAdapterKind(provider: ModelProviderSetting): ProviderAdapterKind {
  const providerIdentity = `${provider.providerId} ${provider.displayName}`.toLowerCase();
  return providerIdentity.includes("anthropic") || providerIdentity.includes("claude")
    ? "claude_messages"
    : "openai_compatible";
}

function buildUnavailableReason(
  options: ResolveProviderBackedModelAdapterOptions,
  availability: ProviderRuntimeAvailability[]
): string {
  if (options.preferredProviderId && availability.length === 0) {
    return `Preferred provider is not configured: ${options.preferredProviderId}`;
  }

  if (availability.length === 0) {
    return "No model providers are configured.";
  }

  const enabled = availability.filter((provider) => provider.enabled);
  if (enabled.length === 0) {
    return "No model providers are enabled.";
  }

  return enabled
    .map((provider) => {
      const credentialHint = provider.credentialName ? ` (${provider.credentialName})` : "";
      return `${provider.providerId}: ${provider.reason ?? "provider is not runnable"}${credentialHint}`;
    })
    .join("; ");
}
