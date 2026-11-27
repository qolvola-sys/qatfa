import { useEffect, useRef, useState } from 'react';
import type { SearchItem } from '../types';
import { api } from '../api';
import { errorMessage } from '../hooks';
import { formatDuration } from '../format';
import { Icon } from './Icons';

type Props = {
  onPick: (url: string) => void;
  onQuick: (item: SearchItem) => void;
};

const IDEAS = [
  'أغاني عربية 2026',
  'مقاطع مضحكة',
  'وثائقيات عربية',
  'بودكاست',
  'تعلم البرمجة',
  'أهداف كرة القدم',
];

export function SearchView({ onPick, onQuick }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [openSuggest, setOpenSuggest] = useState(false);
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const searched = useRef('');

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const data = await api.suggest(text);
        if (!controller.signal.aborted) {
          setSuggestions(data.items);
          setActive(-1);
        }
      } catch {
        // Suggestions are optional.
      }
    }, 260);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);

  const run = async (text: string) => {
    const value = text.trim();
    if (!value) {
      inputRef.current?.focus();
      return;
    }
    setQuery(value);
    setOpenSuggest(false);
    setLoading(true);
    setError(null);
    searched.current = value;
    try {
      const data = await api.search(value, 24);
      setResults(data.items);
    } catch (caught) {
      setError(errorMessage(caught));
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (active >= 0 && suggestions[active]) {
      void run(suggestions[active]);
      return;
    }
    void run(query);
  };

  const keyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!openSuggest || !suggestions.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => (index + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
    } else if (event.key === 'Escape') {
      setOpenSuggest(false);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>ابحث، ثم اقتطف.</h1>
          <p>ابحث في يوتيوب مباشرة، اختر الفيديو، وحدّد المقطع الذي تريده.</p>
        </div>
      </div>

      <form onSubmit={submit} role="search">
        <div className="searchbar">
          <Icon name="search" size={19} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setOpenSuggest(true);
            }}
            onFocus={() => setOpenSuggest(true)}
            onBlur={() => window.setTimeout(() => setOpenSuggest(false), 150)}
            onKeyDown={keyDown}
            placeholder="ابحث عن فيديو، أغنية، أو قناة…"
            aria-label="البحث في يوتيوب"
            autoComplete="off"
          />
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? <Icon name="loader" size={16} className="spin" /> : <Icon name="search" size={16} />}
            بحث
          </button>

          {openSuggest && suggestions.length ? (
            <div className="suggestions" role="listbox">
              {suggestions.map((suggestion, index) => (
                <button
                  key={suggestion}
                  type="button"
                  className={`suggestion ${index === active ? 'active' : ''}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => void run(suggestion)}
                  role="option"
                  aria-selected={index === active}
                >
                  <Icon name="search" size={14} />
                  {suggestion}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </form>

      {!results.length && !loading && !error ? (
        <div style={{ marginTop: 22 }}>
          <p className="hint" style={{ marginBottom: 10 }}>
            جرّب واحدة من هذه:
          </p>
          <div className="row wrap">
            {IDEAS.map((idea) => (
              <button key={idea} type="button" className="chip" onClick={() => void run(idea)}>
                {idea}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="empty" style={{ marginTop: 22 }}>
          <div className="glyph">
            <Icon name="alert" size={24} />
          </div>
          <h3>تعذّر البحث</h3>
          <p>{error}</p>
          <button type="button" className="btn btn-secondary" onClick={() => void run(searched.current || query)}>
            <Icon name="refresh" size={15} />
            حاول مرة أخرى
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="result-grid" aria-busy="true">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="result">
              <div className="skeleton" style={{ aspectRatio: '16 / 9', borderRadius: 0 }} />
              <div className="result-body">
                <div className="skeleton" style={{ height: 14, width: '90%' }} />
                <div className="skeleton" style={{ height: 11, width: '55%', marginTop: 6 }} />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {results.length ? (
        <>
          <p className="hint" style={{ marginTop: 18 }}>
            {results.length} نتيجة عن «{searched.current}»
          </p>
          <div className="result-grid">
            {results.map((item) => (
              <article key={item.id} className="result">
                <button
                  type="button"
                  className="result-thumb"
                  onClick={() => onPick(item.url)}
                  aria-label={`قص ${item.title}`}
                  style={{ border: 0, padding: 0, cursor: 'pointer' }}
                >
                  <img src={item.thumbnail} alt="" loading="lazy" decoding="async" width={320} height={180} />
                  {item.duration ? <span className="dur">{formatDuration(item.duration)}</span> : null}
                  <span className="hover-play">
                    <Icon name="scissors" size={26} />
                  </span>
                </button>
                <div className="result-body">
                  <div className="result-title">{item.title}</div>
                  <div className="result-channel">{item.channel || 'يوتيوب'}</div>
                  <div className="result-actions">
                    <button type="button" className="btn btn-primary" onClick={() => onPick(item.url)}>
                      <Icon name="scissors" size={13} />
                      قص
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={() => onQuick(item)}>
                      <Icon name="download" size={13} />
                      تنزيل
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
