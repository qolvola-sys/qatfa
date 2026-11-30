import { spawnSync } from 'node:child_process';

for (const dup of [true, false]) {
  for (const [name, url, selector] of [
    ['BBB1080', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', 'bv*[height=1080][vcodec^=avc][ext=mp4]+ba[acodec^=mp4a][ext=m4a]'],
    ['Rick1080', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'bv*[height=1080][vcodec^=avc][ext=mp4]+ba[acodec^=mp4a][ext=m4a]'],
    ['BBB1440', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', 'bv*[height=1440][vcodec^=av01][ext=mp4]+ba[acodec^=mp4a][ext=m4a]'],
    ['BBBaudio', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', 'ba[ext=m4a]/ba/b'],
  ]) {
    const formats = dup ? 'missing_pot,duplicate' : 'missing_pot';
    const r = spawnSync('yt-dlp', [
      '--ignore-config', '--no-warnings', '--no-playlist', '--simulate',
      '--extractor-args', `youtube:player_client=tv_embedded;formats=${formats}`,
      '-f', selector, '--print', '%(format_id)s',
      url,
    ], { encoding: 'utf8', timeout: 120000 });
    console.log(name, dup ? 'dup' : 'nodup', r.status === 0 ? r.stdout.trim() : (r.stderr || '').trim().split('\n').slice(-1)[0]);
  }
}
