import { useMemo, useState } from 'react';
import type { LibraryItem } from '../types';
import { formatBytes, formatDuration, qualityLabel, remaining, timeAgo } from '../format';
import { triggerDownload } from '../api';
import { Icon } from './Icons';

type Props = {
  items: LibraryItem[];
  totalBytes: number;
  ownerBytes: number;
  loading: boolean;
  onToggleFavorite: (item: LibraryItem) => void;
  onDelete: (item: LibraryItem) => void;
  onRecreate: (item: LibraryItem) => void;
  onRefresh: () => void;
  onGoHome: () => void;
};

type Filter = 'all' | 'video' | 'audio' | 'favorite';

export function LibraryView({
  items,
  totalBytes,
  ownerBytes,
  loading,
  onToggleFavorite,
  onDelete,
  onRecreate,
  onRefresh,
  onGoHome,
}: Props) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'new' | 'old' | 'big'>('new');

  const shown = useMemo(() => {
    const text = query.trim().toLowerCase();
    let list = items.filter((item) => {
      if (filter === 'favorite') return item.favorite;
      if (filter === 'audio') return item.kind === 'audio';
      if (filter === 'video') return item.kind === 'video';
      return true;
    });
    if (text) {
      list = list.filter(
        (item) =>
          item.title.toLowerCase().includes(text) ||
          (item.channel || '').toLowerCase().includes(text),
      );
    }
    return list.sort((a, b) => {
      if (sort === 'big') return b.size - a.size;
      if (sort === 'old') return a.createdAt - b.createdAt;
      return b.createdAt - a.createdAt;
    });
  }, [items, filter, query, sort]);

  const used = ownerBytes ? Math.min(100, Math.round((totalBytes / ownerBytes) * 100)) : 0;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>مكتبتي</h1>
          <p>كل ما حمّلته من قطفة — يبقى هنا حتى تحذفه أو تنتهي صلاحيته.</p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onRefresh}>
            <Icon name="refresh" size={14} />
            تحديث
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onGoHome}>
            <Icon name="plus" size={14} />
            مقطع جديد
          </button>
        </div>
      </div>

      <div className="panel" style={{ marginBottom: 18, display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ minWidth: 190, flex: 1 }}>
          <div className="row" style={{ justifyContent: 'space-between', fontSize: 12.5 }}>
            <span className="muted">المساحة المستخدمة</span>
            <strong className="tabular">
              {formatBytes(totalBytes)} / {formatBytes(ownerBytes)}
            </strong>
          </div>
          <div className="quota-bar">
            <i style={{ width: `${Math.max(2, used)}%` }} />
          </div>
        </div>
        <div className="row" style={{ gap: 18, fontSize: 12.5, color: 'var(--muted)' }}>
          <span>
            <strong className="tabular" style={{ color: 'var(--text)' }}>
              {items.length}
            </strong>{' '}
            عنصر
          </span>
          <span>
            <strong className="tabular" style={{ color: 'var(--text)' }}>
              {items.filter((item) => item.available).length}
            </strong>{' '}
            متاح
          </span>
          <span>
            <strong className="tabular" style={{ color: 'var(--text)' }}>
              {items.filter((item) => item.favorite).length}
            </strong>{' '}
            مفضّل
          </span>
        </div>
      </div>

      <div className="filters">
        {(
          [
            ['all', 'الكل'],
            ['video', 'فيديو'],
            ['audio', 'صوت'],
            ['favorite', 'المفضلة'],
          ] as Array<[Filter, string]>
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={`filter ${filter === value ? 'active' : ''}`}
            onClick={() => setFilter(value)}
          >
            {label}
          </button>
        ))}
        <span className="spacer" />
        <div className="searchbar" style={{ padding: '4px 12px', minWidth: 190 }}>
          <Icon name="search" size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="ابحث في مكتبتي…"
            aria-label="بحث في المكتبة"
            style={{ height: 30, fontSize: 13 }}
          />
        </div>
        <select
          className="select"
          value={sort}
          onChange={(event) => setSort(event.target.value as 'new' | 'old' | 'big')}
          aria-label="ترتيب"
          style={{ width: 'auto', padding: '7px 34px 7px 12px', fontSize: 12.5 }}
        >
          <option value="new">الأحدث</option>
          <option value="old">الأقدم</option>
          <option value="big">الأكبر حجماً</option>
        </select>
      </div>

      {loading ? (
        <div className="lib-grid" aria-busy="true">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="lib-card">
              <div className="skeleton" style={{ aspectRatio: '16 / 9', borderRadius: 0 }} />
              <div className="lib-body">
                <div className="skeleton" style={{ height: 14 }} />
                <div className="skeleton" style={{ height: 11, width: '60%', marginTop: 7 }} />
              </div>
            </div>
          ))}
        </div>
      ) : shown.length ? (
        <div className="lib-grid">
          {shown.map((item) => (
            <article key={item.id} className="lib-card">
              <div className="lib-thumb">
                {item.thumbnail ? (
                  <img src={item.thumbnail} alt="" loading="lazy" decoding="async" />
                ) : (
                  <div style={{ display: 'grid', placeItems: 'center', height: '100%', color: 'var(--dim)' }}>
                    <Icon name={item.kind === 'audio' ? 'music' : 'film'} size={26} />
                  </div>
                )}
                <span className="dur">{formatDuration(item.duration)}</span>
                {!item.available ? <span className="expired">انتهت الصلاحية</span> : null}
              </div>
              <div className="lib-body">
                <div className="lib-title" title={item.title}>
                  {item.title}
                </div>
                <div className="lib-meta">
                  <span className="chip" style={{ height: 21, padding: '0 7px', fontSize: 10.5 }}>
                    {item.kind === 'audio' ? 'MP3' : item.height ? qualityLabel(item.height) : 'فيديو'}
                  </span>
                  {item.kind === 'video' && item.clipEnd > item.clipStart ? (
                    <span className="tabular">
                      {formatDuration(item.clipStart)}–{formatDuration(item.clipEnd)}
                    </span>
                  ) : null}
                  <span>{formatBytes(item.size)}</span>
                </div>
                <div className="lib-meta">
                  <span>{timeAgo(item.createdAt)}</span>
                  <span>·</span>
                  <span>{item.available ? `تبقّى ${remaining(item.expiresAt)}` : 'محذوف'}</span>
                </div>
                <div className="lib-actions">
                  {item.available ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => triggerDownload(`/api/library/${item.id}/download`)}
                      >
                        <Icon name="download" size={13} />
                        <span>تنزيل</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-icon"
                        onClick={() => window.open(`/api/library/${item.id}/file`, '_blank', 'noopener')}
                        aria-label="معاينة"
                        title="معاينة"
                      >
                        <Icon name="play" size={12} />
                      </button>
                    </>
                  ) : (
                    <button type="button" className="btn btn-secondary" onClick={() => onRecreate(item)}>
                      <Icon name="refresh" size={13} />
                      <span>أعد التنزيل</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className={`btn btn-secondary btn-icon ${item.favorite ? 'active' : ''}`}
                    onClick={() => onToggleFavorite(item)}
                    aria-label={item.favorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
                    title="مفضّل"
                    style={item.favorite ? { color: 'var(--accent)' } : undefined}
                  >
                    <Icon name="heart" size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-icon"
                    onClick={() => onDelete(item)}
                    aria-label="حذف"
                    title="حذف"
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty">
          <div className="glyph">
            <Icon name={items.length ? 'search' : 'library'} size={26} />
          </div>
          <h3>{items.length ? 'لا نتائج مطابقة' : 'مكتبتك فارغة'}</h3>
          <p>
            {items.length
              ? 'جرّب كلمة أخرى أو أزل الفلاتر.'
              : 'حمّل أول مقطع، وسيظهر هنا مع كل تفاصيله لتتمكن من تنزيله مرة أخرى.'}
          </p>
          {!items.length ? (
            <button type="button" className="btn btn-primary" onClick={onGoHome}>
              <Icon name="scissors" size={15} />
              اقتطف أول مقطع
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
