import { useEffect, useRef, useState } from 'react';
import { extractVideoId, splitLinks } from '../youtube';
import { Icon } from './Icons';

type Props = {
  busy: boolean;
  initialValue?: string;
  onResolve: (url: string) => void;
  onBatch: (urls: string[]) => void;
};

export function UrlBar({ busy, initialValue = '', onResolve, onBatch }: Props) {
  const [value, setValue] = useState(initialValue);
  const [batch, setBatch] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pasteHint, setPasteHint] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialValue) setValue(initialValue);
  }, [initialValue]);

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return;
      if (splitLinks(text).length > 1) {
        setBatch(true);
        setValue(text.trim());
        return;
      }
      setValue(text.trim());
      setError(null);
      inputRef.current?.focus();
      const id = extractVideoId(text);
      if (id) onResolve(text.trim());
    } catch {
      setPasteHint(true);
      window.setTimeout(() => setPasteHint(false), 2600);
      inputRef.current?.focus();
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (batch) {
      const links = splitLinks(value);
      const valid = links.filter((link) => extractVideoId(link));
      if (!valid.length) {
        setError('لم نجد روابط يوتيوب صالحة في النص.');
        return;
      }
      if (valid.length > 20) {
        setError('الحد الأقصى 20 رابطاً في المرة الواحدة.');
        return;
      }
      onBatch(valid);
      setValue('');
      return;
    }
    const trimmed = value.trim();
    if (!trimmed) {
      setError('الصق رابط فيديو من يوتيوب أولاً.');
      inputRef.current?.focus();
      return;
    }
    if (!extractVideoId(trimmed)) {
      setError('الرابط غير صالح. مثال: https://youtu.be/VIDEO_ID');
      return;
    }
    onResolve(trimmed);
  };

  return (
    <form onSubmit={submit} noValidate>
      {batch ? (
        <div className="batch-box">
          <textarea
            className="textarea"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={'https://youtu.be/...\nhttps://youtu.be/...\nhttps://youtu.be/...'}
            rows={4}
            spellCheck={false}
            autoFocus
          />
          <div className="batch-foot">
            <span className="hint">رابط في كل سطر — حتى 20 رابطاً، بالجودة الافتراضية.</span>
            <div className="row">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBatch(false)}>
                رابط واحد
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                {busy ? <Icon name="loader" size={15} className="spin" /> : <Icon name="download" size={15} />}
                تنزيل الكل
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="urlbox">
          <Icon name="link" size={19} style={{ marginInlineStart: 8, color: 'var(--dim)' }} />
          <input
            ref={inputRef}
            className="input"
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setError(null);
            }}
            placeholder="https://www.youtube.com/watch?v=..."
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            aria-label="رابط فيديو يوتيوب"
            aria-invalid={Boolean(error)}
          />
          <div className="urlbox-actions">
            <button type="button" className="btn btn-secondary" onClick={paste} title="لصق من الحافظة">
              <Icon name="paste" size={16} />
              لصق
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? <Icon name="loader" size={16} className="spin" /> : <Icon name="scissors" size={16} />}
              {busy ? 'نجهّز…' : 'قص وتنزيل'}
            </button>
          </div>
        </div>
      )}

      {error ? (
        <p className="hint" style={{ color: 'var(--bad)', marginTop: 8 }} role="alert">
          {error}
        </p>
      ) : pasteHint ? (
        <p className="hint" style={{ marginTop: 8 }}>
          لم نستطع قراءة الحافظة. الصق الرابط يدوياً (Ctrl+V).
        </p>
      ) : null}

      <div className="hero-foot">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setBatch((current) => !current)}
        >
          <Icon name="list" size={14} />
          {batch ? 'العودة لرابط واحد' : 'لصق عدة روابط'}
        </button>
        <span>·</span>
        <span>يدعم يوتيوب العادي، Shorts، وروابط youtu.be</span>
      </div>
    </form>
  );
}
