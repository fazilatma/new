// Minimal request-body parsing for the legacy-compatible handlers:
// application/x-www-form-urlencoded, multipart/form-data (text fields
// plus raw file buffers) and JSON.  No third-party dependencies.

export const DEFAULT_BODY_LIMIT = 25 * 1024 * 1024;

export class BodyTooLargeError extends Error {
  constructor(limit) {
    super(`request body exceeds ${limit} bytes`);
    this.statusCode = 413;
  }
}

export async function readBody(req, limit = DEFAULT_BODY_LIMIT) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new BodyTooLargeError(limit);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function parseUrlEncoded(text) {
  const fields = {};
  const params = new URLSearchParams(text);
  for (const [key, value] of params.entries()) {
    if (key.endsWith('[]')) {
      const name = key.slice(0, -2);
      if (!Array.isArray(fields[name])) fields[name] = [];
      fields[name].push(value);
    } else {
      fields[key] = value;
    }
  }
  return fields;
}

function parseMultipart(buffer, boundary) {
  const fields = {};
  const files = {};
  const delimiter = Buffer.from(`--${boundary}`, 'latin1');
  const positions = [];
  let from = 0;
  for (;;) {
    const idx = buffer.indexOf(delimiter, from);
    if (idx === -1) break;
    positions.push(idx);
    from = idx + delimiter.length;
  }
  for (let i = 0; i + 1 < positions.length; i++) {
    let start = positions[i] + delimiter.length;
    // skip optional trailing "--" of the closing delimiter / CRLF
    if (buffer[start] === 0x2d && buffer[start + 1] === 0x2d) continue;
    if (buffer[start] === 0x0d && buffer[start + 1] === 0x0a) start += 2;
    else if (buffer[start] === 0x0a) start += 1;
    const headerEnd = buffer.indexOf('\r\n\r\n', start);
    if (headerEnd === -1) continue;
    const headerText = buffer.subarray(start, headerEnd).toString('latin1');
    let contentEnd = positions[i + 1];
    // content ends before the CRLF preceding the next delimiter
    if (buffer[contentEnd - 2] === 0x0d && buffer[contentEnd - 1] === 0x0a) contentEnd -= 2;
    else if (buffer[contentEnd - 1] === 0x0a) contentEnd -= 1;
    const content = Buffer.from(buffer.subarray(headerEnd + 4, contentEnd));
    const disposition = /content-disposition:\s*([^\r\n]+)/i.exec(headerText)?.[1] || '';
    const name = /name="([^"]*)"/.exec(disposition)?.[1];
    if (!name) continue;
    const filename = /filename="([^"]*)"/.exec(disposition)?.[1];
    const contentType = /content-type:\s*([^\r\n]+)/i.exec(headerText)?.[1]?.trim();
    if (filename !== undefined) {
      files[name] = { filename, contentType: contentType || '', data: content, size: content.length };
    } else {
      fields[name] = content.toString('utf8');
    }
  }
  return { fields, files };
}

/**
 * Parse an already-buffered body into { fields, files, json }.
 * `fields` mirrors PHP's $_POST for the handlers ported so far.
 * Exported separately so the server can buffer a POST once, inspect
 * its `action`, and still replay the exact raw bytes to the legacy
 * PHP origin when an endpoint has not been migrated yet.
 */
export function parseBodyBuffer(buffer, contentType = '') {
  if (!buffer || buffer.length === 0) return { fields: {}, files: {}, json: null };

  if (contentType.startsWith('application/x-www-form-urlencoded')) {
    return { fields: parseUrlEncoded(buffer.toString('utf8')), files: {}, json: null };
  }
  if (contentType.startsWith('multipart/form-data')) {
    const boundary = /boundary=(?:"([^"]+)"|([^;]+))/.exec(contentType);
    const value = boundary?.[1] || boundary?.[2];
    if (!value) return { fields: {}, files: {}, json: null };
    const { fields, files } = parseMultipart(buffer, value.trim());
    return { fields, files, json: null };
  }
  if (contentType.startsWith('application/json')) {
    let json = null;
    try {
      json = JSON.parse(buffer.toString('utf8'));
    } catch {
      json = null;
    }
    const fields = json && typeof json === 'object' && !Array.isArray(json) ? { ...json } : {};
    return { fields, files: {}, json };
  }
  // Unknown/no content type: try urlencoded, which is what the legacy UI
  // uses for its simple POSTs.
  return { fields: parseUrlEncoded(buffer.toString('utf8')), files: {}, json: null };
}

/** Parse a request body into { fields, files, json }. */
export async function parseRequestBody(req, { limit = DEFAULT_BODY_LIMIT } = {}) {
  if (req.method === 'GET' || req.method === 'HEAD') {
    return { fields: {}, files: {}, json: null };
  }
  const buffer = await readBody(req, limit);
  return parseBodyBuffer(buffer, String(req.headers['content-type'] || ''));
}
