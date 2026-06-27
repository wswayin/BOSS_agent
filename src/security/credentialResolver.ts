import type { ModelProviderSetting } from "../domain/registry.ts";

export interface ResolvedCredential {
  source: "env";
  envName: string;
  value: string;
}

export interface CredentialResolutionResult {
  ok: boolean;
  source?: "env";
  envName?: string;
  reason?: string;
}

export interface CredentialResolver {
  check: (provider: ModelProviderSetting) => CredentialResolutionResult;
  resolve: (provider: ModelProviderSetting) => ResolvedCredential;
}

export class EnvCredentialResolver implements CredentialResolver {
  check(provider: ModelProviderSetting): CredentialResolutionResult {
    const envName = provider.apiKeyEnvName ?? provider.apiKeyRef;

    if (!envName) {
      return {
        ok: false,
        reason: "No apiKeyEnvName or env-style apiKeyRef is configured."
      };
    }

    const normalizedEnvName = stripEnvPrefix(envName);
    const value = process.env[normalizedEnvName];

    if (!value) {
      return {
        ok: false,
        source: "env",
        envName: normalizedEnvName,
        reason: "Environment variable is not set."
      };
    }

    return {
      ok: true,
      source: "env",
      envName: normalizedEnvName
    };
  }

  resolve(provider: ModelProviderSetting): ResolvedCredential {
    const envName = stripEnvPrefix(provider.apiKeyEnvName ?? provider.apiKeyRef ?? "");

    if (!envName) {
      throw new Error("Provider does not define an environment variable for the API key.");
    }

    const value = process.env[envName];
    if (!value) {
      throw new Error(`Missing API key environment variable: ${envName}`);
    }

    return {
      source: "env",
      envName,
      value
    };
  }
}

function stripEnvPrefix(value: string): string {
  return value.startsWith("env://") ? value.slice("env://".length) : value;
}
