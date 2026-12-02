import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, LIMITS, ffmpegDir, resolveBin } from './paths.js';

const VIDEO_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
]);

const ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

export class ToolError extends Error {
  constructor(message, status = 502, code = null) {
    super(message);
    this.name = 'ToolError';
    this.status = status;
    this.code = code;
  }
}

/* ------------------------------------------------------------------ *
 * URLs
 * ------------------------------------------------------------------ */

export function videoIdFrom(value) {
  if (typeof value !== 'string') return null;
  const input = value.trim();
  if (!input || input.length > 2048) return null;

  if (ID_PATTERN.test(input)) return input;

  let url;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (!['https:', 'http:'].includes(url.protocol)) return null;
  if (!VIDEO_HOSTS.has(url.hostname.toLowerCase())) return null;
  if (url.username || url.password || (url.port && !['80', '443'].includes(url.port))) return null;

  if (url.hostname === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    return ID_PATTERN.test(id || '') ? id : null;
  }

  const v = url.searchParams.get('v');
  if (v && ID_PATTERN.test(v)) return v;

  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length >= 2 && ['shorts', 'embed', 'live', 'v'].includes(parts[0])) {
    return ID_PATTERN.test(parts[1]) ? parts[1] : null;
  }
  return null;
}

export function canonicalUrl(value) {
  const id = videoIdFrom(value);
  if (!id) throw new ToolError('الرابط غير صالح. الصق رابط فيديو من يوتيوب.', 400, 'bad_url');
  return `https://www.youtube.com/watch?v=${id}`;
}

/* ------------------------------------------------------------------ *
 * Process helpers
 * ------------------------------------------------------------------ */

function terminateTree(child) {
  if (!child?.pid) return Promise.resolve();
  const pid = child.pid;
  if (process.platform === 'win32') {
    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(finish, 3000);
      const killer = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      });
      killer.on('error', () => {
        try {
          child.kill('SIGKILL');
        } catch {
          // Already gone.
        }
        finish();
      });
      killer.on('close', finish);
    });
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(force);
      child.off('close', finish);
      resolve();
    };
    const force = setTimeout(() => {
      try {
        process.kill(-pid, 'SIGKILL');
      } catch {
        // Already gone.
      }
      finish();
    }, 1500);
    child.once('close', finish);
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      try {
        child.kill('SIGTERM');
      } catch {
        finish();
      }
    }
  });
}

/**
 * Run yt-dlp/ffmpeg and collect stdout with line callbacks, a hard timeout and
 * a cancellable child handle attached to the job.
 */
export function ytdlpBin() {
  // QATFA_YTDLP lets us A/B a second yt-dlp build without rebuilding the image.
  return String(process.env.QATFA_YTDLP || '').trim() || 'yt-dlp';
}

export function runTool(args, options = {}) {
  const {
    job = null,
    timeoutMs = 60_000,
    maxBuffer = 24 * 1024 * 1024,
    captureStdout = true,
    onLine = null,
    bin = ytdlpBin(),
  } = options;

  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(resolveBin(bin), args, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: process.platform !== 'win32',
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' },
      });
    } catch (error) {
      reject(new ToolError(cleanToolError(error), 500));
      return;
    }
    if (job) job.child = child;

    let stdout = '';
    let stderr = '';
    let lineBuffer = '';
    let outputBytes = 0;
    let settled = false;
    let failure = null;

    const settle = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (job?.child === child) job.child = null;
      if (error) reject(error);
      else resolve(value);
    };

    const stop = (error) => {
      if (failure) return;
      failure = error;
      void terminateTree(child).then(() => settle(failure));
    };

    const timer = setTimeout(
      () => stop(new ToolError('انتهت مهلة العملية. جرّب مقطعاً أقصر أو جودة أقل.', 504, 'timeout')),
      timeoutMs,
    );
    timer.unref?.();

    const consume = (chunk, isError) => {
      const text = chunk.toString('utf8');
      outputBytes += chunk.length;
      if (isError) stderr = `${stderr}${text}`.slice(-65_536);
      else if (captureStdout) stdout += text;

      lineBuffer = `${lineBuffer}${text}`.slice(-2 * 1024 * 1024);
      const lines = lineBuffer.split(/\r\n|\n|\r/);
      lineBuffer = lines.pop() || '';
      if (onLine) {
        try {
          for (const line of lines) onLine(line);
        } catch (error) {
          stop(error instanceof ToolError ? error : new ToolError('تعذّرت متابعة التنزيل.', 500));
        }
      }
      if (outputBytes > maxBuffer) {
        stop(new ToolError('تجاوز الناتج الحد المسموح.', 500, 'output_limit'));
      }
    };

    child.stdout?.on('data', (chunk) => consume(chunk, false));
    child.stderr?.on('data', (chunk) => consume(chunk, true));
    child.on('error', (error) => settle(new ToolError(cleanToolError(error), 502)));
    child.on('close', (code) => {
      if (onLine && lineBuffer) {
        try {
          onLine(lineBuffer);
        } catch {
          // The exit code below stays authoritative.
        }
      }
      if (failure) {
        settle(failure);
        return;
      }
      if (code === 0) {
        settle(null, stdout);
        return;
      }
      const detail = stderr
        .replace(/https?:\/\/\S+/gi, '[url]')
        .trim()
        .split(/\r?\n/)
        .filter(Boolean)
        .slice(-6)
        .join(' | ')
        .slice(0, 1600);
      console.error(`[qatfa] ${bin} exited ${code}${job ? ` (job ${job.id})` : ''}: ${detail}`);
      settle(new ToolError(cleanToolError(stderr || `فشل ${bin} (${code})`), 502));
    });
  });
}

export function cleanToolError(error) {
  const raw = error instanceof Error ? error.message : String(error || '');
  if (/sign in to confirm|not a bot|confirm you.?re not a bot|cookies|login required/i.test(raw)) {
    return 'يوتيوب يطلب تحققاً إضافياً لهذا الفيديو الآن. أعد المحاولة بعد قليل أو جرّب فيديو آخر.';
  }
  if (/private video|members-only|video unavailable|removed by|not available in your country|age-restricted/i.test(raw)) {
    return 'هذا الفيديو غير متاح للتنزيل (خاص أو محظور أو محذوف).';
  }
  if (/requested format is not available|no video formats found|format is not available/i.test(raw)) {
    return 'الجودة المطلوبة غير متوفرة لهذا الفيديو. اختر جودة أخرى.';
  }
  if (/file is larger than|max-filesize/i.test(raw)) {
    return 'حجم الملف أكبر من الحد المسموح في الموقع.';
  }
  if (/is live|live event|premieres in/i.test(raw)) {
    return 'البث المباشر غير مدعوم. استخدم فيديو منشوراً.';
  }
  if (/ENOENT|spawn .* ENOENT/i.test(raw)) {
    return 'أداة التنزيل غير مثبتة على الخادم.';
  }
  if (/timed out|ETIMEDOUT|timeout|Read timed out/i.test(raw)) {
    return 'انتهت مهلة الاتصال بيوتيوب. أعد المحاولة.';
  }
  if (/HTTP Error 429|Too Many Requests/i.test(raw)) {
    return 'يوتيوب يحدّ الطلبات الآن. انتظر دقيقة وأعد المحاولة.';
  }
  if (/Unable to download webpage|getaddrinfo|ENOTFOUND|ECONNREFUSED/i.test(raw)) {
    return 'تعذّر الوصول إلى يوتيوب من الخادم. أعد المحاولة بعد قليل.';
  }
  return 'تعذّر إكمال العملية. أعد المحاولة بعد قليل.';
}

/* ------------------------------------------------------------------ *
 * Player clients
 * ------------------------------------------------------------------ */

const DEFAULT_CHAINS = [
  ['default'],
  ['web'],
  ['web_embedded'],
  ['android_vr'],
  ['ios'],
  ['android'],
];

function clientChains() {
  const raw = String(process.env.QATFA_CLIENTS || '').trim();
  if (!raw) return DEFAULT_CHAINS;
  return raw
    .split(';')
    .map((chain) => chain.split(',').map((part) => part.trim()).filter(Boolean))
    .filter((chain) => chain.length > 0);
}

const chainState = { preferred: 0, until: 0 };

function orderedChains() {
  const chains = clientChains();
  if (Date.now() > chainState.until) return chains;
  const index = Math.min(chainState.preferred, chains.length - 1);
  return [chains[index], ...chains.filter((_, i) => i !== index)];
}

function markChain(index) {
  chainState.preferred = index;
  chainState.until = Date.now() + 10 * 60 * 1000;
}

function potEnabled() {
  const raw = String(process.env.QATFA_POT || '').trim();
  if (!raw) return true;
  return /^(1|true|yes|on)$/i.test(raw);
}

/**
 * Tunnel first (WARP or a configured proxy), then a direct attempt. Cloudflare
 * sometimes tarpits the tunnel for a single video, and the datacenter IP may
 * still pass, so neither path is trusted on its own.
 */
function proxyPlan() {
  const proxy = String(process.env.QATFA_PROXY || '').trim();
  return proxy ? [proxy, ''] : [''];
}

/** YouTube's player JS must be executed to unlock the full format ladder. */
function jsRuntimeArgs() {
  const value = String(process.env.QATFA_JS_RUNTIMES || 'node').trim();
  if (!value || /^(0|false|off|none)$/i.test(value)) return [];
  return ['--js-runtimes', value];
}

function youtubeArgs(
  chain,
  { pot = potEnabled(), proxy = String(process.env.QATFA_PROXY || '').trim() } = {},
) {
  const parts = [`player_client=${chain.join(',')}`];
  // The PO-token plugin keeps yt-dlp waiting on the provider and, on this host,
  // ends up filtering every format away. tv_embedded/android_vr work without
  // tokens, so only fetch them when explicitly enabled.
  parts.push(pot ? 'formats=missing_pot,duplicate;fetch_pot=always' : 'fetch_pot=never');
  const args = ['--extractor-args', `youtube:${parts.join(';')}`];
  const cookies = cookiesFile();
  if (cookies) args.push('--cookies', cookies);
  const tunnel = String(proxy || '').trim();
  if (tunnel) {
    args.push('--proxy', tunnel);
    // WARP's IPv6 path is unreliable from some hosts; IPv4 is also what the
    // SOCKS5 readiness probe uses.
    args.push('--force-ipv4');
  }
  if (/^(1|true|yes|on)$/i.test(String(process.env.QATFA_IPV6 || '').trim())) args.push('--force-ipv6');
  args.push(...jsRuntimeArgs());
  return args;
}

let resolvedCookies = null;

/** QATFA_COOKIES may be a file path or the Netscape file itself, base64 encoded. */
function cookiesFile() {
  if (resolvedCookies && fs.existsSync(resolvedCookies)) return resolvedCookies;
  const raw = String(process.env.QATFA_COOKIES || '').trim();
  if (!raw) return null;
  if (fs.existsSync(raw)) {
    resolvedCookies = raw;
    return resolvedCookies;
  }
  if (raw.length > 120 && !/\s/.test(raw)) {
    try {
      const file = path.join(DATA_DIR, 'cookies.txt');
      fs.writeFileSync(file, Buffer.from(raw, 'base64'), { mode: 0o600 });
      resolvedCookies = file;
      return resolvedCookies;
    } catch {
      return null;
    }
  }
  return null;
}

/** Borrow a real browser TLS fingerprint; helps on flagged datacenter IPs. */
function impersonateArgs() {
  const value = String(process.env.QATFA_IMPERSONATE || '').trim();
  if (!value || /^(0|false|off|no|none)$/i.test(value)) return [];
  return ['--impersonate', value];
}

function ffmpegArgs() {
  const dir = ffmpegDir();
  return dir ? ['--ffmpeg-location', dir] : [];
}

/* ------------------------------------------------------------------ *
 * Metadata
 * ------------------------------------------------------------------ */

const infoCache = new Map();
const INFO_TTL_MS = 45 * 60 * 1000;

// YouTube answers a burst of metadata probes with a login wall, so probes are
// throttled to a small number of concurrent yt-dlp processes.
const PROBE_CONCURRENCY = 2;
let probeActive = 0;
const probeQueue = [];

async function withProbeSlot(task) {
  if (probeActive >= PROBE_CONCURRENCY) {
    await new Promise((resolve) => probeQueue.push(resolve));
  }
  probeActive += 1;
  try {
    return await task();
  } finally {
    probeActive -= 1;
    const next = probeQueue.shift();
    if (next) next();
  }
}
// The client that produced the best ladder for a video is the one most likely
// to hand back the same formats when the download starts.
const chainFor = new Map();
// The network route (tunnel or direct) that answered for this video.
const routeFor = new Map();
// Reusing the extracted info JSON avoids a second player request per job, which
// is what triggers YouTube's "confirm you're not a bot" wall.
const infoFiles = new Map();
const INFO_DIR = path.join(DATA_DIR, 'cache', 'info');

// YouTube counts every yt-dlp spawn as a request. Starting them back to back is
// what flips a healthy IP into "confirm you're not a bot", so starts are spaced.
const MIN_SPAWN_GAP_MS = 2500;
let lastSpawnAt = 0;
let spawnChain = Promise.resolve();

async function paceSpawn() {
  const run = spawnChain.then(async () => {
    const wait = lastSpawnAt + MIN_SPAWN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastSpawnAt = Date.now();
  });
  spawnChain = run.catch(() => {});
  await run;
}

function metaPath(id) {
  return path.join(INFO_DIR, `${id}.meta.json`);
}

/** Info JSON kept on the volume, so a restart does not repay the probe cost. */
function cachedInfoFile(id) {
  if (!id) return null;
  const known = infoFiles.get(id);
  const file = known?.file || path.join(INFO_DIR, `${id}.json`);
  try {
    const stat = fs.statSync(file);
    if (Date.now() - stat.mtimeMs > INFO_TTL_MS) return null;
    infoFiles.set(id, { at: stat.mtimeMs, file });
    return file;
  } catch {
    return null;
  }
}

function cachedInfo(id) {
  const hit = infoCache.get(id);
  if (hit && Date.now() - hit.at < INFO_TTL_MS) return hit.info;
  const file = cachedInfoFile(id);
  if (!file) return null;
  try {
    const info = JSON.parse(fs.readFileSync(file, 'utf8'));
    infoCache.set(id, { at: Date.now(), info });
    try {
      const meta = JSON.parse(fs.readFileSync(metaPath(id), 'utf8'));
      if (Array.isArray(meta.chain)) chainFor.set(id, meta.chain);
      if (typeof meta.proxy === 'string') routeFor.set(id, meta.proxy);
    } catch {
      // Older cache entries have no route hint.
    }
    return info;
  } catch {
    return null;
  }
}

export async function readInfo(url, job = null, { force = false } = {}) {
  const id = videoIdFrom(url);
  if (!force && id) {
    const hit = cachedInfo(id);
    if (hit) return hit;
  }

  // YouTube serves a different (sometimes 360p-only) format ladder per client
  // and per IP reputation. Try a few clients and keep the richest ladder
  // instead of trusting the first one that answers.
  const base = clientChains();
  const chains = orderedChains();
  const proxies = proxyPlan();
  const started = Date.now();
  const maxAttempts = Math.min(4, 2 * proxies.length);
  let best = null;
  let lastError = null;
  let attempts = 0;

  search: for (const proxy of proxies) {
    for (const chain of chains) {
      if (attempts >= maxAttempts) break search;
      if (attempts > 0 && Date.now() - started > 60_000) break search;
      if (job?.status && !['running', 'queued'].includes(job.status)) {
        throw new ToolError('أُلغي التنزيل.', 499, 'cancelled');
      }
      attempts += 1;

      const args = [
        '--ignore-config',
        '-J',
        '--no-warnings',
        '--no-playlist',
        '--no-colors',
        '--socket-timeout',
        '25',
        '--retries',
        '1',
        '--extractor-retries',
        '1',
        ...youtubeArgs(chain, { proxy }),
        ...impersonateArgs(),
        ...ffmpegArgs(),
        url,
      ];
      try {
        await paceSpawn();
        const stdout = await withProbeSlot(() => runTool(args, { job, timeoutMs: 45_000, maxBuffer: 48 * 1024 * 1024 }));
        const info = JSON.parse(String(stdout).trim());
        if (!info || typeof info !== 'object' || Array.isArray(info)) throw new Error('bad metadata');
        const { max } = ladderScore(info);
        if (!best || max > best.max) {
          best = { info, max, chain, proxy };
        }
        if (max >= 720) break search;
        if (best && max <= best.max && attempts > 1) break;
      } catch (error) {
        lastError = error;
        if (job?.status === 'cancelled') throw error;
        if (error instanceof ToolError && error.code === 'timeout') continue;
      }
    }
  }

  if (best) {
    if (id) infoCache.set(id, { at: Date.now(), info: best.info });
    if (id) chainFor.set(id, best.chain);
    if (id) routeFor.set(id, best.proxy);
    // Only a full ladder is worth keeping on disk for 45 minutes; a 360p-only
    // answer must not stick, since the next attempt may get the full one.
    if (id && best.max >= 720) {
      try {
        fs.mkdirSync(INFO_DIR, { recursive: true });
        const file = path.join(INFO_DIR, `${id}.json`);
        fs.writeFileSync(file, JSON.stringify(best.info));
        fs.writeFileSync(metaPath(id), JSON.stringify({ chain: best.chain, proxy: best.proxy, at: Date.now() }));
        infoFiles.set(id, { at: Date.now(), file });
      } catch {
        // Re-extracting is still possible when the cache cannot be written.
      }
    }
    const index = base.findIndex((entry) => entry.join(',') === best.chain.join(','));
    if (index >= 0) markChain(index);
    return best.info;
  }

  throw lastError instanceof ToolError
    ? lastError
    : new ToolError('تعذّر قراءة بيانات الفيديو من يوتيوب.', 502, 'metadata');
}

function ladderScore(info) {
  const heights = new Set();
  for (const format of info?.formats || []) {
    const height = Number(format?.height);
    if (Number.isFinite(height) && height > 0) heights.add(Math.round(height));
  }
  const max = heights.size ? Math.max(...heights) : 0;
  return { max, count: heights.size };
}

/** Diagnostic only: run one metadata probe per client to see the real ladder. */
export async function probeClients(url, clients, impersonate = null) {
  const list = Array.isArray(clients) && clients.length
    ? clients
    : ['tv_embedded', 'android_vr', 'default', 'android', 'mweb', 'web', 'web_safari', 'tv', 'ios'];
  const imp = impersonate === null ? impersonateArgs() : impersonate ? ['--impersonate', 'chrome'] : [];
  const out = [];
  for (const client of list.slice(0, 16)) {
    const args = [
      '--ignore-config',
      '-J',
      '--no-warnings',
      '--no-playlist',
      '--no-colors',
      '--socket-timeout',
      '10',
      '--retries',
      '1',
      '--extractor-retries',
      '1',
      '--extractor-args',
      `youtube:player_client=${client};formats=missing_pot,duplicate`,
      ...imp,
      ...ffmpegArgs(),
      url,
    ];
    const started = Date.now();
    try {
      const stdout = await runTool(args, { timeoutMs: 20_000, maxBuffer: 64 * 1024 * 1024 });
      const info = JSON.parse(String(stdout).trim());
      const heights = [...new Set((info.formats || []).filter((f) => Number(f.height) > 0).map((f) => Math.round(f.height)))].sort((a, b) => b - a);
      out.push({ client, ok: true, heights, formats: (info.formats || []).length, ms: Date.now() - started });
    } catch (error) {
      out.push({ client, ok: false, error: cleanToolError(error), ms: Date.now() - started });
    }
  }
  return out;
}

function finite(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function hasCodec(value) {
  return typeof value === 'string' && value.length > 0 && value !== 'none';
}

function estimateBytes(format, duration) {
  const direct = finite(format.filesize) || finite(format.filesize_approx);
  if (direct) return direct;
  const tbr = finite(format.tbr) || finite(format.vbr) || finite(format.abr);
  if (tbr && duration) return Math.round((tbr * 1000 * duration) / 8);
  return null;
}

function formatRank(format) {
  const height = finite(format.height) || 0;
  const fps = finite(format.fps) || 0;
  const tbr = finite(format.tbr) || 0;
  const avc = String(format.vcodec || '').startsWith('avc') ? 1 : 0;
  const mp4 = format.ext === 'mp4' ? 1 : 0;
  return height * 1e9 + fps * 1e6 + tbr * 1e3 + avc * 100 + mp4 * 10;
}

export function normalizeInfo(info, id) {
  const duration = finite(info.duration) ? Math.round(info.duration) : null;
  const formats = Array.isArray(info.formats) ? info.formats.filter((f) => f && typeof f === 'object') : [];
  const videos = formats.filter((f) => hasCodec(f.vcodec) && finite(f.height));
  const audios = formats.filter((f) => !hasCodec(f.vcodec) && hasCodec(f.acodec));

  const bestAudio =
    [...audios].filter((f) => f.ext === 'm4a').sort((a, b) => formatRank(b) - formatRank(a))[0] ||
    [...audios].sort((a, b) => formatRank(b) - formatRank(a))[0] ||
    null;
  const audioBytes = bestAudio ? estimateBytes(bestAudio, duration) : null;

  const byHeight = new Map();
  for (const format of videos) {
    const height = Math.round(Number(format.height));
    const current = byHeight.get(height);
    if (!current || formatRank(format) > formatRank(current)) byHeight.set(height, format);
  }

  const videoFormats = [...byHeight.entries()]
    .sort((a, b) => b[0] - a[0])
    .filter(([height]) => height >= 144 && height <= 4320)
    .slice(0, 8)
    .map(([height, format]) => {
      const bytes = estimateBytes(format, duration);
      return {
        height,
        fps: finite(format.fps),
        ext: 'mp4',
        sizeBytes: bytes && audioBytes ? bytes + audioBytes : bytes,
        note: height >= 2160 ? '4K' : height >= 1440 ? '2K' : null,
      };
    });

  const chapters = (Array.isArray(info.chapters) ? info.chapters : [])
    .filter((chapter) => chapter && finite(chapter.start_time) !== null)
    .slice(0, 80)
    .map((chapter) => ({
      title: String(chapter.title || '').slice(0, 160),
      start: Math.max(0, Number(chapter.start_time)),
      end: finite(chapter.end_time) ? Math.max(0, Number(chapter.end_time)) : null,
    }));

  return {
    id,
    url: `https://www.youtube.com/watch?v=${id}`,
    title: String(info.title || 'فيديو يوتيوب').slice(0, 300),
    channel: String(info.uploader || info.channel || '').slice(0, 200) || null,
    duration,
    thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    isLive: Boolean(info.is_live),
    viewCount: finite(info.view_count),
    uploadDate: typeof info.upload_date === 'string' ? info.upload_date : null,
    heights: videoFormats.map((format) => format.height),
    formats: videoFormats,
    audio: {
      available: Boolean(bestAudio),
      codec: bestAudio?.acodec || null,
      sizeBytes: audioBytes,
    },
    chapters,
    extractor: typeof info.extractor_key === 'string' ? info.extractor_key.slice(0, 60) : null,
  };
}

export async function probeUrl(value, job = null) {
  const id = videoIdFrom(value);
  if (!id) throw new ToolError('الرابط غير صالح. الصق رابط فيديو من يوتيوب.', 400, 'bad_url');
  const info = await readInfo(`https://www.youtube.com/watch?v=${id}`, job);
  const normalized = normalizeInfo(info, id);
  if (normalized.duration && normalized.duration > LIMITS.maxSourceSeconds) {
    throw new ToolError('هذا الفيديو أطول من الحد المسموح (4 ساعات).', 400, 'too_long');
  }
  return normalized;
}

/* ------------------------------------------------------------------ *
 * Search
 * ------------------------------------------------------------------ */

const searchCache = new Map();

function toSearchItem(entry) {
  const id = videoIdFrom(entry?.id || entry?.url || '');
  if (!id) return null;
  const duration = finite(entry.duration) ? Math.round(entry.duration) : null;
  return {
    id,
    url: `https://www.youtube.com/watch?v=${id}`,
    title: String(entry.title || 'فيديو يوتيوب').slice(0, 200),
    channel: String(entry.uploader || entry.channel || '').slice(0, 160) || null,
    duration,
    thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
  };
}

export async function searchVideos(query, limit = 24) {
  const q = String(query || '').trim().slice(0, 200);
  if (!q) return [];
  const count = Math.min(Math.max(Math.round(limit) || 24, 1), 40);
  const key = `${q.toLowerCase()}:${count}`;
  const hit = searchCache.get(key);
  if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.items;

  const chain = orderedChains()[0];
  const args = [
    '--ignore-config',
    '--flat-playlist',
    '--dump-json',
    '--no-warnings',
    '--no-colors',
    '--ignore-errors',
    '--socket-timeout',
    '12',
    '--retries',
    '1',
    '--extractor-retries',
    '1',
    '--playlist-end',
    String(count),
    ...youtubeArgs(chain, { pot: false }),
    ...impersonateArgs(),
    `ytsearch${count}:${q}`,
  ];

  const stdout = await runTool(args, { timeoutMs: 45_000, maxBuffer: 24 * 1024 * 1024 });
  const items = String(stdout)
    .split('\n')
    .filter((line) => line.trim().startsWith('{'))
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .map(toSearchItem)
    .filter(Boolean);

  searchCache.set(key, { at: Date.now(), items });
  if (searchCache.size > 200) searchCache.delete(searchCache.keys().next().value);
  return items;
}

export async function suggest(query) {
  const q = String(query || '').trim().slice(0, 120);
  if (!q) return [];
  const url = `https://suggestqueries.google.com/complete/search?client=firefox&hl=ar&ds=yt&q=${encodeURIComponent(q)}`;
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(3500),
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; qatfa/1.0)' },
    });
    if (!response.ok) return [];
    const payload = await response.json();
    const list = Array.isArray(payload?.[1]) ? payload[1] : [];
    return list.filter((item) => typeof item === 'string').slice(0, 8);
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ *
 * Download
 * ------------------------------------------------------------------ */

export function stamp(seconds) {
  const totalMs = Math.round(Math.max(0, Number(seconds) || 0) * 1000);
  const hours = Math.floor(totalMs / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const millis = totalMs % 1000;
  return `${[hours, minutes, secs].map((part) => String(part).padStart(2, '0')).join(':')}.${String(millis).padStart(3, '0')}`;
}

function videoSelector(height) {
  // Exact height: never let a fallback client silently downgrade the quality.
  const cap = height ? `[height=${height}]` : '';
  return [
    `bv*${cap}[vcodec^=avc][ext=mp4]+ba[acodec^=mp4a][ext=m4a]`,
    `bv*${cap}[vcodec^=av01][ext=mp4]+ba[acodec^=mp4a][ext=m4a]`,
    `bv*${cap}[ext=mp4]+ba[ext=m4a]`,
    `bv*${cap}+ba`,
    `b${cap}`,
  ].join('/');
}

function progressFrom(line, job) {
  if (!line.startsWith('QATFA|')) return false;
  const [, percent, speed, eta, downloaded, total] = line.split('|');
  const value = Number.parseFloat(percent);
  if (Number.isFinite(value)) job.percent = Math.min(99.4, Math.max(job.percent || 0, value));
  if (speed && speed !== 'NA' && speed !== 'Unknown') job.speed = speed.trim();
  if (eta && eta !== 'NA' && eta !== 'Unknown') job.eta = eta.trim();
  const bytes = Number(downloaded);
  if (Number.isFinite(bytes) && bytes > 0) job.downloadedBytes = bytes;
  const estimated = Number(total);
  if (Number.isFinite(estimated) && estimated > 0) job.totalBytes = estimated;
  job.phase = 'downloading';
  return true;
}

export async function downloadMedia(job) {
  const settings = job.settings || {};
  const height = job.kind === 'video' ? Number(job.height) || null : null;
  const workDir = job.workDir;
  const output = path.join(workDir, 'clip.%(ext)s');

  const videoKey = videoIdFrom(job.url) || '';
  const infoPath = videoKey ? cachedInfoFile(videoKey) : null;

  const buildArgs = (chain, fromInfo = false, proxy = undefined) => {
    const args = [
      '--ignore-config',
      '--no-playlist',
      '--newline',
      '--no-warnings',
      '--no-colors',
      '--no-simulate',
      '--retries',
      '5',
      '--fragment-retries',
      '5',
      '--concurrent-fragments',
      String(LIMITS.fragments),
      '--socket-timeout',
      '30',
      '--windows-filenames',
      '--match-filters',
      `!is_live & duration <= ${LIMITS.maxSourceSeconds}`,
      '--max-filesize',
      String(LIMITS.maxFileMb * 1024 * 1024),
      '--progress-template',
      'download:QATFA|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s|%(progress.downloaded_bytes)s|%(progress.total_bytes_estimate)s',
      ...youtubeArgs(chain, { proxy }),
      ...impersonateArgs(),
      ...ffmpegArgs(),
      '-o',
      output,
    ];

    if (job.kind === 'audio') {
      // m4a (DASH) sections are frame-accurate; webm/opus sections are aligned
      // to ~10s chunks and would start early, so prefer m4a and force a
      // re-encode at the cut points when a section is requested.
      if (job.audioFormat === 'm4a') {
        args.push('-f', 'ba[ext=m4a]/ba/b', '--remux-video', 'm4a');
      } else {
        args.push('-x', '--audio-format', 'mp3', '--audio-quality', '0', '-f', 'ba[ext=m4a]/ba/b');
      }
    } else {
      args.push('-f', videoSelector(height), '--merge-output-format', 'mp4');
    }

    if (Number.isFinite(job.start) && Number.isFinite(job.end) && job.end > job.start) {
      args.push('--download-sections', `*${stamp(job.start)}-${stamp(job.end)}`);
      if (settings.trimMode === 'exact' || job.kind === 'audio') args.push('--force-keyframes-at-cuts');
    }
    if (fromInfo && infoPath) args.push('--load-info-json', infoPath);
    else args.push(job.url);
    return args;
  };

  const all = orderedChains();
  const wanted = chainFor.get(videoIdFrom(job.url) || '') || null;
  const preferred = wanted
    ? [wanted, ...all.filter((chain) => chain.join(',') !== wanted.join(','))]
    : job.kind === 'video' && height && height > 480
      ? [...all].sort((a, b) => (a.includes('default') ? -1 : 0) - (b.includes('default') ? -1 : 0))
      : all;
  const chains = preferred.slice(0, 4);

  let lastError = null;
  const modes = infoPath ? [true, false] : [false];
  const route = videoKey ? routeFor.get(videoKey) : undefined;
  const routes = [...proxyPlan()].sort((a, b) => (a === route ? -1 : 0) - (b === route ? -1 : 0));
  const attempts = [];
  for (const chain of chains) {
    for (const fromInfo of modes) {
      for (const proxy of routes) attempts.push({ chain, fromInfo, proxy });
    }
  }
  for (const { chain, fromInfo, proxy } of attempts.slice(0, 8)) {
    if (job.status !== 'running') throw new ToolError('أُلغي التنزيل.', 499, 'cancelled');
    if (fromInfo && job.percent > 0) {
      // A previous attempt already started downloading; restart cleanly.
      job.percent = 0;
    }
    try {
      await paceSpawn();
      await runTool(buildArgs(chain, fromInfo, proxy), {
          job,
          timeoutMs: LIMITS.jobTimeoutMs,
          maxBuffer: 8 * 1024 * 1024,
          captureStdout: false,
          onLine: (line) => {
            const text = line.trim();
            if (!text) return;
            if (progressFrom(text, job)) return;
            const percent = /\[download\]\s+(\d+(?:\.\d+)?)%/.exec(text);
            if (percent) {
              job.percent = Math.min(99.4, Math.max(job.percent || 0, Number(percent[1])));
              job.speed = /at\s+([\d.]+\s*\w+\/s)/.exec(text)?.[1] || job.speed;
              job.eta = /ETA\s+([\d:]+)/.exec(text)?.[1] || job.eta;
              job.phase = 'downloading';
              return;
            }
          if (/^\[(Merger|ExtractAudio|VideoConvertor|VideoRemuxer|FixupM3u8|FixupM4a)\]/.test(text)) {
            job.percent = Math.max(job.percent || 0, 99);
            job.phase = text.startsWith('[Merger]')
              ? 'merging'
              : text.startsWith('[ExtractAudio]')
                ? 'audio'
                : 'finalizing';
          }
        },
      });
      return;
    } catch (error) {
      lastError = error;
      if (job.status !== 'running') throw error;
      if (error instanceof ToolError && ['cancelled', 'timeout'].includes(error.code)) throw error;
      job.percent = 0;
      job.speed = null;
      job.eta = null;
      job.downloadedBytes = 0;
      job.totalBytes = 0;
      try {
        for (const name of fs.readdirSync(workDir)) {
          fs.rmSync(path.join(workDir, name), { recursive: true, force: true });
        }
      } catch {
        // The next attempt can still start.
      }
    }
  }

  throw lastError || new ToolError('تعذّر تنزيل هذا الفيديو.', 502);
}

export function pickProduced(workDir, kind) {
  let names = [];
  try {
    names = fs.readdirSync(workDir);
  } catch {
    return null;
  }
  const allowed = /\.(mp3|m4a|aac|wav|ogg|opus|flac|mp4|webm|mkv|mov)$/i;
  const preferred = kind === 'audio' ? ['.mp3', '.m4a', '.aac', '.opus', '.ogg', '.wav'] : ['.mp4', '.webm', '.mkv', '.mov'];
  const files = names
    .map((name) => path.join(workDir, name))
    .filter((file) => allowed.test(file))
    .filter((file) => {
      try {
        return fs.statSync(file).isFile() && fs.statSync(file).size > 0;
      } catch {
        return false;
      }
    })
    .sort((a, b) => {
      const rank = (file) => {
        const index = preferred.indexOf(path.extname(file).toLowerCase());
        return index < 0 ? preferred.length : index;
      };
      return rank(a) - rank(b);
    });
  return files[0] || null;
}
