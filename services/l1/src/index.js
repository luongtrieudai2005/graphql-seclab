import http from 'node:http';
import { createYoga, createSchema, isIntrospectionOperationString } from 'graphql-yoga';
import { typeDefs } from './schema.js';
import { resolvers } from './resolvers.js';
import { initDb, findUserById } from './db.js';
import { tokenFromRequest } from './auth.js';

const PORT = Number(process.env.PORT || 4000);
const schema = createSchema({ typeDefs, resolvers });

const blockIntrospection = {
  onParams({ params }) {
    if (typeof params.query === 'string' && isIntrospectionOperationString(params.query)) {
      throw new Error('Introspection is disabled on this endpoint');
    }
  },
};

const yoga = createYoga({
  schema,
  graphqlEndpoint: '/graphql',
  maskedErrors: false,
  landingPage: false,
  plugins: [blockIntrospection],
  context: async ({ request }) => {
    const claims = tokenFromRequest(request);
    const viewer = claims?.sub ? await findUserById(claims.sub) : null;
    return { viewer, claims };
  },
});

const devYoga = createYoga({
  schema,
  graphqlEndpoint: '/graphql/dev',
  maskedErrors: false,
  landingPage: false,
});

// --- Very naive HTTP rate limiter: counts HTTP requests, not GraphQL operations ---
const RATE_LIMIT = 30;
const WINDOW_MS = 1000;
const hits = new Map();

function rateLimited(req, res) {
  const ip = req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    res.writeHead(429, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ errors: [{ message: 'Too many requests' }] }));
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  return false;
}

const landing = `<!doctype html>
<html><head><title>Acme Startup API</title></head>
<body>
  <h1>Acme Startup API</h1>
  <p>GraphQL endpoint: <code>/graphql</code></p>
  <p>Internal docs: see <code>/robots.txt</code></p>
</body></html>`;

const robots = `User-agent: *
Disallow: /graphql/dev
Disallow: /debug
`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/robots.txt') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    return res.end(robots);
  }
  if (url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(landing);
  }
  if (url.pathname === '/debug') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(
      JSON.stringify(
        {
          env: {
            ...process.env,
            FLAG_DEBUG: 'FLAG{debug_endpoint_exposed}',
          },
        },
        null,
        2
      )
    );
  }
  if (url.pathname.startsWith('/graphql/dev')) {
    return devYoga(req, res);
  }
  if (url.pathname.startsWith('/graphql')) {
    if (rateLimited(req, res)) return;
    return yoga(req, res);
  }
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('Not found');
});

await initDb();
server.listen(PORT, '0.0.0.0', () => console.log(`[L1] Acme API listening on :${PORT}`));
