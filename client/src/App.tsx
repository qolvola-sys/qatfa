import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import type { AppConfig, Job, LibraryItem, SearchItem, Settings, VideoInfo } from './types';
import { useAutoDownload, useJobs, useLibrary, useSettings, useTheme, useToasts, errorMessage } from './hooks';
import { extractVideoId } from './youtube';
import { Icon, Logo } from './components/Icons';
import { Home } from './components/Home';
import { SearchView } from './components/SearchView';
import { LibraryView } from './components/LibraryView';
import { SettingsView } from './components/SettingsView';
import { PlayerModal } from './components/PlayerModal';
import { Toasts } from './components/Toasts';
import type { ClipRequest } from './components/VideoWorkspace';

type Route = 'home' | 'search' | 'library' | 'settings';

const ROUTES: Record<Route, string> = {
  home: '/',
  search: '/search',
  library: '/library',
  settings: '/settings',
};

function routeFromPath(pathname: string): Route {
  if (pathname.startsWith('/search')) return 'search';
  if (pathname.startsWith('/library')) return 'library';
  if (pathname.startsWith('/settings')) return 'settings';
  return 'home';
}

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice?: Promise<{ outcome: string }> };

export default function App() {
  const [route, setRoute] = useState<Route>(() => routeFromPath(window.location.pathname));
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [video, setVideo] = useState<VideoInfo | null>(null);
  const [resolving, setResolving] = useState(false);
  const [pendingUrl, setPendingUrl] = useState('');
  const [preview, setPreview] = useState<{ start: number; end: number } | null>(null);
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);
  const resolveToken = useRef(0);

  const { toasts, push, dismiss } = useToasts();
  const { items: library, totalBytes, loading: libraryLoading, refresh: refreshLibrary, toggleFavorite, remove: removeLibraryItem } =
    useLibrary();
  const { settings, save: saveSettings } = useSettings(config?.settings ?? null);
  const { theme, setTheme, setAccent } = useTheme(settings);

  const loadConfig = useCallback(async () => {
    setConfigError(null);
    try {
      const data = await api.config();
      setConfig(data);
    } catch (error) {
      setConfigError(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const onFinished = useCallback(
    (job: Job) => {
      void refreshLibrary();
      if (job.status === 'error') {
        push(job.error || 'تعذّر إكمال التنزيل.', 'error');
        return;
      }
      push(`جاهز: ${job.title || 'المقطع'}`, 'success', job.downloadUrl ? {
        label: 'تنزيل',
        run: () => {
          const anchor = document.createElement('a');
          anchor.href = job.downloadUrl as string;
          anchor.download = '';
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
        },
      } : undefined);
    },
    [push, refreshLibrary],
  );

  const jobsState = useJobs(onFinished);
  useAutoDownload(jobsState.jobs, Boolean(settings?.autoDownload));

  const navigate = useCallback((next: Route) => {
    if (ROUTES[next] !== window.location.pathname) {
      window.history.pushState({}, '', ROUTES[next]);
    }
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(routeFromPath(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const titles: Record<Route, string> = {
      home: 'قطفة — اقتطف أي مقطع من يوتيوب',
      search: 'البحث — قطفة',
      library: 'مكتبتي — قطفة',
      settings: 'الإعدادات — قطفة',
    };
    document.title = titles[route];
  }, [route]);

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPrompt);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const install = useCallback(async () => {
    if (!installPrompt) {
      push('افتح قائمة المتصفح واختر «إضافة إلى الشاشة الرئيسية».', 'info');
      return;
    }
    await installPrompt.prompt();
    setInstallPrompt(null);
  }, [installPrompt, push]);

  const resolve = useCallback(
    async (url: string) => {
      if (!extractVideoId(url)) {
        push('الرابط غير صالح. تأكد أنه رابط فيديو من يوتيوب.', 'error');
        return;
      }
      resolveToken.current += 1;
      const token = resolveToken.current;
      setResolving(true);
      setPendingUrl(url);
      setVideo(null);
      try {
        const data = await api.resolve(url);
        if (token !== resolveToken.current) return;
        setVideo(data.video);
        navigate('home');
      } catch (error) {
        if (token !== resolveToken.current) return;
        push(errorMessage(error), 'error');
      } finally {
        if (token === resolveToken.current) setResolving(false);
      }
    },
    [navigate, push],
  );

  const addJobs = useCallback(
    async (items: unknown[], message: string) => {
      try {
        const created = await jobsState.add(items);
        push(created.length > 1 ? `${message} (${created.length})` : message, 'success');
        return created;
      } catch (error) {
        push(errorMessage(error), 'error');
        return [];
      }
    },
    [jobsState, push],
  );

  const addClip = useCallback(
    async (request: ClipRequest) => {
      await addJobs(
        [
          {
            url: request.url,
            kind: request.kind,
            height: request.height || undefined,
            audioFormat: request.audioFormat,
            start: request.start,
            end: request.end,
            duration: request.duration,
            title: request.title,
            channel: request.channel,
            thumbnail: request.thumbnail,
          },
        ],
        'أُضيف المقطع إلى التنزيل',
      );
    },
    [addJobs],
  );

  const batch = useCallback(
    async (urls: string[]) => {
      const height = settings?.defaultHeight ?? 1080;
      const audioFormat = settings?.defaultAudio ?? 'mp3';
      await addJobs(
        urls.map((url) => ({ url, kind: 'video', height, audioFormat })),
        'أُضيفت الروابط إلى التنزيل',
      );
      navigate('home');
    },
    [addJobs, navigate, settings],
  );

  const quick = useCallback(
    async (item: SearchItem) => {
      await addJobs(
        [
          {
            url: item.url,
            kind: 'video',
            height: settings?.defaultHeight ?? 1080,
            audioFormat: settings?.defaultAudio ?? 'mp3',
            duration: item.duration,
            title: item.title,
            channel: item.channel,
            thumbnail: item.thumbnail,
          },
        ],
        'بدأ تنزيل الفيديو',
      );
    },
    [addJobs, settings],
  );

  const recreate = useCallback(
    async (item: LibraryItem) => {
      if (!item.sourceUrl) {
        push('لا يمكن إعادة إنشاء هذا العنصر.', 'error');
        return;
      }
      const clipped =
        typeof item.clipped === 'boolean'
          ? item.clipped
          : item.clipStart > 0.05 ||
            (typeof item.sourceDuration === 'number' && item.clipEnd < item.sourceDuration - 0.05);
      const start = clipped ? item.clipStart : null;
      const end = clipped ? item.clipEnd : null;
      await addJobs(
        [
          {
            url: item.sourceUrl,
            kind: item.kind,
            height: item.height || undefined,
            audioFormat: item.ext === '.m4a' ? 'm4a' : 'mp3',
            start,
            end,
            duration: clipped ? Math.max(0, item.clipEnd - item.clipStart) : undefined,
            title: item.title,
            channel: item.channel,
            thumbnail: item.thumbnail,
          },
        ],
        'أُضيف العنصر من جديد',
      );
    },
    [addJobs, push],
  );

  const saveWithTheme = useCallback(
    (patch: Partial<Settings>) => {
      if (patch.theme) setTheme(patch.theme);
      if (patch.accent) setAccent(patch.accent);
      void saveSettings(patch);
    },
    [saveSettings, setAccent, setTheme],
  );

  const clearLibrary = useCallback(async () => {
    if (!library.length) return;
    if (!window.confirm('حذف كل الملفات من الخادم؟ لا يمكن التراجع.')) return;
    let removed = 0;
    for (const item of library) {
      try {
        await api.deleteSong(item.id);
        removed += 1;
      } catch {
        // Continue with the rest.
      }
    }
    await refreshLibrary();
    push(`حُذف ${removed} عنصراً.`, removed ? 'success' : 'error');
  }, [library, push, refreshLibrary]);

  const activeJobs = jobsState.jobs.filter((job) => job.status === 'running' || job.status === 'queued').length;
  const usedPct = config ? Math.min(100, Math.round((totalBytes / config.limits.ownerBytes) * 100)) : 0;

  const nav: Array<{ route: Route; label: string; icon: Parameters<typeof Icon>[0]['name'] }> = useMemo(
    () => [
      { route: 'home', label: 'الرئيسية', icon: 'home' },
      { route: 'search', label: 'البحث', icon: 'search' },
      { route: 'library', label: 'مكتبتي', icon: 'library' },
      { route: 'settings', label: 'الإعدادات', icon: 'settings' },
    ],
    [],
  );

  if (configError && !config) {
    return (
      <div className="page" style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}>
        <div className="empty" style={{ maxWidth: 460 }}>
          <div className="glyph">
            <Icon name="alert" size={26} />
          </div>
          <h3>تعذّر تشغيل قطفة</h3>
          <p>{configError}</p>
          <button type="button" className="btn btn-primary" onClick={() => void loadConfig()}>
            <Icon name="refresh" size={15} />
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  if (!config) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
          <Logo size={52} />
          <span className="row" style={{ color: 'var(--muted)', fontSize: 13.5, gap: 8 }}>
            <Icon name="loader" size={16} className="spin" />
            نجهّز قطفة…
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <button type="button" className="brand" onClick={() => navigate('home')} aria-label="قطفة — الرئيسية">
          <Logo size={38} />
          <span className="brand-name">
            <strong>قطفة</strong>
            <span>اقتطف لحظتك</span>
          </span>
        </button>

        <nav className="nav" aria-label="التنقل">
          {nav.map((item) => (
            <button
              key={item.route}
              type="button"
              className={`nav-item ${route === item.route ? 'active' : ''}`}
              onClick={() => navigate(item.route)}
              aria-current={route === item.route ? 'page' : undefined}
            >
              <Icon name={item.icon} size={18} />
              {item.label}
              {item.route === 'home' && activeJobs ? <span className="badge">{activeJobs}</span> : null}
              {item.route === 'library' && library.length ? (
                <span className="badge" style={{ background: 'var(--surface-3)', color: 'var(--text-soft)' }}>
                  {library.length}
                </span>
              ) : null}
            </button>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="quota-card">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong>مساحتك</strong>
              <span className="tabular">{usedPct}%</span>
            </div>
            <div className="quota-bar">
              <i style={{ width: `${Math.max(2, usedPct)}%` }} />
            </div>
            <p style={{ marginTop: 6, fontSize: 11.5 }}>
              {library.length ? `${library.length} ملف محفوظ مؤقتاً` : 'لا ملفات محفوظة بعد'}
            </p>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="icon-btn bordered"
              onClick={() => saveWithTheme({ theme: theme === 'dark' ? 'light' : 'dark' })}
              aria-label={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن'}
              title={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن'}
            >
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
            </button>
            <button
              type="button"
              className="icon-btn bordered"
              onClick={() => void install()}
              aria-label="تثبيت التطبيق"
              title="تثبيت التطبيق"
            >
              <Icon name="download" size={16} />
            </button>
            <span className="side-note grow" style={{ padding: 0, textAlign: 'center' }}>
              مجاني بالكامل
            </span>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button type="button" className="brand" onClick={() => navigate('home')}>
            <Logo size={32} />
            <span className="brand-name">
              <strong>قطفة</strong>
            </span>
          </button>
          <div className="topbar-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={() => saveWithTheme({ theme: theme === 'dark' ? 'light' : 'dark' })}
              aria-label="تبديل الوضع"
            >
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={17} />
            </button>
            <button type="button" className="icon-btn" onClick={() => navigate('settings')} aria-label="الإعدادات">
              <Icon name="settings" size={17} />
            </button>
          </div>
        </header>

        {route === 'home' ? (
          <Home
            video={video}
            resolving={resolving}
            pendingUrl={pendingUrl}
            settings={settings ?? (config?.settings as Settings)}
            jobs={jobsState.jobs}
            library={library}
            onResolve={(url) => void resolve(url)}
            onBatch={(urls) => void batch(urls)}
            onAdd={(request) => void addClip(request)}
            maxFileMb={config.limits.maxFileMb}
            onPreview={(start, end) => setPreview({ start, end })}
            onClearVideo={() => {
              setVideo(null);
              setPendingUrl('');
            }}
            onModeChange={(mode) => saveWithTheme({ trimMode: mode })}
            onCancel={(id) => void jobsState.cancel(id).catch((error) => push(errorMessage(error), 'error'))}
            onRetry={(id) => void jobsState.retry(id).catch((error) => push(errorMessage(error), 'error'))}
            onRemoveJob={(id) => void jobsState.remove(id)}
            onOpenLibrary={() => navigate('library')}
            onOpenSearch={() => navigate('search')}
          />
        ) : null}

        {route === 'search' ? (
          <SearchView
            onPick={(url) => void resolve(url)}
            onQuick={(item) => void quick(item)}
          />
        ) : null}

        {route === 'library' ? (
          <LibraryView
            items={library}
            totalBytes={totalBytes}
            ownerBytes={config?.limits.ownerBytes ?? 0}
            loading={libraryLoading}
            onToggleFavorite={(item) => void toggleFavorite(item)}
            onDelete={(item) => {
              void removeLibraryItem(item);
              push('حُذف العنصر.', 'success');
            }}
            onRecreate={(item) => void recreate(item)}
            onRefresh={() => void refreshLibrary()}
            onGoHome={() => navigate('home')}
          />
        ) : null}

        {route === 'settings' && settings ? (
          <SettingsView
            settings={settings}
            config={config}
            version={config?.version ?? ''}
            onSave={saveWithTheme}
            onClearLibrary={() => void clearLibrary()}
            onInstall={() => void install()}
            canInstall={Boolean(installPrompt)}
          />
        ) : null}
      </div>

      <nav className="bottom-nav" aria-label="التنقل السفلي">
        {nav.map((item) => (
          <button
            key={item.route}
            type="button"
            className={`nav-item ${route === item.route ? 'active' : ''}`}
            onClick={() => navigate(item.route)}
            aria-current={route === item.route ? 'page' : undefined}
          >
            <Icon name={item.icon} size={19} />
            {item.label}
            {item.route === 'home' && activeJobs ? <span className="badge">{activeJobs}</span> : null}
          </button>
        ))}
      </nav>

      {preview && video ? (
        <PlayerModal
          id={video.id}
          title={video.title}
          start={preview.start}
          end={preview.end}
          onClose={() => setPreview(null)}
        />
      ) : null}

      <Toasts items={toasts} onDismiss={dismiss} />
    </div>
  );
}
