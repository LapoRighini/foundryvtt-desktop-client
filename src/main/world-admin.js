'use strict';

// World management through Foundry's own setup pages, driven like a user would:
//   /auth   administrator key form
//   /setup  world list (game.worlds) and world.launch()
//   /join   "Return to Setup" form, which shuts the active world down
// Selectors cover Foundry v11 to v14; anything unexpected stops the automation
// and leaves Foundry's own page on screen.

const { BrowserWindow } = require('electron');

class AdminError extends Error {
  constructor(code, detail) {
    super(code);
    this.code = code;
    this.detail = detail || '';
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function screenOf(win, baseUrl) {
  if (win.isDestroyed()) throw new AdminError('cancelled');
  const url = win.webContents.getURL();
  let rel;
  try {
    const u = new URL(url);
    const base = new URL(baseUrl).pathname.replace(/\/+$/, '');
    rel = u.pathname.startsWith(base) ? u.pathname.slice(base.length) : u.pathname;
  } catch {
    return '';
  }
  return (rel.split('/')[1] || '').toLowerCase();
}

function exec(win, code) {
  if (win.isDestroyed()) return Promise.reject(new AdminError('cancelled'));
  return win.webContents.executeJavaScript(code, true);
}

async function load(win, url) {
  try {
    await win.loadURL(url);
  } catch (err) {
    // Redirects during load surface as ERR_ABORTED: not an error for us.
    if (!/ERR_ABORTED|\(-3\)/.test(String(err?.message || err))) {
      throw new AdminError('unreachable', String(err?.message || err));
    }
  }
}

async function waitUntil(check, timeoutMs, intervalMs = 400) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const v = await check();
      if (v) return v;
    } catch (err) {
      if (err instanceof AdminError) throw err;
    }
    await sleep(intervalMs);
  }
  return null;
}

async function waitForLoaded(win) {
  await waitUntil(() => !win.webContents.isLoading(), 30000, 200);
  await waitUntil(() => exec(win, 'document.readyState === "complete"'), 15000, 200);
}

// ---------------------------------------------------------------- steps

async function submitAdminKey(win, adminKey) {
  const outcome = await exec(win, `(() => {
    const key = ${JSON.stringify(adminKey)};
    const field = document.querySelector('input[name="adminPassword"]')
      || document.querySelector('input[name="adminKey"]')
      || document.querySelector('form input[type="password"]')
      || document.querySelector('input[type="password"]');
    if (!field) return 'nofield';
    field.focus();
    field.value = key;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    const scope = field.form || field.closest('section, fieldset, div') || document;
    const button = scope.querySelector('button[type="submit"], button:not([type]), input[type="submit"]');
    if (button) { button.click(); return 'submitted'; }
    if (field.form && field.form.requestSubmit) { field.form.requestSubmit(); return 'submitted'; }
    return 'nosubmit';
  })()`);
  if (outcome !== 'submitted') throw new AdminError('authForm', outcome);
}

async function authenticate(win, baseUrl, adminKey) {
  if (!adminKey) throw new AdminError('needAdminKey');
  await waitForLoaded(win);
  await submitAdminKey(win, adminKey);
  const left = await waitUntil(() => screenOf(win, baseUrl) !== 'auth', 15000);
  if (!left) throw new AdminError('badAdminKey');
  await waitForLoaded(win);
}

/** Uses the join page's "Return to Setup" form to close the active world. */
async function shutdownWorld(win, baseUrl, adminKey) {
  if (!adminKey) throw new AdminError('needAdminKey');
  if (screenOf(win, baseUrl) !== 'join') await load(win, `${baseUrl}/join`);
  await waitForLoaded(win);
  const found = await waitUntil(() => exec(win, `(() => {
    const isShutdown = (b) => /shutdown/i.test([b.name, b.value, b.dataset.action].join(' '))
      || /setup/i.test(b.textContent || '');
    const button = [...document.querySelectorAll('button, input[type="submit"]')].find(isShutdown);
    if (!button) return false;
    const scope = button.form || button.closest('section, fieldset, form') || document;
    const field = scope.querySelector('input[name="adminPassword"], input[name="adminKey"]')
      || scope.querySelector('input[type="password"]:not([name="password"])');
    if (!field) return false;
    field.value = ${JSON.stringify(adminKey)};
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    button.click();
    return true;
  })()`), 15000, 500);
  if (!found) throw new AdminError('shutdownForm');
  // Closing a world saves it first: give the server time.
  const after = await waitUntil(() => {
    const s = screenOf(win, baseUrl);
    return s === 'setup' || s === 'auth' ? s : null;
  }, 90000, 500);
  if (!after) throw new AdminError('badAdminKey');
  await waitForLoaded(win);
}

/** Gets to the setup screen, authenticating if needed. */
async function reachSetup(win, baseUrl, adminKey, { allowShutdown = false } = {}) {
  if (!['setup', 'auth', 'join', 'game'].includes(screenOf(win, baseUrl))) {
    await load(win, `${baseUrl}/setup`);
  }
  for (let step = 0; step < 6; step += 1) {
    await waitForLoaded(win);
    const screen = screenOf(win, baseUrl);
    if (screen === 'setup') {
      const ready = await waitUntil(() => exec(win, 'Boolean(window.game && game.worlds)'), 30000, 500);
      if (!ready) throw new AdminError('setupNotReady');
      return 'setup';
    }
    if (screen === 'auth') { await authenticate(win, baseUrl, adminKey); continue; }
    if (screen === 'join' || screen === 'game') {
      if (!allowShutdown) return 'worldActive';
      await shutdownWorld(win, baseUrl, adminKey);
      continue;
    }
    if (screen === 'license' || screen === 'eula') throw new AdminError('license');
    await load(win, `${baseUrl}/setup`);
  }
  throw new AdminError('setupNotReady');
}

async function readWorlds(win) {
  const list = await exec(win, `(() => {
    const coll = game.worlds;
    const items = coll.contents ?? (typeof coll.values === 'function' ? [...coll.values()] : []);
    const systems = game.systems;
    return items.map((w) => {
      const d = w.data ?? w;
      const sys = typeof w.system === 'string' ? w.system : (w.system?.id ?? d.system ?? null);
      const sysPkg = sys && systems?.get ? systems.get(sys) : null;
      return {
        id: w.id ?? d.id ?? d.name,
        title: w.title ?? d.title ?? w.id,
        system: sys,
        systemTitle: sysPkg?.title ?? null,
        background: w.background ?? d.background ?? null,
        lastPlayed: w.lastPlayed ?? d.lastPlayed ?? null
      };
    }).filter((w) => w.id);
  })()`);
  return Array.isArray(list) ? list : [];
}

async function launchFromSetup(win, worldId) {
  const outcome = await exec(win, `(() => {
    const id = ${JSON.stringify(worldId)};
    const coll = game.worlds;
    const world = coll.get?.(id) ?? coll.contents?.find((w) => w.id === id);
    if (!world) return 'missing';
    try {
      if (typeof world.launch === 'function') { world.launch(); return 'launching'; }
      const Setup = globalThis.Setup ?? globalThis.foundry?.Setup;
      if (Setup?.post) { Setup.post({ action: 'launchWorld', world: id }); return 'launching'; }
    } catch (err) { return 'error:' + err.message; }
    return 'nolaunch';
  })()`);
  if (outcome === 'missing') throw new AdminError('worldMissing');
  if (outcome !== 'launching') throw new AdminError('launchFailed', outcome);
}

// ---------------------------------------------------------------- public API

/**
 * Reads the server's world list in a hidden window. Never closes a running
 * world: returns { worldActive: true } when the setup screen isn't reachable.
 */
async function listWorlds({ baseUrl, partition, adminKey }) {
  const win = new BrowserWindow({
    show: false,
    width: 1280,
    height: 800,
    webPreferences: { partition, contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false }
  });
  win.webContents.setAudioMuted(true);
  try {
    const where = await reachSetup(win, baseUrl, adminKey, { allowShutdown: false });
    if (where === 'worldActive') return { worldActive: true, worlds: null };
    return { worldActive: false, worlds: await readWorlds(win) };
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

/**
 * Brings a (visible) game window to `worldId`: closes the running world if it
 * is a different one, launches the chosen world, then lets the join page take
 * over. onWorlds(list) receives the world list seen on the setup screen.
 */
async function launchWorld(win, { baseUrl, adminKey, worldId, activeWorld, onWorlds, onStep }) {
  if (activeWorld && activeWorld === worldId) {
    if (!['join', 'game'].includes(screenOf(win, baseUrl))) await load(win, `${baseUrl}/`);
    return;
  }
  onStep?.(activeWorld ? 'closing' : 'setup');
  await reachSetup(win, baseUrl, adminKey, { allowShutdown: true });
  try { onWorlds?.(await readWorlds(win)); } catch { /* list is a bonus */ }
  onStep?.('launching');
  await launchFromSetup(win, worldId);
  const joined = await waitUntil(() => ['join', 'game'].includes(screenOf(win, baseUrl)), 180000, 500);
  if (!joined) throw new AdminError('launchTimeout');
}

module.exports = { AdminError, listWorlds, launchWorld, screenOf };
