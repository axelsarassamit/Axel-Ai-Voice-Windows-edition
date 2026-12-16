import { app, BrowserWindow, dialog, shell } from "electron";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const SKILL_NAME = "match-my-writing-style";
const SKILL_MD = "SKILL.md";
const VOICE_RULES_MD = "VOICE_RULES.md";
const VOICE_PACKS_JSON = "voice-packs.json";

export interface LocalSkillSyncConfig {
  autoSyncLocal: boolean;
  mirrorAgentsDir: boolean;
  customSkillDir: string | null;
}

export interface LocalSkillTargetInfo {
  id: "gemini" | "agents" | "custom";
  label: string;
  dirPath: string;
  exists: boolean;
  modifiedTime: string | null;
}

export interface LocalSkillSyncStatus {
  config: LocalSkillSyncConfig;
  targets: LocalSkillTargetInfo[];
  watcherActive: boolean;
  lastSyncedAt: string | null;
}

export interface LocalSkillFilesInput {
  skillMarkdown: string;
  voiceRulesMarkdown: string;
  voicePacksJson: string;
}

export interface ExternalSkillChangeEvent {
  content: string;
  sourcePath: string;
  modifiedTime: string;
}

const DEFAULT_CONFIG: LocalSkillSyncConfig = {
  autoSyncLocal: true,
  mirrorAgentsDir: true,
  customSkillDir: null,
};

let activeWatchers: fs.FSWatcher[] = [];
let watchCallback: ((evt: ExternalSkillChangeEvent) => void) | null = null;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let suppressWatchUntil = 0;
let lastContentHash = "";
let lastSyncedAt: string | null = null;

function hashText(value: string): string {
  return crypto.createHash("sha256").update(value, "utf-8").digest("hex");
}

function getConfigPath(): string {
  return path.join(app.getPath("userData"), "skill-sync-config.json");
}

export function getDefaultGeminiSkillDir(): string {
  return path.join(os.homedir(), ".gemini", "skills", SKILL_NAME);
}

export function getDefaultAgentsSkillDir(): string {
  return path.join(os.homedir(), ".agents", "skills", SKILL_NAME);
}

export function loadSkillSyncConfig(): LocalSkillSyncConfig {
  try {
    const filePath = getConfigPath();
    if (!fs.existsSync(filePath)) return { ...DEFAULT_CONFIG };
    const raw = JSON.parse(
      fs.readFileSync(filePath, "utf-8")
    ) as Partial<LocalSkillSyncConfig>;
    return {
      autoSyncLocal:
        typeof raw.autoSyncLocal === "boolean"
          ? raw.autoSyncLocal
          : DEFAULT_CONFIG.autoSyncLocal,
      mirrorAgentsDir:
        typeof raw.mirrorAgentsDir === "boolean"
          ? raw.mirrorAgentsDir
          : DEFAULT_CONFIG.mirrorAgentsDir,
      customSkillDir:
        typeof raw.customSkillDir === "string" && raw.customSkillDir.trim()
          ? path.resolve(raw.customSkillDir.trim())
          : null,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveSkillSyncConfig(
  patch: Partial<LocalSkillSyncConfig>
): LocalSkillSyncConfig {
  const current = loadSkillSyncConfig();
  const next: LocalSkillSyncConfig = {
    autoSyncLocal:
      typeof patch.autoSyncLocal === "boolean"
        ? patch.autoSyncLocal
        : current.autoSyncLocal,
    mirrorAgentsDir:
      typeof patch.mirrorAgentsDir === "boolean"
        ? patch.mirrorAgentsDir
        : current.mirrorAgentsDir,
    customSkillDir:
      patch.customSkillDir === undefined
        ? current.customSkillDir
        : typeof patch.customSkillDir === "string" && patch.customSkillDir.trim()
          ? path.resolve(patch.customSkillDir.trim())
          : null,
  };

  try {
    const filePath = getConfigPath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(next, null, 2), "utf-8");
  } catch {
    // Non-fatal
  }

  refreshSkillWatchers();
  return next;
}

function getEnabledTargets(
  cfg: LocalSkillSyncConfig
): Array<{ id: "gemini" | "agents" | "custom"; label: string; dirPath: string }> {
  const targets: Array<{
    id: "gemini" | "agents" | "custom";
    label: string;
    dirPath: string;
  }> = [
    {
      id: "gemini",
      label: "Gemini CLI (~/.gemini/skills)",
      dirPath: getDefaultGeminiSkillDir(),
    },
  ];

  if (cfg.mirrorAgentsDir) {
    targets.push({
      id: "agents",
      label: "Agent Skills (~/.agents/skills)",
      dirPath: getDefaultAgentsSkillDir(),
    });
  }

  if (cfg.customSkillDir) {
    targets.push({
      id: "custom",
      label: "Custom Workspace Skill Folder",
      dirPath: cfg.customSkillDir,
    });
  }

  return targets;
}

function inspectTarget(target: {
  id: "gemini" | "agents" | "custom";
  label: string;
  dirPath: string;
}): LocalSkillTargetInfo {
  const skillPath = path.join(target.dirPath, SKILL_MD);
  try {
    if (fs.existsSync(skillPath)) {
      const stat = fs.statSync(skillPath);
      return {
        ...target,
        exists: true,
        modifiedTime: stat.mtime.toISOString(),
      };
    }
  } catch {
    // ignore stat errors
  }
  return {
    ...target,
    exists: false,
    modifiedTime: null,
  };
}

export function getLocalSkillSyncStatus(): LocalSkillSyncStatus {
  const cfg = loadSkillSyncConfig();
  const targets = getEnabledTargets(cfg).map(inspectTarget);
  return {
    config: cfg,
    targets,
    watcherActive: activeWatchers.length > 0,
    lastSyncedAt,
  };
}

export function writeLocalSkillFiles(files: LocalSkillFilesInput): {
  ok: boolean;
  writtenDirs: string[];
  status: LocalSkillSyncStatus;
  error?: string;
} {
  const cfg = loadSkillSyncConfig();
  const targets = getEnabledTargets(cfg);
  const writtenDirs: string[] = [];

  // Prevent fs.watch from echoing our own write back to the renderer
  suppressWatchUntil = Date.now() + 1800;
  lastContentHash = hashText(files.skillMarkdown);

  try {
    for (const target of targets) {
      const refsDir = path.join(target.dirPath, "references");
      fs.mkdirSync(refsDir, { recursive: true });
      fs.writeFileSync(
        path.join(target.dirPath, SKILL_MD),
        files.skillMarkdown,
        "utf-8"
      );
      fs.writeFileSync(
        path.join(refsDir, VOICE_RULES_MD),
        files.voiceRulesMarkdown,
        "utf-8"
      );
      fs.writeFileSync(
        path.join(refsDir, VOICE_PACKS_JSON),
        files.voicePacksJson,
        "utf-8"
      );
      writtenDirs.push(target.dirPath);
    }

    lastSyncedAt = new Date().toISOString();
    refreshSkillWatchers();

    return {
      ok: true,
      writtenDirs,
      status: getLocalSkillSyncStatus(),
    };
  } catch (err) {
    return {
      ok: false,
      writtenDirs,
      status: getLocalSkillSyncStatus(),
      error:
        err instanceof Error
          ? err.message
          : "Failed to write local match-my-writing-style skill files.",
    };
  }
}

export function readNewestLocalSkillFile(): {
  ok: boolean;
  content?: string;
  sourcePath?: string;
  modifiedTime?: string;
  error?: string;
} {
  const cfg = loadSkillSyncConfig();
  const targets = getEnabledTargets(cfg);

  let newest: {
    content: string;
    sourcePath: string;
    mtimeMs: number;
    modifiedTime: string;
  } | null = null;

  for (const target of targets) {
    const skillPath = path.join(target.dirPath, SKILL_MD);
    if (!fs.existsSync(skillPath)) continue;
    try {
      const stat = fs.statSync(skillPath);
      const content = fs.readFileSync(skillPath, "utf-8");
      if (!newest || stat.mtimeMs > newest.mtimeMs) {
        newest = {
          content,
          sourcePath: skillPath,
          mtimeMs: stat.mtimeMs,
          modifiedTime: stat.mtime.toISOString(),
        };
      }
    } catch {
      // skip unreadable target
    }
  }

  if (!newest) {
    return {
      ok: false,
      error: `No local ${SKILL_NAME}/${SKILL_MD} found yet. Click Sync to create it.`,
    };
  }

  lastContentHash = hashText(newest.content);
  return {
    ok: true,
    content: newest.content,
    sourcePath: newest.sourcePath,
    modifiedTime: newest.modifiedTime,
  };
}

export async function pickCustomSkillFolder(
  win: BrowserWindow | null
): Promise<{
  ok: boolean;
  canceled?: boolean;
  status: LocalSkillSyncStatus;
}> {
  const dialogOpts: Electron.OpenDialogOptions = {
    title: "Select match-my-writing-style Skill Folder",
    properties: ["openDirectory", "createDirectory"],
  };
  const result = win
    ? await dialog.showOpenDialog(win, dialogOpts)
    : await dialog.showOpenDialog(dialogOpts);

  if (result.canceled || !result.filePaths[0]) {
    return { ok: false, canceled: true, status: getLocalSkillSyncStatus() };
  }

  const chosen = path.resolve(result.filePaths[0]);
  // If the user selected a parent `skills` directory, scope cleanly into `match-my-writing-style`
  const resolvedSkillDir =
    path.basename(chosen).toLowerCase() === SKILL_NAME
      ? chosen
      : fs.existsSync(path.join(chosen, SKILL_MD))
        ? chosen
        : path.join(chosen, SKILL_NAME);

  saveSkillSyncConfig({ customSkillDir: resolvedSkillDir });
  return { ok: true, status: getLocalSkillSyncStatus() };
}

export async function openLocalSkillFolder(
  targetId: "gemini" | "agents" | "custom" = "gemini"
): Promise<{ ok: boolean; path?: string; error?: string }> {
  const cfg = loadSkillSyncConfig();
  const targetDir =
    targetId === "agents"
      ? getDefaultAgentsSkillDir()
      : targetId === "custom" && cfg.customSkillDir
        ? cfg.customSkillDir
        : getDefaultGeminiSkillDir();

  try {
    fs.mkdirSync(targetDir, { recursive: true });
    const err = await shell.openPath(targetDir);
    if (err) return { ok: false, error: err };
    return { ok: true, path: targetDir };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not open folder.",
    };
  }
}

export function stopSkillWatchers(): void {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  for (const w of activeWatchers) {
    try {
      w.close();
    } catch {
      // ignore
    }
  }
  activeWatchers = [];
}

function handleWatchedFileEvent(dirPath: string): void {
  if (!watchCallback) return;
  if (Date.now() < suppressWatchUntil) return;

  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    if (!watchCallback || Date.now() < suppressWatchUntil) return;
    const skillPath = path.join(dirPath, SKILL_MD);
    if (!fs.existsSync(skillPath)) return;
    try {
      const content = fs.readFileSync(skillPath, "utf-8");
      const hash = hashText(content);
      if (hash === lastContentHash) return;
      lastContentHash = hash;
      const stat = fs.statSync(skillPath);
      watchCallback({
        content,
        sourcePath: skillPath,
        modifiedTime: stat.mtime.toISOString(),
      });
    } catch {
      // ignore transient editor lock
    }
  }, 450);
}

export function refreshSkillWatchers(): void {
  stopSkillWatchers();
  if (!watchCallback) return;

  const cfg = loadSkillSyncConfig();
  const targets = getEnabledTargets(cfg);

  for (const target of targets) {
    if (!fs.existsSync(target.dirPath)) continue;
    try {
      const watcher = fs.watch(target.dirPath, (_eventType, filename) => {
        if (
          !filename ||
          filename.toString().toLowerCase() === SKILL_MD.toLowerCase()
        ) {
          handleWatchedFileEvent(target.dirPath);
        }
      });
      watcher.on("error", () => {
        // Ignore transient watch errors if user deletes directory
      });
      activeWatchers.push(watcher);
    } catch {
      // Directory not watchable right now
    }
  }
}

export function startSkillWatchers(
  onExternalChange: (evt: ExternalSkillChangeEvent) => void
): void {
  watchCallback = onExternalChange;
  // Seed initial hash so existing file doesn't falsely fire on startup
  const current = readNewestLocalSkillFile();
  if (current.ok && current.content) {
    lastContentHash = hashText(current.content);
  }
  refreshSkillWatchers();
}
