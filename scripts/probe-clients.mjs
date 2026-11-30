import { spawnSync } from 'node:child_process';

const url = process.argv[2] || 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';
const clients = [
  'default',
  'mweb',
  'web',
  'web_safari',
  'tv',
  'tv_embedded',
  'web_embedded',
  'android',
  'android_vr',
  'ios',
];

for (const client of clients) {
  const args = [
    '--ignore-config',
    '-J',
    '--no-warnings',
    '--no-playlist',
    '--socket-timeout',
    '12',
    '--retries',
    '1',
    '--extractor-args',
    `youtube:player_client=${client};formats=missing_pot,duplicate`,
    url,
  ];
  const r = spawnSync('yt-dlp', args, { encoding: 'utf8', timeout: 60000, maxBuffer: 64 * 1024 * 1024 });
  let line = `${client.padEnd(13)} `;
  if (r.status === 0) {
    try {
      const info = JSON.parse(r.stdout);
      const heights = [...new Set((info.formats || []).filter((f) => f.height).map((f) => f.height))].sort((a, b) => b - a);
      line += `OK heights=${JSON.stringify(heights)} formats=${info.formats?.length}`;
    } catch (error) {
      line += `PARSE ${String(error).slice(0, 60)}`;
    }
  } else {
    const err = (r.stderr || '').split('\n').filter(Boolean).slice(-1)[0] || `exit ${r.status}`;
    line += `FAIL ${err.replace(/https?:\/\/\S+/g, '[url]').slice(0, 160)}`;
  }
  console.log(line);
}
