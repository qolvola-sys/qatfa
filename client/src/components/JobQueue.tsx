import type { Job } from '../types';
import { formatBytes, qualityLabel } from '../format';
import { triggerDownload } from '../api';
import { Icon } from './Icons';

type Props = {
  jobs: Job[];
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
};

function phaseText(job: Job): string {
  switch (job.phase) {
    case 'queued':
      return 'في الانتظار…';
    case 'resolving':
      return 'نقرأ بيانات الفيديو…';
    case 'downloading':
      return job.speed ? `${job.percent}% · ${job.speed}` : `${job.percent}%`;
    case 'merging':
      return 'ندمج الصوت والصورة…';
    case 'audio':
      return 'نحوّل إلى MP3…';
    case 'finalizing':
      return 'ننهي الملف…';
    case 'done':
      return job.size ? formatBytes(job.size) : 'جاهز';
    case 'error':
      return job.error || 'فشل التنزيل';
    case 'cancelled':
      return 'أُلغي';
    default:
      return '';
  }
}

function thumbSrc(job: Job): string | null {
  if (!job.thumbnail) return null;
  if (job.thumbnail.startsWith('/api/art/')) return job.thumbnail;
  return `/api/thumb?u=${encodeURIComponent(job.thumbnail)}`;
}

export function JobQueue({ jobs, onCancel, onRetry, onRemove }: Props) {
  if (!jobs.length) return null;

  const done = jobs.filter((job) => job.status === 'done' && job.downloadUrl);
  const active = jobs.filter((job) => job.status === 'running' || job.status === 'queued');
  const finished = jobs.filter((job) => ['done', 'error', 'cancelled'].includes(job.status));

  const downloadAll = () => {
    done.forEach((job, index) => {
      window.setTimeout(() => {
        if (job.downloadUrl) triggerDownload(job.downloadUrl);
      }, index * 500);
    });
  };

  return (
    <section className="queue" aria-label="قائمة التنزيلات">
      <div className="section-head">
        <h2>
          <Icon name="download" size={18} />
          التنزيلات
          <span className="badge">{active.length || jobs.length}</span>
        </h2>
        <div className="section-actions">
          {done.length > 1 ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={downloadAll}>
              <Icon name="download" size={14} />
              تحميل الكل ({done.length})
            </button>
          ) : null}
          {finished.length ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => finished.forEach((job) => onRemove(job.id))}
            >
              مسح المنتهية
            </button>
          ) : null}
        </div>
      </div>

      <div className="job-list">
        {jobs.map((job) => {
          const src = thumbSrc(job);
          const running = job.status === 'running' || job.status === 'queued';
          const quality = job.kind === 'audio' ? 'MP3' : job.height ? qualityLabel(job.height) : 'فيديو';
          return (
            <div key={job.id} className={`job ${job.status} ${running ? 'running' : ''}`}>
              <div className="job-thumb">
                {src ? <img src={src} alt="" loading="lazy" decoding="async" /> : null}
                <span className="kind">
                  <Icon name={job.kind === 'audio' ? 'music' : 'video'} size={11} />
                </span>
              </div>

              <div className="job-body">
                <div className="job-title">{job.title || 'جارٍ جلب العنوان…'}</div>
                <div className="job-meta">
                  <span>{quality}</span>
                  {job.start !== null && job.end !== null ? (
                    <>
                      <span>·</span>
                      <span className="tabular">
                        {Math.round(job.end - job.start)} ثانية
                      </span>
                    </>
                  ) : null}
                  <span>·</span>
                  <span className={job.status === 'error' ? 'err' : ''}>{phaseText(job)}</span>
                  {job.status === 'running' && job.eta ? (
                    <>
                      <span>·</span>
                      <span>باقٍ {job.eta}</span>
                    </>
                  ) : null}
                </div>
                {running ? (
                  <div className="progress" role="progressbar" aria-valuenow={Math.round(job.percent)} aria-valuemin={0} aria-valuemax={100}>
                    <i style={{ width: `${Math.max(2, job.percent)}%` }} />
                  </div>
                ) : null}
              </div>

              <div className="job-actions">
                {job.status === 'done' && job.downloadUrl ? (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => triggerDownload(job.downloadUrl!)}>
                    <Icon name="download" size={14} />
                    تحميل
                  </button>
                ) : null}
                {job.status === 'error' || job.status === 'cancelled' ? (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onRetry(job.id)}>
                    <Icon name="refresh" size={14} />
                    إعادة
                  </button>
                ) : null}
                {running ? (
                  <button type="button" className="icon-btn" onClick={() => onCancel(job.id)} aria-label="إلغاء">
                    <Icon name="x" size={16} />
                  </button>
                ) : (
                  <button type="button" className="icon-btn" onClick={() => onRemove(job.id)} aria-label="إزالة">
                    <Icon name="trash" size={15} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
