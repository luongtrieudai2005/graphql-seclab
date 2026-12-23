import crypto from 'node:crypto';

const JWT_SECRET = process.env.JWT_SECRET || 'buildgrid-jwt-secret';
const SESSION_SECRET = process.env.SESSION_SECRET || 'buildgrid-session-secret';

export function hashPassword(password) {
  return crypto.createHash('sha256').update(String(password)).digest('hex');
}

const b64u = (value) => Buffer.from(value).toString('base64url');
const unb64u = (value) => Buffer.from(value, 'base64url').toString('utf8');

export function signToken(payload) {
  const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = b64u(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${h}.${p}`).digest('base64url');
  return `${h}.${p}.${sig}`;
}

export function verifyToken(token) {
  const parts = String(token).split('.');
  if (parts.length !== 3) return null;
  const [h, p, s] = parts;
  let header;
  try {
    header = JSON.parse(unb64u(h));
  } catch {
    return null;
  }
  if (header.alg !== 'HS256') return null;
  const expected = crypto.createHmac('sha256', JWT_SECRET).update(`${h}.${p}`).digest('base64url');
  if (s !== expected) return null;
  try {
    return JSON.parse(unb64u(p));
  } catch {
    return null;
  }
}

export function signSession(userId) {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(String(userId)).digest('base64url');
  return `${userId}.${sig}`;
}

export function userIdFromCookie(cookieHeader) {
  const match = /(?:^|;\s*)sid=([^;]+)/.exec(cookieHeader || '');
  if (!match) return null;
  const [rawId, sig] = match[1].split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(String(rawId)).digest('base64url');
  if (sig !== expected) return null;
  return Number(rawId);
}

export function bearerFromRequest(request) {
  const header = request?.headers?.get?.('authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  return verifyToken(header.slice(7));
}
