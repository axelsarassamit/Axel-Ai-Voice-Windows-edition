import { DEFAULT_VOICE_RULES } from "./defaultVoiceRules";
import {
  AXEL_VOICE_ID,
  VOICE_PACK_SCHEMA_V1,
  type VoicePack,
} from "./voicePack";

export interface SelectOption {
  id: string;
  title: string;
  subtitle?: string;
}

export const APP_VERSION = "2.2.0";
export const AUTO_MODEL = "auto";

export function isValidModelId(id: unknown): id is string {
  if (typeof id !== "string") return false;
  const trimmed = id.trim();
  return trimmed === AUTO_MODEL || /^gemini-[a-z0-9.-]+$/i.test(trimmed);
}

export const TEXT_MODEL_OPTIONS: SelectOption[] = [
  {
    id: AUTO_MODEL,
    title: "Automatic",
    subtitle: "Best available Gemini model for writing",
  },
  {
    id: "gemini-3.8-flash",
    title: "Gemini 3.8 Flash",
    subtitle: "Latest fast text and multimodal reasoning",
  },
  {
    id: "gemini-3.7-flash",
    title: "Gemini 3.7 Flash",
    subtitle: "Advanced text and vision",
  },
  {
    id: "gemini-3.6-flash",
    title: "Gemini 3.6 Flash",
    subtitle: "Multimodal writing",
  },
  {
    id: "gemini-3.5-flash",
    title: "Gemini 3.5 Flash",
    subtitle: "Stronger structured writing",
  },
  {
    id: "gemini-3.5-flash-lite",
    title: "Gemini 3.5 Flash-Lite",
    subtitle: "Ultra-fast low-latency drafts and quick edits",
  },
  {
    id: "gemini-3.1-flash-lite",
    title: "Gemini 3.1 Flash-Lite",
    subtitle: "Efficient everyday rewrites",
  },
  {
    id: "gemini-3.1-pro-preview",
    title: "Gemini 3.1 Pro Preview",
    subtitle: "Deepest reasoning and nuanced rewrites",
  },
  {
    id: "gemini-3-flash-preview",
    title: "Gemini 3 Flash Preview",
    subtitle: "Preview multimodal Flash",
  },
  {
    id: "gemini-2.5-flash",
    title: "Gemini 2.5 Flash",
    subtitle: "Balanced speed and quality",
  },
  {
    id: "gemini-2.5-flash-lite",
    title: "Gemini 2.5 Flash-Lite",
    subtitle: "Lowest-cost rapid drafts",
  },
  {
    id: "gemini-2.5-pro",
    title: "Gemini 2.5 Pro",
    subtitle: "Complex long-form writing",
  },
  {
    id: "gemini-4-hydrogen",
    title: "Gemini 4 Hydrogen (Web Studio hosted)",
    subtitle: "Default Web Studio server proxy model",
  },
];

export const IMAGE_MODEL_OPTIONS: SelectOption[] = [
  {
    id: AUTO_MODEL,
    title: "Automatic",
    subtitle: "Best available Gemini vision model for screenshots",
  },
  {
    id: "gemini-3.8-flash",
    title: "Gemini 3.8 Flash",
    subtitle: "Latest screenshot reading and reply drafting",
  },
  {
    id: "gemini-3.7-flash",
    title: "Gemini 3.7 Flash",
    subtitle: "Advanced screenshot vision",
  },
  {
    id: "gemini-3.6-flash",
    title: "Gemini 3.6 Flash",
    subtitle: "Multimodal screenshot reading",
  },
  {
    id: "gemini-3.5-flash",
    title: "Gemini 3.5 Flash",
    subtitle: "Stronger vision extraction",
  },
  {
    id: "gemini-3.5-flash-lite",
    title: "Gemini 3.5 Flash-Lite",
    subtitle: "Fast screenshot vision processing",
  },
  {
    id: "gemini-3.1-flash-lite",
    title: "Gemini 3.1 Flash-Lite",
    subtitle: "Efficient vision processing",
  },
  {
    id: "gemini-3.1-pro-preview",
    title: "Gemini 3.1 Pro Preview",
    subtitle: "Complex screenshot threads",
  },
  {
    id: "gemini-3-flash-preview",
    title: "Gemini 3 Flash Preview",
    subtitle: "Preview multimodal vision",
  },
  {
    id: "gemini-2.5-flash",
    title: "Gemini 2.5 Flash",
    subtitle: "Balanced screenshot reading",
  },
  {
    id: "gemini-2.5-flash-lite",
    title: "Gemini 2.5 Flash-Lite",
    subtitle: "Low-cost vision processing",
  },
  {
    id: "gemini-2.5-pro",
    title: "Gemini 2.5 Pro",
    subtitle: "Complex dense screenshots",
  },
  {
    id: "gemini-4-hydrogen",
    title: "Gemini 4 Hydrogen (Web Studio hosted)",
    subtitle: "Default Web Studio server proxy vision model",
  },
];

export const ACTION_OPTIONS: SelectOption[] = [
  { id: "rewrite", title: "Rewrite" },
  { id: "answer", title: "Answer" },
  { id: "shorter", title: "Make shorter" },
  { id: "fix_english", title: "Fix English" },
  { id: "translate", title: "Translate" },
  { id: "custom", title: "Custom" },
];

export const BUILT_IN_VOICES: SelectOption[] = [
  { id: "axel", title: "Axel", subtitle: "Your saved personal master voice" },
  { id: "standard", title: "Standard", subtitle: "Neutral, clear human voice" },
  { id: "gen_x", title: "Gen X", subtitle: "Practical, direct, low on hype" },
  { id: "millennial", title: "Millennial", subtitle: "Conversational, warm, clear" },
  { id: "gen_z", title: "Gen-Z", subtitle: "Current, concise, expressive" },
  { id: "teenager", title: "Teenager", subtitle: "Informal, candid, direct" },
];

export const PROFILE_OPTIONS: SelectOption[] = [
  {
    id: "natural",
    title: "Natural",
    subtitle: "Keep the selected voice natural and believable",
  },
  {
    id: "professional",
    title: "Professional",
    subtitle: "Competent, polished and human",
  },
  {
    id: "polite_firm",
    title: "Polite but firm",
    subtitle: "Calm, respectful, unmistakable boundary",
  },
  {
    id: "comedian",
    title: "Comedian",
    subtitle: "Noticeably witty while preserving facts",
  },
  {
    id: "poetical",
    title: "Poetical",
    subtitle: "Lyrical imagery and rhythm",
  },
  {
    id: "political",
    title: "Political",
    subtitle: "Persuasive public-statement framing",
  },
  {
    id: "romantic",
    title: "Romantic",
    subtitle: "Warm, affectionate and intentional",
  },
  {
    id: "in_love",
    title: "In love",
    subtitle: "Openly loving and sincere",
  },
  {
    id: "hopeless",
    title: "Hopeless",
    subtitle: "Darkly resigned while keeping facts",
  },
];

export const TRANSLATE_LANGUAGES = [
  "English",
  "Swedish",
  "Spanish",
  "German",
  "French",
  "Portuguese",
  "Arabic",
];

export interface AppSettings {
  textModel: string;
  screenshotModel: string;
  defaultVoice: string;
  defaultProfile: string;
  rememberLastStyle: boolean;
  lastVoice: string;
  lastProfile: string;
  axelStyle: string;
  autoGenerateOnSelection?: boolean;
}

export interface DailyUsage {
  day: string;
  requests: number;
  inputChars: number;
  outputChars: number;
  promptTokens: number;
  outputTokens: number;
  thinkingTokens: number;
}

const KEYS = {
  SETTINGS: "axel_ai_writer_settings_v2",
  CUSTOM_VOICES: "axel_ai_writer_custom_voices_v1",
  LEARNED_SAMPLES: "axel_ai_writer_learned_samples_v1",
  LAST_DRIVE_SYNC: "axel_ai_writer_last_drive_sync_v1",
  DAILY_USAGE: "axel_ai_writer_daily_usage_v1",
};

const MAX_SAMPLES_PER_VOICE = 8;

const DEFAULT_SETTINGS: AppSettings = {
  textModel: AUTO_MODEL,
  screenshotModel: AUTO_MODEL,
  defaultVoice: AXEL_VOICE_ID,
  defaultProfile: "natural",
  rememberLastStyle: true,
  lastVoice: AXEL_VOICE_ID,
  lastProfile: "natural",
  axelStyle: DEFAULT_VOICE_RULES,
  autoGenerateOnSelection: true,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(KEYS.SETTINGS);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const validText = isValidModelId(parsed.textModel)
      ? parsed.textModel.trim()
      : AUTO_MODEL;
    const validImage = isValidModelId(parsed.screenshotModel)
      ? parsed.screenshotModel.trim()
      : AUTO_MODEL;
    return {
      textModel: validText,
      screenshotModel: validImage,
      defaultVoice: parsed.defaultVoice || AXEL_VOICE_ID,
      defaultProfile: parsed.defaultProfile || "natural",
      rememberLastStyle:
        typeof parsed.rememberLastStyle === "boolean"
          ? parsed.rememberLastStyle
          : true,
      lastVoice: parsed.lastVoice || parsed.defaultVoice || AXEL_VOICE_ID,
      lastProfile: parsed.lastProfile || parsed.defaultProfile || "natural",
      axelStyle:
        typeof parsed.axelStyle === "string" && parsed.axelStyle.trim()
          ? parsed.axelStyle
          : DEFAULT_VOICE_RULES,
      autoGenerateOnSelection:
        typeof parsed.autoGenerateOnSelection === "boolean"
          ? parsed.autoGenerateOnSelection
          : true,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(next: AppSettings): void {
  localStorage.setItem(KEYS.SETTINGS, JSON.stringify(next));
}

export function getLastDriveSyncAt(): string | null {
  try {
    const val = localStorage.getItem(KEYS.LAST_DRIVE_SYNC);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function setLastDriveSyncAt(iso: string | null): void {
  try {
    if (!iso) {
      localStorage.removeItem(KEYS.LAST_DRIVE_SYNC);
    } else {
      localStorage.setItem(KEYS.LAST_DRIVE_SYNC, iso);
    }
  } catch {
    // Non-fatal
  }
}

function todayIsoDay(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function loadDailyUsage(): DailyUsage {
  const today = todayIsoDay();
  const empty: DailyUsage = {
    day: today,
    requests: 0,
    inputChars: 0,
    outputChars: 0,
    promptTokens: 0,
    outputTokens: 0,
    thinkingTokens: 0,
  };
  try {
    const raw = localStorage.getItem(KEYS.DAILY_USAGE);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<DailyUsage>;
    if (parsed.day !== today) {
      localStorage.setItem(KEYS.DAILY_USAGE, JSON.stringify(empty));
      return empty;
    }
    return {
      day: today,
      requests: Math.max(0, Number(parsed.requests) || 0),
      inputChars: Math.max(0, Number(parsed.inputChars) || 0),
      outputChars: Math.max(0, Number(parsed.outputChars) || 0),
      promptTokens: Math.max(0, Number(parsed.promptTokens) || 0),
      outputTokens: Math.max(0, Number(parsed.outputTokens) || 0),
      thinkingTokens: Math.max(0, Number(parsed.thinkingTokens) || 0),
    };
  } catch {
    return empty;
  }
}

export function recordDailyUsage(delta: {
  inputChars: number;
  outputChars: number;
  promptTokens?: number;
  outputTokens?: number;
  thinkingTokens?: number;
}): DailyUsage {
  const current = loadDailyUsage();
  const updated: DailyUsage = {
    day: current.day,
    requests: current.requests + 1,
    inputChars: current.inputChars + Math.max(0, delta.inputChars),
    outputChars: current.outputChars + Math.max(0, delta.outputChars),
    promptTokens: current.promptTokens + Math.max(0, delta.promptTokens || 0),
    outputTokens: current.outputTokens + Math.max(0, delta.outputTokens || 0),
    thinkingTokens: current.thinkingTokens + Math.max(0, delta.thinkingTokens || 0),
  };
  try {
    localStorage.setItem(KEYS.DAILY_USAGE, JSON.stringify(updated));
  } catch {
    // Non-fatal
  }
  return updated;
}

export function recordLastStyle(voiceId: string, profileId: string): AppSettings {
  const current = loadSettings();
  const updated: AppSettings = {
    ...current,
    lastVoice: voiceId,
    lastProfile: profileId,
  };
  saveSettings(updated);
  return updated;
}

export function loadCustomVoices(): VoicePack[] {
  try {
    const raw = localStorage.getItem(KEYS.CUSTOM_VOICES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VoicePack[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomVoice(pack: VoicePack): VoicePack[] {
  const existing = loadCustomVoices();
  const updatedPack: VoicePack = {
    ...pack,
    schema: VOICE_PACK_SCHEMA_V1,
    updatedAt: new Date().toISOString(),
  };
  const idx = existing.findIndex((v) => v.id === pack.id);
  const next =
    idx >= 0
      ? existing.map((v, i) => (i === idx ? updatedPack : v))
      : [updatedPack, ...existing];
  localStorage.setItem(KEYS.CUSTOM_VOICES, JSON.stringify(next));
  return next;
}

export function deleteCustomVoice(id: string): VoicePack[] {
  const next = loadCustomVoices().filter((v) => v.id !== id);
  localStorage.setItem(KEYS.CUSTOM_VOICES, JSON.stringify(next));
  return next;
}

export function loadLearnedSamplesMap(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(KEYS.LEARNED_SAMPLES);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, string[]>)
      : {};
  } catch {
    return {};
  }
}

export function getLearnedSamples(voiceId: string): string[] {
  return loadLearnedSamplesMap()[voiceId] || [];
}

export function appendLearnedSample(voiceId: string, sampleText: string): void {
  const clean = sampleText.trim().slice(0, 1200);
  if (!clean) return;
  const map = loadLearnedSamplesMap();
  const existing = map[voiceId] || [];
  const nextList = existing.includes(clean)
    ? existing
    : [clean, ...existing].slice(0, MAX_SAMPLES_PER_VOICE);
  map[voiceId] = nextList;
  localStorage.setItem(KEYS.LEARNED_SAMPLES, JSON.stringify(map));

  const custom = loadCustomVoices().find((v) => v.id === voiceId);
  if (custom) {
    const merged = Array.from(new Set([clean, ...custom.fewShotSamples])).slice(0, 5);
    saveCustomVoice({ ...custom, fewShotSamples: merged });
  }
}

export function replaceLocalStateFromDrive(
  settings: AppSettings,
  customVoices: VoicePack[],
  learnedSamples: Record<string, string[]>
): void {
  saveSettings(settings);
  localStorage.setItem(KEYS.CUSTOM_VOICES, JSON.stringify(customVoices));
  localStorage.setItem(KEYS.LEARNED_SAMPLES, JSON.stringify(learnedSamples));
}

export function buildAxelMasterPack(settings: AppSettings): VoicePack {
  return {
    schema: VOICE_PACK_SCHEMA_V1,
    id: AXEL_VOICE_ID,
    name: "Axel",
    roleTag: "Master Personal Voice",
    version: 1,
    updatedAt: new Date().toISOString(),
    summary:
      "Direct, confident, concise human voice built for plain-language clarity without AI or consultant filler.",
    traits: { directness: 5, brevity: 4, warmth: 3, formality: 2 },
    dos: [
      "Use short sentences and one idea at a time",
      "Use plain accurate verbs (built, fixed, ran, led)",
      "State facts directly and stop",
      "Preserve original meaning, firmness, and intent",
    ],
    donts: [
      "Avoid consultant verbs (leveraged, spearheaded, orchestrated)",
      "Never add fake enthusiasm, hedging, or long preambles",
      "Do not invent facts, numbers, or outcomes",
    ],
    bannedTerms: ["em dashes (—)", "delve", "leverage", "spearhead", "orchestrate"],
    rulesMarkdown: settings.axelStyle || DEFAULT_VOICE_RULES,
    fewShotSamples: getLearnedSamples(AXEL_VOICE_ID),
  };
}

export function buildAllVoiceOptions(customVoices: VoicePack[]): SelectOption[] {
  const customOpts: SelectOption[] = customVoices.map((pack) => ({
    id: pack.id,
    title: `${pack.name} (Trained)`,
    subtitle: pack.roleTag || pack.summary.slice(0, 56),
  }));
  return [BUILT_IN_VOICES[0], ...customOpts, ...BUILT_IN_VOICES.slice(1)];
}

export function resolveVoiceLabel(id: string, customVoices: VoicePack[]): string {
  const custom = customVoices.find((v) => v.id === id);
  if (custom) return custom.name;
  return BUILT_IN_VOICES.find((v) => v.id === id)?.title || "Axel";
}

export function resolveProfileLabel(id: string): string {
  return PROFILE_OPTIONS.find((p) => p.id === id)?.title || "Natural";
}
