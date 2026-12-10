'use strict';

// Export / import of server lists as JSON files.
//
// Passwords and administrator keys are stored with the OS keychain of this
// computer, so they can't be copied as they are. When the user chooses to
// include them, they are re-encrypted with a passphrase (scrypt + AES-256-GCM)
// and the same passphrase is needed to import them. Without a passphrase the
// file holds no secrets at all.

const crypto = require('node:crypto');

const FORMAT = 'fvtt-desktop-client/servers';
const VERSION = 1;
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };
const MIN_PASSPHRASE = 6;

function deriveKey(passphrase, salt, params = SCRYPT) {
  return crypto.scryptSync(String(passphrase), salt, params.keylen, {
    N: params.N, r: params.r, p: params.p, maxmem: 64 * 1024 * 1024
  });
}

function encryptSecrets(secrets, passphrase) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(passphrase, salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(secrets), 'utf8'), cipher.final()]);
  return {
    kdf: 'scrypt', N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p,
    cipher: 'aes-256-gcm',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64')
  };
}

function decryptSecrets(blob, passphrase) {
  if (!blob || blob.kdf !== 'scrypt' || blob.cipher !== 'aes-256-gcm') throw new Error('badSecrets');
  const params = { N: Number(blob.N), r: Number(blob.r), p: Number(blob.p), keylen: 32 };
  if (![params.N, params.r, params.p].every((n) => Number.isInteger(n) && n > 0) || params.N > 1 << 20) {
    throw new Error('badSecrets');
  }
  const key = deriveKey(passphrase, Buffer.from(blob.salt, 'base64'), params);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(blob.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(blob.tag, 'base64'));
  try {
    const text = Buffer.concat([decipher.update(Buffer.from(blob.data, 'base64')), decipher.final()]).toString('utf8');
    return JSON.parse(text);
  } catch {
    throw new Error('badPassphrase');
  }
}

/**
 * servers: stored server records; secretsOf(server) -> { password, adminKey }.
 * Returns the file content as a string.
 */
function buildExport(servers, { appVersion, includeSecrets = false, passphrase = '', secretsOf } = {}) {
  if (includeSecrets && String(passphrase).length < MIN_PASSPHRASE) throw new Error('shortPassphrase');
  const list = servers.map((s) => ({
    name: s.name,
    url: s.url,
    username: s.username || '',
    autoLogin: Boolean(s.autoLogin),
    allowInvalidCert: Boolean(s.allowInvalidCert)
  }));
  const out = {
    format: FORMAT,
    version: VERSION,
    app: appVersion || null,
    exportedAt: new Date().toISOString(),
    servers: list
  };
  if (includeSecrets && secretsOf) {
    const secrets = servers.map((s) => {
      const x = secretsOf(s) || {};
      return { password: x.password || '', adminKey: x.adminKey || '' };
    });
    if (secrets.some((x) => x.password || x.adminKey)) out.secrets = encryptSecrets(secrets, passphrase);
  }
  return `${JSON.stringify(out, null, 2)}\n`;
}

/** Validates a file and returns { servers, hasSecrets, raw }. Throws 'badFile'. */
function parseImport(text, normalizeUrl) {
  let data;
  try { data = JSON.parse(String(text).replace(/^﻿/, '')); } catch { throw new Error('badFile'); }
  // A single server object is accepted too (e.g. hand-written).
  if (data && !Array.isArray(data.servers) && data.url) data = { format: FORMAT, version: VERSION, servers: [data] };
  if (!data || typeof data !== 'object' || !Array.isArray(data.servers)) throw new Error('badFile');
  if (data.format && data.format !== FORMAT) throw new Error('badFile');
  if (Number(data.version) > VERSION) throw new Error('newerFile');

  const servers = [];
  data.servers.forEach((s, index) => {
    if (!s || typeof s !== 'object') return;
    let url;
    try { url = normalizeUrl(s.url); } catch { return; }
    servers.push({
      index,
      name: String(s.name || url).trim().slice(0, 80) || url,
      url,
      username: String(s.username || '').trim().slice(0, 120),
      autoLogin: Boolean(s.autoLogin),
      allowInvalidCert: Boolean(s.allowInvalidCert)
    });
  });
  if (!servers.length) throw new Error('emptyFile');
  return { servers, hasSecrets: Boolean(data.secrets), secretsBlob: data.secrets || null };
}

function safeFileName(name) {
  const base = String(name || 'server')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 _.-]+/g, ' ').trim().replace(/\s+/g, '-').slice(0, 60);
  return base || 'server';
}

module.exports = { FORMAT, VERSION, MIN_PASSPHRASE, buildExport, parseImport, decryptSecrets, encryptSecrets, safeFileName };
