import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  FolderPlus,
  HardDriveDownload,
  HardDriveUpload,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  buildMatchMyWritingStyleSkill,
  buildMatchMyWritingStyleZipBlob,
  GEMINI_SKILL_NAME,
} from "../lib/geminiSkillSync";
import {
  DRIVE_FOLDER_NAME,
  DRIVE_SKILL_FOLDER_NAME,
  type DriveSkillSyncState,
} from "../lib/driveSync";
import {
  getDesktopBridge,
  type DesktopLocalSkillSyncStatus,
} from "../lib/desktopBridge";
import { loadLearnedSamplesMap, type AppSettings } from "../lib/storage";
import type { VoicePack } from "../lib/voicePack";

function formatShortTime(iso: string | null): string {
  if (!iso) return "Not synced yet";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function GeminiSkillSyncCard({
  settings,
  customVoices,
  driveSkillState,
  driveLoading,
  hasUnsyncedChanges,
  compact = false,
  onRequestSaveAll,
  onPullDriveSkill,
  onImportSkillMarkdown,
  onNotify,
}: {
  settings: AppSettings;
  customVoices: VoicePack[];
  driveSkillState: DriveSkillSyncState | null;
  driveLoading: boolean;
  hasUnsyncedChanges: boolean;
  compact?: boolean;
  onRequestSaveAll: () => void;
  onPullDriveSkill: () => void;
  onImportSkillMarkdown: (rawMarkdown: string, sourceLabel: string) => void;
  onNotify: (msg: string) => void;
}) {
  const desktop = getDesktopBridge();
  const [localStatus, setLocalStatus] =
    useState<DesktopLocalSkillSyncStatus | null>(null);
  const [localBusy, setLocalBusy] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const generatedSkill = useMemo(
    () =>
      buildMatchMyWritingStyleSkill({
        settings,
        customVoices,
        learnedSamples: loadLearnedSamplesMap(),
      }),
    [settings, customVoices]
  );

  useEffect(() => {
    if (!desktop) return;
    let active = true;
    void desktop.getLocalSkillSyncStatus().then((st) => {
      if (active) setLocalStatus(st);
    });
    return () => {
      active = false;
    };
  }, [desktop, driveSkillState?.modifiedTime, settings.axelStyle, customVoices.length]);

  const handleWriteLocalNow = async () => {
    if (!desktop) return;
    setLocalBusy(true);
    try {
      const res = await desktop.writeLocalSkillFiles({
        skillMarkdown: generatedSkill.skillMarkdown,
        voiceRulesMarkdown: generatedSkill.voiceRulesMarkdown,
        voicePacksJson: generatedSkill.voicePacksJson,
      });
      setLocalStatus(res.status);
      if (res.ok) {
        onNotify(
          `Synced ${GEMINI_SKILL_NAME} to ${res.writtenDirs.length} local folder(s)`
        );
      } else {
        onNotify(res.error || "Could not write local skill files.");
      }
    } finally {
      setLocalBusy(false);
    }
  };

  const handlePullLocalNow = async () => {
    if (!desktop) return;
    setLocalBusy(true);
    try {
      const res = await desktop.readLocalSkillFile();
      if (!res.ok || !res.content) {
        onNotify(res.error || "No local SKILL.md found.");
        return;
      }
      onImportSkillMarkdown(res.content, "local Windows skill");
    } finally {
      setLocalBusy(false);
    }
  };

  const handleToggleConfig = async (
    key: "autoSyncLocal" | "mirrorAgentsDir"
  ) => {
    if (!desktop || !localStatus) return;
    const next = await desktop.updateLocalSkillConfig({
      [key]: !localStatus.config[key],
    });
    setLocalStatus(next);
  };

  const handlePickCustomFolder = async () => {
    if (!desktop) return;
    const res = await desktop.pickCustomSkillFolder();
    setLocalStatus(res.status);
    if (res.ok) {
      onNotify("Added custom match-my-writing-style folder");
    }
  };

  const handleClearCustomFolder = async () => {
    if (!desktop) return;
    const next = await desktop.updateLocalSkillConfig({ customSkillDir: null });
    setLocalStatus(next);
    onNotify("Removed custom skill folder");
  };

  const handleDownloadZip = async () => {
    try {
      const blob = await buildMatchMyWritingStyleZipBlob({
        settings,
        customVoices,
        learnedSamples: loadLearnedSamplesMap(),
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${GEMINI_SKILL_NAME}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify(`Downloaded ${GEMINI_SKILL_NAME}.zip (with Windows installer)`);
    } catch {
      onNotify("Could not generate skill archive.");
    }
  };

  const handleCopySkill = async () => {
    try {
      await navigator.clipboard.writeText(generatedSkill.skillMarkdown);
      onNotify(`Copied ${GEMINI_SKILL_NAME}/SKILL.md`);
    } catch {
      onNotify("Clipboard copy unavailable");
    }
  };

  const handleApplyImport = (raw: string) => {
    if (!raw.trim()) {
      onNotify("Paste or pick a SKILL.md file first.");
      return;
    }
    onImportSkillMarkdown(raw, "imported SKILL.md");
    setImportOpen(false);
    setImportText("");
  };

  return (
    <section className="rounded-[18px] bg-[#0F1726] border border-[#9B8CFF]/50 p-4 space-y-3">
      <input
        ref={fileInputRef}
        type="file"
        accept=".md,.txt,text/markdown,text/plain"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file) {
            const content = await file.text();
            handleApplyImport(content);
          }
          e.target.value = "";
        }}
      />

      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.11em] uppercase text-[#9B8CFF]">
            <Sparkles className="w-3.5 h-3.5" />
            GEMINI SKILL TOTAL SYNC · {GEMINI_SKILL_NAME}
          </span>
          <p className="text-xs text-[#A5B8D0] mt-1">
            Two-way synchronization between Axel AI Writer, Google Drive, and the Gemini skill{" "}
            <code className="font-mono text-[#5CDCE2]">{GEMINI_SKILL_NAME}</code> (Axel rules,{" "}
            {customVoices.length} custom voice{customVoices.length === 1 ? "" : "s"}, and learned samples).
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 ${
            driveSkillState?.exists && !hasUnsyncedChanges
              ? "bg-[#3DDC97]/15 text-[#3DDC97] border-[#3DDC97]/45"
              : "bg-[#9B8CFF]/15 text-[#9B8CFF] border-[#9B8CFF]/45"
          }`}
        >
          <CheckCircle2 className="w-3 h-3" />
          {driveSkillState?.exists
            ? hasUnsyncedChanges
              ? "Pending sync"
              : "Skill synced"
            : "Ready to sync"}
        </span>
      </div>

      {/* Sync Surface Summary */}
      <div className="rounded-[12px] bg-[#0B1220] border border-[#22334D] p-3 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[#6E84A3]">Google Drive Skill Path</span>
          <span className="font-mono text-[#5CDCE2] truncate">
            {DRIVE_FOLDER_NAME}/{DRIVE_SKILL_FOLDER_NAME}/SKILL.md
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[#6E84A3]">Drive Last Synced</span>
          <span className="text-[#F5F8FC] font-medium">
            {driveSkillState?.exists
              ? formatShortTime(driveSkillState.modifiedTime)
              : "Not created on Drive yet"}
          </span>
        </div>

        {desktop && localStatus ? (
          <div className="pt-2 border-t border-[#22334D]/80 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-[0.08em] uppercase text-[#5CDCE2]">
                Local Windows Skill Folders{" "}
                {localStatus.watcherActive ? "· Live Watcher Active" : ""}
              </span>
              <button
                type="button"
                onClick={() => void handlePickCustomFolder()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9B8CFF] hover:text-[#F5F8FC] cursor-pointer"
              >
                <FolderPlus className="w-3 h-3" />
                {localStatus.config.customSkillDir
                  ? "Change custom folder"
                  : "Add workspace folder"}
              </button>
            </div>

            {localStatus.targets.map((target) => (
              <div
                key={target.id}
                className="flex items-center justify-between gap-2 rounded-[10px] bg-[#0F1726] border border-[#22334D]/80 px-2.5 py-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        target.exists ? "bg-[#3DDC97]" : "bg-[#6E84A3]"
                      }`}
                    />
                    <span className="text-[#F5F8FC] font-semibold truncate">
                      {target.label}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-[#6E84A3] truncate mt-0.5">
                    {target.dirPath}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[11px] text-[#A5B8D0] hidden sm:inline">
                    {target.exists ? formatShortTime(target.modifiedTime) : "Not yet written"}
                  </span>
                  <button
                    type="button"
                    onClick={() => void desktop.openLocalSkillFolder(target.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:text-[#F5F8FC] hover:border-[#5CDCE2]/60 text-[11px] font-semibold cursor-pointer"
                    title="Open folder in Windows Explorer"
                  >
                    <FolderOpen className="w-3 h-3" />
                    Open
                  </button>
                  {target.id === "custom" ? (
                    <button
                      type="button"
                      onClick={() => void handleClearCustomFolder()}
                      className="p-1 rounded-lg text-[#6E84A3] hover:text-[#FF6B7A] cursor-pointer"
                      title="Remove custom folder"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}

            {!compact ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleToggleConfig("autoSyncLocal")}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-[10px] bg-[#0F1726] border border-[#22334D] hover:border-[#5CDCE2]/50 text-left cursor-pointer"
                >
                  <span className="text-[11px] font-semibold text-[#F5F8FC]">
                    Auto-sync local skill on Drive save/pull
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      localStatus.config.autoSyncLocal
                        ? "bg-[#3DDC97] text-[#08131A]"
                        : "bg-[#152136] text-[#6E84A3]"
                    }`}
                  >
                    {localStatus.config.autoSyncLocal ? "ON" : "OFF"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleConfig("mirrorAgentsDir")}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-[10px] bg-[#0F1726] border border-[#22334D] hover:border-[#5CDCE2]/50 text-left cursor-pointer"
                >
                  <span className="text-[11px] font-semibold text-[#F5F8FC]">
                    Mirror to ~/.agents/skills
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      localStatus.config.mirrorAgentsDir
                        ? "bg-[#5CDCE2] text-[#08131A]"
                        : "bg-[#152136] text-[#6E84A3]"
                    }`}
                  >
                    {localStatus.config.mirrorAgentsDir ? "ON" : "OFF"}
                  </span>
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="pt-1.5 border-t border-[#22334D]/80 text-[11px] text-[#A5B8D0]">
            In the Windows Desktop App, <code className="font-mono text-[#5CDCE2]">%USERPROFILE%\.gemini\skills\{GEMINI_SKILL_NAME}</code> syncs automatically in both directions with a live file watcher. In browser mode, sync via Google Drive or download the 1-click Windows installer ZIP below.
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={driveLoading}
          onClick={onRequestSaveAll}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[12px] text-xs font-bold bg-[#9B8CFF] text-[#08131A] hover:brightness-105 disabled:opacity-50 cursor-pointer"
        >
          <CloudUpload className="w-3.5 h-3.5" />
          Sync All to Drive &amp; Skill
        </button>

        <button
          type="button"
          disabled={driveLoading}
          onClick={onPullDriveSkill}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[12px] text-xs font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 disabled:opacity-50 cursor-pointer"
        >
          <CloudDownload className="w-3.5 h-3.5 text-[#5CDCE2]" />
          Pull Drive SKILL.md
        </button>

        {desktop ? (
          <>
            <button
              type="button"
              disabled={localBusy}
              onClick={() => void handleWriteLocalNow()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[12px] text-xs font-bold bg-[#3DDC97]/15 text-[#3DDC97] border border-[#3DDC97]/50 hover:bg-[#3DDC97]/25 disabled:opacity-50 cursor-pointer"
            >
              <HardDriveUpload className="w-3.5 h-3.5" />
              Push to Local Disk
            </button>
            <button
              type="button"
              disabled={localBusy}
              onClick={() => void handlePullLocalNow()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[12px] text-xs font-semibold bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:text-[#F5F8FC] disabled:opacity-50 cursor-pointer"
            >
              <HardDriveDownload className="w-3.5 h-3.5" />
              Pull Local SKILL.md
            </button>
          </>
        ) : null}

        <button
          type="button"
          onClick={() => void handleDownloadZip()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[12px] text-xs font-semibold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#9B8CFF]/60 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#9B8CFF]" />
          Download Skill ZIP
        </button>

        <button
          type="button"
          onClick={() => setImportOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[12px] text-xs font-semibold bg-[#152136] text-[#FFB547] border border-[#FFB547]/40 hover:border-[#FFB547] cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          Import SKILL.md
        </button>

        <button
          type="button"
          onClick={() => void handleCopySkill()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[12px] text-xs font-semibold bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:text-[#F5F8FC] cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" />
          Copy SKILL.md
        </button>

        {!compact ? (
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[12px] text-xs font-semibold bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:text-[#F5F8FC] cursor-pointer"
          >
            {showPreview ? (
              <EyeOff className="w-3.5 h-3.5" />
            ) : (
              <Eye className="w-3.5 h-3.5" />
            )}
            {showPreview ? "Hide preview" : "Preview SKILL.md"}
          </button>
        ) : null}
      </div>

      {/* Inline Import SKILL.md Panel */}
      {importOpen ? (
        <div className="rounded-[14px] bg-[#0B1220] border border-[#FFB547]/45 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#F5F8FC]">
              Import existing {GEMINI_SKILL_NAME}/SKILL.md
            </span>
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="text-[#6E84A3] hover:text-[#F5F8FC] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[11px] text-[#A5B8D0]">
            Imports both Axel-synced skills (lossless rules, custom voices, learned samples) and hand-edited Markdown SKILL.md files.
          </p>
          <textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            rows={5}
            placeholder="Paste SKILL.md contents here or load from disk…"
            className="w-full rounded-[10px] bg-[#0F1726] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none p-2.5 text-xs font-mono text-[#F5F8FC] placeholder:text-[#6E84A3]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 rounded-[10px] text-xs font-semibold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 cursor-pointer"
            >
              Pick SKILL.md file…
            </button>
            <button
              type="button"
              onClick={() => handleApplyImport(importText)}
              className="px-3.5 py-1.5 rounded-[10px] text-xs font-bold bg-[#5CDCE2] text-[#08131A] hover:brightness-105 cursor-pointer"
            >
              Apply to Axel AI Writer
            </button>
          </div>
        </div>
      ) : null}

      {/* Live SKILL.md Preview */}
      {showPreview ? (
        <div className="rounded-[12px] bg-[#070B12] border border-[#22334D] p-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-mono text-[#5CDCE2]">
              {GEMINI_SKILL_NAME}/SKILL.md
            </span>
            <span className="text-[11px] text-[#6E84A3]">
              {generatedSkill.skillMarkdown.length.toLocaleString()} chars
            </span>
          </div>
          <pre className="max-h-72 overflow-auto text-[11px] font-mono text-[#A5B8D0] whitespace-pre-wrap leading-relaxed">
            {generatedSkill.skillMarkdown}
          </pre>
        </div>
      ) : null}
    </section>
  );
}
