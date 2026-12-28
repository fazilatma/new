import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { createServer, LEGACY_VERSION } from '../server.mjs';

let server;
let base;

before(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('GET /?ping=1 answers boot-ok like the PHP router', async () => {
  const res = await fetch(`${base}/?ping=1`);
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.match(text, new RegExp('^boot-ok \\| scraper4 v' + LEGACY_VERSION + '-node'));
});

test('GET /healthz reports node port status', async () => {
  const res = await fetch(`${base}/healthz`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.service, 'scraper4-node');
  assert.equal(body.legacyVersion, '10.794');
});

test('GET /admin serves the preserved UI; GET / is the vitrine', async () => {
  const res = await fetch(`${base}/admin`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const html = await res.text();
  assert.match(html.slice(0, 300), /<!DOCTYPE html>\s*<!--[^>]*-->\s*<html lang="fa" dir="rtl">/);
  assert.match(html.slice(0, 2000), /<title>اسکرپر ووکامرس/);
  assert.doesNotMatch(html.slice(0, 2000), /خودآزمون|\. '<meta/);
  assert.match(html, /تنظیمات عمومی/);
  assert.match(html, new RegExp("S4_LOADED_VERSION='" + LEGACY_VERSION + "'"));

  const rootRes = await fetch(`${base}/`);
  const rootHtml = await rootRes.text();
  assert.doesNotMatch(rootHtml, /S4_LOADED_VERSION/);
  assert.match(rootHtml, /const BOOT =/);
});

test('gzip compression kicks in for large text responses when accepted', async () => {
  const gz = await fetch(`${base}/admin`, { headers: { 'accept-encoding': 'gzip' } });
  assert.equal(gz.headers.get('content-encoding'), 'gzip');
  const html = await gz.text(); // fetch transparently decompresses
  assert.match(html, /S4_LOADED_VERSION/);

  const plain = await fetch(`${base}/admin`, { headers: { 'accept-encoding': 'identity' } });
  assert.notEqual(plain.headers.get('content-encoding'), 'gzip');
  await plain.text();
});

test('theme cookie recolours the served UI', async () => {
  const plainRes = await fetch(`${base}/admin`);
  const plain = await plainRes.text();
  const themedRes = await fetch(`${base}/admin`, { headers: { cookie: 'scraper_theme=royal' } });
  const themed = await themedRes.text();
  assert.notEqual(themed, plain);
});

test('compat endpoint: pagination', async () => {
  const res = await fetch(`${base}/api/compat/pagination?current=https://t.test/shop~page~2&base=https://t.test/shop~page~2&page=3&kind=path_pattern&value=~page~{page}`);
  const body = await res.json();
  assert.equal(body.url, 'https://t.test/shop~page~3');
});

test('un-migrated endpoints answer explicit 501, not fake success', async () => {
  const res = await fetch(`${base}/?action=some_legacy_action`);
  assert.equal(res.status, 501);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.equal(body.error, 'endpoint_not_migrated_yet');
});

test('path traversal is blocked', async () => {
  const res = await fetch(`${base}/../server.mjs`);
  assert.ok([403, 404, 501].includes(res.status), `unexpected status ${res.status}`);
  const text = await res.text();
  assert.doesNotMatch(text, /createHttpServer/);
});
