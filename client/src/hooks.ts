import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, triggerDownload } from './api';
import type { Job, LibraryItem, Settings, Toast } from './types';

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback(
    (message: string, tone: Toast['tone'] = 'info', action?: Toast['action']) => {
      counter.current += 1;
      const id = counter.current;
      setToasts((list) => [...list.slice(-3), { id, message, tone, action }]);
      window.setTimeout(() => {
        setToasts((list) => list.filter((toast) => toast.id !== id));
      }, action ? 6500 : 4200);
      return id;
    },
    [],
  );

  return { toasts, push, dismiss };
}

type JobsState = {
  jobs: Job[];
  add: (items: unknown[]) => Promise<Job[]>;
  cancel: (id: string) => Promise<void>;
  retry: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
};

export function useJobs(onFinished: (job: Job) => void): JobsState {
  const [jobs, setJobs] = useState<Job[]>([]);
  const finishedRef = useRef(onFinished);
  finishedRef.current = onFinished;
  const seen = useRef<Set<string>>(new Set());
  const primed = useRef(false);

  const upsert = useCallback((job: Job) => {
    setJobs((list) => {
      const index = list.findIndex((item) => item.id === job.id);
      if (index < 0) return [job, ...list];
      const next = list.slice();
      next[index] = job;
      return next;
    });
    if (job.status === 'done' || job.status === 'error') {
      if (primed.current && !seen.current.has(job.id)) {
        seen.current.add(job.id);
        finishedRef.current(job);
      }
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await api.jobs();
      if (!primed.current) {
        for (const job of data.jobs) {
          if (job.status === 'done' || job.status === 'error') seen.current.add(job.id);
        }
        primed.current = true;
      }
      setJobs(data.jobs);
    } catch {
      // The UI keeps the last known state.
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    let source: EventSource | null = null;
    let poll: number | null = null;
    let stopped = false;

    const startPolling = () => {
      if (poll !== null) return;
      poll = window.setInterval(() => void refresh(), 3000);
    };

    const connect = () => {
      if (stopped) return;
      try {
        source = new EventSource('/api/events');
      } catch {
        startPolling();
        return;
      }
      source.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as
            | { type: 'snapshot'; jobs: Job[] }
            | { type: 'job'; job: Job };
          if (payload.type === 'snapshot') {
            if (!primed.current) {
              for (const job of payload.jobs) {
                if (job.status === 'done' || job.status === 'error') seen.current.add(job.id);
              }
              primed.current = true;
            }
            setJobs(payload.jobs);
          } else if (payload.type === 'job') {
            upsert(payload.job);
          }
        } catch {
          // Ignore a malformed frame.
        }
      };
      source.onerror = () => {
        startPolling();
      };
      source.onopen = () => {
        if (poll !== null) {
          window.clearInterval(poll);
          poll = null;
        }
      };
    };

    connect();
    return () => {
      stopped = true;
      source?.close();
      if (poll !== null) window.clearInterval(poll);
    };
  }, [refresh, upsert]);

  const add = useCallback(async (items: unknown[]) => {
    const data = await api.createJobs(items);
    setJobs((list) => [...data.jobs, ...list.filter((job) => !data.jobs.some((item) => item.id === job.id))]);
    return data.jobs;
  }, []);

  const cancel = useCallback(async (id: string) => {
    const data = await api.cancelJob(id);
    upsert(data.job);
  }, [upsert]);

  const retry = useCallback(async (id: string) => {
    const data = await api.retryJob(id);
    upsert(data.job);
  }, [upsert]);

  const remove = useCallback(async (id: string) => {
    await api.removeJob(id);
    setJobs((list) => list.filter((job) => job.id !== id));
  }, []);

  return { jobs, add, cancel, retry, remove, refresh };
}

export function useLibrary() {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [totalBytes, setTotalBytes] = useState(0);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await api.library();
      setItems(data.songs);
      setTotalBytes(data.totalBytes);
    } catch {
      // Keep the last snapshot.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const toggleFavorite = useCallback(async (item: LibraryItem) => {
    setItems((list) =>
      list.map((entry) => (entry.id === item.id ? { ...entry, favorite: !entry.favorite } : entry)),
    );
    try {
      const data = await api.updateSong(item.id, { favorite: !item.favorite });
      setItems((list) => list.map((entry) => (entry.id === item.id ? data.song : entry)));
    } catch {
      void refresh();
    }
  }, [refresh]);

  const remove = useCallback(async (item: LibraryItem) => {
    setItems((list) => list.filter((entry) => entry.id !== item.id));
    try {
      await api.deleteSong(item.id);
    } catch {
      void refresh();
    }
  }, [refresh]);

  return { items, totalBytes, loading, refresh, toggleFavorite, remove };
}

export function useSettings(initial: Settings | null) {
  const [settings, setSettings] = useState<Settings | null>(initial);

  useEffect(() => {
    if (initial) setSettings(initial);
  }, [initial]);

  const save = useCallback(async (patch: Partial<Settings>) => {
    setSettings((current) => (current ? { ...current, ...patch } : current));
    try {
      const data = await api.saveSettings(patch);
      if (data?.values) setSettings(data.values);
    } catch {
      // Revert on the next config load.
    }
  }, []);

  return { settings, save };
}

export function useTheme(settings: Settings | null) {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const stored = localStorage.getItem('qatfa:theme');
    return stored === 'light' ? 'light' : 'dark';
  });
  const [accent, setAccent] = useState<string>(() => localStorage.getItem('qatfa:accent') || 'ember');

  useEffect(() => {
    if (!settings) return;
    if (settings.theme === 'light' || settings.theme === 'dark') setTheme(settings.theme);
    if (settings.accent) setAccent(settings.accent);
  }, [settings]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('qatfa:theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#f5f3ee' : '#08090c');
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.accent = accent;
    localStorage.setItem('qatfa:accent', accent);
  }, [accent]);

  return { theme, setTheme, accent, setAccent };
}

export function useAutoDownload(jobs: Job[], enabled: boolean) {
  const handled = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!enabled) return;
    for (const job of jobs) {
      if (job.status === 'done' && job.downloadUrl && !handled.current.has(job.id)) {
        handled.current.add(job.id);
        triggerDownload(job.downloadUrl);
      }
    }
  }, [jobs, enabled]);
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'حدث خطأ غير متوقع.';
}
