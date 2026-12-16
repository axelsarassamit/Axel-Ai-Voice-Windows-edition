import React, { useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  ClipboardPaste,
  FileUp,
  Filter,
  Loader2,
  Mail,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  countWords,
  parseImportedFile,
  parsePastedUniversalText,
  scrubPii,
  selectBalancedTrainingSamples,
  type ChannelTag,
  type CorpusExcerpt,
  type DetectedParticipant,
} from "../lib/corpusImporter";
import { fetchGmailSentExcerpts } from "../lib/gmailImporter";
import {
  extractScreenshotVoiceSamples,
  optimizeScreenshotFile,
} from "../lib/apiClient";
import { DriveAuthError } from "../lib/driveSync";

type ImportTab = "files" | "gmail" | "paste" | "screenshot";

const CHANNEL_OPTIONS: ChannelTag[] = [
  "chat",
  "email",
  "document",
  "work",
  "casual",
];

export function CorpusImporterBench({
  accessToken,
  screenshotModel,
  isTraining,
  onAuthExpired,
  onTrainFromCorpus,
  onAppendToManualSamples,
  onNotify,
}: {
  accessToken: string | null;
  screenshotModel: string;
  isTraining: boolean;
  onAuthExpired: (msg?: string) => void;
  onTrainFromCorpus: (payload: {
    samples: string[];
    channelSummary: string;
  }) => void;
  onAppendToManualSamples: (samples: string[]) => void;
  onNotify: (msg: string) => void;
}) {
  const [importTab, setImportTab] = useState<ImportTab>("files");
  const [excerpts, setExcerpts] = useState<CorpusExcerpt[]>([]);
  const [participants, setParticipants] = useState<DetectedParticipant[]>([]);
  const [selectedAuthors, setSelectedAuthors] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);

  // File drop & parsing state
  const [isDragging, setIsDragging] = useState(false);
  const [parsingStatus, setParsingStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Gmail Sent state
  const [gmailQuery, setGmailQuery] = useState("");
  const [gmailLimit, setGmailLimit] = useState(25);
  const [gmailLoading, setGmailLoading] = useState(false);
  const [gmailProgress, setGmailProgress] = useState<{
    loaded: number;
    total: number;
  } | null>(null);

  // Universal paste state
  const [pasteText, setPasteText] = useState("");
  const [pasteHint, setPasteHint] = useState<
    "auto" | "whatsapp" | "chat" | "email" | "document"
  >("auto");

  // Screenshot OCR state
  const [ocrSenderHint, setOcrSenderHint] = useState("");
  const [ocrLoading, setOcrLoading] = useState(false);
  const screenshotInputRef = useRef<HTMLInputElement>(null);

  // Curation & Privacy controls
  const [redactPii, setRedactPii] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [channelFilter, setChannelFilter] = useState<"all" | ChannelTag>("all");

  const mergeParsedResults = (
    incoming: CorpusExcerpt[],
    newWarnings: string[]
  ) => {
    setWarnings(newWarnings);
    if (incoming.length === 0) return;

    setExcerpts((prev) => {
      const seen = new Set(prev.map((e) => e.text.trim().toLowerCase()));
      const deduped = incoming.filter((item) => {
        const key = item.text.trim().toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      const combined = [...deduped, ...prev];

      // Recompute participant frequencies across the full staging bench
      const counts = new Map<string, number>();
      for (const ex of combined) {
        if (ex.author) counts.set(ex.author, (counts.get(ex.author) || 0) + 1);
      }
      const nextParticipants = Array.from(counts.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count);
      setParticipants(nextParticipants);
      return combined;
    });
  };

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setParsingStatus(`Parsing ${files.length} file(s) locally…`);
    const collected: CorpusExcerpt[] = [];
    const collectedWarnings: string[] = [];

    for (const file of files) {
      setParsingStatus(`Extracting text from ${file.name}…`);
      const res = await parseImportedFile(file);
      collected.push(...res.excerpts);
      collectedWarnings.push(...res.warnings);
    }

    setParsingStatus(null);
    mergeParsedResults(collected, collectedWarnings);
    if (collected.length > 0) {
      onNotify(`Imported ${collected.length} excerpt(s) into curation bench`);
    }
  };

  const handleFetchGmail = async () => {
    if (!accessToken) {
      onAuthExpired("Sign in with Google first to import Sent emails from Gmail.");
      return;
    }
    setGmailLoading(true);
    setGmailProgress(null);
    setWarnings([]);
    try {
      const res = await fetchGmailSentExcerpts(accessToken, {
        maxEmails: gmailLimit,
        query: gmailQuery,
        onProgress: (loaded, total) => setGmailProgress({ loaded, total }),
      });
      mergeParsedResults(res.excerpts, res.warnings);
      if (res.excerpts.length > 0) {
        onNotify(`Imported ${res.excerpts.length} Gmail Sent email(s)`);
      }
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onAuthExpired(err.message);
      } else {
        setWarnings([
          err instanceof Error
            ? err.message
            : "Could not import Sent emails from Gmail.",
        ]);
      }
    } finally {
      setGmailLoading(false);
      setGmailProgress(null);
    }
  };

  const handleParsePaste = () => {
    const res = parsePastedUniversalText(pasteText, pasteHint);
    mergeParsedResults(res.excerpts, res.warnings);
    if (res.excerpts.length > 0) {
      setPasteText("");
      onNotify(`Extracted ${res.excerpts.length} excerpt(s) from pasted text`);
    }
  };

  const handleScreenshotOcr = async (file: File) => {
    setOcrLoading(true);
    setWarnings([]);
    try {
      const optimized = await optimizeScreenshotFile(file);
      const result = await extractScreenshotVoiceSamples({
        imageBase64: optimized.base64,
        imageMimeType: optimized.mimeType,
        senderHint: ocrSenderHint,
        model: screenshotModel,
      });

      if (result.samples.length === 0) {
        setWarnings([
          "No outgoing user messages were detected in that screenshot. Try cropping closer or entering your sender name.",
        ]);
      } else {
        const extracted: CorpusExcerpt[] = result.samples.map((text, idx) => ({
          id: `ocr_${Date.now()}_${idx}`,
          sourceType: "screenshot",
          sourceLabel: `Screenshot · ${file.name}`,
          author: ocrSenderHint.trim() || "You (Screenshot)",
          channelTag: "chat",
          text,
          wordCount: countWords(text),
          selected: true,
        }));
        mergeParsedResults(extracted, []);
        onNotify(`Extracted ${extracted.length} message(s) from screenshot`);
      }
    } catch (err) {
      setWarnings([
        err instanceof Error ? err.message : "Screenshot OCR extraction failed.",
      ]);
    } finally {
      setOcrLoading(false);
    }
  };

  const toggleAuthorPick = (name: string) => {
    setSelectedAuthors((prev) =>
      prev.includes(name) ? prev.filter((a) => a !== name) : [...prev, name]
    );
  };

  const applyAuthorIsolation = () => {
    if (selectedAuthors.length === 0) return;
    const allowed = new Set(selectedAuthors);
    let keptCount = 0;
    setExcerpts((prev) =>
      prev.map((item) => {
        const keep = allowed.has(item.author);
        if (keep) keptCount += 1;
        return { ...item, selected: keep };
      })
    );
    onNotify(`Isolated ${keptCount} excerpt(s) from selected sender(s)`);
  };

  const removeUnselected = () => {
    setExcerpts((prev) => prev.filter((e) => e.selected));
    onNotify("Removed unchecked excerpts from bench");
  };

  const filteredExcerpts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return excerpts.filter((ex) => {
      if (channelFilter !== "all" && ex.channelTag !== channelFilter) return false;
      if (
        q &&
        !ex.text.toLowerCase().includes(q) &&
        !ex.author.toLowerCase().includes(q) &&
        !ex.sourceLabel.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [excerpts, channelFilter, searchQuery]);

  const stats = useMemo(() => {
    const active = excerpts.filter((e) => e.selected);
    const totalWords = active.reduce((sum, e) => sum + e.wordCount, 0);
    const byChannel: Record<string, number> = {};
    for (const e of active) {
      byChannel[e.channelTag] = (byChannel[e.channelTag] || 0) + 1;
    }
    return {
      totalCount: excerpts.length,
      selectedCount: active.length,
      totalWords,
      byChannel,
    };
  }, [excerpts]);

  const handleSynthesizeCorpus = () => {
    const balanced = selectBalancedTrainingSamples(excerpts, {
      redactPii,
      maxSamples: 22,
      maxTotalChars: 24000,
    });
    if (balanced.samples.length === 0) {
      onNotify("Select at least one imported excerpt first");
      return;
    }
    onTrainFromCorpus(balanced);
  };

  const handlePushToManual = () => {
    const balanced = selectBalancedTrainingSamples(excerpts, {
      redactPii,
      maxSamples: 12,
      maxTotalChars: 14000,
    });
    if (balanced.samples.length === 0) {
      onNotify("Select at least one imported excerpt first");
      return;
    }
    const clean = balanced.samples.map((s) =>
      s.replace(/^\[[A-Z]+\s*·\s*[a-z-]+\]\n/, "").trim()
    );
    onAppendToManualSamples(clean);
  };

  return (
    <div className="space-y-4">
      {/* Importer Source Card */}
      <section className="rounded-[18px] bg-[#0F1726] border border-[#9B8CFF]/45 p-4 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#9B8CFF]">
              Universal Writing Corpus Importer
            </div>
            <p className="text-xs text-[#A5B8D0] mt-1">
              Import WhatsApp, Messenger, Gmail Sent, .eml/.mbox emails, Word (.docx), PDF, Markdown, chat logs, or screenshots. Parsed locally on your device.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-[12px] bg-[#0B1220] border border-[#22334D]">
            {(
              [
                { id: "files", label: "Files & ZIP", icon: <FileUp className="w-3.5 h-3.5" /> },
                { id: "gmail", label: "Gmail Sent", icon: <Mail className="w-3.5 h-3.5" /> },
                { id: "paste", label: "Paste Chat", icon: <ClipboardPaste className="w-3.5 h-3.5" /> },
                { id: "screenshot", label: "Screenshot", icon: <Camera className="w-3.5 h-3.5" /> },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setImportTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[9px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  importTab === t.id
                    ? "bg-[#9B8CFF] text-[#08131A]"
                    : "text-[#A5B8D0] hover:text-[#F5F8FC]"
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Tab 1: Files & Archives */}
        {importTab === "files" ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                void handleFiles(e.dataTransfer.files);
              }
            }}
            className={`rounded-[14px] border-2 border-dashed p-6 text-center transition-colors ${
              isDragging
                ? "border-[#9B8CFF] bg-[#9B8CFF]/10"
                : "border-[#22334D] bg-[#0B1220] hover:border-[#9B8CFF]/50"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".txt,.zip,.json,.html,.htm,.eml,.mbox,.docx,.pdf,.md,.rtf,.csv"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) void handleFiles(e.target.files);
                e.target.value = "";
              }}
            />

            {parsingStatus ? (
              <div className="flex flex-col items-center gap-2 py-2">
                <Loader2 className="w-6 h-6 text-[#9B8CFF] animate-spin" />
                <div className="text-sm font-semibold text-[#F5F8FC]">
                  {parsingStatus}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="text-sm font-bold text-[#F5F8FC]">
                  Drop exports or documents here to extract your writing
                </div>
                <div className="text-xs text-[#6E84A3]">
                  WhatsApp (.txt / .zip) · Messenger (.json / .html / .zip) · Email (.eml / .mbox) · Word (.docx) · PDF · Markdown · TXT · RTF
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[12px] text-xs font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#9B8CFF] cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5 text-[#9B8CFF]" />
                  Browse files from computer
                </button>
              </div>
            )}
          </div>
        ) : null}

        {/* Tab 2: Live Gmail Sent Mail */}
        {importTab === "gmail" ? (
          <div className="rounded-[14px] bg-[#0B1220] border border-[#22334D] p-4 space-y-3">
            <div className="text-xs text-[#A5B8D0] leading-relaxed">
              Reads <strong className="text-[#F5F8FC]">only your Sent folder</strong> via read-only Gmail access, automatically removing quoted replies and email signatures so only your own words enter the curation bench.
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#6E84A3] mb-1">
                  Optional Gmail filter (e.g. subject, contact, or newer_than:6m)
                </label>
                <input
                  type="text"
                  value={gmailQuery}
                  onChange={(e) => setGmailQuery(e.target.value)}
                  placeholder="Optional filter, e.g. newer_than:1y"
                  className="w-full rounded-[11px] bg-[#070B12] border border-[#22334D] focus:border-[#9B8CFF] focus:outline-none px-3 py-2 text-xs text-[#F5F8FC] placeholder:text-[#6E84A3]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#6E84A3] mb-1">
                  Sent emails to fetch
                </label>
                <select
                  value={gmailLimit}
                  onChange={(e) => setGmailLimit(Number(e.target.value))}
                  className="w-full rounded-[11px] bg-[#070B12] border border-[#22334D] focus:border-[#9B8CFF] focus:outline-none px-3 py-2 text-xs text-[#F5F8FC]"
                >
                  <option value={15}>Latest 15 sent</option>
                  <option value={25}>Latest 25 sent</option>
                  <option value={40}>Latest 40 sent</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 flex-wrap">
              <button
                type="button"
                disabled={gmailLoading}
                onClick={handleFetchGmail}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[12px] text-xs font-bold bg-[#9B8CFF] text-[#08131A] hover:brightness-105 disabled:opacity-50 cursor-pointer"
              >
                {gmailLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Mail className="w-3.5 h-3.5" />
                )}
                {gmailLoading && gmailProgress
                  ? `Reading sent mail (${gmailProgress.loaded}/${gmailProgress.total})…`
                  : "Fetch My Gmail Sent Emails"}
              </button>
              <span className="text-[11px] text-[#6E84A3]">
                Read-only · Nothing is modified or sent
              </span>
            </div>
          </div>
        ) : null}

        {/* Tab 3: Universal Paste */}
        {importTab === "paste" ? (
          <div className="rounded-[14px] bg-[#0B1220] border border-[#22334D] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs text-[#A5B8D0]">
                Paste threads from Slack, Teams, Discord, LinkedIn, WhatsApp, or emails.
              </span>
              <select
                value={pasteHint}
                onChange={(e) =>
                  setPasteHint(
                    e.target.value as
                      | "auto"
                      | "whatsapp"
                      | "chat"
                      | "email"
                      | "document"
                  )
                }
                className="rounded-[10px] bg-[#070B12] border border-[#22334D] px-2.5 py-1.5 text-xs text-[#F5F8FC]"
              >
                <option value="auto">Auto-detect format</option>
                <option value="whatsapp">WhatsApp log</option>
                <option value="chat">Generic chat (Name: text)</option>
                <option value="email">Email body (strip quotes)</option>
                <option value="document">Plain prose / document</option>
              </select>
            </div>
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={5}
              placeholder="Paste raw chat logs, emails, or paragraphs here…"
              className="w-full rounded-[12px] bg-[#070B12] border border-[#22334D] focus:border-[#9B8CFF] focus:outline-none px-3 py-2.5 text-xs text-[#F5F8FC] placeholder:text-[#6E84A3] resize-y"
            />
            <button
              type="button"
              onClick={handleParsePaste}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[12px] text-xs font-bold bg-[#9B8CFF] text-[#08131A] hover:brightness-105 cursor-pointer"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              Extract into Curation Bench
            </button>
          </div>
        ) : null}

        {/* Tab 4: Screenshot OCR */}
        {importTab === "screenshot" ? (
          <div className="rounded-[14px] bg-[#0B1220] border border-[#22334D] p-4 space-y-3">
            <input
              ref={screenshotInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleScreenshotOcr(file);
                e.target.value = "";
              }}
            />
            <div className="text-xs text-[#A5B8D0] leading-relaxed">
              For apps without text export (Instagram DMs, Signal, iMessage, SMS), upload a screenshot and Gemini Vision extracts <strong className="text-[#F5F8FC]">only your outgoing bubbles</strong>.
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                value={ocrSenderHint}
                onChange={(e) => setOcrSenderHint(e.target.value)}
                placeholder="Optional: your display name (leave blank for right-side bubbles)"
                className="flex-1 min-w-[220px] rounded-[11px] bg-[#070B12] border border-[#22334D] focus:border-[#9B8CFF] focus:outline-none px-3 py-2 text-xs text-[#F5F8FC] placeholder:text-[#6E84A3]"
              />
              <button
                type="button"
                disabled={ocrLoading}
                onClick={() => screenshotInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[12px] text-xs font-bold bg-[#9B8CFF] text-[#08131A] hover:brightness-105 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {ocrLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
                {ocrLoading ? "Reading screenshot…" : "Upload Chat Screenshot"}
              </button>
            </div>
          </div>
        ) : null}

        {/* Warnings */}
        {warnings.length > 0 ? (
          <div className="rounded-[12px] bg-[#FFB547]/10 border border-[#FFB547]/40 p-3 space-y-1">
            {warnings.map((w, idx) => (
              <div key={idx} className="text-xs text-[#FFB547]">
                {w}
              </div>
            ))}
          </div>
        ) : null}
      </section>

      {/* Sender Isolation Bar (shown whenever multiple authors exist) */}
      {participants.length > 1 ? (
        <section className="rounded-[18px] bg-[#0F1726] border border-[#5CDCE2]/45 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
              <Users className="w-3.5 h-3.5" />
              Sender Isolation · Select ONLY Your Name(s)
            </div>
            <button
              type="button"
              disabled={selectedAuthors.length === 0}
              onClick={applyAuthorIsolation}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-bold bg-[#5CDCE2] text-[#08131A] disabled:opacity-40 hover:brightness-105 cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5" />
              Keep Only My Messages
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {participants.slice(0, 18).map((p) => {
              const picked = selectedAuthors.includes(p.name);
              return (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => toggleAuthorPick(p.name)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-semibold border transition-colors cursor-pointer ${
                    picked
                      ? "bg-[#5CDCE2] text-[#08131A] border-[#5CDCE2]"
                      : "bg-[#0B1220] text-[#A5B8D0] border-[#22334D] hover:border-[#5CDCE2]/50"
                  }`}
                >
                  {picked ? <Check className="w-3 h-3" /> : null}
                  <span>{p.name}</span>
                  <span className="font-mono tabular-nums opacity-75">
                    ({p.count})
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Curation Bench & Synthesis Actions */}
      {excerpts.length > 0 ? (
        <section className="rounded-[18px] bg-[#0F1726] border border-[#22334D] p-4 space-y-4">
          {/* Unboxed Coverage Strip */}
          <div className="flex items-center justify-between gap-3 flex-wrap border-b border-[#22334D] pb-3">
            <div className="text-xs text-[#A5B8D0] flex items-center gap-2 flex-wrap font-mono tabular-nums">
              <span className="text-[#F5F8FC] font-bold">
                {stats.selectedCount} / {stats.totalCount} selected
              </span>
              <span aria-hidden="true">·</span>
              <span>{stats.totalWords.toLocaleString()} words</span>
              <span aria-hidden="true">·</span>
              <span>
                Chat {stats.byChannel.chat || 0} / Email{" "}
                {stats.byChannel.email || 0} / Doc{" "}
                {stats.byChannel.document || 0}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setRedactPii((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-semibold border cursor-pointer ${
                  redactPii
                    ? "bg-[#3DDC97]/15 text-[#3DDC97] border-[#3DDC97]/50"
                    : "bg-[#0B1220] text-[#A5B8D0] border-[#22334D]"
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                PII Scrubber: {redactPii ? "ON" : "OFF"}
              </button>

              {stats.selectedCount < stats.totalCount ? (
                <button
                  type="button"
                  onClick={removeUnselected}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[10px] text-xs font-semibold bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:text-[#FF6B7A] cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Prune unchecked
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => {
                  setExcerpts([]);
                  setParticipants([]);
                  setSelectedAuthors([]);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[10px] text-xs font-semibold bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:text-[#FF6B7A] cursor-pointer"
              >
                <X className="w-3 h-3" />
                Clear bench
              </button>
            </div>
          </div>

          {/* Filter Row */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#6E84A3] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search excerpts, senders, or filenames…"
                className="w-full rounded-[11px] bg-[#0B1220] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none pl-8 pr-3 py-1.5 text-xs text-[#F5F8FC] placeholder:text-[#6E84A3]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-[11px] bg-[#0B1220] border border-[#22334D]">
              {(["all", ...CHANNEL_OPTIONS] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannelFilter(ch)}
                  className={`px-2.5 py-1 rounded-[8px] text-[11px] font-semibold capitalize cursor-pointer ${
                    channelFilter === ch
                      ? "bg-[#152136] text-[#F5F8FC]"
                      : "text-[#6E84A3] hover:text-[#A5B8D0]"
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>

          {/* Scrollable Excerpt Rows */}
          <div className="max-h-[340px] overflow-y-auto space-y-2 pr-1">
            {filteredExcerpts.slice(0, 120).map((ex) => {
              const displayText = redactPii ? scrubPii(ex.text) : ex.text;
              return (
                <div
                  key={ex.id}
                  className={`rounded-[12px] border p-3 transition-colors ${
                    ex.selected
                      ? "bg-[#0B1220] border-[#22334D]"
                      : "bg-[#070B12]/60 border-[#22334D]/40 opacity-55"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ex.selected}
                        onChange={() =>
                          setExcerpts((prev) =>
                            prev.map((item) =>
                              item.id === ex.id
                                ? { ...item, selected: !item.selected }
                                : item
                            )
                          )
                        }
                        className="accent-[#9B8CFF] rounded cursor-pointer"
                      />
                      <span className="text-[11px] text-[#A5B8D0] truncate">
                        <strong className="text-[#F5F8FC]">{ex.author}</strong> ·{" "}
                        {ex.sourceLabel} ·{" "}
                        <span className="font-mono tabular-nums">
                          {ex.wordCount}w
                        </span>
                      </span>
                    </label>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <select
                        value={ex.channelTag}
                        onChange={(e) =>
                          setExcerpts((prev) =>
                            prev.map((item) =>
                              item.id === ex.id
                                ? {
                                    ...item,
                                    channelTag: e.target.value as ChannelTag,
                                  }
                                : item
                            )
                          )
                        }
                        className="rounded-[8px] bg-[#152136] border border-[#22334D] px-2 py-0.5 text-[11px] text-[#A5B8D0]"
                      >
                        {CHANNEL_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() =>
                          setExcerpts((prev) =>
                            prev.filter((item) => item.id !== ex.id)
                          )
                        }
                        className="p-1 text-[#6E84A3] hover:text-[#FF6B7A] cursor-pointer"
                        title="Remove excerpt"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-[#D6E1F0] whitespace-pre-wrap line-clamp-3 leading-relaxed">
                    {displayText}
                  </p>
                </div>
              );
            })}
            {filteredExcerpts.length > 120 ? (
              <div className="text-center text-xs text-[#6E84A3] py-2">
                Showing first 120 of {filteredExcerpts.length} excerpts (all selected excerpts are balanced automatically during training).
              </div>
            ) : null}
          </div>

          {/* Primary Corpus Synthesis Actions */}
          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#22334D]">
            <button
              type="button"
              disabled={isTraining || stats.selectedCount === 0}
              onClick={handleSynthesizeCorpus}
              className="flex-1 min-w-[220px] inline-flex items-center justify-center gap-2 py-3 px-4 rounded-[12px] text-xs font-bold bg-[#9B8CFF] text-[#08131A] hover:brightness-105 disabled:opacity-50 cursor-pointer"
            >
              {isTraining ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              {isTraining
                ? "Distilling Voice DNA from corpus…"
                : `Train Voice Pack from ${stats.selectedCount} Curated Excerpt(s)`}
            </button>

            <button
              type="button"
              disabled={stats.selectedCount === 0}
              onClick={handlePushToManual}
              className="inline-flex items-center gap-1.5 py-3 px-4 rounded-[12px] text-xs font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 disabled:opacity-40 cursor-pointer"
            >
              Copy Top Samples to Editor
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
