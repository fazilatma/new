// v10.816 — live-box "used engine" label for Snappshop profiles.
// parseListByEngine had no snappshop_api branch, so the apix synthetic
// list HTML fell through to the generic pass and was reported as plain
// 'heuristic' even though the profile engine was snappshop_api.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseListByEngine } from '../src/parsers.mjs';

// Mirrors buildSnappshopListHtml() output (fetch.mjs): marker + cards.
const SNAP_HTML = '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="UTF-8">'
  + '<title>اسنپ‌شاپ</title></head><body data-snappshop-api="1">'
  + '<main><div class="product-list">'
  + '<article class="snappshop-product-card"><a href="https://snappshop.ir/product/snp-111111" title="گوشی موبایل سامسونگ گلکسی"><img src="https://snappshop.ir/img1.jpg" alt="گوشی موبایل سامسونگ گلکسی"><h3>گوشی موبایل سامسونگ گلکسی</h3></a><span class="price">۱۲٬۵۰۰٬۰۰۰ تومان</span></article>'
  + '<article class="snappshop-product-card"><a href="https://snappshop.ir/product/snp-222222" title="هدفون بی‌سیم بلوتوثی"><img src="https://snappshop.ir/img2.jpg" alt="هدفون بی‌سیم بلوتوثی"><h3>هدفون بی‌سیم بلوتوثی</h3></a><span class="price">۸۵۰٬۰۰۰ تومان</span></article>'
  + '</div></main></body></html>';
const SNAP_URL = 'https://snappshop.ir/category/phones';

test('v10.816 snappshop_api engine reports Snappshop apix API (not heuristic)', () => {
  const r = parseListByEngine(SNAP_HTML, SNAP_URL, {}, 'snappshop_api');
  assert.equal(r.usedEngine, 'Snappshop apix API');
  assert.ok(Object.keys(r.rows).length >= 2, `rows parsed: ${Object.keys(r.rows).length}`);
});

test('v10.816 apix marker also wins in auto/heuristic engines', () => {
  const auto = parseListByEngine(SNAP_HTML, SNAP_URL, {}, 'auto');
  assert.equal(auto.usedEngine, 'Snappshop apix API');
  assert.ok(Object.keys(auto.rows).length >= 2);
  const heu = parseListByEngine(SNAP_HTML, SNAP_URL, {}, 'heuristic');
  assert.equal(heu.usedEngine, 'heuristic → Snappshop apix API');
  assert.ok(Object.keys(heu.rows).length >= 2);
});

test('v10.816 static guards (Node + PHP parity, labels, version)', async () => {
  const parsers = await readFile(new URL('../src/parsers.mjs', import.meta.url), 'utf8');
  const extract = await readFile(new URL('../src/extract.mjs', import.meta.url), 'utf8');
  const php = await readFile(new URL('../../scraper4.php', import.meta.url), 'utf8');
  assert.ok(parsers.includes("e === 'snappshop_api'"), 'node snappshop_api branch');
  assert.ok(parsers.includes("usedEngine: 'Snappshop apix API'"), 'node apix label');
  assert.ok(parsers.includes('data-snappshop-api="1"'), 'node apix marker checks');
  assert.ok(extract.includes("snappshop_api: 'Snappshop API (apix)'"), 'node start-line Fa label');
  assert.ok(php.includes("$engine === 'snappshop_api'"), 'php snappshop_api branch');
  assert.ok(php.includes("$usedEngine = 'Snappshop apix API'"), 'php apix label');
  assert.ok(php.includes('data-snappshop-api="1"'), 'php apix marker checks');
  assert.ok(php.includes("const APP_VERSION = '10.841';"), 'php version parity');
  assert.ok(php.includes("{v:'10.822'"), 'php changelog entry');
  assert.ok(php.includes("$add('10.822'"), 'php self-audit entry');
});
