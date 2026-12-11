'use strict';

// Updates from the project's GitHub releases.
//
// Installed copies update themselves with electron-updater:
//   Windows installer (NSIS) and AppImage: downloaded in the background and
//     installed when the app closes (or right away with "Restart").
//   .deb and .pacman: downloaded in the background, installed when the user
//     clicks "Install" (the system asks for the administrator password).
// Copies that can't replace themselves (Windows portable, tar.gz, AUR
// package) only check for a newer release and open its download page.
//
// The kind of installation is detected here rather than with electron-
// builder's "package-type" file, which every Linux target of one build shares.

const { app, net, shell, Notification } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const OWNER = 'Solaire97';
const REPO = 'foundryvtt-desktop-client';
const RELEASES_PAGE = `https://github.com/${OWNER}/${REPO}/releases/latest`;
const LATEST_API = `https://api.github.com/repos/${OWNER}/${REPO}/releases/latest`;
const FIRST_CHECK_MS = 15_000;
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

const SELF_UPDATING = new Set(['nsis', 'appimage', 'deb', 'pacman']);

let updater = null;
let kind = 'dev';
let timer = null;
let listener = () => {};
let getAutoDownload = () => true;
let t = (k) => k;
let notifiedVersion = null;
let logFile = null;

const state = {
  kind: 'dev',
  selfUpdating: false,
  current: app?.getVersion?.() ?? '0.0.0',
  status: 'idle', // idle | checking | none | available | downloading | ready | error
  version: null,
  percent: 0,
  error: null,
  releaseUrl: RELEASES_PAGE,
  checkedAt: null
};

function log(level, ...args) {
  if (!logFile) return;
  const line = `${new Date().toISOString()} ${level} ${args.map((a) => (a instanceof Error ? a.stack || a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ')}\n`;
  try { fs.appendFileSync(logFile, line); } catch { /* ignore */ }
}

const logger = {
  info: (...a) => log('INFO', ...a),
  warn: (...a) => log('WARN', ...a),
  error: (...a) => log('ERROR', ...a),
  debug: () => {}
};

function emit(patch) {
  Object.assign(state, patch);
  try { listener({ ...state }); } catch { /* window gone */ }
}

/** nsis | msi | portable | appimage | deb | pacman | aur | archive | dev | other */
function detectKind() {
  if (process.env.FVTT_UPDATE_KIND) return process.env.FVTT_UPDATE_KIND; // tests
  if (!app.isPackaged) return 'dev';
  if (process.platform === 'win32') {
    if (process.env.PORTABLE_EXECUTABLE_DIR) return 'portable';
    // The NSIS installer leaves its uninstaller next to the app; MSI doesn't.
    const dir = path.dirname(process.execPath);
    return fs.existsSync(path.join(dir, `Uninstall ${app.getName()}.exe`)) ? 'nsis' : 'msi';
  }
  if (process.platform !== 'linux') return 'other';
  if (process.env.APPIMAGE) return 'appimage';
  if (fs.existsSync('/var/lib/dpkg/info/fvtt-desktop-client.list')) return 'deb';
  try {
    const local = fs.readdirSync('/var/lib/pacman/local');
    if (local.some((d) => /^fvtt-desktop-client-\d/.test(d))) return 'pacman';
    if (local.some((d) => d.startsWith('fvtt-desktop-client-bin-'))) return 'aur';
  } catch { /* not Arch */ }
  return 'archive';
}

function compareVersions(a, b) {
  const pa = String(a).replace(/^v/, '').split(/[.-]/).map((x) => (/^\d+$/.test(x) ? Number(x) : x));
  const pb = String(b).replace(/^v/, '').split(/[.-]/).map((x) => (/^\d+$/.test(x) ? Number(x) : x));
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x === y) continue;
    if (typeof x === 'number' && typeof y === 'number') return x > y ? 1 : -1;
    return String(x) > String(y) ? 1 : -1;
  }
  return 0;
}

function notifyReady(version) {
  if (notifiedVersion === version || !Notification.isSupported()) return;
  notifiedVersion = version;
  try {
    new Notification({
      title: t('updateReadyTitle', { version }),
      body: t(state.kind === 'deb' || state.kind === 'pacman' ? 'updateReadyBodyManual' : 'updateReadyBody'),
      silent: true
    }).show();
  } catch { /* no notification daemon */ }
}

function createUpdater() {
  const eu = require('electron-updater');
  const classes = { nsis: eu.NsisUpdater, appimage: eu.AppImageUpdater, deb: eu.DebUpdater, pacman: eu.PacmanUpdater };
  const Cls = classes[kind];
  if (!Cls) return null;
  const u = new Cls();
  u.logger = logger;
  if (process.env.FVTT_UPDATE_FEED) u.setFeedURL({ provider: 'generic', url: process.env.FVTT_UPDATE_FEED });
  if (process.env.FVTT_UPDATE_FEED || !app.isPackaged) u.forceDevUpdateConfig = true;
  u.allowPrerelease = false;
  u.allowDowngrade = false;
  // Linux packages need the administrator password: never surprise the user on quit.
  u.autoInstallOnAppQuit = kind === 'nsis' || kind === 'appimage';
  u.autoDownload = getAutoDownload();

  u.on('checking-for-update', () => emit({ status: 'checking', error: null }));
  u.on('update-not-available', () => emit({ status: 'none', version: null, checkedAt: Date.now() }));
  u.on('update-available', (info) => emit({
    status: u.autoDownload ? 'downloading' : 'available',
    version: info?.version || null,
    percent: 0,
    checkedAt: Date.now()
  }));
  u.on('download-progress', (p) => emit({ status: 'downloading', percent: Math.round(p?.percent || 0) }));
  u.on('update-downloaded', (info) => {
    emit({ status: 'ready', version: info?.version || state.version, percent: 100 });
    notifyReady(state.version);
  });
  u.on('error', (err) => emit({ status: 'error', error: String(err?.message || err).split('\n')[0] }));
  return u;
}

/** For copies that can't update themselves: ask GitHub for the latest release. */
async function checkManually() {
  emit({ status: 'checking', error: null });
  try {
    const url = process.env.FVTT_UPDATE_API || LATEST_API;
    const res = await net.fetch(url, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': `${REPO}/${app.getVersion()}` },
      signal: AbortSignal.timeout(15000)
    });
    if (!res.ok) throw new Error(`GitHub ${res.status}`);
    const rel = await res.json();
    const latest = String(rel.tag_name || '').replace(/^v/, '');
    if (latest && compareVersions(latest, app.getVersion()) > 0) {
      emit({ status: 'available', version: latest, releaseUrl: rel.html_url || RELEASES_PAGE, checkedAt: Date.now() });
    } else {
      emit({ status: 'none', version: null, checkedAt: Date.now() });
    }
  } catch (err) {
    emit({ status: 'error', error: String(err?.message || err) });
  }
}

async function check() {
  if (kind === 'dev' && !process.env.FVTT_UPDATE_FEED && !process.env.FVTT_UPDATE_API) return { ...state };
  if (state.status === 'downloading' || state.status === 'ready') return { ...state };
  if (updater) {
    updater.autoDownload = getAutoDownload();
    try {
      await updater.checkForUpdates();
    } catch (err) {
      emit({ status: 'error', error: String(err?.message || err).split('\n')[0] });
    }
  } else {
    await checkManually();
  }
  return { ...state };
}

/** Downloads the update found by a check made with automatic download off. */
async function download() {
  if (!updater || state.status !== 'available') return { ...state };
  emit({ status: 'downloading', percent: 0 });
  try { await updater.downloadUpdate(); } catch (err) { emit({ status: 'error', error: String(err?.message || err) }); }
  return { ...state };
}

/** Restart and install (self-updating copies) or open the download page. */
function install() {
  if (updater && state.status === 'ready') {
    setImmediate(() => updater.quitAndInstall(false, true));
    return true;
  }
  shell.openExternal(state.releaseUrl || RELEASES_PAGE);
  return false;
}

function init({ onState, autoDownload, translate }) {
  listener = onState || listener;
  getAutoDownload = autoDownload || getAutoDownload;
  t = translate || t;
  kind = detectKind();
  try {
    const dir = path.join(app.getPath('userData'), 'logs');
    fs.mkdirSync(dir, { recursive: true });
    logFile = path.join(dir, 'updater.log');
  } catch { logFile = null; }
  state.kind = kind;
  state.selfUpdating = SELF_UPDATING.has(kind);
  logger.info(`app ${app.getVersion()}, installation: ${kind}`);
  if (state.selfUpdating) {
    try { updater = createUpdater(); } catch (err) { logger.error(err); updater = null; }
  }
  if (kind === 'dev' && !process.env.FVTT_UPDATE_FEED && !process.env.FVTT_UPDATE_API) return;
  setTimeout(() => { check(); }, Number(process.env.FVTT_UPDATE_FIRST_CHECK_MS) || FIRST_CHECK_MS);
  timer = setInterval(() => { check(); }, CHECK_EVERY_MS);
  timer.unref?.();
}

function getState() {
  return { ...state };
}

module.exports = { init, check, download, install, getState, detectKind, compareVersions };
