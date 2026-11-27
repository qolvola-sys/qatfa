import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { THUMBS_DIR } from './paths.js';
import { ownerPaths, ensureOwnerDirs } from './owners.js';

const ALLOWED_HOSTS = new Set(['i.ytimg.com', 'img.youtube.com', 'yt3.ggpht.com', 'yt4.ggpht.com', 'lh3.googleusercontent.com']);
const MAX_BYTES = 4 * 1024 * 1024;
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

const TYPES = new Map([
  ['image/jpeg', { ext: '.jpg', magic: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff }],
  ['image/png', { ext: '.png', magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) }],
  ['image/webp', { ext: '.webp', magic: (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' }],
]);

export function artworkUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (!ALLOWED_HOSTS.has(url.hostname)) return null;
  if (url.username || url.password || (url.port && url.port !== '443')) return null;
  url.hash = '';
  return url.toString();
}

function keyFor(url) {
  return createHash('sha1').update(url).digest('hex').slice(0, 24);
}

async function fetchArtwork(url) {
  const source = artworkUrl(url);
  if (!source) throw Object.assign(new Error('مصدر الصورة غير مسموح'), { status: 400 });

  const key = keyFor(source);
  for (const ext of ['.jpg', '.png', '.webp']) {
    const cached = path.join(THUMBS_DIR, `${key}${ext}`);
    try {
      const stat = fs.statSync(cached);
      if (Date.now() - stat.mtimeMs < TTL_MS) {
        return { file: cached, mime: ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg' };
      }
    } catch {
      // Not cached yet.
    }
  }

  const response = await fetch(source, {
    signal: AbortSignal.timeout(8000),
    headers: {
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36',
      accept: 'image/avif,image/webp,image/jpeg,image/png,*/*;q=0.8',
      referer: 'https://www.youtube.com/',
    },
  });
  if (!response.ok) throw Object.assign(new Error('تعذّر جلب الصورة'), { status: 502 });

  const mime = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const type = TYPES.get(mime);
  if (!type) throw Object.assign(new Error('نوع الصورة غير مدعوم'), { status: 502 });

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < 100 || buffer.length > MAX_BYTES || !type.magic(buffer)) {
    throw Object.assign(new Error('صورة غير صالحة'), { status: 502 });
  }

  const file = path.join(THUMBS_DIR, `${key}${type.ext}`);
  const tmp = `${file}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tmp, buffer, { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch {
    // Serving the bytes without caching is still fine.
    return { buffer, mime };
  }
  return { file, mime };
}

export async function serveThumbnail(req, res, source) {
  try {
    const artwork = await fetchArtwork(source);
    const etag = `"${keyFor(String(source))}"`;
    res.setHeader('Content-Type', artwork.mime);
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.setHeader('ETag', etag);
    if (String(req.get('if-none-match') || '') === etag) {
      res.status(304).end();
      return;
    }
    if (artwork.buffer) {
      res.setHeader('Content-Length', String(artwork.buffer.length));
      res.end(artwork.buffer);
      return;
    }
    const stat = fs.statSync(artwork.file);
    res.setHeader('Content-Length', String(stat.size));
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(artwork.file);
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  } catch (error) {
    res.status(error?.status || 502).json({ error: error?.message || 'تعذّر جلب الصورة' });
  }
}

/** Keep a copy of the cover next to the produced file. */
export async function cacheCover(ownerId, songId, source) {
  try {
    const artwork = await fetchArtwork(source);
    if (!artwork.file) return null;
    const artDir = ensureOwnerDirs(ownerId).artDir;
    const ext = path.extname(artwork.file);
    const name = `${songId}${ext}`;
    fs.copyFileSync(artwork.file, path.join(artDir, name));
    return `/api/art/${name}`;
  } catch {
    return null;
  }
}

export function resolveArtFile(ownerId, name) {
  if (!/^[A-Za-z0-9_-]{1,80}\.(?:jpg|jpeg|png|webp)$/i.test(name)) return null;
  const dir = path.resolve(ownerPaths(ownerId).artDir);
  const file = path.resolve(dir, name);
  if (!file.startsWith(dir + path.sep)) return null;
  try {
    if (!fs.statSync(file).isFile()) return null;
  } catch {
    return null;
  }
  return file;
}
