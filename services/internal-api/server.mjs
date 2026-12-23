import http from 'node:http';

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.end('ok');
    return;
  }
  if (req.url.startsWith('/latest/meta-data')) {
    res.setHeader('content-type', 'application/json');
    res.end(
      JSON.stringify({
        role: 'seclab-ec2-role',
        accessKeyId: 'AKIA-LAB-ONLY',
        secretAccessKey: 'lab-secret',
        FLAG: 'FLAG{ssrf_internal_metadata}',
      })
    );
    return;
  }
  res.statusCode = 404;
  res.end('not found');
});

server.listen(9000, '0.0.0.0', () => console.log('[internal-api] listening on :9000'));
