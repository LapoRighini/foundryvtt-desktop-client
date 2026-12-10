'use strict';

// Tiny JSON store kept in the app's userData folder (no external deps).
// Writes are atomic (tmp file + rename) and window-state writes are debounced.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DEFAULT_SETTINGS = Object.freeze({
  language: 'auto',
  hardwareAcceleration: true,
  ignoreGpuBlocklist: true,
  unlockFrameRate: false,
  forceX11: false,
  startFullscreen: false,
  autoConnectLast: false,
  localInstall: true,
  autoInstallWorld: true,
  autoUpdate: true
});

// Settings that only take effect after a restart (applied before app ready).
const RESTART_KEYS = ['hardwareAcceleration', 'ignoreGpuBlocklist', 'unlockFrameRate', 'forceX11'];

let file = null;
let data = null;
let saveTimer = null;

function fresh() {
  return { version: 1, settings: { ...DEFAULT_SETTINGS }, servers: [], lastServerId: null, windows: {} };
}

function init(dir) {
  file = path.join(dir, 'config.json');
  data = fresh();
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (raw && typeof raw === 'object') {
      data.settings = { ...DEFAULT_SETTINGS, ...(raw.settings || {}) };
      data.servers = Array.isArray(raw.servers) ? raw.servers.map(normalizeStoredServer).filter(Boolean) : [];
      data.lastServerId = raw.lastServerId || null;
      data.windows = raw.windows && typeof raw.windows === 'object' ? raw.windows : {};
    }
  } catch (err) {
    if (err.code !== 'ENOENT') {
      // Keep a copy of the unreadable file instead of silently overwriting it.
      try { fs.copyFileSync(file, `${file}.broken-${Date.now()}`); } catch { /* ignore */ }
    }
  }
}

function writeNow() {
  if (!file) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function writeSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeNow, 400);
}

function normalizeWorld(w) {
  if (!w || typeof w !== 'object' || !w.id) return null;
  const str = (v) => (v === undefined || v === null || v === '' ? null : String(v));
  return {
    id: String(w.id),
    title: str(w.title) || String(w.id),
    system: str(w.system),
    systemTitle: str(w.systemTitle),
    systemVersion: str(w.systemVersion),
    background: str(w.background),
    lastPlayed: str(w.lastPlayed),
    playedHere: Number(w.playedHere) || null,
    fromSetup: Boolean(w.fromSetup)
  };
}

function normalizeStoredServer(s) {
  if (!s || typeof s !== 'object' || !s.id || !s.url) return null;
  return {
    id: String(s.id),
    name: String(s.name || s.url),
    url: String(s.url),
    username: String(s.username || ''),
    passwordEnc: s.passwordEnc ? String(s.passwordEnc) : null,
    adminKeyEnc: s.adminKeyEnc ? String(s.adminKeyEnc) : null,
    autoLogin: Boolean(s.autoLogin),
    allowInvalidCert: Boolean(s.allowInvalidCert),
    lastUsed: Number(s.lastUsed) || null,
    worlds: Array.isArray(s.worlds) ? s.worlds.map(normalizeWorld).filter(Boolean) : [],
    worldsCheckedAt: Number(s.worldsCheckedAt) || null
  };
}

/**
 * Turns whatever the user pasted into the base URL of the Foundry instance.
 * Keeps a route prefix (e.g. https://host/foundry) but drops Foundry's own
 * page names such as /join or /game, query strings and fragments.
 */
function normalizeUrl(input) {
  let value = String(input || '').trim();
  if (!value) throw new Error('invalidUrl');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `http://${value}`;
  let u;
  try { u = new URL(value); } catch { throw new Error('invalidUrl'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('invalidUrl');
  if (!u.hostname) throw new Error('invalidUrl');
  let p = u.pathname.replace(/\/+$/, '');
  p = p.replace(/\/(join|game|setup|auth|players|license|stream|update)$/i, '');
  return `${u.protocol}//${u.host}${p}`;
}

function getSettings() {
  return { ...data.settings };
}

function setSettings(patch) {
  const before = data.settings;
  const next = { ...before };
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (patch && key in patch) {
      next[key] = typeof DEFAULT_SETTINGS[key] === 'boolean' ? Boolean(patch[key]) : String(patch[key]);
    }
  }
  data.settings = next;
  writeNow();
  return { settings: { ...next }, restartNeeded: RESTART_KEYS.some((k) => before[k] !== next[k]) };
}

function listServers() {
  return data.servers.map((s) => ({ ...s }));
}

function getServer(id) {
  const s = data.servers.find((x) => x.id === id);
  return s ? { ...s } : null;
}

function findServer(nameOrId) {
  const needle = String(nameOrId || '').toLowerCase();
  return getServer(nameOrId) || listServers().find((s) => s.name.toLowerCase() === needle) || null;
}

function upsertServer(server) {
  const s = normalizeStoredServer({ ...server, id: server.id || crypto.randomUUID() });
  const idx = data.servers.findIndex((x) => x.id === s.id);
  if (idx >= 0) data.servers[idx] = s; else data.servers.push(s);
  writeNow();
  return { ...s };
}

function deleteServer(id) {
  data.servers = data.servers.filter((s) => s.id !== id);
  if (data.lastServerId === id) data.lastServerId = null;
  writeNow();
}

function markUsed(id) {
  const s = data.servers.find((x) => x.id === id);
  if (s) s.lastUsed = Date.now();
  data.lastServerId = id;
  writeNow();
}

/** Replaces the world list with the one read from the setup screen. */
function setSetupWorlds(id, list) {
  const s = data.servers.find((x) => x.id === id);
  if (!s) return null;
  const old = new Map(s.worlds.map((w) => [w.id, w]));
  s.worlds = list.map((w) => normalizeWorld({ ...old.get(w.id), ...w, playedHere: old.get(w.id)?.playedHere, fromSetup: true })).filter(Boolean);
  s.worldsCheckedAt = Date.now();
  writeNow();
  return s.worlds.map((w) => ({ ...w }));
}

/** Remembers a world the user has just entered (title, system, cover). */
function recordPlayedWorld(id, info) {
  const s = data.servers.find((x) => x.id === id);
  if (!s || !info || !info.id) return;
  const idx = s.worlds.findIndex((w) => w.id === info.id);
  const merged = normalizeWorld({ ...(idx >= 0 ? s.worlds[idx] : {}), ...info, playedHere: Date.now(), fromSetup: idx >= 0 ? s.worlds[idx].fromSetup : false });
  if (idx >= 0) s.worlds[idx] = merged; else s.worlds.push(merged);
  writeNow();
}

function getLastServerId() {
  return data.lastServerId;
}

function getWindowState(key) {
  return data.windows[key] ? { ...data.windows[key] } : null;
}

function setWindowState(key, state) {
  data.windows[key] = state;
  writeSoon();
}

module.exports = {
  DEFAULT_SETTINGS,
  RESTART_KEYS,
  init,
  flush: writeNow,
  normalizeUrl,
  getSettings,
  setSettings,
  listServers,
  getServer,
  findServer,
  upsertServer,
  deleteServer,
  markUsed,
  setSetupWorlds,
  recordPlayedWorld,
  getLastServerId,
  getWindowState,
  setWindowState
};
