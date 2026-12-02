const base = process.env.QATFA_BASE || 'https://qatfa-production.up.railway.app';
const ids = process.argv.slice(2);
const gapMs = Number(process.env.QATFA_GAP || 20000);

const log = (line) => process.stdout.write(`${line}\n`);

for (const id of ids.length ? ids : ['9bZkp7q19f0']) {
  const started = Date.now();
  try {
    const res = await fetch(`${base}/api/resolve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: `https://www.youtube.com/watch?v=${id}` }),
      signal: AbortSignal.timeout(150_000),
    });
    const data = await res.json().catch(() => ({}));
    const ms = Date.now() - started;
    if (data.video) {
      const heights = [...new Set((data.video.formats || []).map((f) => f.height))].sort((a, b) => b - a);
      log(`${id} ${res.status} ${ms}ms OK ${JSON.stringify(heights)} ${String(data.video.title || '').slice(0, 30)}`);
    } else {
      log(`${id} ${res.status} ${ms}ms FAIL ${String(data.message || data.error || '').slice(0, 60)}`);
    }
  } catch (error) {
    log(`${id} ERR ${String(error.message).slice(0, 80)}`);
  }
  if (gapMs > 0) await new Promise((resolve) => setTimeout(resolve, gapMs));
}
