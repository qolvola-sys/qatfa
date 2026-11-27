import type { VideoInfo } from '../types';
import { formatBytes, qualityLabel } from '../format';
import { Icon } from './Icons';

type Props = {
  video: VideoInfo;
  kind: 'video' | 'audio';
  height: number;
  audioFormat: 'mp3' | 'm4a';
  clipDuration: number;
  onKind: (kind: 'video' | 'audio') => void;
  onHeight: (height: number) => void;
  onAudioFormat: (format: 'mp3' | 'm4a') => void;
};

function scale(bytes: number | null, source: number | null, clip: number): number | null {
  if (!bytes) return null;
  if (!source || !clip || clip >= source) return bytes;
  return Math.round((bytes * clip) / source);
}

export function FormatPicker({
  video,
  kind,
  height,
  audioFormat,
  clipDuration,
  onKind,
  onHeight,
  onAudioFormat,
}: Props) {
  const formats = video.formats;
  const audioBytes = video.audio.sizeBytes;
  const mp3Bytes = clipDuration ? Math.round((clipDuration * 320_000) / 8) : null;

  return (
    <div>
      <div className="panel-head">
        <h3>
          <Icon name={kind === 'video' ? 'video' : 'music'} size={16} />
          {kind === 'video' ? 'الجودة' : 'الصيغة'}
        </h3>
        <div className="segmented" role="group" aria-label="نوع الملف">
          <button type="button" aria-pressed={kind === 'video'} onClick={() => onKind('video')}>
            <Icon name="video" size={14} />
            فيديو
          </button>
          <button type="button" aria-pressed={kind === 'audio'} onClick={() => onKind('audio')}>
            <Icon name="music" size={14} />
            صوت
          </button>
        </div>
      </div>

      {kind === 'video' ? (
        formats.length ? (
          <div className="fmt-grid" role="group" aria-label="جودة الفيديو">
            {formats.map((format) => {
              const size = scale(format.sizeBytes, video.duration, clipDuration);
              return (
                <button
                  key={format.height}
                  type="button"
                  className="fmt"
                  aria-pressed={height === format.height}
                  onClick={() => onHeight(format.height)}
                >
                  <strong>{qualityLabel(format.height)}</strong>
                  <span>
                    {format.fps ? `${Math.round(format.fps)} إطار` : 'MP4'}
                    {size ? ` · ${formatBytes(size)}` : ''}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="hint">لا تتوفر جودة فيديو لهذا الرابط. جرّب تحميله كصوت.</p>
        )
      ) : (
        <div className="fmt-grid" role="group" aria-label="صيغة الصوت">
          <button
            type="button"
            className="fmt"
            aria-pressed={audioFormat === 'mp3'}
            onClick={() => onAudioFormat('mp3')}
          >
            <span className="tag">شائع</span>
            <strong>MP3</strong>
            <span>320 ك.ب/ث · {formatBytes(mp3Bytes)}</span>
          </button>
          <button
            type="button"
            className="fmt"
            aria-pressed={audioFormat === 'm4a'}
            onClick={() => onAudioFormat('m4a')}
          >
            <strong>M4A</strong>
            <span>الصوت الأصلي · {formatBytes(scale(audioBytes, video.duration, clipDuration))}</span>
          </button>
        </div>
      )}

      {kind === 'video' && formats.length ? (
        <p className="hint" style={{ marginTop: 9 }}>
          الأحجام تقديرية. الملف النهائي MP4 بجودة {qualityLabel(height)}.
        </p>
      ) : null}
    </div>
  );
}
