import { useEffect, useRef, useState } from 'react';
import type { Chapter } from '../types';
import { clamp, formatClock, formatTimecode, parseClock } from '../format';

type Props = {
  duration: number;
  start: number;
  end: number;
  chapters?: Chapter[];
  onChange: (start: number, end: number) => void;
};

type Drag = {
  mode: 'start' | 'end' | 'move';
  originX: number;
  startValue: number;
  endValue: number;
  width: number;
};

const MIN_LENGTH = 0.5;

export function TrimTimeline({ duration, start, end, chapters = [], onChange }: Props) {
  const barRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!dragging) return;

    const move = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.width <= 0) return;
      const delta = ((event.clientX - drag.originX) / drag.width) * duration;
      if (drag.mode === 'start') {
        const next = clamp(drag.startValue + delta, 0, drag.endValue - MIN_LENGTH);
        onChange(Math.round(next * 10) / 10, drag.endValue);
      } else if (drag.mode === 'end') {
        const next = clamp(drag.endValue + delta, drag.startValue + MIN_LENGTH, duration);
        onChange(drag.startValue, Math.round(next * 10) / 10);
      } else {
        const shift = clamp(delta, -drag.startValue, duration - drag.endValue);
        onChange(
          Math.round((drag.startValue + shift) * 10) / 10,
          Math.round((drag.endValue + shift) * 10) / 10,
        );
      }
    };

    const up = () => {
      dragRef.current = null;
      setDragging(false);
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [dragging, duration, onChange]);

  const begin = (mode: Drag['mode']) => (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    const width = barRef.current?.getBoundingClientRect().width || 0;
    if (!width) return;
    event.preventDefault();
    event.stopPropagation();
    dragRef.current = { mode, originX: event.clientX, startValue: start, endValue: end, width };
    setDragging(true);
  };

  const nudge = (which: 'start' | 'end') => (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? 10 : 1;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (which === 'start') onChange(clamp(start - step, 0, end - MIN_LENGTH), end);
      else onChange(start, clamp(end - step, start + MIN_LENGTH, duration));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (which === 'start') onChange(clamp(start + step, 0, end - MIN_LENGTH), end);
      else onChange(start, clamp(end + step, start + MIN_LENGTH, duration));
    } else if (event.key === 'Home') {
      event.preventDefault();
      onChange(0, end);
    } else if (event.key === 'End') {
      event.preventDefault();
      onChange(start, duration);
    }
  };

  const pct = (value: number) => clamp((value / Math.max(duration, 0.1)) * 100, 0, 100);
  const left = pct(start);
  const width = Math.max(0.5, pct(end) - left);
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="trim">
      <div className="trim-bar" ref={barRef} style={{ direction: 'ltr' }}>
        <div className="trim-track" />
        {chapters.length > 0 ? (
          <div className="trim-chapters">
            {chapters.map((chapter, index) => (
              <i
                key={`${chapter.start}-${index}`}
                className="trim-chapter"
                style={{ left: `${pct(chapter.start)}%` }}
                title={chapter.title}
              />
            ))}
          </div>
        ) : null}
        <div
          className="trim-window"
          style={{ left: `${left}%`, width: `${width}%` }}
          onPointerDown={begin('move')}
          role="presentation"
        />
        <div
          className="trim-handle"
          style={{ left: `calc(${left}% - 8px)` }}
          onPointerDown={begin('start')}
          onKeyDown={nudge('start')}
          role="slider"
          tabIndex={0}
          aria-label="بداية المقطع"
          aria-valuemin={0}
          aria-valuemax={Math.max(0, end - MIN_LENGTH)}
          aria-valuenow={Math.round(start)}
          aria-valuetext={formatClock(start)}
        />
        <div
          className="trim-handle"
          style={{ left: `calc(${left + width}% - 8px)` }}
          onPointerDown={begin('end')}
          onKeyDown={nudge('end')}
          role="slider"
          tabIndex={0}
          aria-label="نهاية المقطع"
          aria-valuemin={start + MIN_LENGTH}
          aria-valuemax={duration}
          aria-valuenow={Math.round(end)}
          aria-valuetext={formatClock(end)}
        />
        <div className="trim-ruler" aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick}>{formatClock(duration * tick)}</span>
          ))}
        </div>
      </div>

      <div className="trim-times">
        <TimeField
          label="من"
          value={start}
          max={Math.max(0, end - MIN_LENGTH)}
          onCommit={(value) => onChange(value, end)}
        />
        <TimeField
          label="إلى"
          value={end}
          max={duration}
          min={start + MIN_LENGTH}
          onCommit={(value) => onChange(start, value)}
        />
      </div>
    </div>
  );
}

function TimeField({
  label,
  value,
  min = 0,
  max,
  onCommit,
}: {
  label: string;
  value: number;
  min?: number;
  max: number;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(formatTimecode(value));

  useEffect(() => {
    setDraft(formatTimecode(value));
  }, [value]);

  const commit = () => {
    const parsed = parseClock(draft);
    if (parsed === null) {
      setDraft(formatTimecode(value));
      return;
    }
    onCommit(clamp(parsed, min, max));
  };

  return (
    <label className="time-field">
      <span>{label}</span>
      <input
        value={draft}
        inputMode="numeric"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            (event.target as HTMLInputElement).blur();
          }
        }}
        aria-label={`وقت ${label}`}
      />
    </label>
  );
}
