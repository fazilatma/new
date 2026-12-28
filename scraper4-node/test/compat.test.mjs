// Ported from pythonanywhere/tests/test_compat.py (same expectations).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  FULL_PATTERN,
  PATH_PATTERN,
  QUERY_CUSTOM,
  buildPageUrlCustom,
} from '../src/compat/pagination.mjs';
import { productKey } from '../src/compat/productKey.mjs';
import {
  extractPrice,
  extractPriceNum,
  normalizeHtml,
  normalizeText,
  persianToEnglish,
} from '../src/compat/text.mjs';
import { makeAbsoluteUrl, profileKey, urlIsImage } from '../src/compat/urls.mjs';

test('pagination: tilde pattern appends and replaces, not stacks', () => {
  assert.equal(
    'https://t.test/shop~page~2',
    buildPageUrlCustom('https://t.test/shop', 'https://t.test/shop', 2, PATH_PATTERN, '~page~{page}'),
  );
  assert.equal(
    'https://t.test/shop~page~3',
    buildPageUrlCustom('https://t.test/shop~page~2', 'https://t.test/shop~page~2', 3, PATH_PATTERN, '~page~{page}'),
  );
});

test('pagination: separators and suffixes', () => {
  assert.equal('https://t.test/cat~p~5', buildPageUrlCustom('', 'https://t.test/cat~p~4', 5, PATH_PATTERN, '~p~{page}'));
  assert.equal('https://t.test/cat-page-5', buildPageUrlCustom('', 'https://t.test/cat-page-4', 5, PATH_PATTERN, '-page-{page}'));
  assert.equal('https://t.test/shop~page~4.html', buildPageUrlCustom('', 'https://t.test/shop~page~2.html', 4, PATH_PATTERN, '~page~{page}.html'));
});

test('pagination: classic and root patterns', () => {
  assert.equal('https://t.test/shop/page/3/', buildPageUrlCustom('', 'https://t.test/shop/page/2/', 3, PATH_PATTERN, '/page/{page}/'));
  assert.equal('https://t.test/shop/page/2/', buildPageUrlCustom('', 'https://t.test/shop', 2, PATH_PATTERN, '/page/{page}/'));
  assert.equal('https://t.test/~page~2', buildPageUrlCustom('', 'https://t.test/', 2, PATH_PATTERN, '~page~{page}'));
});

test('pagination: full pattern and marker cleanup', () => {
  assert.equal('https://t.test/shop~page~7', buildPageUrlCustom('', '', 7, FULL_PATTERN, 'https://t.test/shop~page~{page}'));
  assert.equal('https://t.test/shop~page~9', buildPageUrlCustom('', 'https://t.test/shop~PAGE~8', 9, PATH_PATTERN, '~page~{page}'));
  assert.equal('https://t.test/shop~page~13', buildPageUrlCustom('', 'https://t.test/shop/page/9', 13, PATH_PATTERN, '~page~{page}'));
  assert.equal('https://t.test/shop~pro~3~p~4', buildPageUrlCustom('', 'https://t.test/shop~pro~3', 4, PATH_PATTERN, '~p~{page}'));
});

test('pagination: query variants', () => {
  assert.equal('https://t.test/search/?page=3', buildPageUrlCustom('https://t.test/search/?page=1', '', 3, QUERY_CUSTOM, 'page'));
  assert.equal('https://t.test/shop/?paged=4', buildPageUrlCustom('https://t.test/shop/', '', 4, QUERY_CUSTOM, ''));
  assert.equal('https://t.test/shop/?page=5', buildPageUrlCustom('https://t.test/shop/', '', 5));
});

test('text: digits and normalizers', () => {
  assert.equal('0123456789', persianToEnglish('۰۱۲۳۴۵۶۷۸۹'));
  assert.equal('0123456789', persianToEnglish('٠١٢٣٤٥٦٧٨٩'));
  assert.equal('A & B', normalizeText('  A&nbsp; &amp;  B  '));
  assert.equal('x y', normalizeHtml('x<script>bad()</script><style>bad</style> y'));
});

test('text: iranian and foreign prices', () => {
  assert.equal('۱۲۳٬۴۵۶ تومان', extractPrice('قیمت: ۱۲۳٬۴۵۶ تومان'));
  assert.equal('۱۲۳,۴۵۶ تومان', extractPrice('قیمت ۱۲۳,۴۵۶'));
  assert.equal('€9,99', extractPrice('Sale €9,99'));
  assert.equal('1,299 USD', extractPrice('1,299 USD'));
  assert.equal('', extractPrice('بدون قیمت'));
  assert.equal(123456, extractPriceNum('۱۲۳٬۴۵۶ تومان'));
});

test('urls: absolute urls and image check', () => {
  assert.equal('https://shop.test/a/image.png', makeAbsoluteUrl('/a/image.png', 'https://shop.test/list/1'));
  assert.equal('https://shop.test/list/image.png', makeAbsoluteUrl('image.png', 'https://shop.test/list/1'));
  assert.equal('', makeAbsoluteUrl('javascript:alert(1)', 'https://shop.test/'));
  assert.equal(false, urlIsImage('https://cdn.test/no-image.png'));
  assert.equal(true, urlIsImage('https://cdn.test/p/123.png'));
});

test('identity: profile and product keys', () => {
  assert.equal('shop.test_category', profileKey('https://shop.test/category.html'));
  assert.equal(
    productKey({ link: 'https://shop.test/p/1?x=1' }),
    productKey({ link: 'https://shop.test/p/1#part' }),
  );
  assert.equal(
    productKey({ title: '  Red   Shoe ', price: '100' }),
    productKey({ title: 'red shoe', price: '100' }),
  );
});
