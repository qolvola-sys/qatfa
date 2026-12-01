#!/usr/bin/env node
// Validate a Netscape cookies.txt from youtube.com before putting it on the server.
// Usage: node scripts/check-cookies.mjs cookies.txt
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const file = process.argv[2];
if (!file) {
  console.error('usage: node scripts/check-cookies.mjs <cookies.txt>');
  process.exit(1);
}

const full = path.resolve(file);
if (!fs.existsSync(full)) {
  console.error(`لا يوجد ملف بهذا المسار: ${full}`);
  process.exit(1);
}

const text = fs.readFileSync(full, 'utf8');
const lines = text.split(/\r?\n/).filter((line) => line && !line.startsWith('#') || line.startsWith('#HttpOnly_'));
const has = (name) => lines.some((line) => line.split('\t')[5] === name);
const required = ['SID', 'HSID', 'SSID', 'SAPISID'];
const missing = required.filter((name) => !has(name));

console.log(`الملف: ${full}`);
console.log(`عدد الكوكيز: ${lines.length}`);
console.log(`جلسة مسجّلة: ${missing.length === 0 ? 'نعم' : 'غير مكتملة'}`);
if (missing.length) console.log(`ناقص: ${missing.join(', ')}`);
console.log(`كوكي يوتيوب: ${has('VISITOR_INFO1_LIVE') || has('PREF') ? 'نعم' : 'غير مؤكد'}`);
console.log(`انتهاء الجلسة: ${has('LOGIN_INFO') ? 'طويلة (LOGIN_INFO)' : 'قد تكون قصيرة'}`);

const probe = spawnSync(
  'yt-dlp',
  [
    '--ignore-config',
    '-J',
    '--no-warnings',
    '--no-playlist',
    '--js-runtimes',
    'node',
    '--cookies',
    full,
    '--extractor-args',
    'youtube:player_client=web;fetch_pot=always',
    'https://www.youtube.com/watch?v=9bZkp7q19f0',
  ],
  { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120_000, shell: process.platform === 'win32' },
);

if (probe.status === 0) {
  try {
    const info = JSON.parse(probe.stdout);
    const heights = [...new Set((info.formats || []).filter((f) => f.height).map((f) => Math.round(f.height)))].sort(
      (a, b) => b - a,
    );
    console.log(`اختبار يوتيوب: نجح — الجودات ${heights.join(', ') || 'صوت فقط'}`);
    if (!heights.some((height) => height >= 720)) {
      console.log('تنبيه: لا توجد جودة 720p أو أعلى مع هذه الكوكيز.');
    }
  } catch {
    console.log('اختبار يوتيوب: نجح لكن تعذّرت قراءة الناتج.');
  }
} else {
  const stderr = String(probe.stderr || '');
  const line = stderr.split(/\r?\n/).find((row) => /ERROR/.test(row)) || stderr.slice(0, 200);
  console.log(`اختبار يوتيوب: فشل — ${line.trim().slice(0, 200)}`);
  console.log('تأكد أنك صدّرت الكوكيز من youtube.com وأنك مسجّل الدخول.');
}
