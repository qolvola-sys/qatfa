import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const url = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';
const combos = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ['android', 'default,mweb', 'tv', 'ios', 'web_safari', 'android_vr', 'mweb'];
const height = process.env.H || '360';

fs.mkdirSync('.tmptest', { recursive: true });

for (const combo of combos) {
  for (const f of fs.readdirSync('.tmptest')) fs.rmSync(`.tmptest/${f}`, { recursive: true, force: true });
  const selector = [
    `bv*[height<=${height}][vcodec^=avc][ext=mp4]+ba[acodec^=mp4a][ext=m4a]`,
    `bv*[height<=${height}][vcodec^=av01][ext=mp4]+ba[acodec^=mp4a][ext=m4a]`,
    `bv*[height<=${height}][ext=mp4]+ba[ext=m4a]`,
    `bv*[height<=${height}]+ba`,
    `b[height<=${height}]`,
  ].join('/');
  const args = [
    '--ignore-config', '--no-playlist', '--no-warnings', '--no-colors', '--newline',
    '--socket-timeout', '10', '--retries', '1', '--fragment-retries', '1',
    '--extractor-args', `youtube:player_client=${combo};formats=missing_pot,duplicate`,
    '-f', selector, '--merge-output-format', 'mp4',
    '--download-sections', '*0:00:05-0:00:20',
    '-o', `.tmptest/${combo.replace(/[^a-z_]/gi, '')}.%(ext)s`,
    url,
  ];
  const started = Date.now();
  const result = spawnSync('yt-dlp', args, { encoding: 'utf8', timeout: 120000 });
  const files = fs.readdirSync('.tmptest').map((name) => `${name}:${fs.statSync(`.tmptest/${name}`).size}`);
  const tail = `${result.stderr || ''}`.trim().split(/\r?\n/).slice(-1).join('').slice(0, 180);
  console.log(`${combo.padEnd(16)} ${String(Date.now() - started).padStart(6)}ms  ${files.join(',') || 'NO FILE'}  ${result.status}  ${tail}`);
}
