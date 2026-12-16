import type { VoicePack, VoiceTraits } from "./voicePack";

export interface DesktopVaultStatus {
  encryptionAvailable: boolean;
  hasGeminiKey: boolean;
  geminiKeyPreview: string | null;
  geminiVerifiedModel: string | null;
  geminiLastCheckedAt: string | null;
  discoveredModels?: string[];
  googleConnected: boolean;
  googleUserEmail: string | null;
  googleClientIdConfigured: boolean;
  googleDesktopClientIdPreview?: string | null;
  hasGoogleDesktopSecret?: boolean;
  oauthSource?: "custom" | "bundled" | "none";
}

export interface DesktopUpdateCheckResult {
  ok: boolean;
  currentVersion: string;
  hasUpdate: boolean;
  latestVersion?: string;
  releaseUrl?: string;
  downloadUrl?: string;
  privateRepoNotice?: string;
  error?: string;
}

export interface DesktopQuickRewritePayload {
  text: string;
  action?: string;
  autoRun?: boolean;
  triggeredAt: string;
  sourceAppHint?: string;
}

export interface DesktopShellContextStatus {
  protocolRegistered: boolean;
  explorerMenuRegistered: boolean;
  extensionFolderPath: string | null;
  isWindowsStore: boolean;
  distributionChannel: "microsoft-store" | "windows-installer" | "portable";
}

export interface DesktopHotkeyResult {
  ok: boolean;
  accelerator: string;
  error?: string;
}

export interface DesktopGeminiTestResult {
  ok: boolean;
  model?: string;
  latencyMs?: number;
  discoveredModels?: string[];
  error?: string;
}

export interface DesktopStreamRequest {
  requestId: string;
  text: string;
  action: string;
  voice: string;
  profile: string;
  customInstruction: string;
  axelStyle: string;
  customVoicePack?: VoicePack | null;
  model: string;
  imageBase64?: string;
  imageMimeType?: string;
}

export interface DesktopTrainVoiceRequest {
  voiceName: string;
  roleTag: string;
  traits: VoiceTraits;
  bannedTerms: string[];
  samples: string[];
  channelSummary?: string;
  existingPack?: VoicePack | null;
  refinementFeedback?: string;
  model: string;
}

export interface DesktopLocalSkillSyncConfig {
  autoSyncLocal: boolean;
  mirrorAgentsDir: boolean;
  customSkillDir: string | null;
}

export interface DesktopLocalSkillTargetInfo {
  id: "gemini" | "agents" | "custom";
  label: string;
  dirPath: string;
  exists: boolean;
  modifiedTime: string | null;
}

export interface DesktopLocalSkillSyncStatus {
  config: DesktopLocalSkillSyncConfig;
  targets: DesktopLocalSkillTargetInfo[];
  watcherActive: boolean;
  lastSyncedAt: string | null;
}

export interface DesktopExternalSkillChange {
  content: string;
  sourcePath: string;
  modifiedTime: string;
}

export interface DesktopBridge {
  readonly isDesktop: true;
  readonly platform: string;
  readonly appVersion: string;

  // Window chrome controls
  minimizeWindow: () => Promise<void>;
  toggleMaximizeWindow: () => Promise<boolean>;
  closeWindow: () => Promise<void>;
  isWindowMaximized: () => Promise<boolean>;
  onWindowMaximizedChange: (cb: (maximized: boolean) => void) => () => void;

  // Global hotkey & Quick Rewrite Overlay
  getHotkey: () => Promise<string>;
  setHotkey: (accelerator: string) => Promise<DesktopHotkeyResult>;
  onQuickRewriteTrigger: (
    cb: (payload: DesktopQuickRewritePayload) => void
  ) => () => void;
  replaceSelection: (text: string) => Promise<{ ok: boolean; error?: string }>;
  copyToClipboard: (text: string) => Promise<void>;
  triggerQuickRewriteTest: () => Promise<void>;

  // Windows Right-Click Context Menu & Browser Extension Integration
  getShellContextStatus: () => Promise<DesktopShellContextStatus>;
  setExplorerContextMenu: (
    enabled: boolean
  ) => Promise<{ ok: boolean; status?: DesktopShellContextStatus; error?: string }>;
  openBrowserExtensionFolder: () => Promise<{ ok: boolean; path?: string; error?: string }>;

  // Local Gemini Skill (`match-my-writing-style`) Two-Way Sync & File Watcher
  getLocalSkillSyncStatus: () => Promise<DesktopLocalSkillSyncStatus>;
  writeLocalSkillFiles: (files: {
    skillMarkdown: string;
    voiceRulesMarkdown: string;
    voicePacksJson: string;
  }) => Promise<{
    ok: boolean;
    writtenDirs: string[];
    status: DesktopLocalSkillSyncStatus;
    error?: string;
  }>;
  readLocalSkillFile: () => Promise<{
    ok: boolean;
    content?: string;
    sourcePath?: string;
    modifiedTime?: string;
    error?: string;
  }>;
  updateLocalSkillConfig: (
    patch: Partial<DesktopLocalSkillSyncConfig>
  ) => Promise<DesktopLocalSkillSyncStatus>;
  pickCustomSkillFolder: () => Promise<{
    ok: boolean;
    canceled?: boolean;
    status: DesktopLocalSkillSyncStatus;
  }>;
  openLocalSkillFolder: (
    targetId?: "gemini" | "agents" | "custom"
  ) => Promise<{ ok: boolean; path?: string; error?: string }>;
  onLocalSkillChanged: (
    cb: (evt: DesktopExternalSkillChange) => void
  ) => () => void;

  // Windows DPAPI Credential Vault & Personal Gemini Connection
  getVaultStatus: () => Promise<DesktopVaultStatus>;
  saveGeminiApiKey: (
    apiKey: string
  ) => Promise<{ ok: boolean; status?: DesktopVaultStatus; error?: string }>;
  clearGeminiApiKey: () => Promise<DesktopVaultStatus>;
  saveGoogleDesktopOAuth: (
    clientId: string,
    clientSecret?: string
  ) => Promise<{ ok: boolean; status?: DesktopVaultStatus; error?: string }>;
  clearGoogleDesktopOAuth: () => Promise<DesktopVaultStatus>;
  testGeminiConnection: (model?: string) => Promise<DesktopGeminiTestResult>;
  openExternalUrl: (url: string) => Promise<void>;

  // Direct Gemini SDK execution in Electron main process
  startWriterStream: (req: DesktopStreamRequest) => Promise<void>;
  cancelWriterStream: (requestId: string) => Promise<void>;
  onWriterStreamEvent: (
    cb: (evt: {
      requestId: string;
      type: "chunk" | "done" | "error";
      text?: string;
      model?: string;
      incomplete?: boolean;
      usage?: {
        promptTokens: number;
        outputTokens: number;
        thinkingTokens: number;
      };
      error?: string;
    }) => void
  ) => () => void;
  trainVoiceDirect: (
    req: DesktopTrainVoiceRequest
  ) => Promise<{ pack: VoicePack; model: string }>;
  extractImageSamplesDirect: (req: {
    imageBase64: string;
    imageMimeType: string;
    senderHint?: string;
    model?: string;
  }) => Promise<{ samples: string[]; model: string }>;

  // Direct Google OAuth Loopback (Drive + Gmail) & Web Studio Bridge
  signInGoogleLoopback: (options?: {
    clientId?: string;
    clientSecret?: string;
    includeGmail?: boolean;
  }) => Promise<{
    ok: boolean;
    email?: string;
    accessToken?: string;
    needsDesktopOAuthSetup?: boolean;
    error?: string;
  }>;
  signInGoogleViaStudioBridge: (options?: {
    studioUrl?: string;
  }) => Promise<{
    ok: boolean;
    email?: string;
    accessToken?: string;
    error?: string;
  }>;
  getGoogleAccessToken: () => Promise<{
    accessToken: string | null;
    email: string | null;
    error?: string;
  }>;
  signOutGoogleLoopback: () => Promise<void>;

  // Local licensing docs & in-app update check
  getLicensingDocs: () => Promise<{ eula: string; notices: string }>;
  checkForUpdates: () => Promise<DesktopUpdateCheckResult>;
}

declare global {
  interface Window {
    axelDesktop?: DesktopBridge;
  }
}

export function getDesktopBridge(): DesktopBridge | null {
  if (typeof window !== "undefined" && window.axelDesktop?.isDesktop) {
    return window.axelDesktop;
  }
  return null;
}

export function isElectronDesktop(): boolean {
  return getDesktopBridge() !== null;
}
