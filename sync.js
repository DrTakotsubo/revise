'use strict';
// Automatic sync through a private GitHub project of the user: one packed file with the progress, and a folder with the user's own card pictures.
const API = 'https://api.github.com', FILE = 'revise-progress.json.gz', STUDY_SETTINGS = Object.keys(SETTINGS).filter(k => ['reviews', 'spacing', 'hard', 'catch', 'duty'].includes(SETTINGS[k].p));
let syncing = false, syncNote = '', later;

async function github(path, options = {}, want = 'json') {
  let r; try { r = await fetch(API + path, { ...options, cache: 'no-store', headers: { Authorization: `Bearer ${link.token}`, Accept: want === 'raw' ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } }); } catch { throw Error('offline'); }
  if (r.status === 404 && options.maybe) return null; if (r.status === 409 || r.status === 422) throw Error('again');
  if (r.status === 401) throw Error('GitHub does not accept the key. It may have expired. Make a new one and connect again.'); if (r.status === 403 || r.status === 429) throw Error(r.headers.get('x-ratelimit-remaining') === '0' ? 'GitHub wants a pause. It will work again within an hour.' : 'The key may not write to this project. Give it “Contents: Read and write”.');
  if (r.status === 404) throw Error('The project was not found. Check its name, and that the key has access to it.'); if (!r.ok) throw Error(`GitHub answered ${r.status}. Try again later.`);
  return want === 'raw' ? new Uint8Array(await r.arrayBuffer()) : r.json();
}
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const pack = async x => { const b = new TextEncoder().encode(JSON.stringify(x)); return typeof CompressionStream === 'undefined' ? b : pipe(b, new CompressionStream('gzip')); };
const unpack = async b => JSON.parse(new TextDecoder().decode(b[0] === 0x1f && b[1] === 0x8b ? await pipe(b, new DecompressionStream('gzip')) : b));
const base64 = b => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };

const numbers = o => isObject(o) && Object.entries(o).every(([g, v]) => isId(g) && Number.isFinite(v));
const isDoc = d => isObject(d) && d.v === 1 && Number.isFinite(d.cut) && isObject(d.states) && Object.entries(d.states).every(([g, s]) => isId(g) && isObject(s) && Object.values(s).every(Number.isFinite)) && numbers(d.gone) && Array.isArray(d.undone) && d.undone.every(Number.isFinite)
  && Array.isArray(d.log) && d.log.every(x => Array.isArray(x) && x.length === 6 && isId(x[1]) && x.every((v, i) => i === 1 || Number.isFinite(v))) && isObject(d.mine) && Object.entries(d.mine).every(([g, m]) => isId(g) && isObject(m) && Number.isFinite(m.m) && (m.x === 1 || isMine({ [g]: m }))) && (d.set === null || isObject(d.set) && Number.isFinite(d.set.m) && isObject(d.set.v) && (d.set.t === undefined || isObject(d.set.t) && Object.values(d.set.t).every(Number.isFinite)));

function localSet() {       // a look chosen before it was shared has no time: it counts less than any change, but more than the standard
  const v = nowSet(), t = setTimes(), std = { ...cleanSettings(), theme: 'scrub' }, keys = sharedKeys().filter(k => t[k] || v[k] !== std[k]); if (!keys.length) return null;
  const times = Object.fromEntries(keys.map(k => [k, t[k] || 1])); return { m: Math.max(...Object.values(times)), v: Object.fromEntries(keys.map(k => [k, v[k]])), t: times };
}
function localDoc() {
  const seen = new Map(); log.forEach(x => seen.set(x[1], x[0]));       // progress from before sync has no time yet: take the best guess
  const out = { v: 1, cut: meta.get('cut') || 0, states: {}, mine: {}, gone: { ...Object.fromEntries([...gone].map(g => [g, 1])), ...meta.get('goneAt') }, log, undone: meta.get('undone') || [], set: localSet() };
  states.forEach((s, g) => { out.states[g] = s.m ? s : { ...s, m: seen.get(g) || s.done || s.on || 1 }; }); mine.forEach((m, g) => { out.mine[g] = m.m ? m : { ...m, m: 1 }; }); Object.entries(meta.get('mineGone') || {}).forEach(([g, m]) => { if (!mine.has(g)) out.mine[g] = { m, x: 1 }; });
  return out;
}
async function takeOver(d, before) {       // write into memory at once, then into storage; -> true if something on the pages changed
  const t = db.transaction(['states', 'mine', 'log', 'meta'], 'readwrite'), done = finished(t), at = n => t.objectStore(n), put = (k, v) => { meta.set(k, v); at('meta').put(v, k); }; let seen = false, texts = false;
  for (const [g, s] of Object.entries(d.states)) { const old = states.get(g); if (old === s) continue; const same = old && text({ ...old, m: 0 }) === text({ ...s, m: 0 }); states.set(g, s); at('states').put(s, g); seen ||= !same; }
  const goneMine = {}; for (const [g, m] of Object.entries(d.mine)) { if (m.x) { goneMine[g] = m.m; if (mine.delete(g)) { at('mine').delete(g); texts = true; } } else if (!mine.has(g) || text(mine.get(g)) !== text(m)) { mine.set(g, { ...mineCopy(m), m: m.m }); at('mine').put(mine.get(g), g); texts = true; } }
  if (d.log.length !== log.length || d.log.some((x, i) => x[0] !== log[i][0])) { const have = new Set(log.map(x => x[0])), keep = new Set(d.log.map(x => x[0])); d.log.forEach(x => { if (!have.has(x[0])) at('log').put(x, x[0]); }); log.forEach(x => { if (!keep.has(x[0])) at('log').delete(x[0]); }); log = d.log; seen = true; }
  const list = Object.entries(d.gone).filter(x => x[1] > 0).map(x => x[0]); if (list.length !== gone.size || list.some(g => !gone.has(g))) { put('gone', list); texts = true; }
  put('goneAt', d.gone); put('mineGone', goneMine); put('undone', d.undone); put('cut', d.cut);
  if (d.set) {
    const t = { ...setTimes() }, v = nowSet(); let other = false; for (const k of sharedKeys()) { const at_ = d.set.t?.[k] ?? d.set.m, x = d.set.v[k]; if (x === undefined || at_ < (t[k] || 0)) continue; t[k] = at_; if (x === v[k]) continue; if (k === 'theme') { if (!Object.hasOwn(THEMES, x)) continue; theme = x; } else { const y = goodSetting(k, x); if (y === undefined) continue; set[k] = y; } other = true; }
    put('setT', t); if (other) { useTheme(theme); put('setV', nowSet()); seen = true; }
  }
  if (texts) allCards(); await done; return seen || texts;
}
async function syncPictures() {       // pictures never change, so only missing ones move
  const used = new Set([...mine.values()].flatMap(m => [...(m.f + m.b).matchAll(/data-pic="mine\/(\w+)"/g)].map(x => x[1]))); if (!used.size) return;
  const there = new Set((await github(`/repos/${link.repo}/contents/pictures`, { maybe: true }) || []).map(x => x.name.replace('.webp', ''))), store = () => db.transaction('media', 'readwrite').objectStore('media');
  for (const n of used) {
    const own = await req(store().get('mine/' + n));
    if (own && !there.has(n)) await github(`/repos/${link.repo}/contents/pictures/${n}.webp`, { method: 'PUT', body: JSON.stringify({ message: 'Picture', content: base64(new Uint8Array(await own.arrayBuffer())) }) });
    if (!own && there.has(n)) { const b = await github(`/repos/${link.repo}/contents/pictures/${n}.webp`, {}, 'raw'), type = PICTURE.find(([, magic]) => [...magic].every((c, j) => b[j] === c.charCodeAt(0))); if (type) await req(store().put(new Blob([b], { type: type[0] }), 'mine/' + n)); }
  }
}
async function sync(asked = false) {
  if (!link || syncing || !db) return; syncing = true; clearTimeout(later); showSync('Syncing…'); let fresh = false;
  try {
    for (let go = 0; ; go++) try {
      const at = await github(`/repos/${link.repo}/contents/${FILE}`, { maybe: true });
      if (at && at.sha === link.sha && !meta.get('dirty')) break;
      const there = at && at.sha !== link.sha ? await unpack(await github(`/repos/${link.repo}/git/blobs/${at.sha}`, {}, 'raw')).catch(e => { throw e.message === 'offline' ? e : Error('The file in your project is damaged. Nothing was changed.'); }) : null; if (there && !isDoc(there)) throw Error('The file in your project is damaged or from a newer version of Revise. Nothing was changed.');
      const all = there ? mergeDocs(localDoc(), there) : localDoc(); fresh = await takeOver(all) || fresh; await save('meta', meta, 'dirty', false);
      if (at && !there || !at || text(all) !== text(mergeDocs(there, there))) { const r = await github(`/repos/${link.repo}/contents/${FILE}`, { method: 'PUT', body: JSON.stringify({ message: 'Progress', content: base64(await pack(all)), ...(at ? { sha: at.sha } : {}) }) }); link.sha = r.content.sha; } else link.sha = at.sha;
      break;
    } catch (e) { meta.set('dirty', true); if (e.message !== 'again' || go === 3) throw e; }       // another device was faster: read again and combine
    await syncPictures(); link.at = Date.now(); await save('meta', meta, 'sync', link); showSync('');
  } catch (e) { await save('meta', meta, 'dirty', true); showSync(e.message === 'offline' ? 'No internet. It will sync later.' : e.message === 'again' ? 'Another device is syncing. Trying again soon.' : e.message, e.message !== 'offline'); if (asked) toast(syncNote); if (e.message === 'again') syncSoon(); }
  finally { syncing = false; }
  if (fresh && !['q', 'l', 'p', 'r', 'x', 'new', 'edit', 'find', 'set', 'pic', 'del'].includes(route().page)) { const y = scrollY; render(); scrollTo(0, y); }
}
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(); };
const syncLine = () => !link ? '' : `<span class="sync-line" role="status">${syncNote ? esc(syncNote) : link.at ? `Synced ${ago(link.at)}${meta.get('dirty') ? ', new answers waiting' : ''}` : 'Not synced yet'}</span>`;
function showSync(note) { syncNote = note; document.querySelectorAll('.sync-line').forEach(x => { x.outerHTML = syncLine(); }); }
function syncSoon(ms = 15000) { if (!link) return; clearTimeout(later); later = setTimeout(sync, ms); }       // a pause in studying is a good moment
function touched() { if (!link) return; if (!meta.get('dirty')) save('meta', meta, 'dirty', true); syncSoon(); }
document.addEventListener('visibilitychange', () => { if (!link) return; if (document.hidden ? meta.get('dirty') : Date.now() - (link.at || 0) > 120000) sync(); });
window.addEventListener('online', () => sync());

function syncPage() {
  const step = (n, h, t) => `<section class="step"><h2><span class="no">${n}</span>${h}</h2>${t}</section>`;
  if (link) return up('#/set', 'Settings') + title('Sync', 'Your progress is shared with every device you connect to the same project.') + `<section class="step"><h2>Connected</h2><p>Project: <b>${esc(link.repo)}</b></p><p>${syncLine()}</p><button class="wide go" data-do="syncNow">Sync now</button><button class="wide" data-do="syncOff">Disconnect this device</button></section><div class="list sets" style="margin-top:1rem">${setting('same')}</div>
    <h2>How it works</h2><p>Revise syncs when you open it, in a pause while you study, and when you leave it. If you studied on two devices, both are combined. For each card the latest answer counts.</p><p><b>Synced:</b> progress, heatmap, flags, deleted cards, your own and edited cards, the theme and all settings.</p><p><b>Not synced:</b> the card files, and the pictures and sounds you chose yourself. Load the same card file once on every device.</p>`;
  return up('#/set', 'Settings') + title('Sync between devices', 'Revise keeps your progress in a private project in your own GitHub account. It is free.') +
    step(1, 'Make a private project', '<p>Skip this if you already have one. Keep the name <b>revise-progress</b> and choose <b>Private</b>. Then press <b>Create repository</b>.</p><a class="btn wide" target="_blank" rel="noopener noreferrer" href="https://github.com/new?name=revise-progress&visibility=private&description=Progress%20of%20Revise">Open GitHub</a>') +
    step(2, 'Make a key for it', '<p>Under <b>Repository access</b> choose <b>Only select repositories</b> and pick <b>revise-progress</b>. Under <b>Permissions</b> add <b>Contents</b> with <b>Read and write</b>. Press <b>Generate token</b> and copy it.</p><a class="btn wide" target="_blank" rel="noopener noreferrer" href="https://github.com/settings/personal-access-tokens/new?name=Revise&description=Sync%20of%20Revise&contents=write&expires_in=366">Make the key</a>') +
    step(3, 'Connect', '<label class="field">Project name<input type="text" id="y-r" value="revise-progress" autocapitalize="off" autocomplete="off" spellcheck="false"></label><label class="field">Key<input type="password" id="y-t" placeholder="github_pat_…" autocomplete="off"></label><button class="wide go" data-do="syncOn">Connect</button>') +
    '<p class="soft">The key stays on this device and is not in your backups. Use the same key on your other devices. Anyone who has it can read and change this one project, so keep it like a password. If you lose a device, delete the key on GitHub.</p>';
}
Object.assign(ACTIONS, {
  syncNow: () => sync(true),
  async syncOn(b) {
    const token = document.getElementById('y-t').value.trim(), name = document.getElementById('y-r').value.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '');
    if (!/^github_pat_\w{20,}$/.test(token)) return toast(/^gh[pousr]_/.test(token) ? 'This key opens your whole account. Please make a fine-grained key for this one project.' : 'Please paste the key. It starts with github_pat_.');
    if (!/^([\w-]+\/)?[\w.-]+$/.test(name)) return toast('Please write the name of the project.');
    b.disabled = true; link = { token, repo: name };
    try {
      if (!name.includes('/')) link.repo = `${(await github('/user')).login}/${name}`; const r = await github(`/repos/${link.repo}`);
      if (!r.private) throw Error('This project is public. Everyone could read your progress, so Revise does not use it. Choose a private one.'); if (r.permissions && !r.permissions.push) throw Error('The key may not write to this project. Give it “Contents: Read and write”.');
      await save('meta', meta, 'sync', link); await save('meta', meta, 'dirty', true); render(); await sync(true); render(); if (link.at) toast('Connected and synced');
    } catch (e) { link = null; syncNote = ''; b.disabled = false; toast(e.message === 'offline' ? 'GitHub cannot be reached. Check the internet.' : e.message); }
  },
  async syncOff() { if (!confirm('Disconnect this device? Your progress stays here and in the project.')) return; clearTimeout(later); link = null; syncNote = ''; await save('meta', meta, 'sync'); render(); },
});
