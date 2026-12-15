import React, { useState } from "react";
import { FileText, RotateCcw, Save, Sparkles } from "lucide-react";
import {
  buildAllVoiceOptions,
  IMAGE_MODEL_OPTIONS,
  PROFILE_OPTIONS,
  resolveProfileLabel,
  resolveVoiceLabel,
  saveSettings,
  TEXT_MODEL_OPTIONS,
  type AppSettings,
} from "../lib/storage";
import { DEFAULT_VOICE_RULES } from "../lib/defaultVoiceRules";
import type { VoicePack } from "../lib/voicePack";
import { ChoiceModal, ConfirmModal, SelectorButton } from "./UiPrimitives";

export function SettingsView({
  settings,
  customVoices,
  onSettingsChange,
  onOpenVoiceStudio,
  onOpenLicensing,
  onNotify,
}: {
  settings: AppSettings;
  customVoices: VoicePack[];
  onSettingsChange: (next: AppSettings) => void;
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

  const textModelOpt =
    TEXT_MODEL_OPTIONS.find((m) => m.id === textModel) || TEXT_MODEL_OPTIONS[0];
  const imageModelOpt =
    IMAGE_MODEL_OPTIONS.find((m) => m.id === screenshotModel) ||
    IMAGE_MODEL_OPTIONS[0];

  const handleSave = () => {
    const next: AppSettings = {
      ...settings,
      textModel,
      screenshotModel,
      defaultVoice,
      defaultProfile,
      rememberLastStyle,
      axelStyle: axelStyle.trim() || DEFAULT_VOICE_RULES,
    };
    saveSettings(next);
    onSettingsChange(next);
    onNotify("Settings saved");
  };

  return (
    <div className="space-y-4">
      <div>
        <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
          CONFIGURATION
        </div>
        <h1 className="text-2xl font-bold text-[#F5F8FC] mt-1">
          Settings &amp; Models
        </h1>
        <p className="text-[13px] text-[#A5B8D0] mt-1">
          Model routing, workflow defaults, and Axel&apos;s master voice rules.
        </p>
      </div>

      {/* 1. Model Routing Card */}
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

      {/* 2. Workflow Defaults Card */}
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

      {/* 3. Axel Master Voice Rules Card */}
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
        onClick={handleSave}
        className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-[14px] text-sm font-bold bg-[#5CDCE2] text-[#08131A] hover:brightness-105 transition-all cursor-pointer"
      >
        <Save className="w-4 h-4" />
        Save settings
      </button>

      {/* Licensing Card */}
      <section className="rounded-[18px] bg-[#0F1726] border border-[#22334D] p-4 space-y-2.5">
        <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
          VERSION &amp; LICENSING
        </div>
        <div className="text-sm font-bold text-[#F5F8FC]">
          Axel AI Writer v2.0.2
        </div>
        <p className="text-xs text-[#A5B8D0]">
          Your settings and trained Voice Packs are saved locally in this browser.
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
        options={TEXT_MODEL_OPTIONS}
        selectedId={textModel}
        onSelect={(opt) => setTextModel(opt.id)}
        onClose={() => setOpenPicker(null)}
      />

      <ChoiceModal
        open={openPicker === "screenshotModel"}
        title="Select Screenshot Model"
        options={IMAGE_MODEL_OPTIONS}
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
        message="This restores Axel's default VOICE_RULES.md template."
        confirmLabel="Reset"
        onConfirm={() => {
          setAxelStyle(DEFAULT_VOICE_RULES);
          const next = { ...settings, axelStyle: DEFAULT_VOICE_RULES };
          saveSettings(next);
          onSettingsChange(next);
          onNotify("Restored default rules");
        }}
        onClose={() => setResetConfirmOpen(false)}
      />
    </div>
  );
}
