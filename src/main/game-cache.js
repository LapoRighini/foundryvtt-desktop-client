'use strict';

// Local installation of a server's game files.
//
// Every request of a game window goes through this module (session.protocol
// .handle). Static files of the Foundry server (core code, systems, modules,
// maps, tokens, music...) are stored on disk the first time and then served
// locally, so the server is left with world data and real-time sync:
//
//   - media (images, audio, video, fonts, 3D models) are served from disk at
//     once and checked again in the background at most once a day;
//   - code (JavaScript, CSS, templates, JSON) is checked once per app session
//     with a conditional request (ETag / Last-Modified), so an updated system
//     or module is never stale; if the server can't be reached the local copy
//     is used;
//   - pages, the API, socket.io, uploads and anything with cookies always go
//     to the server untouched.

const { net } = require('electron');
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const crypto = require('node:crypto');
const { PassThrough, Readable } = require('node:stream');
const { siteOf } = require('./net-utils');

const DAY = 24 * 60 * 60 * 1000;
const MAX_FILE = 1024 ** 3; // never keep single files above 1 GiB
const DYNAMIC = /^\/(api|socket\.io|join|game|setup|auth|players|license|eula|stream|update|upload|logout|reset)(\/|$)/i;
const MEDIA_EXT = /\.(png|jpe?g|webp|avif|gif|svg|bmp|ico|ogg|oga|mp3|m4a|aac|flac|wav|opus|webm|mp4|m4v|mov|ogv|woff2?|ttf|otf|eot|glb|gltf|bin)$/i;
const TEMPLATE_EXT = /\.(html?|hbs|handlebars)$/i;
const NAV_DEST = new Set(['document', 'iframe', 'frame', 'embed', 'object']);
// Headers the network stack sets itself (or that Electron refuses).
const SKIP_REQUEST_HEADERS = new Set([
  'host', 'connection', 'content-length', 'cookie', 'cookie2', 'accept-encoding',
  'transfer-encoding', 'keep-alive', 'upgrade', 'te', 'trailer', 'expect', 'proxy-connection'
]);
const CONDITIONAL = new Set(['if-none-match', 'if-modified-since', 'if-match', 'if-unmodified-since', 'if-range']);

function first(value) {
  return Array.isArray(value) ? value[0] : value;
}

function toHeaders(raw, { dropEncoding = false } = {}) {
  const h = new Headers();
  for (const [k, v] of Object.entries(raw || {})) {
    const key = k.toLowerCase();
    if (key === 'set-cookie') continue; // stored by the session already
    if (dropEncoding && (key === 'content-encoding' || key === 'content-length')) continue;
    for (const x of [].concat(v)) {
      try { h.append(k, String(x)); } catch { /* invalid header value */ }
    }
  }
  return h;
}

function pageOf(req) {
  let page;
  try { page = new URL(req.referrer); } catch { return null; }
  return page.protocol === 'http:' || page.protocol === 'https:' ? page : null;
}

const isRead = (method) => method === 'GET' || method === 'HEAD';

/**
 * Origin and Referer as Chromium would send them. Intercepted requests carry
 * the page in `referrer` but lose both headers, and servers such as Foundry 14
 * refuse a POST to /join without a same-origin Origin (400 Bad Request).
 * `ownOrigin` is the game server: a write request to it whose referrer was
 * stripped by the page's policy is still same-origin, and still sends Origin.
 */
function sourceHeaders(req, ownOrigin) {
  let target;
  try { target = new URL(req.url); } catch { return {}; }
  const page = pageOf(req);
  if (!page) {
    return !isRead(req.method) && ownOrigin && target.origin === ownOrigin ? { origin: ownOrigin } : {};
  }
  const sameOrigin = page.origin === target.origin;
  const out = {};
  // Browsers send Origin on every non-GET/HEAD request and on cross-origin requests.
  if (!isRead(req.method) || !sameOrigin) out.origin = page.origin;
  // Default policy strict-origin-when-cross-origin.
  if (sameOrigin) out.referer = page.href.split('#')[0];
  else if (!(page.protocol === 'https:' && target.protocol === 'http:')) out.referer = `${page.origin}/`;
  return out;
}

const FONT_EXT = /\.(woff2?|ttf|otf|eot)$/i;
const SCRIPT_EXT = /\.(m?js)$/i;

/**
 * Sec-Fetch-Site / Mode / Dest / User as Chromium would send them. Requests
 * made through net.request always say "no-cors, empty", and a page-less
 * request says site "none": a POST that claims to be a no-cors fetch from
 * nowhere is exactly what servers with CSRF protection turn away. Electron
 * hands the handler no mode or destination, so they are inferred from what
 * the page really sent (Accept, Upgrade-Insecure-Requests, method, extension).
 */
function fetchMetadata(req, ownOrigin) {
  let target;
  try { target = new URL(req.url); } catch { return {}; }
  const accept = String(req.headers.get('accept') || '').toLowerCase();
  const navigation = req.headers.get('upgrade-insecure-requests') === '1' && /^(text\/html|application\/xhtml)/.test(accept);
  const page = pageOf(req);

  let site;
  if (page) {
    if (page.origin === target.origin) site = 'same-origin';
    else if (siteOf(page.hostname) === siteOf(target.hostname) && page.protocol === target.protocol) site = 'same-site';
    else site = 'cross-site';
  } else if (navigation) {
    site = 'none';
  } else {
    site = !ownOrigin || target.origin === ownOrigin ? 'same-origin' : 'cross-site';
  }

  if (navigation) {
    const out = { 'Sec-Fetch-Site': site, 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' };
    if (!page || !isRead(req.method)) out['Sec-Fetch-User'] = '?1';
    return out;
  }
  let mode = 'cors';
  let dest = 'empty';
  if (isRead(req.method)) {
    if (accept.startsWith('text/css')) { mode = 'no-cors'; dest = 'style'; }
    else if (accept.startsWith('image/')) { mode = 'no-cors'; dest = 'image'; }
    else if (FONT_EXT.test(target.pathname)) dest = 'font';
    else if (SCRIPT_EXT.test(target.pathname)) dest = 'script';
  }
  // Claiming "cors" makes the network stack enforce CORS on the response. That
  // is right for the game's own server, but it would block images, scripts
  // and fetches from other hosts, which this handler has always let through.
  if (site !== 'same-origin') mode = 'no-cors';
  return { 'Sec-Fetch-Site': site, 'Sec-Fetch-Mode': mode, 'Sec-Fetch-Dest': dest };
}

/**
 * Low-level request through the session's network stack, bypassing our own
 * handler. Redirects are returned, not followed, so the page sees them.
 */
function rawRequest(ses, { method = 'GET', url, headers = [], body = null, origin, referer, meta }) {
  // A request that says "cors" needs an initiator; for a same-origin one that
  // is the server itself (and no Origin header is added to a GET).
  if (!origin && meta?.['Sec-Fetch-Mode'] === 'cors') origin = new URL(url).origin;
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (fn, value) => { if (!settled) { settled = true; fn(value); } };
    const req = net.request({
      method,
      url,
      session: ses,
      redirect: 'manual',
      credentials: 'include',
      bypassCustomProtocolHandlers: true,
      ...(origin ? { origin } : {})
    });
    for (const [k, v] of headers) {
      const key = k.toLowerCase();
      if (SKIP_REQUEST_HEADERS.has(key) || key === 'origin' || key === 'referer') continue;
      try { req.setHeader(k, v); } catch { /* forbidden header */ }
    }
    if (referer) {
      try { req.setHeader('Referer', referer); } catch { /* not allowed by this Electron */ }
    }
    for (const [k, v] of Object.entries(meta || {})) {
      try { req.setHeader(k, v); } catch { /* not allowed by this Electron */ }
    }
    // The network stack adds Origin itself for fetch/XHR but not once the
    // request says it is a navigation (a form POST), so state it for writes.
    if (origin && method !== 'GET' && method !== 'HEAD') {
      try { req.setHeader('Origin', origin); } catch { /* not allowed by this Electron */ }
    }
    req.on('redirect', (status, _method, redirectUrl, responseHeaders) => {
      req.abort();
      done(resolve, { redirect: true, status, redirectUrl, headers: responseHeaders || {} });
    });
    req.on('response', (res) => done(resolve, { redirect: false, status: res.statusCode, statusText: res.statusMessage, headers: res.headers || {}, res }));
    req.on('error', (err) => done(reject, err));
    req.on('abort', () => done(reject, new Error('aborted')));
    if (body && body.length) req.write(body);
    req.end();
  });
}

function toResponse(result, method) {
  if (result.redirect) {
    const h = toHeaders(result.headers);
    h.set('location', result.redirectUrl);
    return new Response(null, { status: result.status, headers: h });
  }
  // Chromium has already decoded gzip/brotli bodies.
  const decoded = Boolean(first(result.headers['content-encoding']));
  const noBody = method === 'HEAD' || [101, 204, 205, 304].includes(result.status);
  if (noBody) result.res?.resume?.();
  return new Response(noBody ? null : Readable.toWeb(result.res), {
    status: result.status,
    statusText: result.statusText || '',
    headers: toHeaders(result.headers, { dropEncoding: decoded })
  });
}

// Failed write requests (a login that answers 400, say) are reported with what
// was sent and what the server said, so the cause can be read instead of guessed.
let reporter = null;

function setReporter(fn) {
  reporter = typeof fn === 'function' ? fn : null;
}

const REPORT_HEADERS = ['origin', 'referer', 'content-type', 'accept', 'sec-fetch-site', 'sec-fetch-mode', 'sec-fetch-dest', 'sec-fetch-user'];
const REPLY_HEADERS = ['content-type', 'server', 'via', 'cf-ray', 'www-authenticate', 'x-powered-by'];
const MAX_REPORTED_BODY = 1000;

/**
 * Plain description of a failed request: the headers that reached the network
 * stack, the shape of the body (never its values) and the server's answer.
 */
function describeFailure(req, sent, body, result, replyBody) {
  const u = new URL(req.url);
  let bodyKeys = null;
  if (/json/i.test(sent['content-type'] || '')) {
    try {
      const parsed = JSON.parse(body.toString('utf8'));
      if (parsed && typeof parsed === 'object') bodyKeys = Object.keys(parsed);
    } catch { /* not JSON */ }
  }
  const pick = (get, names) => Object.fromEntries(names.map((n) => [n, get(n)]).filter(([, v]) => v));
  return {
    time: new Date().toISOString(),
    method: req.method,
    url: `${u.origin}${u.pathname}`,
    status: result.status,
    statusText: result.statusText || '',
    sent: { ...pick((n) => sent[n], REPORT_HEADERS), bodyBytes: body.length, bodyKeys },
    reply: {
      ...pick((n) => first(result.headers[n]), REPLY_HEADERS),
      body: replyBody.toString('utf8').replace(/\s+/g, ' ').trim().slice(0, MAX_REPORTED_BODY)
    }
  };
}

/** Forwards a request to the network unchanged (cookies, redirects, body). */
async function passthrough(ses, req, ownOrigin) {
  let body = null;
  if (!isRead(req.method) && req.body) {
    body = Buffer.from(await req.arrayBuffer());
  }
  const extra = { ...sourceHeaders(req, ownOrigin), meta: fetchMetadata(req, ownOrigin) };
  const result = await rawRequest(ses, { method: req.method, url: req.url, headers: [...req.headers], body, ...extra });

  if (reporter && !isRead(req.method) && !result.redirect && result.status >= 400) {
    const chunks = [];
    let size = 0;
    for await (const chunk of result.res) {
      chunks.push(chunk);
      size += chunk.length;
      if (size > 1024 * 1024) break; // an error page is never this large
    }
    const reply = Buffer.concat(chunks);
    try {
      const sent = Object.fromEntries([...req.headers].map(([k, v]) => [k.toLowerCase(), v]));
      if (extra.origin) sent.origin = extra.origin;
      if (extra.referer) sent.referer = extra.referer;
      for (const [k, v] of Object.entries(extra.meta)) sent[k.toLowerCase()] = v;
      reporter(describeFailure(req, sent, body || Buffer.alloc(0), result, reply), ses);
    } catch { /* diagnostics must never break the request */ }
    const decoded = Boolean(first(result.headers['content-encoding']));
    return new Response(reply, {
      status: result.status,
      statusText: result.statusText || '',
      headers: toHeaders(result.headers, { dropEncoding: decoded })
    });
  }
  return toResponse(result, req.method);
}

function kindOf(contentType, pathname) {
  const ct = String(contentType || '').split(';')[0].trim().toLowerCase();
  if (/^(image|audio|video|font)\//.test(ct) || ct.startsWith('model/')) return 'media';
  if (/^application\/(x-)?font|vnd\.ms-fontobject/.test(ct)) return 'media';
  if (ct === 'application/octet-stream' && MEDIA_EXT.test(pathname)) return 'media';
  if (/(java|ecma)script|^text\/css$|^application\/wasm$|^application\/json$|^application\/manifest\+json$/.test(ct)) return 'code';
  if ((ct === 'text/html' || ct === 'text/x-handlebars-template' || ct === 'text/plain') && TEMPLATE_EXT.test(pathname)) return 'code';
  return null;
}

function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || '').trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start;
  let end;
  if (m[1] === '') { start = Math.max(0, size - Number(m[2])); end = size - 1; } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start > end || start >= size) return 'invalid';
  return { start, end };
}

class GameCache {
  constructor({ dir, baseUrl, session }) {
    this.dir = dir;
    this.ses = session;
    this.setBase(baseUrl);
    this.files = path.join(dir, 'files');
    this.indexFile = path.join(dir, 'index.json');
    this.index = new Map();
    this.checkedThisRun = new Set();
    this.pending = new Map(); // url -> Promise (dedupe concurrent stores)
    this.saveTimer = null;
    try {
      const raw = JSON.parse(fs.readFileSync(this.indexFile, 'utf8'));
      for (const e of raw.entries || []) if (e && e.url && e.file) this.index.set(e.url, e);
    } catch { /* first run */ }
  }

  setBase(baseUrl) {
    const u = new URL(baseUrl);
    this.origin = u.origin;
    this.basePath = u.pathname.replace(/\/+$/, '');
  }

  // ------------------------------------------------------------- bookkeeping

  saveSoon() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveNow(), 1000);
  }

  saveNow() {
    clearTimeout(this.saveTimer);
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const tmp = `${this.indexFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, entries: [...this.index.values()] }));
      fs.renameSync(tmp, this.indexFile);
    } catch { /* disk full or similar: the cache is best effort */ }
  }

  stats() {
    let bytes = 0;
    let media = 0;
    let code = 0;
    for (const e of this.index.values()) {
      bytes += e.size || 0;
      if (e.kind === 'media') media += 1; else code += 1;
    }
    return { files: this.index.size, media, code, bytes };
  }

  has(url) {
    return this.index.has(url);
  }

  async clear() {
    this.index.clear();
    this.checkedThisRun.clear();
    clearTimeout(this.saveTimer);
    await fsp.rm(this.dir, { recursive: true, force: true });
  }

  fileFor(url) {
    return path.join(this.files, crypto.createHash('sha256').update(url).digest('hex'));
  }

  relativePath(url) {
    const u = new URL(url);
    let p = decodeURIComponent(u.pathname);
    if (this.basePath && p.startsWith(this.basePath)) p = p.slice(this.basePath.length) || '/';
    return p;
  }

  eligible(req) {
    if (req.method !== 'GET') return false;
    let u;
    try { u = new URL(req.url); } catch { return false; }
    if (u.origin !== this.origin) return false;
    if (req.headers.get('authorization')) return false;
    const dest = (req.headers.get('sec-fetch-dest') || '').toLowerCase();
    if (NAV_DEST.has(dest)) return false;
    const rel = this.relativePath(req.url);
    if (rel === '/' || DYNAMIC.test(rel)) return false;
    return true;
  }

  // ------------------------------------------------------------- storing

  /** Streams a 200 response to disk; resolves to the index entry or null. */
  store(url, result, kind) {
    const len = Number(first(result.headers['content-length']));
    if (Number.isFinite(len) && len > MAX_FILE) return null;
    const file = this.fileFor(url);
    const tmp = `${file}.${process.pid}.${Date.now()}.part`;
    fs.mkdirSync(this.files, { recursive: true });
    const out = fs.createWriteStream(tmp);
    let size = 0;
    let failed = false;
    const promise = new Promise((resolve) => {
      const fail = () => {
        if (failed) return;
        failed = true;
        out.destroy();
        fsp.rm(tmp, { force: true }).finally(() => resolve(null));
      };
      result.res.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_FILE) fail();
      });
      result.res.on('error', fail);
      result.res.on('aborted', fail);
      out.on('error', fail);
      out.on('finish', async () => {
        if (failed) return;
        // A connection closed half-way must not leave a truncated file behind.
        const encoded = Boolean(first(result.headers['content-encoding']));
        if (!encoded && Number.isFinite(len) && size !== len) { fail(); return; }
        try {
          await fsp.rename(tmp, file);
          const entry = {
            url,
            file: path.basename(file),
            kind,
            type: first(result.headers['content-type']) || 'application/octet-stream',
            size,
            etag: first(result.headers.etag) || null,
            lastModified: first(result.headers['last-modified']) || null,
            storedAt: Date.now(),
            checkedAt: Date.now()
          };
          this.index.set(url, entry);
          this.checkedThisRun.add(url);
          this.saveSoon();
          resolve(entry);
        } catch {
          fail();
        }
      });
    });
    result.res.pipe(out);
    return promise;
  }

  cacheable(result, url) {
    if (result.redirect || result.status !== 200) return null;
    if (result.headers['set-cookie']) return null;
    const cc = String(first(result.headers['cache-control']) || '').toLowerCase();
    if (cc.includes('private')) return null;
    return kindOf(first(result.headers['content-type']), this.relativePath(url));
  }

  // ------------------------------------------------------------- serving

  async serveLocal(entry, req) {
    const file = path.join(this.files, entry.file);
    let stat;
    try { stat = await fsp.stat(file); } catch {
      this.index.delete(entry.url);
      this.saveSoon();
      return null;
    }
    const headers = new Headers({
      'content-type': entry.type,
      'accept-ranges': 'bytes',
      'x-fvtt-local': '1'
    });
    if (entry.etag) headers.set('etag', entry.etag);
    if (entry.lastModified) headers.set('last-modified', entry.lastModified);

    const range = req.headers.get('range') ? parseRange(req.headers.get('range'), stat.size) : null;
    if (range === 'invalid') {
      headers.set('content-range', `bytes */${stat.size}`);
      return new Response(null, { status: 416, headers });
    }
    if (range) {
      headers.set('content-range', `bytes ${range.start}-${range.end}/${stat.size}`);
      headers.set('content-length', String(range.end - range.start + 1));
      const stream = fs.createReadStream(file, { start: range.start, end: range.end });
      return new Response(Readable.toWeb(stream), { status: 206, headers });
    }
    headers.set('content-length', String(stat.size));
    return new Response(Readable.toWeb(fs.createReadStream(file)), { status: 200, headers });
  }

  /** Conditional request: 'same' | 'updated' | 'gone' | 'offline'. */
  async revalidate(entry) {
    const headers = [];
    if (entry.etag) headers.push(['If-None-Match', entry.etag]);
    if (entry.lastModified) headers.push(['If-Modified-Since', entry.lastModified]);
    let result;
    try {
      result = await rawRequest(this.ses, { url: entry.url, headers });
    } catch {
      return 'offline';
    }
    if (result.status === 304) {
      result.res?.resume?.();
      entry.checkedAt = Date.now();
      this.saveSoon();
      return 'same';
    }
    const kind = this.cacheable(result, entry.url);
    if (kind) {
      const stored = await this.store(entry.url, result, kind);
      return stored ? 'updated' : 'same';
    }
    result.res?.resume?.();
    if (result.redirect || result.status === 404 || result.status === 410) {
      this.index.delete(entry.url);
      this.saveSoon();
      return 'gone';
    }
    return 'same';
  }

  async handle(req) {
    if (!this.eligible(req)) return passthrough(this.ses, req, this.origin);

    const entry = this.index.get(req.url);
    if (entry) {
      if (entry.kind === 'media') {
        if (Date.now() - (entry.checkedAt || 0) > DAY && !this.pending.has(entry.url)) {
          const p = this.revalidate(entry).finally(() => this.pending.delete(entry.url));
          this.pending.set(entry.url, p);
        }
        const local = await this.serveLocal(entry, req);
        if (local) return local;
      } else {
        let outcome = 'same';
        if (!this.checkedThisRun.has(req.url)) {
          let p = this.pending.get(req.url);
          if (!p) {
            p = this.revalidate(entry).finally(() => this.pending.delete(req.url));
            this.pending.set(req.url, p);
          }
          outcome = await p;
          if (outcome !== 'offline') this.checkedThisRun.add(req.url);
        }
        const current = this.index.get(req.url);
        if (outcome !== 'gone' && current) {
          const local = await this.serveLocal(current, req);
          if (local) return local;
        }
      }
    }

    // Partial requests for files we don't have yet: let the server answer.
    if (req.headers.get('range')) return passthrough(this.ses, req, this.origin);

    const headers = [...req.headers].filter(([k]) => !CONDITIONAL.has(k.toLowerCase()));
    const result = await rawRequest(this.ses, { url: req.url, headers, ...sourceHeaders(req, this.origin), meta: fetchMetadata(req, this.origin) });
    const kind = this.cacheable(result, req.url);
    if (!kind) return toResponse(result, 'GET');

    // Send the body to the page and to disk at the same time.
    const toPage = new PassThrough();
    result.res.pipe(toPage);
    const decoded = Boolean(first(result.headers['content-encoding']));
    this.store(req.url, result, kind);
    return new Response(Readable.toWeb(toPage), {
      status: 200,
      headers: toHeaders(result.headers, { dropEncoding: decoded })
    });
  }

  // ------------------------------------------------------------- prefetch

  /**
   * Downloads the given same-origin URLs that are not installed yet.
   * onProgress({done, total, stored, bytes}) is called as files complete.
   */
  async prefetch(urls, { onProgress, isCancelled, concurrency = 4 } = {}) {
    const queue = [...new Set(urls)].filter((u) => {
      try { return new URL(u).origin === this.origin && !this.index.has(u); } catch { return false; }
    });
    const total = queue.length;
    let done = 0;
    let stored = 0;
    let bytes = 0;
    const worker = async () => {
      while (queue.length && !isCancelled?.()) {
        const url = queue.shift();
        try {
          const result = await rawRequest(this.ses, { url, headers: [['Accept', '*/*']] });
          const kind = this.cacheable(result, url);
          if (kind) {
            const entry = await this.store(url, result, kind);
            if (entry) { stored += 1; bytes += entry.size; }
          } else {
            result.res?.resume?.();
          }
        } catch { /* skip unreachable files */ }
        done += 1;
        onProgress?.({ done, total, stored, bytes });
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(total, 1)) }, worker));
    this.saveNow();
    return { total, stored, bytes };
  }
}

module.exports = { GameCache, passthrough, kindOf, parseRange, sourceHeaders, fetchMetadata, describeFailure, setReporter };
