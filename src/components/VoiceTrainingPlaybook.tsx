import React, { useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  Mail,
  MessageCircle,
  MessageSquare,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

interface ExportGuideItem {
  id: string;
  platform: string;
  fileFormats: string;
  icon: React.ReactNode;
  bestFor: string;
  steps: string[];
  proTip: string;
}

const PLATFORM_GUIDES: ExportGuideItem[] = [
  {
    id: "whatsapp",
    platform: "WhatsApp",
    fileFormats: ".txt or .zip export",
    icon: <MessageCircle className="w-4 h-4 text-[#3DDC97]" />,
    bestFor: "Quick casual rhythm, natural contractions, real everyday phrasing",
    steps: [
      "Open a 1-on-1 or small group chat where you write naturally (pick 2–3 chats with different people so the tone isn't locked to one relationship).",
      "On Android: tap the three-dot menu (⋮) -> More -> Export chat -> Without media.",
      "On iPhone: tap the contact name at the top -> Export Chat -> Without Media.",
      "Save or AirDrop/Drive the resulting .txt or .zip file to your PC and drop it into the Corpus Importer.",
      "Select ONLY your own sender name in the Sender Picker so other people's messages are stripped out automatically.",
    ],
    proTip:
      "Always choose 'Without media' so the file stays tiny, fast to parse, and purely text.",
  },
  {
    id: "messenger",
    platform: "Facebook Messenger",
    fileFormats: "Meta .json, .html, or .zip archive",
    icon: <MessageSquare className="w-4 h-4 text-[#5CDCE2]" />,
    bestFor: "Conversational humor, informal transitions, friendly replies",
    steps: [
      "Open Facebook Accounts Center -> Your information and permissions -> Download your information.",
      "Choose 'Some of your information' -> select ONLY Messages.",
      "Set Format to JSON (recommended—cleanest parsing and automatic UTF-8 fix) and Media quality to Low.",
      "Download the archive and drop the entire .zip (or individual message_1.json files) into the Corpus Importer.",
      "Pick your own name in the Sender Picker to isolate exclusively your outgoing messages.",
    ],
    proTip:
      "Our local parser automatically repairs Meta's quirky non-ASCII encoding for Swedish, German, Spanish, and emoji.",
  },
  {
    id: "email",
    platform: "Gmail, Outlook & Apple Mail",
    fileFormats: "1-click Gmail Sent OR .eml / .mbox files",
    icon: <Mail className="w-4 h-4 text-[#9B8CFF]" />,
    bestFor: "Clear structure, polite boundaries, openings, sign-offs, professional voice",
    steps: [
      "Fastest method (Gmail): open the 'Gmail Sent' tab in the Corpus Importer and click Fetch Sent Emails—only your outgoing messages are read, and quoted reply chains are stripped automatically.",
      "Outlook / Apple Mail: drag individual sent emails out as .eml files, or export your Sent folder as .mbox (Google Takeout also exports Sent Mail as .mbox).",
      "Drop the .eml or .mbox files into the Corpus Importer and review the cleaned excerpts.",
    ],
    proTip:
      "Use a search filter like 'in:sent' with a work or client keyword when building a dedicated Professional Voice Pack.",
  },
  {
    id: "documents",
    platform: "Documents, Notes & Essays",
    fileFormats: ".docx, .pdf, .md, .txt, .rtf",
    icon: <FileText className="w-4 h-4 text-[#FFB547]" />,
    bestFor: "Vocabulary range, paragraph pacing, technical explanations, persuasive framing",
    steps: [
      "Gather 2–5 pieces you wrote yourself without heavy committee editing (proposals, READMEs, blog drafts, LinkedIn articles, project updates, journal entries).",
      "Export Google Docs as .docx or .md, or drop existing Word (.docx), PDF (.pdf), or Obsidian/Markdown (.md) files straight into the importer.",
      "Our local chunker splits long documents into clean paragraph excerpts so Gemini studies your sentence cadence instead of getting overwhelmed by boilerplate.",
    ],
    proTip:
      "Avoid importing documents heavily co-written by other people or copied legal templates.",
  },
  {
    id: "other-chats",
    platform: "Slack, Teams, Discord, LinkedIn, Instagram & SMS",
    fileFormats: "Paste Thread or Screenshot OCR",
    icon: <Sparkles className="w-4 h-4 text-[#5CDCE2]" />,
    bestFor: "Work standups, crisp status updates, and mobile apps without text export",
    steps: [
      "For Slack, Microsoft Teams, Discord, or LinkedIn: copy a thread directly and paste it into the 'Paste Thread' tab—lines formatted as 'Name: message' are automatically split by sender.",
      "For Instagram DMs, Signal, or iMessage screenshots: switch to the 'Screenshot OCR' tab, drop 1–3 screenshots, and enter your display name (or leave blank for right-hand outgoing bubbles). Gemini Vision extracts ONLY your sent bubbles.",
    ],
    proTip:
      "Even 5–8 real Slack or Teams messages dramatically improve how naturally your Voice Pack writes short work updates.",
  },
];

export function VoiceTrainingPlaybook({
  onJumpToImporter,
}: {
  onJumpToImporter: () => void;
}) {
  const [openGuideId, setOpenGuideId] = useState<string>("whatsapp");

  return (
    <div className="space-y-4">
      {/* Intro & Core Philosophy */}
      <section className="rounded-[18px] bg-[#0F1726] border border-[#9B8CFF]/45 p-5 space-y-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="space-y-1 max-w-xl">
            <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#9B8CFF]">
              Voice DNA Playbook
            </div>
            <h2 className="text-lg font-bold text-[#F5F8FC]">
              How to Train an Unmistakable Personal Voice
            </h2>
            <p className="text-[13px] text-[#A5B8D0] leading-relaxed">
              Most AI voices fail because they are trained on a single sterile paragraph. Real human style lives in how you open a message, how quickly you get to the point, what punctuation you avoid, and how your tone shifts between chat and email.
            </p>
          </div>
          <button
            type="button"
            onClick={onJumpToImporter}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[12px] text-xs font-bold bg-[#9B8CFF] text-[#08131A] hover:brightness-105 cursor-pointer whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Open Corpus Importer
          </button>
        </div>

        {/* Recommended Corpus Mix */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <div className="rounded-[14px] bg-[#0B1220] border border-[#22334D] p-3.5 space-y-1">
            <div className="text-xs font-bold text-[#3DDC97]">
              01. Everyday Chats (40%)
            </div>
            <div className="text-xs text-[#A5B8D0] leading-relaxed">
              8–15 outgoing turns from WhatsApp, Messenger, or Slack. Captures natural brevity, contractions, and real conversational pacing.
            </div>
          </div>
          <div className="rounded-[14px] bg-[#0B1220] border border-[#22334D] p-3.5 space-y-1">
            <div className="text-xs font-bold text-[#9B8CFF]">
              02. Sent Emails (35%)
            </div>
            <div className="text-xs text-[#A5B8D0] leading-relaxed">
              5–10 real Sent emails (replies, declines, scheduling, follow-ups). Captures openings, boundaries, and how you close without sounding robotic.
            </div>
          </div>
          <div className="rounded-[14px] bg-[#0B1220] border border-[#22334D] p-3.5 space-y-1">
            <div className="text-xs font-bold text-[#5CDCE2]">
              03. Longer Writing (25%)
            </div>
            <div className="text-xs text-[#A5B8D0] leading-relaxed">
              2–4 excerpts from documents, notes, or posts. Captures vocabulary depth, structured arguments, and transition habits.
            </div>
          </div>
        </div>
      </section>

      {/* Platform-by-Platform Export Guide */}
      <section className="rounded-[18px] bg-[#0F1726] border border-[#22334D] p-5 space-y-3">
        <div>
          <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
            Platform Export Walkthroughs
          </div>
          <p className="text-xs text-[#A5B8D0] mt-1">
            Follow the steps for any platform below, then drop the exported file straight into the Corpus Importer.
          </p>
        </div>

        <div className="divide-y divide-[#22334D] border border-[#22334D] rounded-[14px] overflow-hidden bg-[#0B1220]">
          {PLATFORM_GUIDES.map((item) => {
            const isOpen = openGuideId === item.id;
            return (
              <div key={item.id}>
                <button
                  type="button"
                  onClick={() => setOpenGuideId(isOpen ? "" : item.id)}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#152136]/60 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="shrink-0">{item.icon}</span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#F5F8FC]">
                        {item.platform}
                      </div>
                      <div className="text-xs text-[#6E84A3] truncate">
                        {item.fileFormats} · {item.bestFor}
                      </div>
                    </div>
                  </div>
                  {isOpen ? (
                    <ChevronDown className="w-4 h-4 text-[#A5B8D0] shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[#6E84A3] shrink-0" />
                  )}
                </button>

                {isOpen ? (
                  <div className="px-4 pb-4 pt-1 space-y-3 bg-[#070B12]/60">
                    <ol className="space-y-2 text-xs text-[#A5B8D0] leading-relaxed list-decimal list-inside">
                      {item.steps.map((step, i) => (
                        <li key={i} className="pl-1">
                          {step}
                        </li>
                      ))}
                    </ol>
                    <div className="rounded-[10px] bg-[#0F1726] border border-[#22334D] px-3 py-2 text-xs text-[#5CDCE2]">
                      Tip: {item.proTip}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {/* Quality & Privacy Checklist */}
      <section className="rounded-[18px] bg-[#0F1726] border border-[#22334D] p-5 space-y-3">
        <div className="flex items-center gap-2 text-[11px] font-bold tracking-[0.11em] uppercase text-[#3DDC97]">
          <ShieldCheck className="w-3.5 h-3.5" />
          Calibration &amp; Privacy Standards
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-[#A5B8D0]">
          <div className="space-y-2">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#3DDC97] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#F5F8FC]">Isolate only your voice:</strong>{" "}
                Never train on other people&apos;s replies. Always use the Sender Picker after importing chat logs.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#3DDC97] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#F5F8FC]">Include tough moments:</strong>{" "}
                Add 2–3 messages where you said no, pushed back, or explained a mistake—that is where your authentic cadence shows most clearly.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#3DDC97] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#F5F8FC]">Ban your pet peeves:</strong>{" "}
                List words or punctuation you never use (em dashes, &quot;delve&quot;, &quot;circle back&quot;, excessive exclamation marks) in the Banned Terms field.
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#5CDCE2] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#F5F8FC]">100% local archive parsing:</strong>{" "}
                Your .zip, .docx, .pdf, WhatsApp, and Messenger files are parsed right on your device. Raw archives are never uploaded to Google Drive.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#5CDCE2] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#F5F8FC]">One-click PII Scrubber:</strong>{" "}
                Keep PII Redaction enabled to replace emails, phone numbers, URLs, and IDs locally before Voice DNA distillation.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#5CDCE2] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#F5F8FC]">Compact cross-device sync:</strong>{" "}
                Only the distilled Voice Pack rules and top exemplars sync to Google Drive so Android and Windows stay instant.
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
