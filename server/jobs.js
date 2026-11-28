import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { LIMITS, TMP_DIR, DATA_DIR } from './paths.js';
import { addSong, getSong, publicSong } from './library.js';
import { ensureOwnerDirs } from './owners.js';
import { getSettings } from './settings.js';
import { cacheCover } from './art.js';
import {
  ToolError,
  canonicalUrl,
  downloadMedia,
  pickProduced,
  probeUrl,
  stamp,
  videoIdFrom,
} from './ytdlp.js';

const jobs = new Map();
const queue = [];
const active = new Set();
const streams = new Set();
let running = 0;

const MAX_HISTORY = 80;
const daily = new Map();
const hourly = new Map();

/* ------------------------------------------------------------------ *
 * Events (Server-Sent Events)
 * ------------------------------------------------------------------ */

export function subscribe(req, res, ownerId, jobId = null) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 3000\n\n');

  const client = { res, ownerId, jobId, last: 0 };
  streams.add(client);

  const send = (payload) => {
    try {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    } catch {
      // The connection is gone; cleanup happens on close.
    }
  };

  if (jobId) {
    const job = jobs.get(jobId);
    if (job && job.ownerId === ownerId) send({ type: 'job', job: publicJob(job) });
  } else {
    send({ type: 'snapshot', jobs: listJobs(ownerId) });
  }

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      // Ignored.
    }
  }, 20_000);
  heartbeat.unref?.();

  const close = () => {
    clearInterval(heartbeat);
    streams.delete(client);
  };
  req.on('close', close);
  res.on('close', close);
}

function broadcast(job, force = false) {
  const now = Date.now();
  if (!force && now - job.lastEventAt < 250) return;
  job.lastEventAt = now;
  const payload = `data: ${JSON.stringify({ type: 'job', job: publicJob(job) })}\n\n`;
  for (const client of streams) {
    if (client.ownerId !== job.ownerId) continue;
    if (client.jobId && client.jobId !== job.id) continue;
    try {
      client.res.write(payload);
    } catch {
      streams.delete(client);
    }
  }
}

/* ------------------------------------------------------------------ *
 * Serialisation
 * ------------------------------------------------------------------ */

function publicJob(job) {
  return {
    id: job.id,
    status: job.status,
    phase: job.phase,
    percent: Math.round((job.percent || 0) * 10) / 10,
    speed: job.speed || null,
    eta: job.eta || null,
    downloadedBytes: job.downloadedBytes || 0,
    totalBytes: job.totalBytes || 0,
    kind: job.kind,
    height: job.height,
    audioFormat: job.audioFormat,
    start: job.start,
    end: job.end,
    duration: job.duration,
    title: job.title,
    channel: job.channel,
    thumbnail: job.thumbnail,
    size: job.size || 0,
    songId: job.songId,
    error: job.error,
    errorCode: job.errorCode || null,
    sourceUrl: job.url,
    createdAt: job.createdAt,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    streamUrl: job.songId ? `/api/library/${encodeURIComponent(job.songId)}/file` : null,
    downloadUrl: job.songId ? `/api/library/${encodeURIComponent(job.songId)}/download` : null,
  };
}

export function getJob(ownerId, id) {
  const job = jobs.get(id);
  return job && job.ownerId === ownerId ? publicJob(job) : null;
}

export function listJobs(ownerId) {
  return [...jobs.values()]
    .filter((job) => job.ownerId === ownerId)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, MAX_HISTORY)
    .map(publicJob);
}

/* ------------------------------------------------------------------ *
 * Quotas
 * ------------------------------------------------------------------ */

function dayKey() {
  return new Date().toISOString().slice(0, 10);
}

function hourKey() {
  return new Date().toISOString().slice(0, 13);
}

function checkQuota(ownerId, ip, count) {
  const day = dayKey();
  const owner = daily.get(ownerId);
  const usedToday = owner && owner.day === day ? owner.count : 0;
  if (usedToday + count > LIMITS.dailyJobsPerOwner) {
    throw new ToolError('وصلت إلى الحد اليومي المجاني. جرّب غداً أو استخدم رابطاً آخر.', 429, 'quota_day');
  }

  if (ip) {
    const hour = hourKey();
    const entry = hourly.get(ip);
    const usedHour = entry && entry.hour === hour ? entry.count : 0;
    if (usedHour + count > LIMITS.hourlyJobsPerIp) {
      throw new ToolError('طلبات كثيرة من نفس الشبكة. انتظر قليلاً ثم أعد المحاولة.', 429, 'quota_hour');
    }
  }
}

function commitQuota(ownerId, ip, count) {
  const day = dayKey();
  const owner = daily.get(ownerId);
  daily.set(ownerId, { day, count: (owner && owner.day === day ? owner.count : 0) + count });

  if (ip) {
    const hour = hourKey();
    const entry = hourly.get(ip);
    hourly.set(ip, { hour, count: (entry && entry.hour === hour ? entry.count : 0) + count });
  }

  if (daily.size > 5000) {
    for (const [key, value] of daily) if (value.day !== day) daily.delete(key);
  }
  if (hourly.size > 5000) {
    for (const [key, value] of hourly) if (value.hour !== hour) hourly.delete(key);
  }
}

/* ------------------------------------------------------------------ *
 * Job creation
 * ------------------------------------------------------------------ */

function cleanText(value, max = 240) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;
}

function timeValue(value, label) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new ToolError(`${label} غير صالح.`, 400, 'bad_time');
  return Math.round(number * 1000) / 1000;
}

function normalizeItem(input) {
  const url = canonicalUrl(input?.url);
  const kind = input?.kind === 'audio' ? 'audio' : 'video';
  const height = kind === 'video' ? Math.min(4320, Math.max(144, Number(input?.height) || 1080)) : null;
  const audioFormat = input?.audioFormat === 'm4a' ? 'm4a' : 'mp3';
  const start = timeValue(input?.start, 'وقت البداية');
  const end = timeValue(input?.end, 'وقت النهاية');
  const duration = timeValue(input?.duration, 'مدة الفيديو');
  const title = cleanText(input?.title, 300);
  const channel = cleanText(input?.channel, 200);
  const thumbnail = cleanText(input?.thumbnail, 2048);

  let trimStart = start;
  let trimEnd = end;
  if (trimStart !== null || trimEnd !== null) {
    trimStart = trimStart ?? 0;
    trimEnd = trimEnd ?? duration;
    if (trimEnd === null) throw new ToolError('حدّد نهاية المقطع.', 400, 'bad_time');
    if (trimEnd - trimStart < 0.4) throw new ToolError('المقطع قصير جداً (أقل من نصف ثانية).', 400, 'too_short');
    if (trimEnd - trimStart > LIMITS.maxClipSeconds) {
      throw new ToolError('المقطع أطول من الحد المسموح (ساعة واحدة).', 400, 'too_long');
    }
    if (trimStart >= trimEnd) throw new ToolError('بداية المقطع بعد نهايته.', 400, 'bad_time');
  }

  return {
    url,
    kind,
    height,
    audioFormat,
    start: trimStart,
    end: trimEnd,
    duration,
    title,
    channel,
    thumbnail,
  };
}

export function startJobs(input, ownerId, ip = null) {
  const items = Array.isArray(input?.items) ? input.items : [input];
  if (!items.length) throw new ToolError('لا توجد عناصر للتنزيل.', 400, 'empty');
  if (items.length > 20) throw new ToolError('الحد الأقصى 20 عنصراً في الدفعة.', 400, 'too_many');

  const normalized = items.map(normalizeItem);
  const pendingForOwner = [...jobs.values()].filter(
    (job) => job.ownerId === ownerId && !['done', 'error', 'cancelled'].includes(job.status),
  ).length;
  if (pendingForOwner + normalized.length > LIMITS.maxQueuedPerOwner + LIMITS.maxConcurrentPerOwner) {
    throw new ToolError('قائمة الانتظار ممتلئة. انتظر انتهاء بعض التنزيلات.', 429, 'queue_full');
  }
  if (queue.length + running + normalized.length > LIMITS.maxQueuedGlobal) {
    throw new ToolError('الموقع مزدحم الآن. أعد المحاولة بعد قليل.', 429, 'busy');
  }
  checkQuota(ownerId, ip, normalized.length);

  const settings = getSettings(ownerId);
  const created = [];
  for (const item of normalized) {
    const job = {
      id: randomUUID(),
      ownerId,
      ip,
      ...item,
      settings,
      status: 'queued',
      phase: 'queued',
      percent: 0,
      speed: null,
      eta: null,
      downloadedBytes: 0,
      totalBytes: 0,
      size: 0,
      songId: null,
      error: null,
      errorCode: null,
      createdAt: Date.now(),
      startedAt: null,
      finishedAt: null,
      child: null,
      workDir: null,
      timer: null,
      attempts: 0,
      lastEventAt: 0,
    };
    jobs.set(job.id, job);
    queue.push(job);
    created.push(job);
    broadcast(job, true);
  }

  commitQuota(ownerId, ip, normalized.length);
  trimHistory(ownerId);
  pump();
  return created.map(publicJob);
}

function trimHistory(ownerId) {
  const owned = [...jobs.values()].filter((job) => job.ownerId === ownerId);
  if (owned.length <= MAX_HISTORY) return;
  const removable = owned
    .filter((job) => ['done', 'error', 'cancelled'].includes(job.status))
    .sort((a, b) => a.createdAt - b.createdAt);
  for (const job of removable) {
    if (owned.length <= MAX_HISTORY) break;
    jobs.delete(job.id);
    owned.splice(owned.indexOf(job), 1);
  }
}

/* ------------------------------------------------------------------ *
 * Execution
 * ------------------------------------------------------------------ */

function pump() {
  while (running < LIMITS.maxConcurrent && queue.length) {
    const job = queue.shift();
    if (!job || ['done', 'error', 'cancelled'].includes(job.status)) continue;

    const ownerRunning = [...jobs.values()].filter(
      (item) => item.ownerId === job.ownerId && item.status === 'running',
    ).length;
    if (ownerRunning >= LIMITS.maxConcurrentPerOwner) {
      queue.push(job);
      const anyOther = queue.some((item) => item.ownerId !== job.ownerId);
      if (!anyOther) break;
      continue;
    }

    job.status = 'running';
    job.phase = 'resolving';
    job.startedAt = Date.now();
    job.attempts += 1;
    running += 1;
    broadcast(job, true);

    const promise = runJob(job)
      .catch((error) => failJob(job, error))
      .finally(() => {
        clearTimeout(job.timer);
        cleanupWorkDir(job);
        job.child = null;
        running -= 1;
        active.delete(promise);
        broadcast(job, true);
        pump();
      });
    active.add(promise);
  }
}

function failJob(job, error) {
  if (['done', 'cancelled'].includes(job.status)) return;
  job.status = 'error';
  job.phase = 'error';
  job.error = error instanceof ToolError ? error.message : 'تعذّر إكمال التنزيل. أعد المحاولة.';
  job.errorCode = error instanceof ToolError ? error.code : null;
  job.finishedAt = Date.now();
  if (job.child) job.child.kill?.('SIGKILL');
}

function cleanupWorkDir(job) {
  if (!job.workDir) return;
  try {
    fs.rmSync(job.workDir, { recursive: true, force: true, maxRetries: 2 });
  } catch {
    // Retried by the sweeper.
  }
  job.workDir = null;
}

function sanitize(name) {
  return (
    String(name)
      .replace(/[\\/:*?"<>|]/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[. ]+|[. ]+$/g, '')
      .slice(0, 110)
      .trim() || 'مقطع'
  );
}

function clock(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}m${String(s).padStart(2, '0')}s`;
}

function moveFile(source, dest) {
  try {
    fs.renameSync(source, dest);
  } catch (error) {
    if (error?.code !== 'EXDEV') throw error;
    const partial = `${dest}.${randomUUID()}.part`;
    try {
      fs.copyFileSync(source, partial);
      fs.renameSync(partial, dest);
    } finally {
      fs.rmSync(partial, { force: true });
    }
  }
}

async function runJob(job) {
  const paths = ensureOwnerDirs(job.ownerId);
  const workDir = path.join(TMP_DIR, job.id);
  fs.rmSync(workDir, { recursive: true, force: true });
  fs.mkdirSync(workDir, { recursive: true });
  job.workDir = workDir;

  job.timer = setTimeout(() => {
    if (['done', 'error', 'cancelled'].includes(job.status)) return;
    failJob(job, new ToolError('استغرق التنزيل وقتاً أطول من المسموح.', 504, 'timeout'));
    if (job.child) job.child.kill?.('SIGKILL');
  }, LIMITS.jobTimeoutMs);
  job.timer.unref?.();

  const info = await probeUrl(job.url, job);
  if (job.status !== 'running') return;
  if (info.isLive) throw new ToolError('البث المباشر غير مدعوم.', 400, 'live');
  if (!info.duration) throw new ToolError('تعذّر تحديد مدة الفيديو.', 502, 'no_duration');
  if (info.duration > LIMITS.maxSourceSeconds) {
    throw new ToolError('هذا الفيديو أطول من الحد المسموح.', 400, 'too_long');
  }

  job.title = job.title || info.title;
  job.channel = job.channel || info.channel;
  job.thumbnail = info.thumbnail;
  job.duration = info.duration;
  if (job.end === null && job.start !== null) job.end = Math.min(info.duration, job.start + LIMITS.maxClipSeconds);
  if (job.start !== null && job.end !== null) {
    if (job.start >= info.duration) throw new ToolError('بداية المقطع بعد نهاية الفيديو.', 400, 'bad_time');
    job.end = Math.min(job.end, info.duration);
    if (job.end - job.start < 0.4) throw new ToolError('المقطع قصير جداً.', 400, 'too_short');
    if (job.end - job.start > LIMITS.maxClipSeconds) {
      throw new ToolError('المقطع أطول من الحد المسموح.', 400, 'too_long');
    }
  }

  const clipLength =
    job.start !== null && job.end !== null ? job.end - job.start : info.duration;

  if (job.kind === 'video' && job.height) {
    const target = info.formats.find((format) => format.height === Number(job.height));
    if (!target) {
      throw new ToolError('هذه الجودة لم تعد متاحة لهذا الفيديو. اختر جودة أخرى.', 409, 'quality');
    }
    const estimate = target.sizeBytes
      ? Math.round((target.sizeBytes * clipLength) / Math.max(1, info.duration))
      : null;
    if (estimate && estimate > LIMITS.maxFileMb * 1024 * 1024) {
      throw new ToolError(
        `الحجم المتوقع (${Math.ceil(estimate / 1048576)} م.ب) أكبر من الحد المسموح (${LIMITS.maxFileMb} م.ب). اختر جودة أقل أو اقتطع جزءاً أقصر.`,
        413,
        'too_large',
      );
    }
  }

  if (job.kind === 'audio') {
    const estimate =
      job.audioFormat === 'mp3'
        ? Math.round((clipLength * 320_000) / 8)
        : info.audio.sizeBytes
          ? Math.round((info.audio.sizeBytes * clipLength) / Math.max(1, info.duration))
          : null;
    if (estimate && estimate > LIMITS.maxFileMb * 1024 * 1024) {
      throw new ToolError(
        `الحجم المتوقع (${Math.ceil(estimate / 1048576)} م.ب) أكبر من الحد المسموح. اقتطع جزءاً أقصر.`,
        413,
        'too_large',
      );
    }
  }

  try {
    const stat = fs.statfsSync(DATA_DIR);
    const free = Number(stat.bavail) * Number(stat.bsize);
    if (Number.isFinite(free) && free > 0 && free < 150 * 1024 * 1024) {
      throw new ToolError('مساحة الخادم ممتلئة مؤقتاً. أعد المحاولة بعد قليل.', 507, 'no_space');
    }
  } catch (error) {
    if (error instanceof ToolError) throw error;
  }

  job.phase = 'downloading';
  broadcast(job, true);

  await downloadMedia(job);
  if (job.status !== 'running') return;

  const produced = pickProduced(workDir, job.kind);
  if (!produced) throw new ToolError('لم يُنتج أي ملف. أعد المحاولة.', 500, 'no_output');

  const ext = path.extname(produced).toLowerCase();
  const size = fs.statSync(produced).size;
  if (size <= 0) throw new ToolError('الملف الناتج فارغ.', 500, 'empty_output');
  if (size > LIMITS.maxFileMb * 1024 * 1024) {
    throw new ToolError('حجم الملف أكبر من الحد المسموح.', 413, 'too_large');
  }

  job.phase = 'finalizing';
  job.percent = 100;
  broadcast(job, true);

  const base = sanitize(job.title || 'مقطع');
  const rangeTag =
    job.start !== null && job.end !== null ? ` [${clock(job.start)}-${clock(job.end)}]` : '';
  const songId = randomUUID();
  let dest = path.join(paths.studioDir, `${base}${rangeTag}${ext}`);
  let counter = 2;
  while (fs.existsSync(dest)) {
    dest = path.join(paths.studioDir, `${base}${rangeTag} (${counter})${ext}`);
    counter += 1;
  }
  moveFile(produced, dest);

  let thumbnail = job.thumbnail;
  if (job.settings.saveThumbnails && thumbnail) {
    thumbnail = (await cacheCover(job.ownerId, songId, thumbnail)) || thumbnail;
  }

  const clipDuration = job.start !== null && job.end !== null ? job.end - job.start : job.duration;
  const song = addSong(job.ownerId, {
    id: songId,
    title: job.title,
    channel: job.channel,
    kind: job.kind,
    height: job.height,
    ext,
    size,
    duration: clipDuration,
    sourceDuration: info.duration,
    clipped: job.start !== null || job.end !== null,
    clipStart: job.start ?? 0,
    clipEnd: job.end ?? job.duration,
    sourceUrl: job.url,
    thumbnail,
    file: dest,
  });

  job.songId = song.id;
  job.size = size;
  job.thumbnail = thumbnail;
  job.status = 'done';
  job.phase = 'done';
  job.percent = 100;
  job.finishedAt = Date.now();
  job.error = null;
}

/* ------------------------------------------------------------------ *
 * Controls
 * ------------------------------------------------------------------ */

export function cancelJob(ownerId, id) {
  const job = jobs.get(id);
  if (!job || job.ownerId !== ownerId) return null;
  if (['done', 'error', 'cancelled'].includes(job.status)) return publicJob(job);

  job.status = 'cancelled';
  job.phase = 'cancelled';
  job.error = 'أُلغي التنزيل.';
  job.finishedAt = Date.now();
  clearTimeout(job.timer);

  const index = queue.indexOf(job);
  if (index >= 0) {
    queue.splice(index, 1);
    cleanupWorkDir(job);
  } else if (job.child) {
    void job.child.kill?.('SIGKILL');
  }
  broadcast(job, true);
  pump();
  return publicJob(job);
}

export function retryJob(ownerId, id, ip = null) {
  const job = jobs.get(id);
  if (!job || job.ownerId !== ownerId) return null;
  return startJobs(
    {
      items: [
        {
          url: job.url,
          kind: job.kind,
          height: job.height,
          audioFormat: job.audioFormat,
          start: job.start,
          end: job.end,
          duration: job.duration,
          title: job.title,
          channel: job.channel,
        },
      ],
    },
    ownerId,
    ip,
  )[0];
}

export function removeJob(ownerId, id) {
  const job = jobs.get(id);
  if (!job || job.ownerId !== ownerId) return false;
  if (!['done', 'error', 'cancelled'].includes(job.status)) cancelJob(ownerId, id);
  jobs.delete(id);
  return true;
}

export function jobStats() {
  return {
    running,
    queued: queue.length,
    total: jobs.size,
    streams: streams.size,
  };
}

export async function shutdownJobs() {
  queue.length = 0;
  for (const job of jobs.values()) {
    if (!['done', 'error', 'cancelled'].includes(job.status)) cancelJob(job.ownerId, job.id);
  }
  await Promise.allSettled([...active]);
  for (const client of streams) {
    try {
      client.res.end();
    } catch {
      // Ignored.
    }
  }
  streams.clear();
}

export { getSong, publicSong, stamp, videoIdFrom };
