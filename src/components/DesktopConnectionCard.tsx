import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FolderOpen,
  KeyRound,
  Keyboard,
  Loader2,
  Monitor,
  MousePointerClick,
  Package,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
} from "lucide-react";
import {
  getDesktopBridge,
  type DesktopShellContextStatus,
  type DesktopUpdateCheckResult,
  type DesktopVaultStatus,
} from "../lib/desktopBridge";
import { APP_VERSION } from "../lib/storage";

function formatKeyEventToAccelerator(e: KeyboardEvent): string | null {
  const ignored = new Set(["Control", "Shift", "Alt", "Meta"]);
  if (ignored.has(e.key)) return null;

  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push("CommandOrControl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (mods.length === 0) return null;

  let key = e.key;
  if (key === " ") key = "Space";
  else if (key.length === 1) key = key.toUpperCase();
  else if (key.startsWith("Arrow")) key = key.replace("Arrow", "");

  return [...mods, key].join("+");
}

export function DesktopConnectionCard({
  hotkey,
  onHotkeyUpdated,
  onOpenQuickRewriteTest,
  onNotify,
}: {
  hotkey: string;
  onHotkeyUpdated: (next: string) => void;
  onOpenQuickRewriteTest: () => void;
  onNotify: (msg: string) => void;
}) {
  const desktop = getDesktopBridge();

  // Desktop-only DPAPI Vault & Personal Gemini state
  const [vault, setVault] = useState<DesktopVaultStatus | null>(null);
  const [shellStatus, setShellStatus] =
    useState<DesktopShellContextStatus | null>(null);
  const [togglingExplorer, setTogglingExplorer] = useState(false);

  const [geminiInput, setGeminiInput] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updateResult, setUpdateResult] =
    useState<DesktopUpdateCheckResult | null>(null);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  // Hotkey recorder state
  const [recordingHotkey, setRecordingHotkey] = useState(false);
  const [hotkeyError, setHotkeyError] = useState<string | null>(null);

  useEffect(() => {
    if (!desktop) return;
    void desktop.getVaultStatus().then(setVault);
    void desktop.getShellContextStatus().then(setShellStatus);
  }, [desktop]);

  useEffect(() => {
    if (!recordingHotkey || !desktop) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setRecordingHotkey(false);
        return;
      }
      const accel = formatKeyEventToAccelerator(e);
      if (!accel) return;

      setRecordingHotkey(false);
      setHotkeyError(null);
      void desktop.setHotkey(accel).then((res) => {
        if (res.ok) {
          onHotkeyUpdated(res.accelerator);
          onNotify(
            `Global hotkey updated to ${res.accelerator.replace(
              "CommandOrControl",
              "Ctrl"
            )}`
          );
        } else {
          setHotkeyError(res.error || "Could not register that shortcut.");
        }
      });
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [recordingHotkey, desktop, onHotkeyUpdated, onNotify]);

  // Web Preview Mode: NEVER render an API key entry UI inside browser preview.
  if (!desktop) {
    const handleCopyBuildCommands = async () => {
      const cmd = [
        "npm install",
        "npm run desktop:install",
        "# Build Windows Setup Installer (.exe):",
        "npm run desktop:dist:installer",
        "# Build Microsoft Store (.appx / MSIX):",
        "npm run desktop:dist:store",
        "# Or build Installer + Microsoft Store + Portable together:",
        "npm run desktop:dist:win",
      ].join("\n");
      try {
        await navigator.clipboard.writeText(cmd);
        onNotify("Copied Windows Installer & Microsoft Store build commands");
      } catch {
        onNotify("Clipboard copy unavailable");
      }
    };

    return (
      <section className="rounded-[18px] bg-[#0F1726] border border-[#5CDCE2]/40 p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
            <Monitor className="w-3.5 h-3.5" />
            Windows Installer &amp; Microsoft Store Packaging
          </div>
          <span className="text-xs font-mono text-[#6E84A3]">
            Setup .exe · Microsoft Store .appx · Portable
          </span>
        </div>

        <p className="text-xs text-[#A5B8D0] leading-relaxed">
          Install Axel AI Writer on Windows through the guided{" "}
          <strong className="text-[#F5F8FC]">Windows Setup Installer (.exe)</strong>{" "}
          or distribute through the{" "}
          <strong className="text-[#F5F8FC]">Microsoft Store (.appx / MSIX)</strong>. Both packages bundle the Chrome/Edge right-click extension,{" "}
          <span className="font-mono text-[#5CDCE2]">axel-writer://</span> deep-link protocol, global hotkey, and live{" "}
          <span className="font-mono text-[#9B8CFF]">match-my-writing-style</span> skill sync.
        </p>

        {/* Distribution Targets */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-[12px] bg-[#0B1220] border border-[#22334D] p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#F5F8FC]">
              <Package className="w-3.5 h-3.5 text-[#5CDCE2]" />
              Windows Setup Installer (.exe)
            </div>
            <p className="text-[11px] text-[#A5B8D0] leading-relaxed">
              Guided NSIS Setup wizard with EULA, custom install folder, Start Menu &amp; Desktop shortcuts, automatic `.txt`/`.md` Explorer right-click menu, and clean uninstaller.
            </p>
            <div className="font-mono text-[11px] text-[#5CDCE2] pt-1">
              npm run desktop:dist:installer
            </div>
          </div>

          <div className="rounded-[12px] bg-[#0B1220] border border-[#9B8CFF]/40 p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#F5F8FC]">
              <Store className="w-3.5 h-3.5 text-[#9B8CFF]" />
              Microsoft Store (.appx / MSIX)
            </div>
            <p className="text-[11px] text-[#A5B8D0] leading-relaxed">
              Partner Center package with verified 32-bit Store tile PNGs, Startup Task, multilingual metadata (EN/SV/TH), and GitHub Actions secrets (<span className="font-mono">MS_STORE_IDENTITY_NAME</span>, <span className="font-mono">MS_STORE_PUBLISHER</span>).
            </p>
            <div className="font-mono text-[11px] text-[#9B8CFF] pt-1">
              npm run desktop:dist:store
            </div>
          </div>
        </div>

        {/* Live Interactive Right-Click Test Box */}
        <div className="rounded-[12px] bg-[#0B1220] border border-[#22334D] p-3 space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#5CDCE2]">
            <MousePointerClick className="w-3.5 h-3.5" />
            Try right-click rewriting now — highlight this text and right-click it:
          </div>
          <p className="text-xs text-[#F5F8FC] select-text leading-relaxed">
            Hey team, I just wanted to circle back and leverage our cross-functional synergies to touch base on the Q3 deliverable ASAP.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => void handleCopyBuildCommands()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[11px] text-xs font-semibold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-[#5CDCE2]" />
            Copy Installer &amp; Store Commands
          </button>

          <button
            type="button"
            onClick={onOpenQuickRewriteTest}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] text-xs font-bold bg-[#5CDCE2] text-[#08131A] hover:brightness-105 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Preview Quick Rewrite Overlay
          </button>
        </div>
      </section>
    );
  }

  // Electron Desktop Mode
  const handleSaveGeminiKey = async () => {
    if (!geminiInput.trim()) return;
    setSavingKey(true);
    setTestResult(null);
    try {
      const res = await desktop.saveGeminiApiKey(geminiInput.trim());
      if (res.ok && res.status) {
        setVault(res.status);
        setGeminiInput("");
        onNotify("Saved Gemini credential in Windows DPAPI encrypted vault");
        await handleTestGemini();
      } else {
        setTestResult({
          ok: false,
          message: res.error || "Could not store key.",
        });
      }
    } finally {
      setSavingKey(false);
    }
  };

  const handleTestGemini = async () => {
    setTestingKey(true);
    setTestResult(null);
    try {
      const res = await desktop.testGeminiConnection();
      if (res.ok) {
        const updated = await desktop.getVaultStatus();
        setVault(updated);
        setTestResult({
          ok: true,
          message: `Connected to ${res.model} (${res.latencyMs}ms)`,
        });
      } else {
        setTestResult({
          ok: false,
          message: res.error || "Connection test failed.",
        });
      }
    } finally {
      setTestingKey(false);
    }
  };

  const handleClearGemini = async () => {
    const updated = await desktop.clearGeminiApiKey();
    setVault(updated);
    setTestResult(null);
    onNotify("Removed Gemini credential from Windows vault");
  };

  const handleToggleExplorerMenu = async () => {
    setTogglingExplorer(true);
    try {
      const target = !(shellStatus?.explorerMenuRegistered ?? false);
      const res = await desktop.setExplorerContextMenu(target);
      if (res.status) setShellStatus(res.status);
      if (res.ok) {
        onNotify(
          target
            ? "Added 'Rewrite with Axel AI Writer' to Windows right-click menu (.txt / .md)"
            : "Removed Axel AI Writer from Windows Explorer right-click menu"
        );
      } else {
        onNotify(res.error || "Could not update Windows Explorer menu");
      }
    } finally {
      setTogglingExplorer(false);
    }
  };

  const handleOpenExtensionFolder = async () => {
    const res = await desktop.openBrowserExtensionFolder();
    if (res.ok) {
      onNotify(
        "Opened Chrome/Edge extension folder — load it via chrome://extensions or edge://extensions"
      );
    } else {
      onNotify(res.error || "Could not open extension folder");
    }
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdates(true);
    try {
      const res = await desktop.checkForUpdates();
      setUpdateResult(res);
      if (res.hasUpdate && res.latestVersion) {
        onNotify(`Update available: Axel AI Writer v${res.latestVersion}`);
      } else if (res.privateRepoNotice) {
        onNotify("Checked releases (private repository mode)");
      } else if (res.ok) {
        onNotify(`Up to date on v${res.currentVersion || APP_VERSION}`);
      }
    } finally {
      setCheckingUpdates(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Personal Gemini Connection Hub (Desktop Only) */}
      <section className="rounded-[18px] bg-[#0F1726] border border-[#5CDCE2]/45 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
            <KeyRound className="w-3.5 h-3.5" />
            Personal Gemini Connection · Windows DPAPI Vault
          </div>
          <button
            type="button"
            onClick={() =>
              void desktop.openExternalUrl("https://aistudio.google.com/apikey")
            }
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#5CDCE2] hover:underline cursor-pointer"
          >
            Get key in Google AI Studio
            <ExternalLink className="w-3 h-3" />
          </button>
        </div>

        <div className="rounded-[12px] bg-[#0B1220] border border-[#22334D] p-3 text-xs space-y-1">
          <div className="flex justify-between gap-2">
            <span className="text-[#6E84A3]">Encryption</span>
            <span className="text-[#3DDC97] inline-flex items-center gap-1 font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              {vault?.encryptionAvailable
                ? "Windows DPAPI Active"
                : "Unavailable"}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#6E84A3]">Gemini Credential</span>
            <span className="text-[#F5F8FC] font-mono">
              {vault?.hasGeminiKey
                ? vault.geminiKeyPreview || "Connected"
                : "Not connected"}
            </span>
          </div>
          {vault?.geminiVerifiedModel ? (
            <div className="flex justify-between gap-2">
              <span className="text-[#6E84A3]">Verified Model</span>
              <span className="text-[#3DDC97] font-mono">
                {vault.geminiVerifiedModel}
              </span>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="password"
            value={geminiInput}
            onChange={(e) => setGeminiInput(e.target.value)}
            placeholder={
              vault?.hasGeminiKey
                ? "Paste a new Gemini key to replace…"
                : "Paste your personal Gemini API key…"
            }
            className="flex-1 min-w-[220px] rounded-[11px] bg-[#0B1220] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none px-3 py-2 text-xs text-[#F5F8FC] placeholder:text-[#6E84A3]"
          />
          <button
            type="button"
            disabled={savingKey || !geminiInput.trim()}
            onClick={() => void handleSaveGeminiKey()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] text-xs font-bold bg-[#5CDCE2] text-[#08131A] disabled:opacity-45 cursor-pointer"
          >
            {savingKey ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
            Save &amp; Verify
          </button>
          {vault?.hasGeminiKey ? (
            <>
              <button
                type="button"
                disabled={testingKey}
                onClick={() => void handleTestGemini()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[11px] text-xs font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 disabled:opacity-50 cursor-pointer"
              >
                {testingKey ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#3DDC97]" />
                )}
                Test Connection
              </button>
              <button
                type="button"
                onClick={() => void handleClearGemini()}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-[11px] text-xs font-semibold bg-[#FF6B7A]/15 text-[#FF6B7A] border border-[#FF6B7A]/40 cursor-pointer"
                title="Remove stored Gemini credential"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          ) : null}
        </div>

        {testResult ? (
          <div
            className={`text-xs font-medium ${
              testResult.ok ? "text-[#3DDC97]" : "text-[#FF6B7A]"
            }`}
          >
            {testResult.message}
          </div>
        ) : null}
      </section>

      {/* Right-Click Anywhere & Global Windows Hotkey Card */}
      <section className="rounded-[18px] bg-[#0F1726] border border-[#22334D] p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
            <MousePointerClick className="w-3.5 h-3.5" />
            Right-Click Anywhere &amp; Global Hotkey
          </div>
          <span className="font-mono text-xs font-bold text-[#F5F8FC]">
            {hotkey.replace("CommandOrControl", "Ctrl")}
          </span>
        </div>

        <p className="text-xs text-[#A5B8D0] leading-relaxed">
          Right-click any highlighted text inside Axel AI Writer or across Chrome/Edge (via the bundled extension), right-click `.txt`/`.md` files in Windows Explorer, or press your global hotkey inside Word, Outlook, Slack, or Teams.
        </p>

        <div className="rounded-[12px] bg-[#0B1220] border border-[#22334D] p-3 text-xs space-y-1.5">
          <div className="flex justify-between gap-2">
            <span className="text-[#6E84A3]">Install Channel</span>
            <span className="font-mono text-[#9B8CFF] font-medium">
              {shellStatus?.distributionChannel === "microsoft-store"
                ? "Microsoft Store (MSIX)"
                : shellStatus?.distributionChannel === "portable"
                  ? "Windows Portable (.exe)"
                  : "Windows Setup Installer (.exe)"}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#6E84A3]">Deep-Link Protocol</span>
            <span className="font-mono text-[#3DDC97]">
              {shellStatus?.protocolRegistered
                ? "axel-writer:// registered"
                : "axel-writer:// ready"}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#6E84A3]">Windows Explorer Menu</span>
            <span
              className={
                shellStatus?.explorerMenuRegistered
                  ? "text-[#3DDC97] font-medium"
                  : "text-[#A5B8D0]"
              }
            >
              {shellStatus?.isWindowsStore
                ? "Managed by Microsoft Store sandbox"
                : shellStatus?.explorerMenuRegistered
                  ? "Active for .txt & .md files"
                  : "Not installed"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleOpenExtensionFolder()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] text-xs font-bold bg-[#5CDCE2] text-[#08131A] hover:brightness-105 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Open Chrome / Edge Right-Click Extension
          </button>

          {!shellStatus?.isWindowsStore ? (
            <button
              type="button"
              disabled={togglingExplorer}
              onClick={() => void handleToggleExplorerMenu()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] text-xs font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 disabled:opacity-50 cursor-pointer"
            >
              {togglingExplorer ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <MousePointerClick className="w-3.5 h-3.5 text-[#5CDCE2]" />
              )}
              {shellStatus?.explorerMenuRegistered
                ? "Remove Explorer Right-Click"
                : "Add Windows Explorer Right-Click"}
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => {
              setHotkeyError(null);
              setRecordingHotkey((v) => !v);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] text-xs font-bold border cursor-pointer ${
              recordingHotkey
                ? "bg-[#FFB547] text-[#08131A] border-[#FFB547]"
                : "bg-[#152136] text-[#F5F8FC] border-[#22334D] hover:border-[#5CDCE2]/60"
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" />
            {recordingHotkey
              ? "Press new shortcut (Esc to cancel)…"
              : "Change Global Shortcut"}
          </button>

          <button
            type="button"
            onClick={() => void desktop.triggerQuickRewriteTest()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[11px] text-xs font-semibold bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:text-[#F5F8FC] cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#5CDCE2]" />
            Test Overlay
          </button>

          <button
            type="button"
            disabled={checkingUpdates}
            onClick={() => void handleCheckUpdates()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[11px] text-xs font-semibold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 disabled:opacity-50 cursor-pointer"
          >
            {checkingUpdates ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#5CDCE2]" />
            ) : (
              <Package className="w-3.5 h-3.5 text-[#3DDC97]" />
            )}
            Check for Windows Updates (v{APP_VERSION})
          </button>
        </div>

        {updateResult ? (
          <div
            className={`rounded-[10px] px-3 py-2 text-xs border ${
              updateResult.hasUpdate
                ? "bg-[#3DDC97]/15 border-[#3DDC97]/45 text-[#3DDC97]"
                : updateResult.error
                  ? "bg-[#FF6B7A]/15 border-[#FF6B7A]/45 text-[#FF6B7A]"
                  : "bg-[#0B1220] border-[#22334D] text-[#A5B8D0]"
            }`}
          >
            {updateResult.hasUpdate ? (
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span>
                  New Windows build <strong>v{updateResult.latestVersion}</strong> is ready.
                </span>
                {updateResult.downloadUrl || updateResult.releaseUrl ? (
                  <button
                    type="button"
                    onClick={() =>
                      void desktop.openExternalUrl(
                        updateResult.downloadUrl || updateResult.releaseUrl || ""
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#3DDC97] text-[#08131A] font-bold cursor-pointer"
                  >
                    Download v{updateResult.latestVersion}
                    <ExternalLink className="w-3 h-3" />
                  </button>
                ) : null}
              </div>
            ) : updateResult.privateRepoNotice ? (
              updateResult.privateRepoNotice
            ) : updateResult.error ? (
              updateResult.error
            ) : (
              `You are up to date on Axel AI Writer Desktop v${updateResult.currentVersion}.`
            )}
          </div>
        ) : null}

        {hotkeyError ? (
          <div className="text-xs text-[#FF6B7A]">{hotkeyError}</div>
        ) : null}
      </section>
    </div>
  );
}
