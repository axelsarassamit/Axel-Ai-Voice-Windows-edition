import { getDesktopBridge } from "./desktopBridge";
import type { VoicePack, VoiceTraits } from "./voicePack";

export interface LoadedImage {
  dataUrl: string;
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
}

export interface StreamWriterParams {
  text: string;
  action: string;
  voice: string;
  profile: string;
  customInstruction: string;
  axelStyle: string;
  customVoicePack?: VoicePack | null;
  model: string;
  imageBase64?: string;
  imageMimeType?: string;
  signal?: AbortSignal;
  onPartialText: (text: string) => void;
}

export interface StreamWriterResult {
  text: string;
  model: string;
  incomplete?: boolean;
  usage?: {
    promptTokens: number;
    outputTokens: number;
    thinkingTokens: number;
  };
}

export async function streamWriter(
  params: StreamWriterParams
): Promise<StreamWriterResult> {
  // Desktop mode: execute Gemini directly from Electron main process using DPAPI-encrypted personal key
  const desktop = getDesktopBridge();
  if (desktop) {
    const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    return new Promise<StreamWriterResult>((resolve, reject) => {
      let settled = false;
      let latestText = "";

      const cleanup = () => {
        unsubscribe();
        params.signal?.removeEventListener("abort", onAbort);
      };

      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        void desktop.cancelWriterStream(requestId);
        reject(new DOMException("Aborted", "AbortError"));
      };

      if (params.signal?.aborted) {
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }
      params.signal?.addEventListener("abort", onAbort, { once: true });

      const unsubscribe = desktop.onWriterStreamEvent((evt) => {
        if (evt.requestId !== requestId || settled) return;
        if (evt.type === "chunk" && typeof evt.text === "string") {
          latestText = evt.text;
          params.onPartialText(evt.text);
        } else if (evt.type === "done") {
          settled = true;
          cleanup();
          const finalText = (evt.text || latestText).trim();
          if (finalText) params.onPartialText(finalText);
          resolve({
            text: finalText,
            model: evt.model || params.model,
            incomplete: evt.incomplete,
            usage: evt.usage,
          });
        } else if (evt.type === "error") {
          settled = true;
          cleanup();
          reject(new Error(evt.error || "Gemini request failed."));
        }
      });

      desktop
        .startWriterStream({
          requestId,
          text: params.text,
          action: params.action,
          voice: params.voice,
          profile: params.profile,
          customInstruction: params.customInstruction,
          axelStyle: params.axelStyle,
          customVoicePack: params.customVoicePack || null,
          model: params.model,
          imageBase64: params.imageBase64,
          imageMimeType: params.imageMimeType,
        })
        .catch((err) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err instanceof Error ? err : new Error(String(err)));
        });
    });
  }

  // Web preview mode: stream through server-side Express proxy
  const response = await fetch("/api/writer/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: params.text,
      action: params.action,
      voice: params.voice,
      profile: params.profile,
      customInstruction: params.customInstruction,
      axelStyle: params.axelStyle,
      customVoicePack: params.customVoicePack || null,
      model: params.model,
      imageBase64: params.imageBase64,
      imageMimeType: params.imageMimeType,
    }),
    signal: params.signal,
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => "");
    throw new Error(errText || `Request failed (${response.status})`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalText = "";
  let finalModel = params.model;
  let finalIncomplete = false;
  let finalUsage: StreamWriterResult["usage"];

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const events = buffer.split("\n\n");
    buffer = events.pop() || "";

    for (const block of events) {
      const dataLines = block
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim());
      if (dataLines.length === 0) continue;
      const payloadRaw = dataLines.join("\n");
      if (!payloadRaw || payloadRaw === "[DONE]") continue;

      let evt: {
        type?: string;
        text?: string;
        model?: string;
        incomplete?: boolean;
        usage?: StreamWriterResult["usage"];
        error?: string;
      };
      try {
        evt = JSON.parse(payloadRaw);
      } catch {
        continue;
      }

      if (evt.type === "chunk" && typeof evt.text === "string") {
        finalText = evt.text;
        params.onPartialText(evt.text);
      } else if (evt.type === "done") {
        finalText = evt.text || finalText;
        finalModel = evt.model || finalModel;
        finalIncomplete = Boolean(evt.incomplete);
        finalUsage = evt.usage;
        if (finalText) params.onPartialText(finalText);
      } else if (evt.type === "error") {
        throw new Error(evt.error || "Gemini generation failed.");
      }
    }
  }

  if (!finalText.trim()) {
    throw new Error("Gemini returned no text.");
  }

  return {
    text: finalText.trim(),
    model: finalModel,
    incomplete: finalIncomplete,
    usage: finalUsage,
  };
}

export interface TrainVoiceParams {
  voiceName: string;
  roleTag: string;
  traits: VoiceTraits;
  bannedTerms: string[];
  samples: string[];
  channelSummary?: string;
  existingPack?: VoicePack | null;
  refinementFeedback?: string;
  model: string;
  signal?: AbortSignal;
}

export async function trainVoiceApi(
  params: TrainVoiceParams
): Promise<{ pack: VoicePack; model: string }> {
  const desktop = getDesktopBridge();
  if (desktop) {
    return desktop.trainVoiceDirect({
      voiceName: params.voiceName,
      roleTag: params.roleTag,
      traits: params.traits,
      bannedTerms: params.bannedTerms,
      samples: params.samples,
      channelSummary: params.channelSummary,
      existingPack: params.existingPack || null,
      refinementFeedback: params.refinementFeedback || "",
      model: params.model,
    });
  }

  const response = await fetch("/api/voice/train", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      voiceName: params.voiceName,
      roleTag: params.roleTag,
      traits: params.traits,
      bannedTerms: params.bannedTerms,
      samples: params.samples,
      channelSummary: params.channelSummary || "",
      existingPack: params.existingPack || null,
      refinementFeedback: params.refinementFeedback || "",
      model: params.model,
    }),
    signal: params.signal,
  });

  const data = (await response.json().catch(() => ({}))) as {
    pack?: VoicePack;
    model?: string;
    error?: string;
  };
  if (!response.ok || !data.pack) {
    throw new Error(data.error || `Training failed (${response.status})`);
  }
  return { pack: data.pack, model: data.model || params.model };
}

export async function extractScreenshotVoiceSamples(params: {
  imageBase64: string;
  imageMimeType: string;
  senderHint?: string;
  model: string;
}): Promise<{ samples: string[]; model: string }> {
  const desktop = getDesktopBridge();
  if (desktop) {
    return desktop.extractImageSamplesDirect(params);
  }

  const response = await fetch("/api/voice/extract-image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });

  const data = (await response.json().catch(() => ({}))) as {
    samples?: string[];
    model?: string;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `Screenshot extraction failed (${response.status})`);
  }
  return { samples: data.samples || [], model: data.model || params.model };
}

export async function fetchLicensingDocs(): Promise<{
  eula: string;
  notices: string;
}> {
  const desktop = getDesktopBridge();
  if (desktop) {
    return desktop.getLicensingDocs();
  }
  const response = await fetch("/api/licensing");
  if (!response.ok) {
    return { eula: "See EULA.md in the repository.", notices: "" };
  }
  return (await response.json()) as { eula: string; notices: string };
}

export async function optimizeScreenshotFile(file: File): Promise<LoadedImage> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file.");
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image."));
      el.src = bitmapUrl;
    });

    const maxDim = 1600;
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > maxDim || height > maxDim) {
      const scale = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable.");
    ctx.drawImage(img, 0, 0, width, height);

    const mimeType = "image/jpeg";
    const dataUrl = canvas.toDataURL(mimeType, 0.86);
    const base64 = dataUrl.split(",")[1] || "";
    const sizeBytes = Math.round((base64.length * 3) / 4);

    return {
      dataUrl,
      base64,
      mimeType,
      width,
      height,
      sizeBytes,
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = "text/plain;charset=utf-8"
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
