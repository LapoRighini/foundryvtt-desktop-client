'use strict';

// Quick sanity checks that run in plain Node (no Electron needed):
// syntax of every source file plus a few unit tests of pure helpers.

const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : [];
  });
}

for (const file of walk(path.join(root, 'src'))) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
}
console.log('syntax ok');

const store = require('../src/main/store');
const cases = {
  'foundry.example.com': 'http://foundry.example.com',
  'https://foundry.example.com/': 'https://foundry.example.com',
  'https://foundry.example.com/join': 'https://foundry.example.com',
  'https://foundry.example.com/game?x=1#y': 'https://foundry.example.com',
  'http://192.168.1.10:30000/join': 'http://192.168.1.10:30000',
  'https://example.com/foundry/': 'https://example.com/foundry',
  'https://example.com/foundry/setup': 'https://example.com/foundry',
  'https://abc.forge-vtt.com': 'https://abc.forge-vtt.com'
};
for (const [input, expected] of Object.entries(cases)) {
  assert.equal(store.normalizeUrl(input), expected, input);
}
for (const bad of ['', 'ftp://x.y', 'javascript:alert(1)', 'file:///etc/passwd']) {
  assert.throws(() => store.normalizeUrl(bad), /invalidUrl/, bad);
}
console.log('normalizeUrl ok');

const net = require('../src/main/net-utils');
assert.equal(net.siteOf('game.forge-vtt.com'), 'forge-vtt.com');
assert.equal(net.siteOf('foundry.example.co.uk'), 'example.co.uk');
assert.equal(net.siteOf('localhost'), 'localhost');
assert.equal(net.siteOf('192.168.1.10'), '192.168.1.10');
assert.ok(net.sameSite('https://a.forge-vtt.com/game', 'https://forge-vtt.com/'));
assert.ok(!net.sameSite('https://evil.com', 'https://foundry.example.com'));
assert.ok(!net.sameSite('http://192.168.1.11:30000', 'http://192.168.1.10:30000'));
assert.equal(
  net.stripUserAgent('Mozilla/5.0 (X11) AppleWebKit/537.36 (KHTML, like Gecko) FVTT Desktop Client/1.0.0 Chrome/140.0.0.0 Electron/45.7.0 Safari/537.36', 'FVTT Desktop Client'),
  'Mozilla/5.0 (X11) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
);
assert.equal(
  net.stripUserAgent('Mozilla/5.0 (X11) AppleWebKit/537.36 (KHTML, like Gecko) FVTTDesktopClient/1.0.0 Chrome/156.0.0.0 Safari/537.36', 'FVTT Desktop Client'),
  'Mozilla/5.0 (X11) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36'
);
console.log('net-utils ok');

const i18n = require('../src/main/i18n');
const it = Object.keys(require('../src/main/i18n').dictionary());
i18n.setLocale('it');
const missing = it.filter((k) => i18n.t(k) === k);
assert.deepEqual(missing, [], `missing strings: ${missing.join(', ')}`);
// Every language has every key, with the same {placeholders}.
const en = (() => { i18n.setLocale('en'); return require('../src/main/i18n').dictionary(); })();
const es = require('../src/main/i18n-es');
const holes = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
for (const k of Object.keys(en)) {
  assert.ok(k in es, `es missing ${k}`);
  assert.equal(holes(es[k]), holes(en[k]), `es placeholders differ in ${k}`);
}
i18n.setLocale('auto', 'es-ES');
assert.equal(i18n.getLocale(), 'es');
assert.equal(i18n.t('play'), 'Jugar');
console.log('i18n ok');

const cache = require('../src/main/game-cache');
assert.equal(cache.kindOf('image/webp', '/maps/a.webp'), 'media');
assert.equal(cache.kindOf('audio/ogg; codecs=opus', '/music/a.ogg'), 'media');
assert.equal(cache.kindOf('application/octet-stream', '/models/a.glb'), 'media');
assert.equal(cache.kindOf('application/octet-stream', '/data/a.db'), null);
assert.equal(cache.kindOf('application/javascript; charset=utf-8', '/scripts/foundry.mjs'), 'code');
assert.equal(cache.kindOf('text/html', '/systems/dnd5e/templates/sheet.hbs'), 'code');
assert.equal(cache.kindOf('text/html', '/game'), null);
assert.deepEqual(cache.parseRange('bytes=100-199', 1000), { start: 100, end: 199 });
assert.deepEqual(cache.parseRange('bytes=900-', 1000), { start: 900, end: 999 });
assert.deepEqual(cache.parseRange('bytes=-100', 1000), { start: 900, end: 999 });
assert.equal(cache.parseRange('bytes=2000-', 1000), 'invalid');
console.log('game-cache ok');

const page = { method: 'POST', url: 'https://f.example.com/join', referrer: 'https://f.example.com/join' };
assert.deepEqual(cache.sourceHeaders(page), { origin: 'https://f.example.com', referer: 'https://f.example.com/join' });
assert.deepEqual(cache.sourceHeaders({ ...page, method: 'GET', url: 'https://f.example.com/maps/a.webp' }), { referer: 'https://f.example.com/join' });
assert.deepEqual(cache.sourceHeaders({ ...page, referrer: '' }), {});
console.log('origin/referer ok');

// A page that hides its referrer (policy no-referrer) still POSTs same-origin.
const own = 'https://f.example.com';
const hidden = { method: 'POST', url: `${own}/join`, referrer: '' };
assert.deepEqual(cache.sourceHeaders(hidden, own), { origin: own });
assert.deepEqual(cache.sourceHeaders({ ...hidden, method: 'GET' }, own), {});
assert.deepEqual(cache.sourceHeaders({ ...hidden, url: 'https://cdn.example.net/x' }, own), {});
console.log('origin fallback ok');

const req = (method, url, referrer, headers = {}) => ({ method, url, referrer, headers: new Headers(headers) });
const meta = (r) => cache.fetchMetadata(r, own);
// fetch()/XHR POST of the join form
assert.deepEqual(meta(req('POST', `${own}/join`, `${own}/join`, { 'content-type': 'application/json', accept: '*/*' })),
  { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Dest': 'empty' });
assert.deepEqual(meta(req('POST', `${own}/join`, '', { accept: '*/*' })),
  { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Dest': 'empty' });
// first page load (nothing before it) and a navigation from a page of the same site
const nav = { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'upgrade-insecure-requests': '1' };
assert.deepEqual(meta(req('GET', `${own}/join`, '', nav)),
  { 'Sec-Fetch-Site': 'none', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-User': '?1' });
assert.deepEqual(meta(req('GET', `${own}/game`, `${own}/join`, nav)),
  { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' });
// sub-resources
assert.equal(meta(req('GET', `${own}/css/a.css`, `${own}/game`, { accept: 'text/css,*/*;q=0.1' }))['Sec-Fetch-Dest'], 'style');
assert.equal(meta(req('GET', `${own}/maps/a.webp`, `${own}/game`, { accept: 'image/avif,image/webp,*/*' }))['Sec-Fetch-Dest'], 'image');
assert.equal(meta(req('GET', `${own}/fonts/a.woff2`, `${own}/game`, { accept: '*/*' }))['Sec-Fetch-Dest'], 'font');
assert.equal(meta(req('GET', `${own}/scripts/foundry.mjs`, `${own}/game`, { accept: '*/*' }))['Sec-Fetch-Dest'], 'script');
assert.equal(meta(req('GET', `${own}/api/status`, `${own}/game`, { accept: '*/*' }))['Sec-Fetch-Mode'], 'cors');
// other servers
assert.equal(meta(req('GET', 'https://cdn.example.net/x.png', `${own}/game`, { accept: 'image/png' }))['Sec-Fetch-Site'], 'cross-site');
// Only the game's own server gets "cors": it makes the network stack enforce CORS.
assert.equal(meta(req('GET', 'https://cdn.example.net/lib.js', `${own}/game`, { accept: '*/*' }))['Sec-Fetch-Mode'], 'no-cors');
assert.equal(meta(req('GET', 'https://cdn.example.net/data.json', `${own}/game`, { accept: '*/*' }))['Sec-Fetch-Mode'], 'no-cors');
assert.equal(meta(req('GET', 'https://cdn.f.example.com/x.png', `${own}/game`, { accept: 'image/png' }))['Sec-Fetch-Site'], 'same-site');
console.log('fetch metadata ok');

const failed = cache.describeFailure(
  { method: 'POST', url: `${own}/join?x=1` },
  { 'content-type': 'application/json', origin: own, 'sec-fetch-mode': 'cors', 'user-agent': 'x' },
  Buffer.from('{"userid":"abc","password":"hunter2","action":"join"}'),
  { status: 400, statusText: 'Bad Request', headers: { 'content-type': ['application/json'], server: 'nginx' } },
  Buffer.from('{"error":"  bad\n request "}')
);
assert.equal(failed.url, `${own}/join`);
assert.deepEqual(failed.sent.bodyKeys, ['userid', 'password', 'action']);
assert.equal(failed.sent.origin, own);
assert.equal(failed.sent['user-agent'], undefined);
assert.equal(failed.reply.server, 'nginx');
assert.equal(failed.reply.body, '{"error":" bad request "}');
assert.ok(!JSON.stringify(failed).includes('hunter2'), 'body values must never be reported');
console.log('failure report ok');

const upd = require('../src/main/updater');
assert.equal(upd.compareVersions('1.2.0', '1.1.2'), 1);
assert.equal(upd.compareVersions('v1.1.2', '1.1.2'), 0);
assert.equal(upd.compareVersions('1.10.0', '1.9.9'), 1);
assert.equal(upd.compareVersions('1.2.0', '1.2.1'), -1);
console.log('updater ok');

const transfer = require('../src/main/transfer');
const srv = [
  { name: 'Campagna', url: 'https://f.example.com', username: 'Gandalf', autoLogin: true, allowInvalidCert: false, passwordEnc: 'x' },
  { name: 'Altro', url: 'http://192.168.1.10:30000', username: '', autoLogin: false, allowInvalidCert: true }
];
const secretsOf = (s) => (s.name === 'Campagna' ? { password: 'mellon', adminKey: 'k3y' } : {});
const plain = transfer.buildExport(srv, { appVersion: '1.3.0' });
assert.ok(!plain.includes('mellon') && !plain.includes('secrets'));
const withSecrets = transfer.buildExport(srv, { includeSecrets: true, passphrase: 'frase-lunga', secretsOf });
assert.ok(!withSecrets.includes('mellon') && !withSecrets.includes('k3y'));
assert.throws(() => transfer.buildExport(srv, { includeSecrets: true, passphrase: '123', secretsOf }), /shortPassphrase/);
const parsed = transfer.parseImport(withSecrets, store.normalizeUrl);
assert.equal(parsed.servers.length, 2);
assert.equal(parsed.hasSecrets, true);
assert.deepEqual(transfer.decryptSecrets(parsed.secretsBlob, 'frase-lunga')[0], { password: 'mellon', adminKey: 'k3y' });
assert.throws(() => transfer.decryptSecrets(parsed.secretsBlob, 'sbagliata'), /badPassphrase/);
assert.throws(() => transfer.parseImport('{"hello":1}', store.normalizeUrl), /badFile/);
assert.throws(() => transfer.parseImport('{"format":"fvtt-desktop-client/servers","version":99,"servers":[]}', store.normalizeUrl), /newerFile/);
assert.equal(transfer.parseImport('{"url":"foundry.example.com/join"}', store.normalizeUrl).servers[0].url, 'http://foundry.example.com');
assert.equal(transfer.safeFileName('Campagna del giovedì / test'), 'Campagna-del-giovedi-test');
console.log('transfer ok');
