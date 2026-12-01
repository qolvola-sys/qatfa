#!/usr/bin/env node
// Turn a Netscape cookies.txt into a single-line value for QATFA_COOKIES.
// Usage: node scripts/cookies-to-base64.mjs cookies.txt
import fs from 'node:fs';
import path from 'node:path';

const file = process.argv[2];
if (!file) {
  console.error('usage: node scripts/cookies-to-base64.mjs <cookies.txt>');
  process.exit(1);
}

const raw = fs.readFileSync(path.resolve(file));
const text = raw.toString('utf8');
if (!text.includes('\t') || !/# (HttpOnly_)?\.?youtube\.com/.test(text)) {
  console.error('هذا الملف لا يبدو ملف كوكيز نتسكيب صادراً عن يوتيوب.');
  process.exit(1);
}

const value = raw.toString('base64');
console.log(value);
console.error(`\nالطول: ${value.length} حرفاً. أضِفه إلى Railway باسم QATFA_COOKIES.`);
