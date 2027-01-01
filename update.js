'use strict';
// Android app only: asks the user's laptop for a newer version (update.json next to Revise.apk). Java downloads and checks it (Update.java) and installs it once the app is left.
const canUpdate = !!native?.updateCheck; let upd = { state: '', version: 0, text: '' };
window.nativeUpdate = (state, version, text) => {
  const was = upd; upd = { state, version, text }; if (state !== 'busy') try { localStorage.updateAt = Date.now(); } catch { }
  if (state === 'ready' && !(was.state === 'ready' && was.version === version)) toast(native.updateAllowed() ? `Version 1.${version} is ready. It installs when you leave the app.` : `Version 1.${version} is ready. See Settings > App updates.`);
  if (route().page === 'update') render();
};
const updateBusy = () => ankiBusy ? 1 : 0;       // asked by Java: an update must not cut off an exchange
function updateCheck() { if (canUpdate && localStorage.updateFrom) native.updateCheck(localStorage.updateFrom); }
// what the user types -> full address; the laptop's Tailscale name only
function updateAddress(t) { const m = /^(?:https:\/\/)?([\w-]+(?:\.[\w-]+)*\.ts\.net)(:\d{2,5})?\/*$/i.exec(t.trim()); return m ? `https://${m[1].toLowerCase()}${m[2] || ':8443'}` : null; }
function updatePage() {
  if (!canUpdate) return up('#/set', 'Settings') + title('App updates', 'The web app updates by itself. This page is for the Android app.');
  const from = localStorage.updateFrom, at = +localStorage.updateAt, s = upd.state, allowed = native.updateAllowed();
  const now = { busy: 'Looking for a new version…', none: 'You have the newest version.', ready: `Version 1.${upd.version} is ready.${allowed ? ' It installs when you leave the app.' : ''}`, error: esc(upd.text) }[s] || '';
  return up('#/set', 'Settings') + title('App updates', `You have version 1.${native.version()}.`) + (from ? `<section class="step"><p>Looks on ${esc(from.replace('https://', ''))} when you open the app.</p><p role="status">${now || (at ? `Last look: ${ago(at)}` : '')}</p>${s === 'ready' ? '<button class="wide go" data-do="updateNow">Install now</button>' : `<button class="wide go" data-do="updateLook" ${s === 'busy' ? 'disabled' : ''}>Look for updates</button>`}</section>
    ${allowed ? '' : '<h2>One permission</h2><p>Android asks once whether Revise may install its own updates.</p><button class="wide go" data-do="updateAllow">Allow updates</button>'}
    <h2>Good to know</h2><p>The laptop must be on, and Tailscale on both. Your cards and progress stay. Android installs only versions signed with the same key as this one.</p><button class="wide" data-do="updateOff">Stop looking for updates</button>`
    : '<label class="field">Address of your laptop<input type="text" id="u-a" placeholder="laptop.name.ts.net:8443" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false"></label><button class="wide go" data-do="updateOn">Look for updates there</button><p class="soft">Revise finds new versions on your laptop through Tailscale and installs them.</p>');
}
Object.assign(ACTIONS, {
  updateOn() { const a = updateAddress(document.getElementById('u-a').value); if (!a) return toast('The address looks like laptop.name.ts.net:8443.'); localStorage.updateFrom = a; updateCheck(); render(); },
  updateLook: () => updateCheck(), updateNow: () => native.updateNow(), updateAllow: () => native.updateAllow(),
  updateOff() { localStorage.removeItem('updateFrom'); localStorage.removeItem('updateAt'); native.updateForget(); upd = { state: '' }; render(); },
});
if (canUpdate) {
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (route().page === 'update') render(); if (Date.now() - (+localStorage.updateAt || 0) > 3600000) updateCheck(); });
  const v = String(native.version()); if (localStorage.version && localStorage.version !== v) setTimeout(() => toast(`Revise is now version 1.${v}.`), 1200); localStorage.version = v;
}
