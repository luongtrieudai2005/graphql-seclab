import http from 'node:http';
import crypto from 'node:crypto';

const PORT = 4101;
const JWT_SECRET = process.env.JWT_SECRET || 'l3-shared-secret';

const USERS = [
  { id: 1, username: 'admin', email: 'admin@acme.test', password: 'admin123', role: 'admin' },
  { id: 2, username: 'bob', email: 'bob@acme.test', password: 'bob123', role: 'user' },
  { id: 3, username: 'dave', email: 'dave@globex.test', password: 'dave123', role: 'user' },
];

const b64u = (value) => Buffer.from(value).toString('base64url');

function sign(payload) {
  const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = b64u(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${h}.${p}`).digest('base64url');
  return `${h}.${p}.${sig}`;
}

const publicUser = (user) => ({ id: user.id, username: user.username, email: user.email, role: user.role });

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      try {
        resolve(JSON.parse(raw || '{}'));
      } catch {
        resolve({});
      }
    });
  });
}

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'POST' && url.pathname === '/login') {
    const { email, password } = await readBody(req);
    const user = USERS.find((u) => u.email === email && u.password === password);
    if (!user) return json(res, 401, { error: 'invalid credentials' });
    return json(res, 200, { token: sign({ sub: user.id, role: user.role }), user: publicUser(user) });
  }

  const userMatch = url.pathname.match(/^\/user\/(\d+)$/);
  if (req.method === 'GET' && userMatch) {
    const user = USERS.find((u) => u.id === Number(userMatch[1]));
    if (!user) return json(res, 404, { error: 'not found' });
    return json(res, 200, publicUser(user));
  }

  if (req.method === 'GET' && url.pathname === '/admin/flag') {
    const role = req.headers['x-user-role'];
    if (role !== 'admin') return json(res, 403, { error: 'forbidden' });
    return json(res, 200, { flag: 'FLAG{gateway_header_trust}' });
  }

  if (req.method === 'GET' && url.pathname === '/health') {
    res.end('ok');
    return;
  }

  json(res, 404, { error: 'not found' });
});

server.listen(PORT, '0.0.0.0', () => console.log(`[identity-api] listening on :${PORT}`));
