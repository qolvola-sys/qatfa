export function formatBytes(bytes: number | null | undefined, digits = 1): string {
  const value = Number(bytes) || 0;
  if (value <= 0) return '—';
  const units = ['بايت', 'ك.ب', 'م.ب', 'ج.ب'];
  let index = 0;
  let size = value;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  const rounded = size >= 100 || index === 0 ? Math.round(size) : Number(size.toFixed(digits));
  return `${rounded} ${units[index]}`;
}

export function formatDuration(seconds: number | null | undefined): string {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Timecode used inside editable fields (adds hours when needed). */
export function formatTimecode(seconds: number): string {
  return formatDuration(seconds);
}

export function parseClock(value: string): number | null {
  const text = value.trim();
  if (!text) return null;
  if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text);
  const parts = text.split(':').map((part) => Number(part));
  if (parts.some((part) => !Number.isFinite(part) || part < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

export function timeAgo(timestamp: number): string {
  const diff = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'الآن';
  if (minutes < 60) return `قبل ${minutes} د`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `قبل ${hours} س`;
  const days = Math.floor(hours / 24);
  return `قبل ${days} ي`;
}

export function remaining(expiresAt: number): string {
  const diff = expiresAt - Date.now();
  if (diff <= 0) return 'منتهي';
  const minutes = Math.ceil(diff / 60000);
  if (minutes < 60) return `${minutes} د`;
  return `${Math.floor(minutes / 60)} س`;
}

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function qualityLabel(height: number): string {
  if (height >= 2160) return '4K';
  if (height >= 1440) return '2K';
  return `${height}p`;
}

export function viewCount(value: number | null): string {
  if (!value) return '';
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)} مليار مشاهدة`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)} مليون مشاهدة`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(0)} ألف مشاهدة`;
  return `${value} مشاهدة`;
}
