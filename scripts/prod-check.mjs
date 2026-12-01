const base = process.env.QATFA_BASE || 'https://qatfa-production.up.railway.app';
const ids = [
  'dQw4w9WgXcQ',
  '9bZkp7q19f0',
  'aqz-KE-bpKQ',
  'kJQP7kiw5Fk',
  'JGwWNGJdvx8',
  'RgKAFK5djSk',
  'OPf0YbXqDm0',
  'fJ9rUzIMcZQ',
  'hTWKbfoikeg',
  'CevxZvSJLk8',
];

let ok = 0;
for (const id of ids) {
  const started = Date.now();
  try {
    const res = await fetch(`${base}/api/resolve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: `https://www.youtube.com/watch?v=${id}` }),
      signal: AbortSignal.timeout(120_000),
    });
    const data = await res.json();
    const video = data.video;
    const ms = Date.now() - started;
    if (video) {
      ok += 1;
      const heights = [...new Set((video.formats || []).map((format) => format.height))].sort((a, b) => b - a);
      console.log(`${id} ${res.status} ${ms}ms max=${heights[0]} ${JSON.stringify(heights)} ${video.title?.slice(0, 28)}`);
    } else {
      console.log(`${id} ${res.status} ${ms}ms FAIL ${data.message || data.error}`);
    }
  } catch (error) {
    console.log(`${id} ERR ${String(error.message).slice(0, 80)}`);
  }
}
console.log(`\n${ok}/${ids.length} resolved`);
