import http from 'node:http';

const PORT = 9001;

const INVOICES = [
  { id: 1, amount: 1200, memo: 'Q4 hosting' },
  { id: 2, amount: 9999, memo: 'FLAG{federation_entity_idor}' },
];

const PROJECTS = [
  { id: 1, name: 'Acme website', secretNotes: 'nothing here' },
  { id: 2, name: 'Globex internal', secretNotes: 'another tenant project' },
];

const NOTES = {
  1: 'FLAG{subgraph_field_authz}',
  2: 'bob has no admin notes',
};

const ADMIN_USERS = [{ id: 1, username: 'admin', internalFlag: 'FLAG{federation_entity_type_confusion}' }];

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  let match = url.pathname.match(/^\/invoice\/(\d+)$/);
  if (match) {
    const invoice = INVOICES.find((i) => i.id === Number(match[1]));
    return invoice ? json(res, 200, invoice) : json(res, 404, { error: 'not found' });
  }

  match = url.pathname.match(/^\/project\/(\d+)$/);
  if (match) {
    const project = PROJECTS.find((p) => p.id === Number(match[1]));
    return project ? json(res, 200, project) : json(res, 404, { error: 'not found' });
  }

  match = url.pathname.match(/^\/user\/(\d+)\/notes$/);
  if (match) {
    return json(res, 200, { notes: NOTES[match[1]] || 'no notes' });
  }

  match = url.pathname.match(/^\/admin-user\/(\d+)$/);
  if (match) {
    const user = ADMIN_USERS.find((u) => u.id === Number(match[1]));
    return user ? json(res, 200, user) : json(res, 404, { error: 'not found' });
  }

  if (url.pathname === '/internal/flag') {
    return json(res, 200, { flag: 'FLAG{ssrf_to_internal_admin}' });
  }

  if (url.pathname === '/health') {
    res.end('ok');
    return;
  }

  json(res, 404, { error: 'not found' });
});

server.listen(PORT, '0.0.0.0', () => console.log(`[admin-api] listening on :${PORT}`));
