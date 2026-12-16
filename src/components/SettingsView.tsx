import React, { useEffect, useState } from "react";
import {
  Cloud,
  CloudUpload,
  Copy,
  FileText,
  LogOut,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  APP_VERSION,
  buildAllVoiceOptions,
  IMAGE_MODEL_OPTIONS,
  loadDailyUsage,
  PROFILE_OPTIONS,
  resolveProfileLabel,
  resolveVoiceLabel,
  saveSettings,
  TEXT_MODEL_OPTIONS,
  type AppSettings,
} from "../lib/storage";
import {
  DRIVE_FOLDER_NAME,
  DRIVE_SETTINGS_FILENAME,
  DRIVE_SYNC_SCHEMA_V1,
  type DriveSkillSyncState,
  type DriveSyncState,
} from "../lib/driveSync";
import { DEFAULT_VOICE_RULES } from "../lib/defaultVoiceRules";
import type { VoicePack } from "../lib/voicePack";
import { ChoiceModal, ConfirmModal, SelectorButton } from "./UiPrimitives";
import { PWAInstallButton } from "./PWAInstallButton";
import { DesktopConnectionCard } from "./DesktopConnectionCard";
import { GeminiSkillSyncCard } from "./GeminiSkillSyncCard";

export function SettingsView({
  settings,
  customVoices,
  userEmail,
  driveState,
  driveSkillState,
  driveLoading,
  hasUnsyncedChanges,
  hotkey,
  onHotkeyUpdated,
  onOpenQuickRewriteTest,
  onSettingsChange,
  onPullDrive,
  onPullDriveSkill,
  onImportSkillMarkdown,
  onRequestSaveDrive,
  onRequestDeleteDrive,
  onSignOut,
  onOpenVoiceStudio,
  onOpenLicensing,
  onNotify,
}: {
  settings: AppSettings;
  customVoices: VoicePack[];
  userEmail: string;
  driveState: DriveSyncState | null;
  driveSkillState: DriveSkillSyncState | null;
  driveLoading: boolean;
  hasUnsyncedChanges: boolean;
  hotkey: string;
  onHotkeyUpdated: (next: string) => void;
  onOpenQuickRewriteTest: () => void;
  onSettingsChange: (next: AppSettings, markDirty?: boolean) => void;
  onPullDrive: () => void;
  onPullDriveSkill: () => void;
  onImportSkillMarkdown: (rawMarkdown: string, sourceLabel: string) => void;
  onRequestSaveDrive: (overrideSettings?: AppSettings) => void;
  onRequestDeleteDrive: () => void;
  onSignOut: () => void;
  onOpenVoiceStudio: () => void;
  onOpenLicensing: () => void;
  onNotify: (msg: string) => void;
}) {
  const [textModel, setTextModel] = useState(settings.textModel);
  const [screenshotModel, setScreenshotModel] = useState(
    settings.screenshotModel
  );
  const [defaultVoice, setDefaultVoice] = useState(settings.defaultVoice);
  const [defaultProfile, setDefaultProfile] = useState(settings.defaultProfile);
  const [rememberLastStyle, setRememberLastStyle] = useState(
    settings.rememberLastStyle
  );
  const [axelStyle, setAxelStyle] = useState(settings.axelStyle);

  const [openPicker, setOpenPicker] = useState<
    "textModel" | "screenshotModel" | "defaultVoice" | "defaultProfile" | null
  >(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  // Sync local form fields when settings are reloaded from Google Drive
  useEffect(() => {
    setTextModel(settings.textModel);
    setScreenshotModel(settings.screenshotModel);
    setDefaultVoice(settings.defaultVoice);
    setDefaultProfile(settings.defaultProfile);
    setRememberLastStyle(settings.rememberLastStyle);
    setAxelStyle(settings.axelStyle);
  }, [settings]);

  const textModelOptions = TEXT_MODEL_OPTIONS.some((m) => m.id === textModel)
    ? TEXT_MODEL_OPTIONS
    : [
        ...TEXT_MODEL_OPTIONS,
        { id: textModel, title: textModel, subtitle: "Synced / discovered Gemini model" },
      ];
  const imageModelOptions = IMAGE_MODEL_OPTIONS.some((m) => m.id === screenshotModel)
    ? IMAGE_MODEL_OPTIONS
    : [
        ...IMAGE_MODEL_OPTIONS,
        {
          id: screenshotModel,
          title: screenshotModel,
          subtitle: "Synced / discovered Gemini vision model",
        },
      ];

  const textModelOpt =
    textModelOptions.find((m) => m.id === textModel) || textModelOptions[0];
  const imageModelOpt =
    imageModelOptions.find((m) => m.id === screenshotModel) ||
    imageModelOptions[0];
  const dailyUsage = loadDailyUsage();

  const buildNextSettings = (): AppSettings => ({
    ...settings,
    textModel,
    screenshotModel,
    defaultVoice,
    defaultProfile,
    rememberLastStyle,
    axelStyle: axelStyle.trim() || DEFAULT_VOICE_RULES,
  });

  const handleSaveAndSync = () => {
    const next = buildNextSettings();
    saveSettings(next);
    onSettingsChange(next, true);
    onRequestSaveDrive(next);
  };

  const handleCopyAndroidBridgeSpec = async () => {
    const spec = JSON.stringify(
      {
        schema: DRIVE_SYNC_SCHEMA_V1,
        googleDriveFolder: DRIVE_FOLDER_NAME,
        fileName: DRIVE_SETTINGS_FILENAME,
        fileId: driveState?.fileId || null,
        scope: "https://www.googleapis.com/auth/drive.file",
        note: "Sign in with the same Google account in Axel AI Writer Android and read/write this JSON file to keep Settings, Axel Voice Rules, Custom Voice Packs, and Learned Samples synchronized with Windows.",
      },
      null,
      2
    );
    try {
      await navigator.clipboard.writeText(spec);
      onNotify("Copied Google Drive sync spec for Android");
    } catch {
      onNotify("Could not copy to clipboard");
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
          CONFIGURATION &amp; SYNC
        </div>
        <h1 className="text-2xl font-bold text-[#F5F8FC] mt-1">
          Settings &amp; Google Drive Sync
        </h1>
        <p className="text-[13px] text-[#A5B8D0] mt-1">
          Shared Google Drive storage for Windows &amp; Android, model routing, and Axel&apos;s master voice rules.
        </p>
      </div>

      {/* 0. Windows Desktop Connection Hub & Global Hotkey Card */}
      <DesktopConnectionCard
        hotkey={hotkey}
        onHotkeyUpdated={onHotkeyUpdated}
        onOpenQuickRewriteTest={onOpenQuickRewriteTest}
        onNotify={onNotify}
      />

      {/* 1. Google Drive Sync & Windows Desktop Card */}
      <section className="rounded-[18px] bg-[#0F1726] border border-[#3DDC97]/45 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.11em] uppercase text-[#3DDC97]">
            <Cloud className="w-3.5 h-3.5" />
            GOOGLE DRIVE SYNC · WINDOWS &amp; ANDROID
          </span>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:text-[#FF6B7A] hover:border-[#FF6B7A]/50 cursor-pointer"
          >
            <LogOut className="w-3 h-3" />
            Sign out
          </button>
        </div>

        <div className="rounded-[12px] bg-[#0B1220] border border-[#22334D] p-3 space-y-1 text-xs">
          <div className="flex justify-between gap-2">
            <span className="text-[#6E84A3]">Account</span>
            <span className="text-[#F5F8FC] font-medium truncate">{userEmail}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#6E84A3]">Drive Path</span>
            <span className="text-[#5CDCE2] font-mono truncate">
              {DRIVE_FOLDER_NAME}/{DRIVE_SETTINGS_FILENAME}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#6E84A3]">Schema</span>
            <span className="text-[#A5B8D0] font-mono">{DRIVE_SYNC_SCHEMA_V1}</span>
          </div>
          {driveState?.fileId ? (
            <div className="flex justify-between gap-2">
              <span className="text-[#6E84A3]">Drive File ID</span>
              <span className="text-[#A5B8D0] font-mono truncate max-w-[220px]">
                {driveState.fileId}
              </span>
            </div>
          ) : (
            <div className="text-[#FFB547] pt-1">
              Not yet saved to Google Drive. Click Save to Drive below to create the shared file.
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={driveLoading}
            onClick={onPullDrive}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[12px] text-xs font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#5CDCE2] ${driveLoading ? "animate-spin" : ""}`} />
            Pull from Drive
          </button>

          <button
            type="button"
            disabled={driveLoading}
            onClick={handleSaveAndSync}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[12px] text-xs font-bold bg-[#3DDC97] text-[#08131A] hover:brightness-105 disabled:opacity-50 cursor-pointer"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            {hasUnsyncedChanges ? "Save changes to Drive" : "Save to Drive"}
          </button>

          <button
            type="button"
            onClick={handleCopyAndroidBridgeSpec}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[12px] text-xs font-semibold bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:text-[#F5F8FC] cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy Android Sync Spec
          </button>

          {driveState?.fileId ? (
            <button
              type="button"
              disabled={driveLoading}
              onClick={onRequestDeleteDrive}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[12px] text-xs font-semibold bg-[#FF6B7A]/15 text-[#FF6B7A] border border-[#FF6B7A]/45 hover:bg-[#FF6B7A]/25 disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete cloud file
            </button>
          ) : null}
        </div>

        <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-[#22334D]/80">
          <span className="text-xs text-[#A5B8D0]">
            Run Axel AI Writer as a standalone app window on Windows.
          </span>
          <PWAInstallButton />
        </div>
      </section>

      {/* 1.5 Gemini Skill Total Sync (`match-my-writing-style`) */}
      <GeminiSkillSyncCard
        settings={buildNextSettings()}
        customVoices={customVoices}
        driveSkillState={driveSkillState}
        driveLoading={driveLoading}
        hasUnsyncedChanges={hasUnsyncedChanges}
        onRequestSaveAll={handleSaveAndSync}
        onPullDriveSkill={onPullDriveSkill}
        onImportSkillMarkdown={onImportSkillMarkdown}
        onNotify={onNotify}
      />

      {/* 2. Model Routing Card */}
      <section className="rounded-[18px] bg-[#0F1726] border border-[#22334D] p-4 space-y-3">
        <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
          MODEL ROUTING
        </div>

        <SelectorButton
          label="TEXT MODEL"
          title={textModelOpt.title}
          subtitle={textModelOpt.subtitle}
          onClick={() => setOpenPicker("textModel")}
        />

        <SelectorButton
          label="SCREENSHOT MODEL"
          title={imageModelOpt.title}
          subtitle={imageModelOpt.subtitle}
          onClick={() => setOpenPicker("screenshotModel")}
        />

        <p className="text-xs text-[#6E84A3]">
          Automatic selects the best active Gemini model with seamless fallback.
        </p>
      </section>

      {/* 3. Workflow Defaults Card */}
      <section className="rounded-[18px] bg-[#0F1726] border border-[#22334D] p-4 space-y-3">
        <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
          WORKFLOW DEFAULTS
        </div>

        <SelectorButton
          label="DEFAULT VOICE"
          title={resolveVoiceLabel(defaultVoice, customVoices)}
          onClick={() => setOpenPicker("defaultVoice")}
        />

        <SelectorButton
          label="DEFAULT PROFILE"
          title={resolveProfileLabel(defaultProfile)}
          onClick={() => setOpenPicker("defaultProfile")}
        />

        <button
          type="button"
          onClick={() => setRememberLastStyle((v) => !v)}
          className="w-full text-left flex items-center justify-between gap-3 px-3.5 py-3 rounded-[14px] bg-[#0B1220] border border-[#22334D] hover:border-[#5CDCE2]/50 transition-colors cursor-pointer"
        >
          <div>
            <div className="text-sm font-bold text-[#F5F8FC]">
              Remember last Voice &amp; Profile
            </div>
            <div className="text-xs text-[#A5B8D0] mt-0.5">
              Reopen Writer with the last style you used
            </div>
          </div>
          <span
            className={`px-3 py-1 rounded-full text-[11px] font-bold shrink-0 ${
              rememberLastStyle
                ? "bg-[#5CDCE2] text-[#08131A]"
                : "bg-[#152136] text-[#6E84A3] border border-[#22334D]"
            }`}
          >
            {rememberLastStyle ? "ON" : "OFF"}
          </span>
        </button>
      </section>

      {/* 4. Axel Master Voice Rules Card */}
      <section className="rounded-[18px] bg-[#0F1726] border border-[#22334D] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
            AXEL VOICE RULES
          </span>
          <button
            type="button"
            onClick={() => setResetConfirmOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-[#152136] text-[#FFB547] border border-[#FFB547]/40 hover:border-[#FFB547] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset default
          </button>
        </div>

        <textarea
          value={axelStyle}
          onChange={(e) => setAxelStyle(e.target.value)}
          rows={9}
          placeholder="Axel's personal voice rules"
          className="w-full rounded-[14px] bg-[#0B1220] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none px-3.5 py-3 text-[13px] font-mono text-[#F5F8FC] placeholder:text-[#6E84A3] resize-y leading-relaxed"
        />

        <p className="text-xs text-[#6E84A3]">
          Applied whenever Voice is set to Axel. Use Voice Studio to train additional custom voices or export Voice Packs.
        </p>

        <button
          type="button"
          onClick={onOpenVoiceStudio}
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-[14px] text-[13px] font-bold bg-[#9B8CFF]/15 text-[#9B8CFF] border border-[#9B8CFF] hover:bg-[#9B8CFF]/25 transition-colors cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          Open in Voice Studio &amp; Plugin Exporter
        </button>
      </section>

      {/* Save Primary CTA */}
      <button
        type="button"
        onClick={handleSaveAndSync}
        className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-[14px] text-sm font-bold bg-[#5CDCE2] text-[#08131A] hover:brightness-105 transition-all cursor-pointer"
      >
        <Save className="w-4 h-4" />
        Save settings to Google Drive
      </button>

      {/* Licensing & Daily Telemetry Card */}
      <section className="rounded-[18px] bg-[#0F1726] border border-[#22334D] p-4 space-y-2.5">
        <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
          VERSION, TELEMETRY &amp; LICENSING
        </div>
        <div className="text-sm font-bold text-[#F5F8FC]">
          Axel AI Writer v{APP_VERSION}
        </div>
        <div className="rounded-[12px] bg-[#0B1220] border border-[#22334D] p-3 text-xs space-y-1">
          <div className="flex justify-between gap-2">
            <span className="text-[#6E84A3]">Today&apos;s usage ({dailyUsage.day})</span>
            <span className="text-[#5CDCE2] font-mono font-medium">
              {dailyUsage.requests} request(s)
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#6E84A3]">Tokens (prompt / out / thinking)</span>
            <span className="text-[#A5B8D0] font-mono">
              {dailyUsage.promptTokens.toLocaleString()} / {dailyUsage.outputTokens.toLocaleString()} / {dailyUsage.thinkingTokens.toLocaleString()}
            </span>
          </div>
        </div>
        <p className="text-xs text-[#A5B8D0]">
          Shared settings and trained Voice Packs are synced via your personal Google Drive across Windows and Android.
        </p>
        <button
          type="button"
          onClick={onOpenLicensing}
          className="inline-flex items-center gap-2 py-2.5 px-4 rounded-[14px] text-xs font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 cursor-pointer"
        >
          <FileText className="w-3.5 h-3.5" />
          License &amp; EULA
        </button>
      </section>

      {/* Modals */}
      <ChoiceModal
        open={openPicker === "textModel"}
        title="Select Text Model"
        options={textModelOptions}
        selectedId={textModel}
        onSelect={(opt) => setTextModel(opt.id)}
        onClose={() => setOpenPicker(null)}
      />

      <ChoiceModal
        open={openPicker === "screenshotModel"}
        title="Select Screenshot Model"
        options={imageModelOptions}
        selectedId={screenshotModel}
        onSelect={(opt) => setScreenshotModel(opt.id)}
        onClose={() => setOpenPicker(null)}
      />

      <ChoiceModal
        open={openPicker === "defaultVoice"}
        title="Default Voice"
        options={buildAllVoiceOptions(customVoices)}
        selectedId={defaultVoice}
        extraActionLabel="+ Open Voice Studio"
        onExtraAction={onOpenVoiceStudio}
        onSelect={(opt) => setDefaultVoice(opt.id)}
        onClose={() => setOpenPicker(null)}
      />

      <ChoiceModal
        open={openPicker === "defaultProfile"}
        title="Default Profile"
        options={PROFILE_OPTIONS}
        selectedId={defaultProfile}
        onSelect={(opt) => setDefaultProfile(opt.id)}
        onClose={() => setOpenPicker(null)}
      />

      <ConfirmModal
        open={resetConfirmOpen}
        title="Reset Axel Voice Rules?"
        message="This restores Axel's default VOICE_RULES.md template locally. Save to Google Drive afterwards to update your synced cloud file."
        confirmLabel="Reset"
        onConfirm={() => {
          setAxelStyle(DEFAULT_VOICE_RULES);
          const next = { ...settings, axelStyle: DEFAULT_VOICE_RULES };
          saveSettings(next);
          onSettingsChange(next, true);
          onNotify("Restored default rules");
        }}
        onClose={() => setResetConfirmOpen(false)}
      />
    </div>
  );
}
