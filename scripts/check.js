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
