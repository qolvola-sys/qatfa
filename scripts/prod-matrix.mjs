import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const base = 'https://qatfa-production.up.railway.app';
const token = 'B'.repeat(43);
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

const cases = [
  { name: 'BBB 720', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', kind: 'video', height: 720, start: 10, end: 16 },
  { name: 'BBB 1440', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', kind: 'video', height: 1440, start: 10, end: 16 },
  { name: 'Rick 1080', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', kind: 'video', height: 1080, start: 5, end: 11 },
  { name: 'Gangnam m4a', url: 'https://www.youtube.com/watch?v=9bZkp7q19f0', kind: 'audio', audioFormat: 'm4a', start: 10, end: 16 },
  { name: 'Gangnam mp3', url: 'https://www.youtube.com/watch?v=9bZkp7q19f0', kind: 'audio', audioFormat: 'mp3', start: 10, end: 16 },
  { name: 'BBB mp3', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', kind: 'audio', audioFormat: 'mp3', start: 10, end: 16 },
];

for (const testCase of cases) {
  const started = Date.now();
  try {
    const { jobs } = await api('/api/jobs', { method: 'POST', body: JSON.stringify({ items: [testCase] }) });
    let job = jobs[0];
    while (!['done', 'error', 'cancelled'].includes(job.status) && Date.now() - started < 240000) {
      await new Promise((r) => setTimeout(r, 1500));
      ({ job } = await api(`/api/jobs/${job.id}`));
    }
    if (job.status !== 'done') {
      console.log(`FAIL ${testCase.name} ${job.status} ${job.error} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
      continue;
    }
    const res = await fetch(`${base}/api/library/${job.songId}/file`, { headers: { cookie } });
    const buffer = Buffer.from(await res.arrayBuffer());
    const ext = testCase.kind === 'audio' ? (testCase.audioFormat === 'm4a' ? '.m4a' : '.mp3') : '.mp4';
    const file = path.join(outDir, `${testCase.name.replace(/\s+/g, '-')}${ext}`);
    fs.writeFileSync(file, buffer);
    const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height', '-show_entries', 'format=duration,size', '-of', 'json', file], { encoding: 'utf8' });
    console.log(`OK   ${testCase.name} ${buffer.length}B ${((Date.now() - started) / 1000).toFixed(1)}s ${String(probe.stdout).replace(/\s+/g, ' ').slice(0, 200)}`);
  } catch (error) {
    console.log(`ERR  ${testCase.name} ${String(error.message).slice(0, 200)}`);
  }
}
