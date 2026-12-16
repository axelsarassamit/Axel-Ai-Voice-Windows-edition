export const VOICE_PACK_SCHEMA_V1 = "axel.voice-pack.v1";
export const AXEL_VOICE_ID = "axel";

export interface VoiceTraits {
  directness: number;
  brevity: number;
  warmth: number;
  formality: number;
}

export interface VoicePack {
  schema?: string;
  id: string;
  name: string;
  roleTag: string;
  version: number;
  updatedAt: string;
  summary: string;
  traits: VoiceTraits;
  dos: string[];
  donts: string[];
  bannedTerms: string[];
  rulesMarkdown: string;
  fewShotSamples: string[];
}

export const DEFAULT_TRAITS: VoiceTraits = {
  directness: 4,
  brevity: 4,
  warmth: 3,
  formality: 2,
};

export function clampTrait(value: number, fallback: number): number {
  const n = Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(5, Math.max(1, n));
}

export function clampTraits(traits?: Partial<VoiceTraits> | null): VoiceTraits {
  return {
    directness: clampTrait(traits?.directness ?? DEFAULT_TRAITS.directness, 4),
    brevity: clampTrait(traits?.brevity ?? DEFAULT_TRAITS.brevity, 4),
    warmth: clampTrait(traits?.warmth ?? DEFAULT_TRAITS.warmth, 3),
    formality: clampTrait(traits?.formality ?? DEFAULT_TRAITS.formality, 2),
  };
}

export function traitsSummaryLine(traits: VoiceTraits): string {
  const t = clampTraits(traits);
  return `Directness ${t.directness}/5 · Brevity ${t.brevity}/5 · Warmth ${t.warmth}/5 · Formality ${t.formality}/5`;
}

export function slugify(input: string): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "custom-voice";
}

export function newVoiceId(name: string): string {
  return `voice_${slugify(name)}_${Date.now() % 100000}`;
}

export function stripCodeFence(raw: string): string {
  const trimmed = raw.trim().replace(/^\uFEFF/, "");
  if (!trimmed.startsWith("```")) return trimmed;
  const firstNewline = trimmed.indexOf("\n");
  const withoutOpening =
    firstNewline >= 0 ? trimmed.slice(firstNewline + 1) : trimmed.slice(3);
  const closingIdx = withoutOpening.lastIndexOf("```");
  return (closingIdx >= 0 ? withoutOpening.slice(0, closingIdx) : withoutOpening).trim();
}

function normalizeStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((item) => item.length > 0);
}

export function voicePackToJsonObject(pack: VoicePack): Record<string, unknown> {
  return {
    schema: VOICE_PACK_SCHEMA_V1,
    id: pack.id,
    name: pack.name,
    roleTag: pack.roleTag,
    version: Math.max(1, pack.version || 1),
    updatedAt: pack.updatedAt || new Date().toISOString(),
    summary: pack.summary,
    traits: clampTraits(pack.traits),
    dos: pack.dos,
    donts: pack.donts,
    bannedTerms: pack.bannedTerms,
    rulesMarkdown: pack.rulesMarkdown,
    fewShotSamples: pack.fewShotSamples,
  };
}

export function voicePackToJsonString(pack: VoicePack): string {
  return JSON.stringify(voicePackToJsonObject(pack), null, 2);
}

export function voicePackToRulesMarkdown(pack: VoicePack): string {
  const lines: string[] = [];
  lines.push(`# ${pack.name} Voice Rules`);
  if (pack.roleTag.trim()) lines.push(`\n**Context:** ${pack.roleTag.trim()}`);
  if (pack.summary.trim()) lines.push(`\n${pack.summary.trim()}`);
  lines.push(`\n## Trait Profile\n`);
  lines.push(`- ${traitsSummaryLine(pack.traits)}`);

  if (pack.dos.length > 0) {
    lines.push(`\n## Do\n`);
    pack.dos.forEach((d) => lines.push(`- ${d}`));
  }
  if (pack.donts.length > 0) {
    lines.push(`\n## Don't\n`);
    pack.donts.forEach((d) => lines.push(`- ${d}`));
  }
  if (pack.bannedTerms.length > 0) {
    lines.push(`\n## Banned Terms & Punctuation\n`);
    lines.push(pack.bannedTerms.join(", "));
  }
  if (pack.rulesMarkdown.trim()) {
    lines.push(`\n## Detailed Voice Rules\n`);
    lines.push(pack.rulesMarkdown.trim());
  }
  if (pack.fewShotSamples.length > 0) {
    lines.push(`\n## Reference Writing Samples (Style Only)\n`);
    pack.fewShotSamples.slice(0, 5).forEach((sample, idx) => {
      lines.push(`### Sample ${idx + 1}\n`);
      lines.push(sample.trim());
      lines.push("");
    });
  }
  return lines.join("\n").trim();
}

export function voicePackToSkillMarkdown(pack: VoicePack): string {
  const slug = slugify(pack.name);
  const descSummary = (pack.summary || pack.roleTag || "personal writing style")
    .replace(/"/g, "'")
    .replace(/\n/g, " ")
    .slice(0, 180);

  return [
    "---",
    `name: voice-${slug}`,
    `description: Write, rewrite, and reply in ${pack.name}'s personal writing voice (${descSummary}).`,
    "---",
    "",
    `# ${pack.name} Writing Voice Plugin Skill`,
    "",
    `Apply these rules whenever drafting, rewriting, or replying in **${pack.name}**'s voice.`,
    "",
    voicePackToRulesMarkdown(pack),
    "",
    "## Strict Guardrails",
    "- Never copy facts, entities, or numbers from the reference samples; match only cadence, phrasing, and structure.",
    "- Preserve the user's source facts, language, and intent.",
  ]
    .join("\n")
    .trim();
}

export function voicePackToSystemInstruction(pack: VoicePack): string {
  const lines: string[] = [];
  lines.push(
    `Write in ${pack.name}'s personal voice${pack.roleTag.trim() ? ` (${pack.roleTag.trim()})` : ""}.`
  );
  if (pack.summary.trim()) lines.push(`Voice summary: ${pack.summary.trim()}`);
  lines.push(`Tone dials: ${traitsSummaryLine(pack.traits)}.`);
  if (pack.dos.length > 0) lines.push(`Do: ${pack.dos.join("; ")}.`);
  if (pack.donts.length > 0) lines.push(`Don't: ${pack.donts.join("; ")}.`);
  if (pack.bannedTerms.length > 0) {
    lines.push(
      `Never use these banned terms or punctuation: ${pack.bannedTerms.join(", ")}.`
    );
  }
  if (pack.rulesMarkdown.trim()) {
    lines.push("Detailed rules:");
    lines.push(pack.rulesMarkdown.trim());
  }
  if (pack.fewShotSamples.length > 0) {
    lines.push(
      "Style-only writing samples (imitate rhythm, vocabulary, and structure ONLY; never copy facts from these samples):"
    );
    pack.fewShotSamples.slice(0, 4).forEach((sample, idx) => {
      lines.push(`[Sample ${idx + 1}] ${sample.trim().slice(0, 600)}`);
    });
  }
  return lines.join("\n").trim();
}

export function parseVoicePackJson(rawObj: Record<string, unknown>): VoicePack {
  const name = typeof rawObj.name === "string" ? rawObj.name.trim() : "";
  const rulesRaw =
    typeof rawObj.rulesMarkdown === "string"
      ? rawObj.rulesMarkdown.trim()
      : typeof rawObj.rules_markdown === "string"
        ? rawObj.rules_markdown.trim()
        : "";

  if (!name && !rulesRaw) {
    throw new Error("Voice pack must define a name or rulesMarkdown.");
  }

  const resolvedName = name || "Imported Voice";
  const resolvedId =
    typeof rawObj.id === "string" && rawObj.id.trim()
      ? rawObj.id.trim()
      : newVoiceId(resolvedName);

  const traitsObj =
    rawObj.traits && typeof rawObj.traits === "object"
      ? (rawObj.traits as Partial<VoiceTraits>)
      : undefined;

  return {
    schema: VOICE_PACK_SCHEMA_V1,
    id: resolvedId,
    name: resolvedName,
    roleTag:
      typeof rawObj.roleTag === "string"
        ? rawObj.roleTag.trim()
        : typeof rawObj.role_tag === "string"
          ? rawObj.role_tag.trim()
          : "",
    version: Math.max(1, Number(rawObj.version) || 1),
    updatedAt:
      typeof rawObj.updatedAt === "string" && rawObj.updatedAt.trim()
        ? rawObj.updatedAt.trim()
        : new Date().toISOString(),
    summary: typeof rawObj.summary === "string" ? rawObj.summary.trim() : "",
    traits: clampTraits(traitsObj),
    dos: normalizeStringArray(rawObj.dos),
    donts: normalizeStringArray(rawObj.donts),
    bannedTerms: normalizeStringArray(rawObj.bannedTerms ?? rawObj.banned_terms),
    rulesMarkdown: rulesRaw,
    fewShotSamples: normalizeStringArray(
      rawObj.fewShotSamples ?? rawObj.few_shot_samples
    ),
  };
}

export function parseVoicePackImport(
  raw: string,
  fallbackName = "Imported Voice"
): VoicePack {
  const stripped = stripCodeFence(raw);
  if (!stripped) throw new Error("Nothing to import.");

  if (stripped.startsWith("{")) {
    try {
      const parsed = JSON.parse(stripped) as Record<string, unknown>;
      return parseVoicePackJson(parsed);
    } catch {
      // Fall through to markdown parser if JSON fails
    }
  }

  const headingLine = stripped
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.startsWith("# "));

  const heading = headingLine
    ? headingLine
        .replace(/^#\s+/, "")
        .replace(/\s*Voice Rules$/i, "")
        .trim() || fallbackName
    : fallbackName;

  return {
    schema: VOICE_PACK_SCHEMA_V1,
    id: newVoiceId(heading),
    name: heading,
    roleTag: "",
    version: 1,
    updatedAt: new Date().toISOString(),
    summary: "",
    traits: { ...DEFAULT_TRAITS },
    dos: [],
    donts: [],
    bannedTerms: [],
    rulesMarkdown: stripped,
    fewShotSamples: [],
  };
}

export function wordCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}
