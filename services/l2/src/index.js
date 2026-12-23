import http from 'node:http';
import fs from 'node:fs';
import { createYoga, createSchema } from 'graphql-yoga';
import { typeDefs } from './schema.js';
import { resolvers } from './resolvers.js';
import { initDb, findUserById } from './db.js';
import { tokenFromRequest } from './auth.js';

const PORT = Number(process.env.PORT || 4000);
const UPLOADS_DIR = process.env.UPLOADS_DIR || '/app/uploads';
const schema = createSchema({ typeDefs, resolvers });

const yoga = createYoga({
  schema,
  graphqlEndpoint: '/graphql',
  maskedErrors: false,
  landingPage: false,
  context: async ({ request }) => {
    const claims = tokenFromRequest(request);
    const viewer = claims?.stage === 'access' && claims.sub ? await findUserById(claims.sub) : null;
    return { viewer, claims };
  },
});

// Rate limiter keyed on the client-supplied X-Forwarded-For header.
const RATE_LIMIT = 30;
const WINDOW_MS = 1000;
const hits = new Map();

function clientKey(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) return String(forwarded).split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function rateLimited(req, res) {
  const key = clientKey(req);
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    res.writeHead(429, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ errors: [{ message: 'Too many requests' }] }));
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  return false;
}

const landing = `<!doctype html>
<html><head><title>Acme SaaS Platform</title></head>
<body>
  <h1>Acme SaaS Platform</h1>
  <p>API endpoint: <code>/graphql</code></p>
</body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(landing);
  }
  if (url.pathname.startsWith('/graphql')) {
    if (rateLimited(req, res)) return;
    return yoga(req, res);
  }
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('Not found');
});

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
await initDb();
server.listen(PORT, '0.0.0.0', () => console.log(`[L2] Acme SaaS API listening on :${PORT}`));
