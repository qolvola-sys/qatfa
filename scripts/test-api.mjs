const base = process.env.BASE || 'http://127.0.0.1:8787';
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

const video = process.argv[2] || 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';
const start = Number(process.argv[3] || 10);
const end = Number(process.argv[4] || 16);
const height = Number(process.argv[5] || 360);

await call('/api/config');
const created = await call('/api/jobs', {
  method: 'POST',
  body: JSON.stringify({ url: video, kind: 'video', height, start, end }),
});
console.log('create', created.status, JSON.stringify(created.data).slice(0, 400));
const id = created.data?.jobs?.[0]?.id;
if (!id) process.exit(1);

let last = '';
for (let i = 0; i < 120; i += 1) {
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const { data } = await call(`/api/jobs/${id}`);
  const job = data.job;
  const line = `${job.status} ${job.phase} ${job.percent}% ${job.speed || ''} ${job.eta || ''} ${job.error || ''}`;
  if (line !== last) {
    console.log(line);
    last = line;
  }
  if (job.status === 'done' || job.status === 'error') {
    console.log('final', JSON.stringify(job).slice(0, 900));
    break;
  }
}
