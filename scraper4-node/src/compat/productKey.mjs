// Stable product identity — port of scraper4.php productKey()
// (via pythonanywhere/scraper4_port/compat/product_key.py, kept behaviour-identical).
import { createHash } from 'node:crypto';

/** Mirrors PHP empty(): null, false, 0, 0.0, '', '0', [], {}. */
export function phpEmpty(value) {
  return (
    value === null ||
    value === undefined ||
    value === false ||
    value === 0 ||
    value === '' ||
    value === '0' ||
    (Array.isArray(value) && value.length === 0) ||
    (typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0)
  );
}

export function md5hex(text) {
  return createHash('md5').update(String(text), 'utf8').digest('hex');
}

export function productKey(product) {
  const p = product && typeof product === 'object' ? product : {};
  const linkValue = p.link ?? '';
  let source;
  if (!phpEmpty(linkValue)) {
    const url = String(linkValue).replace(/[?#].*$/, '').replace(/\/+$/, '');
    source = 'url:' + url;
  } else {
    const title = (p.title == null ? '' : String(p.title))
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
    const price = p.price == null ? '' : String(p.price);
    source = 'title:' + title + '|' + price;
  }
  return md5hex(source);
}
