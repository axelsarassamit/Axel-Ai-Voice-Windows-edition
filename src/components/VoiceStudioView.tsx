import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Copy,
  Download,
  FileUp,
  FolderInput,
  Play,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  AXEL_VOICE_ID,
  clampTraits,
  DEFAULT_TRAITS,
  newVoiceId,
  parseVoicePackImport,
  slugify,
  VOICE_PACK_SCHEMA_V1,
  voicePackToJsonString,
  voicePackToRulesMarkdown,
  voicePackToSkillMarkdown,
  voicePackToSystemInstruction,
  type VoicePack,
  type VoiceTraits,
} from "../lib/voicePack";
import {
  buildAxelMasterPack,
  deleteCustomVoice,
  getLearnedSamples,
  saveCustomVoice,
  saveSettings,
  type AppSettings,
} from "../lib/storage";
import {
  downloadTextFile,
  streamWriter,
  trainVoiceApi,
} from "../lib/apiClient";
import type { DriveSkillSyncState } from "../lib/driveSync";
import { ConfirmModal } from "./UiPrimitives";
import { VoiceTrainingPlaybook } from "./VoiceTrainingPlaybook";
import { CorpusImporterBench } from "./CorpusImporterBench";
import { GeminiSkillSyncCard } from "./GeminiSkillSyncCard";

const NEW_VOICE_ID = "__new__";

const SANDBOX_PRESETS = [
  {
    label: "Recruiter reply",
    prompt:
      "Thank a recruiter politely, decline the role for now, and say I'm focused on building my own infrastructure tools.",
  },
  {
    label: "Fix update",
    prompt:
      "Explain to the team that the midnight outage happened because a TLS cert rotated silently and I automated renewal checks so it stays fixed.",
  },
  {
    label: "Social post",
    prompt:
      "Write a 3-sentence post about why I keep my writing tools focused and lean instead of adding bloat.",
  },
];

function parseSamplesList(rawText: string): string[] {
  const raw = rawText.trim();
  if (!raw) return [];
  if (raw.includes("---")) {
    return raw
      .split(/^-{3,}\s*$/m)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  const paragraphs = raw
    .split(/\n\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  return paragraphs.length > 0 ? paragraphs : [raw];
}

function parseBannedList(rawText: string): string[] {
  return Array.from(
    new Set(
      rawText
        .split(/[,\n]/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

function nextLevel(current: number): number {
  return current >= 5 ? 1 : current + 1;
}

export function VoiceStudioView({
  settings,
  customVoices,
  accessToken,
  driveSkillState,
  driveLoading = false,
  hasUnsyncedChanges,
  onAuthExpired,
  onSettingsChange,
  onCustomVoicesChange,
  onRequestSaveDrive,
  onPullDriveSkill,
  onImportSkillMarkdown,
  onNotify,
}: {
  settings: AppSettings;
  customVoices: VoicePack[];
  accessToken: string | null;
  driveSkillState?: DriveSkillSyncState | null;
  driveLoading?: boolean;
  hasUnsyncedChanges?: boolean;
  onAuthExpired: (msg?: string) => void;
  onSettingsChange: (next: AppSettings) => void;
  onCustomVoicesChange: (voices: VoicePack[]) => void;
  onRequestSaveDrive?: () => void;
  onPullDriveSkill?: () => void;
  onImportSkillMarkdown?: (rawMarkdown: string, sourceLabel: string) => void;
  onNotify: (msg: string) => void;
}) {
  const [studioMode, setStudioMode] = useState<"studio" | "import" | "guide">(
    "studio"
  );
  const [activeVoiceId, setActiveVoiceId] = useState<string>(AXEL_VOICE_ID);
  const [lastLoadedPack, setLastLoadedPack] = useState<VoicePack | null>(null);

  const [name, setName] = useState("");
  const [roleTag, setRoleTag] = useState("");
  const [traits, setTraits] = useState<VoiceTraits>({ ...DEFAULT_TRAITS });
  const [bannedText, setBannedText] = useState("");
  const [samplesText, setSamplesText] = useState("");
  const [rulesMarkdown, setRulesMarkdown] = useState("");
  const [dnaSummary, setDnaSummary] = useState("");
  const [dnaDos, setDnaDos] = useState<string[]>([]);
  const [dnaDonts, setDnaDonts] = useState<string[]>([]);
  const [refineFeedback, setRefineFeedback] = useState("");

  const [isTraining, setIsTraining] = useState(false);
  const [trainStatus, setTrainStatus] = useState<{
    text: string;
    tone: "cyan" | "emerald" | "amber" | "coral";
  } | null>(null);

  const [sandboxPrompt, setSandboxPrompt] = useState(
    "Thank a client for waiting, confirm the deploy is live, and state next steps in 2 sentences."
  );
  const [sandboxOutput, setSandboxOutput] = useState("");
  const [sandboxRunning, setSandboxRunning] = useState(false);
  const [sandboxStatus, setSandboxStatus] = useState<{
    text: string;
    tone: "cyan" | "emerald" | "amber" | "coral";
  } | null>(null);

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importPasteText, setImportPasteText] = useState("");

  const sampleFileInputRef = useRef<HTMLInputElement | null>(null);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const trainAbortRef = useRef<AbortController | null>(null);
  const sandboxAbortRef = useRef<AbortController | null>(null);

  const loadVoiceIntoEditor = (voiceId: string, voicesOverride?: VoicePack[]) => {
    const list = voicesOverride ?? customVoices;
    setActiveVoiceId(voiceId);

    if (voiceId === NEW_VOICE_ID) {
      setLastLoadedPack(null);
      setName("");
      setRoleTag("");
      setTraits({ ...DEFAULT_TRAITS });
      setBannedText("em dashes, delve, leverage");
      setSamplesText("");
      setRulesMarkdown("");
      setDnaSummary(
        "New voice profile — paste 2–5 writing samples above and click Analyze & Train Voice."
      );
      setDnaDos([]);
      setDnaDonts([]);
      return;
    }

    const pack =
      voiceId === AXEL_VOICE_ID
        ? buildAxelMasterPack(settings)
        : list.find((v) => v.id === voiceId) || buildAxelMasterPack(settings);

    setActiveVoiceId(pack.id);
    setLastLoadedPack(pack);
    setName(pack.name);
    setRoleTag(pack.roleTag);
    setTraits(clampTraits(pack.traits));
    setBannedText(pack.bannedTerms.join(", "));
    setSamplesText(pack.fewShotSamples.join("\n\n---\n\n"));
    setRulesMarkdown(pack.rulesMarkdown);
    setDnaSummary(pack.summary || "Custom writing rules ready.");
    setDnaDos(pack.dos);
    setDnaDonts(pack.donts);
  };

  useEffect(() => {
    loadVoiceIntoEditor(AXEL_VOICE_ID);
    return () => {
      trainAbortRef.current?.abort();
      sandboxAbortRef.current?.abort();
    };
  }, []);

  // Keep master Axel rules fresh when synced externally from match-my-writing-style/SKILL.md or Google Drive
  useEffect(() => {
    if (activeVoiceId === AXEL_VOICE_ID && settings.axelStyle) {
      setRulesMarkdown(settings.axelStyle);
    }
  }, [activeVoiceId, settings.axelStyle]);

  const buildPackFromInputs = (): VoicePack => {
    const resolvedName = name.trim() || "Custom Voice";
    const id =
      activeVoiceId === AXEL_VOICE_ID
        ? AXEL_VOICE_ID
        : activeVoiceId === NEW_VOICE_ID
          ? newVoiceId(resolvedName)
          : activeVoiceId;

    return {
      schema: VOICE_PACK_SCHEMA_V1,
      id,
      name: id === AXEL_VOICE_ID ? "Axel" : resolvedName,
      roleTag: roleTag.trim(),
      version: lastLoadedPack?.version || 1,
      updatedAt: new Date().toISOString(),
      summary: lastLoadedPack?.summary || "",
      traits: clampTraits(traits),
      dos: lastLoadedPack?.dos || [],
      donts: lastLoadedPack?.donts || [],
      bannedTerms: parseBannedList(bannedText),
      rulesMarkdown: rulesMarkdown.trim(),
      fewShotSamples: parseSamplesList(samplesText).slice(0, 5),
    };
  };

  const persistPack = (pack: VoicePack): VoicePack[] => {
    if (pack.id === AXEL_VOICE_ID) {
      const nextSettings: AppSettings = {
        ...settings,
        axelStyle: pack.rulesMarkdown || settings.axelStyle,
      };
      saveSettings(nextSettings);
      onSettingsChange(nextSettings);
      return customVoices;
    }
    const nextVoices = saveCustomVoice(pack);
    onCustomVoicesChange(nextVoices);
    return nextVoices;
  };

  const handleRunTraining = async (
    feedback: string,
    override?: { samples: string[]; channelSummary?: string }
  ) => {
    const samples = override?.samples?.length
      ? override.samples
      : parseSamplesList(samplesText);
    const existingPack = feedback.trim()
      ? buildPackFromInputs()
      : lastLoadedPack;

    if (samples.length === 0 && !existingPack?.rulesMarkdown?.trim()) {
      setTrainStatus({
        text: "Import from the Corpus Importer or paste at least one writing sample first.",
        tone: "amber",
      });
      return;
    }

    trainAbortRef.current?.abort();
    const controller = new AbortController();
    trainAbortRef.current = controller;

    setIsTraining(true);
    setTrainStatus({
      text: feedback.trim()
        ? "Refining voice rules…"
        : override?.channelSummary
          ? `Analyzing ${samples.length} curated excerpts (${override.channelSummary})…`
          : "Analyzing your writing DNA…",
      tone: "cyan",
    });

    try {
      const { pack: trained, model } = await trainVoiceApi({
        voiceName:
          activeVoiceId === AXEL_VOICE_ID
            ? "Axel"
            : name.trim() || "My Personal Voice",
        roleTag: roleTag.trim(),
        traits: clampTraits(traits),
        bannedTerms: parseBannedList(bannedText),
        samples,
        channelSummary: override?.channelSummary,
        existingPack,
        refinementFeedback: feedback.trim(),
        model: settings.textModel,
        signal: controller.signal,
      });

      const finalPack: VoicePack =
        activeVoiceId === AXEL_VOICE_ID
          ? { ...trained, id: AXEL_VOICE_ID, name: "Axel" }
          : trained;

      const nextVoices = persistPack(finalPack);
      setActiveVoiceId(finalPack.id);
      setLastLoadedPack(finalPack);
      setName(finalPack.name);
      setRoleTag(finalPack.roleTag);
      setTraits(clampTraits(finalPack.traits));
      setBannedText(finalPack.bannedTerms.join(", "));
      setSamplesText(finalPack.fewShotSamples.join("\n\n---\n\n"));
      setRulesMarkdown(finalPack.rulesMarkdown);
      setDnaSummary(finalPack.summary || "Custom writing rules ready.");
      setDnaDos(finalPack.dos);
      setDnaDonts(finalPack.donts);
      setRefineFeedback("");

      if (finalPack.id !== AXEL_VOICE_ID) {
        onCustomVoicesChange(nextVoices);
      }

      setStudioMode("studio");
      setTrainStatus({
        text: `Voice trained & saved (${model.replace(/^gemini-/, "")})`,
        tone: "emerald",
      });
      onNotify(`Trained "${finalPack.name}" — remember to sync to Google Drive`);
    } catch (err) {
      if (controller.signal.aborted) {
        setTrainStatus({ text: "Training cancelled.", tone: "amber" });
      } else {
        setTrainStatus({
          text: err instanceof Error ? err.message : "Training failed.",
          tone: "coral",
        });
      }
    } finally {
      setIsTraining(false);
      trainAbortRef.current = null;
    }
  };

  const handleSaveManualEdits = () => {
    const pack = buildPackFromInputs();
    if (!pack.rulesMarkdown.trim()) {
      onNotify("Write or train voice rules before saving.");
      return;
    }
    persistPack(pack);
    setActiveVoiceId(pack.id);
    setLastLoadedPack(pack);
    onNotify(`Saved ${pack.name}`);
  };

  const handleTestSandbox = async () => {
    const prompt = sandboxPrompt.trim();
    if (!prompt) {
      setSandboxStatus({ text: "Enter a test prompt above.", tone: "amber" });
      return;
    }
    const pack = buildPackFromInputs();
    if (!pack.rulesMarkdown.trim()) {
      setSandboxStatus({
        text: "Train or enter Voice Rules above first.",
        tone: "amber",
      });
      return;
    }

    sandboxAbortRef.current?.abort();
    const controller = new AbortController();
    sandboxAbortRef.current = controller;

    setSandboxRunning(true);
    setSandboxOutput("");
    setSandboxStatus({
      text: `Streaming preview in ${pack.name}'s voice…`,
      tone: "cyan",
    });

    try {
      const res = await streamWriter({
        text: prompt,
        action: "custom",
        voice: pack.id,
        profile: "natural",
        customInstruction: "Write the requested response directly in this voice.",
        axelStyle: pack.rulesMarkdown,
        customVoicePack: pack,
        model: settings.textModel,
        signal: controller.signal,
        onPartialText: (partial) => setSandboxOutput(partial),
      });
      setSandboxOutput(res.text);
      setSandboxStatus({
        text: `Preview ready (${res.model.replace(/^gemini-/, "")})`,
        tone: "emerald",
      });
    } catch (err) {
      if (controller.signal.aborted) {
        setSandboxStatus({ text: "Preview cancelled.", tone: "amber" });
      } else {
        setSandboxStatus({
          text: err instanceof Error ? err.message : "Sandbox request failed.",
          tone: "coral",
        });
      }
    } finally {
      setSandboxRunning(false);
      sandboxAbortRef.current = null;
    }
  };

  const handleLoadLearned = () => {
    const id = activeVoiceId === NEW_VOICE_ID ? AXEL_VOICE_ID : activeVoiceId;
    const learned = getLearnedSamples(id);
    if (learned.length === 0) {
      onNotify("No saved edits yet. Use 'Teach active voice' in Writer.");
      return;
    }
    const current = samplesText.trim();
    const combined = current
      ? `${current}\n\n---\n\n${learned.join("\n\n---\n\n")}`
      : learned.join("\n\n---\n\n");
    setSamplesText(combined);
    onNotify(`Added ${learned.length} learned sample(s)`);
  };

  const handleImportRaw = (raw: string) => {
    try {
      const imported = parseVoicePackImport(raw);
      const unique: VoicePack =
        imported.id === AXEL_VOICE_ID
          ? { ...imported, id: newVoiceId(imported.name) }
          : imported;
      const nextVoices = saveCustomVoice(unique);
      onCustomVoicesChange(nextVoices);
      loadVoiceIntoEditor(unique.id, nextVoices);
      setImportModalOpen(false);
      setImportPasteText("");
      onNotify(`Imported ${unique.name}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Invalid Voice Pack format");
    }
  };

  const handleCopyText = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(msg);
    } catch {
      onNotify("Clipboard copy unavailable");
    }
  };

  const learnedVoiceId =
    activeVoiceId === NEW_VOICE_ID ? AXEL_VOICE_ID : activeVoiceId;
  const learnedCount = getLearnedSamples(learnedVoiceId).length;
  const isMasterAxel = activeVoiceId === AXEL_VOICE_ID;
  const canDelete = !isMasterAxel && activeVoiceId !== NEW_VOICE_ID;

  const statusTone = (tone?: "cyan" | "emerald" | "amber" | "coral") =>
    tone === "emerald"
      ? "text-[#3DDC97]"
      : tone === "amber"
        ? "text-[#FFB547]"
        : tone === "coral"
          ? "text-[#FF6B7A]"
          : "text-[#5CDCE2]";

  return (
    <div className="space-y-4">
      <input
        ref={sampleFileInputRef}
        type="file"
        accept=".txt,.md,text/*"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file) {
            const content = await file.text();
            setSamplesText((prev) =>
              prev.trim()
                ? `${prev.trim()}\n\n---\n\n${content.trim()}`
                : content.trim()
            );
          }
          e.target.value = "";
        }}
      />
      <input
        ref={importFileInputRef}
        type="file"
        accept=".json,.md,.txt,application/json,text/*"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file) {
            const content = await file.text();
            handleImportRaw(content);
          }
          e.target.value = "";
        }}
      />

      {/* Hero Header */}
      <section
        className="rounded-[18px] p-4 sm:p-5 border border-[#9B8CFF]/45"
        style={{
          background:
            "linear-gradient(135deg, rgba(21,33,54,0.96) 0%, rgba(15,23,38,0.96) 100%)",
        }}
      >
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-[14px] overflow-hidden border border-[#9B8CFF]/50 bg-[#070B12] shrink-0">
            <img
              src="assets/img_voice_studio.webp"
              alt="Voice Studio emblem"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#9B8CFF]">
                VOICE TRAINER &amp; PLUGIN ADD-ON
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#9B8CFF]/15 text-[#9B8CFF] border border-[#9B8CFF]/40 shrink-0">
                VOICE PACK v1
              </span>
            </div>
            <h1 className="text-2xl font-bold text-[#F5F8FC] mt-0.5">
              Voice Studio
            </h1>
            <p className="text-xs sm:text-[13px] text-[#A5B8D0] mt-0.5">
              Import writing from WhatsApp, Messenger, Gmail, emails, or documents—distill your Voice DNA and sync across Windows &amp; Android.
            </p>
          </div>
        </div>
      </section>

      {/* Studio Mode Tabs */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="inline-flex items-center gap-1 p-1 rounded-[13px] bg-[#0F1726] border border-[#22334D]">
          <button
            type="button"
            onClick={() => setStudioMode("studio")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              studioMode === "studio"
                ? "bg-[#9B8CFF] text-[#08131A]"
                : "text-[#A5B8D0] hover:text-[#F5F8FC]"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Voice Trainer &amp; Sandbox
          </button>
          <button
            type="button"
            onClick={() => setStudioMode("import")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              studioMode === "import"
                ? "bg-[#9B8CFF] text-[#08131A]"
                : "text-[#A5B8D0] hover:text-[#F5F8FC]"
            }`}
          >
            <FolderInput className="w-3.5 h-3.5" />
            Import Corpus (Chats, Email, Docs)
          </button>
          <button
            type="button"
            onClick={() => setStudioMode("guide")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              studioMode === "guide"
                ? "bg-[#9B8CFF] text-[#08131A]"
                : "text-[#A5B8D0] hover:text-[#F5F8FC]"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Training Playbook
          </button>
        </div>

        <span className="text-xs text-[#6E84A3]">
          Active profile: <strong className="text-[#F5F8FC]">{activeVoiceId === NEW_VOICE_ID ? name || "New Voice" : name || "Axel"}</strong>
        </span>
      </div>

      {/* Mode 2: Universal Corpus Importer */}
      {studioMode === "import" ? (
        <CorpusImporterBench
          accessToken={accessToken}
          screenshotModel={settings.screenshotModel}
          isTraining={isTraining}
          onAuthExpired={onAuthExpired}
          onTrainFromCorpus={({ samples, channelSummary }) =>
            void handleRunTraining("", { samples, channelSummary })
          }
          onAppendToManualSamples={(picked) => {
            setSamplesText((prev) =>
              prev.trim()
                ? `${prev.trim()}\n\n---\n\n${picked.join("\n\n---\n\n")}`
                : picked.join("\n\n---\n\n")
            );
            setStudioMode("studio");
            onNotify(`Copied ${picked.length} curated sample(s) into Voice Trainer`);
          }}
          onNotify={onNotify}
        />
      ) : null}

      {/* Mode 3: Extensive Interactive Voice Training Playbook */}
      {studioMode === "guide" ? (
        <VoiceTrainingPlaybook
          onJumpToImporter={() => setStudioMode("import")}
        />
      ) : null}

      {/* Voice Switcher Strip */}
      <div className={studioMode === "studio" ? "space-y-4" : "hidden"}>
      <div>
        <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2] px-0.5 mb-2">
          VOICE PROFILES
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => loadVoiceIntoEditor(AXEL_VOICE_ID)}
            className={`px-3.5 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer ${
              activeVoiceId === AXEL_VOICE_ID
                ? "bg-[#5CDCE2] text-[#08131A] border border-[#5CDCE2]"
                : "bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:border-[#5CDCE2]/50"
            }`}
          >
            Axel (Master)
          </button>

          {customVoices.map((pack) => (
            <button
              key={pack.id}
              type="button"
              onClick={() => loadVoiceIntoEditor(pack.id)}
              className={`px-3.5 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                activeVoiceId === pack.id
                  ? "bg-[#9B8CFF] text-[#08131A] border border-[#9B8CFF]"
                  : "bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:border-[#9B8CFF]/60"
              }`}
            >
              {pack.name}
            </button>
          ))}

          <button
            type="button"
            onClick={() => loadVoiceIntoEditor(NEW_VOICE_ID)}
            className={`inline-flex items-center gap-1 px-3.5 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer ${
              activeVoiceId === NEW_VOICE_ID
                ? "bg-[#3DDC97] text-[#08131A] border border-[#3DDC97]"
                : "bg-[#152136] text-[#3DDC97] border border-[#3DDC97]/40 hover:border-[#3DDC97]"
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            New Voice
          </button>

          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full text-xs font-bold bg-[#152136] text-[#FFB547] border border-[#FFB547]/40 hover:border-[#FFB547] transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Pack
          </button>
        </div>
      </div>

      {/* Section 1: Train from Your Writing */}
      <section className="rounded-[18px] bg-[#0F1726] border border-[#22334D] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
            1 · TRAIN FROM YOUR WRITING
          </span>
          {canDelete ? (
            <button
              type="button"
              onClick={() => setDeleteConfirmOpen(true)}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-[#FF6B7A]/15 text-[#FF6B7A] border border-[#FF6B7A]/40 hover:bg-[#FF6B7A]/25 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              Delete
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            value={name}
            disabled={isMasterAxel}
            onChange={(e) => setName(e.target.value)}
            placeholder="Voice name (e.g., Founder Direct, Casual Notes)"
            className="w-full rounded-[14px] bg-[#0B1220] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none px-3.5 py-2.5 text-sm text-[#F5F8FC] placeholder:text-[#6E84A3] disabled:opacity-60"
          />
          <input
            type="text"
            value={roleTag}
            onChange={(e) => setRoleTag(e.target.value)}
            placeholder="Primary context (e.g., LinkedIn, client replies)"
            className="w-full rounded-[14px] bg-[#0B1220] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none px-3.5 py-2.5 text-sm text-[#F5F8FC] placeholder:text-[#6E84A3]"
          />
        </div>

        {/* Trait Dials */}
        <div>
          <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#6E84A3] mb-2">
            TRAIT DIALS (CLICK TO CYCLE 1–5)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() =>
                setTraits((t) => ({
                  ...t,
                  directness: nextLevel(t.directness),
                }))
              }
              className="py-2 px-3 rounded-full text-xs font-bold bg-[#5CDCE2] text-[#08131A] hover:brightness-105 cursor-pointer"
            >
              Directness {traits.directness}/5
            </button>
            <button
              type="button"
              onClick={() =>
                setTraits((t) => ({ ...t, brevity: nextLevel(t.brevity) }))
              }
              className="py-2 px-3 rounded-full text-xs font-bold bg-[#5CDCE2] text-[#08131A] hover:brightness-105 cursor-pointer"
            >
              Brevity {traits.brevity}/5
            </button>
            <button
              type="button"
              onClick={() =>
                setTraits((t) => ({ ...t, warmth: nextLevel(t.warmth) }))
              }
              className="py-2 px-3 rounded-full text-xs font-bold bg-[#9B8CFF] text-[#08131A] hover:brightness-105 cursor-pointer"
            >
              Warmth {traits.warmth}/5
            </button>
            <button
              type="button"
              onClick={() =>
                setTraits((t) => ({ ...t, formality: nextLevel(t.formality) }))
              }
              className="py-2 px-3 rounded-full text-xs font-bold bg-[#9B8CFF] text-[#08131A] hover:brightness-105 cursor-pointer"
            >
              Formality {traits.formality}/5
            </button>
          </div>
        </div>

        <input
          type="text"
          value={bannedText}
          onChange={(e) => setBannedText(e.target.value)}
          placeholder="Banned words/punctuation (e.g., em dashes, delve, leverage)"
          className="w-full rounded-[14px] bg-[#0B1220] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none px-3.5 py-2.5 text-sm text-[#F5F8FC] placeholder:text-[#6E84A3]"
        />

        <textarea
          value={samplesText}
          onChange={(e) => setSamplesText(e.target.value)}
          rows={5}
          placeholder="Paste 2–5 writing samples separated by --- (emails, messages, posts, notes)"
          className="w-full rounded-[14px] bg-[#0B1220] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none px-3.5 py-3 text-sm text-[#F5F8FC] placeholder:text-[#6E84A3] resize-y leading-relaxed"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => sampleFileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:border-[#5CDCE2]/60 hover:text-[#F5F8FC] cursor-pointer"
          >
            <FileUp className="w-3.5 h-3.5" />
            Load .txt / .md
          </button>
          <button
            type="button"
            onClick={handleLoadLearned}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-[#152136] text-[#9B8CFF] border border-[#9B8CFF]/40 hover:border-[#9B8CFF] cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {learnedCount > 0 ? `Load learned (${learnedCount})` : "Load learned"}
          </button>
          <button
            type="button"
            onClick={() => setSamplesText("")}
            className="px-3 py-1.5 rounded-full text-xs font-medium bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:text-[#FF6B7A] cursor-pointer"
          >
            Clear
          </button>
        </div>

        {!isTraining ? (
          <button
            type="button"
            onClick={() => handleRunTraining("")}
            className="w-full py-3 px-4 rounded-[14px] text-sm font-bold bg-[#9B8CFF] text-[#08131A] hover:brightness-105 transition-all cursor-pointer"
          >
            Analyze &amp; Train Voice
          </button>
        ) : (
          <div className="rounded-[14px] bg-[#152136] border border-[#9B8CFF] p-3 flex items-center gap-3">
            <div className="flex-1 h-1.5 rounded-full bg-[#0B1220] overflow-hidden">
              <div className="h-full w-1/3 rounded-full bg-[#9B8CFF] animate-stream-bar" />
            </div>
            <button
              type="button"
              onClick={() => trainAbortRef.current?.abort()}
              className="px-3 py-1 rounded-[10px] text-xs font-bold bg-[#FF6B7A]/15 text-[#FF6B7A] border border-[#FF6B7A] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}

        {trainStatus ? (
          <div className={`text-xs font-medium ${statusTone(trainStatus.tone)}`}>
            {trainStatus.text}
          </div>
        ) : null}
      </section>

      {/* Section 2: Voice DNA & Compiled Rules */}
      <section className="rounded-[18px] bg-[#0F1726] border border-[#22334D] p-4 space-y-3">
        <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
          2 · VOICE DNA &amp; RULES
        </div>

        <p className="text-[13.5px] text-[#F5F8FC] leading-relaxed">
          {dnaSummary}
        </p>

        {dnaDos.length > 0 || dnaDonts.length > 0 ? (
          <div className="text-xs text-[#A5B8D0] space-y-1 bg-[#0B1220] rounded-[12px] border border-[#22334D] p-3">
            {dnaDos.length > 0 ? (
              <div>
                <span className="font-bold text-[#3DDC97]">Do: </span>
                {dnaDos.join(" · ")}
              </div>
            ) : null}
            {dnaDonts.length > 0 ? (
              <div>
                <span className="font-bold text-[#FF6B7A]">Don&apos;t: </span>
                {dnaDonts.join(" · ")}
              </div>
            ) : null}
          </div>
        ) : null}

        <textarea
          value={rulesMarkdown}
          onChange={(e) => setRulesMarkdown(e.target.value)}
          rows={7}
          placeholder="Compiled voice rules markdown"
          className="w-full rounded-[14px] bg-[#0B1220] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none px-3.5 py-3 text-[13.5px] text-[#F5F8FC] placeholder:text-[#6E84A3] font-mono resize-y leading-relaxed"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleSaveManualEdits}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-[14px] text-[13px] font-bold bg-[#5CDCE2]/15 text-[#5CDCE2] border border-[#5CDCE2] hover:bg-[#5CDCE2]/25 transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Save voice changes
          </button>
          {onRequestSaveDrive ? (
            <button
              type="button"
              onClick={onRequestSaveDrive}
              className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-[14px] text-[13px] font-bold transition-colors cursor-pointer ${
                hasUnsyncedChanges
                  ? "bg-[#3DDC97] text-[#08131A]"
                  : "bg-[#3DDC97]/15 text-[#3DDC97] border border-[#3DDC97]/60 hover:bg-[#3DDC97]/25"
              }`}
            >
              <Upload className="w-4 h-4" />
              Sync voices to Google Drive
            </button>
          ) : null}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={refineFeedback}
            onChange={(e) => setRefineFeedback(e.target.value)}
            placeholder="Refine feedback (e.g., shorter, warmer, punchier openings)"
            className="flex-1 min-w-0 rounded-[14px] bg-[#0B1220] border border-[#22334D] focus:border-[#9B8CFF] focus:outline-none px-3.5 py-2.5 text-sm text-[#F5F8FC] placeholder:text-[#6E84A3]"
          />
          <button
            type="button"
            disabled={isTraining}
            onClick={() => {
              if (!refineFeedback.trim()) {
                onNotify("Type how to adjust this voice first");
                return;
              }
              handleRunTraining(refineFeedback);
            }}
            className="px-4 py-2.5 rounded-[14px] text-[13px] font-bold bg-[#9B8CFF]/15 text-[#9B8CFF] border border-[#9B8CFF] hover:bg-[#9B8CFF]/25 disabled:opacity-50 cursor-pointer shrink-0"
          >
            Refine
          </button>
        </div>
      </section>

      {/* Section 3: Live Voice Sandbox */}
      <section className="rounded-[18px] bg-[#0F1726] border border-[#22334D] p-4 space-y-3">
        <div>
          <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
            3 · LIVE VOICE SANDBOX
          </div>
          <p className="text-xs text-[#A5B8D0] mt-1">
            Test how this voice sounds before plugging it in.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {SANDBOX_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => setSandboxPrompt(preset.prompt)}
              className="px-3 py-1.5 rounded-full text-xs font-medium bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:border-[#5CDCE2]/60 hover:text-[#F5F8FC] cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <textarea
          value={sandboxPrompt}
          onChange={(e) => setSandboxPrompt(e.target.value)}
          rows={2}
          placeholder="Enter a prompt or draft to test this voice"
          className="w-full rounded-[14px] bg-[#0B1220] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none px-3.5 py-2.5 text-sm text-[#F5F8FC] placeholder:text-[#6E84A3] resize-y"
        />

        <div className="flex gap-2">
          <button
            type="button"
            disabled={sandboxRunning}
            onClick={handleTestSandbox}
            className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-[14px] text-[13px] font-bold bg-[#5CDCE2]/15 text-[#5CDCE2] border border-[#5CDCE2] hover:bg-[#5CDCE2]/25 disabled:opacity-50 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            {sandboxRunning ? "Streaming preview…" : "Test this voice live"}
          </button>
          {sandboxRunning ? (
            <button
              type="button"
              onClick={() => sandboxAbortRef.current?.abort()}
              className="px-4 py-2.5 rounded-[14px] text-xs font-bold bg-[#FF6B7A]/15 text-[#FF6B7A] border border-[#FF6B7A] cursor-pointer"
            >
              Cancel
            </button>
          ) : null}
        </div>

        {sandboxStatus ? (
          <div className={`text-xs font-medium ${statusTone(sandboxStatus.tone)}`}>
            {sandboxStatus.text}
          </div>
        ) : null}

        <textarea
          value={sandboxOutput}
          onChange={(e) => setSandboxOutput(e.target.value)}
          rows={4}
          placeholder="Live sandbox output appears here"
          className="w-full rounded-[14px] bg-[#0B1220] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none px-3.5 py-3 text-sm text-[#F5F8FC] placeholder:text-[#6E84A3] resize-y leading-relaxed"
        />
      </section>

      {/* Section 4: AI Plugin Add-on & Exports */}
      <section className="rounded-[18px] bg-[#0F1726] border border-[#3DDC97]/45 p-4 space-y-3">
        <div>
          <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#3DDC97]">
            4 · AI PLUGIN ADD-ON &amp; EXPORTS
          </div>
          <p className="text-xs text-[#A5B8D0] mt-1">
            Export portable Voice Packs (axel.voice-pack.v1), Antigravity SKILL.md modules, or VOICE_RULES.md for your AI plugin.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => {
              const pack = buildPackFromInputs();
              downloadTextFile(
                `${slugify(pack.name)}.axelvoice.json`,
                voicePackToJsonString(pack),
                "application/json"
              );
              onNotify("Exported .axelvoice.json");
            }}
            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-[14px] text-xs font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export .axelvoice.json
          </button>

          <button
            type="button"
            onClick={() => {
              const pack = buildPackFromInputs();
              downloadTextFile(
                "SKILL.md",
                voicePackToSkillMarkdown(pack),
                "text/markdown"
              );
              onNotify("Exported SKILL.md");
            }}
            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-[14px] text-xs font-bold bg-[#9B8CFF]/15 text-[#9B8CFF] border border-[#9B8CFF] hover:bg-[#9B8CFF]/25 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export SKILL.md
          </button>

          <button
            type="button"
            onClick={() => {
              const pack = buildPackFromInputs();
              downloadTextFile(
                "VOICE_RULES.md",
                voicePackToRulesMarkdown(pack),
                "text/markdown"
              );
              onNotify("Exported VOICE_RULES.md");
            }}
            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-[14px] text-xs font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export VOICE_RULES.md
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              const pack = buildPackFromInputs();
              handleCopyText(
                voicePackToSystemInstruction(pack),
                "Copied plugin system prompt"
              );
            }}
            className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-full text-xs font-semibold bg-[#3DDC97]/15 text-[#3DDC97] border border-[#3DDC97]/50 hover:bg-[#3DDC97]/25 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy System Prompt
          </button>
          <button
            type="button"
            onClick={() => {
              const pack = buildPackFromInputs();
              handleCopyText(
                voicePackToJsonString(pack),
                "Copied axel.voice-pack.v1 JSON"
              );
            }}
            className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-full text-xs font-semibold bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:border-[#5CDCE2]/60 hover:text-[#F5F8FC] cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy Pack JSON
          </button>
        </div>
      </section>

      {/* Section 5: Total Sync with Gemini Skill (match-my-writing-style) */}
      {onRequestSaveDrive && onPullDriveSkill && onImportSkillMarkdown ? (
        <GeminiSkillSyncCard
          settings={settings}
          customVoices={customVoices}
          driveSkillState={driveSkillState ?? null}
          driveLoading={driveLoading}
          hasUnsyncedChanges={Boolean(hasUnsyncedChanges)}
          compact
          onRequestSaveAll={onRequestSaveDrive}
          onPullDriveSkill={onPullDriveSkill}
          onImportSkillMarkdown={onImportSkillMarkdown}
          onNotify={onNotify}
        />
      ) : null}
      </div>

      {/* Delete Voice Confirmation */}
      <ConfirmModal
        open={deleteConfirmOpen}
        title={`Delete ${name || "this voice"}?`}
        message="This removes the saved custom Voice Pack from this browser."
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          const next = deleteCustomVoice(activeVoiceId);
          onCustomVoicesChange(next);
          loadVoiceIntoEditor(AXEL_VOICE_ID, next);
          onNotify(`Deleted ${name}`);
        }}
        onClose={() => setDeleteConfirmOpen(false)}
      />

      {/* Import Voice Pack Modal */}
      {importModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
          onClick={() => setImportModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-[18px] bg-[#0F1726] border border-[#22334D] p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#F5F8FC]">
                Import Voice Pack
              </h2>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="p-1.5 rounded-lg text-[#A5B8D0] hover:text-[#F5F8FC] hover:bg-[#152136] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#A5B8D0]">
              Paste an axel.voice-pack.v1 JSON or VOICE_RULES.md document, or load a file.
            </p>
            <textarea
              value={importPasteText}
              onChange={(e) => setImportPasteText(e.target.value)}
              rows={6}
              placeholder="Paste JSON or Markdown here"
              className="w-full rounded-[12px] bg-[#0B1220] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none p-3 text-xs font-mono text-[#F5F8FC] placeholder:text-[#6E84A3]"
            />
            <button
              type="button"
              onClick={() => importFileInputRef.current?.click()}
              className="w-full py-2.5 px-4 rounded-[12px] text-xs font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 cursor-pointer"
            >
              Pick .json / .md file
            </button>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="px-4 py-2 rounded-[12px] text-xs font-semibold bg-[#152136] text-[#A5B8D0] border border-[#22334D] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleImportRaw(importPasteText)}
                className="px-4 py-2 rounded-[12px] text-xs font-bold bg-[#5CDCE2] text-[#08131A] cursor-pointer"
              >
                Import
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
