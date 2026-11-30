const base = 'https://qatfa-production.up.railway.app';
const key = 'qatfa-diag-2026';
const clients = 'tv_embedded,android_vr,default,android,mweb,web,web_safari,tv,ios,web_embedded';
const url = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';

for (const imp of ['1', '0']) {
  const started = Date.now();
  const res = await fetch(`${base}/api/diag/clients?key=${key}&imp=${imp}&clients=${clients}&url=${encodeURIComponent(url)}`, {
    signal: AbortSignal.timeout(240000),
  });
  const data = await res.json();
  console.log(`=== imp=${imp} (${Date.now() - started}ms) status ${res.status}`);
  for (const item of data.results || []) {
    if (item.ok) {
      console.log(`  ${item.client.padEnd(14)} OK max=${item.heights[0]} heights=${JSON.stringify(item.heights)} ${item.ms}ms`);
    } else {
      console.log(`  ${item.client.padEnd(14)} FAIL ${item.error} ${item.ms}ms`);
    }
  }
  if (data.error) console.log('error:', data.error);
}
