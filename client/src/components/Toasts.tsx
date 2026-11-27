import type { Toast } from '../types';
import { Icon } from './Icons';

export function Toasts({ items, onDismiss }: { items: Toast[]; onDismiss: (id: number) => void }) {
  if (!items.length) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((toast) => (
        <div key={toast.id} className={`toast ${toast.tone}`}>
          <Icon
            name={toast.tone === 'success' ? 'check-circle' : toast.tone === 'error' ? 'alert' : 'info'}
            size={17}
          />
          <span className="grow">{toast.message}</span>
          {toast.action ? (
            <button
              type="button"
              onClick={() => {
                toast.action?.run();
                onDismiss(toast.id);
              }}
            >
              {toast.action.label}
            </button>
          ) : null}
          <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => onDismiss(toast.id)} aria-label="إغلاق">
            <Icon name="x" size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
