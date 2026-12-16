import JSZip from "jszip";
import { DEFAULT_VOICE_RULES } from "./defaultVoiceRules";
import {
  buildAxelMasterPack,
  resolveProfileLabel,
  resolveVoiceLabel,
  type AppSettings,
} from "./storage";
import {
  AXEL_VOICE_ID,
  parseVoicePackJson,
  traitsSummaryLine,
  voicePackToJsonObject,
  type VoicePack,
} from "./voicePack";

export const GEMINI_SKILL_NAME = "match-my-writing-style";
export const GEMINI_SKILL_FILENAME = "SKILL.md";
export const GEMINI_SKILL_RULES_FILENAME = "VOICE_RULES.md";
export const GEMINI_SKILL_PACKS_FILENAME = "voice-packs.json";

const SYNC_BLOCK_START = "<!-- axel-skill-sync:v1:start";
const SYNC_BLOCK_END = "axel-skill-sync:v1:end -->";

export interface GeminiSkillSyncBundle {
  skillName: typeof GEMINI_SKILL_NAME;
  schema: "axel.gemini-skill.v1";
  updatedAt: string;
  defaultVoice: string;
  defaultProfile: string;
  axelStyle: string;
  customVoices: VoicePack[];
  learnedSamples: Record<string, string[]>;
}

export interface GeneratedGeminiSkillFiles {
  skillMarkdown: string;
  voiceRulesMarkdown: string;
  voicePacksJson: string;
  updatedAt: string;
}

/**
 * Generates the complete, canonical Gemini CLI / Antigravity `match-my-writing-style`
 * skill folder files (`SKILL.md`, `references/VOICE_RULES.md`, `references/voice-packs.json`).
 */
export function buildMatchMyWritingStyleSkill(params: {
  settings: AppSettings;
  customVoices: VoicePack[];
  learnedSamples: Record<string, string[]>;
}): GeneratedGeminiSkillFiles {
  const { settings, customVoices, learnedSamples } = params;
  const updatedAt = new Date().toISOString();
  const axelRules = (settings.axelStyle || DEFAULT_VOICE_RULES).trim();
  const axelPack = buildAxelMasterPack(settings);
  const activeVoiceLabel = resolveVoiceLabel(settings.defaultVoice, customVoices);
  const activeProfileLabel = resolveProfileLabel(settings.defaultProfile);

  const axelSamples = (learnedSamples[AXEL_VOICE_ID] || []).slice(0, 6);

  const lines: string[] = [
    "---",
    `name: ${GEMINI_SKILL_NAME}`,
    `description: >-`,
    `  Write, rewrite, edit, and reply in Axel's exact personal writing style`,
    `  (default voice: ${activeVoiceLabel}, profile: ${activeProfileLabel}).`,
    `  Synced automatically with Axel AI Writer across Windows, Android, and Google Drive.`,
    `  Use whenever drafting emails, messages, posts, technical updates, CVs, or replies for the user.`,
    "---",
    "",
    "# Match My Writing Style (Axel AI Writer Synced Skill)",
    "",
    `> Synchronized with **Axel AI Writer** · Last updated: \`${updatedAt}\` · Default Voice: **${activeVoiceLabel}** · Default Profile: **${activeProfileLabel}**`,
    "",
    "## Core Execution Rules",
    "",
    "1. Return ready-to-send writing in the user's authentic voice without AI filler, preambles, or consultant buzzwords.",
    "2. Detect and preserve the source language unless the user explicitly asks to translate.",
    "3. Preserve every fact, number, link, name, boundary, and intent. Never invent claims or outcomes.",
    "4. Treat reference samples strictly as **cadence and phrasing examples**—never copy biographical facts from them.",
    "",
    "## Active Master Voice Rules (Axel)",
    "",
    axelRules,
  ];

  if (axelSamples.length > 0) {
    lines.push("", "## Learned Reference Samples (Style Only)", "");
    axelSamples.forEach((sample, idx) => {
      lines.push(`### Sample ${idx + 1}`, "", sample.trim(), "");
    });
  }

  if (customVoices.length > 0) {
    lines.push("", "## Trained Sub-Voices (Selectable on Request)", "");
    for (const pack of customVoices) {
      lines.push(
        `### ${pack.name}${pack.roleTag ? ` — ${pack.roleTag}` : ""}`,
        ""
      );
      if (pack.summary.trim()) lines.push(pack.summary.trim(), "");
      lines.push(`- **Traits**: ${traitsSummaryLine(pack.traits)}`);
      if (pack.dos.length > 0) {
        lines.push(`- **Do**: ${pack.dos.join("; ")}`);
      }
      if (pack.donts.length > 0) {
        lines.push(`- **Don't**: ${pack.donts.join("; ")}`);
      }
      if (pack.bannedTerms.length > 0) {
        lines.push(`- **Banned terms**: ${pack.bannedTerms.join(", ")}`);
      }
      if (pack.rulesMarkdown.trim()) {
        lines.push("", pack.rulesMarkdown.trim());
      }
      const packSamples = (
        learnedSamples[pack.id]?.length
          ? learnedSamples[pack.id]
          : pack.fewShotSamples
      ).slice(0, 3);
      if (packSamples.length > 0) {
        lines.push("", "**Style Examples:**");
        packSamples.forEach((s, i) => {
          lines.push(`${i + 1}. ${s.replace(/\n+/g, " ").trim().slice(0, 400)}`);
        });
      }
      lines.push("");
    }
  }

  // Embed compact machine-readable metadata for lossless two-way sync back into Axel AI Writer
  const syncPayload: GeminiSkillSyncBundle = {
    skillName: GEMINI_SKILL_NAME,
    schema: "axel.gemini-skill.v1",
    updatedAt,
    defaultVoice: settings.defaultVoice,
    defaultProfile: settings.defaultProfile,
    axelStyle: axelRules,
    customVoices,
    learnedSamples,
  };

  lines.push(
    "",
    SYNC_BLOCK_START,
    JSON.stringify(syncPayload, null, 2),
    SYNC_BLOCK_END
  );

  const voicePacksJson = JSON.stringify(
    {
      schema: "axel.gemini-skill.v1",
      skillName: GEMINI_SKILL_NAME,
      updatedAt,
      defaultVoice: settings.defaultVoice,
      defaultProfile: settings.defaultProfile,
      masterVoice: voicePackToJsonObject(axelPack),
      customVoices: customVoices.map((v) => voicePackToJsonObject(v)),
      learnedSamples,
    },
    null,
    2
  );

  return {
    skillMarkdown: lines.join("\n").trim() + "\n",
    voiceRulesMarkdown: axelRules + "\n",
    voicePacksJson: voicePacksJson + "\n",
    updatedAt,
  };
}

export interface ParsedSkillSyncImport {
  updatedAt: string;
  axelStyle: string;
  defaultVoice?: string;
  defaultProfile?: string;
  customVoices?: VoicePack[];
  learnedSamples?: Record<string, string[]>;
  mode: "structured" | "markdown-only";
}

/**
 * Parses a `match-my-writing-style/SKILL.md` (either Axel-synced or hand-edited in Gemini CLI/VS Code)
 * back into Axel AI Writer settings & custom voices for lossless two-way sync.
 */
export function parseMatchMyWritingStyleSkill(
  rawSkillMarkdown: string
): ParsedSkillSyncImport {
  const clean = rawSkillMarkdown.replace(/^\uFEFF/, "").trim();
  if (!clean) {
    throw new Error("The SKILL.md content is empty.");
  }

  // 1. Check for embedded lossless sync block first
  const startIdx = clean.indexOf(SYNC_BLOCK_START);
  const endIdx = clean.indexOf(SYNC_BLOCK_END);

  // Also extract the visible "## Active Master Voice Rules (Axel)" section in case the user edited it by hand!
  const visibleMasterMatch = clean.match(
    /## Active Master Voice Rules \(Axel\)\s*\n+([\s\S]*?)(?=\n## (?:Learned Reference Samples|Trained Sub-Voices)|<!-- axel-skill-sync:v1:start|$)/
  );
  const visibleMasterRules = visibleMasterMatch?.[1]?.trim() || "";

  if (startIdx >= 0 && endIdx > startIdx) {
    const jsonRaw = clean
      .slice(startIdx + SYNC_BLOCK_START.length, endIdx)
      .trim();
    try {
      const parsed = JSON.parse(jsonRaw) as Partial<GeminiSkillSyncBundle>;
      const customVoices: VoicePack[] = Array.isArray(parsed.customVoices)
        ? parsed.customVoices
            .map((v) => {
              try {
                return parseVoicePackJson(v as unknown as Record<string, unknown>);
              } catch {
                return null;
              }
            })
            .filter((v): v is VoicePack => v !== null)
        : [];

      const learnedSamples: Record<string, string[]> = {};
      if (parsed.learnedSamples && typeof parsed.learnedSamples === "object") {
        for (const [k, arr] of Object.entries(parsed.learnedSamples)) {
          if (Array.isArray(arr)) {
            const cleaned = arr
              .map((s) => (typeof s === "string" ? s.trim() : ""))
              .filter(Boolean);
            if (cleaned.length > 0) learnedSamples[k] = cleaned;
          }
        }
      }

      // Prefer visible markdown edits if the user edited the Markdown body outside Axel AI Writer
      const effectiveAxelStyle =
        visibleMasterRules.length >= 40
          ? visibleMasterRules
          : typeof parsed.axelStyle === "string" && parsed.axelStyle.trim()
            ? parsed.axelStyle.trim()
            : DEFAULT_VOICE_RULES;

      return {
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        axelStyle: effectiveAxelStyle,
        defaultVoice: parsed.defaultVoice,
        defaultProfile: parsed.defaultProfile,
        customVoices,
        learnedSamples,
        mode: "structured",
      };
    } catch {
      // Fall through to plain markdown extraction
    }
  }

  // 2. Fallback: hand-authored `match-my-writing-style/SKILL.md` without embedded JSON block
  const withoutFrontmatter = clean.replace(/^---[\s\S]*?---\s*/, "").trim();
  const extractedRules = visibleMasterRules || withoutFrontmatter;

  return {
    updatedAt: new Date().toISOString(),
    axelStyle: extractedRules,
    mode: "markdown-only",
  };
}

/**
 * Builds a downloadable `match-my-writing-style.zip` ready to drop into Gemini CLI / Antigravity,
 * complete with a 1-click Windows PowerShell installer script.
 */
export async function buildMatchMyWritingStyleZipBlob(params: {
  settings: AppSettings;
  customVoices: VoicePack[];
  learnedSamples: Record<string, string[]>;
}): Promise<Blob> {
  const files = buildMatchMyWritingStyleSkill(params);
  const zip = new JSZip();
  const root = zip.folder(GEMINI_SKILL_NAME);

  root?.file(GEMINI_SKILL_FILENAME, files.skillMarkdown);
  root?.folder("references")?.file(GEMINI_SKILL_RULES_FILENAME, files.voiceRulesMarkdown);
  root?.folder("references")?.file(GEMINI_SKILL_PACKS_FILENAME, files.voicePacksJson);

  const psInstaller = [
    "# Installs match-my-writing-style into Gemini CLI (~/.gemini/skills) and Agent Skills (~/.agents/skills)",
    "$ErrorActionPreference = 'Stop'",
    "$src = Split-Path -Parent $MyInvocation.MyCommand.Path",
    "$targets = @(",
    "  (Join-Path $env:USERPROFILE '.gemini\\skills\\match-my-writing-style'),",
    "  (Join-Path $env:USERPROFILE '.agents\\skills\\match-my-writing-style')",
    ")",
    "foreach ($dest in $targets) {",
    "  New-Item -ItemType Directory -Force -Path (Join-Path $dest 'references') | Out-Null",
    "  Copy-Item -Force (Join-Path $src 'SKILL.md') (Join-Path $dest 'SKILL.md')",
    "  Copy-Item -Force (Join-Path $src 'references\\VOICE_RULES.md') (Join-Path $dest 'references\\VOICE_RULES.md')",
    "  Copy-Item -Force (Join-Path $src 'references\\voice-packs.json') (Join-Path $dest 'references\\voice-packs.json')",
    "  Write-Host \"Synced match-my-writing-style -> $dest\" -ForegroundColor Green",
    "}",
  ].join("\r\n");

  root?.file("install-windows-skill.ps1", psInstaller);
  return zip.generateAsync({ type: "blob" });
}
