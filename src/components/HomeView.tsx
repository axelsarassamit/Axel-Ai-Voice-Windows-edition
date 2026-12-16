import React, { useRef } from "react";
import {
  Cloud,
  CloudUpload,
  FileText,
  ImagePlus,
  PenLine,
  RefreshCw,
  Settings,
  Sparkles,
} from "lucide-react";
import { AxelLogo } from "./UiPrimitives";
import { PWAInstallButton } from "./PWAInstallButton";
import {
  APP_VERSION,
  resolveVoiceLabel,
  type AppSettings,
} from "../lib/storage";
import {
  DRIVE_FOLDER_NAME,
  DRIVE_SETTINGS_FILENAME,
  type DriveSyncState,
} from "../lib/driveSync";
import type { VoicePack } from "../lib/voicePack";

function formatSyncTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function HomeView({
  settings,
  customVoices,
  userEmail,
  driveState,
  driveLoading,
  driveError,
  hasUnsyncedChanges,
  onPullDrive,
  onRequestSaveDrive,
  onOpenWriter,
  onOpenScreenshotFile,
  onOpenVoiceStudio,
  onOpenSettings,
  onOpenLicensing,
}: {
  settings: AppSettings;
  customVoices: VoicePack[];
  userEmail: string;
  driveState: DriveSyncState | null;
  driveLoading: boolean;
  driveError: string | null;
  hasUnsyncedChanges: boolean;
  onPullDrive: () => void;
  onRequestSaveDrive: () => void;
  onOpenWriter: () => void;
  onOpenScreenshotFile: (file: File) => void;
  onOpenVoiceStudio: () => void;
  onOpenSettings: () => void;
  onOpenLicensing: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeVoiceId = settings.rememberLastStyle
    ? settings.lastVoice
    : settings.defaultVoice;
  const activeVoiceLabel = resolveVoiceLabel(activeVoiceId, customVoices);
  const totalVoices = 1 + customVoices.length;

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onOpenScreenshotFile(file);
          e.target.value = "";
        }}
      />

      {/* Hero Banner with original Nano Banana artwork */}
      <section className="relative overflow-hidden rounded-[22px] bg-[#0F1726] border border-[#22334D]">
        <img
          src="assets/bg_hero_banner.webp"
          alt="Axel AI Writer studio artwork"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, rgba(7,11,18,0.94) 0%, rgba(7,11,18,0.74) 55%, rgba(7,11,18,0.34) 100%)",
          }}
        />
        <div className="relative p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-6 h-6 rounded-md overflow-hidden border border-[#22334D] bg-[#070B12] shrink-0">
                <AxelLogo className="w-full h-full" />
              </div>
              <span className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
                YOUR WORDS · YOUR VOICE
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#5CDCE2]/15 text-[#5CDCE2] border border-[#5CDCE2]/35">
              v{APP_VERSION}
            </span>
          </div>

          <h1 className="text-3xl sm:text-[32px] font-bold text-[#F5F8FC] mt-3 tracking-tight">
            Axel AI Writer
          </h1>
          <p className="text-sm text-[#A5B8D0] mt-1.5 max-w-md">
            Write with intention. Sound like yourself — synced via Google Drive across Windows and Android.
          </p>

          <div className="flex flex-wrap items-center gap-2 mt-4">
            <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-[#9B8CFF]/15 text-[#9B8CFF] border border-[#9B8CFF]/40">
              Voice: {activeVoiceLabel}
            </span>
            <PWAInstallButton compact />
          </div>
        </div>
      </section>

      {/* Google Drive Shared Storage Card */}
      <section className="rounded-[18px] bg-[#0F1726] border border-[#22334D] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.11em] uppercase text-[#3DDC97]">
            <Cloud className="w-3.5 h-3.5" />
            GOOGLE DRIVE SHARED STORAGE
          </span>
          <span className="text-xs text-[#6E84A3] truncate">{userEmail}</span>
        </div>

        {driveLoading ? (
          <div className="space-y-2 py-1 animate-pulse">
            <div className="h-4 w-2/3 rounded bg-[#152136]" />
            <div className="h-3 w-1/2 rounded bg-[#152136]" />
          </div>
        ) : driveError ? (
          <div className="rounded-[12px] bg-[#FF6B7A]/15 border border-[#FF6B7A]/45 p-3 text-xs text-[#FF6B7A] flex items-center justify-between gap-3">
            <span>{driveError}</span>
            <button
              type="button"
              onClick={onPullDrive}
              className="px-3 py-1.5 rounded-[10px] font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : driveState?.exists ? (
          <div className="space-y-2.5">
            <div className="text-sm text-[#F5F8FC] font-medium">
              Synced file:{" "}
              <span className="font-mono text-xs text-[#5CDCE2]">
                {DRIVE_FOLDER_NAME}/{DRIVE_SETTINGS_FILENAME}
              </span>
            </div>
            <div className="text-xs text-[#A5B8D0]">
              {driveState.modifiedTime
                ? `Last updated in Drive: ${formatSyncTime(driveState.modifiedTime)}`
                : "Connected to Google Drive"}
              {hasUnsyncedChanges ? " · Unsaved local changes" : ""}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={onPullDrive}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[12px] text-xs font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#5CDCE2]" />
                Reload from Drive
              </button>
              <button
                type="button"
                onClick={onRequestSaveDrive}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[12px] text-xs font-bold cursor-pointer ${
                  hasUnsyncedChanges
                    ? "bg-[#3DDC97] text-[#08131A]"
                    : "bg-[#3DDC97]/15 text-[#3DDC97] border border-[#3DDC97]/50 hover:bg-[#3DDC97]/25"
                }`}
              >
                <CloudUpload className="w-3.5 h-3.5" />
                {hasUnsyncedChanges ? "Save changes to Drive" : "Save to Drive"}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="text-sm font-bold text-[#F5F8FC]">
              No shared settings file found in Google Drive yet
            </div>
            <p className="text-xs text-[#A5B8D0] leading-relaxed">
              Create{" "}
              <span className="font-mono text-[#5CDCE2]">
                {DRIVE_FOLDER_NAME}/{DRIVE_SETTINGS_FILENAME}
              </span>{" "}
              in your Google Drive so both your Windows desktop app and Android
              app can load and save the same settings and voices.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onRequestSaveDrive}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[12px] text-xs font-bold bg-[#3DDC97] text-[#08131A] hover:brightness-105 cursor-pointer"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                Create settings file on Google Drive
              </button>
              <button
                type="button"
                onClick={onPullDrive}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[12px] text-xs font-bold bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:text-[#F5F8FC] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Check Drive again
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Writing Workspace */}
      <div>
        <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2] px-0.5 mb-2.5">
          WRITING WORKSPACE
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onOpenWriter}
            className="text-left p-4 rounded-[18px] bg-[#0F1726] border border-[#22334D] hover:border-[#5CDCE2]/65 hover:bg-[#152136]/80 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[17px] font-bold text-[#F5F8FC]">
                <PenLine className="w-4 h-4 text-[#5CDCE2]" />
                Write or rewrite
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#5CDCE2]/15 text-[#5CDCE2] border border-[#5CDCE2]/35 shrink-0">
                STREAMING STUDIO
              </span>
            </div>
            <p className="text-[13px] text-[#A5B8D0] mt-2 leading-relaxed">
              Paste text to rewrite, answer, shorten, fix English, or translate in your voice.
            </p>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-left p-4 rounded-[18px] bg-[#0F1726] border border-[#22334D] hover:border-[#3DDC97]/65 hover:bg-[#152136]/80 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[17px] font-bold text-[#F5F8FC]">
                <ImagePlus className="w-4 h-4 text-[#3DDC97]" />
                Answer a screenshot
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#3DDC97]/15 text-[#3DDC97] border border-[#3DDC97]/35 shrink-0">
                VISION READY
              </span>
            </div>
            <p className="text-[13px] text-[#A5B8D0] mt-2 leading-relaxed">
              Upload a message or chat screenshot and draft a direct reply immediately.
            </p>
          </button>
        </div>
      </div>

      {/* Featured Voice Studio Card */}
      <button
        type="button"
        onClick={onOpenVoiceStudio}
        className="w-full text-left p-4 rounded-[18px] border border-[#9B8CFF]/50 hover:border-[#9B8CFF] transition-colors cursor-pointer"
        style={{
          background:
            "linear-gradient(135deg, rgba(21,33,54,0.96) 0%, rgba(15,23,38,0.96) 100%)",
        }}
      >
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-[14px] overflow-hidden border border-[#9B8CFF]/45 bg-[#070B12] shrink-0">
            <img
              src="assets/img_voice_studio.webp"
              alt="Voice Studio emblem"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#9B8CFF] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                AI PLUGIN ADD-ON
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#9B8CFF]/15 text-[#9B8CFF] border border-[#9B8CFF]/35 shrink-0">
                {totalVoices === 1 ? "1 master" : `${totalVoices} voices`}
              </span>
            </div>
            <div className="text-[17px] font-bold text-[#F5F8FC] mt-1">
              Voice Studio &amp; Trainer
            </div>
            <p className="text-[13px] text-[#A5B8D0] mt-0.5 leading-relaxed">
              Train custom voices from your samples &amp; export Voice Packs or SKILL.md for your AI plugin.
            </p>
          </div>
        </div>
      </button>

      {/* Bottom Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex items-center justify-center gap-2 py-3 px-4 rounded-[14px] text-[13px] font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 transition-colors cursor-pointer"
        >
          <Settings className="w-4 h-4 text-[#5CDCE2]" />
          Settings &amp; Drive sync
        </button>
        <button
          type="button"
          onClick={onOpenLicensing}
          className="flex items-center justify-center gap-2 py-3 px-4 rounded-[14px] text-[13px] font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 transition-colors cursor-pointer"
        >
          <FileText className="w-4 h-4 text-[#A5B8D0]" />
          License &amp; EULA
        </button>
      </div>
    </div>
  );
}
