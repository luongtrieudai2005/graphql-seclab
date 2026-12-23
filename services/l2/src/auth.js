import crypto from 'node:crypto';

const JWT_SECRET = process.env.JWT_SECRET || 'saas-dev-secret';

export function hashPassword(password) {
  return crypto.createHash('sha256').update(String(password)).digest('hex');
}

// Weak reset token: predictable from the e-mail address.
export function resetTokenFor(email) {
  return crypto.createHash('md5').update(String(email).toLowerCase()).digest('hex');
}

const b64u = (value) => Buffer.from(value).toString('base64url');
const unb64u = (value) => Buffer.from(value, 'base64url').toString('utf8');

export function signToken(payload) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const h = b64u(JSON.stringify(header));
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

export function tokenFromRequest(request) {
  const header = request?.headers?.get?.('authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  return verifyToken(header.slice(7));
}
