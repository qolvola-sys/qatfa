import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const base = process.env.BASE || 'http://127.0.0.1:8787';
const url = process.argv[2] || 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';
const start = process.argv[3] === 'full' ? null : Number(process.argv[3] || 60);
const end = process.argv[4] === 'full' ? null : Number(process.argv[4] || 72);
const height = Number(process.argv[5] || 1080);
const kind = process.argv[6] === 'audio' ? 'audio' : 'video';
const audioFormat = process.argv[7] === 'm4a' ? 'm4a' : 'mp3';

let cookie = '';
async function call(path, options = {}) {
  const response = await fetch(base + path, {
    ...options,
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
      ...(options.headers || {}),
    },
  });
  const set = response.headers.getSetCookie?.() || [];
  if (set.length) cookie = set.map((part) => part.split(';')[0]).join('; ');
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: response.status, data };
}

await call('/api/config');
const created = await call('/api/jobs', {
  method: 'POST',
  body: JSON.stringify({
    items: [{ url, kind, height: kind === 'video' ? height : undefined, audioFormat, start, end }],
  }),
});
const id = created.data?.jobs?.[0]?.id;
console.log('create', created.status, id || JSON.stringify(created.data).slice(0, 300));
if (!id) process.exit(1);

let job = null;
for (let i = 0; i < 180; i += 1) {
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const { data } = await call(`/api/jobs/${id}`);
  job = data.job;
  if (job.status === 'done' || job.status === 'error') break;
}
console.log('final', JSON.stringify({ status: job?.status, size: job?.size, start: job?.start, end: job?.end, error: job?.error, height: job?.height }));
if (job?.status !== 'done') process.exit(0);

const ext = kind === 'audio' ? (audioFormat === 'm4a' ? 'm4a' : 'mp3') : 'mp4';
const file = `.tmptest/out.${ext}`;
const response = await fetch(base + job.downloadUrl, { headers: { cookie } });
fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size:stream=codec_type,width,height,codec_name', '-of', 'json', file], { encoding: 'utf8' });
const parsed = JSON.parse(probe);
const video = parsed.streams.find((s) => s.codec_type === 'video');
console.log('probe', JSON.stringify({ duration: parsed.format.duration, size: parsed.format.size, width: video?.width, height: video?.height, vcodec: video?.codec_name, acodec: parsed.streams.find((s) => s.codec_type === 'audio')?.codec_name }));
