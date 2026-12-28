// Product-detail extraction — ports of detailCleanHtml,
// s4ExtractSpecsRowsFromDom / s4SpecsRowsToTableHtml /
// s4NormalizeSpecsToTableHtml, s4ExtractDetailNodeValue, the variation
// extractors, the gallery extractors and extractImageFromHtml, plus
// the shared per-product detail core used by ?detail_stream=1 and by
// the backend extractor's detail phase.

import { extractPrice, extractPriceNum, htmlUnescape, normalizeText, persianToEnglish } from './compat/text.mjs';
import { makeAbsoluteUrl, urlIsImage } from './compat/urls.mjs';
import {
  cloneNode, descendants, elementChildren, findAll, findFirst, getAttr,
  hEscape, innerHtml, isElement, outerHtml, parentElement, parseHtml,
  queryAllCss, queryInside, removeNode, textContent,
} from './dom.mjs';
import {
  GALLERY_MAX_IMAGES, galleryEffectiveCfgForUrl, gallerySplitSelectors,
} from './engines.mjs';

function stripTags(html) {
  return String(html ?? '').replace(/<[^>]*>/g, '');
}
function cpLen(s) { return [...String(s ?? '')].length; }
function cpSlice(s, start, len) {
  return [...String(s ?? '')].slice(start, len === undefined ? undefined : start + len).join('');
}

// ------------------------------------------------------------ weight helpers

/** Port of s4ClassifyWeightSpecLabel(). */
export function s4ClassifyWeightSpecLabel(label) {
  let norm = String(label ?? '').replace(/[يكةۀ ]/g, (c) => ({ 'ي': 'ی', 'ك': 'ک', 'ة': 'ه', 'ۀ': 'ه', '‌': ' ', ' ': ' ' }[c] || c));
  norm = norm.replace(/[\s:：•\-–—▪●*()/\\]+/gu, ' ').trim().toLowerCase();
  if (norm === '') return '';
  const bads = ['تحمل', 'ظرفیت', 'حداکثر', 'حداقل', 'دقت', 'محدوده', 'سنجش', 'اندازه گیری', 'نفرات', 'کاربر', 'پیشنهادی', 'مناسب برای', 'capacity', 'max', 'min', 'load', 'accuracy'];
  for (const bad of bads) if (norm.includes(bad)) return '';
  if (norm.includes('وزن') || /\b(?:net\s*weight|gross\s*weight|package\s*weight|packaged\s*weight|shipping\s*weight|weight)\b/i.test(norm)) {
    if (norm.includes('بسته') && !norm.includes('بدون بسته')) return 'package';
    if (/\b(?:gross|package|packaged|shipping)\b/i.test(norm) || norm.includes('ارسال') || norm.includes('ناخالص')) return 'package';
    return 'net';
  }
  return '';
}

/** Port of s4ParseWeightGrams(). */
export function s4ParseWeightGrams(raw) {
  if (raw === null || raw === undefined || typeof raw === 'boolean' || Array.isArray(raw)) return 0;
  let s = String(raw).replace(/<[^>]*>/g, '').trim();
  if (s === '') return 0;
  s = htmlUnescape(s);
  s = persianToEnglish(s).replace(/[يكةۀ ]/g, (c) => ({ 'ي': 'ی', 'ك': 'ک', 'ة': 'ه', 'ۀ': 'ه', '‌': ' ', ' ': ' ' }[c] || c));
  s = s.replace(/\s+/g, ' ').trim().toLowerCase();
  if (s === '') return 0;
  for (const bad of ['تحمل وزن', 'وزن قابل تحمل', 'ظرفیت وزنی', 'دقت وزن', 'محدوده سنجش', 'max load', 'weight capacity']) {
    if (s.includes(bad)) return 0;
  }
  s = s.replace(/(?:±|\+-|-\+)\s*\d+(?:[./٫]\d+)?/gu, ' ');
  s = s.replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, '');
  s = s.replace(/(?<=\d)[/٫,](?=\d{1,3}(?:\D|$))/g, '.');

  let m = /(\d+(?:\.\d+)?)\s*(?:کیلو\s*گرم|کیلوگرم|کیلو|kg)\s*(?:و|\s)\s*(\d+(?:\.\d+)?)\s*(?:گرم|گرمی|gr|gm|g\b)/iu.exec(s);
  if (m) {
    const g = Math.round(parseFloat(m[1]) * 1000 + parseFloat(m[2]));
    return (g >= 1 && g <= 500000) ? g : 0;
  }
  if (/(?:^|\s)نیم\s*کیلو/u.test(s)) return 500;
  if (/(?:^|\s)یک\s*کیلو(?!\s*و)/u.test(s) && !/\d/.test(s)) return 1000;

  const sRng = s.replace(/(\d+(?:\.\d+)?)\s*(?:تا|الی|-|–|~)\s*(\d+(?:\.\d+)?)/gu, '$2');
  m = /(\d+(?:\.\d+)?)\s*(?:کیلو\s*گرم|کیلوگرم|کیلو|ک\.گ|kilograms?|kilo|kg\b)/iu.exec(sRng);
  if (m) {
    const g = Math.round(parseFloat(m[1]) * 1000);
    return (g >= 1 && g <= 500000) ? g : 0;
  }
  m = /(\d+(?:\.\d+)?)\s*(?:میلی\s*گرم|میلیگرم|milligrams?|mg\b)/iu.exec(sRng);
  if (m) {
    const g = Math.max(1, Math.round(parseFloat(m[1]) / 1000));
    return (g >= 1 && g <= 500000) ? g : 0;
  }
  m = /(\d+(?:\.\d+)?)\s*(?:گرم|گرمی|grams?|gr\b|gm\b|g\b)/iu.exec(sRng);
  if (m) {
    const g = Math.round(parseFloat(m[1]));
    return (g >= 1 && g <= 500000) ? g : 0;
  }
  m = /^(?:(?:وزن|weight)(?:\s*[^\d:：]{0,25})?\s*[:：]?\s*)?(\d+(?:\.\d+)?)$/iu.exec(sRng.trim());
  if (m) {
    const lm = /^([^\d:：]+)/u.exec(sRng.trim());
    if (lm && s4ClassifyWeightSpecLabel(lm[1]) === '') return 0;
    const g = Math.round(parseFloat(m[1]));
    return (g >= 1 && g <= 500000) ? g : 0;
  }
  return 0;
}

/** Port of s4ExtractLabeledWeightsFromText(). */
export function s4ExtractLabeledWeightsFromText(rawText) {
  const res = { net_g: 0, pkg_g: 0, raw: '' };
  if (String(rawText ?? '').trim() === '') return res;
  let txt = String(rawText).replace(/<\s*(?:br|\/p|\/div|\/li|\/tr|\/dd|\/h[1-6])\b[^>]*>/giu, '\n');
  txt = htmlUnescape(stripTags(txt));
  for (const rawLine of txt.split(/[\r\n]+/)) {
    const line = rawLine.trim().replace(/^[\s•▪●*\-–—]+/u, '').trim();
    if (line === '' || cpLen(line) > 140) continue;
    const m = /^([^:：]{2,45})[:：]\s*(.+)$/u.exec(line);
    if (!m) continue;
    const kind = s4ClassifyWeightSpecLabel(m[1]);
    if (kind === '') continue;
    const val = m[2].trim();
    if (!/(?:کیلو|گرم|گرمی|نیم\s*کیلو|یک\s*کیلو|kilograms?|grams?|kg\b|gr\b|gm\b|g\b|mg\b)/iu.test(val)) continue;
    const g = s4ParseWeightGrams(val);
    if (g <= 0) continue;
    if (kind === 'package') {
      if (res.pkg_g <= 0) res.pkg_g = g;
    } else if (res.net_g <= 0) {
      res.net_g = g;
      res.raw = val;
    }
  }
  if (res.raw === '' && res.pkg_g > 0) res.raw = `${res.pkg_g} گرم`;
  return res;
}

// ------------------------------------------------------------ clean HTML

/** Port of detailCleanHtml(). */
export function detailCleanHtml(node, baseUrl = '') {
  if (!node) return '';
  const clone = cloneNode(node);
  if (!clone) return '';
  // wrap in a throwaway document so tree walks behave like the PHP temp doc
  const BAD_TAGS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'noscript', 'svg', 'link', 'meta']);
  const toRemove = descendants(clone).filter((el) => BAD_TAGS.has(el.tag));
  for (const el of toRemove) removeNode(el);
  if (BAD_TAGS.has(clone.tag)) return textContent(node).replace(/\r/g, '').trim();
  for (const el of [clone, ...descendants(clone)]) {
    if (!isElement(el)) continue;
    const drop = [];
    for (const name of Object.keys(el.attrs)) {
      const an = name.toLowerCase();
      const av = String(el.attrs[name] ?? '').trim();
      if (an.startsWith('on')) { drop.push(name); continue; }
      if (an === 'style' || an === 'class' || an === 'id') { drop.push(name); continue; }
      if ((an === 'href' || an === 'src') && /^\s*(javascript|data|vbscript):/i.test(av)) { drop.push(name); continue; }
      if ((an === 'href' || an === 'src') && baseUrl !== '' && av !== '') {
        el.attrs[name] = makeAbsoluteUrl(av, baseUrl);
      }
    }
    for (const d of drop) delete el.attrs[d];
  }
  let htmlStr = outerHtml(clone);
  htmlStr = htmlStr.replace(/(?:&amp;)*&#(?:0*13|x0*d);?/giu, '');
  htmlStr = htmlStr.replace(/\r/g, '');
  htmlStr = htmlStr.replace(/\s+/gu, ' ').trim();
  if (stripTags(htmlStr).trim() === '') {
    return textContent(node).replace(/\r/g, '').trim();
  }
  return htmlStr;
}

// ------------------------------------------------------------ specs rows

/** Port of s4SpecsRowsToTableHtml(). */
export function s4SpecsRowsToTableHtml(rows) {
  const clean = [];
  const seen = new Set();
  for (const r of rows || []) {
    if (!r || typeof r !== 'object') continue;
    let k = normalizeText(String(r.k ?? r.title ?? r.name ?? r[0] ?? ''));
    let v = normalizeText(String(r.v ?? r.value ?? r[1] ?? ''));
    k = k.replace(/^[\s:：]+|[\s:：]+$/g, '');
    if (k === '' || v === '' || cpLen(k) > 120) continue;
    const sig = `${k.toLowerCase()}||${v.toLowerCase()}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    clean.push({ k, v });
  }
  if (!clean.length) return '';
  let tr = '';
  for (const row of clean) tr += `<tr><th>${hEscape(row.k)}</th><td>${hEscape(row.v)}</td></tr>`;
  return `<table class="s4-specs-table woocommerce-product-attributes shop_attributes" dir="rtl"><tbody>${tr}</tbody></table>`;
}

function rowsFromSingle(root, rows) {
  const tag = root.tag;
  if (tag === 'tr') {
    const cells = elementChildren(root).filter((c) => c.tag === 'th' || c.tag === 'td');
    if (cells.length >= 2) {
      const k = normalizeText(textContent(cells[0]));
      const vals = cells.slice(1).map((c) => normalizeText(textContent(c))).filter(Boolean);
      if (k !== '' && vals.length) rows.push({ k, v: vals.join(' ، ') });
    }
    return;
  }
  const trs = (tag === 'table' || tag === 'tbody' || tag === 'thead')
    ? findAll(root, (el) => el.tag === 'tr')
    : findAll(root, (el) => el.tag === 'table').flatMap((t) => findAll(t, (el) => el.tag === 'tr'));
  if (trs.length) {
    for (const tr of trs) {
      const cells = elementChildren(tr).filter((c) => c.tag === 'th' || c.tag === 'td');
      if (cells.length < 2) continue;
      const k = normalizeText(textContent(cells[0]));
      const vals = cells.slice(1).map((c) => normalizeText(textContent(c))).filter(Boolean);
      if (k !== '' && vals.length) rows.push({ k, v: vals.join(' ، ') });
    }
    if (rows.length) return;
  }
  const dts = tag === 'dl'
    ? elementChildren(root).filter((c) => c.tag === 'dt')
    : findAll(root, (el) => el.tag === 'dl').flatMap((dl) => elementChildren(dl).filter((c) => c.tag === 'dt'));
  if (dts.length) {
    for (const dt of dts) {
      let sib = dt;
      let ddText = '';
      // following-sibling::dd[1]
      const parent = parentElement(dt);
      if (parent) {
        const sibs = elementChildren(parent);
        const idx = sibs.indexOf(dt);
        for (let k = idx + 1; k < sibs.length; k++) {
          if (sibs[k].tag === 'dd') { ddText = normalizeText(textContent(sibs[k])); break; }
          if (sibs[k].tag === 'dt') break;
        }
        void sib;
      }
      const k = normalizeText(textContent(dt));
      if (k !== '' && ddText !== '') rows.push({ k, v: ddText });
    }
    if (rows.length) return;
  }
  let items = [];
  if (tag === 'li') items = [root];
  if (!items.length) {
    const liList = findAll(root, (el) => el.tag === 'li');
    if (liList.length >= 2) {
      items = liList;
    } else {
      const childEls = elementChildren(root).filter((c) => ['div', 'li', 'p', 'section'].includes(c.tag));
      if (childEls.length >= 2) items = childEls;
      else if ((tag === 'div' || tag === 'p') && elementChildren(root).length === 2) items = [root];
    }
  }
  for (const it of items) {
    const sub = elementChildren(it);
    if (sub.length === 2) {
      const k = normalizeText(textContent(sub[0]));
      const v = normalizeText(textContent(sub[1]));
      if (k !== '' && v !== '' && cpLen(k) <= 80 && k !== v) {
        rows.push({ k, v });
        continue;
      }
    }
    const txt = normalizeText(textContent(it));
    if (txt !== '') {
      const m = /^([^:：]{1,70})\s*[:：]\s*(.+)$/u.exec(txt);
      if (m) rows.push({ k: m[1], v: m[2] });
    }
  }
}

/** Port of s4ExtractSpecsRowsFromDom(). Accepts element or array of elements. */
export function s4ExtractSpecsRowsFromDom(nodesOrNode) {
  const nodes = Array.isArray(nodesOrNode) ? nodesOrNode : (nodesOrNode ? [nodesOrNode] : []);
  const rows = [];
  for (const n of nodes) {
    if (!n) continue;
    rowsFromSingle(n, rows);
  }
  return rows;
}

/** Port of s4NormalizeSpecsToTableHtml(). */
export function s4NormalizeSpecsToTableHtml(raw) {
  if (raw === null || raw === undefined || raw === false || raw === '') return '';
  if (Array.isArray(raw)) {
    const rows = [];
    raw.forEach((v, k) => {
      if (v && typeof v === 'object') {
        rows.push({ k: v.title ?? v.name ?? v.k ?? (typeof k === 'string' ? k : ''), v: v.value ?? v.v ?? '' });
      } else if (typeof k === 'string' && !/^\d+$/.test(k)) {
        rows.push({ k, v: String(v) });
      }
    });
    return s4SpecsRowsToTableHtml(rows);
  }
  if (typeof raw === 'object') {
    const rows = Object.entries(raw).map(([k, v]) => ({ k, v: String(v ?? '') }));
    return s4SpecsRowsToTableHtml(rows);
  }
  const str = String(raw).trim();
  if (str === '') return '';
  if (str[0] === '[' || str[0] === '{') {
    try {
      const dec = JSON.parse(str);
      if (dec && typeof dec === 'object') {
        const t = s4NormalizeSpecsToTableHtml(dec);
        if (t !== '') return t;
      }
    } catch { /* fall through */ }
  }
  if (str.includes('<') && /<(table|tr|dl|ul|ol|div)\b/i.test(str)) {
    const doc = parseHtml(str);
    const bodyChildren = [];
    const collectBody = (node) => {
      if (node.tag === 'body') { bodyChildren.push(...elementChildren(node)); return; }
      for (const c of node.children || []) if (c.kind === 'element') collectBody(c);
    };
    collectBody(doc);
    if (bodyChildren.length) {
      const rows = s4ExtractSpecsRowsFromDom(bodyChildren);
      if (rows.length >= 1) return s4SpecsRowsToTableHtml(rows);
    }
    if (str.toLowerCase().includes('<table')) {
      const tbl = findFirst(doc, (el) => el.tag === 'table');
      if (tbl) return detailCleanHtml(tbl);
    }
  }
  const lines = stripTags(str).split(/\r?\n+/);
  const kvRows = [];
  for (const ln0 of lines) {
    const ln = ln0.trim();
    if (ln === '') continue;
    const m = /^([^:：\t|]{1,70})\s*(?:[:：]|\t|\s+\|\s+)\s*(.+)$/u.exec(ln);
    if (m) kvRows.push({ k: m[1], v: m[2] });
  }
  if (kvRows.length >= 2) return s4SpecsRowsToTableHtml(kvRows);
  return '';
}

/** Port of s4ExtractWeightsFromSpecs(). */
export function s4ExtractWeightsFromSpecs(specSource) {
  const res = { net_g: 0, pkg_g: 0, raw: '' };
  if (specSource === null || specSource === undefined || specSource === false || specSource === '' || (Array.isArray(specSource) && !specSource.length)) return res;
  let tblHtml = s4NormalizeSpecsToTableHtml(specSource);
  if (tblHtml === '' && typeof specSource === 'string') tblHtml = specSource;
  if (tblHtml !== '') {
    const trs = [...tblHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/giu)];
    for (const trm of trs) {
      const cells = [...trm[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/giu)].map((c) => c[1]);
      if (cells.length < 2) continue;
      const k = stripTags(cells[0]).trim();
      const v = stripTags(cells[1]).trim();
      const kind = s4ClassifyWeightSpecLabel(k);
      if (kind === '') continue;
      const g = s4ParseWeightGrams(v);
      if (g <= 0) continue;
      if (kind === 'package') {
        if (res.pkg_g <= 0) res.pkg_g = g;
      } else if (res.net_g <= 0) {
        res.net_g = g;
        res.raw = v;
      }
    }
  }
  if (res.net_g <= 0 && res.pkg_g <= 0 && typeof specSource === 'string') {
    const lblW = s4ExtractLabeledWeightsFromText(specSource);
    if (lblW.net_g > 0 || lblW.pkg_g > 0) return lblW;
  }
  if (res.raw === '' && res.pkg_g > 0) res.raw = `${res.pkg_g} گرم`;
  return res;
}

/** Port of s4AutoExtractWeightFromDetailDom(). Takes a parsed document. */
export function s4AutoExtractWeightFromDetailDom(doc, rawHtml = '') {
  const out = { weight: '', package_weight: '' };
  if (!doc) return out;
  const directPreds = [
    (el) => el.tag === 'span' && getAttr(el, 'class').includes('product-weight'),
    (el) => el.tag === 'td' && (() => { let p = parentElement(el); while (p) { if (getAttr(p, 'class').includes('woocommerce-product-attributes-item--weight')) return true; p = parentElement(p); } return false; })(),
    (el) => el.tag === 'td' && getAttr(el, 'class').includes('product_weight'),
    (el) => getAttr(el, 'itemprop') === 'weight',
    (el) => getAttr(el, 'class').includes('weight') && (() => { let p = parentElement(el); while (p) { if (getAttr(p, 'class').includes('product_meta')) return true; p = parentElement(p); } return false; })(),
  ];
  let done = false;
  for (const pred of directPreds) {
    if (done) break;
    for (const nd of findAll(doc, pred)) {
      let txt = textContent(nd).trim();
      if (txt === '' && getAttr(nd, 'content') !== '') txt = getAttr(nd, 'content').trim();
      if (txt !== '' && s4ParseWeightGrams(txt) > 0) {
        out.weight = txt;
        done = true;
        break;
      }
    }
  }
  const tblNodes = findAll(doc, (el) => el.tag === 'table' || el.tag === 'dl');
  for (const tn of tblNodes) {
    const rows = s4ExtractSpecsRowsFromDom(tn);
    if (!rows.length) continue;
    for (const rw of rows) {
      const rk = String(rw.k ?? '').trim();
      const rv = String(rw.v ?? '').trim();
      const rKind = s4ClassifyWeightSpecLabel(rk);
      if (rKind === '' || rv === '') continue;
      if (s4ParseWeightGrams(rv) <= 0) continue;
      if (rKind === 'package') {
        if (out.package_weight === '') out.package_weight = rv;
      } else if (out.weight === '') out.weight = rv;
    }
    if (out.weight !== '' && out.package_weight !== '') break;
  }
  if (out.weight === '' && rawHtml !== '' && String(rawHtml).toLowerCase().includes('ld+json')) {
    const scripts = findAll(doc, (el) => el.tag === 'script' && getAttr(el, 'type').toLowerCase() === 'application/ld+json');
    outer:
    for (const ln of scripts) {
      let j = null;
      try { j = JSON.parse(textContent(ln).trim()); } catch { j = null; }
      if (!j || typeof j !== 'object') continue;
      const items = (j['@graph'] && Array.isArray(j['@graph'])) ? j['@graph'] : [j];
      for (const it of items) {
        if (!it || typeof it !== 'object') continue;
        const tp = it['@type'] ?? '';
        const isProd = Array.isArray(tp) ? tp.includes('Product') : String(tp).toLowerCase().includes('product');
        if (!isProd) continue;
        const wObj = it.weight ?? null;
        if (typeof wObj === 'string' && s4ParseWeightGrams(wObj) > 0) {
          out.weight = wObj.trim();
          break outer;
        }
        if (wObj && typeof wObj === 'object' && wObj.value !== undefined) {
          const uCode = String(wObj.unitCode ?? wObj.unitText ?? 'GRM').trim().toUpperCase();
          const uStr = (uCode === 'KGM' || uCode.includes('KG') || uCode.includes('کیلو')) ? ' کیلوگرم' : ' گرم';
          const cand = `${String(wObj.value).trim()}${uStr}`;
          if (s4ParseWeightGrams(cand) > 0) {
            out.weight = cand;
            break outer;
          }
        }
        for (const ap of (Array.isArray(it.additionalProperty) ? it.additionalProperty : [])) {
          if (!ap || typeof ap !== 'object') continue;
          const apKind = s4ClassifyWeightSpecLabel(String(ap.name ?? ''));
          const apVal = String(ap.value ?? '').trim();
          if (apKind !== '' && apVal !== '' && s4ParseWeightGrams(apVal) > 0) {
            if (apKind === 'package' && out.package_weight === '') out.package_weight = apVal;
            else if (out.weight === '') { out.weight = apVal; break outer; }
          }
        }
      }
    }
  }
  if (out.weight === '' && out.package_weight !== '') out.weight = out.package_weight;
  return out;
}

// ------------------------------------------------------------ detail node value

/** Port of s4ExtractDetailNodeValue(). `nodes` is an array of elements. */
export function s4ExtractDetailNodeValue(field, nodes, baseUrl = '') {
  if (!nodes || !nodes.length) return '';
  const first = nodes[0];
  const rows = s4ExtractSpecsRowsFromDom(nodes);
  if (field === 'shortDesc' || field === 'longDesc') {
    const cleaned = detailCleanHtml(first, baseUrl);
    if (field === 'longDesc' && !cleaned.toLowerCase().includes('<table')) {
      if (rows.length >= 2) {
        const tbl = s4SpecsRowsToTableHtml(rows);
        if (tbl !== '') {
          const tag = first.tag;
          if (['dl', 'ul', 'table', 'tbody'].includes(tag)) return tbl;
        }
      }
    }
    return cleaned;
  }
  if (field === 'weight') {
    if (rows.length) {
      let pkgFallback = '';
      for (const rw of rows) {
        const rk = String(rw.k ?? '').trim();
        const rv = String(rw.v ?? '').trim();
        const rKind = s4ClassifyWeightSpecLabel(rk);
        if (rKind === '' || rv === '' || s4ParseWeightGrams(rv) <= 0) continue;
        if (rKind === 'net') return rv;
        if (pkgFallback === '') pkgFallback = rv;
      }
      if (pkgFallback !== '') return pkgFallback;
    }
    let labeledMatch = '';
    let unitMatch = '';
    let bareMatch = '';
    for (const nd of nodes) {
      const txt = textContent(nd).trim();
      if (txt === '') continue;
      let parentLabel = '';
      const pNode = parentElement(nd);
      if (pNode && pNode.tag === 'tr') {
        for (const ch of elementChildren(pNode)) {
          if (ch !== nd && (ch.tag === 'th' || ch.tag === 'td')) {
            parentLabel = textContent(ch).trim();
            break;
          }
        }
      }
      if (parentLabel !== '') {
        const pKind = s4ClassifyWeightSpecLabel(parentLabel);
        if (pKind === '') continue;
        if (s4ParseWeightGrams(txt) > 0) {
          if (pKind === 'net') return txt;
          if (labeledMatch === '') labeledMatch = txt;
        }
        continue;
      }
      const mKv = /^([^:：]{1,45})[:：]\s*(.+)$/u.exec(txt);
      if (mKv) {
        const kvKind = s4ClassifyWeightSpecLabel(mKv[1]);
        if (kvKind === '') continue;
        const kvVal = mKv[2].trim();
        if (s4ParseWeightGrams(kvVal) > 0) {
          if (kvKind === 'net') return kvVal;
          if (labeledMatch === '') labeledMatch = kvVal;
        }
        continue;
      }
      const gNd = s4ParseWeightGrams(txt);
      if (gNd > 0) {
        if (/(?:کیلو|گرم|kg\b|gr\b|gm\b|g\b|mg\b)/iu.test(txt)) {
          if (unitMatch === '') unitMatch = txt;
        } else if (nodes.length === 1 && bareMatch === '') {
          bareMatch = txt;
        }
      }
    }
    if (labeledMatch !== '') return labeledMatch;
    if (unitMatch !== '') return unitMatch;
    if (bareMatch !== '') return bareMatch;
    return '';
  }
  if (field === 'specs' || field === 'specifications' || field === 'attributes') {
    if (rows.length) return s4SpecsRowsToTableHtml(rows);
    const cleaned = detailCleanHtml(first, baseUrl);
    const norm = s4NormalizeSpecsToTableHtml(cleaned);
    return norm !== '' ? norm : cleaned;
  }
  if (rows.length >= 2 && !['price', 'oldPrice', 'sku', 'brand', 'weight', 'stock', 'category', 'tags', 'image'].includes(field)) {
    return s4SpecsRowsToTableHtml(rows);
  }
  return textContent(first).trim();
}

// ------------------------------------------------------------ gallery

/** Port of galleryImgFromNode(). */
export function galleryImgFromNode(node, baseUrl) {
  if (!isElement(node)) return '';
  const attrs = ['data-zoom-image', 'data-large_image', 'data-large-image', 'data-full',
    'data-original', 'data-lazy-src', 'data-lazy', 'data-src', 'src', 'href', 'content'];
  for (const a of attrs) {
    const v = getAttr(node, a).trim();
    if (v === '' || !urlIsImage(v)) continue;
    const abs = makeAbsoluteUrl(v, baseUrl);
    if (abs !== '') return abs;
  }
  const ss = getAttr(node, 'srcset').trim();
  if (ss !== '') {
    let best = '';
    let bestW = -1;
    for (const cand of ss.split(',')) {
      const parts = cand.trim().split(/\s+/);
      if (!parts[0]) continue;
      const w = parts[1] ? (parseInt(parts[1].replace(/[wx]+$/g, ''), 10) || 0) : 0;
      if (w > bestW) { bestW = w; best = parts[0]; }
    }
    if (best !== '' && urlIsImage(best)) {
      const abs = makeAbsoluteUrl(best, baseUrl);
      if (abs !== '') return abs;
    }
  }
  return '';
}

/** Port of galleryImgsInside(). */
export function galleryImgsInside(box, baseUrl) {
  const out = [];
  const self = galleryImgFromNode(box, baseUrl);
  if (self !== '') out.push(self);
  const preds = [
    (el) => el.tag === 'img',
    (el) => el.tag === 'source',
    (el) => el.tag === 'a' && getAttr(el, 'href') !== '',
    (el) => getAttr(el, 'data-src') !== '',
    (el) => getAttr(el, 'data-large_image') !== '',
    (el) => getAttr(el, 'data-zoom-image') !== '',
  ];
  for (const pred of preds) {
    for (const n of findAll(box, pred)) {
      const u = galleryImgFromNode(n, baseUrl);
      if (u !== '') out.push(u);
    }
  }
  return out;
}

/** Port of galleryDedupe(). */
export function galleryDedupe(urls, max = GALLERY_MAX_IMAGES) {
  const seen = new Set();
  const out = [];
  for (const u of urls || []) {
    const v = String(u ?? '').trim();
    if (v === '' || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

/** Port of galleryApplyToProduct(). Mutates p. */
export function galleryApplyToProduct(p, imgs, replace = false) {
  const main = replace ? '' : String(p.image ?? '').trim();
  const all = galleryDedupe(main !== '' ? [main, ...(imgs || [])] : (imgs || []));
  if (!all.length) return 0;
  p.image = all[0];
  p.images = all;
  p.images_count = all.length;
  return all.length;
}

/** Port of galleryExtract(). `doc` is the parsed document. */
export function galleryExtract(doc, ctx, baseUrl, cfg) {
  const normalized = galleryEffectiveCfgForUrl(cfg, baseUrl);
  const res = { images: [], mode: normalized.mode, tried: 0, note: '' };
  if (!normalized.enabled) { res.note = 'خاموش'; return res; }
  const urls = [];
  const isSnappGalCtx = /snappshop\.ir/i.test(String(baseUrl ?? ''))
    || !!findFirst(doc, (el) => getAttr(el, 'data-snappshop-api-detail') === '1');
  const queryCtx = (sel) => (ctx !== null && ctx !== undefined)
    ? queryInside(ctx, sel)
    : (queryAllCss(doc, sel, true).length ? queryAllCss(doc, sel, true) : queryAllCss(doc, sel, false));

  if (normalized.mode === 'auto') {
    if (normalized.box === '') {
      if (!isSnappGalCtx) { res.note = 'سلکتور باکس عکس‌ها خالی است'; return res; }
    } else {
      const boxes = queryCtx(normalized.box);
      if (!boxes.length) {
        if (!isSnappGalCtx) { res.note = 'باکس عکس‌ها پیدا نشد'; return res; }
        res.note = 'باکس عکس‌ها پیدا نشد';
      } else {
        res.tried = boxes.length;
        for (const b of boxes) {
          if (isChromeContextNode(b)) continue; // v10.793: skip header/nav chrome
          urls.push(...galleryImgsInside(b, baseUrl));
        }
        res.note = `باکس پیدا شد — ${boxes.length} ظرف`;
      }
    }
  } else if (normalized.mode === 'manual') {
    const sels = gallerySplitSelectors(normalized.selectors);
    if (!sels.length) {
      if (!isSnappGalCtx) { res.note = 'هیچ سلکتوری وارد نشده'; return res; }
    } else {
      res.tried = sels.length;
      let hit = 0;
      for (const s of sels) {
        const ns = queryCtx(s);
        if (!ns.length) continue;
        hit++;
        for (const n of ns) {
          if (isChromeContextNode(n)) continue; // v10.793: skip header/nav chrome
          const u = galleryImgFromNode(n, baseUrl);
          if (u !== '') { urls.push(u); continue; }
          urls.push(...galleryImgsInside(n, baseUrl));
        }
      }
      res.note = `${hit} از ${sels.length} سلکتور نتیجه داد`;
    }
  } else if (normalized.mode === 'number') {
    const pat = normalized.pattern;
    if (pat === '' || !pat.includes('{n}')) {
      if (!isSnappGalCtx) { res.note = 'الگو باید {n} داشته باشد'; return res; }
    } else {
      const from = normalized.from;
      let to = Math.max(from, normalized.to);
      if (to - from > GALLERY_MAX_IMAGES * 2) to = from + GALLERY_MAX_IMAGES * 2;
      let miss = 0;
      let hit = 0;
      for (let i = from; i <= to; i++) {
        res.tried++;
        const s = pat.split('{n}').join(String(i));
        const ns = queryCtx(s);
        if (!ns.length) {
          if (++miss >= 3 && hit > 0) break;
          continue;
        }
        miss = 0;
        hit++;
        for (const n of ns) {
          if (isChromeContextNode(n)) continue; // v10.793: skip header/nav chrome
          const u = galleryImgFromNode(n, baseUrl);
          if (u !== '') { urls.push(u); continue; }
          urls.push(...galleryImgsInside(n, baseUrl));
        }
      }
      res.note = `${hit} شماره از ${res.tried} امتحان‌شده نتیجه داد`;
    }
  }

  let imgs = galleryDedupe(urls, normalized.max);
  if (normalized.skip_first && imgs.length > 1) imgs = imgs.slice(1);
  res.images = imgs;
  return res;
}

// ------------------------------------------------------------ variations

/** Port of variationIsNoise(). */
export function variationIsNoise(v) {
  const value = String(v ?? '');
  if (value === '') return true;
  if (cpLen(value) > 60) return true;
  const bad = ['انتخاب کنید', 'یک گزینه را انتخاب کنید', 'choose an option',
    'select option', 'انتخاب گزینه', '---', '--', 'select'];
  const lv = value.toLowerCase();
  return bad.some((b) => lv === b.toLowerCase());
}

/** Port of variationValueOf(). */
export function variationValueOf(n) {
  if (!isElement(n)) return '';
  const tag = n.tag;
  if (tag === 'input' || tag === 'option') {
    for (const a of ['data-value', 'value', 'title', 'aria-label']) {
      const v = getAttr(n, a).trim();
      if (v !== '' && v.toLowerCase() !== 'choose an option') return v;
    }
  }
  for (const a of ['data-value', 'data-title', 'data-slug', 'data-color', 'data-colour',
    'data-name', 'data-option', 'data-original-title', 'title', 'aria-label', 'alt']) {
    const v = getAttr(n, a).trim();
    if (v !== '') return v;
  }
  const t = normalizeText(textContent(n));
  if (t !== '') return t;
  let img = null;
  if (n.tag === 'img') img = n;
  else img = findFirst(n, (el) => el.tag === 'img');
  if (img) {
    for (const a of ['alt', 'title', 'data-title']) {
      const v = getAttr(img, a).trim();
      if (v !== '') return v;
    }
    for (const a of ['src', 'data-src', 'data-lazy-src']) {
      const src = getAttr(img, a).trim();
      if (src === '') continue;
      let base = src.replace(/[?#].*$/, '');
      base = base.slice(base.lastIndexOf('/') + 1);
      base = base.replace(/\.(png|jpe?g|gif|webp|svg|avif)$/i, '');
      base = base.replace(/[-_%20]+/g, ' ').trim();
      if (base !== '' && !/^\d+$/.test(base) && cpLen(base) <= 40) return base;
    }
  }
  const style = getAttr(n, 'style').trim();
  if (style !== '') {
    const m = /background(?:-color)?\s*:\s*([^;]+)/i.exec(style);
    if (m) {
      const c = m[1].trim();
      if (c !== '' && !c.toLowerCase().includes('url(')) return c;
    }
  }
  const cls = getAttr(n, 'class').trim();
  if (cls !== '') {
    const m = /(?:color|colour|swatch)[-_]([a-z]{3,20})/i.exec(cls);
    if (m) return m[1];
  }
  return '';
}

/** Port of variationImageOf(). */
export function variationImageOf(n, baseUrl = '') {
  if (!isElement(n)) return '';
  const tryNode = (el) => {
    if (!isElement(el)) return '';
    const u = galleryImgFromNode(el, baseUrl !== '' ? baseUrl : 'https://example.invalid/');
    if (u !== '') {
      if (urlIsImage(u) || /\.(png|jpe?g|gif|webp|svg|avif)(\?|$)/i.test(u)) {
        return baseUrl !== '' ? u : u;
      }
    }
    for (const a of ['data-zoom-image', 'data-large_image', 'data-large-image', 'data-full',
      'data-original', 'data-image', 'data-img', 'data-src', 'data-lazy-src', 'src', 'href']) {
      const v = getAttr(el, a).trim();
      if (v === '') continue;
      if (v.startsWith('data:')) continue;
      if (!/\.(png|jpe?g|gif|webp|svg|avif)(\?|$)/i.test(v)
        && !v.toLowerCase().includes('/image')
        && !v.toLowerCase().includes('cdn')
        && !/^https?:\/\//i.test(v)) continue;
      const abs = baseUrl !== '' ? makeAbsoluteUrl(v, baseUrl) : v;
      if (abs !== '') return abs;
    }
    return '';
  };
  const direct = tryNode(n);
  if (direct !== '') return direct;
  if (n.tag === 'img') return '';
  for (const img of findAll(n, (el) => el.tag === 'img')) {
    const u = tryNode(img);
    if (u !== '') return u;
  }
  const style = getAttr(n, 'style').trim();
  if (style !== '') {
    const m = /url\(['"]?([^'")]+)['"]?\)/i.exec(style);
    if (m) {
      const v = m[1].trim();
      if (v !== '' && !v.startsWith('data:')) {
        return baseUrl !== '' ? makeAbsoluteUrl(v, baseUrl) : v;
      }
    }
  }
  return '';
}

/** Port of variationPriceOf(). */
export function variationPriceOf(n) {
  if (!isElement(n)) return 0;
  for (const a of ['data-price', 'data-product-price', 'data-value-price', 'data-amount',
    'data-price-amount', 'data-regular-price', 'data-sale-price', 'data-variation-price', 'data-new-price']) {
    const v = getAttr(n, a).trim();
    if (v === '') continue;
    const num = extractPriceNum(v);
    if (num > 0) return num;
  }
  return 0;
}

/** Port of variationPrices(). */
export function variationPrices(box) {
  const map = {};
  const preds = [
    (el) => el.tag === 'option',
    (el) => el.tag === 'input' && getAttr(el, 'type') === 'radio',
    (el) => el.tag === 'li',
    (el) => el.tag === 'label',
    (el) => el.tag === 'button',
    (el) => el.tag === 'a',
    (el) => getAttr(el, 'data-price') !== '',
  ];
  for (const pred of preds) {
    for (const n of findAll(box, pred)) {
      const price = variationPriceOf(n);
      if (price <= 0) continue;
      const label = variationValueOf(n);
      if (label === '' || variationIsNoise(label)) continue;
      if (!Object.prototype.hasOwnProperty.call(map, label)) map[label] = price;
    }
  }
  const vals = Object.values(map);
  if (!vals.length) return { prices: {}, min: 0, max: 0 };
  return { prices: map, min: Math.min(...vals), max: Math.max(...vals) };
}

/** Port of variationPriceTable(). */
export function variationPriceTable(doc) {
  const out = {};
  for (const f of findAll(doc, (el) => getAttr(el, 'data-product_variations') !== '')) {
    const raw = getAttr(f, 'data-product_variations');
    if (raw === '' || raw === 'false') continue;
    let rows = null;
    try { rows = JSON.parse(htmlUnescape(raw)); } catch { rows = null; }
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const price = extractPriceNum(String(row.display_price ?? row.display_regular_price ?? ''));
      if (price <= 0) continue;
      const attrs = row.attributes ?? {};
      const label = (attrs && typeof attrs === 'object')
        ? Object.values(attrs).map((x) => String(x)).filter(Boolean).join(' / ').trim()
        : '';
      if (label === '') continue;
      out[label] = price;
    }
  }
  return out;
}

/** Port of variationsInside(). */
export function variationsInside(box) {
  const out = [];
  const seen = new Set();
  const push = (v0) => {
    const v = String(v0 ?? '').trim();
    if (variationIsNoise(v)) return;
    const k = v.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push(v);
  };
  const stages = [
    (el) => el.tag === 'option',
    (el) => el.tag === 'input' && (getAttr(el, 'type') === 'radio' || getAttr(el, 'type') === 'checkbox'),
  ];
  for (const pred of stages) {
    for (const n of findAll(box, pred)) push(variationValueOf(n));
  }
  if (out.length) return out;
  const stage2 = [
    (el) => el.tag === 'li',
    (el) => el.tag === 'label',
    (el) => el.tag === 'button',
    (el) => el.tag === 'a',
    (el) => el.tag === 'span' && getAttr(el, 'data-value') !== '',
    (el) => getAttr(el, 'class').includes('swatch'),
    (el) => getAttr(el, 'class').includes('variation'),
    (el) => getAttr(el, 'class').includes('color'),
    (el) => getAttr(el, 'class').includes('colour'),
    (el) => getAttr(el, 'class').includes('attribute'),
    (el) => getAttr(el, 'data-attribute_name') !== '',
    (el) => el.tag === 'img',
  ];
  for (const pred of stage2) {
    for (const n of findAll(box, pred)) push(variationValueOf(n));
    if (out.length > 1) return out;
  }
  if (out.length <= 1) {
    const kids = elementChildren(box).filter((c) => !['script', 'style', 'br'].includes(c.tag));
    if (kids.length > 1) {
      const multi = [];
      for (const c of kids) {
        const v = variationValueOf(c).trim();
        if (v === '' || variationIsNoise(v)) continue;
        multi.push(v);
      }
      if (new Set(multi).size > 1) {
        out.length = 0;
        seen.clear();
        for (const v of multi) push(v);
        if (out.length > 1) return out;
      }
    }
  }
  if (!out.length) push(variationValueOf(box));
  return out;
}

/** Port of variationsImagesInside(). */
export function variationsImagesInside(box, baseUrl = '') {
  const imgs = [];
  const seen = new Set();
  const push = (u0) => {
    const u = String(u0 ?? '').trim();
    if (u === '' || u.startsWith('data:')) return;
    let norm = u.replace(/-\d{2,4}x\d{2,4}(?=\.[a-z]{3,4}(\?|$))/gi, '');
    norm = norm.replace(/[?#].*$/, '');
    if (seen.has(norm)) return;
    seen.add(norm);
    imgs.push(u);
  };
  const candidates = [];
  const preds = [
    (el) => el.tag === 'li',
    (el) => el.tag === 'label',
    (el) => el.tag === 'button',
    (el) => el.tag === 'a',
    (el) => el.tag === 'span',
    (el) => getAttr(el, 'class').includes('swatch'),
    (el) => getAttr(el, 'class').includes('variation'),
    (el) => getAttr(el, 'class').includes('color'),
    (el) => getAttr(el, 'class').includes('colour'),
    (el) => el.tag === 'img',
    (el) => getAttr(el, 'data-image') !== '',
    (el) => getAttr(el, 'data-img') !== '',
  ];
  for (const pred of preds) {
    for (const n of findAll(box, pred)) candidates.push(n);
  }
  if (isElement(box)) {
    for (const c of elementChildren(box)) candidates.push(c);
  }
  candidates.push(box);
  for (const n of candidates) {
    const u = variationImageOf(n, baseUrl);
    if (u !== '') push(u);
  }
  return imgs;
}

/**
 * True when a node sits inside site chrome (header/nav/footer/aside,
 * role=navigation, or a header/nav/menu/sidebar-like container).
 * Variation/gallery selector matches there are navigation noise, not
 * product data — e.g. avandprinter's `ul.list-unstyled` header menu
 * captured as 12 fake variations per product (v10.793 guard).
 */
export function isChromeContextNode(node) {
  let el = node;
  let hops = 0;
  while (isElement(el) && hops++ < 25) {
    const tag = el.tag;
    if (tag === 'header' || tag === 'nav' || tag === 'footer' || tag === 'aside') return true;
    if (getAttr(el, 'role').trim().toLowerCase() === 'navigation') return true;
    const cls = getAttr(el, 'class');
    if (cls && /(?:^|\s)(?:site-?header|header|topbar|menu|main-?menu|nav|navigation|sidebar|footer|site-?footer)(?:\s|[-_]|$)/i.test(cls)) return true;
    el = el.parent;
  }
  return false;
}

/** Port of variationsExtract(). `doc` is the parsed document; ctx may be null. */
export function variationsExtract(doc, ctx, selStr, baseUrl = '') {
  const groups = [];
  const flat = [];
  const seen = new Set();
  const images = [];
  const imgSeen = new Set();
  const runSelectors = (sels) => {
    for (const one0 of sels) {
      const one = String(one0 ?? '').trim();
      if (one === '') continue;
      let boxes;
      if (ctx !== null && ctx !== undefined) boxes = queryInside(ctx, one);
      else {
        boxes = queryAllCss(doc, one, true);
        if (!boxes.length) boxes = queryAllCss(doc, one, false);
      }
      if (!boxes.length) continue;
      for (const b of boxes) {
        // v10.793 pollution guard: a variation selector like
        // ul.list-unstyled also matches header navigation — never
        // treat site chrome as product variations.
        if (isChromeContextNode(b)) continue;
        const vals = variationsInside(b);
        for (const iu of variationsImagesInside(b, baseUrl)) {
          const norm = iu.replace(/[?#].*$/, '');
          if (!imgSeen.has(norm)) { imgSeen.add(norm); images.push(iu); }
        }
        if (!vals.length) continue;
        let name = '';
        if (isElement(b)) {
          for (const a of ['data-name', 'name', 'aria-label', 'data-attribute_name']) {
            const nv = getAttr(b, a).trim();
            if (nv !== '') { name = nv; break; }
          }
        }
        const pr = variationPrices(b);
        const g = { name, values: vals };
        if (Object.keys(pr.prices).length) {
          g.prices = pr.prices;
          g.price_min = pr.min;
          g.price_max = pr.max;
        }
        groups.push(g);
        for (const v of vals) {
          const k = v.toLowerCase();
          if (!seen.has(k)) { seen.add(k); flat.push(v); }
        }
      }
    }
  };
  runSelectors(String(selStr ?? '').split(/[\r\n|]+/));
  const table = variationPriceTable(doc);
  const allPrices = { ...table };
  for (const g of groups) {
    for (const [lbl, pv] of Object.entries(g.prices || {})) {
      if (!Object.prototype.hasOwnProperty.call(allPrices, lbl)) allPrices[lbl] = pv;
    }
  }
  const combinations = [];
  const attrIdToTitle = {};
  for (const sn of findAll(doc, (el) => el.tag === 'select' && getAttr(el, 'name') !== '')) {
    const sName = getAttr(sn, 'name').trim().toLowerCase();
    let sLabel = getAttr(sn, 'data-attribute_name').trim();
    if (sLabel === '') {
      let sib = sn;
      // preceding-sibling::label[1]
      while ((sib = prevElem(sib))) {
        if (sib.tag === 'label') { sLabel = normalizeText(textContent(sib)); break; }
      }
    }
    if (sName !== '' && sLabel !== '') attrIdToTitle[sName] = sLabel;
  }
  for (const f of findAll(doc, (el) => getAttr(el, 'data-product_variations') !== '')) {
    const raw = getAttr(f, 'data-product_variations');
    if (raw === '' || raw === 'false') continue;
    let rows = null;
    try { rows = JSON.parse(htmlUnescape(raw)); } catch { rows = null; }
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const combAttrs = {};
      const attrsObj = (row.attributes && typeof row.attributes === 'object') ? row.attributes : {};
      for (const [ak, av] of Object.entries(attrsObj)) {
        const avStr = normalizeText(String(av ?? ''));
        if (avStr === '') continue;
        const akLow = String(ak).trim().toLowerCase();
        let humanK = attrIdToTitle[akLow] ?? '';
        if (humanK === '') {
          let cleanK = String(ak).replace(/^attribute_(?:pa_)?/i, '');
          try { cleanK = decodeURIComponent(cleanK); } catch { /* keep */ }
          humanK = cleanK;
          if (/^\d+$/.test(humanK) && groups.length === 1 && groups[0].name) {
            humanK = groups[0].name;
          } else if (/^\d+$/.test(humanK)) {
            humanK = 'تنوع';
          }
        }
        combAttrs[humanK] = avStr;
      }
      const dispPrice = Math.round(parseFloat(row.display_price ?? 0) || 0);
      const regPrice = Math.round(parseFloat(row.display_regular_price ?? dispPrice) || 0);
      const inStk = !Object.prototype.hasOwnProperty.call(row, 'is_in_stock') || Boolean(row.is_in_stock);
      if (Object.keys(combAttrs).length) {
        combinations.push({
          attributes: combAttrs,
          price: dispPrice,
          regular_price: regPrice > 0 ? regPrice : dispPrice,
          in_stock: inStk,
          sku: String(row.sku ?? '').trim(),
        });
      }
      let src = '';
      const img = row.image ?? null;
      if (img && typeof img === 'object') src = String(img.full_src ?? img.url ?? img.src ?? '');
      else if (typeof img === 'string') src = img;
      src = src.trim();
      if (src === '') continue;
      const abs = baseUrl !== '' ? makeAbsoluteUrl(src, baseUrl) : src;
      const norm = abs.replace(/[?#].*$/, '');
      if (!imgSeen.has(norm)) { imgSeen.add(norm); images.push(abs); }
    }
  }
  const res = {
    groups,
    values: flat,
    count: flat.length,
    images,
    images_count: images.length,
  };
  if (combinations.length) res.combinations = combinations;
  if (Object.keys(allPrices).length) {
    const pv = Object.values(allPrices);
    res.prices = allPrices;
    res.price_min = Math.min(...pv);
    res.price_max = Math.max(...pv);
    res.price_varies = Math.min(...pv) !== Math.max(...pv);
  }
  return res;
}

function prevElem(el) {
  const p = el?.parent;
  if (!p) return null;
  const idx = p.children.indexOf(el);
  for (let k = idx - 1; k >= 0; k--) {
    if (p.children[k].kind === 'element') return p.children[k];
  }
  return null;
}

// ------------------------------------------------------------ fallback image

/** Port of extractImageFromHtml(). */
export function extractImageFromHtml(html, pageUrl) {
  const source = String(html ?? '');
  if (source === '') return '';
  let base = 'https://';
  try {
    const u = new URL(pageUrl);
    base = `${u.protocol}//${u.host}`;
  } catch { /* keep */ }
  const resolve = (u) => makeAbsoluteUrl(u, pageUrl) || u;
  let m = /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(source);
  if (m) return resolve(htmlUnescape(m[1]));
  m = /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i.exec(source);
  if (m) return resolve(htmlUnescape(m[1]));
  m = /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i.exec(source);
  if (m) return resolve(htmlUnescape(m[1]));
  const imgs = [...source.matchAll(/<img[^>]+>/gi)];
  let bestUrl = '';
  let bestScore = 0;
  for (const im of imgs) {
    const tag = im[0];
    const get = (name) => {
      const mm = new RegExp(`${name}=["']([^"']+)["']`, 'i').exec(tag);
      return mm ? mm[1] : '';
    };
    const src = get('src');
    const cls = get('class');
    const id = get('id');
    const w = parseInt(get('width'), 10) || 0;
    const hgt = parseInt(get('height'), 10) || 0;
    const alt = get('alt');
    if (!src || /^(data:|javascript:|#)/i.test(src)) continue;
    let score = (w > 200 && hgt > 200 ? 10 : 0) + (w * hgt > 50000 ? 5 : 0);
    if (/product|main|big|large|gallery|featured|hero|primary|item|detail/i.test(cls + id)) score += 8;
    if (/product|main|big|large|gallery|featured|hero|primary|item|detail/i.test(alt)) score += 3;
    if (/logo|icon|badge|thumb|avatar|sprite|social|banner|slider/i.test(cls + id)) score -= 10;
    if (score > bestScore) { bestScore = score; bestUrl = src; }
  }
  if (bestUrl && bestScore >= 3) return resolve(bestUrl);
  m = /<img[^>]+src=["']([^"']+)["'][^>]*>/i.exec(source);
  if (m) {
    const u = m[1];
    if (!/^(data:|javascript:|#|[\w]+-icon)/i.test(u) && u.length > 10) return resolve(u);
  }
  return '';
}

// ------------------------------------------------------------ shared detail core

/**
 * Apply a normalized detailSelectors map (field -> CSS selector) plus
 * gallery config to one already-fetched product page, writing fields
 * onto `product` in place.  Mirrors the field handling in
 * ?detail_stream=1 and extractProductDetailInline().
 *
 * Returns { fields, galleryNote }.
 */
export function extractProductDetailFields(doc, productUrl, fetchedUrl, detailSelectors, galleryCfg, product, { forceAll = false, synth = false } = {}) {
  let fields = 0;
  const effectiveUrl = fetchedUrl || productUrl;
  const galCfg = galleryEffectiveCfgForUrl(galleryCfg, String(productUrl ?? ''));
  for (const [field, selStr] of Object.entries(detailSelectors || {})) {
    if (!selStr) continue;
    if (Object.prototype.hasOwnProperty.call(product, field) && product[field] !== '' && product[field] !== undefined && field !== 'price') {
      // detail_stream skips fields already extracted in this pass; the
      // backend inline path always re-extracts. Callers pass a fresh
      // product shell, so this guard only matters for stream reuse.
    }
    if (field === 'variations') {
      const vr = variationsExtract(doc, null, selStr, effectiveUrl);
      if (vr.values && vr.values.length) {
        product.variations = vr.values;
        product.variation_groups = vr.groups;
        product.variations_text = vr.values.join('، ');
        fields++;
        if (vr.prices && Object.keys(vr.prices).length) {
          product.variation_prices = vr.prices;
          product.price_min = vr.price_min;
          product.price_max = vr.price_max;
          product.price_varies = Boolean(vr.price_varies);
        }
        if (vr.combinations && vr.combinations.length) {
          product.variation_combinations = vr.combinations;
        }
      }
      if (vr.images && vr.images.length) {
        product.variation_images = vr.images;
        product.variation_images_count = vr.images.length;
        const main = String(product.image ?? '').trim();
        const all = galleryDedupe([...(main !== '' ? [main] : []), ...vr.images]);
        if (all.length) {
          product.image = all[0];
          product.images = all;
          product.images_count = all.length;
        }
      }
      continue;
    }
    let nodes = queryAllCss(doc, selStr, true);
    if (!nodes.length) nodes = queryAllCss(doc, selStr, false);
    if (!nodes.length && synth) {
      // Snappshop/Digikala synthetic-HTML fallback selectors are part of
      // the marketplace stage; the generic selectors above cover the
      // synthetic shapes produced by this port.
      nodes = [];
    }
    if (!nodes.length) continue;
    const node = nodes[0];
    if (field === 'longDesc' || field === 'shortDesc' || field === 'specs' || field === 'specifications' || field === 'attributes') {
      const value = s4ExtractDetailNodeValue(field, nodes, effectiveUrl);
      if (value !== '') product[field] = value;
    } else if (field === 'price') {
      const pv = extractPrice(textContent(node));
      if (pv !== '') product[field] = pv;
    } else if (field === 'image') {
      const imgVal = galleryImgFromNode(node, effectiveUrl);
      if (imgVal) {
        product[field] = imgVal;
      } else {
        const tc = textContent(node);
        if (tc && /https?:\/\//i.test(tc)) product[field] = makeAbsoluteUrl(tc.trim(), effectiveUrl);
      }
    } else {
      let value = s4ExtractDetailNodeValue(field, nodes, effectiveUrl);
      if (value === '') value = normalizeText(textContent(node));
      product[field] = value;
    }
    if (product[field] !== undefined && product[field] !== '') fields++;
  }

  if (synth && !product.specs) {
    const tbl = findFirst(doc, (el) => el.tag === 'table' && getAttr(el, 'class').includes('shop_attributes'));
    if (tbl) {
      const v = s4ExtractDetailNodeValue('specs', [tbl], effectiveUrl);
      if (v !== '') product.specs = v;
    }
  }
  if (product.weight && s4ParseWeightGrams(product.weight) <= 0) {
    product.weight = '';
  }
  if (!product.weight && product.specs) {
    const spWt = s4ExtractWeightsFromSpecs(product.specs);
    if (spWt.raw && (spWt.net_g > 0 || spWt.pkg_g > 0)) {
      product.weight = String(spWt.raw);
      if (spWt.pkg_g > 0) product.package_weight = `${spWt.pkg_g} گرم`;
    }
  }
  if (!product.weight) {
    const domWt = s4AutoExtractWeightFromDetailDom(doc, '');
    if (domWt.weight) product.weight = String(domWt.weight);
    if (domWt.package_weight && !product.package_weight) product.package_weight = String(domWt.package_weight);
  }
  if (!product.image) {
    const extra = extractImageFromHtml(innerHtml(doc), effectiveUrl);
    if (extra) product.image = extra;
  }
  let galleryNote = '';
  if (galCfg.enabled) {
    const gal = galleryExtract(doc, null, effectiveUrl, galCfg);
    if (gal.images && gal.images.length) {
      galleryApplyToProduct(product, gal.images, forceAll);
    }
    galleryNote = String(gal.note ?? '');
  }
  return { fields, galleryNote };
}

export { cpSlice, parseHtml, queryAllCss };
