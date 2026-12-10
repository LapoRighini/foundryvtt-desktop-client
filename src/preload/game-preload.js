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
  return (
    scope.querySelector('button[name="join"]') ||
    scope.querySelector('button[data-action="join"]') ||
    [...scope.querySelectorAll('button[type="submit"]')].find(
      (b) => !/shutdown|setup|return/i.test(`${b.name} ${b.dataset.action || ''}`)
    ) ||
    null
  );
}

async function autoLogin() {
  if (!JOIN_PATH.test(location.pathname)) return;
  const creds = await ipcRenderer.invoke('game:autologin').catch(() => null);
  if (!creds || !creds.username) return;

  const select = await waitFor('select[name="userid"]', 15000);
  if (!select || !pickUser(select, creds.username)) return;

  const password = (select.form || document).querySelector('input[name="password"]');
  if (password) {
    password.value = creds.password || '';
    fire(password, 'input');
    fire(password, 'change');
  }
  if (!creds.submit) {
    password?.focus();
    return;
  }

  const button = findJoinButton(select.form);
  // Give Foundry's own listeners a moment to process the change events.
  setTimeout(() => {
    if (button && !button.disabled) button.click();
    else if (select.form?.requestSubmit) select.form.requestSubmit();
  }, 150);
}

window.addEventListener('DOMContentLoaded', () => { autoLogin(); }, { once: true });
