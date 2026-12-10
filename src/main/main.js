'use strict';

const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
  safeStorage,
  screen,
  session,
  shell,
  webContents
} = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const store = require('./store');
const i18n = require('./i18n');
const netUtils = require('./net-utils');
const { GameCache, setReporter } = require('./game-cache');
const worldAdmin = require('./world-admin');
const updates = require('./updater');
const transfer = require('./transfer');
const crypto = require('node:crypto');

const { t } = i18n;
const SRC = path.join(__dirname, '..');
const ICON = path.join(SRC, 'assets', 'icon.png');
const LAUNCHER_HTML = path.join(SRC, 'renderer', 'launcher', 'index.html');
const LAUNCHER_PRELOAD = path.join(SRC, 'preload', 'launcher-preload.js');
const GAME_PRELOAD = path.join(SRC, 'preload', 'game-preload.js');
const BG = '#14100d';

// ---------------------------------------------------------------------------
// Early configuration: must run before the `ready` event.
// ---------------------------------------------------------------------------

store.init(app.getPath('userData'));
const bootSettings = store.getSettings();

if (!bootSettings.hardwareAcceleration) app.disableHardwareAcceleration();
if (bootSettings.ignoreGpuBlocklist) app.commandLine.appendSwitch('ignore-gpu-blocklist');
if (bootSettings.unlockFrameRate) {
  app.commandLine.appendSwitch('disable-frame-rate-limit');
  app.commandLine.appendSwitch('disable-gpu-vsync');
}
if (process.platform === 'linux' && bootSettings.forceX11) {
  app.commandLine.appendSwitch('ozone-platform', 'x11');
}
// Let Foundry play music and sounds without an extra click.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

if (process.platform === 'win32') app.setAppUserModelId('io.github.laporighini.fvttdesktop');

// Look like a regular Chromium browser to web servers (some OAuth providers
// used by Foundry modules refuse "Electron" user agents).
app.userAgentFallback = netUtils.stripUserAgent(app.userAgentFallback, app.getName());

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let launcher = null;
/** @type {Map<number, {win: BrowserWindow, serverId: string, attempts: number[], install: object|null}>} */
const games = new Map();
/** @type {Map<string, GameCache>} one local installation per server */
const caches = new Map();
const handledPartitions = new Set();
let quitting = false;

// ---------------------------------------------------------------------------
// Password storage (OS keychain / DPAPI through Electron safeStorage)
// ---------------------------------------------------------------------------

let storageState = null;

/**
 * Windows uses DPAPI, Linux the Secret Service (GNOME Keyring, KWallet...).
 * Minimal Linux setups (i3, Hyprland, Sway...) often have no keyring: there we
 * fall back to Chromium's obfuscated "basic_text" store and tell the user.
 */
function storageInfo() {
  if (storageState) return storageState;
  let available = safeStorage.isEncryptionAvailable();
  let backend = process.platform === 'win32' ? 'dpapi' : process.platform === 'darwin' ? 'keychain' : 'unknown';
  let weak = false;
  if (process.platform === 'linux') {
    if (!available && typeof safeStorage.setUsePlainTextEncryption === 'function') {
      safeStorage.setUsePlainTextEncryption(true);
      available = safeStorage.isEncryptionAvailable();
      weak = available;
    }
    try { backend = safeStorage.getSelectedStorageBackend(); } catch { /* ignore */ }
    if (backend === 'basic_text') weak = available;
  }
  storageState = { available, backend, weak };
  return storageState;
}

function encryptPassword(plain) {
  if (!plain || !storageInfo().available) return null;
  return safeStorage.encryptString(plain).toString('base64');
}

function decryptPassword(enc) {
  if (!enc) return '';
  storageInfo();
  try {
    return safeStorage.decryptString(Buffer.from(enc, 'base64'));
  } catch {
    return '';
  }
}

function publicServer(s) {
  const { passwordEnc, adminKeyEnc, ...rest } = s;
  return { ...rest, hasPassword: Boolean(passwordEnc), hasAdminKey: Boolean(adminKeyEnc) };
}

// ---------------------------------------------------------------------------
// Sessions and local installation
// ---------------------------------------------------------------------------

function cacheFor(server) {
  let cache = caches.get(server.id);
  if (!cache) {
    cache = new GameCache({
      dir: path.join(app.getPath('userData'), 'game-data', server.id),
      baseUrl: server.url,
      session: netUtils.sessionFor(server)
    });
    caches.set(server.id, cache);
  } else {
    cache.setBase(server.url);
  }
  return cache;
}

// A failed write request (typically a login answered with 400) is written to
// logs/network.log and shown in the game window's console with what was sent
// and what the server answered. Passwords and other body values are never kept.
const NET_LOG_MAX = 256 * 1024;

async function reportNetworkFailure(entry, ses) {
  try {
    entry.sent.cookies = (await ses.cookies.get({ url: entry.url })).map((c) => c.name);
  } catch { /* cookie names are a bonus */ }
  try {
    const file = path.join(app.getPath('userData'), 'logs', 'network.log');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (fs.existsSync(file) && fs.statSync(file).size > NET_LOG_MAX) fs.renameSync(file, `${file}.old`);
    fs.appendFileSync(file, `${JSON.stringify(entry)}\n`);
  } catch { /* the log is best effort */ }

  const text = `[${app.getName()}] ${entry.method} ${entry.url} -> ${entry.status} ${entry.statusText}\n`
    + `sent: ${JSON.stringify(entry.sent)}\nreply: ${JSON.stringify(entry.reply)}`;
  if (process.env.FVTT_DEBUG) console.log(text);
  for (const wc of webContents.getAllWebContents()) {
    if (wc.isDestroyed() || wc.session !== ses) continue;
    wc.mainFrame?.executeJavaScript(`console.warn(${JSON.stringify(text)})`).catch(() => {});
  }
}

setReporter(reportNetworkFailure);

/** Permissions, certificates and, if enabled, the local installation handler. */
function prepareSession(server) {
  const ses = netUtils.configureSession(server, app.getName());
  const partition = netUtils.partitionFor(server);
  const wanted = store.getSettings().localInstall;
  if (wanted && !handledPartitions.has(partition)) {
    const handler = (req) => {
      const current = store.getServer(server.id);
      return current ? cacheFor(current).handle(req) : fetchPassthrough(ses, req);
    };
    ses.protocol.handle('https', handler);
    ses.protocol.handle('http', handler);
    handledPartitions.add(partition);
  } else if (!wanted && handledPartitions.has(partition)) {
    ses.protocol.unhandle('https');
    ses.protocol.unhandle('http');
    handledPartitions.delete(partition);
  }
  if (wanted) cacheFor(server);
  return ses;
}

function fetchPassthrough(ses, req) {
  return require('./game-cache').passthrough(ses, req);
}

function formatBytes(n) {
  if (!n) return '0 MB';
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} GB`;
  return `${Math.max(0.1, n / 1024 ** 2).toFixed(1)} MB`;
}

// ---------------------------------------------------------------------------
// Window state helpers
// ---------------------------------------------------------------------------

function restoreBounds(key, defaults) {
  const saved = store.getWindowState(key);
  const state = { ...defaults, ...(saved || {}) };
  // Drop positions that are no longer on any connected display.
  if (Number.isFinite(state.x) && Number.isFinite(state.y)) {
    const visible = screen.getAllDisplays().some(({ workArea: a }) =>
      state.x < a.x + a.width - 50 && state.x + state.width > a.x + 50 &&
      state.y < a.y + a.height - 50 && state.y + 30 > a.y);
    if (!visible) { delete state.x; delete state.y; }
  }
  return state;
}

function trackBounds(win, key) {
  const saveState = () => {
    if (win.isDestroyed()) return;
    const maximized = win.isMaximized();
    const prev = store.getWindowState(key) || {};
    const bounds = maximized || win.isFullScreen() || win.isMinimized() ? prev : win.getBounds();
    store.setWindowState(key, { ...prev, ...bounds, maximized });
  };
  win.on('resize', saveState);
  win.on('move', saveState);
  win.on('maximize', saveState);
  win.on('unmaximize', saveState);
  win.on('close', saveState);
}

// ---------------------------------------------------------------------------
// Launcher window
// ---------------------------------------------------------------------------

function showLauncher() {
  if (launcher && !launcher.isDestroyed()) {
    if (launcher.isMinimized()) launcher.restore();
    launcher.show();
    launcher.focus();
    launcher.webContents.send('launcher:refresh');
    return launcher;
  }

  const state = restoreBounds('launcher', { width: 1120, height: 760 });
  launcher = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 760,
    minHeight: 540,
    show: false,
    backgroundColor: BG,
    icon: ICON,
    title: app.getName(),
    webPreferences: {
      preload: LAUNCHER_PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });
  launcher.removeMenu();
  if (state.maximized) launcher.maximize();
  trackBounds(launcher, 'launcher');

  const wc = launcher.webContents;
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
      wc.toggleDevTools();
      event.preventDefault();
    } else if (input.key === 'F5') {
      wc.reload();
      event.preventDefault();
    }
  });

  launcher.once('ready-to-show', () => launcher.show());
  launcher.on('closed', () => { launcher = null; });
  launcher.loadFile(LAUNCHER_HTML);
  return launcher;
}

// ---------------------------------------------------------------------------
// Game windows
// ---------------------------------------------------------------------------

function gameContext(win) {
  return win ? games.get(win.id) : undefined;
}

function serverOfWindow(win) {
  const ctx = gameContext(win);
  return ctx ? store.getServer(ctx.serverId) : null;
}

/**
 * Opens (or focuses) the game window of a server.
 * opts.worldId: make sure that world is running first (needs the admin key).
 * opts.path: page to open instead of the server root (e.g. '/setup').
 */
function openGame(serverId, opts = {}) {
  const server = store.getServer(serverId);
  if (!server) return { error: 'notFound' };

  for (const ctx of games.values()) {
    if (ctx.serverId === serverId && !ctx.win.isDestroyed()) {
      if (ctx.win.isMinimized()) ctx.win.restore();
      ctx.win.show();
      ctx.win.focus();
      if (launcher && !launcher.isDestroyed()) launcher.hide();
      if (opts.worldId) driveToWorld(ctx.win, server, opts.worldId);
      else if (opts.path) ctx.win.loadURL(`${server.url}${opts.path}`);
      return { ok: true };
    }
  }

  prepareSession(server);
  store.markUsed(serverId);

  const state = restoreBounds('game', { width: 1600, height: 900, maximized: true });
  const win = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 1024,
    minHeight: 600,
    show: false,
    backgroundColor: BG,
    icon: ICON,
    title: `${server.name} · ${app.getName()}`,
    webPreferences: {
      partition: netUtils.partitionFor(server),
      preload: GAME_PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false
    }
  });
  win.removeMenu();
  const winId = win.id; // don't touch `win` after it's destroyed
  const ctx = { win, serverId, attempts: [], install: null, readyWatch: 0, driving: false };
  games.set(winId, ctx);
  trackBounds(win, 'game');

  const wc = win.webContents;
  const settings = store.getSettings();

  win.once('ready-to-show', () => {
    if (state.maximized) win.maximize();
    win.show();
    if (settings.startFullscreen) win.setFullScreen(true);
    if (launcher && !launcher.isDestroyed()) launcher.hide();
  });

  // Keep the game itself, and any login page of the same site (e.g. The Forge),
  // inside the window. Everything else opens in the system browser.
  wc.on('will-navigate', (event, url) => {
    if (!/^https?:\/\//i.test(url)) { event.preventDefault(); return; }
    if (!netUtils.sameSite(url, server.url) && !isOAuthRoundTrip(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  wc.setWindowOpenHandler(({ url }) => {
    // Pop-out windows (sheets, journals, PopOut! module) stay in the app.
    if (!url || url === 'about:blank' || netUtils.sameSite(url, server.url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          autoHideMenuBar: true,
          backgroundColor: BG,
          icon: ICON
        }
      };
    }
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  wc.on('did-create-window', (child) => child.removeMenu());

  wc.on('page-title-updated', (event, title) => {
    event.preventDefault();
    win.setTitle(title ? `${title} · ${server.name}` : server.name);
  });

  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (handleGameShortcut(win, input)) event.preventDefault();
  });

  wc.on('did-fail-load', (_e, code, description, url, isMainFrame) => {
    if (!isMainFrame || code === -3 /* ABORTED */ || ctx.driving) return;
    showLoadError(win, url || server.url, `${description} (${code})`);
  });

  wc.on('render-process-gone', (_e, details) => {
    if (details.reason === 'clean-exit') return;
    showLoadError(win, server.url, `Renderer: ${details.reason}`);
  });

  // Once the world is loaded: remember it and install its files locally.
  wc.on('did-finish-load', () => {
    const current = store.getServer(serverId);
    if (current && worldAdmin.screenOf(win, current.url) === 'game') watchGameReady(ctx);
  });

  win.on('closed', () => {
    if (ctx.install) ctx.install.cancelled = true;
    games.delete(winId);
    if (!quitting && games.size === 0) showLauncher();
  });

  if (opts.worldId) {
    win.loadURL(`${server.url}/join`).catch(() => {});
    win.once('ready-to-show', () => driveToWorld(win, server, opts.worldId));
  } else {
    win.loadURL(`${server.url}${opts.path || '/'}`);
  }
  return { ok: true };
}

/** Closes the running world if needed and launches `worldId` in this window. */
async function driveToWorld(win, server, worldId) {
  const ctx = gameContext(win);
  if (!ctx || ctx.driving) return;
  ctx.driving = true;
  // No auto-login into the old world while we pass through its join page.
  ctx.suppressAutoLogin = true;
  try {
    const status = await netUtils.fetchStatus(server, app.getName());
    if (!status.online) throw new worldAdmin.AdminError('unreachable', status.error);
    await worldAdmin.launchWorld(win, {
      baseUrl: server.url,
      adminKey: decryptPassword(server.adminKeyEnc),
      worldId,
      activeWorld: status.active ? status.world : null,
      onWorlds: (list) => { if (list.length) store.setSetupWorlds(server.id, list); },
      onStep: (step) => {
        if (process.env.FVTT_DEBUG) console.log('[launch]', step, win.webContents.getURL());
        if (step === 'launching') ctx.suppressAutoLogin = false;
        if (!win.isDestroyed()) win.setTitle(`${t(`launchStep_${step}`)} · ${server.name}`);
      }
    });
  } catch (err) {
    if (process.env.FVTT_DEBUG) console.log('[launch] failed', err.code, err.detail, err.stack);
    if (win.isDestroyed() || err.code === 'cancelled') return;
    const code = err.code || 'launchFailed';
    dialog.showMessageBox(win, {
      type: 'warning',
      title: t('launchFailedTitle'),
      message: t('launchFailedTitle'),
      detail: `${t(`adminError_${code}`) || code}${err.detail ? `\n\n${err.detail}` : ''}`,
      buttons: ['OK'],
      noLink: true
    });
  } finally {
    ctx.driving = false;
    ctx.suppressAutoLogin = false;
  }
}

// ---------------------------------------------------------------------------
// In-game integration: world info, local installation of the world's files
// ---------------------------------------------------------------------------

const PAGE_HELPERS = `(() => {
  if (window.__fvttClient) return true;
  let note = null;
  window.__fvttClient = {
    progress(label, pct) {
      try {
        if (!note && globalThis.ui?.notifications?.info) {
          try { note = ui.notifications.info(label, { progress: true }); } catch { note = null; }
          if (note && typeof note.update !== 'function') note = 'plain';
        }
        if (note && note !== 'plain') { note.update({ pct, message: label }); return; }
        const SN = globalThis.foundry?.applications?.ui?.SceneNavigation ?? globalThis.SceneNavigation;
        if (SN?.displayProgressBar) SN.displayProgressBar({ label, pct: Math.round(pct * 100) });
      } catch { /* old or changed API: no progress bar */ }
    },
    done(message) {
      try {
        if (note && note !== 'plain') note.update({ pct: 1, message });
        else globalThis.ui?.notifications?.info?.(message);
      } catch { /* ignore */ }
      note = null;
    }
  };
  return true;
})()`;

// Every file the world's documents point at: scenes, tokens, tiles, actors,
// items, journals, playlists, cards, tables, macros, user avatars.
const COLLECT_ASSETS = `(() => {
  const urls = new Set();
  const add = (p) => {
    if (typeof p !== 'string' || !p || p.includes('*') || /^(data|blob):/.test(p)) return;
    try { const u = new URL(p, document.baseURI); if (u.origin === location.origin) urls.add(u.href); } catch {}
  };
  const each = (c, fn) => { try { for (const d of (c?.contents ?? c ?? [])) { try { fn(d); } catch {} } } catch {} };
  each(game.scenes, (s) => {
    add(s.background?.src ?? s.img); add(s.foreground); add(s.thumb);
    each(s.tiles, (t) => add(t.texture?.src ?? t.img));
    each(s.tokens, (t) => add(t.texture?.src ?? t.img));
    each(s.drawings, (d) => add(d.texture));
    each(s.notes, (n) => add(n.texture?.src ?? n.icon));
    each(s.sounds, (a) => add(a.path));
  });
  each(game.actors, (a) => { add(a.img); add(a.prototypeToken?.texture?.src); each(a.items, (i) => add(i.img)); });
  each(game.items, (i) => add(i.img));
  each(game.journal, (j) => { add(j.img); each(j.pages, (p) => { add(p.src); add(p.image?.src ?? null); }); });
  each(game.playlists, (p) => each(p.sounds, (s) => add(s.path)));
  each(game.macros, (m) => add(m.img));
  each(game.cards, (c) => { add(c.img); each(c.cards, (k) => { add(k.img); (k.faces ?? []).forEach((f) => add(f.img)); add(k.back?.img); }); });
  each(game.tables, (t) => { add(t.img); each(t.results, (r) => add(r.img)); });
  each(game.users, (u) => add(u.avatar));
  add(game.world?.background);
  return [...urls];
})()`;

const WORLD_INFO = `(() => ({
  id: game.world?.id, title: game.world?.title, background: game.world?.background ?? null,
  system: game.system?.id, systemTitle: game.system?.title, systemVersion: game.system?.version
}))()`;

function watchGameReady(ctx) {
  const token = ++ctx.readyWatch;
  const { win } = ctx;
  const started = Date.now();
  const tick = async () => {
    if (win.isDestroyed() || token !== ctx.readyWatch) return;
    let ready = false;
    try { ready = await win.webContents.executeJavaScript('Boolean(window.game && game.ready)', true); } catch { /* navigating */ }
    if (!ready) {
      if (Date.now() - started < 5 * 60_000) setTimeout(tick, 1500);
      return;
    }
    try {
      const info = await win.webContents.executeJavaScript(WORLD_INFO, true);
      if (info?.id) store.recordPlayedWorld(ctx.serverId, info);
    } catch { /* ignore */ }
    const s = store.getSettings();
    if (s.localInstall && s.autoInstallWorld) installWorld(ctx, { quiet: true });
  };
  setTimeout(tick, 1000);
}

/** Downloads every file of the current world that is not on disk yet. */
async function installWorld(ctx, { quiet = false } = {}) {
  const { win } = ctx;
  const server = store.getServer(ctx.serverId);
  if (!server || win.isDestroyed() || ctx.install) return;
  if (!store.getSettings().localInstall) return;
  const job = { cancelled: false };
  ctx.install = job;
  const wc = win.webContents;
  const page = (code) => wc.executeJavaScript(code, true).catch(() => null);
  try {
    const urls = await wc.executeJavaScript(COLLECT_ASSETS, true);
    const cache = cacheFor(server);
    const missing = (urls || []).filter((u) => !cache.has(u));
    if (!missing.length) {
      if (!quiet) { await page(PAGE_HELPERS); await page(`__fvttClient.done(${JSON.stringify(t('installUpToDate'))})`); }
      return;
    }
    await page(PAGE_HELPERS);
    let last = 0;
    const result = await cache.prefetch(missing, {
      isCancelled: () => job.cancelled || win.isDestroyed(),
      onProgress: ({ done, total }) => {
        const now = Date.now();
        if (now - last < 500 && done < total) return;
        last = now;
        const label = t('installProgress', { done, total });
        page(`__fvttClient.progress(${JSON.stringify(label)}, ${done / total})`);
      }
    });
    if (!job.cancelled && !win.isDestroyed()) {
      const msg = t('installDone', { files: result.stored, size: formatBytes(result.bytes) });
      await page(`__fvttClient.done(${JSON.stringify(msg)})`);
    }
  } catch { /* page navigated away or API changed */ } finally {
    if (ctx.install === job) ctx.install = null;
  }
}

// Some auth modules bounce through an identity provider and back.
function isOAuthRoundTrip(url) {
  return /\/(oauth2?|authorize|login\/oauth)\b/i.test(new URL(url).pathname);
}

async function showLoadError(win, url, error) {
  if (win.isDestroyed()) return;
  if (!win.isVisible()) win.show();
  const { response } = await dialog.showMessageBox(win, {
    type: 'error',
    title: t('loadFailedTitle'),
    message: t('loadFailedTitle'),
    detail: t('loadFailedText', { url, error }),
    buttons: [t('retry'), t('backToList')],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  });
  if (win.isDestroyed()) return;
  if (response === 0) {
    const server = serverOfWindow(win);
    win.loadURL(server ? `${server.url}/` : url);
  } else {
    win.close();
  }
}

function zoom(wc, delta) {
  if (delta === 0) wc.setZoomLevel(0);
  else wc.setZoomLevel(Math.max(-5, Math.min(5, wc.getZoomLevel() + delta)));
}

/** Empties Chromium's cache and the local installation of a server. */
async function clearServerCache(server) {
  const ses = netUtils.sessionFor(server);
  await ses.clearCache();
  await ses.clearStorageData({ storages: ['cachestorage', 'serviceworkers', 'shadercache'] });
  await cacheFor(server).clear();
}

function buildGameMenu(win) {
  const wc = win.webContents;
  return Menu.buildFromTemplate([
    { label: t('menuServerList'), accelerator: 'CmdOrCtrl+Shift+L', click: () => showLauncher() },
    {
      label: t('menuHome'),
      click: () => { const s = serverOfWindow(win); if (s) wc.loadURL(`${s.url}/`); }
    },
    { type: 'separator' },
    { label: t('menuReload'), accelerator: 'F5', click: () => wc.reload() },
    { label: t('menuHardReload'), accelerator: 'Shift+F5', click: () => wc.reloadIgnoringCache() },
    { label: t('menuFullscreen'), accelerator: 'F11', click: () => win.setFullScreen(!win.isFullScreen()) },
    { type: 'separator' },
    { label: t('menuZoomIn'), accelerator: 'CmdOrCtrl+=', click: () => zoom(wc, 0.5) },
    { label: t('menuZoomOut'), accelerator: 'CmdOrCtrl+-', click: () => zoom(wc, -0.5) },
    { label: t('menuZoomReset'), accelerator: 'CmdOrCtrl+0', click: () => zoom(wc, 0) },
    { type: 'separator' },
    {
      label: t('menuInstallWorld'),
      enabled: store.getSettings().localInstall,
      click: () => { const ctx = gameContext(win); if (ctx) installWorld(ctx); }
    },
    {
      label: (() => {
        const s = serverOfWindow(win);
        return s && store.getSettings().localInstall
          ? t('menuInstallInfo', { size: formatBytes(cacheFor(s).stats().bytes) })
          : t('menuInstallOff');
      })(),
      enabled: false
    },
    {
      label: t('menuClearCache'),
      click: async () => {
        const s = serverOfWindow(win);
        if (!s) return;
        await clearServerCache(s);
        wc.reloadIgnoringCache();
      }
    },
    {
      label: t('menuLogout'),
      click: async () => {
        const s = serverOfWindow(win);
        if (!s) return;
        await netUtils.sessionFor(s).clearStorageData({ storages: ['cookies'] });
        wc.loadURL(`${s.url}/`);
      }
    },
    { label: t('menuDevTools'), accelerator: 'F12', click: () => wc.toggleDevTools() },
    { type: 'separator' },
    ...(updates.getState().status === 'ready'
      ? [{ label: t('menuUpdate', { version: updates.getState().version }), click: () => updates.install() }]
      : []),
    { label: t('menuAbout'), click: () => showAbout(win) },
    { label: t('menuQuit'), accelerator: 'CmdOrCtrl+Q', click: () => app.quit() }
  ]);
}

function handleGameShortcut(win, input) {
  const wc = win.webContents;
  const key = input.key;
  const ctrl = input.control || input.meta;
  const lower = key.length === 1 ? key.toLowerCase() : key;

  if (key === 'F1') { buildGameMenu(win).popup({ window: win }); return true; }
  if (key === 'F5') { if (ctrl || input.shift) wc.reloadIgnoringCache(); else wc.reload(); return true; }
  if (key === 'F11') { win.setFullScreen(!win.isFullScreen()); return true; }
  if (key === 'F12' || (ctrl && input.shift && lower === 'i')) { wc.toggleDevTools(); return true; }
  if (ctrl && input.shift && lower === 'l') { showLauncher(); return true; }
  if (ctrl && !input.alt && (key === '=' || key === '+')) { zoom(wc, 0.5); return true; }
  if (ctrl && !input.alt && key === '-') { zoom(wc, -0.5); return true; }
  if (ctrl && !input.alt && !input.shift && key === '0') { zoom(wc, 0); return true; }
  if (ctrl && !input.shift && lower === 'q') { app.quit(); return true; }
  return false;
}

function showAbout(parent) {
  let webgl = '';
  try {
    const gpu = app.getGPUFeatureStatus();
    webgl = `\nWebGL: ${gpu.webgl2 || gpu.webgl || 'n/a'} · GPU: ${gpu.gpu_compositing || 'n/a'}`;
  } catch { /* ignore */ }
  dialog.showMessageBox(parent, {
    type: 'info',
    title: app.getName(),
    message: app.getName(),
    detail: t('aboutText', {
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome
    }) + webgl,
    buttons: ['OK'],
    noLink: true
  });
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

function fromLauncher(event) {
  return launcher && !launcher.isDestroyed() && event.sender === launcher.webContents;
}

function guard(handler) {
  return (event, ...args) => {
    if (!fromLauncher(event)) throw new Error('forbidden');
    return handler(...args);
  };
}

function registerIpc() {
  ipcMain.handle('app:info', guard(() => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform,
    locale: i18n.getLocale(),
    locales: i18n.LOCALES,
    strings: i18n.dictionary(),
    storage: storageInfo(),
    restartNeeded: store.RESTART_KEYS.some((k) => bootSettings[k] !== store.getSettings()[k])
  })));

  ipcMain.handle('servers:list', guard(() => store.listServers().map(publicServer)));

  ipcMain.handle('servers:save', guard((payload) => {
    const p = payload || {};
    const name = String(p.name || '').trim();
    if (!name) return { error: 'requiredName' };
    let url;
    try { url = store.normalizeUrl(p.url); } catch { return { error: 'invalidUrl' }; }

    const existing = p.id ? store.getServer(p.id) : null;
    let passwordEnc = existing?.passwordEnc || null;
    if (p.clearPassword) passwordEnc = null;
    if (p.password) passwordEnc = encryptPassword(String(p.password));
    let adminKeyEnc = existing?.adminKeyEnc || null;
    if (p.clearAdminKey) adminKeyEnc = null;
    if (p.adminKey) adminKeyEnc = encryptPassword(String(p.adminKey));
    const sameUrl = existing && existing.url === url;

    const saved = store.upsertServer({
      id: existing?.id,
      name,
      url,
      username: String(p.username || '').trim(),
      passwordEnc,
      adminKeyEnc,
      autoLogin: Boolean(p.autoLogin),
      allowInvalidCert: Boolean(p.allowInvalidCert),
      lastUsed: existing?.lastUsed || null,
      worlds: sameUrl ? existing.worlds : [],
      worldsCheckedAt: sameUrl ? existing.worldsCheckedAt : null
    });
    return { server: publicServer(saved) };
  }));

  ipcMain.handle('servers:delete', guard(async (id) => {
    const server = store.getServer(id);
    if (!server) return { ok: true };
    for (const ctx of [...games.values()]) if (ctx.serverId === id) ctx.win.destroy();
    try { await netUtils.sessionFor(server).clearStorageData(); } catch { /* ignore */ }
    try { await netUtils.sessionFor(server).clearCache(); } catch { /* ignore */ }
    try { await cacheFor(server).clear(); } catch { /* ignore */ }
    caches.delete(id);
    store.deleteServer(id);
    return { ok: true };
  }));

  ipcMain.handle('servers:clear-data', guard(async (id) => {
    const server = store.getServer(id);
    if (!server) return { ok: false };
    await netUtils.sessionFor(server).clearStorageData();
    await clearServerCache(server);
    return { ok: true };
  }));

  ipcMain.handle('servers:clear-cache', guard(async (id) => {
    const server = store.getServer(id);
    if (!server) return { ok: false };
    await clearServerCache(server);
    return { ok: true };
  }));

  ipcMain.handle('servers:status', guard(async (id) => {
    const server = store.getServer(id);
    if (!server) return { online: false, error: 'notFound' };
    prepareSession(server);
    return netUtils.fetchStatus(server, app.getName());
  }));

  ipcMain.handle('servers:connect', guard((id) => openGame(id)));

  ipcMain.handle('servers:launch-world', guard((id, worldId) => openGame(id, { worldId: String(worldId) })));

  ipcMain.handle('servers:open-setup', guard((id) => openGame(id, { path: '/setup' })));

  // Reads the world list from Foundry's setup screen (never closes a world).
  ipcMain.handle('servers:refresh-worlds', guard(async (id) => {
    const server = store.getServer(id);
    if (!server) return { error: 'notFound' };
    if (!server.adminKeyEnc) return { error: 'needAdminKey' };
    prepareSession(server);
    try {
      const result = await worldAdmin.listWorlds({
        baseUrl: server.url,
        partition: netUtils.partitionFor(server),
        adminKey: decryptPassword(server.adminKeyEnc)
      });
      if (result.worldActive) return { worldActive: true };
      return { worlds: store.setSetupWorlds(id, result.worlds) };
    } catch (err) {
      return { error: err.code || 'launchFailed', detail: err.detail || String(err.message || err) };
    }
  }));

  ipcMain.handle('servers:install-stats', guard((id) => {
    const server = store.getServer(id);
    if (!server || !store.getSettings().localInstall) return null;
    return cacheFor(server).stats();
  }));

  ipcMain.handle('servers:clear-install', guard(async (id) => {
    const server = store.getServer(id);
    if (!server) return { ok: false };
    await cacheFor(server).clear();
    return { ok: true };
  }));

  ipcMain.handle('settings:get', guard(() => store.getSettings()));

  ipcMain.handle('settings:set', guard((patch) => {
    const before = store.getSettings();
    const { settings } = store.setSettings(patch);
    const languageChanged = before.language !== settings.language;
    if (languageChanged) i18n.setLocale(settings.language, app.getLocale());
    // Compare with the values the app was started with, not the previous save.
    const restartNeeded = store.RESTART_KEYS.some((k) => bootSettings[k] !== settings[k]);
    return { settings, restartNeeded, languageChanged };
  }));

  ipcMain.handle('updater:get', guard(() => updates.getState()));
  ipcMain.handle('updater:check', guard(() => updates.check()));
  ipcMain.handle('updater:download', guard(() => updates.download()));
  ipcMain.handle('updater:install', guard(() => updates.install()));

  // ---- export / import of servers --------------------------------------
  const pendingImports = new Map();

  ipcMain.handle('servers:export', guard(async (ids, opts = {}) => {
    const all = store.listServers();
    const chosen = Array.isArray(ids) && ids.length ? all.filter((s) => ids.includes(s.id)) : all;
    if (!chosen.length) return { error: 'emptyFile' };
    if (opts.includeSecrets && opts.passphrase !== opts.passphraseRepeat) return { error: 'passphraseMismatch' };
    let content;
    try {
      content = transfer.buildExport(chosen, {
        appVersion: app.getVersion(),
        includeSecrets: Boolean(opts.includeSecrets),
        passphrase: String(opts.passphrase || ''),
        secretsOf: (s) => ({ password: decryptPassword(s.passwordEnc), adminKey: decryptPassword(s.adminKeyEnc) })
      });
    } catch (err) {
      return { error: err.message };
    }
    const date = new Date().toISOString().slice(0, 10);
    const defaultName = chosen.length === 1
      ? `${transfer.safeFileName(chosen[0].name)}.fvtt-servers.json`
      : `fvtt-servers-${date}.json`;
    let filePath = process.env.FVTT_TEST_SAVE_PATH;
    if (!filePath) {
      const res = await dialog.showSaveDialog(launcher, {
        title: t('exportFileTitle'),
        defaultPath: path.join(app.getPath('documents'), defaultName),
        filters: [{ name: t('fileFilterServers'), extensions: ['json'] }]
      });
      if (res.canceled || !res.filePath) return { cancelled: true };
      filePath = res.filePath;
    }
    await fs.promises.writeFile(filePath, content, { mode: 0o600 });
    return { ok: true, count: chosen.length, file: path.basename(filePath), secrets: content.includes('"secrets"') };
  }));

  ipcMain.handle('servers:import-pick', guard(async (droppedPath) => {
    let filePath = droppedPath || process.env.FVTT_TEST_OPEN_PATH;
    if (!filePath) {
      const res = await dialog.showOpenDialog(launcher, {
        title: t('importTitle'),
        properties: ['openFile'],
        filters: [{ name: t('fileFilterServers'), extensions: ['json'] }, { name: '*', extensions: ['*'] }]
      });
      if (res.canceled || !res.filePaths?.length) return { cancelled: true };
      filePath = res.filePaths[0];
    }
    try {
      const stat = await fs.promises.stat(filePath);
      if (!stat.isFile() || stat.size > 2 * 1024 * 1024) return { error: 'badFile' };
      const parsed = transfer.parseImport(await fs.promises.readFile(filePath, 'utf8'), store.normalizeUrl);
      const existing = store.listServers();
      const token = crypto.randomUUID();
      pendingImports.set(token, parsed);
      return {
        token,
        file: path.basename(filePath),
        hasSecrets: parsed.hasSecrets,
        servers: parsed.servers.map((s) => ({
          name: s.name,
          url: s.url,
          username: s.username,
          update: existing.some((e) => e.url === s.url && e.username === s.username)
        }))
      };
    } catch (err) {
      return { error: ['newerFile', 'emptyFile'].includes(err.message) ? err.message : 'badFile' };
    }
  }));

  ipcMain.handle('servers:import-apply', guard(async (token, opts = {}) => {
    const parsed = pendingImports.get(token);
    if (!parsed) return { error: 'badFile' };
    let secrets = null;
    if (parsed.hasSecrets && opts.passphrase) {
      try {
        secrets = transfer.decryptSecrets(parsed.secretsBlob, String(opts.passphrase));
      } catch (err) {
        return { error: err.message === 'badPassphrase' ? 'badPassphrase' : 'badFile' };
      }
    }
    const canStore = storageInfo().available;
    let added = 0;
    let updated = 0;
    let secretsSkipped = false;
    for (const s of parsed.servers) {
      const existing = store.listServers().find((e) => e.url === s.url && e.username === s.username);
      const sec = (Array.isArray(secrets) && secrets[s.index]) || {};
      if ((sec.password || sec.adminKey) && !canStore) secretsSkipped = true;
      store.upsertServer({
        ...(existing || {}),
        id: existing?.id,
        name: s.name,
        url: s.url,
        username: s.username,
        autoLogin: s.autoLogin,
        allowInvalidCert: s.allowInvalidCert,
        passwordEnc: sec.password && canStore ? encryptPassword(sec.password) : existing?.passwordEnc || null,
        adminKeyEnc: sec.adminKey && canStore ? encryptPassword(sec.adminKey) : existing?.adminKeyEnc || null
      });
      if (existing) updated += 1; else added += 1;
    }
    pendingImports.delete(token);
    return { ok: true, added, updated, secretsSkipped };
  }));

  ipcMain.handle('app:relaunch', guard(() => {
    app.relaunch();
    app.quit();
  }));

  ipcMain.handle('app:open-external', guard((url) => {
    if (/^https?:\/\//i.test(String(url))) shell.openExternal(String(url));
  }));

  // Auto-login credentials, only for the game window's own server and only
  // on its /join page. A small rate limit avoids loops on a wrong password.
  ipcMain.handle('game:autologin', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const ctx = gameContext(win);
    if (!ctx || event.sender !== ctx.win.webContents || ctx.suppressAutoLogin) return null;
    const server = store.getServer(ctx.serverId);
    if (!server || !server.autoLogin || !server.username) return null;

    const frameUrl = event.senderFrame?.url || '';
    const frame = netUtils.safeUrl(frameUrl);
    if (!frame || frame.origin !== netUtils.originOf(server.url)) return null;
    if (!/\/join\/?$/.test(frame.pathname)) return null;

    const now = Date.now();
    ctx.attempts = ctx.attempts.filter((ts) => now - ts < 60_000);
    const submit = ctx.attempts.length < 2;
    ctx.attempts.push(now);

    return {
      username: server.username,
      password: submit ? decryptPassword(server.passwordEnc) : '',
      submit
    };
  });
}

// ---------------------------------------------------------------------------
// Command line: --server=<name or id> opens that server directly.
// ---------------------------------------------------------------------------

function serverFromArgv(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--server=')) return arg.slice('--server='.length);
    if (arg === '--server' && argv[i + 1]) return argv[i + 1];
  }
  return null;
}

function openFromArgvOrDefault(argv, isStartup) {
  const wanted = serverFromArgv(argv);
  const server = wanted ? store.findServer(wanted) : null;
  if (server) { openGame(server.id); return; }

  if (isStartup) {
    const settings = store.getSettings();
    const last = store.getLastServerId();
    if (settings.autoConnectLast && last && store.getServer(last)) { openGame(last); return; }
  }
  showLauncher();
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    if (serverFromArgv(argv)) { openFromArgvOrDefault(argv, false); return; }
    const first = [...games.values()][0]?.win;
    const target = first && !first.isDestroyed() ? first : showLauncher();
    if (target.isMinimized()) target.restore();
    target.show();
    target.focus();
  });

  app.whenReady().then(() => {
    i18n.setLocale(store.getSettings().language, app.getLocale());
    Menu.setApplicationMenu(null);
    session.defaultSession.setSpellCheckerEnabled(false);
    storageInfo();
    registerIpc();
    updates.init({
      autoDownload: () => store.getSettings().autoUpdate,
      translate: t,
      onState: (s) => {
        if (launcher && !launcher.isDestroyed()) launcher.webContents.send('updater:state', s);
      }
    });
    openFromArgvOrDefault(process.argv, true);
  });

  app.on('before-quit', () => {
    quitting = true;
    try { store.flush(); } catch { /* ignore */ }
    for (const cache of caches.values()) cache.saveNow();
  });

  app.on('window-all-closed', () => app.quit());
}
