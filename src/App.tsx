import React, { useCallback, useEffect, useRef, useState } from "react";
import { CloudUpload, Home, PenLine, Settings, Sparkles, Zap } from "lucide-react";
import {
  getLastDriveSyncAt,
  loadCustomVoices,
  loadLearnedSamplesMap,
  loadSettings,
  replaceLocalStateFromDrive,
  setLastDriveSyncAt,
  type AppSettings,
} from "./lib/storage";
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from "./lib/googleAuth";
import {
  deleteDriveSyncFile,
  DRIVE_FOLDER_NAME,
  DRIVE_SETTINGS_FILENAME,
  DRIVE_SKILL_FOLDER_NAME,
  DRIVE_SYNC_SCHEMA_V1,
  DriveAuthError,
  fetchDriveGeminiSkill,
  fetchDriveSyncState,
  mergeRemoteWithLocal,
  saveDriveGeminiSkill,
  saveDriveSyncBundle,
  type DriveSkillSyncState,
  type DriveSyncState,
} from "./lib/driveSync";
import {
  buildMatchMyWritingStyleSkill,
  GEMINI_SKILL_NAME,
  parseMatchMyWritingStyleSkill,
} from "./lib/geminiSkillSync";
import { getDesktopBridge, isElectronDesktop } from "./lib/desktopBridge";
import type { VoicePack } from "./lib/voicePack";
import {
  AxelLogo,
  ConfirmModal,
  LicensingModal,
  ToastBanner,
} from "./components/UiPrimitives";
import { HomeView } from "./components/HomeView";
import { WriterView } from "./components/WriterView";
import { VoiceStudioView } from "./components/VoiceStudioView";
import { SettingsView } from "./components/SettingsView";
import { SignedOutConnect } from "./components/SignedOutConnect";
import { DesktopTitleBar } from "./components/DesktopTitleBar";
import { QuickRewriteOverlay } from "./components/QuickRewriteOverlay";
import {
  applyInlineSelectionReplacement,
  TextContextMenu,
  type InlineEditableSelection,
} from "./components/TextContextMenu";
import {
  OfflineIndicator,
  PWAInstallButton,
} from "./components/PWAInstallButton";

type TabId = "home" | "writer" | "voice" | "settings";

export function App() {
  const desktop = getDesktopBridge();
  const desktopMode = isElectronDesktop();

  // Auth state gated by default per Google Workspace guidelines
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [offlineDesktopMode, setOfflineDesktopMode] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [desktopBridgeDone, setDesktopBridgeDone] = useState(false);
  const [androidBridgeUrl, setAndroidBridgeUrl] = useState<string | null>(null);

  const desktopBridgeParams = React.useMemo(() => {
    if (desktopMode || typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    const port = Number(params.get("desktopBridgePort"));
    const state = params.get("bridgeState") || "";
    if (!Number.isInteger(port) || port < 1024 || port > 65535 || state.length < 12) {
      return null;
    }
    return { port, state };
  }, [desktopMode]);

  const androidBridgeParams = React.useMemo(() => {
    if (desktopMode || typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    const active = params.get("androidBridge") === "1";
    const state = params.get("bridgeState") || "";
    if (!active || state.length < 12) return null;
    return { state };
  }, [desktopMode]);

  // Desktop global hotkey, right-click context menu & Quick Rewrite Overlay state
  const [hotkey, setHotkey] = useState("CommandOrControl+Shift+Space");
  const [quickOverlayOpen, setQuickOverlayOpen] = useState(false);
  const [quickOverlayText, setQuickOverlayText] = useState("");
  const [quickOverlayAction, setQuickOverlayAction] = useState("rewrite");
  const [quickOverlayAutoRun, setQuickOverlayAutoRun] = useState(false);
  const [quickInlineSelection, setQuickInlineSelection] =
    useState<InlineEditableSelection | null>(null);

  // Google Drive & Gemini Skill (`match-my-writing-style`) sync state
  const [driveState, setDriveState] = useState<DriveSyncState | null>(null);
  const [driveSkillState, setDriveSkillState] =
    useState<DriveSkillSyncState | null>(null);
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [hasUnsyncedChanges, setHasUnsyncedChanges] = useState(false);

  // Explicit confirmation dialog states for mutating/destructive Drive calls
  const [pendingSaveSettings, setPendingSaveSettings] = useState<
    AppSettings | null | undefined
  >(undefined);
  const [deleteDriveConfirmOpen, setDeleteDriveConfirmOpen] = useState(false);

  // Workspace UI state
  const [activeTab, setActiveTab] = useState<TabId>("home");
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [customVoices, setCustomVoices] = useState<VoicePack[]>(() =>
    loadCustomVoices()
  );
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [pendingWriterText, setPendingWriterText] = useState<string | null>(
    null
  );
  const [licensingOpen, setLicensingOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const handleAuthExpired = useCallback(
    (message?: string) => {
      if (desktop) {
        void desktop.signOutGoogleLoopback();
      } else {
        clearAccessToken();
      }
      setToken(null);
      setUserEmail(null);
      setOfflineDesktopMode(false);
      setNeedsAuth(true);
      setAuthNotice(
        message ||
          "Your Google session expired. Sign in again to keep syncing."
      );
    },
    [desktop]
  );

  const syncLocalDesktopSkill = useCallback(
    async (
      nextSettings: AppSettings,
      nextVoices: VoicePack[],
      nextLearned: Record<string, string[]>
    ) => {
      if (!desktop) return;
      try {
        const status = await desktop.getLocalSkillSyncStatus();
        if (!status.config.autoSyncLocal) return;
        const files = buildMatchMyWritingStyleSkill({
          settings: nextSettings,
          customVoices: nextVoices,
          learnedSamples: nextLearned,
        });
        await desktop.writeLocalSkillFiles({
          skillMarkdown: files.skillMarkdown,
          voiceRulesMarkdown: files.voiceRulesMarkdown,
          voicePacksJson: files.voicePacksJson,
        });
      } catch {
        // Non-fatal local mirror failure
      }
    },
    [desktop]
  );

  const applyParsedSkillMarkdown = useCallback(
    (
      rawMarkdown: string,
      sourceLabel: string,
      options?: {
        baseSettings?: AppSettings;
        baseVoices?: VoicePack[];
        baseLearned?: Record<string, string[]>;
        markDirty?: boolean;
        silentToast?: boolean;
      }
    ): {
      settings: AppSettings;
      customVoices: VoicePack[];
      learnedSamples: Record<string, string[]>;
    } | null => {
      try {
        const parsed = parseMatchMyWritingStyleSkill(rawMarkdown);
        const currentSettings = options?.baseSettings || loadSettings();
        const currentVoices = options?.baseVoices || loadCustomVoices();
        const currentLearned = options?.baseLearned || loadLearnedSamplesMap();

        const nextSettings: AppSettings = {
          ...currentSettings,
          axelStyle: parsed.axelStyle || currentSettings.axelStyle,
          defaultVoice: parsed.defaultVoice || currentSettings.defaultVoice,
          defaultProfile:
            parsed.defaultProfile || currentSettings.defaultProfile,
        };
        const nextVoices =
          parsed.mode === "structured" && parsed.customVoices
            ? parsed.customVoices
            : currentVoices;
        const nextLearned =
          parsed.mode === "structured" && parsed.learnedSamples
            ? parsed.learnedSamples
            : currentLearned;

        replaceLocalStateFromDrive(nextSettings, nextVoices, nextLearned);
        setSettings(nextSettings);
        setCustomVoices(nextVoices);
        setHasUnsyncedChanges(options?.markDirty ?? true);
        if (!options?.silentToast) {
          notify(`Synced ${GEMINI_SKILL_NAME} from ${sourceLabel}`);
        }
        return {
          settings: nextSettings,
          customVoices: nextVoices,
          learnedSamples: nextLearned,
        };
      } catch (err) {
        if (!options?.silentToast) {
          notify(
            err instanceof Error
              ? err.message
              : `Could not parse ${GEMINI_SKILL_NAME}/SKILL.md`
          );
        }
        return null;
      }
    },
    [notify]
  );

  const pullFromGoogleDrive = useCallback(
    async (explicitToken?: string, silentToast = false) => {
      let activeToken = explicitToken || token || getAccessToken();
      if (!activeToken && desktop) {
        const refreshed = await desktop.getGoogleAccessToken();
        if (refreshed.accessToken) {
          activeToken = refreshed.accessToken;
          setToken(refreshed.accessToken);
        }
      }
      if (!activeToken) {
        handleAuthExpired();
        return;
      }

      setDriveLoading(true);
      setDriveError(null);
      try {
        const state = await fetchDriveSyncState(activeToken);
        setDriveState(state);

        const skillState = await fetchDriveGeminiSkill(
          activeToken,
          state.folderId
        ).catch(() => null);
        if (skillState) setDriveSkillState(skillState);

        if (state.exists && state.bundle) {
          const settingsTime = state.modifiedTime
            ? Date.parse(state.modifiedTime)
            : 0;
          const skillTime = skillState?.modifiedTime
            ? Date.parse(skillState.modifiedTime)
            : 0;

          // If match-my-writing-style/SKILL.md on Drive was edited more recently than settings JSON (>5s), merge it in!
          if (
            skillState?.exists &&
            skillState.skillMarkdown &&
            skillTime > settingsTime + 5000
          ) {
            const parsedSkill = applyParsedSkillMarkdown(
              skillState.skillMarkdown,
              "newer Drive SKILL.md",
              {
                baseSettings: state.bundle.settings,
                baseVoices: state.bundle.customVoices,
                baseLearned: state.bundle.learnedSamples,
                markDirty: true,
                silentToast: true,
              }
            );
            const merged = mergeRemoteWithLocal({
              remoteSettings: parsedSkill?.settings || state.bundle.settings,
              remoteVoices: parsedSkill?.customVoices || state.bundle.customVoices,
              remoteLearned:
                parsedSkill?.learnedSamples || state.bundle.learnedSamples,
              localSettings: loadSettings(),
              localVoices: loadCustomVoices(),
              localLearned: loadLearnedSamplesMap(),
              lastSyncedAt: getLastDriveSyncAt(),
            });
            replaceLocalStateFromDrive(
              merged.settings,
              merged.customVoices,
              merged.learnedSamples
            );
            setSettings(merged.settings);
            setCustomVoices(merged.customVoices);
            setHasUnsyncedChanges(true);
            setLastDriveSyncAt(new Date().toISOString());
            void syncLocalDesktopSkill(
              merged.settings,
              merged.customVoices,
              merged.learnedSamples
            );
            if (!silentToast) {
              notify("Merged newer Drive SKILL.md with local voices");
            }
          } else {
            const merged = mergeRemoteWithLocal({
              remoteSettings: state.bundle.settings,
              remoteVoices: state.bundle.customVoices,
              remoteLearned: state.bundle.learnedSamples,
              localSettings: loadSettings(),
              localVoices: loadCustomVoices(),
              localLearned: loadLearnedSamplesMap(),
              lastSyncedAt: getLastDriveSyncAt(),
            });
            replaceLocalStateFromDrive(
              merged.settings,
              merged.customVoices,
              merged.learnedSamples
            );
            setSettings(merged.settings);
            setCustomVoices(merged.customVoices);
            setHasUnsyncedChanges(merged.hasLocalNewerAdditions);
            setLastDriveSyncAt(new Date().toISOString());
            void syncLocalDesktopSkill(
              merged.settings,
              merged.customVoices,
              merged.learnedSamples
            );
            if (!silentToast) {
              notify(
                merged.hasLocalNewerAdditions
                  ? "Merged Google Drive & newer local voices (Save to Drive to push local additions)"
                  : "Loaded settings, voices & match-my-writing-style from Google Drive"
              );
            }
          }
        } else if (skillState?.exists && skillState.skillMarkdown) {
          const imported = applyParsedSkillMarkdown(
            skillState.skillMarkdown,
            "Google Drive SKILL.md",
            { markDirty: false, silentToast }
          );
          if (imported) {
            setLastDriveSyncAt(new Date().toISOString());
            void syncLocalDesktopSkill(
              imported.settings,
              imported.customVoices,
              imported.learnedSamples
            );
          }
        } else if (!silentToast) {
          notify("No settings file in Google Drive yet");
        }
      } catch (err) {
        if (err instanceof DriveAuthError) {
          handleAuthExpired(err.message);
        } else {
          setDriveError(
            err instanceof Error
              ? err.message
              : "Could not read settings from Google Drive."
          );
        }
      } finally {
        setDriveLoading(false);
      }
    },
    [
      token,
      desktop,
      handleAuthExpired,
      notify,
      applyParsedSkillMarkdown,
      syncLocalDesktopSkill,
    ]
  );

  const pullDriveSkillOnly = useCallback(async () => {
    let activeToken = token || getAccessToken();
    if (!activeToken && desktop) {
      const refreshed = await desktop.getGoogleAccessToken();
      activeToken = refreshed.accessToken;
    }
    if (!activeToken) {
      handleAuthExpired();
      return;
    }

    setDriveLoading(true);
    setDriveError(null);
    try {
      const skillState = await fetchDriveGeminiSkill(
        activeToken,
        driveState?.folderId || null
      );
      setDriveSkillState(skillState);
      if (!skillState.exists || !skillState.skillMarkdown) {
        notify(
          `No ${DRIVE_SKILL_FOLDER_NAME}/SKILL.md found on Google Drive yet`
        );
        return;
      }
      const imported = applyParsedSkillMarkdown(
        skillState.skillMarkdown,
        "Google Drive SKILL.md",
        { markDirty: true }
      );
      if (imported) {
        void syncLocalDesktopSkill(
          imported.settings,
          imported.customVoices,
          imported.learnedSamples
        );
      }
    } catch (err) {
      if (err instanceof DriveAuthError) {
        handleAuthExpired(err.message);
      } else {
        notify(
          err instanceof Error
            ? err.message
            : "Could not pull SKILL.md from Google Drive."
        );
      }
    } finally {
      setDriveLoading(false);
    }
  }, [
    token,
    desktop,
    driveState?.folderId,
    handleAuthExpired,
    notify,
    applyParsedSkillMarkdown,
    syncLocalDesktopSkill,
  ]);

  // Desktop global hotkey, axel-writer:// right-click & live local SKILL.md file watcher
  useEffect(() => {
    if (!desktop) return;
    void desktop.getHotkey().then((hk) => {
      if (hk) setHotkey(hk);
    });
    const unsubRewrite = desktop.onQuickRewriteTrigger((payload) => {
      setQuickInlineSelection(null);
      setQuickOverlayText(payload.text || "");
      setQuickOverlayAction(payload.action || "rewrite");
      setQuickOverlayAutoRun(Boolean(payload.autoRun));
      setQuickOverlayOpen(true);
    });
    const unsubSkill = desktop.onLocalSkillChanged((evt) => {
      applyParsedSkillMarkdown(evt.content, "local Windows SKILL.md edit", {
        markDirty: true,
      });
    });
    return () => {
      unsubRewrite();
      unsubSkill();
    };
  }, [desktop, applyParsedSkillMarkdown]);

  const forwardTokenToDesktopBridge = useCallback(
    async (accessToken: string, email: string) => {
      if (!desktopBridgeParams) return;
      try {
        const res = await fetch(
          `http://127.0.0.1:${desktopBridgeParams.port}/bridge-token`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              state: desktopBridgeParams.state,
              accessToken,
              email,
            }),
          }
        );
        if (res.ok) {
          setDesktopBridgeDone(true);
          notify("Connected your Windows desktop app to Google Drive");
          window.history.replaceState({}, "", window.location.pathname);
        }
      } catch {
        setAuthNotice(
          "Could not reach Axel AI Writer on localhost. Make sure the Windows app is still open and waiting."
        );
      }
    },
    [desktopBridgeParams, notify]
  );

  const forwardTokenToAndroidBridge = useCallback(
    (accessToken: string, email: string) => {
      if (!androidBridgeParams) return;
      const deepLink = `axel-writer://auth-bridge#state=${encodeURIComponent(
        androidBridgeParams.state
      )}&accessToken=${encodeURIComponent(
        accessToken
      )}&email=${encodeURIComponent(email)}`;
      setAndroidBridgeUrl(deepLink);
      notify("Handing Google Drive session to Axel AI Writer for Android…");
      try {
        window.location.assign(deepLink);
      } catch {
        // Fallback link button remains rendered on screen
      }
    },
    [androidBridgeParams, notify]
  );

  // Dual-mode Auth bootstrap: Electron DPAPI Loopback OAuth vs Web Firebase Auth
  useEffect(() => {
    if (desktop) {
      let cancelled = false;
      void desktop.getGoogleAccessToken().then((res) => {
        if (cancelled) return;
        if (res.accessToken) {
          setUserEmail(res.email || "Connected Google account");
          setToken(res.accessToken);
          setNeedsAuth(false);
          setOfflineDesktopMode(false);
          setIsCheckingAuth(false);
          void pullFromGoogleDrive(res.accessToken, true);
        } else {
          setUserEmail(null);
          setToken(null);
          setNeedsAuth(true);
          setIsCheckingAuth(false);
          if (res.error) setAuthNotice(res.error);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        const email = signedInUser.email || "Connected Google account";
        setUserEmail(email);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
        void pullFromGoogleDrive(accessToken, true);
        if (desktopBridgeParams) {
          void forwardTokenToDesktopBridge(accessToken, email);
        }
        if (androidBridgeParams) {
          forwardTokenToAndroidBridge(accessToken, email);
        }
      },
      () => {
        setUserEmail(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, [
    desktop,
    pullFromGoogleDrive,
    desktopBridgeParams,
    androidBridgeParams,
    forwardTokenToDesktopBridge,
    forwardTokenToAndroidBridge,
  ]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      if (desktop) {
        const res = await desktop.signInGoogleLoopback({ includeGmail: true });
        if (!res.ok || !res.accessToken) {
          setAuthNotice(res.error || "Google sign-in was cancelled.");
          return;
        }
        setUserEmail(res.email || "Connected Google account");
        setToken(res.accessToken);
        setNeedsAuth(false);
        setOfflineDesktopMode(false);
        await pullFromGoogleDrive(res.accessToken, true);
        return;
      }

      const result = await googleSignIn();
      const email = result.user.email || "Connected Google account";
      setUserEmail(email);
      setToken(result.accessToken);
      setNeedsAuth(false);
      if (desktopBridgeParams) {
        await forwardTokenToDesktopBridge(result.accessToken, email);
      }
      if (androidBridgeParams) {
        forwardTokenToAndroidBridge(result.accessToken, email);
      }
      await pullFromGoogleDrive(result.accessToken, true);
    } catch {
      setAuthNotice(
        "Sign-in was cancelled or blocked. Please allow pop-ups and try again."
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleDesktopBridgeLogin = async () => {
    if (!desktop) return;
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const res = await desktop.signInGoogleViaStudioBridge();
      if (!res.ok || !res.accessToken) {
        setAuthNotice(
          res.error || "Web Studio sign-in was cancelled or timed out."
        );
        return;
      }
      setUserEmail(res.email || "Connected Google account");
      setToken(res.accessToken);
      setNeedsAuth(false);
      setOfflineDesktopMode(false);
      await pullFromGoogleDrive(res.accessToken, true);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    if (desktop) {
      await desktop.signOutGoogleLoopback();
    } else {
      await logout();
    }
    setUserEmail(null);
    setToken(null);
    setDriveState(null);
    setDriveSkillState(null);
    setDriveError(null);
    setHasUnsyncedChanges(false);
    setOfflineDesktopMode(false);
    setNeedsAuth(true);
    setAuthNotice(null);
  };

  const openQuickRewritePreview = () => {
    setQuickInlineSelection(null);
    setQuickOverlayText(
      "Hey team, just wanted to circle back and leverage our synergies to touch base on the Q3 deliverable ASAP."
    );
    setQuickOverlayAction("rewrite");
    setQuickOverlayAutoRun(false);
    setQuickOverlayOpen(true);
  };

  // Opens explicit confirmation dialog before any Drive write/update
  const requestSaveToDrive = useCallback((overrideSettings?: AppSettings) => {
    setPendingSaveSettings(overrideSettings ?? null);
  }, []);

  const executeConfirmedDriveSave = async () => {
    let activeToken = token || getAccessToken();
    if (!activeToken && desktop) {
      const refreshed = await desktop.getGoogleAccessToken();
      activeToken = refreshed.accessToken;
    }
    const override = pendingSaveSettings;
    setPendingSaveSettings(undefined);

    if (!activeToken) {
      handleAuthExpired();
      return;
    }

    const effectiveSettings = override || settings;
    const effectiveVoices = loadCustomVoices();
    const effectiveLearned = loadLearnedSamplesMap();
    const clientTag = desktopMode ? "windows-desktop" : "windows-web";

    setDriveLoading(true);
    setDriveError(null);
    try {
      const saved = await saveDriveSyncBundle(
        activeToken,
        {
          schema: DRIVE_SYNC_SCHEMA_V1,
          updatedAt: new Date().toISOString(),
          updatedBy: clientTag,
          settings: effectiveSettings,
          customVoices: effectiveVoices,
          learnedSamples: effectiveLearned,
        },
        driveState?.fileId || null,
        driveState?.folderId || null
      );

      const skillFiles = buildMatchMyWritingStyleSkill({
        settings: effectiveSettings,
        customVoices: effectiveVoices,
        learnedSamples: effectiveLearned,
      });

      const savedSkill = await saveDriveGeminiSkill(
        activeToken,
        {
          skillMarkdown: skillFiles.skillMarkdown,
          voiceRulesMarkdown: skillFiles.voiceRulesMarkdown,
          voicePacksJson: skillFiles.voicePacksJson,
        },
        saved.folderId
      );

      setDriveState({
        exists: true,
        folderId: saved.folderId,
        fileId: saved.fileId,
        fileName: DRIVE_SETTINGS_FILENAME,
        modifiedTime: saved.modifiedTime,
        bundle: {
          schema: DRIVE_SYNC_SCHEMA_V1,
          updatedAt: saved.modifiedTime,
          updatedBy: clientTag,
          settings: effectiveSettings,
          customVoices: effectiveVoices,
          learnedSamples: effectiveLearned,
        },
      });
      setDriveSkillState({
        exists: true,
        skillFolderId: savedSkill.skillFolderId,
        skillFileId: savedSkill.skillFileId,
        modifiedTime: savedSkill.modifiedTime,
        skillMarkdown: skillFiles.skillMarkdown,
      });

      // Also mirror directly to ~/.gemini/skills/match-my-writing-style in Windows Desktop mode
      await syncLocalDesktopSkill(
        effectiveSettings,
        effectiveVoices,
        effectiveLearned
      );

      setHasUnsyncedChanges(false);
      setLastDriveSyncAt(saved.modifiedTime || new Date().toISOString());
      notify(
        desktop
          ? "Synced Drive settings & match-my-writing-style (Drive + Windows)"
          : "Synced settings & match-my-writing-style skill to Google Drive"
      );
    } catch (err) {
      if (err instanceof DriveAuthError) {
        handleAuthExpired(err.message);
      } else {
        const msg =
          err instanceof Error
            ? err.message
            : "Failed to save settings to Google Drive.";
        setDriveError(msg);
        notify(msg);
      }
    } finally {
      setDriveLoading(false);
    }
  };

  const executeConfirmedDriveDelete = async () => {
    let activeToken = token || getAccessToken();
    if (!activeToken && desktop) {
      const refreshed = await desktop.getGoogleAccessToken();
      activeToken = refreshed.accessToken;
    }
    const fileId = driveState?.fileId;
    if (!activeToken) {
      handleAuthExpired();
      return;
    }
    if (!fileId) return;

    setDriveLoading(true);
    setDriveError(null);
    try {
      await deleteDriveSyncFile(activeToken, fileId);
      setDriveState({
        exists: false,
        folderId: driveState?.folderId || null,
        fileId: null,
        fileName: DRIVE_SETTINGS_FILENAME,
        modifiedTime: null,
        bundle: null,
      });
      setHasUnsyncedChanges(true);
      notify("Deleted settings file from Google Drive");
    } catch (err) {
      if (err instanceof DriveAuthError) {
        handleAuthExpired(err.message);
      } else {
        const msg =
          err instanceof Error
            ? err.message
            : "Failed to delete file from Google Drive.";
        setDriveError(msg);
        notify(msg);
      }
    } finally {
      setDriveLoading(false);
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-[#070B12] text-[#F5F8FC] flex flex-col">
        <DesktopTitleBar hotkey={hotkey} />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="flex flex-col items-center gap-3">
            <div className="w-11 h-11 rounded-xl overflow-hidden border border-[#22334D] bg-[#0F1726] animate-pulse">
              <AxelLogo className="w-full h-full" />
            </div>
            <div className="text-xs font-semibold text-[#A5B8D0]">
              Checking Google Drive connection…
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (needsAuth && !offlineDesktopMode) {
    return (
      <div className="min-h-screen bg-[#070B12] text-[#F5F8FC] flex flex-col">
        <DesktopTitleBar hotkey={hotkey} />
        <div className="flex-1">
          <SignedOutConnect
            onSignIn={handleLogin}
            onSignInViaStudioBridge={
              desktop ? () => void handleDesktopBridgeLogin() : undefined
            }
            onContinueOfflineDesktop={
              desktop
                ? () => {
                    setOfflineDesktopMode(true);
                    setUserEmail("Local Windows Mode (Drive offline)");
                  }
                : undefined
            }
            isSigningIn={isLoggingIn}
            notice={authNotice}
            desktopBridgeActive={Boolean(desktopBridgeParams)}
            desktopBridgeDone={desktopBridgeDone}
            androidBridgeActive={Boolean(androidBridgeParams)}
            androidBridgeUrl={androidBridgeUrl}
          />
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: "home", label: "Home", icon: <Home className="w-4 h-4" /> },
    { id: "writer", label: "Writer", icon: <PenLine className="w-4 h-4" /> },
    {
      id: "voice",
      label: "Voice Studio",
      icon: <Sparkles className="w-4 h-4" />,
    },
    {
      id: "settings",
      label: "Settings",
      icon: <Settings className="w-4 h-4" />,
    },
  ];

  const learnedTotal = Object.values(loadLearnedSamplesMap()).reduce(
    (sum, arr) => sum + arr.length,
    0
  );
  const saveModalOpen = pendingSaveSettings !== undefined;
  const saveActionTitle = driveState?.exists
    ? "Sync settings & Gemini skill to Google Drive?"
    : "Create settings & Gemini skill on Google Drive?";
  const saveActionMessage = driveState?.exists
    ? `This will update '${DRIVE_FOLDER_NAME}/${DRIVE_SETTINGS_FILENAME}' and '${DRIVE_FOLDER_NAME}/${DRIVE_SKILL_FOLDER_NAME}/SKILL.md' (plus VOICE_RULES.md and voice-packs.json) on your Google Drive with your Axel master rules, ${customVoices.length} custom voice(s), and ${learnedTotal} learned sample(s).`
    : `This will create '${DRIVE_FOLDER_NAME}/${DRIVE_SETTINGS_FILENAME}' and '${DRIVE_FOLDER_NAME}/${DRIVE_SKILL_FOLDER_NAME}/SKILL.md' (plus VOICE_RULES.md and voice-packs.json) in your Google Drive with your Axel master rules, ${customVoices.length} custom voice(s), and ${learnedTotal} learned sample(s).`;

  return (
    <div className="min-h-screen bg-[#070B12] text-[#F5F8FC] flex flex-col">
      {/* Native Windows Frameless Title Bar (Electron Desktop Only) */}
      <DesktopTitleBar hotkey={hotkey} />

      {/* Top Studio Bar */}
      <header className="sticky top-0 z-30 bg-[#05080E]/90 backdrop-blur-md border-b border-[#22334D]/80">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setActiveTab("home")}
            className="flex items-center gap-2.5 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <div className="w-7 h-7 rounded-lg overflow-hidden border border-[#22334D] bg-[#070B12] shrink-0">
              <AxelLogo className="w-full h-full" />
            </div>
            <span className="font-bold text-sm sm:text-[15px] tracking-tight text-[#F5F8FC]">
              Axel AI Writer
            </span>
          </button>

          <nav
            className="flex items-center gap-1 sm:gap-2"
            aria-label="Main navigation"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-[10px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? item.id === "voice"
                        ? "bg-[#9B8CFF] text-[#08131A]"
                        : "bg-[#5CDCE2] text-[#08131A]"
                      : "text-[#A5B8D0] hover:text-[#F5F8FC] hover:bg-[#152136]"
                  }`}
                >
                  {item.icon}
                  <span className="hidden sm:inline">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {offlineDesktopMode ? (
              <button
                type="button"
                onClick={() => {
                  setOfflineDesktopMode(false);
                  setNeedsAuth(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-bold bg-[#5CDCE2] text-[#08131A] hover:brightness-105 cursor-pointer whitespace-nowrap shrink-0"
                title="Connect Google Drive for cloud sync"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Connect Drive</span>
              </button>
            ) : hasUnsyncedChanges ? (
              <button
                type="button"
                onClick={() => requestSaveToDrive()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-bold bg-[#3DDC97] text-[#08131A] hover:brightness-105 cursor-pointer whitespace-nowrap shrink-0"
                title="Save pending changes to Google Drive"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Sync Drive</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openQuickRewritePreview}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-semibold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 cursor-pointer whitespace-nowrap shrink-0"
                title="Open Quick Rewrite Overlay"
              >
                <Zap className="w-3.5 h-3.5 text-[#5CDCE2]" />
                <span className="hidden md:inline">Quick Rewrite</span>
              </button>
            )}
            {!desktopMode ? <PWAInstallButton compact /> : null}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-4 py-6 pb-14">
        {androidBridgeUrl ? (
          <div className="mb-4 rounded-[16px] bg-[#3DDC97]/15 border border-[#3DDC97]/50 p-4 flex items-center justify-between gap-3 flex-wrap">
            <div className="text-xs text-[#F5F8FC]">
              <div className="font-bold text-[#3DDC97]">
                Google Drive &amp; Gmail session ready for Axel AI Writer Android
              </div>
              <div className="text-[#A5B8D0] mt-0.5">
                Tap &quot;Return to Android App&quot; if Chrome did not redirect automatically.
              </div>
            </div>
            <a
              href={androidBridgeUrl}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-[#3DDC97] text-[#08131A]"
            >
              Return to Android App
            </a>
          </div>
        ) : null}

        {activeTab === "home" ? (
          <HomeView
            settings={settings}
            customVoices={customVoices}
            userEmail={userEmail || "Connected Google account"}
            driveState={driveState}
            driveLoading={driveLoading}
            driveError={driveError}
            hasUnsyncedChanges={hasUnsyncedChanges}
            onPullDrive={() => void pullFromGoogleDrive()}
            onRequestSaveDrive={() => requestSaveToDrive()}
            onOpenWriter={() => setActiveTab("writer")}
            onOpenScreenshotFile={(file) => {
              setPendingImageFile(file);
              setActiveTab("writer");
            }}
            onOpenVoiceStudio={() => setActiveTab("voice")}
            onOpenSettings={() => setActiveTab("settings")}
            onOpenLicensing={() => setLicensingOpen(true)}
          />
        ) : null}

        {activeTab === "writer" ? (
          <WriterView
            settings={settings}
            customVoices={customVoices}
            pendingImageFile={pendingImageFile}
            pendingText={pendingWriterText}
            onConsumePendingImage={() => setPendingImageFile(null)}
            onConsumePendingText={() => setPendingWriterText(null)}
            onSettingsChange={(next) => {
              setSettings(next);
              setHasUnsyncedChanges(true);
            }}
            onLearnedSampleSaved={() => setHasUnsyncedChanges(true)}
            onOpenVoiceStudio={() => setActiveTab("voice")}
            onNotify={notify}
          />
        ) : null}

        {activeTab === "voice" ? (
          <VoiceStudioView
            settings={settings}
            customVoices={customVoices}
            accessToken={token || getAccessToken()}
            driveSkillState={driveSkillState}
            driveLoading={driveLoading}
            hasUnsyncedChanges={hasUnsyncedChanges}
            onAuthExpired={handleAuthExpired}
            onSettingsChange={(next) => {
              setSettings(next);
              setHasUnsyncedChanges(true);
            }}
            onCustomVoicesChange={(nextVoices) => {
              setCustomVoices(nextVoices);
              setHasUnsyncedChanges(true);
            }}
            onRequestSaveDrive={() => requestSaveToDrive()}
            onPullDriveSkill={() => void pullDriveSkillOnly()}
            onImportSkillMarkdown={(raw, label) => {
              const res = applyParsedSkillMarkdown(raw, label, { markDirty: true });
              if (res) {
                void syncLocalDesktopSkill(
                  res.settings,
                  res.customVoices,
                  res.learnedSamples
                );
              }
            }}
            onNotify={notify}
          />
        ) : null}

        {activeTab === "settings" ? (
          <SettingsView
            settings={settings}
            customVoices={customVoices}
            userEmail={userEmail || "Connected Google account"}
            driveState={driveState}
            driveSkillState={driveSkillState}
            driveLoading={driveLoading}
            hasUnsyncedChanges={hasUnsyncedChanges}
            hotkey={hotkey}
            onHotkeyUpdated={setHotkey}
            onOpenQuickRewriteTest={openQuickRewritePreview}
            onSettingsChange={(next, markDirty = true) => {
              setSettings(next);
              if (markDirty) setHasUnsyncedChanges(true);
            }}
            onPullDrive={() => void pullFromGoogleDrive()}
            onPullDriveSkill={() => void pullDriveSkillOnly()}
            onImportSkillMarkdown={(raw, label) => {
              const res = applyParsedSkillMarkdown(raw, label, { markDirty: true });
              if (res) {
                void syncLocalDesktopSkill(
                  res.settings,
                  res.customVoices,
                  res.learnedSamples
                );
              }
            }}
            onRequestSaveDrive={(override) => requestSaveToDrive(override)}
            onRequestDeleteDrive={() => setDeleteDriveConfirmOpen(true)}
            onSignOut={() => void handleSignOut()}
            onOpenVoiceStudio={() => setActiveTab("voice")}
            onOpenLicensing={() => setLicensingOpen(true)}
            onNotify={notify}
          />
        ) : null}
      </main>

      {/* Global Right-Click Context Menu on any highlighted text inside the Studio */}
      <TextContextMenu
        onSelectAction={(payload) => {
          setQuickInlineSelection(payload.editableSelection);
          setQuickOverlayText(payload.text);
          setQuickOverlayAction(payload.action);
          setQuickOverlayAutoRun(payload.autoRun);
          setQuickOverlayOpen(true);
        }}
        onOpenInWriter={(text) => {
          setPendingWriterText(text);
          setActiveTab("writer");
        }}
        onNotify={notify}
      />

      {/* Quick Rewrite Overlay (Right-Click, Global Hotkey & Instant Trigger) */}
      <QuickRewriteOverlay
        open={quickOverlayOpen}
        initialText={quickOverlayText}
        initialAction={quickOverlayAction}
        autoRun={quickOverlayAutoRun}
        canReplaceInline={quickInlineSelection !== null}
        settings={settings}
        customVoices={customVoices}
        hotkeyLabel={hotkey}
        onClose={() => {
          setQuickOverlayOpen(false);
          setQuickOverlayAutoRun(false);
        }}
        onReplaceInline={(replacement) => {
          if (!quickInlineSelection) return false;
          return applyInlineSelectionReplacement(
            quickInlineSelection,
            replacement
          );
        }}
        onOpenInWriter={(text) => {
          setPendingWriterText(text);
          setActiveTab("writer");
        }}
        onNotify={notify}
      />

      {/* Mandatory Confirmation Dialog for Google Drive Write / Update */}
      <ConfirmModal
        open={saveModalOpen}
        title={saveActionTitle}
        message={saveActionMessage}
        confirmLabel={
          driveState?.exists ? "Confirm & Update Drive" : "Confirm & Create File"
        }
        onConfirm={executeConfirmedDriveSave}
        onClose={() => setPendingSaveSettings(undefined)}
      />

      {/* Mandatory Confirmation Dialog for Google Drive Delete */}
      <ConfirmModal
        open={deleteDriveConfirmOpen}
        title="Delete cloud settings from Google Drive?"
        message={`This will permanently delete '${DRIVE_FOLDER_NAME}/${DRIVE_SETTINGS_FILENAME}' from your Google Drive. Your current local copy will remain until you sign out or reload.`}
        confirmLabel="Delete from Drive"
        destructive
        onConfirm={executeConfirmedDriveDelete}
        onClose={() => setDeleteDriveConfirmOpen(false)}
      />

      <LicensingModal
        open={licensingOpen}
        onClose={() => setLicensingOpen(false)}
      />
      <ToastBanner message={toast} />
      <OfflineIndicator />
    </div>
  );
}

export default App;
