import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, LIMITS } from './paths.js';

export const QUALITY_HEIGHTS = [2160, 1440, 1080, 720, 480, 360, 240];

export const DEFAULT_SETTINGS = Object.freeze({
  defaultHeight: 1080,
  defaultAudio: 'mp3',
  trimMode: 'fast',
  saveThumbnails: true,
  autoDownload: false,
  theme: 'dark',
  accent: 'ember',
});

const store = new Map();

function fileFor(ownerId) {
  return path.join(DATA_DIR, 'owners', ownerId, 'settings.json');
}

function read(ownerId) {
  const hit = store.get(ownerId);
  if (hit) return hit;
  let values = { ...DEFAULT_SETTINGS };
  try {
    const raw = JSON.parse(fs.readFileSync(fileFor(ownerId), 'utf8'));
    if (raw && typeof raw === 'object') {
      for (const key of Object.keys(DEFAULT_SETTINGS)) {
        if (raw[key] !== undefined) values[key] = raw[key];
      }
    }
  } catch {
    // Defaults are fine for a first visit.
  }
  store.set(ownerId, values);
  return values;
}

export function getSettings(ownerId) {
  return { ...read(ownerId) };
}

export function publicSettings(ownerId) {
  const values = read(ownerId);
  return {
    defaultHeight: QUALITY_HEIGHTS.includes(values.defaultHeight) ? values.defaultHeight : DEFAULT_SETTINGS.defaultHeight,
    defaultAudio: ['mp3', 'm4a'].includes(values.defaultAudio) ? values.defaultAudio : 'mp3',
    trimMode: values.trimMode === 'exact' ? 'exact' : 'fast',
    saveThumbnails: Boolean(values.saveThumbnails),
    autoDownload: Boolean(values.autoDownload),
    theme: values.theme === 'light' ? 'light' : 'dark',
    accent: typeof values.accent === 'string' ? values.accent.slice(0, 24) : 'ember',
  };
}

export function saveSettings(ownerId, patch) {
  const current = read(ownerId);
  const next = { ...current };
  if (patch && typeof patch === 'object') {
    if (QUALITY_HEIGHTS.includes(Number(patch.defaultHeight))) next.defaultHeight = Number(patch.defaultHeight);
    if (patch.defaultAudio === 'mp3' || patch.defaultAudio === 'm4a') next.defaultAudio = patch.defaultAudio;
    if (patch.trimMode === 'fast' || patch.trimMode === 'exact') next.trimMode = patch.trimMode;
    if (typeof patch.saveThumbnails === 'boolean') next.saveThumbnails = patch.saveThumbnails;
    if (typeof patch.autoDownload === 'boolean') next.autoDownload = patch.autoDownload;
    if (patch.theme === 'dark' || patch.theme === 'light') next.theme = patch.theme;
    if (typeof patch.accent === 'string' && /^[a-z]{3,24}$/.test(patch.accent)) next.accent = patch.accent;
  }
  store.set(ownerId, next);
  try {
    const file = fileFor(ownerId);
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch {
    // In-memory settings still apply for this process.
  }
  return publicSettings(ownerId);
}

export const LIMIT_SNAPSHOT = LIMITS;
