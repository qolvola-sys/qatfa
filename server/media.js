import fs from 'node:fs';
import path from 'node:path';

const MIME = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.flac': 'audio/flac',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mov': 'video/quicktime',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export function mimeFor(file) {
  return MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

function rfc5987(value) {
  return encodeURIComponent(value.normalize('NFC')).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function safeName(title, fallback = 'qatfa') {
  return (
    String(title || fallback)
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/[\\/:*?"<>|]/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[. ]+|[. ]+$/g, '')
      .slice(0, 150) || fallback
  );
}

export function contentDisposition(title, file) {
  const base = safeName(title);
  const ext = path.extname(file).toLowerCase().replace(/[^a-z0-9.]/g, '').slice(0, 10);
  const ascii = `${base.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_').slice(0, 110) || 'qatfa'}${ext}`;
  return `attachment; filename="${ascii}"; filename*=UTF-8''${rfc5987(`${base}${ext}`)}`;
}

function parseRange(header, size) {
  if (typeof header !== 'string' || header.includes(',')) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return null;

  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0 || size === 0) return null;
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }

  const start = Number(match[1]);
  if (!Number.isSafeInteger(start) || start >= size) return null;
  let end = size - 1;
  if (match[2]) {
    end = Number(match[2]);
    if (!Number.isSafeInteger(end) || end < start) return null;
    end = Math.min(end, size - 1);
  }
  return { start, end };
}

export function streamFile(req, res, file, options = {}) {
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    res.status(404).json({ error: 'الملف غير موجود' });
    return;
  }
  if (!stat.isFile()) {
    res.status(404).json({ error: 'الملف غير موجود' });
    return;
  }

  const type = options.type || mimeFor(file);
  const etag = `"${stat.size.toString(36)}-${Math.trunc(stat.mtimeMs).toString(36)}"`;
  const headers = {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Cache-Control': options.cacheControl || 'private, no-cache',
    ETag: etag,
    'Last-Modified': stat.mtime.toUTCString(),
  };
  if (options.download) headers['Content-Disposition'] = contentDisposition(options.title, file);

  const range = req.headers.range;
  const parsed = range ? parseRange(range, stat.size) : null;
  if (range && !parsed) {
    res.writeHead(416, { ...headers, 'Content-Range': `bytes */${stat.size}`, 'Content-Length': 0 });
    res.end();
    return;
  }

  if (parsed) {
    res.writeHead(206, {
      ...headers,
      'Content-Range': `bytes ${parsed.start}-${parsed.end}/${stat.size}`,
      'Content-Length': parsed.end - parsed.start + 1,
    });
  } else {
    res.writeHead(200, { ...headers, 'Content-Length': stat.size });
  }
  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(file, parsed ? { start: parsed.start, end: parsed.end } : undefined);
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}
