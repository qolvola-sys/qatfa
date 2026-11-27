import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, OWNERS_DIR } from './paths.js';

const COOKIE_NAME = 'qatfa_uid';
const COOKIE_TTL_MS = 400 * 24 * 60 * 60 * 1000;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function readCookie(req) {
  const header = req.get?.('cookie') || req.headers?.cookie;
  if (typeof header !== 'string') return null;
  let token = null;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== COOKIE_NAME) continue;
    if (token !== null) return null;
    token = part.slice(index + 1).trim();
  }
  return token;
}

function sameToken(left, right) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function ownerIdForToken(token) {
  return createHash('sha256').update(token).digest('hex').slice(0, 40);
}

export function ownerPaths(ownerId) {
  const root = path.join(OWNERS_DIR, ownerId);
  return {
    root,
    libraryFile: path.join(root, 'library.json'),
    settingsFile: path.join(root, 'settings.json'),
    studioDir: path.join(root, 'studio'),
    artDir: path.join(root, 'art'),
  };
}

export function ensureOwnerDirs(ownerId) {
  const paths = ownerPaths(ownerId);
  fs.mkdirSync(paths.studioDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(paths.artDir, { recursive: true, mode: 0o700 });
  return paths;
}

/**
 * Every browser gets an anonymous, signed-by-randomness identity. There is no
 * login: the cookie is the account, which keeps the public site frictionless.
 */
export function ownerMiddleware(req, res, next) {
  const current = readCookie(req);
  const valid = typeof current === 'string' && TOKEN_PATTERN.test(current);
  const token = valid ? current : randomBytes(32).toString('base64url');

  if (!valid) {
    const forwarded = String(req.get?.('x-forwarded-proto') || '').split(',')[0].trim();
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure || forwarded === 'https',
      path: '/',
      maxAge: COOKIE_TTL_MS,
    });
  }

  req.ownerId = ownerIdForToken(token);
  try {
    ensureOwnerDirs(req.ownerId);
  } catch {
    // Requests still work; producing files will surface the real error.
  }
  next();
}

export function tokenMatches(a, b) {
  try {
    return sameToken(a, b);
  } catch {
    return false;
  }
}

export { COOKIE_NAME, DATA_DIR };
