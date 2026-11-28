export type VideoFormat = {
  height: number;
  fps: number | null;
  ext: string;
  sizeBytes: number | null;
  note: string | null;
};

export type Chapter = {
  title: string;
  start: number;
  end: number | null;
};

export type VideoInfo = {
  id: string;
  url: string;
  title: string;
  channel: string | null;
  duration: number | null;
  thumbnail: string;
  isLive: boolean;
  viewCount: number | null;
  uploadDate: string | null;
  heights: number[];
  formats: VideoFormat[];
  audio: { available: boolean; codec: string | null; sizeBytes: number | null };
  chapters: Chapter[];
  extractor: string | null;
};

export type JobPhase =
  | 'queued'
  | 'resolving'
  | 'downloading'
  | 'merging'
  | 'audio'
  | 'finalizing'
  | 'done'
  | 'error'
  | 'cancelled';

export type Job = {
  id: string;
  status: 'queued' | 'running' | 'done' | 'error' | 'cancelled';
  phase: JobPhase;
  percent: number;
  speed: string | null;
  eta: string | null;
  downloadedBytes: number;
  totalBytes: number;
  kind: 'video' | 'audio';
  height: number | null;
  audioFormat: 'mp3' | 'm4a';
  start: number | null;
  end: number | null;
  duration: number | null;
  title: string | null;
  channel: string | null;
  thumbnail: string | null;
  size: number;
  songId: string | null;
  error: string | null;
  errorCode: string | null;
  sourceUrl: string;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
  streamUrl: string | null;
  downloadUrl: string | null;
};

export type LibraryItem = {
  id: string;
  title: string;
  channel: string | null;
  kind: 'video' | 'audio';
  height: number | null;
  ext: string;
  size: number;
  duration: number;
  sourceDuration?: number;
  clipped?: boolean;
  clipStart: number;
  clipEnd: number;
  sourceUrl: string | null;
  thumbnail: string | null;
  createdAt: number;
  expiresAt: number;
  favorite: boolean;
  available: boolean;
};

export type Settings = {
  defaultHeight: number;
  defaultAudio: 'mp3' | 'm4a';
  trimMode: 'fast' | 'exact';
  saveThumbnails: boolean;
  autoDownload: boolean;
  theme: 'dark' | 'light';
  accent: string;
};

export type Limits = {
  maxConcurrent: number;
  maxConcurrentPerOwner: number;
  maxClipSeconds: number;
  maxSourceSeconds: number;
  maxFileMb: number;
  retentionMs: number;
  ownerBytes: number;
  dailyJobs: number;
};

export type AppConfig = {
  app: string;
  version: string;
  limits: Limits;
  settings: Settings;
};

export type SearchItem = {
  id: string;
  url: string;
  title: string;
  channel: string | null;
  duration: number | null;
  thumbnail: string;
};

export type Selection = {
  kind: 'video' | 'audio';
  height: number;
  audioFormat: 'mp3' | 'm4a';
  start: number;
  end: number;
};

export type Toast = {
  id: number;
  tone: 'info' | 'success' | 'error';
  message: string;
  action?: { label: string; run: () => void };
};
