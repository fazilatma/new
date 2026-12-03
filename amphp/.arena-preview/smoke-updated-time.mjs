import { Window } from 'happy-dom';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const boot = fs.readFileSync(path.join(dir, 'boot-sample.js'), 'utf8');
const bundle = fs.readFileSync(path.join(root, 'asset/js/storefront/storefront.js'), 'utf8');
const nowSec = Math.floor(Date.now() / 1000);

async function mount(showUpdated, products) {
  const w = new Window({ url: 'https://example.test/', width: 390, height: 844 });
  w.document.write('<!doctype html><html dir="rtl"><body><div id="amphp-storefront-root" dir="rtl"></div></body></html>');
  w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
  w.requestAnimationFrame = cb => setTimeout(cb, 0);
  w.scrollTo = () => {};
  w.eval(boot);
  const sample = w.AMPHP_STOREFRONT.products[0];
  w.AMPHP_STOREFRONT.settings.products_per_page = 8;
  w.AMPHP_STOREFRONT.settings.enable_ai_product_images = false;
  if (showUpdated !== undefined) w.AMPHP_STOREFRONT.settings.show_product_updated_time = showUpdated;
  w.AMPHP_STOREFRONT.products = products.map((p, i) => ({ ...sample, id: String(i + 1), ...p }));
  w.AMPHP_STOREFRONT.meta.total_count = products.length;
  w.eval(bundle);
  await new Promise(r => setTimeout(r, 200));
  return w;
}
const labels = w => [...w.document.querySelectorAll('.sf-grid .sf-card')]
  .map(c => c.querySelector('.sf-card-updated')?.textContent.trim() || '');

{
  const w = await mount(true, [
    { title: 'محصول تازه', updated_ts: nowSec - 2 * 3600 },
    { title: 'محصول قدیمی', updated_ts: nowSec - 3 * 86400 },
    { title: 'محصول بی‌زمان', updated_ts: 0 },
  ]);
  const cards = [...w.document.querySelectorAll('.sf-grid .sf-card')];
  assert.equal(cards.length, 3);
  const text = labels(w);
  assert.ok(text[0].includes('۲ ساعت پیش'), text[0]);
  assert.ok(text[1].includes('۳ روز پیش'), text[1]);
  assert.equal(text[2], '', 'a product without a timestamp shows nothing');
  const t = cards[0].querySelector('.sf-card-updated');
  assert.equal(t.tagName.toLowerCase(), 'time');
  assert.ok(t.getAttribute('title').startsWith('آخرین بروزرسانی: '), t.getAttribute('title'));
  assert.equal(new Date(t.getAttribute('datetime')).getTime(), (nowSec - 2 * 3600) * 1000);
  w.happyDOM.abort();
}
{
  const w = await mount(false, [{ title: 'محصول تازه', updated_ts: nowSec - 2 * 3600 }]);
  assert.equal(w.document.querySelectorAll('.sf-card-updated').length, 0, 'the setting off hides the time');
  w.happyDOM.abort();
}
{
  // Older PHP builds do not send the setting: the card still shows the time.
  const w = await mount(undefined, [{ title: 'محصول تازه', updated_ts: nowSec - 45 * 60 }]);
  assert.ok(labels(w)[0].includes('۴۵ دقیقه پیش'), labels(w)[0]);
  w.happyDOM.abort();
}
{
  // A timestamp a few minutes ahead (clock skew) reads as "just now"; far future shows the exact date.
  const w = await mount(true, [
    { title: 'کمی جلوتر', updated_ts: nowSec + 120 },
    { title: 'خیلی جلوتر', updated_ts: nowSec + 10 * 86400 },
  ]);
  const text = labels(w);
  assert.ok(text[0].includes('لحظاتی پیش'), text[0]);
  assert.ok(text[1].includes('بروزرسانی:') && !text[1].includes('پیش'), text[1]);
  w.happyDOM.abort();
}
console.log('Storefront updated time smoke tests passed');
