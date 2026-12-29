// v10.806 PHP parity: root scraper4.php (pulled by the PHP code updater when
// branch arena/5c1ba61d-new is entered) carries the equalize gate fix.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

const phpPath = new URL('../../scraper4.php', import.meta.url);
const src = readFileSync(phpPath, 'utf8');

test('root scraper4.php exists, is a full file and starts with <?php', () => {
  assert.ok(statSync(phpPath).size > 1_000_000, 'expected >1MB (updater minimum)');
  assert.ok(src.startsWith('<?php'));
});

test('PHP APP_VERSION is 10.808 (parity with Node HEAD)', () => {
  const m = src.match(/const APP_VERSION\s*=\s*'([^']+)'/);
  assert.equal(m?.[1], '10.808');
  assert.equal(src.split("const APP_VERSION = '10.808';").length - 1, 1);
});

test('updater validation markers present (matrixBuild + fixed path)', () => {
  assert.ok(src.includes('function matrixBuild'));
  assert.ok(src.includes("const S4_CODE_UPDATE_PATH='scraper4.php';"));
});

test('equalize gate uses vendor existence, not the send picker', () => {
  assert.ok(src.includes('function bslShopExistsForSend(array $cn,int $vendorId): bool {'));
  assert.ok(src.includes('bslShopExistsForSend($cn,(int)$dm[1])'));
  assert.ok(!src.includes('$allowed=matrixNormalizeDestinations([$destination],$cn)'));
  assert.ok(src.includes('destination_not_enabled'));
});

test('send picker (send_shop_ids) still governs matrix/fan-out via bslShopSelectedForSend', () => {
  assert.ok(src.includes('function bslShopSelectedForSend(array $cn,int $vendorId): bool {'));
  assert.ok(src.includes('bslShopExistsForSend($cn,$vendorId)'));
  assert.ok(src.includes('send_shop_ids'));
});

test('apix HTTP 425 remains transient alongside 408/429/5xx (PHP base already had it)', () => {
  assert.ok(src.includes('$firstCode===425'));
  assert.ok(src.includes('$httpCode===425'));
});

test('10.808 recorded in PHP changelog + self-audit', () => {
  assert.ok(src.includes("{v:'10.808'"));
  assert.ok(src.includes("$add('10.808'"));
});
