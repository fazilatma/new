const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { webcrypto } = require('node:crypto');

const html = fs.readFileSync('src/frontend.html', 'utf8');
const workerSource = fs.readFileSync('src/worker.js', 'utf8');
const dom = new JSDOM(html, { url: 'https://test.example', runScripts: 'outside-only' });
const w = dom.window;
w.scrollTo = () => {};
const script = html.slice(html.indexOf("<script>\n'use strict';") + 8, html.lastIndexOf('</script>')).replace("document.addEventListener('DOMContentLoaded', init);", '');
w.eval(script + `
  window.app = {state, STATUS, RETURNED_STATUSES, isReturnedStatus, calc, isCounted, ownerFinance, orderRowClass, groupStatusSeries, fillSelects};
`);
const a = w.app;
const $ = (s) => w.document.querySelector(s);
const RETURNED_LIKE = ['returned', 'refund_card_to_card', 'refund_app'];

a.state.booths = [{ id: 1, name: 'Owned', is_independent: 0 }];
a.state.suppliers = [{ id: 1, name: 'Supplier' }];
a.state.settings = { owner_credit_fee_pct: 5, cost_mode: 'unit' };
a.state.orders = [];
a.fillSelects();

assert.equal(a.STATUS.returned.t, 'مرجوع شده');
assert.equal(a.STATUS.refund_card_to_card.t, 'بازگشت وجه کارت به کارت');
assert.equal(a.STATUS.refund_app.t, 'بازگشت وجه از برنامه');
assert.deepEqual([...a.RETURNED_STATUSES], RETURNED_LIKE);

const orderOptions = [...$('#o-status').options].map((o) => o.value);
const filterOptions = [...$('#f-status').options].map((o) => o.value);
const ownerOptions = [...$('#ow-status').options].map((o) => o.value);
for (const status of RETURNED_LIKE) {
  assert(orderOptions.includes(status), `order form missing ${status}`);
  assert(filterOptions.includes(status), `order filter missing ${status}`);
  assert(ownerOptions.includes(status), `owner filter missing ${status}`);
}
assert($('#o-status').textContent.includes('بازگشت وجه کارت به کارت'));
assert($('#o-status').textContent.includes('بازگشت وجه از برنامه'));
assert($('#o-status').textContent.includes('مرجوع شده'));

const base = {
  id: 1, order_code: 'R1', booth_id: 1, is_independent: 0, source: 'basalam',
  customer_name: 'Buyer', product_name: 'Item', quantity: 2,
  unit_sale: 150000, unit_cost: 100000, discount: 10000, shipping_rev: 20000,
  shipping_cost: 5000, packaging_cost: 3000, commission: 10000, ads_cost: 2000, other_cost: 1000,
  order_date: '2026-09-08', status: 'delivered',
};
const delivered = a.calc(base, true);
assert.equal(delivered.revenue, 310000);
assert.equal(delivered.cost, 221000);
assert.equal(delivered.profit, 89000);

for (const status of RETURNED_LIKE) {
  const order = { ...base, status };
  const c = a.calc(order, true);
  assert.equal(c.revenue, 0, status);
  assert.equal(c.cost, delivered.cost, status);
  assert.equal(c.profit, -delivered.cost, status);
  assert.equal(a.isCounted(order, true), true, status);
  assert.equal(a.isCounted(order, false), false, status);
  assert.equal(a.orderRowClass(order), 'row-returned', status);
  assert.equal(a.isReturnedStatus(status), true, status);
}

const ownerBase = { ...base, is_independent: 1, owner_share_pct: 20, credit_fee_pct: 5, owner_payment_mode: 'cash' };
for (const status of RETURNED_LIKE) {
  const f = a.ownerFinance({ ...ownerBase, status });
  assert.equal(f.retail.revenue, 0, status);
  assert.equal(f.companyProfit, -44200, status);
}

const series = a.groupStatusSeries([
  { ...base, id: 1, status: 'delivered' },
  { ...base, id: 2, status: 'returned' },
  { ...base, id: 3, status: 'refund_card_to_card' },
  { ...base, id: 4, status: 'refund_app' },
], 'daily', true);
assert.equal(series.length, 1);
assert.equal(series[0].ret.count, 3);
assert.equal(series[0].ret.revenue, 0);
assert.equal(series[0].ret.profit, -3 * delivered.cost);

(async () => {
  const ctx = vm.createContext({ Request, Response, URL, crypto: webcrypto, TextEncoder });
  vm.runInContext(workerSource.replace('export default {', 'globalThis.worker = {'), ctx);
  const token = 'a'.repeat(64);
  const orders = RETURNED_LIKE.map((status, i) => ({
    id: i + 1, booth_id: 1, quantity: 1, unit_sale: 150000, unit_cost: 100000,
    commission: 10000, source: 'basalam', status, order_date: '2026-09-08', is_independent: 0,
  }));
  const db = {
    prepare(sql) {
      let params = [];
      return {
        bind(...p) { params = p; return this; },
        async first() {
          if (sql.includes('FROM settings')) return null;
          return orders.find((o) => o.id === params[0]) || null;
        },
        async all() {
          if (sql.includes('FROM orders')) return { results: orders.filter((o) => o.id > params[0]).slice(0, params[1]) };
          if (sql.includes('FROM booths')) return { results: [{ id: 1, is_independent: 0 }] };
          if (sql.includes('FROM integrations')) return { results: [] };
          throw new Error('unexpected query: ' + sql);
        },
      };
    },
  };
  const req = new Request('https://example.test/api/diagnostics?limit=10', {
    headers: { authorization: 'Bearer ' + token },
  });
  const res = await ctx.worker.fetch(req, { DB: db, DIAGNOSTICS_TOKEN: token });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.app_version, '1.25.0');
  assert.deepEqual(data.orders.map((o) => o.status), RETURNED_LIKE);
  for (const order of data.orders) {
    assert.equal(order.calculated.retail.revenue, 0);
    assert.equal(order.calculated.retail.profit, -110000);
    assert.equal(order.calculated.included_in_totals, true);
  }
  console.log('Refund statuses passed: dropdowns, returned-like accounting, owner loss split, trend bucket, diagnostics');
})().catch((e) => { console.error(e); process.exitCode = 1; });
