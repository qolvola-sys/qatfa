import type {
  AppConfig,
  Job,
  LibraryItem,
  SearchItem,
  Settings,
  VideoInfo,
} from './types';

export class ApiError extends Error {
  status: number;
  code: string | null;

  constructor(message: string, status = 0, code: string | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      credentials: 'same-origin',
      ...init,
      headers: {
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(init.headers || {}),
      },
    });
  } catch {
    throw new ApiError('تعذّر الاتصال بالخادم. تحقّق من اتصالك.', 0, 'offline');
  }

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const payload = (data ?? {}) as { error?: string; errorCode?: string };
    throw new ApiError(
      payload.error || 'تعذّر إكمال الطلب. أعد المحاولة.',
      response.status,
      payload.errorCode || null,
    );
  }
  return data as T;
}

export const api = {
  config: () => request<AppConfig>('/api/config'),

  resolve: (url: string) =>
    request<{ video: VideoInfo }>('/api/resolve', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),

  search: (q: string, limit = 24) =>
    request<{ query: string; items: SearchItem[] }>('/api/search', {
      method: 'POST',
      body: JSON.stringify({ q, limit }),
    }),

  suggest: (q: string) =>
    request<{ items: string[] }>(`/api/suggest?q=${encodeURIComponent(q)}`),

  createJobs: (items: unknown[]) =>
    request<{ jobs: Job[] }>('/api/jobs', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),

  jobs: () => request<{ jobs: Job[] }>('/api/jobs'),

  cancelJob: (id: string) =>
    request<{ job: Job }>(`/api/jobs/${id}/cancel`, { method: 'POST' }),

  retryJob: (id: string) =>
    request<{ job: Job }>(`/api/jobs/${id}/retry`, { method: 'POST' }),

  removeJob: (id: string) =>
    request<{ ok: boolean }>(`/api/jobs/${id}`, { method: 'DELETE' }),

  library: () =>
    request<{ songs: LibraryItem[]; totalBytes: number; limits: Record<string, number> }>(
      '/api/library',
    ),

  updateSong: (id: string, patch: Partial<Pick<LibraryItem, 'favorite' | 'title'>>) =>
    request<{ song: LibraryItem }>(`/api/library/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteSong: (id: string) =>
    request<{ ok: boolean }>(`/api/library/${id}`, { method: 'DELETE' }),

  settings: () => request<{ values: Settings }>('/api/settings'),

  saveSettings: (patch: Partial<Settings>) =>
    request<{ values: Settings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
};

export function downloadUrl(item: LibraryItem): string {
  return `/api/library/${encodeURIComponent(item.id)}/download`;
}

export function fileUrl(item: LibraryItem): string {
  return `/api/library/${encodeURIComponent(item.id)}/file`;
}

/** Trigger a browser download without leaving the page. */
export function triggerDownload(url: string) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.rel = 'noopener';
  anchor.download = '';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
