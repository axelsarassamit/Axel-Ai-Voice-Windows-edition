import React, { useRef } from "react";
import { ImagePlus, PenLine, Settings, Sparkles, FileText } from "lucide-react";
import { AxelLogo } from "./UiPrimitives";
import {
  resolveVoiceLabel,
  type AppSettings,
} from "../lib/storage";
import type { VoicePack } from "../lib/voicePack";

export function HomeView({
  settings,
  customVoices,
  onOpenWriter,
  onOpenScreenshotFile,
  onOpenVoiceStudio,
  onOpenSettings,
  onOpenLicensing,
}: {
  settings: AppSettings;
  customVoices: VoicePack[];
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
          src="/assets/bg_hero_banner.webp"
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
              v2.0.2
            </span>
          </div>

          <h1 className="text-3xl sm:text-[32px] font-bold text-[#F5F8FC] mt-3 tracking-tight">
            Axel AI Writer
          </h1>
          <p className="text-sm text-[#A5B8D0] mt-1.5 max-w-md">
            Write with intention. Sound like yourself.
          </p>

          <div className="flex flex-wrap items-center gap-2 mt-4">
            <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-[#9B8CFF]/15 text-[#9B8CFF] border border-[#9B8CFF]/40">
              Voice: {activeVoiceLabel}
            </span>
          </div>
        </div>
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
            className="text-left p-4 rounded-[18px] bg-[#0F1726] border border-[#22334D] hover:border-[#5CDCE2]/65 hover:bg-[#152136]/80 transition-colors cursor-pointer group"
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
            className="text-left p-4 rounded-[18px] bg-[#0F1726] border border-[#22334D] hover:border-[#3DDC97]/65 hover:bg-[#152136]/80 transition-colors cursor-pointer group"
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
              src="/assets/img_voice_studio.webp"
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
          Settings &amp; models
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
