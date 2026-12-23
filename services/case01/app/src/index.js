import http from 'node:http';
import { createYoga, createSchema } from 'graphql-yoga';
import { typeDefs } from './schema.js';
import { resolvers } from './resolvers.js';
import { bearerFromRequest, userIdFromCookie } from './auth.js';
import { USERS } from './data.js';

const PORT = Number(process.env.PORT || 4000);
const schema = createSchema({ typeDefs, resolvers });

const yoga = createYoga({
  schema,
  graphqlEndpoint: '/graphql',
  maskedErrors: false,
  landingPage: false,
  context: async ({ request }) => {
    let viewer = null;
    let authSource = null;

    const claims = bearerFromRequest(request);
    if (claims?.sub) {
      viewer = USERS.find((u) => u.id === Number(claims.sub)) || null;
      authSource = 'bearer';
    } else {
      const cookieUserId = userIdFromCookie(request.headers.get('cookie'));
      if (cookieUserId) {
        viewer = USERS.find((u) => u.id === cookieUserId) || null;
        authSource = 'cookie';
      }
    }

    return {
      viewer,
      authSource,
      csrfToken: request.headers.get('x-csrf-token') || null,
    };
  },
});

const landing = `<!doctype html>
<html><head><title>BuildGrid CI</title></head>
<body>
  <h1>BuildGrid CI</h1>
  <p>GraphQL API: <code>/graphql</code></p>
</body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(landing);
  }
  if (url.pathname.startsWith('/graphql')) return yoga(req, res);
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('Not found');
});

server.listen(PORT, '0.0.0.0', () => console.log(`[case01] BuildGrid API listening on :${PORT}`));
