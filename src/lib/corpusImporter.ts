import JSZip from "jszip";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type CorpusSourceType =
  | "whatsapp"
  | "messenger"
  | "email"
  | "gmail"
  | "document"
  | "chat-paste"
  | "screenshot";

export type ChannelTag = "chat" | "email" | "document" | "work" | "casual";

export interface CorpusExcerpt {
  id: string;
  sourceType: CorpusSourceType;
  sourceLabel: string;
  author: string;
  channelTag: ChannelTag;
  text: string;
  wordCount: number;
  selected: boolean;
  timestamp?: string;
}

export interface DetectedParticipant {
  name: string;
  count: number;
}

export interface ParsedCorpusResult {
  excerpts: CorpusExcerpt[];
  participants: DetectedParticipant[];
  warnings: string[];
  sourceSummary: string;
}

let excerptCounter = 0;
function nextExcerptId(prefix: string): string {
  excerptCounter += 1;
  return `${prefix}_${Date.now()}_${excerptCounter}`;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

/**
 * Strips emails, phone numbers, URLs, and long numeric IDs locally before AI training.
 */
export function scrubPii(text: string): string {
  return text
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email]")
    .replace(/https?:\/\/[^\s<>()]+/gi, "[link]")
    .replace(/\bwww\.[^\s<>()]+/gi, "[link]")
    .replace(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?){2,4}\d{3,4}/g, (m) =>
      m.replace(/\D/g, "").length >= 7 ? "[phone]" : m
    )
    .replace(/\b\d{10,19}\b/g, "[id]");
}

/**
 * Fixes Meta Messenger JSON exports where UTF-8 bytes were encoded as Latin-1 escape sequences.
 */
export function decodeMetaMojibake(input: string): string {
  if (!input) return "";
  try {
    const bytes = new Uint8Array(input.length);
    let highChar = false;
    for (let i = 0; i < input.length; i++) {
      const code = input.charCodeAt(i);
      if (code > 255) return input;
      if (code >= 128) highChar = true;
      bytes[i] = code;
    }
    if (!highChar) return input;
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return input;
  }
}

/**
 * Cleans email bodies by removing quoted replies, forwarded headers, and signatures.
 */
export function cleanEmailBody(rawBody: string): string {
  const normalized = rawBody.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  const kept: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Stop at classic quote headers or signature dividers
    if (
      /^On .+ wrote:$/i.test(trimmed) ||
      /^-{3,}\s*Original Message\s*-{3,}$/i.test(trimmed) ||
      /^-{3,}\s*Forwarded message\s*-{3,}$/i.test(trimmed) ||
      /^Begin forwarded message:?$/i.test(trimmed) ||
      /^From:\s.+$/i.test(trimmed) && i > 0 && /^Sent:\s|^Date:\s/i.test((lines[i + 1] || "").trim()) ||
      trimmed === "--" ||
      trimmed === "-- " ||
      /^Sent from my (iPhone|iPad|Android|Galaxy|Pixel|Mobile)/i.test(trimmed) ||
      /^Get Outlook for (iOS|Android|Windows|Mac)/i.test(trimmed)
    ) {
      break;
    }

    // Skip inline quoted lines
    if (trimmed.startsWith(">")) continue;
    kept.push(line);
  }

  return kept
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripHtmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, style, blockquote, .gmail_quote, .gmail_signature").forEach((el) => el.remove());
  return (doc.body?.textContent || "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const WHATSAPP_NOISE_PATTERNS = [
  /^<media omitted>$/i,
  /^media omitted$/i,
  /^image omitted$/i,
  /^video omitted$/i,
  /^audio omitted$/i,
  /^sticker omitted$/i,
  /^document omitted$/i,
  /^gif omitted$/i,
  /^this message was deleted$/i,
  /^you deleted this message$/i,
  /^messages and calls are end-to-end encrypted/i,
  /^null$/i,
  /^missed voice call$/i,
  /^missed video call$/i,
];

function isNoiseMessage(text: string): boolean {
  const clean = text.trim();
  if (!clean || clean.length < 4) return true;
  if (WHATSAPP_NOISE_PATTERNS.some((rx) => rx.test(clean))) return true;
  // Ignore URL-only messages
  if (/^https?:\/\/\S+$/i.test(clean)) return true;
  return false;
}

function buildParticipantList(excerpts: CorpusExcerpt[]): DetectedParticipant[] {
  const map = new Map<string, number>();
  for (const ex of excerpts) {
    if (!ex.author) continue;
    map.set(ex.author, (map.get(ex.author) || 0) + 1);
  }
  return Array.from(map.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

/**
 * Parses standard WhatsApp exported .txt chat logs (iOS & Android formats).
 */
export function parseWhatsAppText(
  rawText: string,
  sourceLabel = "WhatsApp Export"
): ParsedCorpusResult {
  const cleanText = rawText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\u200e|\u200f/g, "");
  const lines = cleanText.split("\n");

  // Matches:
  // [12/04/2025, 14:22:01] Axel: Hello there
  // 12/04/2025, 14:22 - Axel: Hello there
  // 4/12/25, 2:22 PM - Axel: Hello there
  const lineRx =
    /^(?:\[(\d{1,4}[./-]\d{1,2}[./-]\d{1,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s?[APMapm]{2})?)\]|(\d{1,4}[./-]\d{1,2}[./-]\d{1,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s?[APMapm]{2})?)\s*[-–])\s+([^:]{1,64}):\s*(.*)$/;

  const rawEntries: Array<{ author: string; text: string; timestamp?: string }> = [];
  let current: { author: string; text: string; timestamp?: string } | null = null;

  for (const line of lines) {
    const match = line.match(lineRx);
    if (match) {
      if (current) rawEntries.push(current);
      const timestamp = (match[1] || match[2] || "").trim();
      const author = match[3].trim();
      const body = match[4].trim();
      current = { author, text: body, timestamp };
    } else if (current && line.trim()) {
      current.text = `${current.text}\n${line.trim()}`;
    }
  }
  if (current) rawEntries.push(current);

  // Merge consecutive short messages from the same sender into natural turns
  const merged: Array<{ author: string; text: string; timestamp?: string }> = [];
  for (const entry of rawEntries) {
    if (isNoiseMessage(entry.text)) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.author === entry.author && prev.text.length < 280) {
      prev.text = `${prev.text}\n${entry.text}`;
    } else {
      merged.push({ ...entry });
    }
  }

  const excerpts: CorpusExcerpt[] = merged
    .filter((m) => countWords(m.text) >= 3)
    .map((m) => ({
      id: nextExcerptId("wa"),
      sourceType: "whatsapp",
      sourceLabel,
      author: m.author,
      channelTag: "chat",
      text: m.text.trim(),
      wordCount: countWords(m.text),
      selected: true,
      timestamp: m.timestamp,
    }));

  const warnings: string[] = [];
  if (excerpts.length === 0) {
    warnings.push(
      `No WhatsApp messages were detected in "${sourceLabel}". Export without media as .txt or .zip directly from WhatsApp.`
    );
  }

  return {
    excerpts,
    participants: buildParticipantList(excerpts),
    warnings,
    sourceSummary: `${excerpts.length} WhatsApp turns from ${sourceLabel}`,
  };
}

/**
 * Parses Meta Facebook Messenger JSON export files (message_1.json, etc.).
 */
export function parseMessengerJson(
  rawJson: string,
  sourceLabel = "Messenger JSON"
): ParsedCorpusResult {
  const warnings: string[] = [];
  let parsed: {
    messages?: Array<{
      sender_name?: string;
      content?: string;
      timestamp_ms?: number;
      type?: string;
    }>;
  };
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      excerpts: [],
      participants: [],
      warnings: [`"${sourceLabel}" is not a valid Messenger JSON export.`],
      sourceSummary: sourceLabel,
    };
  }

  const rawMsgs = Array.isArray(parsed.messages) ? [...parsed.messages].reverse() : [];
  const merged: Array<{ author: string; text: string; timestamp?: string }> = [];

  for (const msg of rawMsgs) {
    if (!msg.content || typeof msg.content !== "string") continue;
    const author = decodeMetaMojibake(msg.sender_name || "Unknown").trim();
    const content = decodeMetaMojibake(msg.content).trim();
    if (
      isNoiseMessage(content) ||
      /^Reacted .+ to your message/i.test(content) ||
      /^You (sent an attachment|missed a call|started a call)/i.test(content) ||
      /sent an attachment\.?$/i.test(content)
    ) {
      continue;
    }

    const timestamp = msg.timestamp_ms
      ? new Date(msg.timestamp_ms).toISOString().slice(0, 10)
      : undefined;
    const prev = merged[merged.length - 1];
    if (prev && prev.author === author && prev.text.length < 280) {
      prev.text = `${prev.text}\n${content}`;
    } else {
      merged.push({ author, text: content, timestamp });
    }
  }

  const excerpts: CorpusExcerpt[] = merged
    .filter((m) => countWords(m.text) >= 3)
    .map((m) => ({
      id: nextExcerptId("fb"),
      sourceType: "messenger",
      sourceLabel,
      author: m.author,
      channelTag: "chat",
      text: m.text,
      wordCount: countWords(m.text),
      selected: true,
      timestamp: m.timestamp,
    }));

  if (excerpts.length === 0) {
    warnings.push(`No text messages found in "${sourceLabel}".`);
  }

  return {
    excerpts,
    participants: buildParticipantList(excerpts),
    warnings,
    sourceSummary: `${excerpts.length} Messenger turns from ${sourceLabel}`,
  };
}

/**
 * Parses Facebook Messenger HTML export files.
 */
export function parseMessengerHtml(
  rawHtml: string,
  sourceLabel = "Messenger HTML"
): ParsedCorpusResult {
  const doc = new DOMParser().parseFromString(rawHtml, "text/html");
  const blocks = Array.from(doc.querySelectorAll("div.pam, section, article"));
  const excerpts: CorpusExcerpt[] = [];

  for (const block of blocks) {
    const heading = block.querySelector("h2, ._3-96._2pio._2lek._2lel, ._a6-h");
    const bodyEl = block.querySelector("._3-96._2let, ._a6-p, p");
    const author = (heading?.textContent || "").trim();
    const text = (bodyEl?.textContent || "").trim();
    if (!author || isNoiseMessage(text) || countWords(text) < 3) continue;
    excerpts.push({
      id: nextExcerptId("fbh"),
      sourceType: "messenger",
      sourceLabel,
      author,
      channelTag: "chat",
      text,
      wordCount: countWords(text),
      selected: true,
    });
  }

  return {
    excerpts,
    participants: buildParticipantList(excerpts),
    warnings:
      excerpts.length === 0
        ? [
            `Could not detect Messenger bubbles in "${sourceLabel}". JSON exports from Meta Download Your Information give the cleanest results.`,
          ]
        : [],
    sourceSummary: `${excerpts.length} Messenger messages from ${sourceLabel}`,
  };
}

function decodeQuotedPrintable(input: string): string {
  const softBreaksRemoved = input.replace(/=\r?\n/g, "");
  try {
    const bytes: number[] = [];
    for (let i = 0; i < softBreaksRemoved.length; i++) {
      if (
        softBreaksRemoved[i] === "=" &&
        /^[0-9A-Fa-f]{2}$/.test(softBreaksRemoved.slice(i + 1, i + 3))
      ) {
        bytes.push(parseInt(softBreaksRemoved.slice(i + 1, i + 3), 16));
        i += 2;
      } else {
        bytes.push(softBreaksRemoved.charCodeAt(i) & 0xff);
      }
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(new Uint8Array(bytes));
  } catch {
    return softBreaksRemoved;
  }
}

function decodeBase64Utf8(input: string): string {
  try {
    const clean = input.replace(/\s+/g, "");
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  } catch {
    return input;
  }
}

function parseSingleEml(raw: string): {
  author: string;
  subject: string;
  date: string;
  body: string;
} | null {
  const normalized = raw.replace(/\r\n/g, "\n");
  const splitIdx = normalized.indexOf("\n\n");
  if (splitIdx < 0) return null;

  const headerBlock = normalized.slice(0, splitIdx).replace(/\n[ \t]+/g, " ");
  let bodyBlock = normalized.slice(splitIdx + 2);

  const getHeader = (name: string): string => {
    const rx = new RegExp(`^${name}:\\s*(.*)$`, "im");
    return (headerBlock.match(rx)?.[1] || "").trim();
  };

  const fromRaw = getHeader("From");
  const subject = getHeader("Subject");
  const date = getHeader("Date");
  const contentType = getHeader("Content-Type");
  const encoding = getHeader("Content-Transfer-Encoding").toLowerCase();

  // Handle multipart MIME: prefer text/plain part
  const boundaryMatch = contentType.match(/boundary="?([^";\s]+)"?/i);
  if (boundaryMatch) {
    const boundary = boundaryMatch[1];
    const parts = bodyBlock.split(`--${boundary}`);
    let plainPart = "";
    let htmlPart = "";
    for (const part of parts) {
      if (!part.trim() || part.trim() === "--") continue;
      const pSplit = part.indexOf("\n\n");
      if (pSplit < 0) continue;
      const pHeaders = part.slice(0, pSplit);
      let pBody = part.slice(pSplit + 2).trim();
      const pEnc = (pHeaders.match(/^Content-Transfer-Encoding:\s*(.*)$/im)?.[1] || "")
        .trim()
        .toLowerCase();
      if (pEnc.includes("quoted-printable")) pBody = decodeQuotedPrintable(pBody);
      else if (pEnc.includes("base64")) pBody = decodeBase64Utf8(pBody);

      if (/text\/plain/i.test(pHeaders) && !plainPart) plainPart = pBody;
      else if (/text\/html/i.test(pHeaders) && !htmlPart) htmlPart = pBody;
    }
    bodyBlock = plainPart || (htmlPart ? stripHtmlToText(htmlPart) : "");
  } else {
    if (encoding.includes("quoted-printable")) {
      bodyBlock = decodeQuotedPrintable(bodyBlock);
    } else if (encoding.includes("base64")) {
      bodyBlock = decodeBase64Utf8(bodyBlock);
    }
    if (/text\/html/i.test(contentType)) {
      bodyBlock = stripHtmlToText(bodyBlock);
    }
  }

  const cleaned = cleanEmailBody(bodyBlock);
  if (countWords(cleaned) < 6) return null;

  const authorClean =
    fromRaw.replace(/<[^>]+>/g, "").replace(/"/g, "").trim() ||
    fromRaw.trim() ||
    "Email Author";

  return {
    author: authorClean,
    subject,
    date,
    body: cleaned,
  };
}

/**
 * Parses .eml or .mbox email archive files.
 */
export function parseEmailArchive(
  rawText: string,
  sourceLabel = "Email Archive"
): ParsedCorpusResult {
  const normalized = rawText.replace(/\r\n/g, "\n");
  const isMbox = /^From \S+/m.test(normalized);
  const rawMessages = isMbox
    ? normalized.split(/\n(?=From \S+.*\d{4})/g)
    : [normalized];

  const excerpts: CorpusExcerpt[] = [];
  for (const msg of rawMessages.slice(0, 250)) {
    const parsed = parseSingleEml(msg);
    if (!parsed) continue;
    excerpts.push({
      id: nextExcerptId("eml"),
      sourceType: "email",
      sourceLabel: parsed.subject ? `${sourceLabel} · ${parsed.subject.slice(0, 48)}` : sourceLabel,
      author: parsed.author,
      channelTag: "email",
      text: parsed.body.slice(0, 2000),
      wordCount: countWords(parsed.body),
      selected: true,
      timestamp: parsed.date || undefined,
    });
  }

  return {
    excerpts,
    participants: buildParticipantList(excerpts),
    warnings:
      excerpts.length === 0
        ? [`No readable email prose found in "${sourceLabel}".`]
        : [],
    sourceSummary: `${excerpts.length} email(s) from ${sourceLabel}`,
  };
}

/**
 * Splits long prose documents into crisp paragraph-grouped excerpts (45–260 words each).
 */
export function splitProseIntoExcerpts(
  rawText: string,
  sourceLabel: string,
  sourceType: CorpusSourceType = "document",
  author = "Document Author",
  channelTag: ChannelTag = "document"
): CorpusExcerpt[] {
  const clean = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!clean) return [];

  const paragraphs = clean
    .split(/\n\s*\n/)
    .map((p) => p.replace(/[ \t]+/g, " ").trim())
    .filter((p) => countWords(p) >= 6);

  const chunks: string[] = [];
  let buffer = "";

  for (const para of paragraphs) {
    const combined = buffer ? `${buffer}\n\n${para}` : para;
    if (countWords(combined) > 220 && buffer) {
      chunks.push(buffer);
      buffer = para;
    } else {
      buffer = combined;
      if (countWords(buffer) >= 120) {
        chunks.push(buffer);
        buffer = "";
      }
    }
  }
  if (buffer) chunks.push(buffer);

  return chunks.slice(0, 80).map((text) => ({
    id: nextExcerptId("doc"),
    sourceType,
    sourceLabel,
    author,
    channelTag,
    text: text.slice(0, 2200),
    wordCount: countWords(text),
    selected: true,
  }));
}

function stripRtf(rtf: string): string {
  return rtf
    .replace(/\\par[d]?/g, "\n\n")
    .replace(/\\tab/g, " ")
    .replace(/\{\\[^{}]*\}/g, "")
    .replace(/\\[a-z]+-?\d* ?/gi, "")
    .replace(/[{}]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function extractDocxText(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docXml = await zip.file("word/document.xml")?.async("string");
  if (!docXml) {
    throw new Error("Could not locate word/document.xml inside this .docx file.");
  }
  const parser = new DOMParser();
  const xml = parser.parseFromString(docXml, "application/xml");
  const paragraphs = Array.from(xml.getElementsByTagName("w:p"));
  const lines: string[] = [];
  for (const p of paragraphs) {
    const textNodes = Array.from(p.getElementsByTagName("w:t"));
    const line = textNodes.map((n) => n.textContent || "").join("").trim();
    if (line) lines.push(line);
  }
  return lines.join("\n\n");
}

async function extractPdfText(buffer: ArrayBuffer): Promise<string> {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const maxPages = Math.min(pdf.numPages, 40);
  const pages: string[] = [];

  for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const strings = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .filter(Boolean);
    const joined = strings.join(" ").replace(/\s{2,}/g, " ").trim();
    if (joined) pages.push(joined);
  }

  return pages.join("\n\n");
}

async function parseZipArchive(file: File): Promise<ParsedCorpusResult> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const allExcerpts: CorpusExcerpt[] = [];
  const warnings: string[] = [];
  let matchedFiles = 0;

  const entries = Object.values(zip.files).filter((f) => !f.dir);
  for (const entry of entries) {
    const lower = entry.name.toLowerCase();
    // Skip macOS resource forks & media
    if (lower.includes("__macosx/")) continue;

    if (lower.endsWith(".json") && /message(_\d+)?\.json$/i.test(lower)) {
      const content = await entry.async("string");
      const res = parseMessengerJson(content, entry.name);
      allExcerpts.push(...res.excerpts);
      matchedFiles += 1;
    } else if (lower.endsWith(".txt")) {
      const content = await entry.async("string");
      const wa = parseWhatsAppText(content, entry.name);
      if (wa.excerpts.length > 0) {
        allExcerpts.push(...wa.excerpts);
      } else {
        allExcerpts.push(...splitProseIntoExcerpts(content, entry.name));
      }
      matchedFiles += 1;
    } else if (lower.endsWith(".html") || lower.endsWith(".htm")) {
      const content = await entry.async("string");
      const res = parseMessengerHtml(content, entry.name);
      if (res.excerpts.length > 0) {
        allExcerpts.push(...res.excerpts);
        matchedFiles += 1;
      }
    } else if (lower.endsWith(".eml") || lower.endsWith(".mbox")) {
      const content = await entry.async("string");
      const res = parseEmailArchive(content, entry.name);
      allExcerpts.push(...res.excerpts);
      matchedFiles += 1;
    } else if (lower.endsWith(".md")) {
      const content = await entry.async("string");
      allExcerpts.push(...splitProseIntoExcerpts(content, entry.name));
      matchedFiles += 1;
    }
  }

  if (matchedFiles === 0 || allExcerpts.length === 0) {
    warnings.push(
      `No supported WhatsApp, Messenger, email, or text files were found inside "${file.name}".`
    );
  }

  return {
    excerpts: allExcerpts,
    participants: buildParticipantList(allExcerpts),
    warnings,
    sourceSummary: `${allExcerpts.length} excerpts extracted from ${file.name}`,
  };
}

/**
 * Parses pasted chat logs from Slack, Teams, Discord, LinkedIn, WhatsApp, or plain prose.
 */
export function parsePastedUniversalText(
  rawText: string,
  hint: "auto" | "whatsapp" | "chat" | "email" | "document" = "auto"
): ParsedCorpusResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      excerpts: [],
      participants: [],
      warnings: ["Paste chat logs, emails, or documents first."],
      sourceSummary: "Empty paste",
    };
  }

  if (hint === "whatsapp" || hint === "auto") {
    const wa = parseWhatsAppText(trimmed, "Pasted WhatsApp");
    if (wa.excerpts.length >= 2 || hint === "whatsapp") return wa;
  }

  if (hint === "email") {
    const cleaned = cleanEmailBody(trimmed);
    const excerpts = splitProseIntoExcerpts(
      cleaned,
      "Pasted Email",
      "email",
      "You (Email)",
      "email"
    );
    return {
      excerpts,
      participants: buildParticipantList(excerpts),
      warnings: [],
      sourceSummary: `${excerpts.length} pasted email excerpt(s)`,
    };
  }

  if (hint === "chat" || hint === "auto") {
    // Generic chat lines like "Axel: Sounds good" or "Axel (10:42 AM): Sounds good"
    const lines = trimmed.replace(/\r\n/g, "\n").split("\n");
    const genericChatRx = /^([A-Za-z0-9 ._-]{2,40})(?:\s*[\[(][^\]\)]{2,24}[\])])?:\s+(.+)$/;
    const hits: Array<{ author: string; text: string }> = [];
    for (const line of lines) {
      const m = line.match(genericChatRx);
      if (m && !/^https?$/i.test(m[1])) {
        hits.push({ author: m[1].trim(), text: m[2].trim() });
      }
    }
    if (hits.length >= 2) {
      const excerpts: CorpusExcerpt[] = hits
        .filter((h) => !isNoiseMessage(h.text) && countWords(h.text) >= 3)
        .map((h) => ({
          id: nextExcerptId("chat"),
          sourceType: "chat-paste",
          sourceLabel: "Pasted Chat Thread",
          author: h.author,
          channelTag: "chat",
          text: h.text,
          wordCount: countWords(h.text),
          selected: true,
        }));
      return {
        excerpts,
        participants: buildParticipantList(excerpts),
        warnings: [],
        sourceSummary: `${excerpts.length} pasted chat messages`,
      };
    }
  }

  const excerpts = splitProseIntoExcerpts(
    trimmed,
    "Pasted Writing",
    "document",
    "You (Pasted)",
    "document"
  );
  return {
    excerpts,
    participants: buildParticipantList(excerpts),
    warnings: [],
    sourceSummary: `${excerpts.length} pasted prose excerpt(s)`,
  };
}

/**
 * Universal file entry point: routes any uploaded file to the matching local parser.
 */
export async function parseImportedFile(
  file: File,
  preferredSource?: "auto" | "whatsapp" | "messenger" | "email" | "document"
): Promise<ParsedCorpusResult> {
  const lower = file.name.toLowerCase();

  try {
    if (lower.endsWith(".zip")) {
      return await parseZipArchive(file);
    }

    if (lower.endsWith(".docx")) {
      const text = await extractDocxText(await file.arrayBuffer());
      const excerpts = splitProseIntoExcerpts(text, file.name, "document", "Document Author", "document");
      return {
        excerpts,
        participants: buildParticipantList(excerpts),
        warnings: excerpts.length === 0 ? [`No readable text found in "${file.name}".`] : [],
        sourceSummary: `${excerpts.length} excerpts from ${file.name}`,
      };
    }

    if (lower.endsWith(".pdf")) {
      const text = await extractPdfText(await file.arrayBuffer());
      const excerpts = splitProseIntoExcerpts(text, file.name, "document", "Document Author", "document");
      return {
        excerpts,
        participants: buildParticipantList(excerpts),
        warnings:
          excerpts.length === 0
            ? [`"${file.name}" appears to be scanned/image-only or encrypted. Try uploading screenshots in the Screenshot tab instead.`]
            : [],
        sourceSummary: `${excerpts.length} excerpts from ${file.name}`,
      };
    }

    const text = await file.text();

    if (lower.endsWith(".json") || preferredSource === "messenger") {
      if (lower.endsWith(".html") || lower.endsWith(".htm")) {
        return parseMessengerHtml(text, file.name);
      }
      if (lower.endsWith(".json")) {
        const fb = parseMessengerJson(text, file.name);
        if (fb.excerpts.length > 0) return fb;
      }
    }

    if (lower.endsWith(".eml") || lower.endsWith(".mbox") || preferredSource === "email") {
      return parseEmailArchive(text, file.name);
    }

    if (lower.endsWith(".rtf")) {
      const plain = stripRtf(text);
      const excerpts = splitProseIntoExcerpts(plain, file.name, "document", "Document Author", "document");
      return {
        excerpts,
        participants: buildParticipantList(excerpts),
        warnings: [],
        sourceSummary: `${excerpts.length} excerpts from ${file.name}`,
      };
    }

    if (lower.endsWith(".html") || lower.endsWith(".htm")) {
      const fb = parseMessengerHtml(text, file.name);
      if (fb.excerpts.length > 0) return fb;
      const plain = stripHtmlToText(text);
      const excerpts = splitProseIntoExcerpts(plain, file.name, "document", "Document Author", "document");
      return {
        excerpts,
        participants: buildParticipantList(excerpts),
        warnings: [],
        sourceSummary: `${excerpts.length} excerpts from ${file.name}`,
      };
    }

    if (lower.endsWith(".txt") || preferredSource === "whatsapp") {
      const wa = parseWhatsAppText(text, file.name);
      if (wa.excerpts.length >= 2 || preferredSource === "whatsapp") {
        return wa;
      }
    }

    // Default: Markdown, TXT, CSV, or generic prose
    const excerpts = splitProseIntoExcerpts(text, file.name, "document", "Document Author", "document");
    return {
      excerpts,
      participants: buildParticipantList(excerpts),
      warnings: excerpts.length === 0 ? [`"${file.name}" did not contain enough text to extract.`] : [],
      sourceSummary: `${excerpts.length} excerpts from ${file.name}`,
    };
  } catch (err) {
    return {
      excerpts: [],
      participants: [],
      warnings: [
        `Could not parse "${file.name}": ${
          err instanceof Error ? err.message : "Unsupported or corrupted file."
        }`,
      ],
      sourceSummary: file.name,
    };
  }
}

/**
 * Selects a balanced stratified subset across channels & lengths for high-signal Gemini Voice DNA training.
 */
export function selectBalancedTrainingSamples(
  excerpts: CorpusExcerpt[],
  options: {
    redactPii: boolean;
    maxSamples?: number;
    maxTotalChars?: number;
  }
): {
  samples: string[];
  channelSummary: string;
} {
  const maxSamples = options.maxSamples ?? 20;
  const maxTotalChars = options.maxTotalChars ?? 24000;

  const selected = excerpts.filter((e) => e.selected && e.text.trim().length > 0);
  if (selected.length === 0) {
    return { samples: [], channelSummary: "" };
  }

  // Group by channelTag so no single chat log crowds out emails or documents
  const groups = new Map<ChannelTag, CorpusExcerpt[]>();
  for (const item of selected) {
    const arr = groups.get(item.channelTag) || [];
    arr.push(item);
    groups.set(item.channelTag, arr);
  }

  // Sort each group to prioritize medium-to-rich samples over 3-word fragments
  for (const arr of groups.values()) {
    arr.sort((a, b) => {
      const scoreA = Math.min(a.wordCount, 120) - Math.max(0, a.wordCount - 260) * 0.25;
      const scoreB = Math.min(b.wordCount, 120) - Math.max(0, b.wordCount - 260) * 0.25;
      return scoreB - scoreA;
    });
  }

  // Round-robin pick across channels for balanced representation
  const picked: CorpusExcerpt[] = [];
  const channelKeys = Array.from(groups.keys());
  let totalChars = 0;
  let round = 0;

  while (picked.length < maxSamples && totalChars < maxTotalChars) {
    let addedInRound = false;
    for (const key of channelKeys) {
      if (picked.length >= maxSamples || totalChars >= maxTotalChars) break;
      const arr = groups.get(key) || [];
      if (round < arr.length) {
        const candidate = arr[round];
        const cleanText = (options.redactPii ? scrubPii(candidate.text) : candidate.text).slice(
          0,
          1800
        );
        if (totalChars + cleanText.length <= maxTotalChars || picked.length === 0) {
          picked.push({ ...candidate, text: cleanText });
          totalChars += cleanText.length;
          addedInRound = true;
        }
      }
    }
    if (!addedInRound) break;
    round += 1;
  }

  const channelCounts = new Map<string, number>();
  for (const item of picked) {
    channelCounts.set(item.channelTag, (channelCounts.get(item.channelTag) || 0) + 1);
  }
  const channelSummary = Array.from(channelCounts.entries())
    .map(([ch, n]) => `${n} ${ch}`)
    .join(", ");

  const samples = picked.map((item) => `[${item.channelTag.toUpperCase()} · ${item.sourceType}]\n${item.text}`);
  return { samples, channelSummary };
}
