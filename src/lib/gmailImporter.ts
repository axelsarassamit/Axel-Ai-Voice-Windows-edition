import {
  cleanEmailBody,
  countWords,
  type CorpusExcerpt,
  type ParsedCorpusResult,
} from "./corpusImporter";
import { DriveAuthError } from "./driveSync";

interface GmailMessageListResponse {
  messages?: Array<{ id: string; threadId: string }>;
}

interface GmailPayloadPart {
  mimeType?: string;
  body?: { data?: string; size?: number };
  parts?: GmailPayloadPart[];
}

interface GmailMessageResponse {
  id: string;
  internalDate?: string;
  payload?: {
    headers?: Array<{ name: string; value: string }>;
    mimeType?: string;
    body?: { data?: string };
    parts?: GmailPayloadPart[];
  };
}

function decodeBase64UrlUtf8(data: string): string {
  try {
    const base64 = data.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  } catch {
    return "";
  }
}

function extractBodyFromPayload(
  payload?: GmailMessageResponse["payload"]
): string {
  if (!payload) return "";

  const walk = (
    part: GmailPayloadPart | undefined,
    targetMime: string
  ): string | null => {
    if (!part) return null;
    if (part.mimeType === targetMime && part.body?.data) {
      return decodeBase64UrlUtf8(part.body.data);
    }
    if (part.parts) {
      for (const child of part.parts) {
        const found = walk(child, targetMime);
        if (found) return found;
      }
    }
    return null;
  };

  const plain = walk(payload, "text/plain");
  if (plain) return plain;

  const html = walk(payload, "text/html");
  if (html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc
      .querySelectorAll("script, style, blockquote, .gmail_quote, .gmail_signature")
      .forEach((el) => el.remove());
    return (doc.body?.textContent || "").trim();
  }

  if (payload.body?.data) {
    return decodeBase64UrlUtf8(payload.body.data);
  }

  return "";
}

async function gmailFetch(url: string, accessToken: string): Promise<Response> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) {
    throw new DriveAuthError(
      "Your Google session expired. Sign in again to import Sent emails from Gmail."
    );
  }
  if (res.status === 403) {
    throw new Error(
      "Gmail read permission is not active on this session yet. Sign out and sign back in with Google to grant read-only Gmail access."
    );
  }
  if (!res.ok) {
    throw new Error(`Gmail API request failed (${res.status})`);
  }
  return res;
}

/**
 * Fetches the user's own SENT emails via Gmail API (read-only), strips quoted replies and signatures,
 * and returns clean personal writing excerpts for Voice Studio curation.
 */
export async function fetchGmailSentExcerpts(
  accessToken: string,
  options?: {
    maxEmails?: number;
    query?: string;
    onProgress?: (loaded: number, total: number) => void;
  }
): Promise<ParsedCorpusResult> {
  const maxEmails = Math.min(Math.max(options?.maxEmails ?? 25, 5), 50);
  const query = options?.query?.trim()
    ? `in:sent ${options.query.trim()}`
    : "in:sent -in:chats -has:nouserlabels";

  const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?labelIds=SENT&maxResults=${maxEmails}&q=${encodeURIComponent(
    query
  )}`;

  const listRes = await gmailFetch(listUrl, accessToken);
  const listData = (await listRes.json()) as GmailMessageListResponse;
  const ids = (listData.messages || []).map((m) => m.id);

  if (ids.length === 0) {
    return {
      excerpts: [],
      participants: [],
      warnings: ["No matching Sent emails were found in your Gmail account."],
      sourceSummary: "0 Gmail Sent messages",
    };
  }

  const excerpts: CorpusExcerpt[] = [];
  const batchSize = 5;

  for (let i = 0; i < ids.length; i += batchSize) {
    const batch = ids.slice(i, i + batchSize);
    const results = await Promise.all(
      batch.map(async (id) => {
        try {
          const msgRes = await gmailFetch(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
              id
            )}?format=full`,
            accessToken
          );
          return (await msgRes.json()) as GmailMessageResponse;
        } catch {
          return null;
        }
      })
    );

    for (const msg of results) {
      if (!msg?.payload) continue;
      const headers = msg.payload.headers || [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ||
        "";

      const subject = getHeader("Subject") || "Sent Email";
      const from = getHeader("From") || "You (Gmail Sent)";
      const rawBody = extractBodyFromPayload(msg.payload);
      const cleaned = cleanEmailBody(rawBody);
      const words = countWords(cleaned);
      if (words < 8) continue;

      const timestamp = msg.internalDate
        ? new Date(Number(msg.internalDate)).toISOString().slice(0, 10)
        : undefined;

      excerpts.push({
        id: `gmail_${msg.id}`,
        sourceType: "gmail",
        sourceLabel: `Gmail Sent · ${subject.slice(0, 52)}`,
        author: from.replace(/<[^>]+>/g, "").replace(/"/g, "").trim() || "You",
        channelTag: "email",
        text: cleaned.slice(0, 2000),
        wordCount: words,
        selected: true,
        timestamp,
      });
    }

    options?.onProgress?.(Math.min(i + batch.length, ids.length), ids.length);
  }

  return {
    excerpts,
    participants: excerpts.length
      ? [{ name: excerpts[0].author, count: excerpts.length }]
      : [],
    warnings:
      excerpts.length === 0
        ? [
            "Sent emails were fetched, but none contained enough non-quoted personal prose.",
          ]
        : [],
    sourceSummary: `${excerpts.length} Gmail Sent email(s) imported`,
  };
}
