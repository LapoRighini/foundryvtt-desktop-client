'use strict';

// Session hardening and helpers shared by game windows and status checks.

const { session } = require('electron');

// Permissions Foundry may legitimately ask for: A/V chat (camera/mic),
// fullscreen, clipboard for copy/paste of tokens and journal content,
// notifications, pointer lock and multi-screen popouts.
const ALLOWED_PERMISSIONS = new Set([
  'media',
  'fullscreen',
  'clipboard-read',
  'clipboard-sanitized-write',
  'notifications',
  'pointerLock',
  'keyboardLock',
  'speaker-selection',
  'window-management',
  'idle-detection'
]);

function partitionFor(server) {
  return `persist:srv-${server.id}`;
}

function sessionFor(server) {
  return session.fromPartition(partitionFor(server));
}

function safeUrl(value) {
  try { return new URL(value); } catch { return null; }
}

function originOf(value) {
  const u = safeUrl(value);
  return u ? u.origin : null;
}

function isIp(host) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':') || host.startsWith('[');
}

/**
 * Rough "registrable domain" without a public-suffix list: good enough to
 * treat game.forge-vtt.com and forge-vtt.com as the same site.
 */
function siteOf(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (!host || isIp(host) || !host.includes('.')) return host;
  const labels = host.split('.');
  if (labels.length >= 3) {
    const tld = labels[labels.length - 1];
    const sld = labels[labels.length - 2];
    if (tld.length === 2 && sld.length <= 3) return labels.slice(-3).join('.');
  }
  return labels.slice(-2).join('.');
}

function sameSite(urlA, urlB) {
  const a = safeUrl(urlA);
  const b = safeUrl(urlB);
  if (!a || !b) return false;
  return siteOf(a.hostname) === siteOf(b.hostname);
}

function stripUserAgent(ua, appName) {
  const name = String(appName || '');
  // Chromium writes the app name without spaces ("FVTTDesktopClient/1.0.0").
  const variants = [...new Set([name, name.replace(/\s+/g, '')])].filter(Boolean)
    .map((v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  let out = ua.replace(/\sElectron\/\S+/g, '');
  for (const v of variants) out = out.replace(new RegExp(`\\s${v}\\/\\S+`, 'g'), '');
  return out;
}

/** (Re)applies permission, certificate and UA policy to a server's session. */
function configureSession(server, appName) {
  const ses = sessionFor(server);
  const base = server.url;
  const host = safeUrl(base)?.hostname;

  ses.setUserAgent(stripUserAgent(ses.getUserAgent(), appName));
  // No spellchecker: it would download Hunspell dictionaries from Google.
  ses.setSpellCheckerEnabled(false);

  ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const requesting = details?.requestingUrl || webContents?.getURL() || '';
    callback(ALLOWED_PERMISSIONS.has(permission) && sameSite(requesting, base));
  });

  ses.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    return ALLOWED_PERMISSIONS.has(permission) && sameSite(requestingOrigin, base);
  });

  if (server.allowInvalidCert && host) {
    // Accept a bad certificate only for the exact host the user configured.
    ses.setCertificateVerifyProc((request, callback) => {
      callback(request.hostname === host ? 0 : -3);
    });
  } else {
    ses.setCertificateVerifyProc(null);
  }

  return ses;
}

/** Queries Foundry's public /api/status endpoint. */
async function fetchStatus(server, appName) {
  const ses = configureSession(server, appName);
  try {
    const res = await ses.fetch(`${server.url}/api/status`, {
      signal: AbortSignal.timeout(6000),
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) return { online: true, foundry: false, httpStatus: res.status };
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not Foundry, or behind a login page */ }
    if (!json || typeof json !== 'object') return { online: true, foundry: false };
    return {
      online: true,
      foundry: true,
      active: Boolean(json.active),
      version: json.version || null,
      world: json.world || null,
      system: json.system || null,
      systemVersion: json.systemVersion || null,
      users: Number.isFinite(json.users) ? json.users : null
    };
  } catch (err) {
    return { online: false, error: err?.name === 'TimeoutError' ? 'timeout' : String(err?.message || err) };
  }
}

module.exports = {
  ALLOWED_PERMISSIONS,
  partitionFor,
  sessionFor,
  configureSession,
  fetchStatus,
  safeUrl,
  originOf,
  sameSite,
  siteOf,
  stripUserAgent
};
