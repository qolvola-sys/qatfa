import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const projectRoot = path.resolve(here, '..');

export const APP_NAME = 'قطفة';
export const APP_SLUG = 'qatfa';
export const VERSION = '1.0.0';

const production = process.env.NODE_ENV === 'production';

const defaultData = production
  ? '/data'
  : path.join(os.homedir(), '.qatfa');

export const DATA_DIR = path.resolve(String(process.env.QATFA_DATA || '').trim() || defaultData);
export const TMP_DIR = path.join(DATA_DIR, 'tmp');
export const OWNERS_DIR = path.join(DATA_DIR, 'owners');
export const CACHE_DIR = path.join(DATA_DIR, 'cache');
export const THUMBS_DIR = path.join(CACHE_DIR, 'thumbs');

for (const dir of [DATA_DIR, TMP_DIR, OWNERS_DIR, CACHE_DIR, THUMBS_DIR]) {
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  } catch {
    // A read-only filesystem is reported later by the health endpoint.
  }
}

function positiveInt(value, fallback) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

export const HOST = String(process.env.QATFA_HOST || '').trim() || (production ? '0.0.0.0' : '127.0.0.1');
export const PORT = positiveInt(process.env.PORT || process.env.QATFA_PORT, 8787);

export const LIMITS = Object.freeze({
  /** Jobs that may run at the same time, across all visitors. */
  maxConcurrent: positiveInt(process.env.QATFA_MAX_CONCURRENT, 4),
  /** Jobs that may run at once for a single browser. */
  maxConcurrentPerOwner: positiveInt(process.env.QATFA_MAX_CONCURRENT_PER_OWNER, 3),
  /** Waiting jobs per browser. */
  maxQueuedPerOwner: positiveInt(process.env.QATFA_MAX_QUEUED_PER_OWNER, 20),
  maxQueuedGlobal: positiveInt(process.env.QATFA_MAX_QUEUED_GLOBAL, 200),
  /** Longest single clip, in seconds. */
  maxClipSeconds: positiveInt(process.env.QATFA_MAX_CLIP_SECONDS, 3600),
  /** Longest source video we accept, in seconds. */
  maxSourceSeconds: positiveInt(process.env.QATFA_MAX_SOURCE_SECONDS, 4 * 60 * 60),
  /** Hard cap for a produced file. */
  maxFileMb: positiveInt(process.env.QATFA_MAX_FILE_MB, 3000),
  jobTimeoutMs: positiveInt(process.env.QATFA_JOB_TIMEOUT_MS, 20 * 60 * 1000),
  /** Parallel fragments inside a single yt-dlp download. */
  fragments: Math.min(16, positiveInt(process.env.QATFA_FRAGMENTS, 8)),
  /** How long a finished file stays available for re-download. */
  retentionMs: positiveInt(process.env.QATFA_RETENTION_MS, 2 * 60 * 60 * 1000),
  /** Bytes kept per browser. */
  ownerBytes: positiveInt(process.env.QATFA_OWNER_BYTES, 1200 * 1024 * 1024),
  /** Bytes kept on disk for everyone. */
  totalBytes: positiveInt(process.env.QATFA_TOTAL_BYTES, 6000 * 1024 * 1024),
  /** Jobs per browser per rolling day. */
  dailyJobsPerOwner: positiveInt(process.env.QATFA_DAILY_JOBS, 120),
  /** Jobs per IP per rolling hour. */
  hourlyJobsPerIp: positiveInt(process.env.QATFA_HOURLY_JOBS, 40),
  searchResults: 24,
});

const BIN_DIR = String(process.env.QATFA_BIN || '').trim();

/**
 * Resolve a tool (yt-dlp, ffmpeg) from an explicit directory, a bundled
 * folder, or PATH. Returns either an absolute path or the bare command.
 */
export function resolveBin(name) {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  const candidates = [];
  if (BIN_DIR) candidates.push(path.resolve(BIN_DIR, exe));
  candidates.push(path.join(projectRoot, 'bin', exe));
  candidates.push(path.join(projectRoot, '..', 'desktop', 'bin', exe));

  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      // Try the next location.
    }
  }
  return exe;
}

export function ffmpegDir() {
  const ffmpeg = resolveBin('ffmpeg');
  if (path.isAbsolute(ffmpeg)) return path.dirname(ffmpeg);
  return null;
}

export const PUBLIC_DIR = path.join(projectRoot, 'dist');
