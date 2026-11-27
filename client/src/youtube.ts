const HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
]);

const ID = /^[A-Za-z0-9_-]{11}$/;

export function extractVideoId(value: string): string | null {
  const input = value.trim();
  if (!input) return null;
  if (ID.test(input)) return input;

  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (!['https:', 'http:'].includes(url.protocol)) return null;
  if (!HOSTS.has(url.hostname.toLowerCase())) return null;

  if (url.hostname === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    return id && ID.test(id) ? id : null;
  }

  const v = url.searchParams.get('v');
  if (v && ID.test(v)) return v;

  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length >= 2 && ['shorts', 'embed', 'live', 'v'].includes(parts[0])) {
    return ID.test(parts[1]) ? parts[1] : null;
  }
  return null;
}

export function splitLinks(text: string): string[] {
  return text
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function embedUrl(id: string, start = 0, end?: number): string {
  const params = new URLSearchParams({
    autoplay: '1',
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
  });
  if (start > 0) params.set('start', String(Math.floor(start)));
  if (end && end > start) params.set('end', String(Math.floor(end)));
  return `https://www.youtube-nocookie.com/embed/${id}?${params.toString()}`;
}

export function thumb(id: string, quality: 'mq' | 'hq' | 'sd' | 'max' = 'hq'): string {
  return `https://i.ytimg.com/vi/${id}/${quality}default.jpg`;
}
