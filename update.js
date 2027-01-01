'use strict';
// Android app only: asks GitHub for a newer version (update.json next to Revise.apk), or first the user's own laptop if an address is set. Java downloads and checks it (Update.java) and installs it once the app is left.
const canUpdate = !!native?.updateCheck; let upd = { state: '', version: 0, text: '' }, updSource = 'github';
window.nativeUpdate = (state, version, text) => {
  if (state === 'error' && /laptop does not answer/.test(text)) { if (updSource !== 'github') return updateCheck('github'); text = 'GitHub cannot be reached. Is there internet?'; }
  const was = upd; upd = { state, version, text }; if (state !== 'busy') try { localStorage.updateAt = Date.now(); } catch { }
  if (state === 'ready' && !(was.state === 'ready' && was.version === version)) toast(native.updateAllowed() ? `Version 1.${version} is ready. It installs when you leave the app.` : `Version 1.${version} is ready. See Settings > App updates.`);
  if (route().page === 'update') render();
};
const updateBusy = () => ankiBusy ? 1 : 0;       // asked by Java: an update must not cut off an exchange
function updateCheck(from = localStorage.updateFrom || 'github') { if (canUpdate && !localStorage.updateOff) { updSource = from; native.updateCheck(from); } }
// what the user types -> full address; the laptop's Tailscale name only
function updateAddress(t) { const m = /^(?:https:\/\/)?([\w-]+(?:\.[\w-]+)*\.ts\.net)(:\d{2,5})?\/*$/i.exec(t.trim()); return m ? `https://${m[1].toLowerCase()}${m[2] || ':8443'}` : null; }
function updatePage() {
  if (!canUpdate) return up('#/set', 'Settings') + title('App updates', 'The web app updates by itself. This page is for the Android app.');
  const from = localStorage.updateFrom, at = +localStorage.updateAt, s = upd.state, allowed = native.updateAllowed(), off = localStorage.updateOff, head = up('#/set', 'Settings') + title('App updates', `You have version 1.${native.version()}.`);
  if (off) return head + '<p class="note">Revise does not look for new versions.</p><button class="wide go" data-do="updateOn">Look for updates again</button>';
  const now = { busy: 'Looking for a new version…', none: 'You have the newest version.', ready: `Version 1.${upd.version} is ready.${allowed ? ' It installs when you leave the app.' : ''}`, error: esc(upd.text) }[s] || '';
  return head + `<section class="step"><p>Looks when you open the app: ${from ? `first on ${esc(from.replace('https://', ''))}, then on GitHub` : 'on GitHub'}.</p><p role="status">${now || (at ? `Last look: ${ago(at)}` : '')}</p>${s === 'ready' ? '<button class="wide go" data-do="updateNow">Install now</button>' : `<button class="wide go" data-do="updateLook" ${s === 'busy' ? 'disabled' : ''}>Look for updates</button>`}</section>
    ${allowed ? '' : '<h2>One permission</h2><p>Android asks once whether Revise may install its own updates.</p><button class="wide go" data-do="updateAllow">Allow updates</button>'}
    <h2>Good to know</h2><p>Your cards and progress stay. Android installs only versions signed with the same key as this one.</p>
    <h2>From my own laptop first</h2>${from ? '<button class="wide" data-do="updateHub">Use only GitHub</button>' : '<p class="soft">Only if you build Revise yourself and share it through Tailscale.</p><label class="field">Address of your laptop<input type="text" id="u-a" placeholder="laptop.name.ts.net:8443" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false"></label><button class="wide" data-do="updateFrom">Use this address first</button>'}
    <h2>Turn off</h2><button class="wide" data-do="updateOff">Stop looking for updates</button>`;
}
Object.assign(ACTIONS, {
  updateFrom() { const a = updateAddress(document.getElementById('u-a').value); if (!a) return toast('The address looks like laptop.name.ts.net:8443.'); localStorage.updateFrom = a; updateCheck(); render(); },
  updateHub() { localStorage.removeItem('updateFrom'); updateCheck(); render(); }, updateOn() { localStorage.removeItem('updateOff'); updateCheck(); render(); },
  updateLook: () => updateCheck(), updateNow: () => native.updateNow(), updateAllow: () => native.updateAllow(),
  updateOff() { localStorage.updateOff = 1; native.updateForget(); upd = { state: '' }; render(); },
});
if (canUpdate) {
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (route().page === 'update') render(); if (Date.now() - (+localStorage.updateAt || 0) > 3600000) updateCheck(); });
  const v = String(native.version()); if (localStorage.version && localStorage.version !== v) setTimeout(() => toast(`Revise is now version 1.${v}.`), 1200); localStorage.version = v;
}
