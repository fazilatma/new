// v10.846 — sync-chain repair (live-test findings on sabashopping.ir):
//  (1) selftest fataled with "Undefined constant undefined" — a JS literal
//      had leaked into the PHP snap_apix config reader (s4SnapApixCfg).
//  (2) matrix_fix recycle storm: jobs whose checkpoint never advanced were
//      recycled 13017/1114 times, each recycle restarting the single CLI
//      daemon and starving internal cron + extraction. Now the checkpoint
//      signature is tracked per recycle and a stalled job is parked.
//  (3) WooCommerce stores (rigant.ir): the next-page selector never matches
//      JS-rendered category pages, looping extraction resumes forever
//      (368x on page 1). New woocommerce_api engine on the public Store API,
//      auto-mounted for container-less profiles and self-healing mid-loop.
//
// No PHP runtime / no network to the live host in this sandbox:
// covered statically + php-parser, per repo convention.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const index = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

function fnSlice(src, name) {
  const a = src.indexOf('function ' + name + '(');
  assert.ok(a > 0, `${name}: definition found`);
  const b = src.indexOf('\nfunction ', a + 10);
  assert.ok(b > a, `${name}: next function found`);
  return src.slice(a, b);
}

test('v10.846 snap_apix config reader has no JS undefined literal (selftest fatal)', () => {
  const fn = fnSlice(php, 's4SnapApixCfg');
  assert.ok(!fn.includes('undefined'), 'no undefined bareword inside s4SnapApixCfg');
  assert.ok(fn.includes("if ($v === '' || $v === null) return $def;"), 'empty/null guard intact');
});

test('v10.846 matrix_fix segment cap under send pressure yields with progress', () => {
  assert.ok(php.includes('$segmentCap=$__sendPressure?2:($accelerated?2:8);'), 'send-pressure cap is 2 segments');
  assert.ok(php.includes("strpos($selfSrc, \"\\$segmentCap=\\$__sendPressure?2:(\") !== false"), 'self-audit updated to the new cap');
});

test('v10.846 recycle path tracks checkpoint signature and parks stalled matrix_fix', () => {
  const fn = fnSlice(php, 's4WorkerRequeueForRecycle');
  assert.ok(fn.includes('matrixFixProgressRead()'), 'signature source is the progress reader');
  assert.ok(fn.includes('$rfixSigNow'), 'signature computed at recycle time');
  assert.ok(fn.includes("recycle_stall"), 'stall counter maintained');
  assert.ok(fn.includes("recycle_sig"), 'last signature stored on the job');
  assert.ok(fn.includes("(int)($ret['recycle_stall']??0)>=40"), 'park threshold wired');
  assert.ok(fn.includes("pause_reason']='matrix_fix_no_progress'"), 'parked with reason');
  assert.ok(fn.includes("'recycle_stall'=>(int)($e['recycle_stall']??0)"), 'stall exposed in mutate result');
});

test('v10.846 woocommerce_api engine is mounted like digikala/basalam', () => {
  assert.ok(php.includes('function woocommerceStoreApiUrl('), 'store api url builder exists');
  assert.ok(php.includes('function woocommerceStoreApiResponds('), 'probe exists');
  assert.ok(php.includes('function fetch_html_woocommerce_api('), 'fetch exists');
  assert.ok(php.includes('function parse_woocommerce_api_html('), 'parse exists');
  assert.ok(php.includes("'/wp-json/wc/store/v1/products?'"), 'public store endpoint used');
  assert.ok(php.includes("'woocommerce','woocommerce-api','woocommerce_api'"), 'engine aliases normalize');
  assert.ok(php.includes("if ($engine === 'woocommerce_api') return fetch_html_woocommerce_api($url, $timeout);"), 'fetch dispatch');
  assert.ok(php.includes("$usedEngine = 'WooCommerce Store API';"), 'parse dispatch');
  assert.ok(php.includes("woocommerceStoreApiResponds($url)"), 'auto-mount probe gate');
});

test('v10.846 extraction self-heals from next_selector_missing via Store API and ends naturally', () => {
  assert.ok(php.includes('Store API ووکامرس گرفته می‌شود'), 'mid-loop self-heal log');
  assert.ok(php.includes('پایان طبیعی API ووکامرس (Store API)'), 'natural end marker');
  assert.ok(php.includes('$_wooApiPage=1'), 'api page counter reset on switch');
  assert.ok(php.includes('woocommerce_page_empty'), 'empty/beyond-range page mapped to natural end');
});

test('v10.846 version + changelog entries present', () => {
  assert.ok(php.includes("const APP_VERSION = '10.847';"), 'php version bumped');
  assert.ok(php.includes("{v:'10." + "847'"), 'php changelog entry');
  assert.ok(index.includes("{v:'10.847'"), 'node changelog entry');
});
