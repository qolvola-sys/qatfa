import { useEffect, useMemo, useState } from 'react';
import type { Settings, VideoInfo } from '../types';
import { clamp, formatBytes, formatDuration, qualityLabel } from '../format';
import { FormatPicker } from './FormatPicker';
import { TrimTimeline } from './TrimTimeline';
import { Icon } from './Icons';

export type ClipRequest = {
  url: string;
  kind: 'video' | 'audio';
  height: number;
  audioFormat: 'mp3' | 'm4a';
  start: number | null;
  end: number | null;
  duration: number;
  title: string;
  channel: string | null;
  thumbnail: string;
};

type Props = {
  video: VideoInfo;
  settings: Settings;
  maxFileMb: number;
  onAdd: (request: ClipRequest) => void;
  onPreview: (start: number, end: number) => void;
  onModeChange: (mode: 'fast' | 'exact') => void;
};

function pickHeight(video: VideoInfo, preferred: number): number {
  const heights = video.formats.map((format) => format.height).sort((a, b) => b - a);
  if (!heights.length) return 0;
  if (heights.includes(preferred)) return preferred;
  return heights.find((height) => height <= preferred) ?? heights[heights.length - 1];
}

export function VideoWorkspace({ video, settings, maxFileMb, onAdd, onPreview, onModeChange }: Props) {
  const duration = video.duration ?? 0;
  const [kind, setKind] = useState<'video' | 'audio'>('video');
  const [height, setHeight] = useState(() => pickHeight(video, settings.defaultHeight));
  const [audioFormat, setAudioFormat] = useState<'mp3' | 'm4a'>(settings.defaultAudio);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(duration);

  useEffect(() => {
    setKind('video');
    setHeight(pickHeight(video, settings.defaultHeight));
    setAudioFormat(settings.defaultAudio);
    setStart(0);
    setEnd(video.duration ?? 0);
    // A new video resets the workspace.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video.id]);

  const clipDuration = Math.max(0, end - start);
  const isFull = start <= 0.05 && end >= duration - 0.05;
  const activeFormat = video.formats.find((format) => format.height === height);
  const estimated =
    kind === 'video'
      ? activeFormat?.sizeBytes
        ? duration && !isFull
          ? Math.round((activeFormat.sizeBytes * clipDuration) / duration)
          : activeFormat.sizeBytes
        : null
      : audioFormat === 'mp3'
        ? Math.round((clipDuration * 320_000) / 8)
        : video.audio.sizeBytes && duration && !isFull
          ? Math.round((video.audio.sizeBytes * clipDuration) / duration)
          : video.audio.sizeBytes;

  const applyPreset = (seconds: number | 'full') => {
    if (seconds === 'full') {
      setStart(0);
      setEnd(duration);
      return;
    }
    const nextStart = clamp(start, 0, Math.max(0, duration - 1));
    setStart(nextStart);
    setEnd(Math.min(duration, nextStart + seconds));
  };

  const change = (nextStart: number, nextEnd: number) => {
    setStart(clamp(nextStart, 0, Math.max(0, nextEnd - 0.5)));
    setEnd(clamp(nextEnd, nextStart + 0.5, duration));
  };

  const submit = () => {
    if (!duration) return;
    onAdd({
      url: video.url,
      kind,
      height: kind === 'video' ? height : 0,
      audioFormat,
      start: isFull ? null : Math.round(start * 10) / 10,
      end: isFull ? null : Math.round(end * 10) / 10,
      duration,
      title: video.title,
      channel: video.channel,
      thumbnail: video.thumbnail,
    });
  };

  const thumbUrl = useMemo(() => `/api/thumb?u=${encodeURIComponent(video.thumbnail)}`, [video.thumbnail]);
  const oversize = Boolean(estimated && maxFileMb && estimated > maxFileMb * 1024 * 1024);
  const presets: Array<{ label: string; value: number | 'full' }> = [
    { label: 'المقطع كامل', value: 'full' },
    { label: '15 ثانية', value: 15 },
    { label: '30 ثانية', value: 30 },
    { label: 'دقيقة', value: 60 },
    { label: '3 دقائق', value: 180 },
  ];

  return (
    <div className="workspace">
      <div>
        <div className="preview">
          <img src={thumbUrl} alt="" width={480} height={360} fetchPriority="high" />
          <div className="preview-play">
            <button type="button" onClick={() => onPreview(start, end)} aria-label="معاينة المقطع">
              <Icon name="play" size={24} />
            </button>
          </div>
          <div className="preview-meta">
            <span className="chip">
              <Icon name="clock" size={13} />
              {formatDuration(duration)}
            </span>
            <span className="chip">
              <Icon name="shield" size={13} />
              بدون علامة مائية
            </span>
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          <h2 className="ws-title">{video.title}</h2>
          <div className="ws-sub">
            {video.channel ? <span>{video.channel}</span> : null}
            {video.channel ? <i className="dot" /> : null}
            <span>{video.heights.length ? `حتى ${qualityLabel(video.heights[0])}` : 'صوت فقط'}</span>
            <i className="dot" />
            <span className="chip good" style={{ height: 22 }}>
              جاهز
            </span>
          </div>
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
              {isFull ? 'الفيديو كامل' : `${formatDuration(clipDuration)}`}
            </span>
          </div>

          <TrimTimeline
            duration={duration}
            start={start}
            end={end}
            chapters={video.chapters}
            onChange={change}
          />

          <div className="trim-presets">
            {presets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className={`preset ${
                  preset.value === 'full' && isFull ? 'active' : ''
                }`}
                onClick={() => applyPreset(preset.value)}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="clip-summary">
            <Icon name="timer" size={14} />
            <span>
              من <strong>{formatDuration(start)}</strong> إلى <strong>{formatDuration(end)}</strong>
            </span>
            <span className="dim">·</span>
            <span>
              المدة <strong>{formatDuration(clipDuration)}</strong>
            </span>
            {estimated ? (
              <>
                <span className="dim">·</span>
                <span>≈ {formatBytes(estimated)}</span>
              </>
            ) : null}
          </div>
        </div>

        <div className="panel">
          <FormatPicker
            video={video}
            kind={kind}
            height={height}
            audioFormat={audioFormat}
            clipDuration={clipDuration}
            onKind={setKind}
            onHeight={setHeight}
            onAudioFormat={setAudioFormat}
          />

          <div className="mode-row">
            <div className="segmented" role="group" aria-label="دقة القص">
              <button
                type="button"
                aria-pressed={settings.trimMode === 'fast'}
                onClick={() => onModeChange('fast')}
              >
                <Icon name="zap" size={13} />
                قص سريع
              </button>
              <button
                type="button"
                aria-pressed={settings.trimMode === 'exact'}
                onClick={() => onModeChange('exact')}
              >
                <Icon name="scissors" size={13} />
                دقيق
              </button>
            </div>
            <p className="mode-hint">
              {settings.trimMode === 'fast'
                ? 'يبدأ فوراً ويقص عند أقرب إطار رئيسي (أسرع بكثير).'
                : 'إطار بإطار، أدق لكنه يستغرق وقتاً أطول.'}
            </p>
          </div>

          <div className="cta-row">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={submit}
              disabled={!duration || oversize}
            >
              <Icon name="download" size={18} />
              {isFull ? 'تنزيل الفيديو' : `تنزيل المقطع · ${formatDuration(clipDuration)}`}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-lg btn-icon"
              onClick={() => onPreview(start, end)}
              aria-label="معاينة"
              title="معاينة"
            >
              <Icon name="play" size={17} />
            </button>
          </div>
          {oversize ? (
            <p className="hint" style={{ marginTop: 9, color: 'var(--bad)' }}>
              الحجم المتوقع {formatBytes(estimated as number)} يتجاوز حد التنزيل ({maxFileMb} م.ب).
              اختر جودة أقل أو اقتطع جزءاً أقصر.
            </p>
          ) : (
            <p className="hint" style={{ marginTop: 9 }}>
              أضف أكثر من مقطع: عدّل البداية والنهاية ثم اضغط تنزيل مرة أخرى.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
