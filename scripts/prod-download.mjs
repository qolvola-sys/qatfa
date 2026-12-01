import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const base = process.env.QATFA_BASE || 'https://qatfa-production.up.railway.app';
const id = process.argv[2] || 'dQw4w9WgXcQ';
const height = Number(process.argv[3] || 1080);
const kind = process.argv[4] || 'video';
const start = Number(process.argv[5] || 10);
const end = Number(process.argv[6] || 20);

const token = 'E'.repeat(43);
const cookie = `qatfa_uid=${token}`;
const outDir = path.join(os.tmpdir(), 'opencode', 'qatfa-files');
fs.mkdirSync(outDir, { recursive: true });

async function api(route, init = {}) {
  const res = await fetch(`${base}${route}`, {
    ...init,
    headers: { 'content-type': 'application/json', cookie, ...(init.headers || {}) },
  });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text };
  }
  if (!res.ok) throw new Error(`${route} ${res.status} ${JSON.stringify(body).slice(0, 200)}`);
  return body;
}

const url = `https://www.youtube.com/watch?v=${id}`;
const resolved = await api('/api/resolve', { method: 'POST', body: JSON.stringify({ url }) });
const heights = [...new Set(resolved.video.formats.map((format) => format.height))].sort((a, b) => b - a);
console.log(`resolve ok: ${resolved.video.title?.slice(0, 40)} | ${JSON.stringify(heights)}`);

const item =
  kind === 'audio'
    ? { url, kind: 'audio', audioFormat: 'mp3', start, end }
    : { url, kind: 'video', height, start, end };

const created = await api('/api/jobs', { method: 'POST', body: JSON.stringify({ items: [item] }) });
const jobId = created.jobs[0].id;
const started = Date.now();
let job = null;
while (Date.now() - started < 8 * 60 * 1000) {
  await new Promise((r) => setTimeout(r, 2000));
  job = (await api(`/api/jobs/${jobId}`)).job;
  if (['done', 'error', 'cancelled'].includes(job.status)) break;
}
console.log(`job ${job.status} ${((Date.now() - started) / 1000).toFixed(1)}s size=${job.size || 0} height=${job.height || '-'} ${job.error || ''}`);
if (job.status !== 'done' || !job.songId) process.exit(1);

const res = await fetch(`${base}/api/library/${job.songId}/file`, { headers: { cookie } });
if (!res.ok) {
  console.log('download failed', res.status);
  process.exit(1);
}
const buffer = Buffer.from(await res.arrayBuffer());
const file = path.join(outDir, `${id}-${kind === 'audio' ? 'mp3' : height + 'p'}.${kind === 'audio' ? 'mp3' : 'mp4'}`);
fs.writeFileSync(file, buffer);
const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height', '-show_entries', 'format=duration', '-of', 'json', file], { encoding: 'utf8' });
console.log(`file ${buffer.length}B -> ${file}`);
console.log(String(probe.stdout).replace(/\s+/g, ' ').slice(0, 300));
