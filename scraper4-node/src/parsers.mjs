// List-page parsers — ports of parse_products (heuristic cards),
// parse_with_selectors, parse_jsonld_products, parse_emalls_products,
// parse_snappshop_products_html, the Jina-reader text parsers and the
// parse_list_by_engine dispatcher.  All return { productKey: product }
// maps like their PHP counterparts.

import { productKey } from './compat/productKey.mjs';
import { extractPrice, htmlUnescape, normalizeText } from './compat/text.mjs';
import { makeAbsoluteUrl, urlIsImage } from './compat/urls.mjs';
import {
  classContains, descendants, findAll, findFirst, getAttr, hasClassToken,
  isElement, parentElement, parseHtml, queryAllCss, queryInside, textContent,
} from './dom.mjs';
import { normalizeExtractionEngine, extractionEngineUsesRender } from './engines.mjs';

export function hostOf(url) {
  try { return (new URL(String(url ?? '')).hostname || '').toLowerCase(); } catch { return ''; }
}

export function isDigikalaUrl(url) {
  const host = hostOf(url);
  return host === 'digikala.com' || host === 'www.digikala.com' || host.endsWith('.digikala.com');
}

export function isSnappshopUrl(url) {
  const host = hostOf(url);
  return host === 'snappshop.ir' || host.endsWith('.snappshop.ir');
}

export function isEmallsUrl(url) {
  const host = hostOf(url);
  return host === 'emalls.ir' || host.endsWith('.emalls.ir') || String(url ?? '').includes('~Category~');
}

export function isBasalamUrl(url) {
  const host = hostOf(url);
  const text = String(url ?? '');
  return host === 'basalam.com' || host.endsWith('.basalam.com') || /^\s*\d+\s*$/.test(text);
}

export function isSnappshopPlaceholderImage(img) {
  const value = String(img ?? '').trim();
  if (value === '') return true;
  const low = value.toLowerCase();
  if (low.startsWith('blob:') || low.startsWith('data:')) return true;
  return ['image-fallback', 'text-logo.', '/placeholder', 'default-placeholder'].some((b) => low.includes(b));
}

export function snappshopCanonicalProductUrl(href, baseUrl = 'https://snappshop.ir') {
  let value = htmlUnescape(String(href ?? '').trim());
  if (value === '') return '';
  const m = /\/(?:product|products)\/(snp-\d+)/i.exec(value);
  if (m) return 'https://snappshop.ir/product/' + m[1].toLowerCase();
  value = makeAbsoluteUrl(value, baseUrl || 'https://snappshop.ir');
  value = value.replace(/\?nip(?:=[^&#]*)?$/i, '');
  return value;
}

export function s4JinaUnwrapTargetUrl(url) {
  const value = htmlUnescape(String(url ?? '').trim());
  if (value === '') return '';
  if (hostOf(value) !== 'r.jina.ai') return value;
  const matches = [...value.matchAll(/https?:\/\//gi)];
  for (let k = matches.length - 1; k >= 0; k--) {
    const cand = value.slice(matches[k].index);
    const chost = hostOf(cand);
    if (chost && chost !== 'r.jina.ai') return cand;
  }
  return value;
}

function stripTags(html) {
  return String(html ?? '').replace(/<[^>]*>/g, '');
}

function codePointLen(s) {
  return [...String(s ?? '')].length;
}
function substrCp(s, start, len) {
  return [...String(s ?? '')].slice(start, len === undefined ? undefined : start + len).join('');
}

function addProduct(map, p) {
  const key = productKey(p);
  if (key && !Object.prototype.hasOwnProperty.call(map, key)) map[key] = p;
  return key;
}

// ------------------------------------------------------------ smart link

function usableHref(h) {
  return h && h !== '#' && !/^(javascript:|data:)/i.test(h);
}

/** Port of extractSmartLink(). */
export function extractSmartLink(node, baseUrl, boundary = null) {
  if (!isElement(node)) return '';
  if (node.tag === 'a') {
    const h = getAttr(node, 'href') || getAttr(node, 'data-href') || getAttr(node, 'data-url');
    if (usableHref(h)) return makeAbsoluteUrl(h, baseUrl);
  }
  for (const attr of ['data-href', 'data-link', 'data-url', 'data-product-url', 'data-product-link']) {
    const v = getAttr(node, attr);
    if (usableHref(v)) return makeAbsoluteUrl(v, baseUrl);
  }
  const firstA = findFirst(node, (el) => el.tag === 'a' && getAttr(el, 'href') !== '');
  if (firstA) {
    const h = getAttr(firstA, 'href');
    if (usableHref(h)) return makeAbsoluteUrl(h, baseUrl);
  }
  let parent = parentElement(node);
  for (let i = 0; i < 7 && parent; i++) {
    if (parent.tag === 'a') {
      const h = getAttr(parent, 'href');
      if (usableHref(h)) return makeAbsoluteUrl(h, baseUrl);
    }
    for (const attr of ['data-href', 'data-link', 'data-url', 'data-product-url']) {
      const v = getAttr(parent, attr);
      if (usableHref(v)) return makeAbsoluteUrl(v, baseUrl);
    }
    if (boundary && parent === boundary) break;
    parent = parentElement(parent);
  }
  const oc = getAttr(node, 'onclick');
  if (oc) {
    let m = /window\.location\s*=\s*['"]([^'"]+)['"]/.exec(oc);
    if (m) return makeAbsoluteUrl(m[1], baseUrl);
    m = /location\.href\s*=\s*['"]([^'"]+)['"]/.exec(oc);
    if (m) return makeAbsoluteUrl(m[1], baseUrl);
  }
  return '';
}

function imgUrlFromNodeFirst(el, baseUrl) {
  if (!isElement(el)) return '';
  for (const attr of ['data-src', 'data-lazy-src', 'data-original', 'src']) {
    const v = getAttr(el, attr);
    if (v && urlIsImage(v)) return makeAbsoluteUrl(v, baseUrl);
  }
  return '';
}

// ------------------------------------------------------------ heuristic

const CONTAINER_PREDICATES = [
  (el) => el.tag === 'li' && classContains(el, 'product'),
  (el) => el.tag === 'div' && classContains(el, 'product-card'),
  (el) => el.tag === 'div' && classContains(el, 'product-item'),
  (el) => el.tag === 'article' && classContains(el, 'product'),
  (el) => el.tag === 'div' && classContains(el, 'product') && !classContains(el, 'products'),
  (el) => el.tag === 'div' && classContains(el, 'card')
    && !!findFirst(el, (x) => x.tag === 'a') && !!findFirst(el, (x) => x.tag === 'img'),
  (el) => el.tag === 'div' && classContains(el, 'col')
    && !!findFirst(el, (x) => x.tag === 'a') && !!findFirst(el, (x) => x.tag === 'img')
    && !!findFirst(el, (x) => classContains(x, 'price') || textContent(x).includes('تومان')),
  (el) => el.tag === 'li' && classContains(el, 'col')
    && !!findFirst(el, (x) => x.tag === 'a') && !!findFirst(el, (x) => x.tag === 'img'),
  (el) => el.tag === 'div' && classContains(el, 'item')
    && !!findFirst(el, (x) => x.tag === 'a') && !!findFirst(el, (x) => x.tag === 'img'),
  (el) => el.tag === 'li'
    && !!findFirst(el, (x) => x.tag === 'a' && getAttr(x, 'href') !== '')
    && !!findFirst(el, (x) => x.tag === 'img')
    && !!findFirst(el, (x) => classContains(x, 'price')),
];

function nodeUsable(el) {
  const hasLink = !!findFirst(el, (x) => x.tag === 'a' && getAttr(x, 'href') !== '');
  const hasTitle = !!findFirst(el, (x) =>
    ['h1', 'h2', 'h3', 'h4'].includes(x.tag)
    || (x.tag === 'a' && getAttr(x, 'title') !== '')
    || classContains(x, 'title'));
  const hasImg = !!findFirst(el, (x) => x.tag === 'img');
  return hasLink && (hasTitle || hasImg);
}

const TITLE_QUERIES_HEURISTIC = [
  (el, node) => ['h2', 'h3'].includes(el.tag) && classContains(el, 'title'),
  (el) => el.tag === 'a' && classContains(el, 'title'),
  (el) => classContains(el, 'product-title'),
  (el) => el.tag === 'h2',
  (el) => el.tag === 'h3',
  (el) => el.tag === 'h4',
];

function titleFromNodeHeuristic(node) {
  const desc = descendants(node);
  for (const pred of TITLE_QUERIES_HEURISTIC) {
    const hit = desc.find(pred);
    if (hit) {
      const text = normalizeText(textContent(hit));
      if (text && codePointLen(text) > 2 && codePointLen(text) < 200) return text;
    }
  }
  const titled = desc.find((el) => el.tag === 'a' && getAttr(el, 'title') !== '');
  if (titled) {
    const text = normalizeText(getAttr(titled, 'title'));
    if (text && codePointLen(text) > 2 && codePointLen(text) < 200) return text;
  }
  const imgAlt = desc.find((el) => el.tag === 'img' && getAttr(el, 'alt') !== '');
  if (imgAlt) {
    const text = normalizeText(getAttr(imgAlt, 'alt'));
    if (text && codePointLen(text) > 2 && codePointLen(text) < 200) return text;
  }
  return '';
}

function priceFromNodeHeuristic(node) {
  const desc = descendants(node);
  // .//ins//*[contains(@class,"amount")]
  const insAmount = desc.find((el) => classContains(el, 'amount')
    && (() => { let p = parentElement(el); while (p && p !== node) { if (p.tag === 'ins') return true; p = parentElement(p); } return p?.tag === 'ins'; })());
  if (insAmount) {
    const price = extractPrice(textContent(insAmount));
    if (price) return price;
  }
  // .//*[contains(@class,"price")]//*[contains(@class,"amount")]
  for (const el of desc) {
    if (!classContains(el, 'amount')) continue;
    let p = parentElement(el);
    let underPrice = false;
    while (p && p !== node) {
      if (classContains(p, 'price')) { underPrice = true; break; }
      p = parentElement(p);
    }
    if (p === node && classContains(p, 'price')) underPrice = true;
    if (underPrice) {
      const price = extractPrice(textContent(el));
      if (price) return price;
    }
  }
  // .//*[contains(@class,"price")]
  const priceEl = desc.find((el) => classContains(el, 'price'));
  if (priceEl) {
    const price = extractPrice(textContent(priceEl));
    if (price) return price;
  }
  // .//*[contains(@class,"amount")]
  const amountEl = desc.find((el) => classContains(el, 'amount'));
  if (amountEl) {
    const price = extractPrice(textContent(amountEl));
    if (price) return price;
  }
  return extractPrice(normalizeText(textContent(node)));
}

function jsonLdProductsFromDoc(doc, baseUrl, { typedWalkOnly = false } = {}) {
  const products = {};
  const scripts = findAll(doc, (el) => el.tag === 'script' && getAttr(el, 'type') === 'application/ld+json');
  const collect = (d) => {
    if (!d || typeof d !== 'object') return;
    if (Array.isArray(d)) { d.forEach(collect); return; }
    const type = d['@type'] ?? '';
    const types = Array.isArray(type) ? type : [type];
    const isProduct = types.some((t) => String(t).toLowerCase().includes('product'));
    if (isProduct) {
      let img = d.image ?? '';
      if (Array.isArray(img)) img = img[0] ?? '';
      let offers = d.offers ?? {};
      if (Array.isArray(offers) && offers[0] && typeof offers[0] === 'object') offers = offers[0];
      let price = '';
      if (offers && typeof offers === 'object') {
        price = String(offers.price ?? offers.lowPrice ?? offers.highPrice ?? '');
      }
      const url = String(d.url ?? (offers && typeof offers === 'object' ? (offers.url ?? '') : ''));
      const p = {
        title: String(d.name ?? '').trim(),
        price: price !== '' ? `${price} تومان` : '',
        link: url !== '' ? makeAbsoluteUrl(url, baseUrl) : '',
        image: String(img).trim() !== '' ? makeAbsoluteUrl(String(img), baseUrl) : '',
        sku: String(d.sku ?? ''),
      };
      if (typedWalkOnly) {
        if (p.title !== '' || p.link !== '') addProduct(products, p);
      } else if (p.title !== '' || p.link !== '') {
        addProduct(products, p);
      }
    }
    for (const v of Object.values(d)) {
      if (v && typeof v === 'object') collect(v);
    }
  };
  for (const script of scripts) {
    let data = null;
    try { data = JSON.parse(htmlUnescape(textContent(script))); } catch { data = null; }
    if (!data || typeof data !== 'object') continue;
    collect(data);
  }
  return products;
}

/** Port of parse_jsonld_products(). */
export function parseJsonldProducts(html, baseUrl) {
  const doc = parseHtml(html);
  return jsonLdProductsFromDoc(doc, baseUrl);
}

/** Port of parse_products() (heuristic/structural engine). */
export function parseProducts(html, baseUrl) {
  const doc = parseHtml(html);
  const products = {};
  let bestScore = 0;
  let bestNodes = [];
  for (const pred of CONTAINER_PREDICATES) {
    const result = findAll(doc, pred);
    if (result.length < 2) continue;
    let usable = 0;
    for (const n of result) if (nodeUsable(n)) usable++;
    if (usable > bestScore) {
      bestScore = usable;
      bestNodes = result;
      if (usable === result.length && usable >= 2) break;
    }
  }
  const seen = new Set();
  const nodes = [];
  for (const n of bestNodes) {
    if (!seen.has(n)) { seen.add(n); nodes.push(n); }
  }
  // v10.181 anchor-signal walk-up.
  const anchorPreds = [
    (el) => el.tag === 'a' && getAttr(el, 'href').includes('~id~'),
    (el) => el.tag === 'a' && ['/product/', '/products/', '/p/'].some((s) => getAttr(el, 'href').includes(s)),
    (el) => el.tag === 'a' && (getAttr(el, 'href').includes('/کالا/') || getAttr(el, 'href').includes('/مشخصات_')),
  ];
  for (const ap of anchorPreds) {
    for (const anchor of findAll(doc, ap)) {
      let card = anchor;
      let foundCard = false;
      for (let depth = 0; depth < 6 && isElement(card); depth++) {
        const txt = normalizeText(textContent(card));
        const hasImg = !!findFirst(card, (x) => x.tag === 'img');
        const hasPrice = (extractPrice(txt) !== '') || txt.includes('تومان') || txt.includes('ریال');
        const tag = card.tag.toLowerCase();
        const cls = getAttr(card, 'class').toLowerCase();
        const looksCard = ['li', 'article', 'section'].includes(tag) || /(product|card|item|goods|commodity|prd|list)/i.test(cls);
        if ((hasImg && (hasPrice || looksCard)) || (looksCard && depth > 0 && hasPrice)) { foundCard = true; break; }
        const parent = parentElement(card);
        if (!parent) break;
        card = parent;
      }
      if (!foundCard) {
        if (findFirst(anchor, (x) => x.tag === 'img')) card = anchor;
        else continue;
      }
      if (!isElement(card)) card = anchor;
      if (!seen.has(card)) { seen.add(card); nodes.push(card); }
    }
  }
  if (!nodes.length) {
    const anchors = findAll(doc, (el) => el.tag === 'a'
      && !!findFirst(el, (x) => x.tag === 'img')
      && ['product', '/p/', '/کالا/'].some((s) => getAttr(el, 'href').includes(s)));
    for (const n of anchors) {
      if (!seen.has(n)) { seen.add(n); nodes.push(n); }
    }
  }
  for (const node of nodes) {
    const p = { title: '', price: '', link: '', image: '', sku: '' };
    p.link = extractSmartLink(node, baseUrl, node);
    if (!p.link) {
      const linkNode = findFirst(node, (el) => el.tag === 'a' && getAttr(el, 'href') !== '');
      if (linkNode) p.link = makeAbsoluteUrl(getAttr(linkNode, 'href'), baseUrl);
    }
    p.title = titleFromNodeHeuristic(node);
    p.price = priceFromNodeHeuristic(node);
    const img = findFirst(node, (el) => el.tag === 'img');
    if (img) p.image = imgUrlFromNodeFirst(img, baseUrl);
    if (!p.title && !p.link) continue;
    addProduct(products, p);
  }
  if (!Object.keys(products).length) {
    const fromLd = jsonLdProductsFromDoc(doc, baseUrl);
    for (const [k, v] of Object.entries(fromLd)) {
      if (!Object.prototype.hasOwnProperty.call(products, k)) products[k] = v;
    }
  }
  return products;
}

// ------------------------------------------------------------ selectors

function titleFallbackInContainer(container) {
  const desc = descendants(container);
  const queries = [
    (el) => el.tag === 'h2',
    (el) => el.tag === 'h3',
    (el) => el.tag === 'h4',
    (el) => classContains(el, 'title'),
    (el) => el.tag === 'a' && getAttr(el, 'title') !== '',
  ];
  for (const pred of queries) {
    const hit = desc.find(pred);
    if (!hit) continue;
    const text = normalizeText(textContent(hit));
    if (text && codePointLen(text) > 2 && codePointLen(text) < 200) return text;
  }
  return '';
}

function priceFallbackInContainer(container) {
  const desc = descendants(container);
  const insAmount = desc.find((el) => classContains(el, 'amount')
    && (() => { let p = parentElement(el); while (p && p !== container) { if (p.tag === 'ins') return true; p = parentElement(p); } return false; })());
  if (insAmount) {
    const price = extractPrice(textContent(insAmount));
    if (price) return price;
  }
  for (const pred of [
    (el) => classContains(el, 'price'),
    (el) => classContains(el, 'amount'),
  ]) {
    const hit = desc.find(pred);
    if (hit) {
      const price = extractPrice(textContent(hit));
      if (price) return price;
    }
  }
  return '';
}

/** Port of parse_with_selectors(). */
export function parseWithSelectors(html, baseUrl, sel) {
  const doc = parseHtml(html);
  const products = {};
  if (!sel || !sel.container) return products;
  let containers = queryAllCss(doc, sel.container, true);
  if (!containers.length) containers = queryAllCss(doc, sel.container, false);
  if (!containers.length) return products;

  if (containers.length === 1) {
    const container = containers[0];
    let probe = '';
    for (const f of ['title', 'price', 'link', 'image']) {
      if (sel[f]) { probe = sel[f]; break; }
    }
    let inner = probe ? queryInside(container, probe) : [];
    if (inner.length < 2) {
      for (const q of ['h2, h3, h4', 'a[href]', 'img']) {
        // PHP probes .//h2|.//h3|.//h4, .//a[@href][.//img], .//img
        let found;
        if (q.startsWith('a[')) {
          found = findAll(container, (el) => el.tag === 'a' && getAttr(el, 'href') !== ''
            && !!findFirst(el, (x) => x.tag === 'img'));
        } else {
          found = queryAllCss(container, q, true);
        }
        if (found.length >= 2) { inner = found; break; }
      }
    }
    if (inner.length >= 2) {
      const want = inner.length;
      let best = null;
      let node = inner[0];
      for (let depth = 0; depth < 8 && node; depth++) {
        node = parentElement(node);
        if (!node || node === container) break;
        const name = node.tag;
        const cls = getAttr(node, 'class').trim();
        let sibs;
        if (cls !== '') {
          const first = cls.split(/\s+/)[0];
          sibs = findAll(container, (el) => el.tag === name && hasClassToken(el, first));
        } else {
          sibs = findAll(container, (el) => el.tag === name);
        }
        if (sibs.length === want) best = sibs;
        else if (sibs.length > want) break;
      }
      if (best) containers = best;
    }
  }

  for (const container of containers) {
    const p = { title: '', price: '', link: '', image: '', sku: '' };
    if (sel.title) {
      for (const n of queryInside(container, sel.title)) {
        const t = normalizeText(textContent(n));
        if (t !== '') { p.title = t; break; }
      }
    }
    if (!p.title) p.title = titleFallbackInContainer(container);
    if (sel.price) {
      for (const n of queryInside(container, sel.price)) {
        const v = extractPrice(textContent(n));
        if (v !== '' && v !== null) { p.price = v; break; }
      }
    }
    if (!p.price) p.price = priceFallbackInContainer(container);
    if (sel.link) {
      const hit = queryInside(container, sel.link)[0];
      if (hit && isElement(hit)) p.link = extractSmartLink(hit, baseUrl, container);
    }
    if (!p.link) p.link = extractSmartLink(container, baseUrl, container);
    if (sel.image) {
      const hit = queryInside(container, sel.image)[0];
      if (hit && isElement(hit)) p.image = imgUrlFromNodeFirst(hit, baseUrl);
    }
    if (!p.image) {
      const img = findFirst(container, (el) => el.tag === 'img');
      if (img) p.image = imgUrlFromNodeFirst(img, baseUrl);
    }
    if (!p.title && !p.link) continue;
    p.title = substrCp(p.title, 0, 200);
    let key = productKey(p);
    if (Object.prototype.hasOwnProperty.call(products, key)) {
      const prevT = String(products[key].title ?? '').trim().toLowerCase();
      const curT = String(p.title ?? '').trim().toLowerCase();
      if (curT !== '' && prevT !== '' && curT !== prevT) {
        key = md5hex(`title:${curT}|${p.price ?? ''}`);
      }
    }
    if (!Object.prototype.hasOwnProperty.call(products, key)) products[key] = p;
  }
  return products;
}

let _md5hex = null;
function titlePriceKey(curTitleLower, price) {
  if (!_md5hex) {
    // lazy require avoided: productKey module exports md5hex; import cycle is
    // fine in ESM but we already imported productKey only. Use it via dynamic:
  }
  return _titlePriceKey(curTitleLower, price);
}
// eslint-disable-next-line no-use-before-define
function _titlePriceKey(curTitleLower, price) {
  // md5('title:' . curT . '|' . price) — computed by the imported helper below.
  return md5Of(`title:${curTitleLower}|${price}`);
}

import { md5hex as _md5 } from './compat/productKey.mjs';
function md5Of(s) { return _md5(s); }

// ------------------------------------------------------------ emalls / snappshop regex parsers

function attrOfTag(tag, name) {
  const re = new RegExp(`\\b${name.replace(/[.*+?^${'${}'}()|[\]\\]/g, '\\$&')}\\s*=\\s*(["'])(.*?)\\1`, 'isu');
  const m = re.exec(tag);
  return m ? htmlUnescape(m[2]) : '';
}

function pickLoosePrice(text) {
  const t = normalizeText(text);
  if (t === '') return '';
  const matches = [...t.matchAll(/[۰-۹٠-٩0-9]{1,3}(?:[,،٬][۰-۹٠-٩0-9]{3})+(?:\s*(?:تومان|تومن|ریال))?|[۰-۹٠-۹٠-٩0-9]{5,}(?:\s*(?:تومان|تومن|ریال))?/gu)];
  const cands = [];
  for (const m of matches) {
    const clean = m[0].replace(/[^۰-۹٠-٩0-9]/g, '');
    if (codePointLen(clean) >= 4) cands.push(normalizeText(m[0]));
  }
  if (!cands.length) return '';
  let price = cands[cands.length - 1];
  if (price !== '' && !/(تومان|تومن|ریال)/u.test(price)) price += ' تومان';
  return price;
}

/** Port of parse_emalls_products(). */
export function parseEmallsProducts(html, baseUrl) {
  const products = {};
  const source = String(html ?? '');
  if (source === '' || (!isEmallsUrl(baseUrl) && !source.toLowerCase().includes('~id~'))) return products;
  const matches = [...source.matchAll(/<a\b(?=[^>]*~id~)[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>(.*?)<\/a>/gsu)];
  for (const m of matches) {
    const tagHtml = m[0];
    const off = m.index;
    const href = htmlUnescape(m[2]);
    if (href === '' || !href.includes('~id~')) continue;
    let title = normalizeText(stripTags(m[3]));
    if (title === '' || title.toLowerCase().includes('مشاهده فروشندگان')) {
      title = normalizeText(attrOfTag(tagHtml, 'title'));
    }
    if (title === '' || title.toLowerCase().includes('مشاهده فروشندگان')) {
      let path = href;
      try { path = decodeURIComponent(new URL(href, 'https://emalls.ir').pathname); } catch { /* keep */ }
      const tm = /مشخصات[_-]([^~]+)/u.exec(path);
      if (tm) title = tm[1].replace(/[-_]/g, ' ');
      title = normalizeText(title);
    }
    if (title === '' || codePointLen(title) < 3) continue;
    const pre = source.slice(Math.max(0, off - 4000), off);
    const post = source.slice(off, off + 1800);
    const price = extractPrice(normalizeText(stripTags(post)));
    let image = '';
    const imgs = [...pre.matchAll(/<img\b[^>]*>/giu)];
    if (imgs.length) {
      const imgTag = imgs[imgs.length - 1][0];
      for (const a of ['data-src', 'data-lazy-src', 'data-original', 'src']) {
        const v = attrOfTag(imgTag, a);
        if (v !== '' && urlIsImage(v)) { image = makeAbsoluteUrl(v, baseUrl); break; }
      }
    }
    const p = {
      title: substrCp(title, 0, 200),
      price,
      link: makeAbsoluteUrl(href, baseUrl),
      image,
      sku: '',
    };
    addProduct(products, p);
  }
  return products;
}

/** Port of parse_snappshop_products_html(). */
export function parseSnappshopProductsHtml(html, baseUrl) {
  const products = {};
  const source = String(html ?? '');
  if (source.trim() === '' || !(source.includes('snappshop.ir/product/') || source.includes('/product/snp-'))) return products;
  const matches = [...source.matchAll(/<a\b(?=[^>]*href\s*=\s*(["'])(?:https?:\/\/(?:www\.)?snappshop\.ir)?\/product\/snp-[^"']+\1)[^>]*>.*?<\/a>/gsiu)];
  const totalMatches = matches.length;
  matches.forEach((m, idx) => {
    const tagHtml = m[0];
    const off = m.index;
    const href = attrOfTag(tagHtml, 'href');
    if (href === '' || !href.includes('/product/snp-')) return;
    let title = normalizeText(attrOfTag(tagHtml, 'title'));
    if (title === '') title = normalizeText(attrOfTag(tagHtml, 'aria-label'));
    if (title === '') {
      const hm = /<h[1-4]\b[^>]*>(.*?)<\/h[1-4]>/isu.exec(tagHtml);
      if (hm) title = normalizeText(stripTags(hm[1]));
    }
    if (title === '') {
      const im = /<img\b[^>]*\balt\s*=\s*(["'])(.*?)\1/isu.exec(tagHtml);
      if (im) title = normalizeText(htmlUnescape(im[2]));
    }
    if (title === '') {
      let txt = normalizeText(stripTags(tagHtml));
      txt = txt.replace(/(خرید\s*قسطی|٪|%|تخفیف|تومان|ریال|[۰-۹٠-٩0-9,،٬]{4,})/gu, ' ');
      title = normalizeText(txt);
    }
    if (title === '' || codePointLen(title) < 3) return;
    let img = '';
    const im2 = /<img\b[^>]*(?:data-src|data-lazy-src|data-original|src)\s*=\s*(["'])(.*?)\1/isu.exec(tagHtml);
    if (im2) {
      img = htmlUnescape(im2[2]);
      if (isSnappshopPlaceholderImage(img)) img = '';
    }
    let ctx = '';
    const artStart = source.slice(0, off).lastIndexOf('<article');
    const artEnd = artStart !== -1 ? source.indexOf('</article>', off) : -1;
    if (artStart !== -1 && artEnd !== -1 && (off - artStart) < 1600 && (artEnd - off) < 2400) {
      ctx = source.slice(artStart, artEnd + 10);
    } else {
      const nextOff = idx + 1 < totalMatches ? matches[idx + 1].index : off + tagHtml.length + 900;
      const endOff = Math.min(source.length, Math.max(off + tagHtml.length, Math.min(nextOff, off + tagHtml.length + 900)));
      ctx = source.slice(off, endOff);
    }
    let ctxPlain = stripTags(ctx);
    if (title !== '') ctxPlain = ctxPlain.split(title).join(' ');
    const price = pickLoosePrice(ctxPlain);
    const p = {
      title: substrCp(title, 0, 220),
      price,
      link: snappshopCanonicalProductUrl(href, baseUrl),
      image: (img !== '' && urlIsImage(img)) ? makeAbsoluteUrl(img, baseUrl) : '',
      sku: '',
    };
    addProduct(products, p);
  });
  return products;
}

// ------------------------------------------------------------ API payload parsers

/** Port of parse_digikala_api_html(). */
export function parseDigikalaApiHtml(html, baseUrl) {
  const source = String(html ?? '');
  if (source === '') return {};
  const m = /<script[^>]+id="s4-digikala-api-json"[^>]*>(.*?)<\/script>/isu.exec(source);
  if (m) {
    let arr = null;
    try { arr = JSON.parse(m[1].trim()); } catch { arr = null; }
    if (Array.isArray(arr)) {
      const out = {};
      for (const p of arr) {
        if (!p || typeof p !== 'object') continue;
        const link = String(p.link ?? '').trim();
        const title = normalizeText(String(p.title ?? ''));
        if (link === '' && title === '') continue;
        if (link !== '') p.link = makeAbsoluteUrl(link, baseUrl);
        if (p.image) p.image = makeAbsoluteUrl(String(p.image), baseUrl);
        addProduct(out, p);
      }
      return out;
    }
  }
  // PHP falls back to parse_heuristic_html() (heuristic cards).
  return parseProducts(html, baseUrl);
}

/** Port of parse_basalam_api_html(). */
export function parseBasalamApiHtml(html, baseUrl) {
  const source = String(html ?? '');
  const m = /<script[^>]+id="s4-basalam-api-json"[^>]*>(.*?)<\/script>/isu.exec(source);
  if (!m) return {};
  let arr = null;
  try { arr = JSON.parse(m[1]); } catch { return {}; }
  const out = {};
  for (const p of (Array.isArray(arr) ? arr : [])) {
    if (!p || typeof p !== 'object') continue;
    if (p.link) p.link = makeAbsoluteUrl(String(p.link), baseUrl);
    addProduct(out, p);
  }
  return out;
}

// ------------------------------------------------------------ Jina reader text parsers

export function s4JinaMarkdownLabel(label) {
  let s = htmlUnescape(String(label ?? ''));
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/gu, ' ');
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/gu, '$1');
  s = s.replace(/^\s*Image\s+\d+\s*:\s*/iu, '');
  return normalizeText(stripTags(s));
}

function jinaProductsByPattern(text, baseUrl, pattern) {
  const products = {};
  const source = String(text ?? '');
  if (source.trim() === '') return products;
  for (const m of source.matchAll(pattern)) {
    const labelRaw = m[1] ?? '';
    const link = htmlUnescape(m[2] ?? '');
    const titleAttr = normalizeText(htmlUnescape(m[3] ?? ''));
    const off = m.index;
    if (link === '') continue;
    let image = '';
    const im = /!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/isu.exec(labelRaw);
    if (im) image = htmlUnescape(im[1]);
    let title = titleAttr !== '' ? titleAttr : s4JinaMarkdownLabel(labelRaw);
    const ctx = source.slice(off, off + 1800);
    if (title === '') {
      const hm = /(?:^|\n)#{1,4}\s*([^\n\[]+[^\n]*)/u.exec(ctx);
      if (hm) title = normalizeText(hm[1]);
    }
    if (title === '' || codePointLen(title) < 3) continue;
    let price = extractPrice(normalizeText(ctx));
    if (price === '') price = pickLoosePrice(ctx);
    const p = {
      title: substrCp(title, 0, 220),
      price,
      link: makeAbsoluteUrl(link, baseUrl),
      image: urlIsImage(image) ? makeAbsoluteUrl(image, baseUrl) : '',
      sku: '',
    };
    addProduct(products, p);
  }
  return products;
}

export function digikalaProductsFromReaderText(text, baseUrl) {
  return jinaProductsByPattern(text, baseUrl,
    /\[((?:!\[[^\]]*\]\([^)]*\)|[^\]])*)\]\(((?:https?:\/\/(?:www\.)?digikala\.com)?\/product\/dkp-[^)\s"]+)(?:\s+"([^"]*)")?\)/isu);
}

export function emallsProductsFromReaderText(text, baseUrl) {
  const products = {};
  const lines = String(text ?? '').split(/\r\n|\r|\n/);
  let lastImg = '';
  const n = lines.length;
  for (let i = 0; i < n; i++) {
    const line = lines[i].trim();
    if (line === '') continue;
    const im = /!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/u.exec(line);
    if (im) { lastImg = htmlUnescape(im[2]); continue; }
    const lm = /\[([^\]]{3,260})\]\((https?:\/\/(?:www\.)?emalls\.ir\/[^)\s]*~id~\d+[^)\s]*)\)/iu.exec(line);
    if (!lm) continue;
    const title = normalizeText(stripTags(htmlUnescape(lm[1])));
    const link = htmlUnescape(lm[2]);
    if (title === '' || title.toLowerCase().includes('مشاهده فروشندگان')) continue;
    const priceCandidates = [];
    for (let j = i + 1; j < Math.min(n, i + 14); j++) {
      const ln = lines[j].trim();
      if (ln === '') continue;
      if (ln.includes('~id~') && /\[[^\]]+\]\(https?:\/\/(?:www\.)?emalls\.ir\/[^)]*~id~\d+/iu.test(ln)) break;
      if (ln.includes('![') || ln.includes('مشاهده فروشندگان') || ln.includes('٪') || ln.includes('%')) continue;
      const pp = extractPrice(ln);
      if (pp !== '') priceCandidates.push(pp);
    }
    const price = priceCandidates.length ? priceCandidates[priceCandidates.length - 1] : '';
    const p = {
      title: substrCp(title, 0, 200),
      price,
      link: makeAbsoluteUrl(link, baseUrl),
      image: (lastImg !== '' && urlIsImage(lastImg)) ? makeAbsoluteUrl(lastImg, baseUrl) : '',
      sku: '',
    };
    addProduct(products, p);
    lastImg = '';
  }
  return products;
}

export function snappshopProductsFromReaderText(text, baseUrl) {
  const products = {};
  const source = String(text ?? '');
  if (source.trim() === '' || !source.includes('snappshop.ir/product/')) return products;
  const pattern = /\[(?:[^\[\]]{0,100}?)!\[Image\s+\d+:\s*([^\]]*)\]\(([^)\s]+)\)(.*?)\]\((https?:\/\/(?:www\.)?snappshop\.ir\/product\/[^)\s"]+)(?:\s+"([^"]*)")?\)/isu;
  for (const m of source.matchAll(pattern)) {
    let image = htmlUnescape(m[2] ?? '');
    if (isSnappshopPlaceholderImage(image)) image = '';
    const body = normalizeText(htmlUnescape(m[3] ?? ''));
    const link = snappshopCanonicalProductUrl(m[4] ?? '', baseUrl);
    let title = normalizeText(htmlUnescape(m[5] ?? ''));
    if (title === '') {
      const tm = /###\s*(.+)$/u.exec(body);
      if (tm) title = normalizeText(tm[1].replace(/\s+%?[۰-۹٠-٩0-9][۰-۹٠-٩0-9,،٬\s]*$/u, ''));
    }
    if (title === '' || link === '') continue;
    let priceZone = body;
    const hm = /###\s*.+$/u.exec(body);
    if (hm) {
      const posT = hm[0].indexOf(title);
      if (posT !== -1) priceZone = hm[0].slice(posT + title.length).trim();
    }
    let price = pickLoosePrice(priceZone);
    const p = {
      title: substrCp(title, 0, 220),
      price,
      link,
      image: (image !== '' && urlIsImage(image)) ? makeAbsoluteUrl(image, baseUrl) : '',
      sku: '',
    };
    addProduct(products, p);
  }
  return products;
}

export function s4JinaGenericProductsFromReaderText(text, baseUrl) {
  const host = hostOf(baseUrl).replace(/^www\./, '');
  if (host === '') return {};
  const hostRe = host.replace(/[.*+?^${'${}'}()|[\]\\]/g, '\\$&');
  return jinaProductsByPattern(text, baseUrl,
    new RegExp(`\\[((?:!\\[[^\\]]*\\]\\([^)]*\\)|[^\\]])*)\\]\\(((?:https?://(?:www\\.)?${hostRe})?/[^)\\s"]*(?:/product/|/product-|dkp-|snp-)[^)\\s"]+)(?:\\s+"([^"]*)")?\\)`, 'isu'));
}

export function s4JinaProductsFromReaderText(text, baseUrl) {
  const target = s4JinaUnwrapTargetUrl(baseUrl);
  if (isEmallsUrl(target)) {
    const ps = emallsProductsFromReaderText(text, target);
    if (Object.keys(ps).length) return ps;
  }
  if (isSnappshopUrl(target)) {
    const ps = snappshopProductsFromReaderText(text, target);
    if (Object.keys(ps).length) return ps;
  }
  if (isDigikalaUrl(target)) {
    const ps = digikalaProductsFromReaderText(text, target);
    if (Object.keys(ps).length) return ps;
  }
  return s4JinaGenericProductsFromReaderText(text, target);
}

/** Synthetic cards HTML for Jina-reader products (parser round-trip). */
export function s4JinaSyntheticHtml(products, sourceUrl, note = '') {
  let cards = '';
  for (const p of products) {
    const title = String(p.title ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const link = String(p.link ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    const image = String(p.image ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    const price = String(p.price ?? '').replace(/</g, '&lt;');
    cards += `<div class="product-card"><a href="${link}" title="${title}"><img src="${image}" alt="${title}"><h3>${title}</h3><span class="price">${price}</span></a></div>`;
  }
  const noteHtml = note ? `<p data-jina-note="1">${String(note).replace(/</g, '&lt;')}</p>` : '';
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"></head><body data-jina-reader="1" data-source="${String(sourceUrl ?? '').replace(/"/g, '&quot;')}">${noteHtml}${cards}</body></html>`;
}

// ------------------------------------------------------------ dispatcher

/**
 * Port of parse_list_by_engine().  Returns { rows, usedEngine } where
 * rows is a {productKey: product} map (possibly empty) and usedEngine
 * mirrors PHP's by-ref $usedEngine notes.
 */
export function parseListByEngine(html, baseUrl, sel, engine) {
  let e = normalizeExtractionEngine(engine);
  let usedEngine = e;
  const hasSelectors = Boolean(sel && sel.container);
  const renderUsed = extractionEngineUsesRender(e);
  if (renderUsed) {
    const inner = parseListByEngine(html, baseUrl, sel, 'auto');
    usedEngine = `${e} → ${inner.usedEngine || 'auto'}`;
    return { rows: inner.rows, usedEngine };
  }
  if (e === 'digikala_api') {
    return { rows: parseDigikalaApiHtml(html, baseUrl), usedEngine: 'Digikala API' };
  }
  if (e === 'basalam_api') {
    return { rows: parseBasalamApiHtml(html, baseUrl), usedEngine: 'Basalam Public API' };
  }
  // v10.816: explicit Snappshop apix branch — without it, snappshop_api
  // fell through to the auto tail and the generic parser reported
  // 'heuristic' in the live box even though apix served the page.
  if (e === 'snappshop_api') {
    let rows = parseSnappshopProductsHtml(html, baseUrl);
    if (!Object.keys(rows).length) rows = parseProducts(html, baseUrl);
    if (!Object.keys(rows).length) rows = snappshopProductsFromReaderText(html, baseUrl);
    return { rows, usedEngine: 'Snappshop apix API' };
  }
  if (e === 'jina') {
    usedEngine = 'Jina Reader';
    let rows = s4JinaProductsFromReaderText(html, baseUrl);
    if (Object.keys(rows).length) return { rows, usedEngine };
    rows = parseProducts(html, baseUrl);
    if (Object.keys(rows).length) return { rows, usedEngine };
    if (isSnappshopUrl(baseUrl)) {
      rows = parseSnappshopProductsHtml(html, baseUrl);
      if (Object.keys(rows).length) return { rows, usedEngine };
    }
    if (isEmallsUrl(baseUrl)) {
      rows = parseEmallsProducts(html, baseUrl);
      if (Object.keys(rows).length) return { rows, usedEngine };
    }
    return { rows: {}, usedEngine };
  }
  if (e === 'selectors') {
    usedEngine = 'selectors';
    let rows = hasSelectors ? parseWithSelectors(html, baseUrl, sel) : {};
    if (!Object.keys(rows).length && isEmallsUrl(baseUrl)) {
      rows = parseProducts(html, baseUrl);
      if (!Object.keys(rows).length) rows = parseEmallsProducts(html, baseUrl);
      if (Object.keys(rows).length) usedEngine = 'selectors → heuristic(emalls)';
    }
    if (!Object.keys(rows).length && isSnappshopUrl(baseUrl)) {
      rows = parseProducts(html, baseUrl);
      if (!Object.keys(rows).length) rows = parseSnappshopProductsHtml(html, baseUrl);
      if (!Object.keys(rows).length) rows = snappshopProductsFromReaderText(html, baseUrl);
      if (Object.keys(rows).length) usedEngine = 'selectors → heuristic(snappshop)';
    }
    if (!Object.keys(rows).length && isDigikalaUrl(baseUrl)) {
      rows = parseDigikalaApiHtml(html, baseUrl);
      if (Object.keys(rows).length) usedEngine = 'selectors → digikala_api';
    }
    return { rows, usedEngine };
  }
  if (e === 'jsonld') {
    return { rows: parseJsonldProducts(html, baseUrl), usedEngine: 'jsonld' };
  }
  if (e === 'heuristic') {
    usedEngine = 'heuristic';
    if (String(html ?? '').toLowerCase().includes('s4-digikala-api-json')) {
      const rows = parseDigikalaApiHtml(html, baseUrl);
      if (Object.keys(rows).length) { usedEngine = 'heuristic → digikala_api'; return { rows, usedEngine }; }
    }
    if (String(html ?? '').includes('data-snappshop-api="1"')) {
      const rows = parseSnappshopProductsHtml(html, baseUrl);
      if (Object.keys(rows).length) { usedEngine = 'heuristic → Snappshop apix API'; return { rows, usedEngine }; }
    }
    let rows = parseProducts(html, baseUrl);
    if (!Object.keys(rows).length && isEmallsUrl(baseUrl)) {
      rows = parseEmallsProducts(html, baseUrl);
      if (Object.keys(rows).length) usedEngine = 'heuristic → emalls-regex';
    }
    if (!Object.keys(rows).length && isSnappshopUrl(baseUrl)) {
      rows = parseSnappshopProductsHtml(html, baseUrl);
      if (!Object.keys(rows).length) rows = snappshopProductsFromReaderText(html, baseUrl);
      if (Object.keys(rows).length) usedEngine = 'heuristic → snappshop';
    }
    return { rows, usedEngine };
  }
  // auto
  if (String(html ?? '').toLowerCase().includes('s4-digikala-api-json')) {
    const rows = parseDigikalaApiHtml(html, baseUrl);
    if (Object.keys(rows).length) return { rows, usedEngine: 'digikala_api' };
  }
  // v10.816: apix synthetic marker wins over the generic heuristic pass.
  if (String(html ?? '').includes('data-snappshop-api="1"')) {
    const rows = parseSnappshopProductsHtml(html, baseUrl);
    if (Object.keys(rows).length) return { rows, usedEngine: 'Snappshop apix API' };
  }
  {
    const rows = parseJsonldProducts(html, baseUrl);
    if (Object.keys(rows).length) return { rows, usedEngine: 'jsonld' };
  }
  {
    const rows = parseProducts(html, baseUrl);
    if (Object.keys(rows).length) return { rows, usedEngine: 'heuristic' };
  }
  if (isEmallsUrl(baseUrl)) {
    const rows = parseEmallsProducts(html, baseUrl);
    if (Object.keys(rows).length) return { rows, usedEngine: 'heuristic → emalls-regex' };
  }
  if (isSnappshopUrl(baseUrl)) {
    let rows = parseSnappshopProductsHtml(html, baseUrl);
    if (!Object.keys(rows).length) rows = snappshopProductsFromReaderText(html, baseUrl);
    if (Object.keys(rows).length) return { rows, usedEngine: 'heuristic → snappshop' };
  }
  if (isDigikalaUrl(baseUrl)) {
    const rows = digikalaProductsFromReaderText(html, baseUrl);
    if (Object.keys(rows).length) return { rows, usedEngine: 'heuristic → digikala' };
  }
  // basalam synthetic marker (auto falls through in PHP only via heuristic;
  // the synthetic Basalam page has no cards, so include the API script here).
  if (String(html ?? '').includes('s4-basalam-api-json')) {
    const rows = parseBasalamApiHtml(html, baseUrl);
    if (Object.keys(rows).length) return { rows, usedEngine: 'basalam_api' };
  }
  if (hasSelectors) {
    const rows = parseWithSelectors(html, baseUrl, sel);
    if (Object.keys(rows).length) return { rows, usedEngine: 'selectors' };
  }
  return { rows: {}, usedEngine: 'auto' };
}
