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
  shell
} = require('electron');
const path = require('node:path');

const store = require('./store');
const i18n = require('./i18n');
const netUtils = require('./net-utils');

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
/** @type {Map<number, {win: BrowserWindow, serverId: string, attempts: number[]}>} */
const games = new Map();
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
  const { passwordEnc, ...rest } = s;
  return { ...rest, hasPassword: Boolean(passwordEnc) };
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

function openGame(serverId) {
  const server = store.getServer(serverId);
  if (!server) return { error: 'notFound' };

  // Already open? Just focus it.
  for (const ctx of games.values()) {
    if (ctx.serverId === serverId && !ctx.win.isDestroyed()) {
      if (ctx.win.isMinimized()) ctx.win.restore();
      ctx.win.show();
      ctx.win.focus();
      if (launcher && !launcher.isDestroyed()) launcher.hide();
      return { ok: true };
    }
  }

  netUtils.configureSession(server, app.getName());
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
  games.set(winId, { win, serverId, attempts: [] });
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
    if (!isMainFrame || code === -3 /* ABORTED */) return;
    showLoadError(win, url || server.url, `${description} (${code})`);
  });

  wc.on('render-process-gone', (_e, details) => {
    if (details.reason === 'clean-exit') return;
    showLoadError(win, server.url, `Renderer: ${details.reason}`);
  });

  win.on('closed', () => {
    games.delete(winId);
    if (!quitting && games.size === 0) showLauncher();
  });

  win.loadURL(`${server.url}/`);
  return { ok: true };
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

async function clearServerCache(server) {
  const ses = netUtils.sessionFor(server);
  await ses.clearCache();
  await ses.clearStorageData({ storages: ['cachestorage', 'serviceworkers', 'shadercache'] });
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
      label: t('menuClearCache'),
      click: async () => {
        const s = serverOfWindow(win);
        if (s) { await clearServerCache(s); wc.reloadIgnoringCache(); }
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

    const saved = store.upsertServer({
      id: existing?.id,
      name,
      url,
      username: String(p.username || '').trim(),
      passwordEnc,
      autoLogin: Boolean(p.autoLogin),
      allowInvalidCert: Boolean(p.allowInvalidCert),
      lastUsed: existing?.lastUsed || null
    });
    return { server: publicServer(saved) };
  }));

  ipcMain.handle('servers:delete', guard(async (id) => {
    const server = store.getServer(id);
    if (!server) return { ok: true };
    for (const ctx of [...games.values()]) if (ctx.serverId === id) ctx.win.destroy();
    try { await netUtils.sessionFor(server).clearStorageData(); } catch { /* ignore */ }
    try { await netUtils.sessionFor(server).clearCache(); } catch { /* ignore */ }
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
    return netUtils.fetchStatus(server, app.getName());
  }));

  ipcMain.handle('servers:connect', guard((id) => openGame(id)));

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
    if (!ctx || event.sender !== ctx.win.webContents) return null;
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
    openFromArgvOrDefault(process.argv, true);
  });

  app.on('before-quit', () => {
    quitting = true;
    try { store.flush(); } catch { /* ignore */ }
  });

  app.on('window-all-closed', () => app.quit());
}
