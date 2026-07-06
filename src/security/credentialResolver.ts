import type { ModelProviderSetting } from "../domain/registry.ts";
import { spawnSync } from "node:child_process";

export type CredentialSource = "env" | "wincred";

export interface ResolvedCredential {
  source: CredentialSource;
  envName?: string;
  targetName?: string;
  value: string;
}

export interface CredentialResolutionResult {
  ok: boolean;
  source?: CredentialSource;
  envName?: string;
  targetName?: string;
  reason?: string;
}

export interface CredentialResolver {
  check: (provider: ModelProviderSetting) => CredentialResolutionResult;
  resolve: (provider: ModelProviderSetting) => ResolvedCredential;
}

export class EnvCredentialResolver implements CredentialResolver {
  check(provider: ModelProviderSetting): CredentialResolutionResult {
    const envName = envNameForProvider(provider);

    if (!envName) {
      return {
        ok: false,
        source: "env",
        reason: "No apiKeyEnvName or env-style apiKeyRef is configured."
      };
    }

    const value = process.env[envName];

    if (!value) {
      return {
        ok: false,
        source: "env",
        envName,
        reason: "Environment variable is not set."
      };
    }

    return {
      ok: true,
      source: "env",
      envName
    };
  }

  resolve(provider: ModelProviderSetting): ResolvedCredential {
    const envName = envNameForProvider(provider);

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

export interface WindowsCredentialResolverOptions {
  readCredential?: (targetName: string) => string | undefined;
  platform?: NodeJS.Platform;
}

export class WindowsCredentialResolver implements CredentialResolver {
  private readonly readCredential: (targetName: string) => string | undefined;
  private readonly platform: NodeJS.Platform;

  constructor(options: WindowsCredentialResolverOptions = {}) {
    this.readCredential = options.readCredential ?? readWindowsGenericCredential;
    this.platform = options.platform ?? process.platform;
  }

  check(provider: ModelProviderSetting): CredentialResolutionResult {
    const targetName = windowsCredentialTargetForProvider(provider);

    if (!targetName) {
      return {
        ok: false,
        source: "wincred",
        reason: "No wincred-style apiKeyRef is configured."
      };
    }

    if (this.platform !== "win32") {
      return {
        ok: false,
        source: "wincred",
        targetName,
        reason: "Windows Credential Manager is only available on Windows."
      };
    }

    const value = this.readCredential(targetName);
    if (!value) {
      return {
        ok: false,
        source: "wincred",
        targetName,
        reason: "Windows Credential Manager entry is not available."
      };
    }

    return {
      ok: true,
      source: "wincred",
      targetName
    };
  }

  resolve(provider: ModelProviderSetting): ResolvedCredential {
    const status = this.check(provider);

    if (!status.targetName) {
      throw new Error("Provider does not define a Windows Credential Manager target for the API key.");
    }
    if (!status.ok) {
      throw new Error(`Missing Windows Credential Manager entry: ${status.targetName}`);
    }

    const value = this.readCredential(status.targetName);
    if (!value) {
      throw new Error(`Missing Windows Credential Manager entry: ${status.targetName}`);
    }

    return {
      source: "wincred",
      targetName: status.targetName,
      value
    };
  }
}

export class CompositeCredentialResolver implements CredentialResolver {
  private readonly resolvers: CredentialResolver[];

  constructor(resolvers: CredentialResolver[]) {
    this.resolvers = resolvers;
  }

  check(provider: ModelProviderSetting): CredentialResolutionResult {
    const results = this.resolvers.map((resolver) => resolver.check(provider));
    const ok = results.find((result) => result.ok);

    if (ok) {
      return ok;
    }

    const configuredResult = results.find((result) => result.envName || result.targetName);
    return configuredResult ?? results[0] ?? { ok: false, reason: "No credential resolver is configured." };
  }

  resolve(provider: ModelProviderSetting): ResolvedCredential {
    const status = this.check(provider);
    const resolver = this.resolvers.find((candidate) => candidate.check(provider).source === status.source);

    if (!resolver) {
      throw new Error(status.reason ?? "Provider credential is unavailable.");
    }

    return resolver.resolve(provider);
  }
}

export function createDefaultCredentialResolver(): CredentialResolver {
  return new CompositeCredentialResolver([new EnvCredentialResolver(), new WindowsCredentialResolver()]);
}

export function envNameForProvider(provider: ModelProviderSetting): string | undefined {
  if (provider.apiKeyEnvName?.trim()) {
    return stripEnvPrefix(provider.apiKeyEnvName.trim());
  }

  const ref = provider.apiKeyRef?.trim();
  if (ref?.startsWith("env://")) {
    return stripEnvPrefix(ref);
  }

  return undefined;
}

export function windowsCredentialTargetForProvider(provider: ModelProviderSetting): string | undefined {
  const ref = provider.apiKeyRef?.trim();
  if (!ref?.startsWith("wincred://")) {
    return undefined;
  }

  const target = decodeURIComponent(ref.slice("wincred://".length)).trim();
  return target || undefined;
}

function stripEnvPrefix(value: string): string {
  return value.startsWith("env://") ? value.slice("env://".length) : value;
}

function readWindowsGenericCredential(targetName: string): string | undefined {
  if (process.platform !== "win32") {
    return undefined;
  }

  const result = spawnSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      windowsCredentialReadScript()
    ],
    {
      encoding: "utf8",
      input: targetName,
      timeout: 5_000,
      windowsHide: true
    }
  );

  if (result.status !== 0 || result.error) {
    return undefined;
  }

  const value = result.stdout;
  return value ? value : undefined;
}

function windowsCredentialReadScript(): string {
  return `
$target = [Console]::In.ReadToEnd().Trim()
if ([string]::IsNullOrWhiteSpace($target)) { exit 2 }

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class BossAgentCredentialReader
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct CREDENTIAL
    {
        public UInt32 Flags;
        public UInt32 Type;
        public string TargetName;
        public string Comment;
        public long LastWritten;
        public UInt32 CredentialBlobSize;
        public IntPtr CredentialBlob;
        public UInt32 Persist;
        public UInt32 AttributeCount;
        public IntPtr Attributes;
        public string TargetAlias;
        public string UserName;
    }

    [DllImport("Advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern bool CredRead(string target, UInt32 type, UInt32 reservedFlag, out IntPtr credentialPtr);

    [DllImport("Advapi32.dll", EntryPoint = "CredFree", SetLastError = true)]
    public static extern void CredFree(IntPtr buffer);

    public static string ReadGeneric(string target)
    {
        IntPtr credentialPtr;
        if (!CredRead(target, 1, 0, out credentialPtr))
        {
            return null;
        }

        try
        {
            CREDENTIAL credential = (CREDENTIAL)Marshal.PtrToStructure(credentialPtr, typeof(CREDENTIAL));
            if (credential.CredentialBlob == IntPtr.Zero || credential.CredentialBlobSize == 0)
            {
                return "";
            }

            return Marshal.PtrToStringUni(credential.CredentialBlob, (int)credential.CredentialBlobSize / 2);
        }
        finally
        {
            CredFree(credentialPtr);
        }
    }
}
"@

$secret = [BossAgentCredentialReader]::ReadGeneric($target)
if ($null -eq $secret) { exit 3 }
[Console]::Out.Write($secret)
`;
}
