// Shared gzip response compression (best-speed level). The admin UI HTML
// is ~3.4MB uncompressed and JSON payloads (Torob feed, profile lists)
// can be megabytes on large catalogs; compressing text responses cuts
// transfer size by ~80-90% at modest CPU cost. Binary payloads (images,
// fonts, woff2) are never touched: only text-ish content types, only
// when the client advertises gzip, only above a small threshold.

import { gzipSync, constants as zlibConstants } from 'node:zlib';

const MIN_BYTES = 1024;
const COMPRESSIBLE = /text\/|application\/(json|xml|javascript|x-javascript|ecmascript)|\+json|\+xml|image\/svg\+xml/i;

export function acceptsGzip(req) {
  const ae = String(req?.headers?.['accept-encoding'] || '');
  if (!ae) return false;
  return /(^|,)\s*gzip\b/i.test(ae) || /(^|,)\s*\*/.test(ae);
}

/**
 * Mutates `headers` (a fresh object owned by the caller) when the body
 * is compressed: sets Content-Encoding, drops Content-Length, adds
 * Vary. Returns the body to pass to res.end() (Buffer when gzipped,
 * the original value otherwise).
 */
export function applyCompression(res, headers, body) {
  try {
    const req = res?.req;
    if (!req || !acceptsGzip(req)) return body;
    if (headers['Content-Encoding'] || headers['content-encoding']) return body;
    const ct = String(headers['Content-Type'] || headers['content-type'] || '');
    if (!COMPRESSIBLE.test(ct)) return body;
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body ?? ''), 'utf8');
    if (buf.length < MIN_BYTES) return body;
    const gz = gzipSync(buf, { level: zlibConstants.Z_BEST_SPEED });
    if (gz.length >= buf.length) return body;
    headers['Content-Encoding'] = 'gzip';
    delete headers['Content-Length'];
    delete headers['content-length'];
    const vary = headers.Vary || headers.vary;
    headers.Vary = vary ? `${vary}, Accept-Encoding` : 'Accept-Encoding';
    return gz;
  } catch {
    return body;
  }
}
