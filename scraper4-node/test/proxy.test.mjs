import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';

import { createServer, LEGACY_VERSION } from '../server.mjs';

let legacy;
let server;
let base;
let legacyHits = [];

before(async () => {
  legacy = createHttpServer((req, res) => {
    legacyHits.push(`${req.method} ${req.url}`);
    if (req.url.startsWith('/?action=legacy_echo')) {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, fromLegacy: true, echo: body }));
      });
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('legacy-root');
  });
  await new Promise((resolve) => legacy.listen(0, '127.0.0.1', resolve));
  process.env.S4_PHP_ORIGIN = `http://127.0.0.1:${legacy.address().port}`;

  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  delete process.env.S4_PHP_ORIGIN;
  await new Promise((resolve) => server.close(resolve));
  await new Promise((resolve) => legacy.close(resolve));
});

test('with S4_PHP_ORIGIN, API calls are proxied to the legacy app', async () => {
  const res = await fetch(`${base}/?action=legacy_echo`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'hello=node',
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.fromLegacy, true);
  assert.equal(body.echo, 'hello=node');
  assert.ok(legacyHits.some((hit) => hit.includes('action=legacy_echo')));
});

test('with S4_PHP_ORIGIN, the page load itself is still served by Node', async () => {
  const res = await fetch(`${base}/admin`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, new RegExp("S4_LOADED_VERSION='" + LEGACY_VERSION + "'"));
  assert.doesNotMatch(html, /^legacy-root/);
});
