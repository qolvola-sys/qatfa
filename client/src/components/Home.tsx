import type { Job, LibraryItem, Settings, VideoInfo } from '../types';
import { formatBytes, formatDuration, qualityLabel, timeAgo } from '../format';
import { triggerDownload } from '../api';
import { UrlBar } from './UrlBar';
import { VideoWorkspace, type ClipRequest } from './VideoWorkspace';
import { ResolvingCard } from './ResolvingCard';
import { JobQueue } from './JobQueue';
import { Icon } from './Icons';

type Props = {
  video: VideoInfo | null;
  resolving: boolean;
  pendingUrl: string;
  settings: Settings;
  jobs: Job[];
  library: LibraryItem[];
  onResolve: (url: string) => void;
  onBatch: (urls: string[]) => void;
  onAdd: (request: ClipRequest) => void;
  maxFileMb: number;
  onPreview: (start: number, end: number) => void;
  onClearVideo: () => void;
  onModeChange: (mode: 'fast' | 'exact') => void;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onRemoveJob: (id: string) => void;
  onOpenLibrary: () => void;
  onOpenSearch: () => void;
};

export function Home({
  video,
  resolving,
  pendingUrl,
  settings,
  jobs,
  library,
  onResolve,
  onBatch,
  onAdd,
  maxFileMb,
  onPreview,
  onClearVideo,
  onModeChange,
  onCancel,
  onRetry,
  onRemoveJob,
  onOpenLibrary,
  onOpenSearch,
}: Props) {
  const recent = library.slice(0, 4);

  return (
    <div className="page">
      {video ? (
        <>
          <div className="row" style={{ marginBottom: 14 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClearVideo}>
              <Icon name="arrow-left" size={15} />
              رابط آخر
            </button>
            <span className="dim" style={{ fontSize: 12 }}>
              قصّ المقطع ثم أضفه للتنزيل — يمكنك إضافة أكثر من مقطع.
            </span>
          </div>
          <VideoWorkspace
            video={video}
            settings={settings}
            maxFileMb={maxFileMb}
            onAdd={onAdd}
            onPreview={onPreview}
            onModeChange={onModeChange}
          />
        </>
      ) : (
        <>
          {resolving && pendingUrl ? (
            <div className="resolve-stage">
              <div className="row" style={{ marginBottom: 14 }}>
                <span className="eyebrow">
                  <Icon name="loader" size={13} className="spin" />
                  نجهّز مقطعك
                </span>
                <span className="dim" style={{ fontSize: 12 }}>
                  نقرأ الجودات المتاحة من يوتيوب…
                </span>
              </div>
              <ResolvingCard url={pendingUrl} />
            </div>
          ) : (
          <>
          <section className="hero">
            <div className="hero-inner">
              <span className="eyebrow">
                <Icon name="sparkles" size={13} />
                مجاني بالكامل · بدون تسجيل
              </span>
              <h1>
                اقتطف <em>اللحظة</em> التي تريدها
                <br />
                من أي فيديو يوتيوب.
              </h1>
              <p className="lead">
                الصق الرابط، حدّد البداية والنهاية، وحمّل المقطع بجودة تصل إلى 4K — فيديو MP4
                أو صوت MP3. سريع، بلا علامات مائية، وبلا حدود.
              </p>
              <UrlBar busy={resolving} initialValue={pendingUrl} onResolve={onResolve} onBatch={onBatch} />
              <div className="hero-trust">
                <span className="chip">
                  <Icon name="film" size={13} /> حتى 4K
                </span>
                <span className="chip">
                  <Icon name="scissors" size={13} /> قص بالثانية
                </span>
                <span className="chip">
                  <Icon name="music" size={13} /> MP3 بجودة 320
                </span>
                <span className="chip">
                  <Icon name="list" size={13} /> عدة مقاطع معاً
                </span>
                <span className="chip">
                  <Icon name="globe" size={13} /> يعمل على الجوال
                </span>
              </div>
            </div>
          </section>

          <div className="market">
            <article className="market-card">
              <div className="glyph">
                <Icon name="scissors" size={19} />
              </div>
              <h3>اقتطع ما تريد فقط</h3>
              <p>
                حرّك المقبضين على الخط الزمني واختر اللحظة بدقة. لا حاجة لتحميل الفيديو كاملاً
                ثم قصّه على حاسوبك.
              </p>
            </article>
            <article className="market-card">
              <div className="glyph">
                <Icon name="zap" size={19} />
              </div>
              <h3>سرعة بلا انتظار</h3>
              <p>
                نُنزّل الجزء المطلوب فقط، بعدة اتصالات متوازية، ونحوّله مباشرة إلى MP4 أو MP3
                على الخادم.
              </p>
            </article>
            <article className="market-card">
              <div className="glyph">
                <Icon name="shield" size={19} />
              </div>
              <h3>نظيف وآمن</h3>
              <p>
                لا إعلانات مزعجة ولا برامج للتحميل. الملفات تُحذف تلقائياً بعد فترة، وتبقى
                مكتبتك خاصة بجهازك.
              </p>
            </article>
          </div>
          </>
          )}
        </>
      )}

      <JobQueue jobs={jobs} onCancel={onCancel} onRetry={onRetry} onRemove={onRemoveJob} />

      {recent.length ? (
        <section style={{ marginTop: 30 }}>
          <div className="section-head">
            <h2>
              <Icon name="clock" size={18} />
              آخر ما حمّلته
            </h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenLibrary}>
              مكتبتي
              <Icon name="chevron-left" size={14} />
            </button>
          </div>
          <div className="lib-grid">
            {recent.map((item) => (
              <article key={item.id} className="lib-card">
                <div className="lib-thumb">
                  {item.thumbnail ? (
                    <img src={item.thumbnail} alt="" loading="lazy" decoding="async" />
                  ) : null}
                  <span className="dur">{formatDuration(item.duration)}</span>
                </div>
                <div className="lib-body">
                  <div className="lib-title">{item.title}</div>
                  <div className="lib-meta">
                    <span>{item.kind === 'audio' ? 'MP3' : item.height ? qualityLabel(item.height) : 'فيديو'}</span>
                    <span>·</span>
                    <span>{formatBytes(item.size)}</span>
                    <span>·</span>
                    <span>{timeAgo(item.createdAt)}</span>
                  </div>
                  <div className="lib-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => (item.available ? triggerDownload(`/api/library/${item.id}/download`) : onResolve(item.sourceUrl || ''))}
                    >
                      <Icon name="download" size={14} />
                      <span>{item.available ? 'تنزيل' : 'إعادة'}</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {!video && !resolving ? (
        <>
          <section className="faq">
            <h2>أسئلة سريعة</h2>
            <details className="faq-item" open>
              <summary>هل الموقع مجاني فعلاً؟</summary>
              <p>
                نعم. لا حساب، لا اشتراك، ولا علامة مائية. كل ما تحتاجه رابط الفيديو. قد نضع
                حدّاً يومياً بسيطاً للحفاظ على سرعة الخدمة للجميع.
              </p>
            </details>
            <details className="faq-item">
              <summary>كيف أحمّل جزءاً فقط من الفيديو؟</summary>
              <p>
                بعد لصق الرابط، حرّك مقبضي البداية والنهاية على الخط الزمني أو اكتب الوقت
                يدوياً، ثم اضغط «تنزيل المقطع». ننزّل الجزء المحدد فقط، لذلك يكون أسرع بكثير.
              </p>
            </details>
            <details className="faq-item">
              <summary>ما أقصى جودة متاحة؟</summary>
              <p>
                حتى 4K عندما يوفّرها الفيديو الأصلي. نختار أفضل صيغة متوافقة مع MP4، ونحوّل
                الصوت إلى MP3 بجودة 320 ك.ب/ث عند اختيار الصوت.
              </p>
            </details>
            <details className="faq-item">
              <summary>هل تُحفظ الملفات على الخادم؟</summary>
              <p>
                تُحفظ مؤقتاً فقط لتتمكن من التنزيل، ثم تُحذف تلقائياً. مكتبتك تعرض سجل ما
                حمّلته، ويمكنك حذف أي عنصر في أي وقت.
              </p>
            </details>
            <details className="faq-item">
              <summary>هل يعمل على الآيفون والأندرويد؟</summary>
              <p>
                نعم، الموقع يعمل من المتصفح مباشرة على أي جهاز. ويمكنك تثبيته كتطبيق من
                «إضافة إلى الشاشة الرئيسية».
              </p>
            </details>
          </section>

          <div className="site-foot">
            <span>قطفة — اقتطف لحظتك. صُنع بعناية للعربية.</span>
            <div className="links">
              <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenSearch}>
                البحث في يوتيوب
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenLibrary}>
                مكتبتي
              </button>
              <span>حمّل فقط المحتوى الذي تملك حقوقه.</span>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
