import { spawnSync } from 'node:child_process';

const client = process.argv[2];
if (!client) {
  console.error('usage: node .test-client.mjs <client>');
  process.exit(1);
}

const base = 'https://qatfa-production.up.railway.app';

const set = spawnSync('railway', ['variable', 'set', `QATFA_CLIENTS=${client}`, '-s', 'qatfa', '--json'], {
  encoding: 'utf8',
  shell: true,
  timeout: 120000,
});
console.log('set status:', set.status, (set.stdout || '').trim().slice(0, 200), (set.stderr || '').trim().slice(0, 200));

async function health() {
  try {
    const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(5000) });
    return res.ok;
  } catch {
    return false;
  }
}

let up = false;
for (let i = 0; i < 60; i += 1) {
  await new Promise((r) => setTimeout(r, 3000));
  if (await health()) {
    up = true;
    break;
  }
}
console.log('health after restart:', up);

if (!up) process.exit(1);

for (const id of ['aqz-KE-bpKQ', 'kJQP7kiw5Fk']) {
  const started = Date.now();
  const res = await fetch(`${base}/api/resolve`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url: `https://www.youtube.com/watch?v=${id}` }),
  });
  const data = await res.json();
  const v = data.video;
  console.log(
    id,
    res.status,
    `${Date.now() - started}ms`,
    v ? JSON.stringify((v.formats || []).map((f) => f.height)) : JSON.stringify(data.error),
  );
}
