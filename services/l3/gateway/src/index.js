import http from 'node:http';
import { createYoga, createSchema, isIntrospectionOperationString } from 'graphql-yoga';
import { typeDefs } from './schema.js';
import { resolvers } from './resolvers.js';
import { tokenFromRequest } from './auth.js';

const PORT = Number(process.env.PORT || 4000);
const schema = createSchema({ typeDefs, resolvers });

const blockIntrospection = {
  onParams({ params }) {
    if (typeof params.query === 'string' && isIntrospectionOperationString(params.query)) {
      throw new Error('Introspection is disabled');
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
    const viewer = claims?.sub ? { id: Number(claims.sub), role: claims.role } : null;
    return { viewer, request };
  },
});

const landing = `<!doctype html>
<html><head><title>Acme Enterprise GraphQL Gateway</title></head>
<body>
  <h1>Acme Enterprise GraphQL Gateway</h1>
  <p>Endpoint: <code>/graphql</code></p>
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

server.listen(PORT, '0.0.0.0', () => console.log(`[L3] Gateway listening on :${PORT}`));
