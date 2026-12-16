import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRightLeft,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { streamWriter } from "../lib/apiClient";
import { getDesktopBridge } from "../lib/desktopBridge";
import {
  ACTION_OPTIONS,
  buildAllVoiceOptions,
  PROFILE_OPTIONS,
  recordDailyUsage,
  type AppSettings,
} from "../lib/storage";
import type { VoicePack } from "../lib/voicePack";

export function QuickRewriteOverlay({
  open,
  initialText,
  initialAction = "rewrite",
  autoRun = false,
  canReplaceInline = false,
  settings,
  customVoices,
  hotkeyLabel,
  onClose,
  onReplaceInline,
  onOpenInWriter,
  onNotify,
}: {
  open: boolean;
  initialText: string;
  initialAction?: string;
  autoRun?: boolean;
  canReplaceInline?: boolean;
  settings: AppSettings;
  customVoices: VoicePack[];
  hotkeyLabel: string;
  onClose: () => void;
  onReplaceInline?: (replacement: string) => boolean;
  onOpenInWriter: (text: string) => void;
  onNotify: (msg: string) => void;
}) {
  const desktop = getDesktopBridge();
  const [sourceText, setSourceText] = useState(initialText);
  const [action, setAction] = useState(initialAction);
  const [voice, setVoice] = useState(
    settings.rememberLastStyle ? settings.lastVoice : settings.defaultVoice
  );
  const [profile, setProfile] = useState(
    settings.rememberLastStyle ? settings.lastProfile : settings.defaultProfile
  );
  const [customNote, setCustomNote] = useState("");
  const [outputText, setOutputText] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [incompleteWarning, setIncompleteWarning] = useState(false);
  const [copied, setCopied] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const autoRunFiredRef = useRef(false);
  const voiceOptions = buildAllVoiceOptions(customVoices);

  const runRewrite = async (
    textToProcess: string,
    activeAction: string,
    activeVoice: string,
    activeProfile: string,
    note: string
  ) => {
    const trimmed = textToProcess.trim();
    if (!trimmed) {
      setError("Paste or highlight text first.");
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsStreaming(true);
    setError(null);
    setIncompleteWarning(false);
    setOutputText("");
    setCopied(false);

    try {
      const customVoicePack =
        customVoices.find((v) => v.id === activeVoice) || null;
      const result = await streamWriter({
        text: trimmed,
        action: activeAction,
        voice: activeVoice,
        profile: activeProfile,
        customInstruction: note.trim(),
        axelStyle: settings.axelStyle,
        customVoicePack,
        model: settings.textModel,
        signal: controller.signal,
        onPartialText: (partial) => setOutputText(partial),
      });
      recordDailyUsage({
        inputChars: trimmed.length,
        outputChars: result.text.length,
        promptTokens: result.usage?.promptTokens,
        outputTokens: result.usage?.outputTokens,
        thinkingTokens: result.usage?.thinkingTokens,
      });
      setIncompleteWarning(Boolean(result.incomplete));
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(
          err instanceof Error ? err.message : "Could not generate rewrite."
        );
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  useEffect(() => {
    if (open) {
      const nextVoice = settings.rememberLastStyle
        ? settings.lastVoice
        : settings.defaultVoice;
      const nextProfile = settings.rememberLastStyle
        ? settings.lastProfile
        : settings.defaultProfile;
      const nextAction = initialAction || "rewrite";

      setSourceText(initialText);
      setAction(nextAction);
      setOutputText("");
      setError(null);
      setCopied(false);
      setVoice(nextVoice);
      setProfile(nextProfile);

      if (
        autoRun &&
        !autoRunFiredRef.current &&
        initialText.trim() &&
        nextAction !== "custom" &&
        nextAction !== "translate"
      ) {
        autoRunFiredRef.current = true;
        void runRewrite(
          initialText,
          nextAction,
          nextVoice,
          nextProfile,
          ""
        );
      }
    } else {
      autoRunFiredRef.current = false;
      abortRef.current?.abort();
      setIsStreaming(false);
    }
  }, [open, initialText, initialAction, autoRun, settings]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        void runRewrite(sourceText, action, voice, profile, customNote);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (!open) return null;

  const handleRun = async (overrideAction?: string) => {
    const activeAction = overrideAction || action;
    if (overrideAction) setAction(overrideAction);
    await runRewrite(sourceText, activeAction, voice, profile, customNote);
  };

  const handleCopyAndClose = async () => {
    if (!outputText.trim()) return;
    if (desktop) {
      await desktop.copyToClipboard(outputText.trim());
    } else {
      await navigator.clipboard.writeText(outputText.trim()).catch(() => {});
    }
    setCopied(true);
    onNotify("Copied rewrite to clipboard");
    setTimeout(() => onClose(), 220);
  };

  const handleReplaceSelection = async () => {
    const clean = outputText.trim();
    if (!clean) return;

    if (canReplaceInline && onReplaceInline) {
      const replaced = onReplaceInline(clean);
      if (replaced) {
        onNotify("Replaced selected text");
        onClose();
        return;
      }
    }

    if (desktop) {
      const res = await desktop.replaceSelection(clean);
      if (res.ok) {
        onNotify("Replaced selection in active Windows app");
        onClose();
      } else {
        setError(res.error || "Could not replace selection.");
      }
    } else {
      await handleCopyAndClose();
    }
  };

  const showReplaceButton = Boolean(desktop || canReplaceInline);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[640px] rounded-[18px] bg-[#0F1726] border border-[#5CDCE2]/50 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="px-4 py-3 bg-[#0B1220] border-b border-[#22334D] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#5CDCE2] shrink-0" />
            <span className="text-sm font-bold text-[#F5F8FC] whitespace-nowrap">
              Quick Rewrite Overlay
            </span>
            <span className="text-[11px] font-mono text-[#6E84A3] truncate">
              · {hotkeyLabel.replace("CommandOrControl", "Ctrl")} · Esc to close
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Quick Rewrite"
            className="p-1.5 rounded-lg text-[#A5B8D0] hover:text-[#F5F8FC] hover:bg-[#152136] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5">
          {/* Captured Source */}
          <div>
            <div className="flex items-center justify-between text-[11px] text-[#6E84A3] mb-1">
              <span className="font-semibold uppercase tracking-wider">
                Selected Text
              </span>
              <span className="font-mono tabular-nums">
                {sourceText.trim().length} chars
              </span>
            </div>
            <textarea
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              rows={3}
              placeholder="Highlighted text appears here…"
              className="w-full rounded-[12px] bg-[#0B1220] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none px-3 py-2 text-xs text-[#F5F8FC] placeholder:text-[#6E84A3] resize-none leading-relaxed"
            />
          </div>

          {/* Action Bar + Voice/Profile */}
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {ACTION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void handleRun(opt.id)}
                  disabled={isStreaming}
                  className={`px-3 py-1.5 rounded-[10px] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    action === opt.id
                      ? "bg-[#5CDCE2] text-[#08131A]"
                      : "bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:text-[#F5F8FC]"
                  }`}
                >
                  {opt.title}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={voice}
                onChange={(e) => setVoice(e.target.value)}
                className="rounded-[10px] bg-[#0B1220] border border-[#22334D] px-2.5 py-1.5 text-xs text-[#F5F8FC]"
              >
                {voiceOptions.map((v) => (
                  <option key={v.id} value={v.id}>
                    Voice: {v.title}
                  </option>
                ))}
              </select>

              <select
                value={profile}
                onChange={(e) => setProfile(e.target.value)}
                className="rounded-[10px] bg-[#0B1220] border border-[#22334D] px-2.5 py-1.5 text-xs text-[#F5F8FC]"
              >
                {PROFILE_OPTIONS.map((p) => (
                  <option key={p.id} value={p.id}>
                    Tone: {p.title}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder={
                  action === "translate"
                    ? "Target language (e.g. Swedish)"
                    : "Optional note (e.g. more direct)"
                }
                className="rounded-[10px] bg-[#0B1220] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none px-2.5 py-1.5 text-xs text-[#F5F8FC] placeholder:text-[#6E84A3]"
              />
            </div>
          </div>

          {/* Output Canvas */}
          <div className="rounded-[12px] bg-[#070B12] border border-[#22334D] p-3.5 min-h-[120px] max-h-[220px] overflow-y-auto">
            {error ? (
              <div className="text-xs text-[#FF6B7A]">{error}</div>
            ) : outputText ? (
              <div className="text-sm text-[#F5F8FC] whitespace-pre-wrap leading-relaxed">
                {outputText}
              </div>
            ) : isStreaming ? (
              <div className="flex items-center gap-2 text-xs text-[#5CDCE2]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Streaming rewrite in your voice…
              </div>
            ) : (
              <div className="text-xs text-[#6E84A3]">
                {action === "translate" || action === "custom"
                  ? "Add your target language or instruction above and click Generate."
                  : "Click an action above or press Ctrl+Enter to stream a rewrite immediately."}
              </div>
            )}
            {incompleteWarning ? (
              <div className="mt-2 rounded-[8px] bg-[#FFB547]/15 border border-[#FFB547]/45 px-2.5 py-1.5 text-[11px] text-[#FFB547]">
                Output hit the model token limit and may be incomplete. Consider Make shorter or opening in Studio.
              </div>
            ) : null}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
            <div className="flex items-center gap-2">
              {isStreaming ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[11px] text-xs font-bold bg-[#FF6B7A]/15 text-[#FF6B7A] border border-[#FF6B7A]/45 cursor-pointer"
                >
                  <Square className="w-3 h-3" />
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleRun()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] text-xs font-bold bg-[#5CDCE2] text-[#08131A] hover:brightness-105 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Generate
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onOpenInWriter(outputText || sourceText);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[11px] text-xs font-semibold bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:text-[#F5F8FC] cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open in Studio
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!outputText.trim()}
                onClick={() => void handleCopyAndClose()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[11px] text-xs font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 disabled:opacity-40 cursor-pointer"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-[#3DDC97]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                Copy &amp; Close
              </button>

              {showReplaceButton ? (
                <button
                  type="button"
                  disabled={!outputText.trim()}
                  onClick={() => void handleReplaceSelection()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] text-xs font-bold bg-[#3DDC97] text-[#08131A] hover:brightness-105 disabled:opacity-40 cursor-pointer"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  Replace Selection
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
