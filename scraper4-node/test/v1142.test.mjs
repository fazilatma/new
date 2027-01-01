// v10.837 — per-profile "clear only its products" button in the
// Start-tab profile breakdown table (next to duplicate / delete
// profile), in both the PHP scraper and the Node UI, plus the
// bulk-transfer stop-race fixes found during the live review.
//
// User request: «در بخش تفکیک محصولات پروفایل‌ها در صفحه اول
// اسکریپر، در کنار دکمه های داپلیکیت و حذف پروفایل و آمار، دکمه حذف
// یکباره فقط محصولات آن پروفایل را هم اضافه کن» and a live re-review
// of the bulk profile-products → WooCommerce transfer (scraper card
// + the same UI embedded in the WordPress plugin panel).
//
// Live-verified on the Node server (isolated data dir): stats showed
// A=2/B=1 products; delete_profile_products by URL cleared B (1),
// by key cleared A (2); both profiles with settings intact, totals
// 0, other profiles untouched; unknown/missing refs error clearly.
// The neighboring duplicate_profile also verified live afterwards.
// Node bulk transfer is honestly not ported yet (501
// endpoint_not_migrated_yet); the PHP/plugin-mode flow was reviewed
// statically and its stop race fixed (lock-free stop, step
// write-back merge, periodic-tick re-check, JS stop retry).
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const plugin = readFileSync(new URL('../../amphp/agent.php', import.meta.url), 'utf8');
const nodeUi = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const profilesMjs = readFileSync(new URL('../src/profiles.mjs', import.meta.url), 'utf8');
const serverMjs = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
const ui = nodeUi;
const serverSrc = serverMjs;

function slice(src, fromMarker, toMarker, label) {
  const a = src.indexOf(fromMarker);
  assert.ok(a > 0, `${label}: start found`);
  const b = src.indexOf(toMarker, a);
  assert.ok(b > a, `${label}: end found`);
  return src.slice(a, b);
}

const phpEndpoint = () => slice(php,
  "if (($_POST['action'] ?? '') === 'delete_profile_products')",
  "if (!empty($_GET['test_selector']))", 'php endpoint');
const tickBody = () => slice(php,
  'function wooBulkPeriodicTick(',
  'function wooBulkDeleteStateOut(', 'periodic tick');
const nodeHandler = () => slice(profilesMjs,
  'export async function handleDeleteProfileProducts',
  '/** Port of the ?test_selector= GET endpoint. */', 'node handler');

test('v10.837 clear-products button sits next to duplicate/delete in the breakdown table (PHP + Node)', () => {
  for (const [label, src] of [['php', php], ['node', nodeUi]]) {
    assert.ok(src.includes('class="spb-clr-btn"'), `${label}: button rendered`);
    assert.ok(src.includes('data-clr-profile="'), `${label}: profile key data`);
    assert.ok(src.includes('onclick="clearStartBreakdownProfileProducts(this)"'), `${label}: click handler`);
    assert.ok(src.includes('حذف یکبارهٔ فقط محصولات همین پروفایل'), `${label}: title text`);
    assert.ok(src.includes('.spb-clr-btn{'), `${label}: button CSS`);
    assert.ok(src.includes('function clearStartBreakdownProfileProducts(btn)'), `${label}: JS handler`);
    assert.ok(src.includes("fd.append('action', 'delete_profile_products')"), `${label}: posts new action`);
    assert.ok(src.includes('خود پروفایل و تنظیماتش باقی می‌ماند'), `${label}: confirm explains scope`);
  }
});

test('v10.837 PHP endpoint clears only products/productsOrder, keeps the profile, cleans artifacts', () => {
  const body = phpEndpoint();
  assert.ok(body.includes("$profiles[$key]['products'] = [];"), 'products cleared');
  assert.ok(body.includes("$profiles[$key]['productsOrder'] = [];"), 'order cleared');
  assert.ok(body.includes("$profiles[$key]['updatedAt'] = time();"), 'stamp bumped');
  assert.ok(body.includes('saveProfiles($profiles)'), 'saved without delete allowance');
  assert.ok(body.includes('s4CleanupDeletedProfileArtifacts($key'), 'sync/queue artifacts cleaned');
  assert.ok(body.includes("'deleted' => $removedCount"), 'deleted count returned');
  assert.ok(!body.includes('s4MarkProfileDeletedTombstone'), 'no tombstone: profile survives');
  assert.ok(!body.includes('unset($profiles[$key])'), 'profile key not removed');
});

test('v10.837 Node port mirrors the endpoint under the profiles write lock', () => {
  const body = nodeHandler();
  assert.ok(body.includes('store.withProfilesWriteLock'), 'write lock held');
  assert.ok(body.includes('prof.products = Array.isArray(prof.products) ? [] : {};'), 'products cleared (shape preserved)');
  assert.ok(body.includes('prof.productsOrder = [];'), 'order cleared');
  assert.ok(body.includes('prof.updatedAt = Math.floor(Date.now() / 1000);'), 'stamp bumped for guarded save');
  assert.ok(body.includes('cleanupDeletedProfileArtifacts(store, key'), 'artifacts cleaned');
  assert.ok(body.includes('remaining_products: 0'), 'response shape matches PHP');
  assert.ok(serverMjs.includes("action === 'delete_profile_products'"), 'server dispatch branch');
  assert.ok(serverMjs.includes('handleDeleteProfileProducts,'), 'handler imported');
});

test('v10.837 bulk transfer stop can no longer be lost mid-chunk (live-review fix)', () => {
  assert.ok(php.includes("if ($op !== 'status' && $op !== 'del_status' && $op !== 'stop' && $op !== 'del_stop')"), 'stop ops bypass the lock');
  assert.ok(php.includes("if (!empty($curState['stop']))"), 'step write-back honours stop');
  assert.ok(php.includes("if (!empty($curDelState['stop']))"), 'del_step write-back honours stop');
  const tick = tickBody();
  assert.ok(tick.includes("!empty($curState['stop'])"), 'periodic tick re-checks stop between chunks');
  assert.ok(php.includes('function wooBulkStop(){let n=0;'), 'JS stop retries while busy');
  assert.ok(php.includes('function wooBulkDelStop(){let n=0;'), 'JS del-stop retries while busy');
});

test('v10.837 bulk transfer core intact (step machine, dedupe, endpoint)', () => {
  assert.ok(php.includes('function wooBulkTransferStep('), 'step machine present');
  assert.ok(php.includes('wooBulkDirectExistingId'), 'only-new direct dedupe present');
  assert.ok(php.includes("isset($_GET['woo_bulk_transfer'])"), 'bulk endpoint present');
  assert.ok(php.includes('function wooBulkPeriodicTick('), 'periodic tick present');
});

test('v10.837 pins: scraper bumped, plugin unchanged at v13.3.55', () => {
  assert.match(php, /const APP_VERSION = '10\.850';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.850'/);
  assert.ok(php.includes("$add('10.850'"), 'php self-audit has the 10.837 entry');
  assert.ok(php.includes("{v:'10.850'"), 'php UI changelog has the 10.837 entry');
  assert.ok(ui.includes("{v:'10.850'"), 'node UI changelog has the 10.837 entry');
  assert.match(plugin, /Version:\s*13\.3\.55/);
});
