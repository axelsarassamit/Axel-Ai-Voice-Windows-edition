import { contextBridge, ipcRenderer } from "electron";

const bridge = {
  isDesktop: true as const,
  platform: process.platform,
  appVersion: "2.2.1",

  // Window chrome controls
  minimizeWindow: () => ipcRenderer.invoke("window:minimize"),
  toggleMaximizeWindow: () => ipcRenderer.invoke("window:toggle-maximize"),
  closeWindow: () => ipcRenderer.invoke("window:close"),
  isWindowMaximized: () => ipcRenderer.invoke("window:is-maximized"),
  onWindowMaximizedChange: (cb: (maximized: boolean) => void) => {
    const listener = (_evt: Electron.IpcRendererEvent, maximized: boolean) =>
      cb(maximized);
    ipcRenderer.on("window:maximized-changed", listener);
    return () => ipcRenderer.removeListener("window:maximized-changed", listener);
  },

  // Global hotkey & Quick Rewrite Overlay
  getHotkey: () => ipcRenderer.invoke("hotkey:get"),
  setHotkey: (accelerator: string) =>
    ipcRenderer.invoke("hotkey:set", accelerator),
  onQuickRewriteTrigger: (
    cb: (payload: {
      text: string;
      action?: string;
      autoRun?: boolean;
      triggeredAt: string;
      sourceAppHint?: string;
    }) => void
  ) => {
    const listener = (
      _evt: Electron.IpcRendererEvent,
      payload: {
        text: string;
        action?: string;
        autoRun?: boolean;
        triggeredAt: string;
        sourceAppHint?: string;
      }
    ) => cb(payload);
    ipcRenderer.on("quick-rewrite:trigger", listener);
    return () => ipcRenderer.removeListener("quick-rewrite:trigger", listener);
  },
  replaceSelection: (text: string) =>
    ipcRenderer.invoke("quick-rewrite:replace", text),
  copyToClipboard: (text: string) => ipcRenderer.invoke("clipboard:write", text),
  triggerQuickRewriteTest: () => ipcRenderer.invoke("quick-rewrite:test"),

  // Windows Right-Click Shell & Chromium Extension Integration
  getShellContextStatus: () => ipcRenderer.invoke("shell:context-status"),
  setExplorerContextMenu: (enabled: boolean) =>
    ipcRenderer.invoke("shell:set-explorer-menu", enabled),
  openBrowserExtensionFolder: () =>
    ipcRenderer.invoke("shell:open-extension-folder"),

  // Local Gemini Skill (`match-my-writing-style`) Two-Way Sync & File Watcher
  getLocalSkillSyncStatus: () => ipcRenderer.invoke("skill:status"),
  writeLocalSkillFiles: (files: {
    skillMarkdown: string;
    voiceRulesMarkdown: string;
    voicePacksJson: string;
  }) => ipcRenderer.invoke("skill:write", files),
  readLocalSkillFile: () => ipcRenderer.invoke("skill:read"),
  updateLocalSkillConfig: (patch: {
    autoSyncLocal?: boolean;
    mirrorAgentsDir?: boolean;
    customSkillDir?: string | null;
  }) => ipcRenderer.invoke("skill:update-config", patch),
  pickCustomSkillFolder: () => ipcRenderer.invoke("skill:pick-folder"),
  openLocalSkillFolder: (targetId?: "gemini" | "agents" | "custom") =>
    ipcRenderer.invoke("skill:open-folder", targetId),
  onLocalSkillChanged: (
    cb: (evt: {
      content: string;
      sourcePath: string;
      modifiedTime: string;
    }) => void
  ) => {
    const listener = (
      _evt: Electron.IpcRendererEvent,
      payload: {
        content: string;
        sourcePath: string;
        modifiedTime: string;
      }
    ) => cb(payload);
    ipcRenderer.on("skill:external-changed", listener);
    return () => ipcRenderer.removeListener("skill:external-changed", listener);
  },

  // Windows DPAPI Credential Vault & Personal Gemini Connection
  getVaultStatus: () => ipcRenderer.invoke("vault:status"),
  saveGeminiApiKey: (apiKey: string) =>
    ipcRenderer.invoke("vault:save-gemini-key", apiKey),
  clearGeminiApiKey: () => ipcRenderer.invoke("vault:clear-gemini-key"),
  saveGoogleDesktopOAuth: (clientId: string, clientSecret?: string) =>
    ipcRenderer.invoke("vault:save-google-oauth", { clientId, clientSecret }),
  clearGoogleDesktopOAuth: () =>
    ipcRenderer.invoke("vault:clear-google-oauth"),
  testGeminiConnection: (model?: string) =>
    ipcRenderer.invoke("gemini:test", model),
  openExternalUrl: (url: string) => ipcRenderer.invoke("shell:open-external", url),

  // Direct Gemini SDK execution in Electron main process
  startWriterStream: (req: unknown) =>
    ipcRenderer.invoke("gemini:stream-start", req),
  cancelWriterStream: (requestId: string) =>
    ipcRenderer.invoke("gemini:stream-cancel", requestId),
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
  ) => {
    const listener = (
      _evt: Electron.IpcRendererEvent,
      payload: {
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
      }
    ) => cb(payload);
    ipcRenderer.on("gemini:stream-event", listener);
    return () => ipcRenderer.removeListener("gemini:stream-event", listener);
  },
  trainVoiceDirect: (req: unknown) => ipcRenderer.invoke("gemini:train-voice", req),
  extractImageSamplesDirect: (req: unknown) =>
    ipcRenderer.invoke("gemini:extract-image", req),

  // Direct Google OAuth Loopback (Drive + Gmail) & Web Studio Bridge
  signInGoogleLoopback: (options?: {
    clientId?: string;
    clientSecret?: string;
    includeGmail?: boolean;
  }) => ipcRenderer.invoke("google:sign-in", options),
  signInGoogleViaStudioBridge: (options?: { studioUrl?: string }) =>
    ipcRenderer.invoke("google:sign-in-bridge", options),
  getGoogleAccessToken: () => ipcRenderer.invoke("google:get-token"),
  signOutGoogleLoopback: () => ipcRenderer.invoke("google:sign-out"),

  // Local licensing docs & in-app update check
  getLicensingDocs: () => ipcRenderer.invoke("app:licensing"),
  checkForUpdates: () => ipcRenderer.invoke("app:check-updates"),
};

contextBridge.exposeInMainWorld("axelDesktop", bridge);
