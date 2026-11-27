import type { AppConfig, Settings } from '../types';
import { formatBytes } from '../format';
import { Icon } from './Icons';

type Props = {
  settings: Settings;
  config: AppConfig | null;
  version: string;
  onSave: (patch: Partial<Settings>) => void;
  onClearLibrary: () => void;
  onInstall: () => void;
  canInstall: boolean;
};

const ACCENTS: Array<{ id: string; label: string; color: string }> = [
  { id: 'ember', label: 'جمر', color: 'linear-gradient(135deg,#ffb35c,#ff5a2b)' },
  { id: 'violet', label: 'بنفسج', color: 'linear-gradient(135deg,#c2b8ff,#7a68ff)' },
  { id: 'mint', label: 'نعناع', color: 'linear-gradient(135deg,#9cf5d8,#20c894)' },
  { id: 'sky', label: 'سماء', color: 'linear-gradient(135deg,#a8cfff,#3a8dff)' },
];

export function SettingsView({
  settings,
  config,
  version,
  onSave,
  onClearLibrary,
  onInstall,
  canInstall,
}: Props) {
  const limits = config?.limits;
  const retention = limits?.retentionMs ?? 0;
  const retentionText = !retention
    ? '—'
    : retention >= 86_400_000
      ? `${Math.round(retention / 86_400_000)} يوم`
      : `${Math.max(1, Math.round(retention / 3_600_000))} ساعة`;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>الإعدادات</h1>
          <p>خصّص قطفة كما تحب. كل الإعدادات محفوظة لجهازك فقط.</p>
        </div>
      </div>

      <div className="settings-grid">
        <section className="set-card">
          <h3>
            <Icon name="moon" size={17} />
            المظهر
          </h3>
          <p>اختر الوضع واللون الأساسي.</p>

          <div className="field" style={{ marginBottom: 16 }}>
            <label>الوضع</label>
            <div className="segmented" role="group" aria-label="وضع الألوان">
              <button
                type="button"
                aria-pressed={settings.theme === 'dark'}
                onClick={() => onSave({ theme: 'dark' })}
              >
                <Icon name="moon" size={13} />
                داكن
              </button>
              <button
                type="button"
                aria-pressed={settings.theme === 'light'}
                onClick={() => onSave({ theme: 'light' })}
              >
                <Icon name="sun" size={13} />
                فاتح
              </button>
            </div>
          </div>

          <div className="field">
            <label>لون التمييز</label>
            <div className="swatches">
              {ACCENTS.map((accent) => (
                <button
                  key={accent.id}
                  type="button"
                  className="swatch"
                  style={{ ['--swatch' as string]: accent.color }}
                  aria-pressed={settings.accent === accent.id}
                  aria-label={accent.label}
                  title={accent.label}
                  onClick={() => onSave({ accent: accent.id })}
                />
              ))}
            </div>
          </div>
        </section>

        <section className="set-card">
          <h3>
            <Icon name="download" size={17} />
            التحميل الافتراضي
          </h3>
          <p>ما نختاره تلقائياً عند فتح أي فيديو.</p>

          <div className="field" style={{ marginBottom: 14 }}>
            <label>الجودة الافتراضية</label>
            <select
              className="select"
              value={settings.defaultHeight}
              onChange={(event) => onSave({ defaultHeight: Number(event.target.value) })}
            >
              {[2160, 1440, 1080, 720, 480, 360].map((height) => (
                <option key={height} value={height}>
                  {height >= 2160 ? '4K — 2160p' : height >= 1440 ? '2K — 1440p' : `${height}p`}
                </option>
              ))}
            </select>
          </div>

          <div className="field" style={{ marginBottom: 14 }}>
            <label>صيغة الصوت</label>
            <div className="segmented" role="group" aria-label="صيغة الصوت الافتراضية">
              <button
                type="button"
                aria-pressed={settings.defaultAudio === 'mp3'}
                onClick={() => onSave({ defaultAudio: 'mp3' })}
              >
                MP3
              </button>
              <button
                type="button"
                aria-pressed={settings.defaultAudio === 'm4a'}
                onClick={() => onSave({ defaultAudio: 'm4a' })}
              >
                M4A
              </button>
            </div>
          </div>

          <div className="field">
            <label>دقة القص</label>
            <div className="segmented" role="group" aria-label="دقة القص">
              <button
                type="button"
                aria-pressed={settings.trimMode === 'fast'}
                onClick={() => onSave({ trimMode: 'fast' })}
              >
                <Icon name="zap" size={13} />
                سريع
              </button>
              <button
                type="button"
                aria-pressed={settings.trimMode === 'exact'}
                onClick={() => onSave({ trimMode: 'exact' })}
              >
                <Icon name="scissors" size={13} />
                دقيق
              </button>
            </div>
            <span className="hint" style={{ marginTop: 6 }}>
              {settings.trimMode === 'fast'
                ? 'يبدأ فوراً من أقرب إطار رئيسي — الأسرع والأفضل عادةً.'
                : 'يعيد ترميز حدود المقطع لتطابق الثانية بدقة، أبطأ قليلاً.'}
            </span>
          </div>
        </section>

        <section className="set-card">
          <h3>
            <Icon name="zap" size={17} />
            السلوك
          </h3>
          <p>تفاصيل صغيرة توفّر وقتك.</p>

          <div className="switch">
            <div className="switch-text">
              <strong>تنزيل تلقائي عند الجاهزية</strong>
              <span>يبدأ الملف بالتنزيل دون ضغط إضافي.</span>
            </div>
            <button
              type="button"
              className="toggle"
              role="switch"
              aria-checked={settings.autoDownload}
              aria-label="تنزيل تلقائي"
              onClick={() => onSave({ autoDownload: !settings.autoDownload })}
            />
          </div>

          <div className="switch">
            <div className="switch-text">
              <strong>حفظ الصورة المصغّرة</strong>
              <span>تظهر في المكتبة بعد انتهاء الملف.</span>
            </div>
            <button
              type="button"
              className="toggle"
              role="switch"
              aria-checked={settings.saveThumbnails}
              aria-label="حفظ الصورة المصغّرة"
              onClick={() => onSave({ saveThumbnails: !settings.saveThumbnails })}
            />
          </div>

          <div className="switch">
            <div className="switch-text">
              <strong>تثبيت كتطبيق</strong>
              <span>أيقونة على الشاشة الرئيسية وتجربة ملء الشاشة.</span>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onInstall}
              disabled={!canInstall}
              title={canInstall ? 'ثبّت قطفة' : 'استخدم قائمة المتصفح ← إضافة إلى الشاشة الرئيسية'}
            >
              <Icon name="plus" size={13} />
              تثبيت
            </button>
          </div>
        </section>

        <section className="set-card">
          <h3>
            <Icon name="info" size={17} />
            عن قطفة
          </h3>
          <p>خدمة مجانية بالكامل، بلا حساب ولا اشتراك.</p>
          <div className="about-list">
            <div>
              <span>الإصدار</span>
              <b>{version || config?.version || '1.0.0'}</b>
            </div>
            <div>
              <span>مدة بقاء الملفات</span>
              <b>{retentionText}</b>
            </div>
            <div>
              <span>مساحتك</span>
              <b>{limits ? formatBytes(limits.ownerBytes) : '—'}</b>
            </div>
            <div>
              <span>أقصى مدة مقطع</span>
              <b>{limits ? `${Math.round(limits.maxClipSeconds / 60)} دقيقة` : '—'}</b>
            </div>
            <div>
              <span>تنزيلات متزامنة</span>
              <b>{limits ? `${limits.maxConcurrentPerOwner}` : '—'}</b>
            </div>
            <div>
              <span>الحد اليومي</span>
              <b>{limits ? `${limits.dailyJobs} عملية` : '—'}</b>
            </div>
          </div>

          <div className="divider" />

          <button type="button" className="btn btn-danger btn-sm btn-block" onClick={onClearLibrary}>
            <Icon name="trash" size={14} />
            حذف كل ملفاتي
          </button>
          <p className="hint" style={{ marginTop: 8 }}>
            يحذف الملفات من الخادم فوراً. لا يمكن التراجع.
          </p>
        </section>
      </div>

      <div className="site-foot">
        <span>قطفة — اقتطف لحظتك.</span>
        <div className="links">
          <span>حمّل فقط ما تملك حقوقه.</span>
          <span>·</span>
          <span>بلا إعلانات، بلا تتبّع.</span>
        </div>
      </div>
    </div>
  );
}
