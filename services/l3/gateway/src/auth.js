import crypto from 'node:crypto';

const JWT_SECRET = process.env.JWT_SECRET || 'l3-shared-secret';

const b64u = (value) => Buffer.from(value).toString('base64url');
const unb64u = (value) => Buffer.from(value, 'base64url').toString('utf8');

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

export function tokenFromRequest(request) {
  const header = request?.headers?.get?.('authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  return verifyToken(header.slice(7));
}

export { b64u };
