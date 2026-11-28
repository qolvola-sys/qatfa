import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, LIMITS } from './paths.js';
import { ownerPaths, ensureOwnerDirs } from './owners.js';

const MAX_SONGS = 200;
const store = new Map();

function empty() {
  return { songs: [], updatedAt: Date.now() };
}

function load(ownerId) {
  const hit = store.get(ownerId);
  if (hit) return hit;
  let data = empty();
  try {
    const raw = JSON.parse(fs.readFileSync(ownerPaths(ownerId).libraryFile, 'utf8'));
    if (raw && Array.isArray(raw.songs)) {
      data = {
        songs: raw.songs.filter((song) => song && typeof song.id === 'string' && typeof song.file === 'string'),
        updatedAt: Number(raw.updatedAt) || Date.now(),
      };
    }
  } catch {
    // A fresh library.
  }
  store.set(ownerId, data);
  return data;
}

function persist(ownerId, data) {
  data.updatedAt = Date.now();
  store.set(ownerId, data);
  try {
    const file = ownerPaths(ownerId).libraryFile;
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch {
    // Keep serving from memory if the volume is read-only.
  }
}

export function publicSong(song) {
  if (!song) return null;
  return {
    id: song.id,
    title: song.title,
    channel: song.channel || null,
    kind: song.kind === 'audio' ? 'audio' : 'video',
    height: Number.isFinite(song.height) ? song.height : null,
    ext: song.ext,
    size: song.size,
    duration: song.duration,
    sourceDuration: Number.isFinite(song.sourceDuration) ? song.sourceDuration : song.duration,
    clipped: Boolean(song.clipped),
    clipStart: song.clipStart,
    clipEnd: song.clipEnd,
    sourceUrl: song.sourceUrl,
    thumbnail: song.thumbnail || null,
    createdAt: song.createdAt,
    expiresAt: song.expiresAt,
    favorite: Boolean(song.favorite),
    available: Date.now() < song.expiresAt && fs.existsSync(song.file),
  };
}

export function snapshot(ownerId) {
  const data = load(ownerId);
  const songs = data.songs
    .map(publicSong)
    .filter(Boolean)
    .sort((a, b) => b.createdAt - a.createdAt);
  const totalBytes = data.songs.reduce((sum, song) => sum + (Number(song.size) || 0), 0);
  return {
    songs,
    totalBytes,
    limits: {
      ownerBytes: LIMITS.ownerBytes,
      retentionMs: LIMITS.retentionMs,
      maxSongs: MAX_SONGS,
    },
  };
}

export function addSong(ownerId, input) {
  const data = load(ownerId);
  const now = Date.now();
  const song = {
    id: input.id,
    title: String(input.title || 'مقطع').slice(0, 200),
    channel: input.channel ? String(input.channel).slice(0, 200) : null,
    kind: input.kind === 'audio' ? 'audio' : 'video',
    height: Number.isFinite(input.height) ? input.height : null,
    ext: String(input.ext || '.mp4').slice(0, 8),
    size: Number(input.size) || 0,
    duration: Number(input.duration) || 0,
    sourceDuration: Number(input.sourceDuration) || Number(input.duration) || 0,
    clipped: Boolean(input.clipped),
    clipStart: Number(input.clipStart) || 0,
    clipEnd: Number(input.clipEnd) || 0,
    sourceUrl: input.sourceUrl || null,
    thumbnail: input.thumbnail || null,
    file: input.file,
    createdAt: now,
    expiresAt: now + LIMITS.retentionMs,
    favorite: false,
  };

  data.songs.push(song);
  enforceOwnerQuota(ownerId, data);
  if (data.songs.length > MAX_SONGS) {
    const extra = data.songs
      .filter((item) => !item.favorite)
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, data.songs.length - MAX_SONGS);
    for (const item of extra) removeSong(ownerId, item.id, { silent: true });
  }
  persist(ownerId, data);
  return publicSong(song);
}

function enforceOwnerQuota(ownerId, data) {
  let total = data.songs.reduce((sum, song) => sum + (Number(song.size) || 0), 0);
  if (total <= LIMITS.ownerBytes) return;
  const candidates = data.songs
    .filter((song) => !song.favorite)
    .sort((a, b) => a.createdAt - b.createdAt);
  for (const song of candidates) {
    if (total <= LIMITS.ownerBytes * 0.85) break;
    total -= Number(song.size) || 0;
    removeSong(ownerId, song.id, { silent: true });
  }
}

export function getSong(ownerId, id) {
  return load(ownerId).songs.find((song) => song.id === id) || null;
}

export function updateSong(ownerId, id, patch) {
  const data = load(ownerId);
  const song = data.songs.find((item) => item.id === id);
  if (!song) return null;
  if (patch && typeof patch === 'object') {
    if (typeof patch.favorite === 'boolean') song.favorite = patch.favorite;
    if (typeof patch.title === 'string' && patch.title.trim()) song.title = patch.title.trim().slice(0, 200);
    if (Number.isFinite(Number(patch.expiresAt))) song.expiresAt = Number(patch.expiresAt);
  }
  persist(ownerId, data);
  return publicSong(song);
}

export function removeSong(ownerId, id, options = {}) {
  const data = load(ownerId);
  const index = data.songs.findIndex((song) => song.id === id);
  if (index < 0) return null;
  const [song] = data.songs.splice(index, 1);
  try {
    fs.rmSync(song.file, { force: true });
  } catch {
    // The sweeper will retry later.
  }
  if (song.thumbnail && String(song.thumbnail).startsWith('/api/art/')) {
    try {
      fs.rmSync(path.join(ownerPaths(ownerId).artDir, path.basename(song.thumbnail)), { force: true });
    } catch {
      // Ignore a missing thumbnail.
    }
  }
  if (!options.silent) persist(ownerId, data);
  return publicSong(song);
}

export function resolveOwnedFile(ownerId, song) {
  if (!song || typeof song.file !== 'string') return null;
  const root = path.resolve(ensureOwnerDirs(ownerId).studioDir);
  const file = path.resolve(song.file);
  const relative = path.relative(root, file);
  if (relative === '' || path.isAbsolute(relative) || relative.startsWith('..')) return null;
  try {
    if (!fs.statSync(file).isFile()) return null;
  } catch {
    return null;
  }
  return file;
}

/** Delete expired files while keeping the entry visible as "expired". */
export function sweepOwner(ownerId) {
  const data = load(ownerId);
  let changed = false;
  for (const song of data.songs) {
    if (Date.now() >= song.expiresAt) {
      try {
        fs.rmSync(song.file, { force: true });
      } catch {
        // Already gone.
      }
      song.size = 0;
      changed = true;
    }
  }
  if (changed) persist(ownerId, data);
}

export function sweepAll() {
  for (const ownerId of store.keys()) sweepOwner(ownerId);
}

export function hydrateAll() {
  let entries = [];
  try {
    entries = fs.readdirSync(OWNERS_DIR, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (!/^[a-f0-9]{40}$/.test(entry.name)) continue;
    load(entry.name);
  }
}

export function totalStoredBytes() {
  let total = 0;
  for (const data of store.values()) {
    for (const song of data.songs) total += Number(song.size) || 0;
  }
  return total;
}

/** Delete the oldest non-favourite files until the disk budget is respected. */
export function enforceGlobalLimit() {
  const budget = LIMITS.totalBytes;
  if (totalStoredBytes() <= budget) return 0;
  const candidates = [];
  for (const [ownerId, data] of store.entries()) {
    for (const song of data.songs) {
      if (song.favorite) continue;
      if (!song.size) continue;
      candidates.push({ ownerId, song });
    }
  }
  candidates.sort((a, b) => a.song.createdAt - b.song.createdAt);
  let removed = 0;
  for (const { ownerId, song } of candidates) {
    if (totalStoredBytes() <= budget * 0.8) break;
    removeSong(ownerId, song.id);
    removed += 1;
  }
  return removed;
}

/** Free bytes on the data volume, or null when the filesystem cannot report it. */
export function freeBytes() {
  try {
    const stat = fs.statfsSync(DATA_DIR);
    const free = Number(stat.bavail) * Number(stat.bsize);
    return Number.isFinite(free) && free > 0 ? free : null;
  } catch {
    return null;
  }
}

/**
 * Make room for an incoming download: drop expired clips first, then the
 * oldest non-favourite ones, until the estimate plus a safety margin fits.
 * Returns false when the volume is still too full to start safely.
 */
export function reserveSpace(needed) {
  const margin = 96 * 1024 * 1024;
  const target = Math.max(0, Number(needed) || 0) + margin;
  let free = freeBytes();
  if (free === null || free >= target) return true;

  sweepAll();
  free = freeBytes();
  if (free === null || free >= target) return true;

  const candidates = [];
  for (const [ownerId, data] of store.entries()) {
    for (const song of data.songs) {
      if (song.favorite) continue;
      if (!Number(song.size)) continue;
      candidates.push({ ownerId, song });
    }
  }
  candidates.sort((a, b) => a.song.createdAt - b.song.createdAt);
  for (const { ownerId, song } of candidates) {
    if (free >= target) break;
    free += Number(song.size) || 0;
    removeSong(ownerId, song.id, { silent: true });
  }
  return free >= target;
}
