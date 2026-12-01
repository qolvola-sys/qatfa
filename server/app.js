import fs from 'node:fs';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import express from 'express';
import compression from 'compression';
import { LIMITS, PUBLIC_DIR, VERSION } from './paths.js';
import { ownerMiddleware } from './owners.js';
import { publicSettings, saveSettings } from './settings.js';
import { getSong, publicSong, removeSong, resolveOwnedFile, snapshot, updateSong } from './library.js';
import { serveThumbnail, resolveArtFile } from './art.js';
import { canonicalUrl, probeClients, probeUrl, readInfo, searchVideos, suggest, ToolError } from './ytdlp.js';
import {
  cancelJob,
  getJob,
  jobStats,
  listJobs,
  removeJob,
  retryJob,
  startJobs,
  subscribe,
} from './jobs.js';
import { streamFile } from './media.js';

/* ------------------------------------------------------------------ *
 * Tiny in-memory rate limiter
 * ------------------------------------------------------------------ */

function limiter({ max, windowMs, name }) {
  const hits = new Map();
  return (req, res, next) => {
    const key = `${name}:${req.ip || 'unknown'}`;
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || now - entry.start > windowMs) {
      hits.set(key, { start: now, count: 1 });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > max) {
      const retry = Math.ceil((entry.start + windowMs - now) / 1000);
      res.setHeader('Retry-After', String(retry));
      res.status(429).json({ error: 'طلبات كثيرة. انتظر قليلاً ثم أعد المحاولة.', errorCode: 'rate_limit' });
      return;
    }
    next();
  };
}

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(compression({ threshold: 1024 }));
  app.use(express.json({ limit: '128kb' }));

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https://i.ytimg.com https://img.youtube.com",
        "media-src 'self' blob:",
        "frame-src https://www.youtube.com https://www.youtube-nocookie.com",
        "connect-src 'self'",
        "font-src 'self'",
        "worker-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join('; '),
    );
    if (req.path.startsWith('/assets/')) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'qatfa', version: VERSION, ...jobStats() });
  });

  app.use('/api', ownerMiddleware);

  app.get('/api/config', (req, res) => {
    res.json({
      app: 'qatfa',
      version: VERSION,
      limits: {
        maxConcurrent: LIMITS.maxConcurrent,
        maxConcurrentPerOwner: LIMITS.maxConcurrentPerOwner,
        maxClipSeconds: LIMITS.maxClipSeconds,
        maxSourceSeconds: LIMITS.maxSourceSeconds,
        maxFileMb: LIMITS.maxFileMb,
        retentionMs: LIMITS.retentionMs,
        ownerBytes: LIMITS.ownerBytes,
        dailyJobs: LIMITS.dailyJobsPerOwner,
      },
      settings: publicSettings(req.ownerId),
    });
  });

  app.get('/api/settings', (req, res) => {
    res.json({ values: publicSettings(req.ownerId) });
  });

  app.put('/api/settings', (req, res) => {
    res.json({ values: saveSettings(req.ownerId, req.body ?? {}) });
  });

  app.get('/api/library', (req, res) => {
    res.json({ ...snapshot(req.ownerId), settings: publicSettings(req.ownerId) });
  });

  app.patch('/api/library/:id', (req, res) => {
    const song = updateSong(req.ownerId, req.params.id, req.body ?? {});
    if (!song) {
      res.status(404).json({ error: 'العنصر غير موجود.' });
      return;
    }
    res.json({ song });
  });

  app.delete('/api/library/:id', (req, res) => {
    const song = removeSong(req.ownerId, req.params.id);
    if (!song) {
      res.status(404).json({ error: 'العنصر غير موجود.' });
      return;
    }
    res.json({ ok: true });
  });

  function ownedFile(req, res) {
    const song = getSong(req.ownerId, req.params.id);
    if (!song) {
      res.status(404).json({ error: 'العنصر غير موجود.' });
      return null;
    }
    if (Date.now() >= song.expiresAt) {
      res.status(410).json({ error: 'انتهت صلاحية الملف. أعد تنزيله من جديد.', errorCode: 'expired' });
      return null;
    }
    const file = resolveOwnedFile(req.ownerId, song);
    if (!file) {
      res.status(404).json({ error: 'الملف غير متوفر على الخادم.' });
      return null;
    }
    return { song, file };
  }

  app.get('/api/library/:id/file', (req, res) => {
    const owned = ownedFile(req, res);
    if (!owned) return;
    streamFile(req, res, owned.file, { cacheControl: 'private, max-age=600' });
  });

  app.get('/api/library/:id/download', (req, res) => {
    const owned = ownedFile(req, res);
    if (!owned) return;
    streamFile(req, res, owned.file, {
      download: true,
      title: owned.song.title,
      cacheControl: 'no-store',
    });
  });

  app.get('/api/art/:name', (req, res) => {
    const file = resolveArtFile(req.ownerId, req.params.name);
    if (!file) {
      res.status(404).end();
      return;
    }
    streamFile(req, res, file, { cacheControl: 'private, max-age=86400' });
  });

  app.get(
    '/api/thumb',
    limiter({ name: 'thumb', max: 240, windowMs: 60_000 }),
    asyncRoute(async (req, res) => {
      const url = typeof req.query.u === 'string' ? req.query.u : '';
      if (!url) {
        res.status(400).json({ error: 'رابط الصورة مطلوب.' });
        return;
      }
      await serveThumbnail(req, res, url);
    }),
  );

  app.post(
    '/api/resolve',
    limiter({ name: 'resolve', max: 40, windowMs: 60_000 }),
    asyncRoute(async (req, res) => {
      const info = await probeUrl(String(req.body?.url ?? ''));
      res.json({ video: info });
    }),
  );

  app.get(
    '/api/diag/clients',
    asyncRoute(async (req, res) => {
      if (process.env.QATFA_DIAG !== '1' || String(req.query.key || '') !== String(process.env.QATFA_DIAG_KEY || '')) {
        res.status(404).json({ error: 'not found' });
        return;
      }
      const url = canonicalUrl(String(req.query.url || ''));
      if (!url) {
        res.status(400).json({ error: 'bad url' });
        return;
      }
      const clients = String(req.query.clients || '').split(',').map((item) => item.trim()).filter(Boolean);
      const imp = req.query.imp === undefined ? null : req.query.imp === '1';
      res.json({ url, results: await probeClients(url, clients, imp) });
    }),
  );

  app.get(
    '/api/diag/format',
    asyncRoute(async (req, res) => {
      if (process.env.QATFA_DIAG !== '1' || String(req.query.key || '') !== String(process.env.QATFA_DIAG_KEY || '')) {
        res.status(404).json({ error: 'not found' });
        return;
      }
      const url = canonicalUrl(String(req.query.url || ''));
      if (!url) {
        res.status(400).json({ error: 'bad url' });
        return;
      }
      const height = Number(req.query.height) || 1080;
      const info = await readInfo(url, null, { force: true });
      const candidates = (info.formats || [])
        .filter((format) => Math.round(Number(format.height)) === height && format.vcodec && format.vcodec !== 'none')
        .sort((a, b) => String(a.vcodec).localeCompare(String(b.vcodec)));
      const results = [];
      for (const format of candidates.slice(0, 4)) {
        const parsed = new URL(format.url);
        for (const withUa of [false, true]) {
          const headers = { range: 'bytes=0-1023' };
          if (withUa) headers['user-agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36';
          try {
            const response = await fetch(format.url, { headers, signal: AbortSignal.timeout(15_000) });
            const body = Buffer.from(await response.arrayBuffer());
            results.push({
              id: format.format_id,
              codec: format.vcodec,
              ext: format.ext,
              status: response.status,
              bytes: body.length,
              urlIp: parsed.searchParams.get('ip'),
              host: parsed.host,
              ua: withUa,
            });
          } catch (error) {
            results.push({ id: format.format_id, codec: format.vcodec, ua: withUa, error: String(error.message).slice(0, 120) });
          }
        }
      }
      const ips = [];
      for (let i = 0; i < 3; i += 1) {
        try {
          const response = await fetch('https://api.ipify.org', { signal: AbortSignal.timeout(10_000) });
          ips.push((await response.text()).trim());
        } catch {
          ips.push('err');
        }
      }

      const hls = [];
      const hlsFormat = (info.formats || []).find(
        (format) => Math.round(Number(format.height)) === height && String(format.format_id).includes('hls'),
      );
      if (hlsFormat) {
        try {
          const manifestResponse = await fetch(hlsFormat.url, { signal: AbortSignal.timeout(20_000) });
          const manifest = await manifestResponse.text();
          hls.push({ stage: 'manifest', id: hlsFormat.format_id, status: manifestResponse.status, bytes: manifest.length });
          const segments = manifest
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line && !line.startsWith('#'))
            .slice(0, 2);
          for (const segment of segments) {
            try {
              const response = await fetch(segment, { headers: { range: 'bytes=0-1023' }, signal: AbortSignal.timeout(15_000) });
              const body = Buffer.from(await response.arrayBuffer());
              hls.push({ stage: 'segment', status: response.status, bytes: body.length, host: new URL(segment).host });
            } catch (error) {
              hls.push({ stage: 'segment', error: String(error.message).slice(0, 120) });
            }
          }
        } catch (error) {
          hls.push({ stage: 'manifest', error: String(error.message).slice(0, 120) });
        }
      }

      const audio = [];
      const audioFormats = (info.formats || [])
        .filter((format) => format.vcodec === 'none' && format.acodec && format.acodec !== 'none')
        .sort((a, b) => (Number(b.abr) || Number(b.tbr) || 0) - (Number(a.abr) || Number(a.tbr) || 0))
        .slice(0, 4);
      for (const format of audioFormats) {
        try {
          const response = await fetch(format.url, { headers: { range: 'bytes=0-1023' }, signal: AbortSignal.timeout(15_000) });
          const body = Buffer.from(await response.arrayBuffer());
          audio.push({
            id: format.format_id,
            codec: format.acodec,
            protocol: format.protocol,
            status: response.status,
            bytes: body.length,
            host: new URL(format.url).host,
          });
        } catch (error) {
          audio.push({ id: format.format_id, codec: format.acodec, error: String(error.message).slice(0, 120) });
        }
      }

      res.json({ ips, height, results, hls, audio });
    }),
  );

  app.get(
    '/api/diag/net',
    asyncRoute(async (req, res) => {
      if (process.env.QATFA_DIAG !== '1' || String(req.query.key || '') !== String(process.env.QATFA_DIAG_KEY || '')) {
        res.status(404).json({ error: 'not found' });
        return;
      }
      const target = String(req.query.url || 'https://api.ipify.org');
      const results = {};
      for (const [name, args] of [
        ['direct', ['-fsS', '--max-time', '12', target]],
        ['warp', ['-fsS', '--max-time', '12', '--socks5', '127.0.0.1:25344', target]],
      ]) {
        try {
          const out = execFileSync('curl', args, { encoding: 'utf8', timeout: 15_000 });
          results[name] = { ok: true, out: out.trim().slice(0, 400) };
        } catch (error) {
          results[name] = {
            ok: false,
            code: error.status,
            out: String(error.stdout || '').trim().slice(0, 200),
            err: String(error.stderr || error.message || '').trim().slice(0, 300),
          };
        }
      }
      res.json(results);
    }),
  );

  app.get(
    '/api/diag/ytdlp',
    asyncRoute(async (req, res) => {
      if (process.env.QATFA_DIAG !== '1' || String(req.query.key || '') !== String(process.env.QATFA_DIAG_KEY || '')) {
        res.status(404).json({ error: 'not found' });
        return;
      }
      const url = canonicalUrl(String(req.query.url || ''));
      if (!url) {
        res.status(400).json({ error: 'bad url' });
        return;
      }
      const client = String(req.query.client || 'tv_embedded');
      const proxy = String(req.query.proxy || process.env.QATFA_PROXY || 'socks5://127.0.0.1:25344');
      const started = Date.now();
      try {
        const { stdout } = await promisify(execFile)(
          'yt-dlp',
          [
            '--ignore-config',
            '-J',
            '--no-warnings',
            '--no-playlist',
            '--no-colors',
            '--socket-timeout',
            '30',
            '--retries',
            '1',
            '--extractor-retries',
            '1',
            '--proxy',
            proxy,
            '--extractor-args',
            `youtube:player_client=${client};formats=missing_pot,duplicate`,
            url,
          ],
          { encoding: 'utf8', timeout: 120_000, maxBuffer: 64 * 1024 * 1024 },
        );
        const info = JSON.parse(stdout);
        const heights = [...new Set((info.formats || []).filter((format) => format.height).map((format) => format.height))].sort((a, b) => b - a);
        res.json({ ok: true, ms: Date.now() - started, title: info.title, heights, formats: (info.formats || []).length });
      } catch (error) {
        res.json({
          ok: false,
          ms: Date.now() - started,
          code: error.code,
          killed: error.killed,
          signal: error.signal,
          stderr: String(error.stderr || '').slice(-2000),
          stdout: String(error.stdout || '').slice(-500),
        });
      }
    }),
  );

  app.get(
    '/api/diag/matrix',
    asyncRoute(async (req, res) => {
      if (process.env.QATFA_DIAG !== '1' || String(req.query.key || '') !== String(process.env.QATFA_DIAG_KEY || '')) {
        res.status(404).json({ error: 'not found' });
        return;
      }
      const url = canonicalUrl(String(req.query.url || ''));
      if (!url) {
        res.status(400).json({ error: 'bad url' });
        return;
      }
      const only = String(req.query.only || '').trim();
      const warp = 'socks5://127.0.0.1:25344';
      const all = [
        { name: 'direct-tv-nopot', proxy: null, client: 'tv_embedded', pot: false },
        { name: 'direct-androidvr', proxy: null, client: 'android_vr', pot: false },
        { name: 'direct-default-nopot', proxy: null, client: 'default', pot: false },
        { name: 'direct-web-pot', proxy: null, client: 'web', pot: true },
        { name: 'direct-webembed', proxy: null, client: 'web_embedded', pot: false },
        { name: 'warp-web-pot', proxy: warp, client: 'web', pot: true },
        { name: 'warp-webembed', proxy: warp, client: 'web_embedded', pot: false },
        { name: 'warp-tv-nopot', proxy: warp, client: 'tv_embedded', pot: false },
        { name: 'warp-tv-pot', proxy: warp, client: 'tv_embedded', pot: true },
        { name: 'warp-androidvr', proxy: warp, client: 'android_vr', pot: false },
        { name: 'warp-default-nopot', proxy: warp, client: 'default', pot: false },
        { name: 'warp-web-imp', proxy: warp, client: 'web', pot: true, impersonate: true },
      ];
      const picked = only ? all.filter((variant) => only.split(',').includes(variant.name)) : all;
      const run = promisify(execFile);
      const results = [];
      for (const variant of picked) {
        const started = Date.now();
        const args = [
          '--ignore-config',
          '-J',
          '--no-warnings',
          '--no-playlist',
          '--no-colors',
          '-v',
          '--js-runtimes',
          'node',
          '--socket-timeout',
          '20',
          '--retries',
          '1',
          '--extractor-retries',
          '1',
        ];
        if (variant.proxy) args.push('--proxy', variant.proxy, '--force-ipv4');
        if (variant.impersonate) args.push('--impersonate', 'chrome');
        const parts = [`player_client=${variant.client}`];
        parts.push(variant.pot ? 'formats=missing_pot,duplicate;fetch_pot=always' : 'fetch_pot=never');
        args.push('--extractor-args', `youtube:${parts.join(';')}`);
        args.push(url);
        try {
          const { stdout, stderr } = await run('yt-dlp', args, {
            encoding: 'utf8',
            timeout: 40_000,
            maxBuffer: 64 * 1024 * 1024,
          });
          const info = JSON.parse(stdout);
          const heights = [...new Set((info.formats || []).filter((f) => f.height).map((f) => f.height))].sort((a, b) => b - a);
          results.push({ name: variant.name, ok: true, ms: Date.now() - started, heights, formats: (info.formats || []).length, tail: String(stderr || '').trim().split('\n').slice(-12).join('\n') });
        } catch (error) {
          results.push({
            name: variant.name,
            ok: false,
            ms: Date.now() - started,
            code: error.code,
            killed: error.killed,
            signal: error.signal,
            tail: String(error.stderr || error.message || '').trim().split('\n').slice(-14).join('\n'),
          });
        }
      }
      res.json({ url, results });
    }),
  );

  app.get(
    '/api/suggest',
    limiter({ name: 'suggest', max: 120, windowMs: 60_000 }),
    asyncRoute(async (req, res) => {
      res.json({ items: await suggest(String(req.query.q ?? '')) });
    }),
  );

  app.post(
    '/api/search',
    limiter({ name: 'search', max: 25, windowMs: 60_000 }),
    asyncRoute(async (req, res) => {
      const query = String(req.body?.q ?? '').trim();
      if (!query) {
        res.status(400).json({ error: 'اكتب كلمة للبحث.' });
        return;
      }
      if (query.length > 200) {
        res.status(400).json({ error: 'كلمة البحث طويلة جداً.' });
        return;
      }
      const items = await searchVideos(query, Number(req.body?.limit) || LIMITS.searchResults);
      res.json({ query, items });
    }),
  );

  app.post(
    '/api/jobs',
    limiter({ name: 'jobs', max: 20, windowMs: 60_000 }),
    (req, res) => {
      const created = startJobs(req.body ?? {}, req.ownerId, req.ip);
      res.status(201).json({ jobs: created });
    },
  );

  app.get('/api/jobs', (req, res) => {
    res.json({ jobs: listJobs(req.ownerId) });
  });

  app.get('/api/events', (req, res) => {
    subscribe(req, res, req.ownerId, null);
  });

  app.get('/api/jobs/:id/events', (req, res) => {
    subscribe(req, res, req.ownerId, req.params.id);
  });

  app.get('/api/jobs/:id', (req, res) => {
    const job = getJob(req.ownerId, req.params.id);
    if (!job) {
      res.status(404).json({ error: 'العملية غير موجودة.' });
      return;
    }
    res.json({ job });
  });

  app.post('/api/jobs/:id/cancel', (req, res) => {
    const job = cancelJob(req.ownerId, req.params.id);
    if (!job) {
      res.status(404).json({ error: 'العملية غير موجودة.' });
      return;
    }
    res.json({ job });
  });

  app.post(
    '/api/jobs/:id/retry',
    limiter({ name: 'retry', max: 30, windowMs: 60_000 }),
    (req, res) => {
      const job = retryJob(req.ownerId, req.params.id, req.ip);
      if (!job) {
        res.status(404).json({ error: 'العملية غير موجودة.' });
        return;
      }
      res.status(201).json({ job });
    },
  );

  app.delete('/api/jobs/:id', (req, res) => {
    const removed = removeJob(req.ownerId, req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'العملية غير موجودة.' });
      return;
    }
    res.json({ ok: true });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'المسار غير موجود.' });
  });

  if (fs.existsSync(PUBLIC_DIR)) {
    app.use(
      express.static(PUBLIC_DIR, {
        index: 'index.html',
        dotfiles: 'deny',
        etag: true,
        maxAge: '1h',
        setHeaders: (res, file) => {
          if (file.endsWith('index.html') || file.endsWith('sw.js') || file.endsWith('manifest.webmanifest')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.status(404).json({ error: 'المسار غير موجود.' });
        return;
      }
      res.sendFile(path.join(PUBLIC_DIR, 'index.html'), (error) => {
        if (error) next(error);
      });
    });
  }

  app.use((error, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (error instanceof ToolError) {
      res.status(error.status).json({ error: error.message, errorCode: error.code });
      return;
    }
    if (error?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'طلب غير صالح.' });
      return;
    }
    if (error?.type === 'entity.too.large') {
      res.status(413).json({ error: 'الطلب كبير جداً.' });
      return;
    }
    console.error('[qatfa] unhandled:', error);
    res.status(500).json({ error: 'حدث خطأ غير متوقع. أعد المحاولة.' });
  });

  return app;
}
