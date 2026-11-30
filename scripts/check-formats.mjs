const base = process.env.BASE || 'https://qatfa-production.up.railway.app';
const videos = [
  'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
  'https://www.youtube.com/watch?v=jNQXAC9IVRw',
  'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  'https://www.youtube.com/watch?v=9bZkp7q19f0',
];

for (const url of videos) {
  const started = Date.now();
  const res = await fetch(base + '/api/resolve', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text.slice(0, 120) };
  }
  const video = data.video;
  console.log('---', url, res.status, `${Date.now() - started}ms`);
  if (!video) {
    console.log('error:', JSON.stringify(data.error || data.raw));
    continue;
  }
  console.log('title:', JSON.stringify(video.title));
  console.log('heights:', JSON.stringify((video.formats || []).map((f) => f.height)));
  console.log('audio:', JSON.stringify(video.audio));
}
