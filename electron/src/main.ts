import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  shell,
  Tray,
} from "electron";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  extractImageSamplesDirect,
  streamWriterDirect,
  testGeminiConnectionDirect,
  trainVoiceDirect,
  type DesktopVoicePack,
  type DesktopVoiceTraits,
} from "./geminiDirect";
import {
  getValidGoogleAccessToken,
  signInGoogleLoopback,
  signInViaWebStudioBridge,
} from "./oauthLoopback";
import {
  clearGeminiApiKey,
  clearGoogleDesktopOAuthConfig,
  clearGoogleTokens,
  getGeminiApiKey,
  getGoogleDesktopOAuthConfig,
  getSavedHotkey,
  getVaultPublicStatus,
  recordGeminiVerification,
  saveGeminiApiKey,
  saveGoogleDesktopOAuthConfig,
  saveHotkey,
  syncBundledDesktopOAuthConfig,
} from "./vault";
import {
  getLocalSkillSyncStatus,
  openLocalSkillFolder,
  pickCustomSkillFolder,
  readNewestLocalSkillFile,
  saveSkillSyncConfig,
  startSkillWatchers,
  stopSkillWatchers,
  writeLocalSkillFiles,
  type LocalSkillSyncConfig,
} from "./skillSync";

const PROTOCOL_SCHEME = "axel-writer";
const IS_WINDOWS_STORE = Boolean(process.windowsStore);
const VALID_ACTIONS = new Set([
  "rewrite",
  "answer",
  "shorter",
  "fix_english",
  "translate",
  "custom",
]);
const ENV_GOOGLE_DESKTOP_CLIENT_ID = (
  process.env.GOOGLE_DESKTOP_CLIENT_ID || ""
).replace(/[\s"']+/g, "");
const ENV_GOOGLE_DESKTOP_CLIENT_SECRET = (
  process.env.GOOGLE_DESKTOP_CLIENT_SECRET || ""
).replace(/[\s"']+/g, "");

function getDistributionChannel():
  | "microsoft-store"
  | "windows-installer"
  | "portable" {
  if (IS_WINDOWS_STORE) return "microsoft-store";
  if (process.env.PORTABLE_EXECUTABLE_DIR) return "portable";
  return "windows-installer";
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let activeHotkey = "";
let pendingLaunchPayload: {
  text: string;
  action?: string;
  autoRun?: boolean;
  sourceAppHint?: string;
} | null = null;
const abortedStreams = new Set<string>();

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function runExecFile(
  command: string,
  args: string[],
  timeout = 3000
): Promise<{ ok: boolean; stdout: string }> {
  return new Promise((resolve) => {
    execFile(command, args, { timeout }, (err, stdout) => {
      resolve({ ok: !err, stdout: String(stdout || "") });
    });
  });
}

/**
 * Triggers a clean Ctrl+C or Ctrl+V on Windows using built-in Windows Forms SendKeys
 * without requiring native C++ addon compilation.
 */
async function sendWindowsKeystroke(keys: "^c" | "^v"): Promise<void> {
  if (process.platform !== "win32") return;
  const script = `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${keys}')`;
  await runExecFile("powershell.exe", [
    "-NoProfile",
    "-NonInteractive",
    "-WindowStyle",
    "Hidden",
    "-Command",
    script,
  ]);
}

function dispatchQuickRewrite(payload: {
  text: string;
  action?: string;
  autoRun?: boolean;
  sourceAppHint?: string;
}): void {
  const safeAction =
    payload.action && VALID_ACTIONS.has(payload.action)
      ? payload.action
      : "rewrite";
  const fullPayload = {
    text: payload.text.trim(),
    action: safeAction,
    autoRun: Boolean(payload.autoRun),
    sourceAppHint: payload.sourceAppHint,
    triggeredAt: new Date().toISOString(),
  };

  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isLoading()) {
    pendingLaunchPayload = fullPayload;
    return;
  }

  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send("quick-rewrite:trigger", fullPayload);
}

/**
 * Parses deep links (`axel-writer://rewrite?action=shorter&text=...`) or Windows Explorer right-click file paths.
 */
function handleIncomingCommandArgs(argv: string[]): void {
  // 1. Check for axel-writer:// deep link from Chrome/Edge right-click extension
  const deepLink = argv.find((arg) =>
    arg.toLowerCase().startsWith(`${PROTOCOL_SCHEME}://`)
  );
  if (deepLink) {
    try {
      const parsed = new URL(deepLink);
      const rawAction = parsed.searchParams.get("action") || "rewrite";
      const useClipboard = parsed.searchParams.get("useClipboard") === "1";
      const textParam = parsed.searchParams.get("text") || "";
      const text = useClipboard
        ? clipboard.readText().trim() || textParam
        : textParam || clipboard.readText().trim();

      dispatchQuickRewrite({
        text,
        action: VALID_ACTIONS.has(rawAction) ? rawAction : "rewrite",
        autoRun: rawAction !== "custom" && rawAction !== "translate",
        sourceAppHint: "Browser Right-Click",
      });
      return;
    } catch {
      // Ignore malformed URLs
    }
  }

  // 2. Check for --rewrite-file <path> launched via Windows Explorer right-click menu on .txt/.md
  const fileFlagIdx = argv.indexOf("--rewrite-file");
  if (fileFlagIdx >= 0 && argv[fileFlagIdx + 1]) {
    const filePath = path.resolve(argv[fileFlagIdx + 1]);
    const ext = path.extname(filePath).toLowerCase();
    if ([".txt", ".md", ".log"].includes(ext) && fs.existsSync(filePath)) {
      try {
        const content = fs.readFileSync(filePath, "utf-8").slice(0, 12000);
        dispatchQuickRewrite({
          text: content,
          action: "rewrite",
          autoRun: false,
          sourceAppHint: path.basename(filePath),
        });
      } catch {
        // Ignore unreadable file
      }
    }
  }
}

async function captureSelectionAndOpenQuickRewrite(): Promise<void> {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  const previousClipboard = clipboard.readText();
  const sentinel = `__AXEL_CAPTURE_${Date.now()}__`;

  if (process.platform === "win32") {
    clipboard.writeText(sentinel);
    await sendWindowsKeystroke("^c");
    await delay(140);
  }

  let captured = clipboard.readText();
  if (captured === sentinel) {
    clipboard.writeText(previousClipboard);
    captured = previousClipboard;
  }

  dispatchQuickRewrite({
    text: captured,
    action: "rewrite",
    autoRun: false,
    sourceAppHint: "Global Hotkey",
  });
}

function registerGlobalHotkey(accelerator: string): {
  ok: boolean;
  accelerator: string;
  error?: string;
} {
  const clean = accelerator.trim();
  if (!clean) {
    return {
      ok: false,
      accelerator: activeHotkey,
      error: "Shortcut cannot be empty.",
    };
  }

  const previous = activeHotkey;
  if (previous) globalShortcut.unregister(previous);

  try {
    const registered = globalShortcut.register(clean, () => {
      void captureSelectionAndOpenQuickRewrite();
    });
    if (!registered) {
      if (previous) {
        globalShortcut.register(previous, () => {
          void captureSelectionAndOpenQuickRewrite();
        });
      }
      return {
        ok: false,
        accelerator: previous,
        error: `"${clean}" is already in use by Windows or another app. Pick a different key combination.`,
      };
    }

    activeHotkey = clean;
    saveHotkey(clean);
    return { ok: true, accelerator: clean };
  } catch (err) {
    if (previous) {
      globalShortcut.register(previous, () => {
        void captureSelectionAndOpenQuickRewrite();
      });
    }
    return {
      ok: false,
      accelerator: previous,
      error:
        err instanceof Error
          ? err.message
          : `Could not register shortcut "${clean}".`,
    };
  }
}

function resolveAppIndexHtml(): string {
  const packaged = path.join(__dirname, "..", "app-dist", "index.html");
  if (fs.existsSync(packaged)) return packaged;
  return path.join(__dirname, "..", "..", "dist", "index.html");
}

function resolveAppIcon(): string | undefined {
  const candidates = [
    path.join(__dirname, "..", "assets", "pwa-512x512.png"),
    path.join(__dirname, "..", "..", "public", "pwa-512x512.png"),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function resolveExtensionFolder(): string | null {
  const candidates = [
    path.join(process.resourcesPath || "", "extensions", "chromium-context-menu"),
    path.join(__dirname, "..", "..", "extensions", "chromium-context-menu"),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

const EXPLORER_EXTENSIONS = [".txt", ".md"];

async function isExplorerContextMenuInstalled(): Promise<boolean> {
  if (process.platform !== "win32") return false;
  const check = await runExecFile("reg.exe", [
    "query",
    "HKCU\\Software\\Classes\\SystemFileAssociations\\.txt\\shell\\AxelAIWriter",
  ]);
  return check.ok;
}

async function setExplorerContextMenuInstalled(
  enabled: boolean
): Promise<{ ok: boolean; error?: string }> {
  if (process.platform !== "win32") {
    return { ok: false, error: "Windows Explorer menus are only available on Windows." };
  }
  if (IS_WINDOWS_STORE) {
    return {
      ok: false,
      error:
        "Microsoft Store apps run inside Windows AppContainer security. Use the Windows Setup Installer (.exe) for Explorer file menus, or use the Chrome/Edge right-click extension and global hotkey.",
    };
  }

  for (const ext of EXPLORER_EXTENSIONS) {
    const keyBase = `HKCU\\Software\\Classes\\SystemFileAssociations\\${ext}\\shell\\AxelAIWriter`;
    if (enabled) {
      const cmdValue = `"${process.execPath}" --rewrite-file "%1"`;
      const r1 = await runExecFile("reg.exe", [
        "add",
        keyBase,
        "/ve",
        "/d",
        "Rewrite with Axel AI Writer",
        "/f",
      ]);
      const r2 = await runExecFile("reg.exe", [
        "add",
        keyBase,
        "/v",
        "Icon",
        "/d",
        `"${process.execPath}",0`,
        "/f",
      ]);
      const r3 = await runExecFile("reg.exe", [
        "add",
        `${keyBase}\\command`,
        "/ve",
        "/d",
        cmdValue,
        "/f",
      ]);
      if (!r1.ok || !r2.ok || !r3.ok) {
        return {
          ok: false,
          error: "Could not register Windows Explorer context menu.",
        };
      }
    } else {
      await runExecFile("reg.exe", ["delete", keyBase, "/f"]);
    }
  }
  return { ok: true };
}

function createSystemTray(): void {
  const iconPath = resolveAppIcon();
  if (!iconPath) return;

  const img = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip("Axel AI Writer — Ready for Right-Click & Hotkey");

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Quick Rewrite Clipboard",
      click: () => {
        dispatchQuickRewrite({
          text: clipboard.readText(),
          action: "rewrite",
          autoRun: false,
          sourceAppHint: "System Tray",
        });
      },
    },
    {
      label: "Open Axel AI Writer Studio",
      click: () => {
        if (!mainWindow) return;
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      },
    },
    { type: "separator" },
    {
      label: "Quit Axel AI Writer",
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on("double-click", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });
}

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 760,
    minHeight: 580,
    frame: false,
    titleBarStyle: "hidden",
    backgroundColor: "#070B12",
    icon: resolveAppIcon(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
    if (pendingLaunchPayload) {
      const next = pendingLaunchPayload;
      pendingLaunchPayload = null;
      dispatchQuickRewrite(next);
    }
  });

  // Native Electron right-click fallback (e.g., Shift+Right-Click) with Axel AI Writer rewrite submenu
  mainWindow.webContents.on("context-menu", (_evt, params) => {
    const selected = (params.selectionText || "").trim();
    const template: Electron.MenuItemConstructorOptions[] = [];

    if (selected) {
      template.push(
        {
          label: "Axel AI Writer",
          submenu: [
            {
              label: "Rewrite with Axel",
              click: () =>
                dispatchQuickRewrite({
                  text: selected,
                  action: "rewrite",
                  autoRun: true,
                }),
            },
            {
              label: "Make shorter",
              click: () =>
                dispatchQuickRewrite({
                  text: selected,
                  action: "shorter",
                  autoRun: true,
                }),
            },
            {
              label: "Fix English & grammar",
              click: () =>
                dispatchQuickRewrite({
                  text: selected,
                  action: "fix_english",
                  autoRun: true,
                }),
            },
            {
              label: "Draft reply",
              click: () =>
                dispatchQuickRewrite({
                  text: selected,
                  action: "answer",
                  autoRun: true,
                }),
            },
            {
              label: "Translate…",
              click: () =>
                dispatchQuickRewrite({
                  text: selected,
                  action: "translate",
                  autoRun: false,
                }),
            },
            {
              label: "Custom instruction…",
              click: () =>
                dispatchQuickRewrite({
                  text: selected,
                  action: "custom",
                  autoRun: false,
                }),
            },
          ],
        },
        { type: "separator" }
      );
    }

    if (params.isEditable) {
      template.push(
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { type: "separator" },
        { role: "selectAll" }
      );
    } else if (selected) {
      template.push({ role: "copy" });
    }

    if (template.length > 0 && mainWindow) {
      Menu.buildFromTemplate(template).popup({ window: mainWindow });
    }
  });

  mainWindow.on("close", (e) => {
    // Minimize cleanly to tray so right-click deep-links & global hotkey stay instant
    if (!isQuitting && tray) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on("maximize", () => {
    mainWindow?.webContents.send("window:maximized-changed", true);
  });
  mainWindow.on("unmaximize", () => {
    mainWindow?.webContents.send("window:maximized-changed", false);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  const devUrl = process.env.AXEL_DESKTOP_DEV_URL;
  if (devUrl && devUrl.startsWith("http://127.0.0.1:")) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(resolveAppIndexHtml());
  }
}

function registerIpcHandlers(): void {
  // Window controls
  ipcMain.handle("window:minimize", () => {
    mainWindow?.minimize();
  });
  ipcMain.handle("window:toggle-maximize", () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle("window:close", () => {
    mainWindow?.close();
  });
  ipcMain.handle("window:is-maximized", () => {
    return mainWindow?.isMaximized() ?? false;
  });

  // Global Hotkey & Quick Rewrite
  ipcMain.handle("hotkey:get", () => activeHotkey || getSavedHotkey());
  ipcMain.handle("hotkey:set", (_evt, accelerator: unknown) => {
    if (typeof accelerator !== "string") {
      return { ok: false, accelerator: activeHotkey, error: "Invalid shortcut." };
    }
    return registerGlobalHotkey(accelerator);
  });
  ipcMain.handle("clipboard:write", (_evt, text: unknown) => {
    if (typeof text === "string") {
      clipboard.writeText(text);
    }
  });
  ipcMain.handle("quick-rewrite:replace", async (_evt, text: unknown) => {
    if (typeof text !== "string" || !text.trim()) {
      return { ok: false, error: "Nothing to replace." };
    }
    clipboard.writeText(text);
    if (process.platform === "win32" && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.minimize();
      await delay(180);
      await sendWindowsKeystroke("^v");
      return { ok: true };
    }
    return { ok: true };
  });
  ipcMain.handle("quick-rewrite:test", () => {
    const sample =
      clipboard.readText().trim() ||
      "Hey team, just wanted to circle back and leverage our synergies to touch base on the Q3 deliverable ASAP.";
    dispatchQuickRewrite({
      text: sample,
      action: "rewrite",
      autoRun: false,
      sourceAppHint: "Preview",
    });
  });

  // Windows Right-Click Shell & Chromium Extension Integration
  ipcMain.handle("shell:context-status", async () => {
    return {
      protocolRegistered:
        IS_WINDOWS_STORE || app.isDefaultProtocolClient(PROTOCOL_SCHEME),
      explorerMenuRegistered: await isExplorerContextMenuInstalled(),
      extensionFolderPath: resolveExtensionFolder(),
      isWindowsStore: IS_WINDOWS_STORE,
      distributionChannel: getDistributionChannel(),
    };
  });

  ipcMain.handle("shell:set-explorer-menu", async (_evt, enabled: unknown) => {
    const res = await setExplorerContextMenuInstalled(Boolean(enabled));
    return {
      ok: res.ok,
      error: res.error,
      status: {
        protocolRegistered:
          IS_WINDOWS_STORE || app.isDefaultProtocolClient(PROTOCOL_SCHEME),
        explorerMenuRegistered: await isExplorerContextMenuInstalled(),
        extensionFolderPath: resolveExtensionFolder(),
        isWindowsStore: IS_WINDOWS_STORE,
        distributionChannel: getDistributionChannel(),
      },
    };
  });

  ipcMain.handle("shell:open-extension-folder", async () => {
    const extPath = resolveExtensionFolder();
    if (!extPath) {
      return { ok: false, error: "Browser extension folder was not found." };
    }
    const err = await shell.openPath(extPath);
    if (err) return { ok: false, error: err };
    return { ok: true, path: extPath };
  });

  // Local Gemini Skill (`match-my-writing-style`) Two-Way Sync & Watcher
  ipcMain.handle("skill:status", () => getLocalSkillSyncStatus());
  ipcMain.handle("skill:write", (_evt, files: unknown) => {
    if (
      !files ||
      typeof files !== "object" ||
      typeof (files as { skillMarkdown?: unknown }).skillMarkdown !== "string"
    ) {
      return {
        ok: false,
        writtenDirs: [],
        status: getLocalSkillSyncStatus(),
        error: "Invalid skill payload.",
      };
    }
    const typed = files as {
      skillMarkdown: string;
      voiceRulesMarkdown?: string;
      voicePacksJson?: string;
    };
    return writeLocalSkillFiles({
      skillMarkdown: typed.skillMarkdown,
      voiceRulesMarkdown:
        typeof typed.voiceRulesMarkdown === "string"
          ? typed.voiceRulesMarkdown
          : "",
      voicePacksJson:
        typeof typed.voicePacksJson === "string" ? typed.voicePacksJson : "{}",
    });
  });
  ipcMain.handle("skill:read", () => readNewestLocalSkillFile());
  ipcMain.handle("skill:update-config", (_evt, patch: unknown) => {
    if (!patch || typeof patch !== "object") return getLocalSkillSyncStatus();
    const raw = patch as Record<string, unknown>;
    const cleanPatch: Partial<LocalSkillSyncConfig> = {};
    if (typeof raw.autoSyncLocal === "boolean") {
      cleanPatch.autoSyncLocal = raw.autoSyncLocal;
    }
    if (typeof raw.mirrorAgentsDir === "boolean") {
      cleanPatch.mirrorAgentsDir = raw.mirrorAgentsDir;
    }
    if (raw.customSkillDir === null || typeof raw.customSkillDir === "string") {
      cleanPatch.customSkillDir = raw.customSkillDir;
    }
    saveSkillSyncConfig(cleanPatch);
    return getLocalSkillSyncStatus();
  });
  ipcMain.handle("skill:pick-folder", () => pickCustomSkillFolder(mainWindow));
  ipcMain.handle("skill:open-folder", (_evt, targetId: unknown) => {
    const valid =
      targetId === "agents" || targetId === "custom" ? targetId : "gemini";
    return openLocalSkillFolder(valid);
  });

  // DPAPI Credential Vault & Personal Gemini Connection
  ipcMain.handle("vault:status", () =>
    getVaultPublicStatus(
      ENV_GOOGLE_DESKTOP_CLIENT_ID,
      ENV_GOOGLE_DESKTOP_CLIENT_SECRET
    )
  );
  ipcMain.handle("vault:save-gemini-key", (_evt, apiKey: unknown) => {
    try {
      if (typeof apiKey !== "string") throw new Error("Invalid API key.");
      saveGeminiApiKey(apiKey);
      return {
        ok: true,
        status: getVaultPublicStatus(
          ENV_GOOGLE_DESKTOP_CLIENT_ID,
          ENV_GOOGLE_DESKTOP_CLIENT_SECRET
        ),
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Could not save Gemini key.",
      };
    }
  });
  ipcMain.handle("vault:clear-gemini-key", () => {
    clearGeminiApiKey();
    return getVaultPublicStatus(
      ENV_GOOGLE_DESKTOP_CLIENT_ID,
      ENV_GOOGLE_DESKTOP_CLIENT_SECRET
    );
  });
  ipcMain.handle(
    "vault:save-google-oauth",
    (_evt, payload: { clientId?: unknown; clientSecret?: unknown }) => {
      try {
        if (!payload || typeof payload.clientId !== "string") {
          throw new Error("Google Desktop Client ID is required.");
        }
        saveGoogleDesktopOAuthConfig(
          payload.clientId,
          typeof payload.clientSecret === "string"
            ? payload.clientSecret
            : undefined
        );
        return {
          ok: true,
          status: getVaultPublicStatus(
            ENV_GOOGLE_DESKTOP_CLIENT_ID,
            ENV_GOOGLE_DESKTOP_CLIENT_SECRET
          ),
        };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Could not save Desktop OAuth credentials.",
        };
      }
    }
  );
  ipcMain.handle("vault:clear-google-oauth", () => {
    clearGoogleDesktopOAuthConfig();
    return getVaultPublicStatus(
      ENV_GOOGLE_DESKTOP_CLIENT_ID,
      ENV_GOOGLE_DESKTOP_CLIENT_SECRET
    );
  });
  ipcMain.handle("gemini:test", async (_evt, model?: unknown) => {
    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      return {
        ok: false,
        error: "Connect your Gemini API key first in the Connection Hub.",
      };
    }
    const result = await testGeminiConnectionDirect(
      apiKey,
      typeof model === "string" ? model : undefined
    );
    if (result.ok && result.model) {
      recordGeminiVerification(result.model);
    }
    return result;
  });

  ipcMain.handle("shell:open-external", async (_evt, url: unknown) => {
    if (typeof url === "string" && url.startsWith("https://")) {
      await shell.openExternal(url);
    }
  });

  // Direct Gemini streaming & voice training
  ipcMain.handle(
    "gemini:stream-start",
    async (
      evt,
      req: {
        requestId: string;
        text: string;
        action: string;
        voice: string;
        profile: string;
        customInstruction: string;
        axelStyle: string;
        customVoicePack?: DesktopVoicePack | null;
        model: string;
        imageBase64?: string;
        imageMimeType?: string;
      }
    ) => {
      const apiKey = getGeminiApiKey();
      const requestId = req.requestId;
      abortedStreams.delete(requestId);

      if (!apiKey) {
        evt.sender.send("gemini:stream-event", {
          requestId,
          type: "error",
          error:
            "Your personal Gemini API key is not connected yet. Open Settings -> Connection Hub to add it.",
        });
        return;
      }

      void streamWriterDirect(
        apiKey,
        req,
        () => abortedStreams.has(requestId),
        (partial) => {
          if (!evt.sender.isDestroyed()) {
            evt.sender.send("gemini:stream-event", {
              requestId,
              type: "chunk",
              text: partial,
            });
          }
        }
      )
        .then((done) => {
          if (!abortedStreams.has(requestId) && !evt.sender.isDestroyed()) {
            evt.sender.send("gemini:stream-event", {
              requestId,
              type: "done",
              text: done.text,
              model: done.model,
              incomplete: done.incomplete,
              usage: done.usage,
            });
          }
        })
        .catch((err) => {
          if (!abortedStreams.has(requestId) && !evt.sender.isDestroyed()) {
            evt.sender.send("gemini:stream-event", {
              requestId,
              type: "error",
              error: err instanceof Error ? err.message : String(err),
            });
          }
        })
        .finally(() => {
          abortedStreams.delete(requestId);
        });
    }
  );

  ipcMain.handle("gemini:stream-cancel", (_evt, requestId: unknown) => {
    if (typeof requestId === "string") abortedStreams.add(requestId);
  });

  ipcMain.handle(
    "gemini:train-voice",
    async (
      _evt,
      req: {
        voiceName: string;
        roleTag: string;
        traits: Partial<DesktopVoiceTraits>;
        bannedTerms: string[];
        samples: string[];
        channelSummary?: string;
        existingPack?: DesktopVoicePack | null;
        refinementFeedback?: string;
        model: string;
      }
    ) => {
      const apiKey = getGeminiApiKey();
      if (!apiKey) {
        throw new Error(
          "Connect your personal Gemini API key in Settings -> Connection Hub to train voices."
        );
      }
      return trainVoiceDirect(apiKey, req);
    }
  );

  ipcMain.handle(
    "gemini:extract-image",
    async (
      _evt,
      req: {
        imageBase64: string;
        imageMimeType: string;
        senderHint?: string;
        model?: string;
      }
    ) => {
      const apiKey = getGeminiApiKey();
      if (!apiKey) {
        throw new Error(
          "Connect your personal Gemini API key in Settings -> Connection Hub first."
        );
      }
      return extractImageSamplesDirect(apiKey, req);
    }
  );

  // Direct Google Loopback OAuth (Desktop Client) + Web Studio Bridge fallback
  ipcMain.handle(
    "google:sign-in",
    async (
      _evt,
      options?: {
        clientId?: string;
        clientSecret?: string;
        includeGmail?: boolean;
      }
    ) => {
      try {
        syncBundledDesktopOAuthConfig(ENV_GOOGLE_DESKTOP_CLIENT_ID);
        const savedCfg = getGoogleDesktopOAuthConfig();
        const sanitize = (v?: string) => (v || "").replace(/[\s"']+/g, "");
        const optId = sanitize(options?.clientId);
        const optSecret = sanitize(options?.clientSecret);

        let clientId = "";
        let clientSecret = "";
        if (optId) {
          clientId = optId;
          clientSecret =
            optSecret ||
            (optId === ENV_GOOGLE_DESKTOP_CLIENT_ID ? ENV_GOOGLE_DESKTOP_CLIENT_SECRET : "");
        } else if (savedCfg?.clientId) {
          clientId = savedCfg.clientId;
          clientSecret =
            savedCfg.clientSecret ||
            (clientId === ENV_GOOGLE_DESKTOP_CLIENT_ID ? ENV_GOOGLE_DESKTOP_CLIENT_SECRET : "");
        } else {
          clientId = ENV_GOOGLE_DESKTOP_CLIENT_ID;
          clientSecret = ENV_GOOGLE_DESKTOP_CLIENT_SECRET;
        }

        if (!clientId) {
          return {
            ok: false,
            needsDesktopOAuthSetup: true,
            error:
              "Desktop OAuth Client ID is not configured yet. Add a 'Desktop app' OAuth Client ID from Google Cloud Console below, or click 'Quick Sign-In via Web Studio'.",
          };
        }

        const stored = await signInGoogleLoopback({
          clientId,
          clientSecret: clientSecret || undefined,
          includeGmail: options?.includeGmail ?? true,
        });
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        }
        return {
          ok: true,
          email: stored.email,
          accessToken: stored.accessToken,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Google sign-in failed.";
        const savedCfg = getGoogleDesktopOAuthConfig();
        if (
          (msg.includes("deleted_client") || msg.includes("invalid_client")) &&
          !options?.clientId?.trim() &&
          savedCfg?.clientId &&
          ENV_GOOGLE_DESKTOP_CLIENT_ID &&
          savedCfg.clientId !== ENV_GOOGLE_DESKTOP_CLIENT_ID
        ) {
          clearGoogleDesktopOAuthConfig();
          return {
            ok: false,
            error:
              "Cleared outdated custom Desktop OAuth override. Click 'Sign in with Google' again to use the updated built-in OAuth client.",
          };
        }
        return {
          ok: false,
          error: msg,
        };
      }
    }
  );

  ipcMain.handle(
    "google:sign-in-bridge",
    async (_evt, options?: { studioUrl?: string }) => {
      try {
        const stored = await signInViaWebStudioBridge({
          studioUrl:
            typeof options?.studioUrl === "string"
              ? options.studioUrl
              : undefined,
        });
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        }
        return {
          ok: true,
          email: stored.email,
          accessToken: stored.accessToken,
        };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Web Studio sign-in bridge failed.",
        };
      }
    }
  );

  ipcMain.handle("google:get-token", async () => getValidGoogleAccessToken());
  ipcMain.handle("google:sign-out", () => clearGoogleTokens());

  // Licensing docs
  ipcMain.handle("app:licensing", () => {
    const readDoc = (filename: string, fallback: string) => {
      const paths = [
        path.join(__dirname, "..", "licensing", filename),
        path.join(__dirname, "..", "..", filename),
      ];
      for (const p of paths) {
        if (fs.existsSync(p)) {
          try {
            return fs.readFileSync(p, "utf-8");
          } catch {
            // continue
          }
        }
      }
      return fallback;
    };
    return {
      eula: readDoc("EULA.md", "See EULA.md in the Axel AI Writer repository."),
      notices: readDoc("THIRD_PARTY_NOTICES.md", ""),
    };
  });

  // In-app update check against GitHub Releases
  ipcMain.handle("app:check-updates", async () => {
    const currentVersion = app.getVersion() || "2.2.1";
    const parseSemver = (v: string) => {
      const match = v.trim().match(/(\d+)\.(\d+)\.(\d+)/);
      return match
        ? [Number(match[1]), Number(match[2]), Number(match[3])]
        : [0, 0, 0];
    };
    const isNewer = (candidate: string, current: string) => {
      const a = parseSemver(candidate);
      const b = parseSemver(current);
      for (let i = 0; i < 3; i++) {
        if (a[i] !== b[i]) return a[i] > b[i];
      }
      return false;
    };

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      const res = await fetch(
        "https://api.github.com/repos/axelsarassamit/Axel-Ai-Voice-Windows-edition/releases",
        {
          headers: {
            Accept: "application/vnd.github+json",
            "User-Agent": `Axel-AI-Writer-Desktop/${currentVersion}`,
          },
          signal: controller.signal,
        }
      ).finally(() => clearTimeout(timer));

      if (res.status === 404 || res.status === 401 || res.status === 403) {
        return {
          ok: true,
          currentVersion,
          hasUpdate: false,
          privateRepoNotice:
            "Private repository — in-app GitHub release checks activate automatically if made public, or download builds from your GitHub Actions releases.",
        };
      }

      if (!res.ok) {
        return {
          ok: false,
          currentVersion,
          hasUpdate: false,
          error: `GitHub Releases returned HTTP ${res.status}`,
        };
      }

      const releases = (await res.json()) as Array<{
        tag_name?: string;
        html_url?: string;
        assets?: Array<{ name?: string; browser_download_url?: string }>;
      }>;

      let bestVer = currentVersion;
      let bestReleaseUrl = "";
      let bestDownloadUrl = "";

      for (const rel of releases || []) {
        const tagVer = (rel.tag_name || "").replace(/^v/i, "");
        const setupAsset = (rel.assets || []).find((a) =>
          /Axel-AI-Writer-Setup-.*\.exe$/i.test(a.name || "")
        );
        const assetVer = setupAsset?.name?.match(/(\d+\.\d+\.\d+)/)?.[1] || "";
        const candidateVer = /(\d+\.\d+\.\d+)/.test(tagVer) ? tagVer : assetVer;
        if (candidateVer && isNewer(candidateVer, bestVer)) {
          bestVer = candidateVer;
          bestReleaseUrl = rel.html_url || "";
          bestDownloadUrl = setupAsset?.browser_download_url || rel.html_url || "";
        }
      }

      return {
        ok: true,
        currentVersion,
        hasUpdate: isNewer(bestVer, currentVersion),
        latestVersion: bestVer,
        releaseUrl:
          bestReleaseUrl ||
          "https://github.com/axelsarassamit/Axel-Ai-Voice-Windows-edition/releases",
        downloadUrl: bestDownloadUrl || bestReleaseUrl || undefined,
      };
    } catch (err) {
      return {
        ok: false,
        currentVersion,
        hasUpdate: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not check for Windows updates.",
      };
    }
  });
}

// Register axel-writer:// protocol on Windows (Microsoft Store MSIX declares this via AppX manifest)
if (!IS_WINDOWS_STORE) {
  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(PROTOCOL_SCHEME, process.execPath, [
      path.resolve(process.argv[1]),
    ]);
  } else {
    app.setAsDefaultProtocolClient(PROTOCOL_SCHEME);
  }
}

const hasSingleLock = app.requestSingleInstanceLock();
if (!hasSingleLock) {
  app.quit();
} else {
  app.on("second-instance", (_event, commandLine) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
    handleIncomingCommandArgs(commandLine);
  });

  app.whenReady().then(() => {
    syncBundledDesktopOAuthConfig(ENV_GOOGLE_DESKTOP_CLIENT_ID);
    registerIpcHandlers();
    createMainWindow();
    createSystemTray();
    registerGlobalHotkey(getSavedHotkey());
    handleIncomingCommandArgs(process.argv);
    startSkillWatchers((evt) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("skill:external-changed", evt);
      }
    });
  });

  app.on("before-quit", () => {
    isQuitting = true;
    stopSkillWatchers();
  });

  app.on("will-quit", () => {
    globalShortcut.unregisterAll();
    stopSkillWatchers();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
