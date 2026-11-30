import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const base = 'https://qatfa-production.up.railway.app';
const token = 'A'.repeat(43);
const cookie = `qatfa_uid=${token}`;
const outDir = path.resolve('.tmp-test');
fs.mkdirSync(outDir, { recursive: true });

async function api(route, init = {}) {
  const res = await fetch(`${base}${route}`, {
    ...init,
    headers: { 'content-type': 'application/json', cookie, ...(init.headers || {}) },
  });
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  if (!res.ok) throw new Error(`${route} ${res.status} ${typeof body === 'string' ? body : JSON.stringify(body)}`);
  return body;
}

const items = [
  {
    url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    kind: 'video',
    height: 1080,
    start: 10,
    end: 20,
    title: 'BBB 1080 clip',
  },
  {
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    kind: 'video',
    height: 2160,
    start: 5,
    end: 10,
    title: 'Rick 2160 clip',
  },
  {
    url: 'https://www.youtube.com/watch?v=9bZkp7q19f0',
    kind: 'audio',
    audioFormat: 'mp3',
    start: 10,
    end: 20,
    title: 'Gangnam mp3',
  },
];

const started = Date.now();
const { jobs } = await api('/api/jobs', { method: 'POST', body: JSON.stringify({ items }) });
console.log(`created ${jobs.length} jobs in ${Date.now() - started}ms:`, jobs.map((j) => `${j.id.slice(0, 8)}/${j.height || 'audio'}`).join(' '));

const finished = new Map();
while (finished.size < jobs.length && Date.now() - started < 8 * 60 * 1000) {
  await new Promise((r) => setTimeout(r, 2000));
  for (const job of jobs) {
    if (finished.has(job.id)) continue;
    const { job: current } = await api(`/api/jobs/${job.id}`);
    if (current.status === 'done') {
      finished.set(job.id, current);
      console.log(`DONE ${current.title} | ${current.height || 'audio'} | ${current.size} bytes | ${((Date.now() - started) / 1000).toFixed(1)}s total`);
    } else if (current.status === 'error') {
      finished.set(job.id, current);
      console.log(`FAIL ${current.title} | ${current.error}`);
    }
  }
}

for (const job of finished.values()) {
  if (job.status !== 'done' || !job.songId) continue;
  const res = await fetch(`${base}/api/library/${job.songId}/file`, { headers: { cookie } });
  if (!res.ok) {
    console.log('download failed', job.title, res.status, await res.text());
    continue;
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  const ext = job.kind === 'audio' ? '.mp3' : '.mp4';
  const file = path.join(outDir, `${job.height || 'audio'}-${job.id.slice(0, 6)}${ext}`);
  fs.writeFileSync(file, buffer);
  const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height', '-show_entries', 'format=duration,size', '-of', 'json', file], { encoding: 'utf8' });
  let info = probe.stdout;
  if (probe.status !== 0) {
    const probe2 = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size', '-of', 'json', file], { encoding: 'utf8' });
    info = probe2.stdout || probe2.stderr;
  }
  console.log(`FILE ${path.basename(file)} ${buffer.length} bytes -> ${String(info).replace(/\s+/g, ' ').slice(0, 220)}`);
}
