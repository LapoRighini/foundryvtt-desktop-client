'use strict';

// Runs in an isolated world inside the game window. The page itself can't
// see this code or the credentials it receives from the main process.

const { ipcRenderer } = require('electron');

const JOIN_PATH = /\/join\/?$/;

function waitFor(selector, timeoutMs) {
  return new Promise((resolve) => {
    const found = document.querySelector(selector);
    if (found) { resolve(found); return; }
    const observer = new MutationObserver(() => {
      const el = document.querySelector(selector);
      if (el) { observer.disconnect(); clearTimeout(timer); resolve(el); }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    const timer = setTimeout(() => { observer.disconnect(); resolve(null); }, timeoutMs);
  });
}

function fire(el, type) {
  el.dispatchEvent(new Event(type, { bubbles: true }));
}

function pickUser(select, username) {
  const wanted = username.trim().toLowerCase();
  const options = [...select.options];
  const match =
    options.find((o) => o.value === username) ||
    options.find((o) => o.textContent.trim().toLowerCase() === wanted);
  if (!match || match.disabled) return false;
  select.value = match.value;
  fire(select, 'input');
  fire(select, 'change');
  return true;
}

function findJoinButton(form) {
  const scope = form || document;
  const buttons = [...scope.querySelectorAll('button')];
  return (
    scope.querySelector('button[name="join"]') ||
    scope.querySelector('button[data-action="join"]') ||
    buttons.find((b) => /join game session|join/i.test(b.textContent || '') && !/setup/i.test(b.textContent || '')) ||
    [...scope.querySelectorAll('button[type="submit"]')].find(
      (b) => !/shutdown|setup|return/i.test(`${b.name} ${b.dataset.action || ''} ${b.textContent || ''}`)
    ) ||
    null
  );
}

function setText(input, value) {
  input.focus();
  input.value = value;
  fire(input, 'input');
  fire(input, 'change');
}

async function autoLogin() {
  if (!JOIN_PATH.test(location.pathname)) return;
  const creds = await ipcRenderer.invoke('game:autologin').catch(() => null);
  if (!creds || !creds.username) return;

  // Foundry up to 14.36x: <select name="userid">. From 14.367: <input name="username">.
  const user = await waitFor('select[name="userid"], input[name="username"]', 15000);
  if (!user) return;
  const form = user.form || user.closest('form, section') || document;
  const isSelect = user.tagName === 'SELECT';
  if (isSelect) {
    if (!pickUser(user, creds.username)) return;
  } else {
    setText(user, creds.username);
  }

  const password = form.querySelector('input[name="password"]')
    || form.querySelector('input[type="password"]:not([name="adminPassword"]):not([name="adminKey"])');
  if (password) setText(password, creds.password || '');
  // Some builds re-render the user field when the password changes.
  if (!isSelect && user.isConnected && user.value !== creds.username) setText(user, creds.username);

  if (!creds.submit) {
    password?.focus();
    return;
  }

  const button = findJoinButton(user.form || null);
  // Give Foundry's own listeners a moment to process the change events.
  setTimeout(() => {
    if (button && !button.disabled) button.click();
    else if (user.form?.requestSubmit) user.form.requestSubmit();
  }, 150);
}

window.addEventListener('DOMContentLoaded', () => { autoLogin(); }, { once: true });
