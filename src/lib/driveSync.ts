import { DEFAULT_VOICE_RULES } from "./defaultVoiceRules";
import {
  AUTO_MODEL,
  isValidModelId,
  type AppSettings,
} from "./storage";
import { AXEL_VOICE_ID, parseVoicePackJson, type VoicePack } from "./voicePack";

export const DRIVE_SYNC_SCHEMA_V1 = "axel.drive-sync.v1";
export const DRIVE_FOLDER_NAME = "Axel AI Writer";
export const DRIVE_SETTINGS_FILENAME = "axel-ai-writer-settings.json";

export interface DriveSyncBundle {
  schema: string;
  updatedAt: string;
  updatedBy: "windows-web" | "windows-desktop" | "android" | string;
  settings: AppSettings;
  customVoices: VoicePack[];
  learnedSamples: Record<string, string[]>;
}

export interface DriveSyncState {
  exists: boolean;
  folderId: string | null;
  fileId: string | null;
  fileName: string;
  modifiedTime: string | null;
  bundle: DriveSyncBundle | null;
}

export class DriveAuthError extends Error {
  constructor(message = "Your Google Drive session expired. Please sign in again.") {
    super(message);
    this.name = "DriveAuthError";
  }
}

async function driveFetch(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<Response> {
  const headers = new Headers(init?.headers || {});
  headers.set("Authorization", `Bearer ${accessToken}`);

  const response = await fetch(url, { ...init, headers });
  if (response.status === 401) {
    throw new DriveAuthError();
  }
  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    let message = `Google Drive request failed (${response.status})`;
    try {
      const parsed = JSON.parse(errText) as { error?: { message?: string } };
      if (parsed?.error?.message) message = parsed.error.message;
    } catch {
      if (errText.trim()) message = errText.slice(0, 180);
    }
    throw new Error(message);
  }
  return response;
}

async function findFolder(accessToken: string): Promise<string | null> {
  const q = `name='${DRIVE_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    q
  )}&fields=files(id,name)&spaces=drive&pageSize=5`;
  const res = await driveFetch(url, accessToken);
  const data = (await res.json()) as { files?: Array<{ id: string; name: string }> };
  return data.files?.[0]?.id || null;
}

async function createFolder(accessToken: string): Promise<string> {
  const res = await driveFetch(
    "https://www.googleapis.com/drive/v3/files?fields=id",
    accessToken,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: DRIVE_FOLDER_NAME,
        mimeType: "application/vnd.google-apps.folder",
      }),
    }
  );
  const data = (await res.json()) as { id: string };
  return data.id;
}

async function findSettingsFile(
  accessToken: string,
  folderId: string | null
): Promise<{ id: string; name: string; modifiedTime: string | null } | null> {
  const parentClause = folderId ? ` and '${folderId}' in parents` : "";
  const q = `name='${DRIVE_SETTINGS_FILENAME}'${parentClause} and trashed=false`;
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    q
  )}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&spaces=drive&pageSize=5`;
  const res = await driveFetch(url, accessToken);
  const data = (await res.json()) as {
    files?: Array<{ id: string; name: string; modifiedTime?: string }>;
  };
  const file = data.files?.[0];
  if (!file) return null;
  return {
    id: file.id,
    name: file.name,
    modifiedTime: file.modifiedTime || null,
  };
}

export function normalizeDriveBundle(raw: unknown): DriveSyncBundle {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rawSettings = (
    obj.settings && typeof obj.settings === "object" ? obj.settings : {}
  ) as Partial<AppSettings>;

  const validTextModel = isValidModelId(rawSettings.textModel)
    ? rawSettings.textModel.trim()
    : AUTO_MODEL;
  const validImageModel = isValidModelId(rawSettings.screenshotModel)
    ? rawSettings.screenshotModel.trim()
    : AUTO_MODEL;

  const settings: AppSettings = {
    textModel: validTextModel,
    screenshotModel: validImageModel,
    defaultVoice: rawSettings.defaultVoice || AXEL_VOICE_ID,
    defaultProfile: rawSettings.defaultProfile || "natural",
    rememberLastStyle:
      typeof rawSettings.rememberLastStyle === "boolean"
        ? rawSettings.rememberLastStyle
        : true,
    lastVoice: rawSettings.lastVoice || rawSettings.defaultVoice || AXEL_VOICE_ID,
    lastProfile:
      rawSettings.lastProfile || rawSettings.defaultProfile || "natural",
    axelStyle:
      typeof rawSettings.axelStyle === "string" && rawSettings.axelStyle.trim()
        ? rawSettings.axelStyle
        : DEFAULT_VOICE_RULES,
    autoGenerateOnSelection:
      typeof rawSettings.autoGenerateOnSelection === "boolean"
        ? rawSettings.autoGenerateOnSelection
        : true,
  };

  const customVoices: VoicePack[] = Array.isArray(obj.customVoices)
    ? obj.customVoices
        .map((entry) => {
          try {
            return parseVoicePackJson(entry as Record<string, unknown>);
          } catch {
            return null;
          }
        })
        .filter((v): v is VoicePack => v !== null)
    : [];

  const learnedSamples: Record<string, string[]> = {};
  if (obj.learnedSamples && typeof obj.learnedSamples === "object") {
    for (const [voiceId, samples] of Object.entries(
      obj.learnedSamples as Record<string, unknown>
    )) {
      if (Array.isArray(samples)) {
        const clean = samples
          .map((s) => (typeof s === "string" ? s.trim() : ""))
          .filter(Boolean);
        if (clean.length > 0) learnedSamples[voiceId] = clean;
      }
    }
  }

  return {
    schema: DRIVE_SYNC_SCHEMA_V1,
    updatedAt:
      typeof obj.updatedAt === "string" && obj.updatedAt
        ? obj.updatedAt
        : new Date().toISOString(),
    updatedBy: typeof obj.updatedBy === "string" ? obj.updatedBy : "windows-web",
    settings,
    customVoices,
    learnedSamples,
  };
}

function parseTimestampMs(iso?: string | null): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

export function mergeRemoteWithLocal(params: {
  remoteSettings: AppSettings;
  remoteVoices: VoicePack[];
  remoteLearned: Record<string, string[]>;
  localSettings: AppSettings;
  localVoices: VoicePack[];
  localLearned: Record<string, string[]>;
  lastSyncedAt: string | null;
}): {
  settings: AppSettings;
  customVoices: VoicePack[];
  learnedSamples: Record<string, string[]>;
  hasLocalNewerAdditions: boolean;
} {
  const {
    remoteSettings,
    remoteVoices,
    remoteLearned,
    localSettings,
    localVoices,
    localLearned,
    lastSyncedAt,
  } = params;

  const lastSyncMs = parseTimestampMs(lastSyncedAt);
  let hasLocalNewerAdditions = false;

  const remoteById = new Map<string, VoicePack>();
  for (const rv of remoteVoices) {
    remoteById.set(rv.id, rv);
  }

  const mergedVoices: VoicePack[] = [];
  const handledIds = new Set<string>();

  for (const lv of localVoices) {
    handledIds.add(lv.id);
    const rv = remoteById.get(lv.id);
    if (rv) {
      const localMs = parseTimestampMs(lv.updatedAt);
      const remoteMs = parseTimestampMs(rv.updatedAt);
      if (localMs > remoteMs) {
        mergedVoices.push(lv);
        hasLocalNewerAdditions = true;
      } else {
        mergedVoices.push(rv);
      }
    } else {
      const localMs = parseTimestampMs(lv.updatedAt);
      // Preserve offline/new local voices if never synced before or created/updated after lastSyncedAt
      if (!lastSyncedAt || localMs > lastSyncMs) {
        mergedVoices.push(lv);
        hasLocalNewerAdditions = true;
      }
    }
  }

  for (const rv of remoteVoices) {
    if (!handledIds.has(rv.id)) {
      mergedVoices.push(rv);
    }
  }

  mergedVoices.sort(
    (a, b) => parseTimestampMs(b.updatedAt) - parseTimestampMs(a.updatedAt)
  );

  const mergedLearned: Record<string, string[]> = {};
  const allVoiceIds = new Set<string>([
    ...Object.keys(remoteLearned),
    ...Object.keys(localLearned),
  ]);
  for (const vid of allVoiceIds) {
    const rList = remoteLearned[vid] || [];
    const lList = localLearned[vid] || [];
    const combined = Array.from(new Set([...rList, ...lList])).slice(0, 8);
    if (combined.length > 0) {
      mergedLearned[vid] = combined;
      if (
        combined.length > rList.length ||
        lList.some((s) => !rList.includes(s))
      ) {
        hasLocalNewerAdditions = true;
      }
    }
  }

  const settings: AppSettings = {
    ...remoteSettings,
    textModel: isValidModelId(remoteSettings.textModel)
      ? remoteSettings.textModel
      : localSettings.textModel,
    screenshotModel: isValidModelId(remoteSettings.screenshotModel)
      ? remoteSettings.screenshotModel
      : localSettings.screenshotModel,
    autoGenerateOnSelection:
      typeof remoteSettings.autoGenerateOnSelection === "boolean"
        ? remoteSettings.autoGenerateOnSelection
        : localSettings.autoGenerateOnSelection ?? true,
  };

  return {
    settings,
    customVoices: mergedVoices,
    learnedSamples: mergedLearned,
    hasLocalNewerAdditions,
  };
}

export async function fetchDriveSyncState(
  accessToken: string
): Promise<DriveSyncState> {
  const folderId = await findFolder(accessToken);
  const fileMeta =
    (folderId ? await findSettingsFile(accessToken, folderId) : null) ||
    (await findSettingsFile(accessToken, null));

  if (!fileMeta) {
    return {
      exists: false,
      folderId,
      fileId: null,
      fileName: DRIVE_SETTINGS_FILENAME,
      modifiedTime: null,
      bundle: null,
    };
  }

  const contentRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      fileMeta.id
    )}?alt=media`,
    accessToken
  );
  const json = await contentRes.json();
  const bundle = normalizeDriveBundle(json);

  return {
    exists: true,
    folderId,
    fileId: fileMeta.id,
    fileName: fileMeta.name,
    modifiedTime: fileMeta.modifiedTime || bundle.updatedAt,
    bundle,
  };
}

export async function saveDriveSyncBundle(
  accessToken: string,
  bundle: DriveSyncBundle,
  existingFileId: string | null,
  existingFolderId: string | null
): Promise<{
  fileId: string;
  folderId: string;
  modifiedTime: string;
}> {
  const folderId =
    existingFolderId || (await findFolder(accessToken)) || (await createFolder(accessToken));

  const payload: DriveSyncBundle = {
    ...bundle,
    schema: DRIVE_SYNC_SCHEMA_V1,
    updatedAt: new Date().toISOString(),
    updatedBy: bundle.updatedBy || "windows-web",
  };
  const jsonBody = JSON.stringify(payload, null, 2);

  if (existingFileId) {
    const res = await driveFetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
        existingFileId
      )}?uploadType=media&fields=id,modifiedTime`,
      accessToken,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: jsonBody,
      }
    );
    const data = (await res.json()) as { id: string; modifiedTime?: string };
    return {
      fileId: data.id || existingFileId,
      folderId,
      modifiedTime: data.modifiedTime || payload.updatedAt,
    };
  }

  const boundary = `axel_drive_sync_${Date.now()}`;
  const metadata = JSON.stringify({
    name: DRIVE_SETTINGS_FILENAME,
    mimeType: "application/json",
    parents: [folderId],
    description:
      "Shared settings, custom Voice Packs, and writing rules for Axel AI Writer (Windows & Android).",
  });

  const multipartBody = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    metadata,
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    jsonBody,
    `--${boundary}--`,
  ].join("\r\n");

  const res = await driveFetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime",
    accessToken,
    {
      method: "POST",
      headers: {
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );
  const data = (await res.json()) as { id: string; modifiedTime?: string };
  return {
    fileId: data.id,
    folderId,
    modifiedTime: data.modifiedTime || payload.updatedAt,
  };
}

export async function deleteDriveSyncFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    accessToken,
    { method: "DELETE" }
  );
}

// ============================================================================
// Google Drive Two-Way Sync for Gemini Skill: match-my-writing-style/SKILL.md
// ============================================================================

export const DRIVE_SKILL_FOLDER_NAME = "match-my-writing-style";

async function findChildFolder(
  accessToken: string,
  parentId: string,
  folderName: string
): Promise<string | null> {
  const q = `name='${folderName}' and '${parentId}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    q
  )}&fields=files(id,name)&spaces=drive&pageSize=5`;
  const res = await driveFetch(url, accessToken);
  const data = (await res.json()) as { files?: Array<{ id: string }> };
  return data.files?.[0]?.id || null;
}

async function createChildFolder(
  accessToken: string,
  parentId: string,
  folderName: string
): Promise<string> {
  const res = await driveFetch(
    "https://www.googleapis.com/drive/v3/files?fields=id",
    accessToken,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: folderName,
        mimeType: "application/vnd.google-apps.folder",
        parents: [parentId],
      }),
    }
  );
  const data = (await res.json()) as { id: string };
  return data.id;
}

async function findFileInFolder(
  accessToken: string,
  folderId: string,
  fileName: string
): Promise<{ id: string; modifiedTime: string | null } | null> {
  const q = `name='${fileName}' and '${folderId}' in parents and trashed=false`;
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    q
  )}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc&spaces=drive&pageSize=5`;
  const res = await driveFetch(url, accessToken);
  const data = (await res.json()) as {
    files?: Array<{ id: string; modifiedTime?: string }>;
  };
  const found = data.files?.[0];
  return found ? { id: found.id, modifiedTime: found.modifiedTime || null } : null;
}

async function upsertTextFileInFolder(
  accessToken: string,
  folderId: string,
  fileName: string,
  mimeType: string,
  content: string,
  description: string
): Promise<{ id: string; modifiedTime: string }> {
  const existing = await findFileInFolder(accessToken, folderId, fileName);
  if (existing) {
    const res = await driveFetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
        existing.id
      )}?uploadType=media&fields=id,modifiedTime`,
      accessToken,
      {
        method: "PATCH",
        headers: { "Content-Type": `${mimeType}; charset=utf-8` },
        body: content,
      }
    );
    const data = (await res.json()) as { id: string; modifiedTime?: string };
    return {
      id: data.id || existing.id,
      modifiedTime: data.modifiedTime || new Date().toISOString(),
    };
  }

  const boundary = `axel_skill_sync_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 6)}`;
  const metadata = JSON.stringify({
    name: fileName,
    mimeType,
    parents: [folderId],
    description,
  });
  const body = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    metadata,
    `--${boundary}`,
    `Content-Type: ${mimeType}; charset=UTF-8`,
    "",
    content,
    `--${boundary}--`,
  ].join("\r\n");

  const res = await driveFetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime",
    accessToken,
    {
      method: "POST",
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
      body,
    }
  );
  const data = (await res.json()) as { id: string; modifiedTime?: string };
  return {
    id: data.id,
    modifiedTime: data.modifiedTime || new Date().toISOString(),
  };
}

export interface DriveSkillSyncState {
  exists: boolean;
  skillFolderId: string | null;
  skillFileId: string | null;
  modifiedTime: string | null;
  skillMarkdown: string | null;
}

/**
 * Fetches `My Drive / Axel AI Writer / match-my-writing-style / SKILL.md` if present.
 */
export async function fetchDriveGeminiSkill(
  accessToken: string,
  existingRootFolderId?: string | null
): Promise<DriveSkillSyncState> {
  const rootFolderId = existingRootFolderId || (await findFolder(accessToken));
  if (!rootFolderId) {
    return {
      exists: false,
      skillFolderId: null,
      skillFileId: null,
      modifiedTime: null,
      skillMarkdown: null,
    };
  }

  const skillFolderId = await findChildFolder(
    accessToken,
    rootFolderId,
    DRIVE_SKILL_FOLDER_NAME
  );
  if (!skillFolderId) {
    return {
      exists: false,
      skillFolderId: null,
      skillFileId: null,
      modifiedTime: null,
      skillMarkdown: null,
    };
  }

  const skillFile = await findFileInFolder(accessToken, skillFolderId, "SKILL.md");
  if (!skillFile) {
    return {
      exists: false,
      skillFolderId,
      skillFileId: null,
      modifiedTime: null,
      skillMarkdown: null,
    };
  }

  const contentRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      skillFile.id
    )}?alt=media`,
    accessToken
  );
  const skillMarkdown = await contentRes.text();

  return {
    exists: true,
    skillFolderId,
    skillFileId: skillFile.id,
    modifiedTime: skillFile.modifiedTime,
    skillMarkdown,
  };
}

/**
 * Saves `SKILL.md`, `VOICE_RULES.md`, and `voice-packs.json` under
 * `My Drive / Axel AI Writer / match-my-writing-style /`.
 */
export async function saveDriveGeminiSkill(
  accessToken: string,
  files: {
    skillMarkdown: string;
    voiceRulesMarkdown: string;
    voicePacksJson: string;
  },
  existingRootFolderId?: string | null
): Promise<{
  rootFolderId: string;
  skillFolderId: string;
  skillFileId: string;
  modifiedTime: string;
}> {
  const rootFolderId =
    existingRootFolderId ||
    (await findFolder(accessToken)) ||
    (await createFolder(accessToken));

  const skillFolderId =
    (await findChildFolder(accessToken, rootFolderId, DRIVE_SKILL_FOLDER_NAME)) ||
    (await createChildFolder(accessToken, rootFolderId, DRIVE_SKILL_FOLDER_NAME));

  const [skillSaved] = await Promise.all([
    upsertTextFileInFolder(
      accessToken,
      skillFolderId,
      "SKILL.md",
      "text/markdown",
      files.skillMarkdown,
      "Gemini skill match-my-writing-style synced with Axel AI Writer."
    ),
    upsertTextFileInFolder(
      accessToken,
      skillFolderId,
      "VOICE_RULES.md",
      "text/markdown",
      files.voiceRulesMarkdown,
      "Axel Master Voice Rules mirrored from Axel AI Writer."
    ),
    upsertTextFileInFolder(
      accessToken,
      skillFolderId,
      "voice-packs.json",
      "application/json",
      files.voicePacksJson,
      "Structured Voice Packs for match-my-writing-style."
    ),
  ]);

  return {
    rootFolderId,
    skillFolderId,
    skillFileId: skillSaved.id,
    modifiedTime: skillSaved.modifiedTime,
  };
}

