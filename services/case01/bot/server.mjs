import http from 'node:http';
import crypto from 'node:crypto';

const PORT = 8031;
const SESSION_SECRET = process.env.SESSION_SECRET || 'buildgrid-session-secret';
const VICTIM_ID = Number(process.env.VICTIM_ID || 1);

function sessionCookie(userId) {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(String(userId)).digest('base64url');
  return `sid=${userId}.${sig}`;
}

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

// Simulates the victim's browser: it has a valid BuildGrid session cookie
// and visits whatever link the attacker sends it.
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/visit') return json(res, 404, { error: 'not found' });

  const target = url.searchParams.get('url');
  if (!target) return json(res, 400, { error: 'url required' });
  if (!/^https?:\/\//.test(target)) return json(res, 400, { error: 'http(s) only' });

  try {
    const first = await fetch(target, { redirect: 'manual' });
    let finalResponse = first;
    let body = '';

    const location = first.headers.get('location');
    if (location) {
      const nextUrl = new URL(location, target).toString();
      finalResponse = await fetch(nextUrl, {
        headers: { cookie: sessionCookie(VICTIM_ID) },
        redirect: 'follow',
      });
      body = await finalResponse.text();
    } else {
      body = await first.text();
    }

    return json(res, 200, { visited: target, status: finalResponse.status, body: body.slice(0, 2000) });
  } catch (err) {
    return json(res, 500, { error: String(err) });
  }
});

server.listen(PORT, '0.0.0.0', () => console.log(`[case01-bot] listening on :${PORT}`));
