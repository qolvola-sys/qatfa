const base = 'https://qatfa-production.up.railway.app';
const ids = [
  'aqz-KE-bpKQ', // Big Buck Bunny 4K
  '9bZkp7q19f0', // Gangnam Style 4K
  'dQw4w9WgXcQ', // Rick Astley 4K
  'kJQP7kiw5Fk', // Despacito
  'JGwWNGJdvx8', // Shape of You
  'RgKAFK5djSk', // See You Again
  'OPf0YbXqDm0', // Uptown Funk
  'fJ9rUzIMcZQ', // Bohemian Rhapsody
  'hTWKbfoikeg', // Nirvana
  'CevxZvSJLk8', // Katy Perry Roar
];

for (const id of ids) {
  const res = await fetch(`${base}/api/resolve`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url: `https://www.youtube.com/watch?v=${id}` }),
  });
  const data = await res.json();
  const v = data.video;
  console.log(id, res.status, v ? `${v.title?.slice(0, 30)} | ${JSON.stringify((v.formats || []).map((f) => f.height))}` : JSON.stringify(data.error));
}
