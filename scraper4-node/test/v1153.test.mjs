// v10.849 — WooCommerce Store API natural end must finalize like digikala.
//
// Live on avandprinter.com: the mid-loop self-heal switched to the Store
// API, reached the natural end, and recorded «پایان طبیعی API ووکامرس» —
// but the queue row came back resumable/list_incomplete. The digikala/
// snappshop end blocks set $_listStopReason + $_listNaturalEnd +
// $_listReachedLastPage before breaking; the post-loop finalizer treats a
// missing $_listReachedLastPage as an incomplete loop (loop_exited_without_end)
// and re-marks the row resumable, so the resume cycle repeated forever.
// The woocommerce_api end block now registers the same flags.
//
// No PHP runtime / no network to the live host in this sandbox:
// covered statically + php-parser, per repo convention.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const index = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('v10.849 woocommerce natural end registers reached-last-page flags', () => {
  const a = php.indexOf("if($extractEngine==='woocommerce_api'){");
  assert.ok(a > 0, 'woo end block found');
  const b = php.indexOf("$_wooApiPage++;", a);
  assert.ok(b > a, 'woo end block end found');
  const block = php.slice(a, b);
  assert.ok(block.includes("$_listStopReason='woocommerce_api_end'"), 'stop reason registered');
  assert.ok(block.includes('$_listNaturalEnd=true'), 'natural end registered');
  assert.ok(block.includes('$_listReachedLastPage=true'), 'reached last page registered');
  assert.ok(block.includes('پایان طبیعی API ووکامرس (Store API)'), 'human marker kept');
});

test('v10.849 version + changelog entries present', () => {
  assert.ok(php.includes("const APP_VERSION = '10.852';"), 'php version bumped');
  assert.ok(php.includes("{v:'10." + "849'"), 'php changelog entry');
  assert.ok(index.includes("{v:'10.852'"), 'node changelog entry');
});
