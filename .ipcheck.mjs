import { spawnSync } from 'node:child_process';

for (const [name, url] of [
  ['BBB', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'],
  ['Rick', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
  ['Gangnam', 'https://www.youtube.com/watch?v=9bZkp7q19f0'],
]) {
  const r = spawnSync('yt-dlp', [
    '--ignore-config', '-J', '--no-warnings', '--no-playlist',
    '--extractor-args', 'youtube:player_client=tv_embedded;formats=missing_pot,duplicate',
    url,
  ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120000 });
  if (r.status !== 0) {
    console.log(name, 'FAIL', (r.stderr || '').slice(-200));
    continue;
  }
  const info = JSON.parse(r.stdout);
  const seen = new Set();
  for (const f of info.formats) {
    if (!f.height || seen.has(f.height)) continue;
    seen.add(f.height);
    const u = new URL(f.url);
    console.log(name, String(f.height).padStart(4), String(f.format_id).padStart(6), String(f.vcodec).slice(0, 10).padEnd(10), 'ip=' + (u.searchParams.get('ip') || '-'), 'n=' + (u.searchParams.has('n') ? 'yes' : 'no'), 'mh=' + (u.searchParams.get('mh') || '-'), 'host=' + u.host);
  }
}
