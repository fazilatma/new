// v13.3.55 — bot visits no longer fire visitor/messenger notices.
//
// User report: phantom «🌐 بازدید از سایت» notices keep arriving.
// The sample: guest, device labelled «احتمالاً ربات», Android
// Chrome UA, IP 66.249.74.69 — Googlebot's verified crawl range
// (66.249.64.0/19). Root cause: visitor_notice_details() labelled
// probable bots but maybe_send_analytics_messenger_notification()
// never gated on it, so any crawler hitting a page with the
// site-visit toggle on produced a messenger alert.
//
// Fix: visitor_is_bot() (UA keywords + non-browser clients +
// empty UA + documented crawler IP ranges for spoofed-UA crawlers)
// gates the tracker-driven notices (site_visit, product_view,
// add_to_cart, checkout_step). order_placed — real orders — is
// never suppressed. Analytics counting is unchanged.
//
// The CIDR ranges below are parsed out of the PHP source itself
// and exercised here in JS, including the exact reported IP.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const plugin = readFileSync(new URL('../../amphp/agent.php', import.meta.url), 'utf8');
const nodeUi = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');

function slice(src, fromMarker, toMarker, label) {
  const a = src.indexOf(fromMarker);
  assert.ok(a > 0, `${label}: start found`);
  const b = src.indexOf(toMarker, a);
  assert.ok(b > a, `${label}: end found`);
  return src.slice(a, b);
}

const botHelper = () => slice(plugin,
  'public static function visitor_is_bot( $server = null ) {',
  'public static function visitor_notice_details(', 'visitor_is_bot');
const recordBody = () => slice(plugin,
  'public static function record_analytics_event(',
  'public static function visitor_is_bot(', 'record_analytics_event');

function ipToInt(ip) {
  return ip.split('.').reduce((acc, o) => ((acc << 8) + parseInt(o, 10)) >>> 0, 0);
}
function inRanges(ip, ranges) {
  const v = ipToInt(ip);
  return ranges.some(([net, prefix]) => {
    const mask = prefix === 0 ? 0 : (0xFFFFFFFF << (32 - prefix)) >>> 0;
    return (v & mask) === (ipToInt(net) & mask);
  });
}

test('v13.3.55 visitor_is_bot: UA keywords, empty UA, non-browser clients', () => {
  const h = botHelper();
  assert.ok(h.includes("preg_match( '/bot|crawler|spider|slurp|headless|lighthouse|facebookexternalhit|"), 'UA bot keywords (superset of the old device classifier)');
  assert.ok(h.includes('curl\\/|wget\\/|python-requests|python-urllib|go-http-client'), 'non-browser clients matched');
  assert.ok(h.includes("if ( trim( $ua ) === '' )"), 'empty UA treated as bot (real browsers always send one)');
  assert.ok(h.includes("FILTER_FLAG_IPV4"), 'IPv4-only range check');
});

test('v13.3.55 crawler IP ranges parsed from PHP cover the reported Googlebot IP', () => {
  const h = botHelper();
  const ranges = [...h.matchAll(/array\( '(\d{1,3}(?:\.\d{1,3}){3})', (\d+) \)/g)].map((m) => [m[1], parseInt(m[2], 10)]);
  assert.ok(ranges.length >= 6, `parsed ${ranges.length} ranges from PHP source`);
  assert.ok(ranges.some(([n, p]) => n === '66.249.64.0' && p === 19), 'Googlebot verified range present');
  assert.equal(inRanges('66.249.74.69', ranges), true, 'reported phantom-notice IP is a bot');
  assert.equal(inRanges('66.249.66.10', ranges), true, 'Googlebot smartphone IP is a bot');
  assert.equal(inRanges('157.55.39.10', ranges), true, 'Bingbot cluster IP is a bot');
  assert.equal(inRanges('8.8.8.8', ranges), false, 'ordinary IP is not flagged');
  assert.equal(inRanges('185.86.2.10', ranges), false, 'ordinary visitor IP is not flagged');
  assert.equal(inRanges('5.22.1.1', ranges), false, 'near-miss IP (5.22 vs 5.255) is not flagged');
});

test('v13.3.55 gate covers tracker events but never order_placed; counting unchanged', () => {
  assert.ok(plugin.includes("in_array( $event_type, array( 'site_visit', 'product_view', 'add_to_cart', 'checkout_step' ), true ) && self::visitor_is_bot()"), 'gate in messenger sender for tracker events');
  assert.ok(plugin.includes("case 'order_placed':"), 'order notices still built');
  assert.ok(!recordBody().includes('visitor_is_bot'), 'analytics counting has no bot gate (stats unchanged)');
  assert.ok(plugin.includes('بازدید ربات‌ها و خزنده‌ها (گوگل، بینگ و…) اعلان ارسال نمی‌کند.'), 'panel hint next to the site-visit toggle');
});

test('v13.3.55 pins: plugin 13.3.55, scraper 10.840', () => {
  assert.match(plugin, /Version:\s*13\.3\.55/);
  assert.ok(plugin.includes("$amphp_plugin_version = '13.3.55';"), 'plugin version var bumped');
  assert.match(php, /const APP_VERSION = '10\.851';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.851'/);
  assert.ok(php.includes("$add('10.851'"), 'php self-audit has the 10.840 entry');
  assert.ok(php.includes("{v:'10.851'"), 'php UI changelog has the 10.840 entry');
  assert.ok(nodeUi.includes("{v:'10.851'"), 'node UI changelog has the 10.840 entry');
});
