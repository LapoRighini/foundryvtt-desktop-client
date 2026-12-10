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
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.2-6.5a1 1 0 0 0 0-1.8L9.5 4.6A1 1 0 0 0 8 5.5z"/></svg>',
  rocket: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 15c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1-.1-2.9a2.1 2.1 0 0 0-2.9-.1z"/><path d="M12 15 9 12a22 22 0 0 1 2-4A12.9 12.9 0 0 1 22 2c0 2.7-.8 7.5-6 11a22.4 22.4 0 0 1-4 2z"/><path d="M9 12H4s.6-3 2-4c1.6-1.1 5 0 5 0M12 15v5s3-.6 4-2c1.1-1.6 0-5 0-5"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/></svg>',
  upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 21h14"/></svg>',
  disk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/><path d="M6 16h.01M10 16h.01"/></svg>',
  setup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 4v5"/></svg>'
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
// Servers and their worlds
// ---------------------------------------------------------------------------

const installStats = new Map();

function formatDate(value) {
  if (!value) return '';
  const d = typeof value === 'number' ? new Date(value) : new Date(String(value));
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(info.locale, { dateStyle: 'medium' }).format(d);
  } catch {
    return d.toLocaleDateString();
  }
}

function formatBytes(n) {
  if (!n) return '0 MB';
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} GB`;
  return `${Math.max(0.1, n / 1024 ** 2).toFixed(1)} MB`;
}

function assetUrl(server, p) {
  if (!p) return null;
  if (/^https?:\/\//i.test(p)) return p;
  return `${server.url}/${String(p).replace(/^\/+/, '')}`;
}

function prettyId(id) {
  return String(id || '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function statusBadge(st) {
  const node = el('span', { class: 'status' });
  if (!st || st.checking) { node.classList.add('checking'); node.textContent = tr('statusChecking'); return node; }
  if (!st.online) { node.classList.add('offline'); node.textContent = tr('statusOffline'); node.title = st.error || ''; return node; }
  if (st.foundry && !st.active) { node.classList.add('idle'); node.textContent = tr('statusNoWorld'); return node; }
  node.classList.add('online');
  node.textContent = st.version ? `${tr('statusOnline')} · ${tr('statusVersion', { v: st.version })}` : tr('statusOnline');
  return node;
}

/** Known worlds of a server, with the running one first. */
function worldsOf(server, st) {
  const list = (server.worlds || []).map((w) => ({ ...w }));
  const activeId = st && st.online && st.active ? st.world : null;
  if (activeId && !list.some((w) => w.id === activeId)) {
    list.push({ id: activeId, title: prettyId(activeId) || tr('worldUnknownTitle'), system: st.system || null });
  }
  for (const w of list) w.active = Boolean(activeId && w.id === activeId);
  const time = (w) => Math.max(Number(w.playedHere) || 0, Date.parse(w.lastPlayed || '') || 0);
  return list.sort((a, b) => (b.active - a.active) || (time(b) - time(a)) || a.title.localeCompare(b.title));
}

function closeMenu() {
  if (openMenu) { openMenu.remove(); openMenu = null; }
}

function menuButton(iconName, label, onclick, cls) {
  return el('button', { type: 'button', role: 'menuitem', class: cls, onclick: () => { closeMenu(); onclick(); } }, [icon(iconName), label]);
}

function showServerMenu(anchor, server) {
  const wasOpen = openMenu && openMenu.dataset.for === server.id;
  closeMenu();
  if (wasOpen) return;
  const items = [
    menuButton('refresh', tr('refresh'), () => refreshStatus(server.id)),
    menuButton('setup', tr('openSetup'), () => api.openSetup(server.id)),
    menuButton('download', tr('exportThis'), () => openExport([server])),
    el('hr'),
    menuButton('disk', tr('clearInstall'), async () => {
      await api.clearInstall(server.id);
      toast(tr('installCleared'));
      updateInstallStats(server.id);
    }),
    menuButton('broom', tr('clearData'), async () => {
      await api.clearData(server.id);
      toast(tr('dataCleared'));
      updateInstallStats(server.id);
    }),
    el('hr'),
    menuButton('trash', tr('delete'), async () => {
      if (await confirmDialog(tr('confirmDelete', { name: server.name }), tr('delete'))) {
        await api.deleteServer(server.id);
        statuses.delete(server.id);
        toast(tr('deleted'));
        await loadServers();
      }
    }, 'danger')
  ];
  const menu = el('div', { class: 'menu', role: 'menu', 'data-for': server.id }, items);
  anchor.closest('.server-head').append(menu);
  openMenu = menu;
  menu.querySelector('button')?.focus();
}

async function play(server, world, button) {
  const st = statuses.get(server.id);
  button?.setAttribute('disabled', '');
  try {
    if (world.active || !server.hasAdminKey) {
      await api.connect(server.id);
      return;
    }
    if (st && st.online && st.active && st.world !== world.id) {
      const current = (server.worlds || []).find((w) => w.id === st.world);
      const activeTitle = current ? current.title : prettyId(st.world);
      const text = st.users
        ? tr('launchConfirm', { active: activeTitle, players: st.users, target: world.title })
        : tr('launchConfirmIdle', { active: activeTitle, target: world.title });
      if (!(await confirmDialog(text, tr('launch')))) return;
    }
    await api.launchWorld(server.id, world.id);
  } finally {
    setTimeout(() => button?.removeAttribute('disabled'), 1500);
  }
}

function worldCard(server, world, st) {
  const online = st && st.online;
  const canLaunch = online && server.hasAdminKey;
  const cover = el('div', { class: 'cover' });
  const src = assetUrl(server, world.background);
  if (src) {
    const img = el('img', { src, alt: '', loading: 'lazy', draggable: 'false' });
    img.addEventListener('error', () => img.remove());
    cover.append(img);
  }
  cover.append(icon('dice', 'cover-mark'));
  const badge = el('span', { class: `world-state ${world.active ? 'on' : 'off'}` });
  badge.textContent = world.active
    ? (Number.isFinite(st?.users) ? `${tr('worldActive')} · ${tr('statusPlayers', { n: st.users })}` : tr('worldActive'))
    : tr('worldInactive');
  cover.append(badge);

  const meta = [];
  const sys = world.systemTitle || world.system;
  if (sys) meta.push(el('span', { class: 'chip', title: sys }, [icon('dice'), sys]));
  const when = formatDate(world.playedHere || world.lastPlayed);
  if (when) meta.push(el('span', { class: 'when', text: `${tr('lastUsed')}: ${when}` }));

  let action;
  if (world.active) {
    action = el('button', { class: 'btn primary', type: 'button', disabled: !online }, [icon('play'), tr('play')]);
  } else if (canLaunch) {
    action = el('button', { class: 'btn', type: 'button' }, [icon('rocket'), tr('launch')]);
  } else {
    action = el('button', { class: 'btn', type: 'button', disabled: true, title: online ? tr('askGm') : '' }, [tr(server.hasAdminKey ? 'worldInactive' : 'askGm')]);
  }
  action.addEventListener('click', () => play(server, world, action));

  const card = el('article', { class: `world${world.active ? ' is-active' : ''}${online ? '' : ' is-offline'}`, tabindex: '0', 'data-world': world.id }, [
    cover,
    el('div', { class: 'world-body' }, [
      el('h3', { class: 'world-title', text: world.title, title: world.title }),
      el('div', { class: 'world-meta' }, meta),
      el('div', { class: 'world-actions' }, [action])
    ])
  ]);
  const activate = () => { if (!action.disabled) action.click(); };
  card.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) activate(); });
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === card) activate(); });
  return card;
}

function renderServer(server) {
  const st = statuses.get(server.id);
  const section = el('section', { class: 'server', 'data-id': server.id });

  const userBits = [];
  if (server.username) {
    userBits.push(el('span', { class: 'who' }, [icon('user'), server.username]));
    if (server.autoLogin) userBits.push(el('span', { class: 'badge', text: tr('autoLogin') }));
  }
  const stats = installStats.get(server.id);
  if (stats && stats.bytes) userBits.push(el('span', { class: 'installed' }, [icon('disk'), tr('installedSize', { size: formatBytes(stats.bytes) })]));

  const actions = [];
  if (server.hasAdminKey) {
    actions.push(el('button', {
      class: 'btn ghost small', type: 'button',
      onclick: (e) => refreshWorlds(server, e.currentTarget)
    }, [icon('refresh'), tr('refreshWorlds')]));
  }
  actions.push(
    el('button', { class: 'btn ghost icon-only', type: 'button', title: tr('edit'), 'aria-label': tr('edit'), onclick: () => openServerDialog(server) }, [icon('edit')]),
    el('button', {
      class: 'btn ghost icon-only', type: 'button', title: tr('more'), 'aria-label': tr('more'), 'aria-haspopup': 'menu',
      onclick: (e) => { e.stopPropagation(); showServerMenu(e.currentTarget, server); }
    }, [icon('more')])
  );

  section.append(el('header', { class: 'server-head' }, [
    el('div', { class: 'server-id' }, [
      el('div', { class: 'server-line' }, [el('h2', { text: server.name }), statusBadge(st)]),
      el('div', { class: 'server-sub' }, [el('span', { class: 'server-url', text: server.url, title: server.url }), ...userBits])
    ]),
    el('div', { class: 'server-actions' }, actions)
  ]));

  const worlds = worldsOf(server, st);
  if (worlds.length) {
    section.append(el('div', { class: 'worlds' }, worlds.map((w) => worldCard(server, w, st))));
    if (server.hasAdminKey && st && st.online && st.active && !server.worldsCheckedAt) {
      section.append(el('p', { class: 'note', text: tr('worldsActiveOnly') }));
    }
  } else if (st && !st.checking) {
    const box = el('div', { class: 'no-worlds' }, [
      el('strong', { text: st.online ? tr('noWorldsTitle') : tr('statusOffline') }),
      el('span', { text: st.online ? tr(server.hasAdminKey ? 'noWorldsAdmin' : 'noWorldsPlayer') : (st.error || '') })
    ]);
    if (st.online && server.hasAdminKey) {
      box.append(el('button', { class: 'btn primary small', type: 'button', onclick: (e) => refreshWorlds(server, e.currentTarget) }, [icon('refresh'), tr('refreshWorlds')]));
    } else if (st.online) {
      box.append(el('button', { class: 'btn small', type: 'button', onclick: () => api.connect(server.id) }, [icon('play'), tr('connect')]));
    }
    section.append(box);
  }
  return section;
}

function render() {
  closeMenu();
  const list = $('#server-list');
  list.replaceChildren(...servers.map(renderServer));
  $('#empty').hidden = servers.length > 0;
  list.hidden = servers.length === 0;
  $('#btn-export').disabled = servers.length === 0;
}

function updateServer(id) {
  const server = servers.find((s) => s.id === id);
  const old = document.querySelector(`.server[data-id="${CSS.escape(id)}"]`);
  if (!server || !old) return;
  if (openMenu && openMenu.dataset.for === id) closeMenu();
  old.replaceWith(renderServer(server));
}

async function updateInstallStats(id) {
  const stats = await api.installStats(id).catch(() => null);
  installStats.set(id, stats);
  updateServer(id);
}

async function refreshStatus(id) {
  statuses.set(id, { checking: true });
  updateServer(id);
  const st = await api.status(id).catch((err) => ({ online: false, error: String(err) }));
  statuses.set(id, st);
  updateServer(id);
}

async function refreshWorlds(server, button) {
  button?.setAttribute('disabled', '');
  try {
    const result = await api.refreshWorlds(server.id);
    if (result?.error) {
      toast(tr(`adminError_${result.error}`));
    } else if (result?.worldActive) {
      toast(tr('worldsActiveOnly'));
    } else {
      toast(tr('worldsUpdated'));
    }
    servers = await api.listServers();
    await refreshStatus(server.id);
  } finally {
    button?.removeAttribute('disabled');
  }
}

function refreshAll() {
  for (const s of servers) {
    refreshStatus(s.id);
    updateInstallStats(s.id);
  }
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

  const key = form.elements.adminKey;
  key.placeholder = server?.hasAdminKey ? tr('adminKeyKeep') : tr('adminKeyPlaceholder');
  $('#clear-key-row').hidden = !server?.hasAdminKey;
  key.disabled = !info.storage.available;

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
    adminKey: f.adminKey.value,
    clearAdminKey: f.clearAdminKey.checked,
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

function confirmDialog(text, okLabel) {
  return new Promise((resolve) => {
    const dlg = $('#dlg-confirm');
    $('#confirm-text').textContent = text;
    $('#confirm-ok').textContent = okLabel || tr('delete');
    $('#confirm-ok').className = okLabel && okLabel !== tr('delete') ? 'btn primary' : 'btn danger';
    dlg.returnValue = '';
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true });
    dlg.showModal();
  });
}

// ---------------------------------------------------------------------------
// Export / import
// ---------------------------------------------------------------------------

let exportIds = null;

function openExport(list) {
  const chosen = list || servers;
  if (!chosen.length) return;
  exportIds = list ? list.map((s) => s.id) : null;
  const form = $('#form-export');
  form.reset();
  $('#export-pass').hidden = true;
  $('#export-error').textContent = '';
  $('#export-title').textContent = chosen.length === 1
    ? tr('exportTitleOne', { name: chosen[0].name })
    : tr('exportTitleAll', { n: chosen.length });
  $('#dlg-export').showModal();
}

async function submitExport(event) {
  event.preventDefault();
  const f = event.currentTarget.elements;
  const result = await api.exportServers(exportIds, {
    includeSecrets: f.includeSecrets.checked,
    passphrase: f.passphrase.value,
    passphraseRepeat: f.passphraseRepeat.value
  });
  if (result?.error) { $('#export-error').textContent = tr(result.error); return; }
  if (result?.cancelled) return;
  $('#dlg-export').close();
  toast(tr(result.secrets ? 'exportedSecrets' : 'exported', { n: result.count, file: result.file }));
}

let importToken = null;

async function startImport(filePath) {
  const result = await api.importPick(filePath);
  if (!result || result.cancelled) return;
  if (result.error) { toast(tr(result.error)); return; }
  importToken = result.token;
  const form = $('#form-import');
  form.reset();
  $('#import-error').textContent = '';
  $('#import-from').textContent = tr('importFrom', { file: result.file });
  $('#import-list').replaceChildren(...result.servers.map((s) => el('li', {}, [
    el('div', { class: 'import-name' }, [
      el('strong', { text: s.name }),
      el('span', { class: `badge${s.update ? ' warn' : ''}`, text: tr(s.update ? 'importUpdate' : 'importNew') })
    ]),
    el('small', { text: s.username ? `${s.url} · ${s.username}` : s.url })
  ])));
  $('#import-pass').hidden = !result.hasSecrets;
  $('#dlg-import').showModal();
  if (result.hasSecrets) form.elements.passphrase.focus();
}

async function submitImport(event) {
  event.preventDefault();
  const f = event.currentTarget.elements;
  const result = await api.importApply(importToken, { passphrase: f.passphrase.value });
  if (result?.error) {
    $('#import-error').textContent = tr(result.error);
    if (result.error === 'badPassphrase') f.passphrase.select();
    return;
  }
  $('#dlg-import').close();
  toast(result.secretsSkipped ? tr('importedNoSecrets') : tr('imported', { added: result.added, updated: result.updated }));
  await loadServers();
}

function wireDragAndDrop() {
  const overlay = $('#drop-overlay');
  let depth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  document.addEventListener('dragenter', (e) => {
    if (!hasFiles(e) || document.querySelector('dialog[open]')) return;
    depth += 1;
    overlay.hidden = false;
  });
  document.addEventListener('dragleave', () => {
    depth = Math.max(0, depth - 1);
    if (!depth) overlay.hidden = true;
  });
  document.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    depth = 0;
    overlay.hidden = true;
    const file = e.dataTransfer?.files?.[0];
    if (!file || document.querySelector('dialog[open]')) return;
    const filePath = api.pathForFile(file);
    if (filePath) startImport(filePath);
  });
}

// ---------------------------------------------------------------------------
// Updates
// ---------------------------------------------------------------------------

let update = null;

function updateStatusText(st) {
  return tr(`updateStatus_${st.status}`, {
    current: st.current,
    version: st.version || '',
    percent: st.percent || 0,
    error: st.error || ''
  });
}

function renderUpdate(st) {
  update = st;
  const status = $('#update-status');
  if (status) status.textContent = updateStatusText(st);

  const banner = $('#update-banner');
  const actions = $('#update-actions');
  const show = ['available', 'downloading', 'ready'].includes(st.status);
  banner.hidden = !show;
  if (!show) return;
  $('#update-title').textContent = updateStatusText(st);
  const linux = st.kind === 'deb' || st.kind === 'pacman';
  let hint = '';
  const buttons = [];
  if (!st.selfUpdating) {
    hint = tr('updateManualHint', { kind: tr(`updateKind_${st.kind}`) });
    buttons.push(el('button', { class: 'btn primary small', type: 'button', onclick: () => api.updater.install() }, [tr('updateOpenPage')]));
  } else if (st.status === 'available') {
    buttons.push(el('button', { class: 'btn primary small', type: 'button', onclick: () => api.updater.download() }, [icon('download'), tr('updateDownload')]));
  } else if (st.status === 'ready') {
    hint = tr(linux ? 'updateReadyHintManual' : 'updateReadyHintAuto');
    buttons.push(el('button', { class: 'btn primary small', type: 'button', onclick: () => api.updater.install() }, [tr(linux ? 'updateInstall' : 'updateRestart')]));
  }
  $('#update-hint').textContent = hint;
  $('#update-hint').hidden = !hint;
  actions.replaceChildren(...buttons);
  banner.classList.toggle('busy', st.status === 'downloading');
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
  $('#btn-import').addEventListener('click', () => startImport());
  $('#btn-import-empty').addEventListener('click', () => startImport());
  $('#btn-export').addEventListener('click', () => openExport(null));
  $('#form-export').addEventListener('submit', submitExport);
  $('#form-import').addEventListener('submit', submitImport);
  $('#form-export').elements.includeSecrets.addEventListener('change', (e) => {
    $('#export-pass').hidden = !e.currentTarget.checked;
    if (e.currentTarget.checked) $('#form-export').elements.passphrase.focus();
  });
  wireDragAndDrop();
  api.onUpdaterState(renderUpdate);
  $('#btn-update-check').addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try { renderUpdate(await api.updater.check()); } finally { e.currentTarget.disabled = false; }
  });
  setInterval(() => { if (!document.hidden && !document.querySelector('dialog[open]')) refreshAll(); }, 60_000);
}

async function boot() {
  info = await api.info();
  S = info.strings;
  applyStrings();
  wire();
  renderUpdate(await api.updater.get());
  await loadServers();
  const first = document.querySelector('.world');
  if (first) first.focus();
}

boot();
