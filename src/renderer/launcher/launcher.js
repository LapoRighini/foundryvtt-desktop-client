'use strict';

/* global fvtt */
const api = window.fvtt;

const ICONS = {
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  world: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  dice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 2 21 7v10l-9 5-9-5V7z"/><path d="M12 6.5 16.8 15H7.2z"/></svg>',
  people: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/></svg>',
  tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.3"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>',
  broom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4 20 10M8 10l6 6M3 21l5-11 6 6z"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.2-6.5a1 1 0 0 0 0-1.8L9.5 4.6A1 1 0 0 0 8 5.5z"/></svg>'
};

let S = {};
let info = null;
let servers = [];
const statuses = new Map();
let openMenu = null;

const $ = (sel, root = document) => root.querySelector(sel);

function tr(key, vars) {
  let s = S[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

function icon(name, cls = 'ico') {
  const span = document.createElement('span');
  span.className = cls;
  span.innerHTML = ICONS[name] || '';
  return span;
}

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(children)) if (c) node.append(c);
  return node;
}

let toastTimer = null;
function toast(message) {
  const t = $('#toast');
  t.textContent = message;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

// ---------------------------------------------------------------------------
// Static strings
// ---------------------------------------------------------------------------

function applyStrings() {
  document.documentElement.lang = info.locale;
  for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = tr(node.dataset.i18n);
  for (const node of document.querySelectorAll('[data-i18n-placeholder]')) node.placeholder = tr(node.dataset.i18nPlaceholder);
  for (const node of document.querySelectorAll('[data-i18n-title]')) {
    node.title = tr(node.dataset.i18nTitle);
    node.setAttribute('aria-label', node.title);
  }
  for (const node of document.querySelectorAll('[data-icon]')) node.innerHTML = ICONS[node.dataset.icon] || '';
  $('#btn-settings').append(icon('gear'));
  $('#btn-refresh').append(icon('refresh'));
  $('#app-name').textContent = info.name;
  $('#version').textContent = `v${info.version}`;
  document.title = info.name;
  if (info.platform !== 'linux') $('#row-x11').hidden = true;
}

// ---------------------------------------------------------------------------
// Server list
// ---------------------------------------------------------------------------

function formatDate(ts) {
  try {
    return new Intl.DateTimeFormat(info.locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString();
  }
}

function statusBadge(st) {
  const node = el('span', { class: 'status' });
  if (!st || st.checking) { node.classList.add('checking'); node.textContent = tr('statusChecking'); return node; }
  if (!st.online) { node.classList.add('offline'); node.textContent = tr('statusOffline'); node.title = st.error || ''; return node; }
  if (st.foundry && !st.active) { node.classList.add('idle'); node.textContent = tr('statusNoWorld'); return node; }
  node.classList.add('online');
  node.textContent = tr('statusOnline');
  return node;
}

function metaChips(st) {
  const chips = [];
  if (!st || !st.online || !st.foundry) return chips;
  if (st.world) chips.push(el('span', { class: 'chip world', title: st.world }, [icon('world'), st.world]));
  if (st.system) {
    const label = st.systemVersion ? `${st.system} ${st.systemVersion}` : st.system;
    chips.push(el('span', { class: 'chip', title: label }, [icon('dice'), label]));
  }
  if (st.active && Number.isFinite(st.users)) chips.push(el('span', { class: 'chip' }, [icon('people'), tr('statusPlayers', { n: st.users })]));
  if (st.version) chips.push(el('span', { class: 'chip', title: 'Foundry VTT' }, [icon('tag'), tr('statusVersion', { v: st.version })]));
  return chips;
}

function closeMenu() {
  if (openMenu) { openMenu.remove(); openMenu = null; }
}

function showCardMenu(card, server) {
  const wasOpen = openMenu && openMenu.dataset.for === server.id;
  closeMenu();
  if (wasOpen) return;
  const menu = el('div', { class: 'menu', role: 'menu', 'data-for': server.id }, [
    el('button', { type: 'button', role: 'menuitem', onclick: () => { closeMenu(); refreshStatus(server.id); } }, [icon('refresh'), tr('refresh')]),
    el('button', {
      type: 'button',
      role: 'menuitem',
      onclick: async () => { closeMenu(); await api.clearCache(server.id); toast(tr('cacheCleared')); }
    }, [icon('broom'), tr('clearCache')]),
    el('button', {
      type: 'button',
      role: 'menuitem',
      onclick: async () => { closeMenu(); await api.clearData(server.id); toast(tr('dataCleared')); }
    }, [icon('broom'), tr('clearData')]),
    el('hr'),
    el('button', {
      type: 'button',
      role: 'menuitem',
      class: 'danger',
      onclick: async () => {
        closeMenu();
        if (await confirmDialog(tr('confirmDelete', { name: server.name }))) {
          await api.deleteServer(server.id);
          statuses.delete(server.id);
          toast(tr('deleted'));
          await loadServers();
        }
      }
    }, [icon('trash'), tr('delete')])
  ]);
  card.append(menu);
  openMenu = menu;
  menu.querySelector('button')?.focus();
}

async function connect(server, card) {
  card?.classList.add('connecting');
  try {
    await api.connect(server.id);
  } finally {
    setTimeout(() => card?.classList.remove('connecting'), 1200);
  }
}

function renderCard(server) {
  const st = statuses.get(server.id);
  const card = el('article', { class: 'card', tabindex: '0', 'data-id': server.id });

  card.append(
    el('div', { class: 'card-head' }, [
      el('div', { class: 'card-id' }, [
        el('div', { class: 'card-title', text: server.name }),
        el('div', { class: 'card-url', text: server.url, title: server.url })
      ]),
      statusBadge(st)
    ]),
    el('div', { class: 'meta' }, metaChips(st))
  );

  const userBits = [];
  if (server.username) {
    userBits.push(icon('user'), el('span', { text: server.username }));
    if (server.autoLogin) userBits.push(el('span', { class: 'badge', text: tr('autoLogin') }));
  }
  if (server.lastUsed) {
    userBits.push(el('span', { class: 'spacer-auto', text: `${server.username ? '· ' : ''}${tr('lastUsed')}: ${formatDate(server.lastUsed)}` }));
  }
  card.append(el('div', { class: 'user-line' }, userBits));

  card.append(
    el('div', { class: 'card-actions' }, [
      el('button', { class: 'btn primary', type: 'button', onclick: () => connect(server, card) }, [icon('play'), tr('connect')]),
      el('button', { class: 'btn ghost icon-only', type: 'button', title: tr('edit'), 'aria-label': tr('edit'), onclick: () => openServerDialog(server) }, [icon('edit')]),
      el('button', {
        class: 'btn ghost icon-only',
        type: 'button',
        title: tr('more'),
        'aria-label': tr('more'),
        'aria-haspopup': 'menu',
        onclick: (e) => { e.stopPropagation(); showCardMenu(card, server); }
      }, [icon('more')])
    ])
  );

  card.addEventListener('dblclick', (e) => {
    if (e.target.closest('button, .menu')) return;
    connect(server, card);
  });
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target === card) connect(server, card);
  });
  return card;
}

function render() {
  closeMenu();
  const grid = $('#server-grid');
  grid.replaceChildren(...servers.map(renderCard));
  $('#empty').hidden = servers.length > 0;
  grid.hidden = servers.length === 0;
  $('#server-count').textContent = servers.length ? String(servers.length) : '';
}

function updateCard(id) {
  const server = servers.find((s) => s.id === id);
  const old = document.querySelector(`.card[data-id="${CSS.escape(id)}"]`);
  if (!server || !old) return;
  if (openMenu && openMenu.dataset.for === id) closeMenu();
  const hadFocus = document.activeElement === old;
  const fresh = renderCard(server);
  old.replaceWith(fresh);
  if (hadFocus) fresh.focus();
}

async function refreshStatus(id) {
  statuses.set(id, { checking: true });
  updateCard(id);
  const st = await api.status(id).catch((err) => ({ online: false, error: String(err) }));
  statuses.set(id, st);
  updateCard(id);
}

function refreshAll() {
  for (const s of servers) refreshStatus(s.id);
}

async function loadServers() {
  servers = await api.listServers();
  render();
  refreshAll();
}

// ---------------------------------------------------------------------------
// Server dialog
// ---------------------------------------------------------------------------

function openServerDialog(server) {
  const dlg = $('#dlg-server');
  const form = $('#form-server');
  form.reset();
  $('#server-error').textContent = '';
  for (const input of form.querySelectorAll('.invalid')) input.classList.remove('invalid');

  $('#server-title').textContent = server ? tr('editServer') : tr('addServer');
  form.elements.id.value = server?.id || '';
  form.elements.name.value = server?.name || '';
  form.elements.url.value = server?.url || '';
  form.elements.username.value = server?.username || '';
  form.elements.autoLogin.checked = server ? Boolean(server.autoLogin) : true;
  form.elements.allowInvalidCert.checked = Boolean(server?.allowInvalidCert);

  const pw = form.elements.password;
  pw.type = 'password';
  $('#btn-toggle-pw').textContent = tr('showPassword');
  pw.placeholder = server?.hasPassword ? tr('passwordKeep') : tr('passwordPlaceholder');
  $('#clear-pw-row').hidden = !server?.hasPassword;

  const warn = $('#storage-warning');
  warn.hidden = true;
  pw.disabled = false;
  if (!info.storage.available) {
    warn.textContent = tr('noStorage');
    warn.hidden = false;
    pw.disabled = true;
  } else if (info.storage.weak) {
    warn.textContent = tr('weakStorage');
    warn.hidden = false;
  }

  dlg.showModal();
  form.elements.name.focus();
}

async function submitServer(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const f = form.elements;
  const payload = {
    id: f.id.value || undefined,
    name: f.name.value,
    url: f.url.value,
    username: f.username.value,
    password: f.password.value,
    clearPassword: f.clearPassword.checked,
    autoLogin: f.autoLogin.checked,
    allowInvalidCert: f.allowInvalidCert.checked
  };
  for (const input of form.querySelectorAll('.invalid')) input.classList.remove('invalid');

  const result = await api.saveServer(payload);
  if (result?.error) {
    $('#server-error').textContent = tr(result.error);
    const field = result.error === 'invalidUrl' ? f.url : result.error === 'requiredName' ? f.name : null;
    if (field) { field.classList.add('invalid'); field.focus(); }
    return;
  }
  $('#dlg-server').close();
  toast(tr('saved'));
  await loadServers();
}

// ---------------------------------------------------------------------------
// Settings dialog
// ---------------------------------------------------------------------------

async function openSettings() {
  const form = $('#form-settings');
  const settings = await api.getSettings();
  for (const [key, value] of Object.entries(settings)) {
    const field = form.elements[key];
    if (!field) continue;
    if (field.type === 'checkbox') field.checked = Boolean(value);
    else field.value = value;
  }
  $('#restart-banner').hidden = !info.restartNeeded;
  $('#dlg-settings').showModal();
}

async function saveSettings() {
  const form = $('#form-settings');
  const patch = {};
  for (const field of form.elements) {
    if (!field.name) continue;
    patch[field.name] = field.type === 'checkbox' ? field.checked : field.value;
  }
  const result = await api.setSettings(patch);
  info.restartNeeded = result.restartNeeded;
  $('#restart-banner').hidden = !result.restartNeeded;
  if (result.languageChanged) {
    location.reload();
    return;
  }
  toast(tr('saved'));
}

// ---------------------------------------------------------------------------
// Confirm dialog
// ---------------------------------------------------------------------------

function confirmDialog(text) {
  return new Promise((resolve) => {
    const dlg = $('#dlg-confirm');
    $('#confirm-text').textContent = text;
    dlg.returnValue = '';
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true });
    dlg.showModal();
  });
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

function wire() {
  $('#btn-add').addEventListener('click', () => openServerDialog(null));
  $('#btn-add-empty').addEventListener('click', () => openServerDialog(null));
  $('#btn-settings').addEventListener('click', openSettings);
  $('#btn-refresh').addEventListener('click', refreshAll);
  $('#form-server').addEventListener('submit', submitServer);
  $('#form-settings').addEventListener('change', saveSettings);
  $('#btn-restart').addEventListener('click', () => api.relaunch());
  $('#btn-toggle-pw').addEventListener('click', () => {
    const pw = $('#form-server').elements.password;
    const show = pw.type === 'password';
    pw.type = show ? 'text' : 'password';
    $('#btn-toggle-pw').textContent = show ? tr('hidePassword') : tr('showPassword');
  });
  for (const btn of document.querySelectorAll('[data-close]')) {
    btn.addEventListener('click', () => btn.closest('dialog').close());
  }
  document.addEventListener('click', (e) => {
    if (openMenu && !e.target.closest('.menu')) closeMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenu();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n' && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      openServerDialog(null);
    }
  });
  api.onRefresh(loadServers);
  setInterval(() => { if (!document.hidden && !document.querySelector('dialog[open]')) refreshAll(); }, 60_000);
}

async function boot() {
  info = await api.info();
  S = info.strings;
  applyStrings();
  wire();
  await loadServers();
  const first = document.querySelector('.card');
  if (first) first.focus();
}

boot();
