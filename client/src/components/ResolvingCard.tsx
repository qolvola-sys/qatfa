import { extractVideoId } from '../youtube';
import { Icon } from './Icons';

/** Instant skeleton shown while YouTube metadata is being fetched. */
export function ResolvingCard({ url }: { url: string }) {
  const id = extractVideoId(url);
  const thumbnail = id ? `/api/thumb?u=${encodeURIComponent(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`)}` : null;

  return (
    <div className="workspace" aria-busy="true">
      <div>
        <div className="preview">
          {thumbnail ? <img src={thumbnail} alt="" fetchPriority="high" /> : null}
          <div className="preview-play">
            <span
              style={{
                width: 56,
                height: 56,
                borderRadius: '50%',
                display: 'grid',
                placeItems: 'center',
                background: 'rgba(255,255,255,.92)',
                color: '#111',
                boxShadow: '0 10px 30px rgba(0,0,0,.45)',
              }}
            >
              <Icon name="loader" size={22} className="spin" />
            </span>
          </div>
          <div className="preview-meta">
            <span className="chip">
              <Icon name="zap" size={13} />
              نقرأ البيانات…
            </span>
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          <div className="skeleton" style={{ height: 22, width: '82%' }} />
          <div className="skeleton" style={{ height: 13, width: '48%', marginTop: 9 }} />
        </div>
      </div>

      <div className="workspace-side">
        <div className="panel">
          <div className="panel-head">
            <h3>
              <Icon name="scissors" size={16} />
              اقتطع اللحظة
            </h3>
            <span className="chip accent" style={{ height: 24 }}>
              جارٍ التجهيز
            </span>
          </div>
          <div className="skeleton" style={{ height: 58, borderRadius: 12 }} />
          <div className="trim-times">
            <div className="skeleton" style={{ height: 42, borderRadius: 12 }} />
            <div className="skeleton" style={{ height: 42, borderRadius: 12 }} />
          </div>
          <p className="hint" style={{ marginTop: 12 }}>
            نجلب الجودات المتاحة من يوتيوب. عادةً يستغرق ذلك ثوانٍ قليلة.
          </p>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h3>
              <Icon name="video" size={16} />
              الجودة
            </h3>
          </div>
          <div className="fmt-grid">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="skeleton" style={{ height: 60, borderRadius: 12 }} />
            ))}
          </div>
          <div className="skeleton" style={{ height: 52, borderRadius: 14, marginTop: 16 }} />
        </div>
      </div>
    </div>
  );
}
