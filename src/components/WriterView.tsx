import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  ImagePlus,
  RefreshCw,
  Share2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  ACTION_OPTIONS,
  buildAllVoiceOptions,
  PROFILE_OPTIONS,
  recordDailyUsage,
  recordLastStyle,
  resolveProfileLabel,
  resolveVoiceLabel,
  TRANSLATE_LANGUAGES,
  type AppSettings,
  appendLearnedSample,
} from "../lib/storage";
import { AXEL_VOICE_ID, wordCount, type VoicePack } from "../lib/voicePack";
import {
  optimizeScreenshotFile,
  streamWriter,
  type LoadedImage,
} from "../lib/apiClient";
import { ChoiceModal, SelectorButton } from "./UiPrimitives";

export function WriterView({
  settings,
  customVoices,
  pendingImageFile,
  pendingText,
  onConsumePendingImage,
  onConsumePendingText,
  onSettingsChange,
  onLearnedSampleSaved,
  onOpenVoiceStudio,
  onNotify,
}: {
  settings: AppSettings;
  customVoices: VoicePack[];
  pendingImageFile: File | null;
  pendingText?: string | null;
  onConsumePendingImage: () => void;
  onConsumePendingText?: () => void;
  onSettingsChange: (next: AppSettings) => void;
  onLearnedSampleSaved?: () => void;
  onOpenVoiceStudio: () => void;
  onNotify: (msg: string) => void;
}) {
  const initialVoice = settings.rememberLastStyle
    ? settings.lastVoice
    : settings.defaultVoice;
  const initialProfile = settings.rememberLastStyle
    ? settings.lastProfile
    : settings.defaultProfile;

  const [sourceText, setSourceText] = useState("");
  const [selectedAction, setSelectedAction] = useState("rewrite");
  const [selectedVoice, setSelectedVoice] = useState(initialVoice);
  const [selectedProfile, setSelectedProfile] = useState(initialProfile);
  const [instructions, setInstructions] = useState("");
  const [loadedImage, setLoadedImage] = useState<LoadedImage | null>(null);

  useEffect(() => {
    if (pendingText && pendingText.trim()) {
      setSourceText(pendingText);
      onConsumePendingText?.();
    }
  }, [pendingText, onConsumePendingText]);

  const [isStreaming, setIsStreaming] = useState(false);
  const [incompleteWarning, setIncompleteWarning] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    text: string;
    tone: "cyan" | "emerald" | "amber" | "coral";
  } | null>(null);

  const [outputText, setOutputText] = useState("");
  const [draftHistory, setDraftHistory] = useState<string[]>([]);
  const [draftIndex, setDraftIndex] = useState(-1);
  const [showOutput, setShowOutput] = useState(false);

  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const outputRef = useRef<HTMLDivElement | null>(null);

  // Sync incoming screenshot picked from Home screen
  useEffect(() => {
    if (!pendingImageFile) return;
    const file = pendingImageFile;
    onConsumePendingImage();
    setSelectedAction("answer");
    handleLoadImage(file);
  }, [pendingImageFile]);

  // Cleanup active request on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleLoadImage = async (file: File) => {
    setStatusMessage({ text: "Loading & optimizing screenshot…", tone: "cyan" });
    try {
      const optimized = await optimizeScreenshotFile(file);
      setLoadedImage(optimized);
      setStatusMessage({
        text: `Screenshot ready (${optimized.width}×${optimized.height})`,
        tone: "cyan",
      });
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : "Could not load image.",
        tone: "coral",
      });
    }
  };

  const handlePaste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        onNotify("Clipboard is empty");
        return;
      }
      setSourceText(clip);
    } catch {
      onNotify("Paste directly into the box (Ctrl+V / Cmd+V)");
    }
  };

  const handleSourcePasteEvent = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith("image/")) {
        const file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          setSelectedAction("answer");
          handleLoadImage(file);
          return;
        }
      }
    }
  };

  const runGeneration = async (overrides?: {
    source?: string;
    action?: string;
    profile?: string;
    extra?: string;
  }) => {
    const effectiveSource = (overrides?.source ?? sourceText).trim();
    const effectiveAction = overrides?.action ?? selectedAction;
    const effectiveProfile = overrides?.profile ?? selectedProfile;
    const effectiveExtra = (overrides?.extra ?? instructions).trim();

    if (!effectiveSource && !loadedImage) {
      setStatusMessage({
        text: "Enter source text or attach a screenshot first.",
        tone: "amber",
      });
      return;
    }

    if (
      (effectiveAction === "translate" || effectiveAction === "custom") &&
      !effectiveExtra
    ) {
      setStatusMessage({
        text: "Add the translation target language or custom instruction.",
        tone: "amber",
      });
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const customPack = customVoices.find((v) => v.id === selectedVoice) || null;
    const modelPref = loadedImage ? settings.screenshotModel : settings.textModel;

    setIsStreaming(true);
    setIncompleteWarning(false);
    setStatusMessage({ text: "Streaming draft…", tone: "cyan" });
    let revealed = false;

    try {
      const result = await streamWriter({
        text: effectiveSource,
        action: effectiveAction,
        voice: selectedVoice,
        profile: effectiveProfile,
        customInstruction: effectiveExtra,
        axelStyle: settings.axelStyle,
        customVoicePack: customPack,
        model: modelPref,
        imageBase64: loadedImage?.base64,
        imageMimeType: loadedImage?.mimeType,
        signal: controller.signal,
        onPartialText: (partial) => {
          setOutputText(partial);
          if (!revealed) {
            revealed = true;
            setShowOutput(true);
            setTimeout(() => {
              outputRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
            }, 60);
          }
        },
      });

      recordDailyUsage({
        inputChars: effectiveSource.length,
        outputChars: result.text.length,
        promptTokens: result.usage?.promptTokens,
        outputTokens: result.usage?.outputTokens,
        thinkingTokens: result.usage?.thinkingTokens,
      });

      const updatedSettings = recordLastStyle(selectedVoice, effectiveProfile);
      onSettingsChange(updatedSettings);

      setDraftHistory((prev) => {
        const next = [...prev, result.text];
        setDraftIndex(next.length - 1);
        return next;
      });
      setOutputText(result.text);
      setShowOutput(true);
      setIncompleteWarning(Boolean(result.incomplete));
      setStatusMessage({
        text: result.incomplete
          ? `Incomplete (token limit) · ${result.model.replace(/^gemini-/, "")}`
          : `Ready · ${result.model.replace(/^gemini-/, "")}`,
        tone: result.incomplete ? "amber" : "emerald",
      });
    } catch (err) {
      if (controller.signal.aborted) {
        setStatusMessage({ text: "Generation cancelled.", tone: "amber" });
      } else {
        setStatusMessage({
          text: err instanceof Error ? err.message : "Request failed.",
          tone: "coral",
        });
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const handleQuickRefine = (
    actionId: string,
    profileId: string,
    extraText: string
  ) => {
    if (isStreaming) return;
    const current = outputText.trim();
    if (!current) return;
    setSourceText(current);
    setSelectedAction(actionId);
    setSelectedProfile(profileId);
    if (extraText) setInstructions(extraText);
    runGeneration({
      source: current,
      action: actionId,
      profile: profileId,
      extra: extraText || instructions,
    });
  };

  const stepDraft = (delta: number) => {
    if (draftHistory.length === 0) return;
    const nextIdx = Math.min(
      draftHistory.length - 1,
      Math.max(0, draftIndex + delta)
    );
    if (nextIdx !== draftIndex) {
      setDraftIndex(nextIdx);
      setOutputText(draftHistory[nextIdx]);
    }
  };

  const copyOutput = async () => {
    const text = outputText.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      onNotify("Copied to clipboard");
    } catch {
      onNotify("Select and copy the text manually");
    }
  };

  const shareOutput = async () => {
    const text = outputText.trim();
    if (!text) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Axel AI Writer", text });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    await copyOutput();
  };

  const teachVoiceFromDraft = () => {
    const edited = outputText.trim();
    if (!edited) {
      onNotify("Generate or write a draft first");
      return;
    }
    const isCustom = customVoices.some((v) => v.id === selectedVoice);
    const targetVoiceId = isCustom ? selectedVoice : AXEL_VOICE_ID;
    const targetName = resolveVoiceLabel(targetVoiceId, customVoices);
    appendLearnedSample(targetVoiceId, edited);
    onLearnedSampleSaved?.();
    onNotify(`Saved draft to ${targetName}'s Voice Studio samples`);
  };

  const instructionPlaceholder =
    selectedAction === "translate"
      ? "Pick a language above or type target language"
      : selectedAction === "custom"
        ? "Tell Axel exactly what to do"
        : selectedAction === "answer"
          ? "For example: Keep under two sentences, calm and firm"
          : "Optional constraint, audience, or length target";

  const srcWords = wordCount(sourceText);
  const outWords = wordCount(outputText);
  const activeVoiceObj = customVoices.find((v) => v.id === selectedVoice);
  const allVoiceOptions = buildAllVoiceOptions(customVoices);

  const statusColorClass =
    statusMessage?.tone === "emerald"
      ? "text-[#3DDC97]"
      : statusMessage?.tone === "amber"
        ? "text-[#FFB547]"
        : statusMessage?.tone === "coral"
          ? "text-[#FF6B7A]"
          : "text-[#5CDCE2]";

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleLoadImage(file);
          e.target.value = "";
        }}
      />

      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#F5F8FC]">Writer Studio</h1>
          <p className="text-[13px] text-[#A5B8D0] mt-1">
            {loadedImage
              ? "Read the screenshot and draft your reply."
              : "Highlight, rewrite, answer, or refine in your voice."}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenVoiceStudio}
          className="px-3.5 py-2 rounded-full text-xs font-bold bg-[#9B8CFF] text-[#08131A] hover:opacity-90 transition-opacity cursor-pointer shrink-0"
        >
          Voice Studio
        </button>
      </div>

      {/* Screenshot Preview Card */}
      {loadedImage ? (
        <div className="rounded-[18px] bg-[#0F1726] border border-[#22334D] p-3.5 space-y-3">
          <div className="rounded-[12px] overflow-hidden bg-[#070B12] border border-[#22334D] flex items-center justify-center max-h-64">
            <img
              src={loadedImage.dataUrl}
              alt="Attached screenshot preview"
              className="max-h-64 w-auto object-contain"
            />
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs text-[#A5B8D0]">
              Screenshot · {loadedImage.width}×{loadedImage.height} (
              {Math.max(1, Math.round(loadedImage.sizeBytes / 1024))} KB)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:border-[#5CDCE2]/60 hover:text-[#F5F8FC] cursor-pointer"
              >
                Swap
              </button>
              <button
                type="button"
                onClick={() => setLoadedImage(null)}
                className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[#FF6B7A]/15 text-[#FF6B7A] border border-[#FF6B7A]/50 hover:bg-[#FF6B7A]/25 cursor-pointer"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Source Text Card */}
      <div
        className="rounded-[18px] bg-[#0F1726] border border-[#22334D] p-4 space-y-3"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const file = e.dataTransfer.files?.[0];
          if (file && file.type.startsWith("image/")) {
            setSelectedAction("answer");
            handleLoadImage(file);
          }
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
            {loadedImage ? "OPTIONAL CONTEXT" : "SOURCE TEXT"}
          </span>
          <span className="text-[11px] text-[#6E84A3]">
            {srcWords} words · {sourceText.length} chars
          </span>
        </div>

        <textarea
          value={sourceText}
          onChange={(e) => setSourceText(e.target.value)}
          onPaste={handleSourcePasteEvent}
          rows={5}
          placeholder={
            loadedImage
              ? "Add optional context for the reply"
              : "Paste or type text to transform (or paste/drop a screenshot)"
          }
          className="w-full rounded-[14px] bg-[#0B1220] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none px-3.5 py-3 text-[15px] text-[#F5F8FC] placeholder:text-[#6E84A3] resize-y leading-relaxed"
        />

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handlePaste}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:border-[#5CDCE2]/60 hover:text-[#F5F8FC] cursor-pointer"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            Paste
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:border-[#5CDCE2]/60 hover:text-[#F5F8FC] cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            Screenshot
          </button>
          <button
            type="button"
            onClick={() => setSourceText("")}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:border-[#FF6B7A]/60 hover:text-[#FF6B7A] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        </div>
      </div>

      {/* Action Chips */}
      <div>
        <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2] px-0.5 mb-2">
          ACTION · WHAT TO DO
        </div>
        <div className="flex flex-wrap gap-2">
          {ACTION_OPTIONS.map((act) => {
            const active = act.id === selectedAction;
            return (
              <button
                key={act.id}
                type="button"
                onClick={() => setSelectedAction(act.id)}
                className={`px-3.5 py-2 rounded-full text-[13px] transition-colors cursor-pointer ${
                  active
                    ? "bg-[#5CDCE2] text-[#08131A] font-bold border border-[#5CDCE2]"
                    : "bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:border-[#5CDCE2]/50 hover:text-[#F5F8FC]"
                }`}
              >
                {act.title}
              </button>
            );
          })}
        </div>

        {/* Translate Quick Target Languages */}
        {selectedAction === "translate" ? (
          <div className="flex flex-wrap gap-1.5 mt-2.5">
            {TRANSLATE_LANGUAGES.map((lang) => {
              const active =
                instructions.trim().toLowerCase() ===
                `translate to ${lang.toLowerCase()}`;
              return (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setInstructions(`Translate to ${lang}`)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? "bg-[#9B8CFF] text-[#08131A] border border-[#9B8CFF]"
                      : "bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:border-[#9B8CFF]/60 hover:text-[#F5F8FC]"
                  }`}
                >
                  {lang}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Dual Voice & Profile Selectors */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <SelectorButton
          label="VOICE"
          title={resolveVoiceLabel(selectedVoice, customVoices)}
          subtitle={activeVoiceObj ? "Trained" : undefined}
          onClick={() => setVoiceModalOpen(true)}
        />
        <SelectorButton
          label="PROFILE"
          title={resolveProfileLabel(selectedProfile)}
          onClick={() => setProfileModalOpen(true)}
        />
      </div>

      {/* Extra Instructions */}
      <div>
        <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2] px-0.5 mb-1.5">
          EXTRA INSTRUCTIONS · OPTIONAL
        </div>
        <textarea
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          rows={2}
          placeholder={instructionPlaceholder}
          className="w-full rounded-[14px] bg-[#0B1220] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none px-3.5 py-2.5 text-sm text-[#F5F8FC] placeholder:text-[#6E84A3] resize-y"
        />
      </div>

      {/* Generate CTA / Streaming Cancel Bar */}
      {!isStreaming ? (
        <button
          type="button"
          onClick={() => runGeneration()}
          className="w-full py-3.5 px-5 rounded-[14px] text-sm font-bold bg-[#5CDCE2] text-[#08131A] hover:brightness-105 active:scale-[0.995] transition-all cursor-pointer"
        >
          Generate text
        </button>
      ) : (
        <div className="rounded-[16px] bg-[#152136] border border-[#5CDCE2] p-3 flex items-center gap-3">
          <div className="flex-1 h-1.5 rounded-full bg-[#0B1220] overflow-hidden">
            <div className="h-full w-1/3 rounded-full bg-[#5CDCE2] animate-stream-bar" />
          </div>
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-[12px] text-xs font-bold bg-[#FF6B7A]/15 text-[#FF6B7A] border border-[#FF6B7A] hover:bg-[#FF6B7A]/25 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Cancel
          </button>
        </div>
      )}

      {statusMessage ? (
        <div className={`text-[13px] font-medium px-0.5 ${statusColorClass}`}>
          {statusMessage.text}
        </div>
      ) : null}

      {/* Output Studio Card */}
      {showOutput ? (
        <div
          ref={outputRef}
          className="rounded-[18px] bg-[#0F1726] border border-[#5CDCE2]/45 p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
              FINISHED TEXT
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#3DDC97]/15 text-[#3DDC97] border border-[#3DDC97]/50">
              {srcWords > 0
                ? `${srcWords} → ${outWords} words`
                : `${outWords} words`}
            </span>
          </div>

          {/* Session Draft History */}
          {draftHistory.length > 1 ? (
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                disabled={draftIndex <= 0}
                onClick={() => stepDraft(-1)}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-[#152136] text-[#A5B8D0] border border-[#22334D] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <span className="text-xs font-bold text-[#A5B8D0]">
                Draft {draftIndex + 1} / {draftHistory.length}
              </span>
              <button
                type="button"
                disabled={draftIndex >= draftHistory.length - 1}
                onClick={() => stepDraft(1)}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-[#152136] text-[#A5B8D0] border border-[#22334D] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : null}

          <textarea
            value={outputText}
            onChange={(e) => setOutputText(e.target.value)}
            rows={6}
            placeholder="Your finished text appears here"
            className="w-full rounded-[14px] bg-[#0B1220] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none px-3.5 py-3 text-[15px] text-[#F5F8FC] placeholder:text-[#6E84A3] resize-y leading-relaxed"
          />

          {incompleteWarning ? (
            <div className="rounded-[12px] bg-[#FFB547]/15 border border-[#FFB547]/45 px-3 py-2 text-xs text-[#FFB547] font-medium">
              Output reached the model token limit and may be incomplete. Consider Make shorter or regenerating.
            </div>
          ) : null}

          {/* Primary & Secondary Output Actions */}
          <button
            type="button"
            onClick={copyOutput}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-[14px] text-sm font-bold bg-[#3DDC97] text-[#08131A] hover:brightness-105 transition-all cursor-pointer"
          >
            <Copy className="w-4 h-4" />
            Copy finished text
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={shareOutput}
              className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-[14px] text-[13px] font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/50 cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              Share
            </button>
            <button
              type="button"
              disabled={isStreaming}
              onClick={() => runGeneration()}
              className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-[14px] text-[13px] font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/50 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Regenerate
            </button>
          </div>

          {/* Quick 1-Tap Refine Strip */}
          <div className="pt-1">
            <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#6E84A3] mb-2">
              QUICK REFINE
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const txt = outputText.trim();
                  if (!txt) return;
                  setSourceText(txt);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                  onNotify("Moved draft to source");
                }}
                className="px-3 py-1.5 rounded-full text-xs font-medium bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:border-[#5CDCE2]/60 hover:text-[#F5F8FC] cursor-pointer"
              >
                Use as source
              </button>
              <button
                type="button"
                onClick={() => handleQuickRefine("shorter", selectedProfile, "")}
                className="px-3 py-1.5 rounded-full text-xs font-medium bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:border-[#5CDCE2]/60 hover:text-[#F5F8FC] cursor-pointer"
              >
                Shorter
              </button>
              <button
                type="button"
                onClick={() =>
                  handleQuickRefine(
                    "rewrite",
                    selectedProfile,
                    "Make this tighter and more direct."
                  )
                }
                className="px-3 py-1.5 rounded-full text-xs font-medium bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:border-[#5CDCE2]/60 hover:text-[#F5F8FC] cursor-pointer"
              >
                More direct
              </button>
              <button
                type="button"
                onClick={() =>
                  handleQuickRefine(
                    "rewrite",
                    "natural",
                    "Keep every fact, but make the tone noticeably warmer and kinder."
                  )
                }
                className="px-3 py-1.5 rounded-full text-xs font-medium bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:border-[#5CDCE2]/60 hover:text-[#F5F8FC] cursor-pointer"
              >
                Warmer
              </button>
              <button
                type="button"
                onClick={() => handleQuickRefine("rewrite", "polite_firm", "")}
                className="px-3 py-1.5 rounded-full text-xs font-medium bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:border-[#5CDCE2]/60 hover:text-[#F5F8FC] cursor-pointer"
              >
                Polite &amp; firm
              </button>
            </div>
          </div>

          {/* Teach Active Voice Loop */}
          <button
            type="button"
            onClick={teachVoiceFromDraft}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-[14px] text-[13px] font-bold bg-[#9B8CFF]/15 text-[#9B8CFF] border border-[#9B8CFF]/50 hover:bg-[#9B8CFF]/25 transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Teach active voice from this draft
          </button>
        </div>
      ) : null}

      {/* Picker Modals */}
      <ChoiceModal
        open={voiceModalOpen}
        title="Choose Voice"
        options={allVoiceOptions}
        selectedId={selectedVoice}
        extraActionLabel="+ Train new voice in Voice Studio"
        onExtraAction={onOpenVoiceStudio}
        onSelect={(opt) => {
          setSelectedVoice(opt.id);
          const updated = recordLastStyle(opt.id, selectedProfile);
          onSettingsChange(updated);
        }}
        onClose={() => setVoiceModalOpen(false)}
      />

      <ChoiceModal
        open={profileModalOpen}
        title="Choose Profile"
        options={PROFILE_OPTIONS}
        selectedId={selectedProfile}
        onSelect={(opt) => {
          setSelectedProfile(opt.id);
          const updated = recordLastStyle(selectedVoice, opt.id);
          onSettingsChange(updated);
        }}
        onClose={() => setProfileModalOpen(false)}
      />
    </div>
  );
}
