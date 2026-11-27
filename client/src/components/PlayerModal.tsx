import { useEffect } from 'react';
import { Icon } from './Icons';
import { embedUrl } from '../youtube';

type Props = {
  id: string;
  title: string;
  start?: number;
  end?: number;
  onClose: () => void;
};

export function PlayerModal({ id, title, start = 0, end, onClose }: Props) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return (
    <div className="overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <h3 className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {title}
          </h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="إغلاق المعاينة">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="modal-body">
          <iframe
            src={embedUrl(id, start, end)}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      </div>
    </div>
  );
}
