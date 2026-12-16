import { app, safeStorage } from "electron";
import fs from "node:fs";
import path from "node:path";

export interface StoredGoogleTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  email: string;
  clientId: string;
  clientSecret?: string;
}

export interface StoredGoogleDesktopOAuthConfig {
  clientId: string;
  clientSecret?: string;
}

interface EncryptedVaultFile {
  version: 1;
  hotkey: string;
  geminiKeyEnc?: string;
  geminiVerifiedModel?: string | null;
  geminiLastCheckedAt?: string | null;
  discoveredModels?: string[];
  unavailableModels?: Record<string, number>;
  lastWorkingModel?: string | null;
  googleTokensEnc?: string;
  googleDesktopOAuthEnc?: string;
  lastBundledOAuthClientId?: string | null;
}

const DEFAULT_HOTKEY = "CommandOrControl+Shift+Space";
export const MODEL_404_TTL_MS = 24 * 60 * 60 * 1000;

function getVaultPath(): string {
  return path.join(app.getPath("userData"), "vault.dpapi.json");
}

function readVaultRaw(): EncryptedVaultFile {
  try {
    const raw = fs.readFileSync(getVaultPath(), "utf-8");
    const parsed = JSON.parse(raw) as Partial<EncryptedVaultFile>;
    const unavailableModels: Record<string, number> = {};
    const now = Date.now();
    if (parsed.unavailableModels && typeof parsed.unavailableModels === "object") {
      for (const [k, ts] of Object.entries(parsed.unavailableModels)) {
        if (typeof ts === "number" && Number.isFinite(ts) && now - ts < MODEL_404_TTL_MS) {
          unavailableModels[k] = ts;
        }
      }
    }
    return {
      version: 1,
      hotkey:
        typeof parsed.hotkey === "string" && parsed.hotkey.trim()
          ? parsed.hotkey.trim()
          : DEFAULT_HOTKEY,
      geminiKeyEnc: parsed.geminiKeyEnc,
      geminiVerifiedModel: parsed.geminiVerifiedModel || null,
      geminiLastCheckedAt: parsed.geminiLastCheckedAt || null,
      discoveredModels: Array.isArray(parsed.discoveredModels)
        ? parsed.discoveredModels.filter((m): m is string => typeof m === "string" && m.trim().length > 0)
        : [],
      unavailableModels,
      lastWorkingModel: typeof parsed.lastWorkingModel === "string" ? parsed.lastWorkingModel : null,
      googleTokensEnc: parsed.googleTokensEnc,
      googleDesktopOAuthEnc: parsed.googleDesktopOAuthEnc,
      lastBundledOAuthClientId:
        typeof parsed.lastBundledOAuthClientId === "string"
          ? parsed.lastBundledOAuthClientId
          : null,
    };
  } catch {
    return {
      version: 1,
      hotkey: DEFAULT_HOTKEY,
      discoveredModels: [],
      unavailableModels: {},
      lastWorkingModel: null,
      lastBundledOAuthClientId: null,
    };
  }
}

function writeVaultRaw(vault: EncryptedVaultFile): void {
  const filePath = getVaultPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(vault, null, 2), {
    encoding: "utf-8",
    mode: 0o600,
  });
}

function encryptSecret(plaintext: string): string {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error(
      "Windows OS credential encryption (DPAPI) is unavailable on this session."
    );
  }
  return safeStorage.encryptString(plaintext).toString("base64");
}

function decryptSecret(ciphertextB64?: string): string | null {
  if (!ciphertextB64) return null;
  if (!safeStorage.isEncryptionAvailable()) return null;
  try {
    return safeStorage.decryptString(Buffer.from(ciphertextB64, "base64"));
  } catch {
    return null;
  }
}

export function maskApiKey(key: string | null): string | null {
  if (!key) return null;
  const clean = key.trim();
  if (clean.length <= 10) return "••••••••";
  return `${clean.slice(0, 5)}••••${clean.slice(-4)}`;
}

export function getSavedHotkey(): string {
  return readVaultRaw().hotkey || DEFAULT_HOTKEY;
}

export function saveHotkey(accelerator: string): void {
  const vault = readVaultRaw();
  vault.hotkey = accelerator.trim() || DEFAULT_HOTKEY;
  writeVaultRaw(vault);
}

export function getGeminiApiKey(): string | null {
  const vault = readVaultRaw();
  return decryptSecret(vault.geminiKeyEnc);
}

export function saveGeminiApiKey(apiKey: string): void {
  const clean = apiKey.trim();
  if (clean.length < 16) {
    throw new Error("Please enter a valid Gemini API key.");
  }
  const vault = readVaultRaw();
  vault.geminiKeyEnc = encryptSecret(clean);
  vault.geminiVerifiedModel = null;
  vault.geminiLastCheckedAt = null;
  vault.discoveredModels = [];
  vault.unavailableModels = {};
  vault.lastWorkingModel = null;
  writeVaultRaw(vault);
}

export function recordGeminiVerification(model: string): void {
  const vault = readVaultRaw();
  vault.geminiVerifiedModel = model;
  vault.geminiLastCheckedAt = new Date().toISOString();
  vault.lastWorkingModel = model;
  if (vault.unavailableModels?.[model]) {
    delete vault.unavailableModels[model];
  }
  writeVaultRaw(vault);
}

export function getModelCacheState(): {
  discoveredModels: string[];
  unavailableModels: Record<string, number>;
  lastWorkingModel: string | null;
} {
  const vault = readVaultRaw();
  return {
    discoveredModels: vault.discoveredModels || [],
    unavailableModels: vault.unavailableModels || {},
    lastWorkingModel: vault.lastWorkingModel || null,
  };
}

export function recordDiscoveredModels(models: string[]): void {
  const vault = readVaultRaw();
  vault.discoveredModels = Array.from(
    new Set(models.map((m) => m.trim()).filter(Boolean))
  );
  writeVaultRaw(vault);
}

export function markModelUnavailable(model: string): void {
  const clean = model.trim();
  if (!clean) return;
  const vault = readVaultRaw();
  const map = { ...(vault.unavailableModels || {}) };
  map[clean] = Date.now();
  vault.unavailableModels = map;
  if (vault.lastWorkingModel === clean) {
    vault.lastWorkingModel = null;
  }
  writeVaultRaw(vault);
}

export function recordLastWorkingModel(model: string): void {
  const clean = model.trim();
  if (!clean) return;
  const vault = readVaultRaw();
  vault.lastWorkingModel = clean;
  if (vault.unavailableModels?.[clean]) {
    delete vault.unavailableModels[clean];
  }
  writeVaultRaw(vault);
}

export function clearGeminiApiKey(): void {
  const vault = readVaultRaw();
  delete vault.geminiKeyEnc;
  vault.geminiVerifiedModel = null;
  vault.geminiLastCheckedAt = null;
  vault.discoveredModels = [];
  vault.unavailableModels = {};
  vault.lastWorkingModel = null;
  writeVaultRaw(vault);
}

export function getGoogleDesktopOAuthConfig(): StoredGoogleDesktopOAuthConfig | null {
  const vault = readVaultRaw();
  const raw = decryptSecret(vault.googleDesktopOAuthEnc);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredGoogleDesktopOAuthConfig>;
    const cleanId =
      typeof parsed.clientId === "string"
        ? parsed.clientId.replace(/[\s"']+/g, "")
        : "";
    if (cleanId) {
      const cleanSecret =
        typeof parsed.clientSecret === "string"
          ? parsed.clientSecret.replace(/[\s"']+/g, "")
          : "";
      return {
        clientId: cleanId,
        clientSecret: cleanSecret || undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveGoogleDesktopOAuthConfig(
  clientId: string,
  clientSecret?: string
): void {
  const cleanId = clientId.replace(/[\s"']+/g, "");
  if (!cleanId.includes(".apps.googleusercontent.com")) {
    throw new Error(
      "Enter a valid Google Desktop OAuth Client ID (ending in .apps.googleusercontent.com)."
    );
  }
  const cleanSecret = (clientSecret || "").replace(/[\s"']+/g, "") || undefined;
  const vault = readVaultRaw();
  vault.googleDesktopOAuthEnc = encryptSecret(
    JSON.stringify({
      clientId: cleanId,
      clientSecret: cleanSecret,
    } satisfies StoredGoogleDesktopOAuthConfig)
  );
  writeVaultRaw(vault);
}

export function clearGoogleDesktopOAuthConfig(): void {
  const vault = readVaultRaw();
  delete vault.googleDesktopOAuthEnc;
  writeVaultRaw(vault);
}

export function getGoogleTokens(): StoredGoogleTokens | null {
  const vault = readVaultRaw();
  const raw = decryptSecret(vault.googleTokensEnc);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredGoogleTokens;
  } catch {
    return null;
  }
}

export function saveGoogleTokens(tokens: StoredGoogleTokens): void {
  const vault = readVaultRaw();
  vault.googleTokensEnc = encryptSecret(JSON.stringify(tokens));
  writeVaultRaw(vault);
}

export function clearGoogleTokens(): void {
  const vault = readVaultRaw();
  delete vault.googleTokensEnc;
  writeVaultRaw(vault);
}

export function syncBundledDesktopOAuthConfig(envDesktopClientId?: string): void {
  const cleanEnvId = (envDesktopClientId || "").replace(/[\s"']+/g, "");
  if (!cleanEnvId) return;
  const vault = readVaultRaw();
  if (vault.lastBundledOAuthClientId !== cleanEnvId) {
    vault.lastBundledOAuthClientId = cleanEnvId;
    delete vault.googleDesktopOAuthEnc;
    const rawTokens = decryptSecret(vault.googleTokensEnc);
    if (rawTokens) {
      try {
        const tokens = JSON.parse(rawTokens) as Partial<StoredGoogleTokens>;
        if (
          tokens.clientId &&
          tokens.clientId !== cleanEnvId &&
          tokens.clientId !== "web-studio-bridge"
        ) {
          delete vault.googleTokensEnc;
        }
      } catch {
        delete vault.googleTokensEnc;
      }
    }
    writeVaultRaw(vault);
  }
}

export function getVaultPublicStatus(
  envDesktopClientId?: string,
  envDesktopClientSecret?: string
) {
  syncBundledDesktopOAuthConfig(envDesktopClientId);
  const cleanEnvId = (envDesktopClientId || "").replace(/[\s"']+/g, "");
  const cleanEnvSecret = (envDesktopClientSecret || "").replace(/[\s"']+/g, "");
  const vault = readVaultRaw();
  const key = decryptSecret(vault.geminiKeyEnc);
  const google = getGoogleTokens();
  const oauthCfg = getGoogleDesktopOAuthConfig();
  const activeClientId = oauthCfg?.clientId || cleanEnvId || null;
  const oauthSource: "custom" | "bundled" | "none" = oauthCfg?.clientId
    ? "custom"
    : cleanEnvId
      ? "bundled"
      : "none";
  const hasGoogleDesktopSecret = oauthCfg?.clientId
    ? Boolean(
        oauthCfg.clientSecret || (oauthCfg.clientId === cleanEnvId && cleanEnvSecret)
      )
    : Boolean(cleanEnvSecret);

  return {
    encryptionAvailable: safeStorage.isEncryptionAvailable(),
    hasGeminiKey: Boolean(key),
    geminiKeyPreview: maskApiKey(key),
    geminiVerifiedModel: vault.geminiVerifiedModel || null,
    geminiLastCheckedAt: vault.geminiLastCheckedAt || null,
    discoveredModels: vault.discoveredModels || [],
    googleConnected: Boolean(google?.accessToken),
    googleUserEmail: google?.email || null,
    googleClientIdConfigured: Boolean(activeClientId),
    googleDesktopClientIdPreview: maskApiKey(activeClientId),
    hasGoogleDesktopSecret,
    oauthSource,
  };
}
