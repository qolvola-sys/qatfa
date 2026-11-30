import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const r = spawnSync('yt-dlp', [
  '--ignore-config', '-J', '--no-warnings', '--no-playlist',
  '--extractor-args', 'youtube:player_client=tv_embedded;formats=missing_pot,duplicate',
  'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120000 });
if (r.status !== 0) {
  console.log('FAIL', r.stderr?.slice(-800));
  process.exit(1);
}
const j = JSON.parse(r.stdout);
for (const f of j.formats) {
  if (!f.height) continue;
  console.log(
    String(f.height).padStart(4),
    String(f.format_id).padStart(6),
    String(f.vcodec).slice(0, 14).padEnd(14),
    String(f.acodec).slice(0, 10).padEnd(10),
    f.ext,
    Math.round((f.filesize || f.filesize_approx || 0) / 1048576) + 'MB',
    (f.url || '').includes('pot=') ? 'POT' : 'nopot',
  );
}
fs.writeFileSync('.info.json', r.stdout);
