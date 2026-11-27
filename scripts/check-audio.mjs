const base = 'http://127.0.0.1:8787';
const audioFormat = process.argv[2] === 'm4a' ? 'm4a' : 'mp3';
const body = {
  items: [
    {
      url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      kind: 'audio',
      audioFormat,
      start: 60,
      end: 75,
      duration: 635,
      title: 'Audio check',
    },
  ],
};

const created = await fetch(base + '/api/jobs', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
const cookie = (created.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
const payload = await created.json();
const id = payload.jobs[0].id;
console.log('created', id, 'cookie?', Boolean(cookie));

for (let i = 0; i < 120; i += 1) {
  await new Promise((r) => setTimeout(r, 1000));
  const list = await fetch(base + '/api/jobs', { headers: { cookie } }).then((r) => r.json());
  const job = list.jobs.find((x) => x.id === id);
  if (job && (job.status === 'done' || job.status === 'error')) {
    console.log(JSON.stringify({ status: job.status, size: job.size, error: job.error }));
    if (job.status === 'done') {
      const res = await fetch(base + job.downloadUrl, { headers: { cookie } });
      const buf = Buffer.from(await res.arrayBuffer());
      const fs = await import('node:fs');
      fs.writeFileSync(`.tmptest/check.${audioFormat === 'm4a' ? 'm4a' : 'mp3'}`, buf);
      console.log('saved', buf.length);
    }
    break;
  }
}
