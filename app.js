'use strict';
// ---------- themes ----------
const THEMES = { scrub: ['Earth', 'Clay, sand and olive'], web: ['Web City', 'Comic book red and blue, night rooftops'],
  arc: ['Arc Armour', 'Red and gold metal, a glowing core, blue displays'], quest: ['Pocket Quest', 'Tall grass, badges and a small companion'],
  city: ['Street Missions', 'Sunset palms, wanted stars, Mission passed!'], titan: ['Beyond the Wall', 'Giants in the steam, blades and a last wall'] };
// Themes with effects and wording of their own; each effect has a setting: the letter here and its name, such as gQuote or tQuote.
const FX = { city: { id: 'g', passed: ['Mission passed!', 'Respect +'], wasted: 'Wasted', plus: '+$10', quote: 'Ah shit, here we go again.' }, titan: { id: 't', passed: ['Titan defeated!', 'Dedicate your heart!'], wasted: 'Wall breached', plus: '+1 titan', quote: 'If you don’t fight, you can’t win!' } };
const fx = (k, t = theme) => FX[t] && set[FX[t].id + k] ? FX[t] : null, say = (normal, city, titan) => fx('Words') ? theme === 'city' ? city : titan : normal;
let theme = 'scrub';
try { if (Object.hasOwn(THEMES, localStorage.theme)) theme = localStorage.theme; } catch { }
function useTheme(t) { theme = t; document.documentElement.dataset.theme = t; try { localStorage.theme = t; } catch { } applySettings(); applyArt(); }
// Pictures the user chose for a theme. They are kept only on this device ('art:<theme>:buddy' and 'art:<theme>:scene…' in the meta store).
const art = new Map();
function showArt(k, blob) { if (art.has(k)) URL.revokeObjectURL(art.get(k)); blob ? art.set(k, URL.createObjectURL(blob)) : art.delete(k); }
const artKeys = (kind, t = theme) => [...art.keys()].filter(k => k.startsWith(`art:${t}:${kind}`)).sort();
const hash = x => [...String(x)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
function ownArt(kind, t, cls, seed = '') {       // each subject gets its own picture from the set
  const list = artKeys(kind, t), at = typeof seed === 'number' ? seed : hash(seed);
  return list.length ? `<img class="${cls} own" src="${art.get(list[at % list.length])}" alt="">` : '';
}
// A picture for one part of a theme ('art:<theme>:slot:<part>'), with its position (x, y) and how strongly it shows (v).
const SHOWS = { wall: 35, solve: 30, card: 20, button: 45, film: 30 };
const slotKey = (slot, t = theme) => `art:${t}:slot:${slot}`, slotSet = (slot, t = theme) => ({ x: 50, y: 50, v: SHOWS[slot] || 100, ...meta.get('set:' + slotKey(slot, t)) });
function slotImg(slot, cls, t = theme) { const k = slotKey(slot, t), o = slotSet(slot, t); return art.has(k) ? `<img class="${cls} own" src="${art.get(k)}" alt="" style="object-position:${o.x}% ${o.y}%">` : ''; }
// Card, buttons and the chapter box take their picture from CSS: the part's own colour lies over it, so the text stays readable.
function applyArt() {
  const h = document.documentElement;
  for (const slot of ['card', 'button', 'film']) {
    const k = slotKey(slot), o = slotSet(slot), on = art.has(k); h.toggleAttribute('data-pic-' + slot, on);
    for (const [name, v] of [['pic', on && `url("${art.get(k)}")`], ['at', on && `${o.x}% ${o.y}%`], ['over', on && 100 - o.v + '%']]) v ? h.style.setProperty(`--${slot}-${name}`, v) : h.style.removeProperty(`--${slot}-${name}`);
  }
}
function showWall(study) {
  const slot = study && art.has(slotKey('solve')) ? 'solve' : 'wall', box = document.getElementById('wall'), x = slotImg(slot, ''); box.innerHTML = x; if (x) box.firstChild.style.opacity = slotSet(slot).v / 100;
}
const $app = document.getElementById('app'), $file = document.getElementById('file');
const packs = new Map(), states = new Map(), cards = new Map(), meta = new Map(), mine = new Map();   // mine: cards the user wrote or changed {f, b, s: subject, h: 1 = HTML, k: deck kind, c: chapter}
const whole = new Map(), gone = new Set();      // subjects as they were loaded, and the ids of cards the user deleted: `packs` is whole without gone
const topics = new Map();
let log = [], index = null;        // every answer in the reviews: [time, guid, button, kind (0 learning, 1 repeat), milliseconds, wait before it in days]
// subject: pack, guid: state, guid: [front, back, subject]
useTheme(theme);
let link = null;       // {repo, token, sha, at} when this device syncs (sync.js)
let db, open = false, cur = null, shownAt = 0, session = null;
const past = [];     // for Undo

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const key = s => encodeURIComponent(s);

// ---------- storage ----------
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const finished = t => new Promise((ok, no) => { t.oncomplete = ok; t.onabort = t.onerror = () => no(t.error); });
async function openDb() {
  const r = indexedDB.open('revise', 3);
  r.onupgradeneeded = () => ['packs', 'states', 'meta', 'media', 'mine', 'log'].forEach(n => r.result.objectStoreNames.contains(n) || r.result.createObjectStore(n));     // 2: pictures, 3: own cards and answers
  r.onblocked = () => { $app.textContent = 'Revise is open in another tab. Close that tab to go on.'; };
  db = await req(r); db.onversionchange = () => db.close();
  for (const [name, map] of [['packs', whole], ['states', states], ['meta', meta], ['mine', mine]]) {
    const s = db.transaction(name).objectStore(name), [k, v] = await Promise.all([req(s.getAllKeys()), req(s.getAll())]);
    k.forEach((x, i) => map.set(x, v[i]));
  }
  log = await req(db.transaction('log').objectStore('log').getAll());
  allCards();
  link = meta.get('sync') || null;
  meta.forEach((v, k) => { if (k.startsWith('art:')) showArt(k, v); }); applyArt();
}
async function save(store, map, k, v) {
  if (link && store === 'mine') { if (v) v = { ...v, m: Date.now() }; else { const x = { ...meta.get('mineGone'), [k]: Date.now() }; save('meta', meta, 'mineGone', x); } }
  if (link && (store === 'mine' || store === 'log')) touched(); if (store === 'mine' && !ankiBusy) ankiSoon();
  if (link && store === 'log' && v === undefined) save('meta', meta, 'undone', [...(meta.get('undone') || []), k]);
  v === undefined ? map.delete(k) : map.set(k, v);
  try {
    const t = db.transaction(store, 'readwrite'), s = t.objectStore(store);
    v === undefined ? s.delete(k) : s.put(v, k);
    await finished(t);
  } catch (e) { alert('This could not be saved on your device. Free some space, then close and open the app again.\n' + e); }
}
function setState(g, v, fromAnki) { if (!fromAnki) ankiSoon(); if (link || meta.has('anki')) { v = { ...v, m: Date.now() }; if (link) touched(); } return save('states', states, g, v); }      // with sync, a card without progress keeps the time
function addCards(p) { Object.entries(p.facts).forEach(([g, c]) => cards.set(g, [...c, p.subject])); [...p.looks, ...allPics(p)].forEach(([g, f, b]) => cards.set(g, [f, b, p.subject])); }

const html = text => esc(text.trim()).replace(/\n/g, '<br>');
// Edited text comes from a page the user can paste into, and from files: only plain formatting is kept.
const TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'SUB', 'SUP', 'SMALL', 'MARK', 'BR', 'DIV', 'P', 'SPAN', 'UL', 'OL', 'LI', 'TABLE', 'TBODY', 'THEAD', 'TR', 'TD', 'TH', 'A', 'IMG']), STYLES = ['text-align', 'margin', 'margin-left', 'padding', 'border-left', 'border-collapse', 'font-size'];
function clean(text) {
  const t = document.createElement('template'); t.innerHTML = text;
  (function walk(node) {
    for (const el of [...node.childNodes]) {
      if (el.nodeType === 3) continue;
      if (el.nodeType !== 1 || ['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT', 'TITLE'].includes(el.tagName)) { el.remove(); continue; }
      walk(el); if (!TAGS.has(el.tagName)) { el.replaceWith(...el.childNodes); continue; }
      const pic = el.dataset.pic, size = ['width', 'height', 'colspan', 'rowspan', 'border'].filter(a => /^\d{1,4}$/.test(el.getAttribute(a) || '')).map(a => [a, el.getAttribute(a)]), href = /^https?:\/\//.test(el.getAttribute('href') || '') ? el.getAttribute('href') : '', style = STYLES.map(k => [k, el.style.getPropertyValue(k)]).filter(([, v]) => v && !/url|expression/i.test(v));
      for (const a of [...el.attributes]) el.removeAttribute(a.name);
      if (el.tagName === 'IMG') { if (!pic) { el.remove(); continue; } el.dataset.pic = pic; } size.forEach(([a, v]) => el.setAttribute(a, v)); if (el.tagName === 'A' && href) el.setAttribute('href', href); style.forEach(([k, v]) => el.style.setProperty(k, v));
    }
  })(t.content);
  return t.innerHTML.trim();
}
const sideOf = (m, k) => m.h ? clean(m[k]) : html(m[k]), source = b => { const at = b.lastIndexOf('<br><small>'); return at < 0 || b.length - at > 600 ? '' : b.slice(at); };      // the line with subject, topic and page stays as it is
const edited = (g, f, b) => { const m = mine.get(g); return m ? [sideOf(m, 'f'), sideOf(m, 'b') + source(b)] : [f, b]; };
function withEdits(p) {
  const list = x => x.map(c => mine.has(c[0]) ? [c[0], ...edited(c[0], c[1], c[2]), ...c.slice(3)] : c);
  return { ...p, chapters: p.chapters.map(c => ({ ...c, q: list(c.q) })), facts: Object.fromEntries(Object.entries(p.facts).map(([g, c]) => [g, mine.has(g) ? edited(g, ...c) : c])), looks: list(p.looks), pics: (p.pics || []).map(c => ({ ...c, q: list(c.q) })) };
}
function putOwn(g, m) {       // a card of the user's own goes into the deck they chose
  if (!m.k || m.k === 'f') return cards.set(g, [sideOf(m, 'f'), sideOf(m, 'b'), m.s]);
  const p = { chapters: [], facts: {}, looks: [], pics: [], subject: m.s, kind: 'cards', v: 1, ...packs.get(m.s) }, card = [g, sideOf(m, 'f'), sideOf(m, 'b'), ...(m.k === 'q' ? [[]] : [])];
  if (m.k === 'l') p.looks = [...p.looks, card];
  else { const k = m.k === 'q' ? 'chapters' : 'pics', name = m.c || 'My own cards', at = (p[k] || []).findIndex(c => c.name === name); p[k] = at < 0 ? [...(p[k] || []), { name, q: [card] }] : p[k].map((c, i) => i === at ? { ...c, q: [...c.q, card] } : c); }
  packs.set(m.s, p);
}
function withoutGone(p) {
  const left = list => list.filter(q => !gone.has(q[0])), facts = Object.fromEntries(Object.entries(p.facts).filter(([g]) => !gone.has(g)));
  return { ...p, chapters: p.chapters.map(c => ({ ...c, q: left(c.q) })).filter(c => c.q.length), facts, looks: left(p.looks), pics: (p.pics || []).map(c => ({ ...c, q: left(c.q) })).filter(c => c.q.length) };
}
const ids = p => [...p.chapters.flatMap(c => c.q.map(q => q[0])), ...Object.keys(p.facts), ...p.looks.map(q => q[0]), ...allPics(p).map(q => q[0])];
function allCards() {
  gone.clear(); (meta.get('gone') || []).forEach(g => gone.add(g)); packs.clear(); cards.clear(); index = null; topics.clear();
  whole.forEach((p, s) => { const all = gone.size || mine.size ? ids(p) : []; let x = all.some(g => gone.has(g)) ? withoutGone(p) : p; if (all.some(g => mine.has(g))) x = withEdits(x); packs.set(s, x); });
  mine.forEach((m, g) => { if (g.startsWith('own') && !gone.has(g)) putOwn(g, m); }); packs.forEach(addCards);
}

// ---------- loading files ----------
const isText = x => typeof x === 'string', isId = x => isText(x) && /^\w{1,60}$/.test(x);
const isCard = c => Array.isArray(c) && isId(c[0]) && isText(c[1]) && isText(c[2]);
const isObject = x => x && typeof x === 'object' && !Array.isArray(x);
function isPack(p) {
  return p.v === 1 && isText(p.subject) && p.subject && Array.isArray(p.chapters) && p.chapters.every(c => isObject(c) && isText(c.name) && Array.isArray(c.q) && c.q.every(q => isCard(q) && Array.isArray(q[3]) && q[3].every(isId)))
    && isObject(p.facts) && Object.entries(p.facts).every(([g, c]) => isCard([g, ...(Array.isArray(c) ? c : [])])) && Array.isArray(p.looks) && p.looks.every(isCard);
}
const IMAGES = { UklGR: 'image/webp', '/9j/': 'image/jpeg', iVBOR: 'image/png' }, imageType = b64 => isText(b64) && IMAGES[Object.keys(IMAGES).find(k => b64.startsWith(k))];
const hasPics = p => (p.pics === undefined || Array.isArray(p.pics) && p.pics.every(c => isObject(c) && isText(c.name) && Array.isArray(c.q) && c.q.every(isCard))) && (p.media === undefined || isObject(p.media) && Object.entries(p.media).every(([n, b]) => n.startsWith(p.subject + '/') && imageType(b)));
const isBackup = p => p.v === 1 && Number.isFinite(p.at) && isObject(p.states) && Object.entries(p.states).every(([g, s]) => isId(g) && isObject(s) && Object.values(s).every(Number.isFinite))
  && (p.mine === undefined || isMine(p.mine)) && isPics(p.pics) && (p.gone === undefined || Array.isArray(p.gone) && p.gone.every(isId))
  && (p.log === undefined || Array.isArray(p.log) && p.log.every(x => Array.isArray(x) && x.length === 6 && isId(x[1]) && x.every((v, i) => i === 1 || Number.isFinite(v))));

async function storePack(pack, files) {       // cards and pictures of one subject, all or nothing
  const t = db.transaction(['packs', 'media'], 'readwrite'), m = t.objectStore('media'), done = finished(t);
  t.objectStore('packs').put(pack, pack.subject); m.delete(IDBKeyRange.bound(pack.subject + '/', pack.subject + '/\uffff')); files.forEach(([n, b]) => m.put(b, n)); await done;
  whole.set(pack.subject, pack);
}
// One file with many subjects: "REVISE1 <bytes of the index>\n", the index, then each subject's cards and pictures. It is read piece by piece, so a phone never holds all of it.
const MAGIC = 'REVISE1 ', PICTURE = [['image/webp', 'RIFF'], ['image/jpeg', '\xff\xd8\xff'], ['image/png', '\x89PNG']];
const isMine = x => isObject(x) && Object.entries(x).every(([g, m]) => isId(g) && isObject(m) && [m.f, m.b, m.s].every(isText) && (m.h === undefined || m.h === 1) && (m.k === undefined || ['f', 'q', 'p', 'l'].includes(m.k)) && (m.c === undefined || isText(m.c)));
const isPics = x => x === undefined || isObject(x) && Object.entries(x).every(([n, b]) => n.startsWith('mine/') && imageType(b)), toBlob = b => new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type: imageType(b) });
async function storeOwnPics(x = {}) { const t = db.transaction('media', 'readwrite'), done = finished(t); Object.entries(x).forEach(([n, b]) => t.objectStore('media').put(toBlob(b), n)); await done; }
async function ownPics() {        // pictures inside the user's own and edited cards, as text for a backup
  const out = {}; for (const n of new Set([...mine.values()].flatMap(m => [...(m.f + m.b).matchAll(/data-pic="(mine\/[^"]+)"/g)].map(x => x[1])))) { const b = await req(db.transaction('media').objectStore('media').get(n)); if (b) out[n] = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(b); }); }
  return out;
}
const mineCopy = m => Object.fromEntries(['f', 'b', 's', 'h', 'k', 'c'].filter(k => m[k] !== undefined).map(k => [k, m[k]]));
async function loadBundle(file, line) {
  const size = +line.slice(MAGIC.length), from = line.length + 1, whole = n => Number.isInteger(n) && n > 0; let head; try { head = JSON.parse(await file.slice(from, from + size).text()); } catch { }
  if (!isObject(head) || head.kind !== 'bundle' || head.v !== 1 || !Array.isArray(head.packs) || !head.packs.every(p => isObject(p) && isText(p.subject) && whole(p.size) && Array.isArray(p.media) && p.media.every(m => Array.isArray(m) && isText(m[0]) && m[0].startsWith(p.subject + '/') && whole(m[1])))) throw Error('The file is damaged.');
  const total = head.packs.reduce((n, p) => n + p.size + p.media.reduce((k, m) => k + m[1], 0), from + size); if (total !== file.size) throw Error('The file is not complete. Copy or download it again.');
  let at = from + size;
  for (const [i, p] of head.packs.entries()) {
    $app.innerHTML = `<div class="hi big">${buddy()}</div><h1>Loading ${i + 1} of ${head.packs.length}</h1><p class="soft">${esc(p.subject)}</p>${meter(at, total)}`;
    let pack; try { pack = JSON.parse(await file.slice(at, at + p.size).text()); } catch { } at += p.size;
    if (!isObject(pack) || pack.kind !== 'cards' || pack.subject !== p.subject || !isPack(pack) || !hasPics(pack)) throw Error(`The cards of ${p.subject} are damaged.`);
    const bytes = await file.slice(at, at + p.media.reduce((n, m) => n + m[1], 0)).arrayBuffer(); let k = 0;
    const files = p.media.map(([name, n]) => { const b = new Uint8Array(bytes, k, n), type = PICTURE.find(([, magic]) => [...magic].every((c, j) => b[j] === c.charCodeAt(0))); k += n; if (!type) throw Error(`A picture of ${p.subject} is damaged.`); return [name, new Blob([b], { type: type[0] })]; });
    at += bytes.byteLength; delete pack.media; await storePack(pack, files);
  }
  if (isMine(head.mine) && isPics(head.pics)) { await storeOwnPics(head.pics); for (const [g, m] of Object.entries(head.mine)) if (!mine.has(g)) await save('mine', mine, g, mineCopy(m)); }
  allCards(); navigator.storage?.persist?.().catch(() => {}); go('#/subjects'); render(); toast(`${plural(head.packs.length, 'subject')} loaded`);
}
async function load(file) {
  const start = file.slice ? await file.slice(0, 40).text() : ''; if (start.startsWith(MAGIC)) return loadBundle(file, start.split('\n')[0]);
  let p; try { p = JSON.parse(await file.text()); } catch { p = null; }
  if (isObject(p) && p.kind === 'cards' && isPack(p) && hasPics(p)) {
    const { media = {}, ...pack } = p, files = Object.entries(media).map(([n, b]) => [n, new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type: imageType(b) })]);
    await storePack(pack, files); allCards();
    navigator.storage?.persist?.().catch(() => {});
    go('#/s/' + key(p.subject));
  } else if (isObject(p) && p.kind === 'backup' && isBackup(p)) {
    const n = Object.keys(p.states).length;
    if (!confirm(`Backup of ${new Date(p.at).toLocaleDateString()} with ${plural(n, 'card')}. It replaces the progress on this phone (${plural(states.size, 'card')}). Continue?`)) return;
    const old = [...states.keys()], t = db.transaction(['states', 'mine', 'log'], 'readwrite'), done = finished(t), log2 = p.log || [];
    for (const [name, map, from] of [['states', states, p.states], ['mine', mine, p.mine || {}]]) { const s = t.objectStore(name); s.clear(); map.clear(); Object.entries(from).forEach(([g, v]) => { s.put(v, g); map.set(g, v); }); }
    const l = t.objectStore('log'); l.clear(); log2.forEach(x => l.put(x, x[0])); await done; log = log2;
    if (p.settings) { set = cleanSettings(p.settings); applySettings(); studySettings(); }
    await storeOwnPics(p.pics); await setGone(p.gone || []); if (meta.has('anki')) await save('meta', meta, 'anki', { ...meta.get('anki'), notes: {} }); if (link) await replaced(Object.keys(p.states), old); allCards(); past.length = 0; cur = null; go('#/');
  } else alert(`${file.name || 'This'} is not a card file or a backup from this app. It was skipped.`);
}

async function giveFile(file) {        // the phone's share window, else a download; false if the user closed the window
  if (native) {
    if (!native.fileStart(file.name)) throw Error('There is no room for the file.');
    for (let at = 0; at < file.size; at += 786432) if (!native.filePart(base64(new Uint8Array(await file.slice(at, at + 786432).arrayBuffer())))) throw Error('There is no room for the file.');
    return native.fileShare();
  }
  let shared = false;
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); shared = true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  if (!shared) { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  return true;
}
async function backupFile() {
  const pics = await ownPics(), now = Date.now(), d = new Date(now), name = `revise-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.txt`;
  return new File([JSON.stringify({ kind: 'backup', v: 1, at: now, states: Object.fromEntries(states), mine: Object.fromEntries(mine), log, settings: set, gone: [...gone], pics })], name, { type: 'text/plain' });   // .txt: Android does not share .json
}
async function backup() {
  if (!await giveFile(await backupFile())) return;
  await save('meta', meta, 'backup', Date.now()); save('meta', meta, 'weeklyAsk'); render();
}

// ---------- what is due ----------
const inReviews = s => s?.on !== undefined, isSolved = s => !!s && (s.on !== undefined || s.done !== undefined), subjectOf = g => cards.get(g)?.[2];
const resting = (s, today) => s.susp || s.bury === today || s.later === today;      // suspended, hidden until tomorrow, or saved for later
const flagOnly = s => s?.flag ? { flag: s.flag } : undefined;
function answersOn(day) { const out = []; for (let i = log.length - 1; i >= 0 && dayOf(log[i][0]) >= day; i--) if (dayOf(log[i][0]) === day) out.push(log[i]); return out; }
// The catch-up plan: overdue cards are spread over the days that are left. Only how many are shown a day changes, never a card's date, so Anki and FSRS stay right.
function catching(today = dayOf(Date.now())) { const m = /^(\d+)(p?)$/.exec(set.catch), left = m ? m[1] - today : 0; return left > 0 ? { left, pause: !!m[2] } : null; }
function catchShare(c, today, reviews, did) {       // today's number of repeats, fixed when the day begins: all that are due today and a part of the overdue ones
  let q = meta.get('catchDay'); if (q?.day !== today || q.end !== set.catch) { const late = reviews.filter(g => states.get(g).due < today).length; q = { day: today, end: set.catch, n: did + reviews.length - late + Math.ceil(late / c.left) }; save('meta', meta, 'catchDay', q); }
  return q.n;
}
function due(now = Date.now(), only) {
  const today = dayOf(now), out = { soon: [], wait: [], reviews: [], fresh: [], started: 0, early: 0 }, D = dutyOf(today), extra = meta.get('extra');
  let all = 0;       // repeats of all subjects
  for (const [g, s] of states) {
    if (!inReviews(s)) continue;
    if (s.first === today) out.started++;
    if (!cards.has(g) || resting(s, today)) continue; if (s.step === -1 && s.due <= today) all++; if (only && subjectOf(g) !== only) continue;
    if (s.first === undefined) out.fresh.push(g);
    else if (s.step >= 0) (s.due <= now ? out.soon : out.wait).push(g);
    else if (s.due <= today) out.reviews.push(g);
  }
  const plan = catching(today), did = plan || D?.now || set.maxDay < 9999 ? answersOn(today).filter(x => x[3] === 1).length : 0; out.late = out.reviews.filter(g => states.get(g).due < today).length; out.pause = !!plan?.pause && (!!only || out.late > 0);
  out.left = Math.min(out.fresh.length, Math.max(0, (out.pause || D?.now ? 0 : set.newDay) + (extra?.day === today ? extra.n : 0) - out.started));
  out.repeat = Math.min(out.reviews.length, Math.max(0, Math.min(set.maxDay, plan ? only ? (due(now), meta.get('catchDay').n) : catchShare(plan, today, out.reviews, did) : Infinity, D?.now ? dutyLimit(D, did + all) : Infinity) - did));
  if (D?.in) { const early = dutyEarly(D, today).filter(g => { const s = states.get(g); return inReviews(s) && cards.has(g) && s.step === -1 && s.last < today && s.due > today && !resting(s, today) && (!only || subjectOf(g) === only); }); out.early = early.length; out.repeat += early.length; out.reviews.push(...early); }
  out.n = out.soon.length + out.wait.length + out.repeat + out.left;
  return out;
}
const pickOne = a => a[Math.floor(Math.random() * a.length)], best = (a, f) => a.reduce((x, y) => f(states.get(x)) <= f(states.get(y)) ? x : y);
function nextCard(only) {
  const now = Date.now(), today = dayOf(now), q = due(now, only);
  if (q.soon.length) return best(q.soon, s => s.due);
  const fresh = () => set.newOrder === 'random' ? pickOne(q.fresh) : best(q.fresh, s => set.newOrder === 'oldest' ? s.on : -s.on);
  const repeat = () => ({ random: () => pickOne(q.reviews), due: () => best(q.reviews, s => s.due), hard: () => best(q.reviews, s => -s.d), risk: () => best(q.reviews, s => recall(s.s, today - s.last)) })[catching(today) || dutyOf(today)?.now ? 'risk' : set.revOrder]();
  if (q.repeat && q.left) return (set.mix === 'mix' ? Math.random() * (q.repeat + q.left) < q.left : set.mix === 'before') ? fresh() : repeat();
  if (q.repeat) return repeat(); if (q.left) return fresh();
  const ahead = q.wait.filter(g => states.get(g).due <= now + set.ahead * MIN);
  return ahead.length ? best(ahead, s => s.due) : null;
}
const solved = list => list.filter(q => isSolved(states.get(q[0]))).length;
const allQuestions = p => p.chapters.flatMap(c => c.q), allPics = p => (p.pics || []).flatMap(c => c.q);
const doneToday = () => { const t = dayOf(Date.now()); return [...states.values()].filter(s => s.last === t || s.done && dayOf(s.done) === t).length; };

// ---------- looks: the little card, subject colours and icons ----------
// mood: hello, happy or sleepy
function buddy(mood = 'hello', t = theme) {
  if (!set.buddy) return '';
  const own = slotImg('buddy-' + mood, 'buddy', t) || ownArt('buddy', t, 'buddy'); if (own) return own;
  const extra = { scrub: '', web: '<path d="M62 14V-60" class="thread"/><path d="M29 47q16-9 33 0 17-10 35-3-1 14-16 15-11 0-18-7-6 9-18 10-14 0-16-15z" class="mask"/>',
    arc: '<path d="M28 44q34-9 68-5l1 22-11 9H42l-12-7z" class="visor"/><path d="M62 15v9M52 16l10-5 10 4" class="crest"/><circle cx="63" cy="83" r="9" class="ring"/><circle cx="63" cy="83" r="4.500" class="core"/>',
    quest: '<path d="M33 19C24 6 24-6 30-15c9 5 15 15 17 29zM80 12c1-13 6-22 15-28 5 9 5 21-1 32z" class="ear"/><path d="M34 11c-3-6-3-11-1-16 4 3 6 8 7 14zM87 7c1-6 3-11 6-14 1 5 0 10-3 15z" class="inner"/><path d="M101 76c10 2 17-4 14-13 7 2 9 16 1 22-5 4-11 4-16 1z" class="ear"/>',
    titan: fx('Buddy', 'titan') ? '<path d="M112 30L97 92M8 34l18 58" class="blade"/><path d="M21 40C14 4 44-12 63-12s50 14 42 52c-6-16-20-28-42-28S28 24 21 40z" class="hood"/><path d="M27 74q-16 14-15 34h32l10-26zM97 70q18 14 16 36H80L70 80z" class="hood"/><path d="M29 72q32 16 66-3" class="strap"/><path d="M57 75l6-4 6 4v6q-1 5-6 7-5-2-6-7z" class="badge2"/>' : '',
    city: set.gBuddy ? '<path d="M26 22C26 2 92-4 96 17l1 7-71 6z" class="cap"/><path d="M90 15q22-2 26 7-12 4-25 2z" class="cap"/><path d="M35 46h24q0 15-12 15T35 46zM64 45h24q0 15-12 15T64 45zM59 49h5" class="glasses"/><path d="M33 76q29 20 58-3" class="chain"/><circle cx="63" cy="90" r="7" class="coin"/><path d="M63 86l1.3 2.7 3 .3-2.2 2 .6 3-2.7-1.5-2.7 1.5.6-3-2.2-2 3-.3z" class="star"/>' : '' }[t];
  const eyes = { hello: '<g class="blink"><circle cx="47" cy="52" r="4.5"/><circle cx="75" cy="50" r="4.5"/></g>', happy: '<path d="M41 54q6-9 12 0M69 52q6-9 12 0" class="l"/>', sleepy: '<path d="M41 52q6 6 12 0M69 50q6 6 12 0" class="l"/>' }[mood];
  const mouth = { hello: '<path d="M54 64q8 8 16-1" class="l"/>', happy: '<path d="M52 62q10 17 20-1z"/>', sleepy: '<ellipse cx="63" cy="67" rx="3.5" ry="4"/>' }[mood];
  return `<svg class="buddy ${mood} b-${t}${fx('Buddy', t) ? ' cool' : ''}" viewBox="0 0 120 112" aria-hidden="true"><ellipse cx="62" cy="106" rx="34" ry="4" class="shade"/>
    <path d="M48 92v10M76 90v11" class="limb"/><path d="${mood === 'happy' ? 'M24 56L10 38M100 52L114 34' : mood === 'sleepy' ? 'M24 62L14 76M100 58L110 72' : 'M24 62L14 76M100 52L113 36'}" class="limb"/>
    <rect x="30" y="12" width="70" height="80" rx="14" transform="rotate(7 65 52)" class="behind"/><rect x="25" y="14" width="74" height="80" rx="14" transform="rotate(-4 62 54)" class="paper"/>
    <rect x="36" y="25" width="46" height="10" rx="4" transform="rotate(-4 62 54)" class="stripe"/>${extra}<g class="face">${eyes}${mouth}</g><circle cx="38" cy="63" r="5" class="blush"/><circle cx="85" cy="60" r="5" class="blush"/>
    ${mood === 'sleepy' ? '<path d="M96 22h10l-10 11h10M109 8h7l-7 8h7" class="z"/>' : ''}</svg>`;
}
const LOOKS = {        // subject: [hue, drawing]
  'Anaesthesia': [215, '<path d="M4 9c0-3 3-5 8-5s8 2 8 5c0 5-3 9-8 9s-8-4-8-9zM12 18v3M9 10h6"/>'],
  'Anatomy': [60, '<path d="M8 9a2.6 2.6 0 1 1-3-4 2.6 2.6 0 1 1 4 1l9 9a2.6 2.6 0 1 1 1 4 2.6 2.6 0 1 1-4-1z"/>'],
  'Biochemistry': [140, '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.5 15h9"/>'],
  'Community Medicine': [175, '<circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M2.5 20c0-4 2-6 5.500-6s5.500 2 5.500 6M16 14.500c3.500 0 5.500 2 5.500 5.500"/>'],
  'Dermatology': [30, '<path d="M3 9h6c2.500 0 1.500 8 3.500 8S13.500 9 16 9h5M12.500 14c0-6 1-9 4.500-11M3 14h4M18 14h3M3 20h18"/>'],
  'ENT': [300, '<path d="M7 9a5 5 0 0 1 10 0c0 4-4 4.500-4 8a3 3 0 0 1-5.500 1.500M10 9.500a2 2 0 0 1 4 0c0 1.500-1.500 2-2 3"/>'],
  'Forensic Medicine': [260, '<path d="M5 11a7 7 0 0 1 14 0v2M8 19c-1-2-1-5-1-8a5 5 0 0 1 10 0c0 3 0 5-1 8M12 11c0 4 0 7-1 10"/>'],
  'Medicine': [250, '<path d="M5 3v5a4 4 0 0 0 8 0V3M9 12v3a5 5 0 0 0 10 0v-2"/><circle cx="19" cy="11" r="2"/>'],
  'Microbiology': [120, '<circle cx="12" cy="12" r="5"/><path d="M12 7V3M12 21v-4M7 12H3M21 12h-4M8.500 8.500L6 6M18 18l-2.500-2.500M15.500 8.500L18 6M6 18l2.500-2.500"/>'],
  'Obstetrics Gynaecology': [350, '<path d="M4.500 5.500C8 4 9.500 6 10 7h4c.5-1 2-3 5.500-1.500M8.500 8c0 5 2 5.500 2 9v4h3v-4c0-3.500 2-4 2-9"/><circle cx="4" cy="8.500" r="1.800"/><circle cx="20" cy="8.500" r="1.800"/>'],
  'Ophthalmology': [200, '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'],
  'Orthopaedics': [80, '<path d="M8 2v6c0 2-2 2-2 4h12c0-2-2-2-2-4V2M6 15h12c0 2-2 2-2 4v3M6 15c0 2 2 2 2 4v3"/>'],
  'Paediatrics': [95, '<circle cx="12" cy="13" r="7"/><circle cx="6" cy="6" r="2.500"/><circle cx="18" cy="6" r="2.500"/><path d="M9.500 12v.1M14.500 12v.1M10 16q2 1.500 4 0"/>'],
  'Pathology': [325, '<path d="M9 3l5 2-3 8-5-2zM13 8a6 6 0 0 1 1 11M5 21h14M8 16h5"/>'],
  'Pharmacology': [15, '<path d="M4.500 13.500l9-9a4.200 4.200 0 0 1 6 6l-9 9a4.200 4.200 0 0 1-6-6zM9 9l6 6"/>'],
  'Physiology': [5, '<path d="M12 20S3 15 3 9a4.500 4.500 0 0 1 9-1 4.500 4.500 0 0 1 9 1c0 6-9 11-9 11zM6 11h3l1.500-2.500 2 5L14 11h4"/>'],
  'Psychiatry': [280, '<path d="M9 21v-3H7a2 2 0 0 1-2-2v-2l-2-1 2-4a7 7 0 1 1 11 6v6"/><path d="M10 8a2 2 0 1 1 2 2.500V12"/>'],
  'Radiology': [235, '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M12 6v12M8 8q4 1.500 8 0M7.500 11.500q4.500 2 9 0M8 15q4 1.500 8 0"/>'],
  'Surgery': [160, '<path d="M3 21l8-8M11 13l3 3c4-4 6-8 7-13-5 1-8 4-10 10z"/>'],
};
const look = s => LOOKS[s] || [[...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7), '<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M8 9h8M8 13h5"/>'];
const hue = s => `style="--h:${look(s)[0]}"`;
const badge = s => art.has(slotKey('icon:' + s)) ? `<span class="badge" ${hue(s)}>${slotImg('icon:' + s, '')}</span>` : `<span class="badge" ${hue(s)}><svg viewBox="0 0 24 24" aria-hidden="true">${look(s)[1]}</svg></span>`;
const chip = (s, text) => `<p class="chip" ${hue(s)}>${text}</p>`;
// Scenery, drawn for this app. Colours come from the theme, so each scene has a day and a night.
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const cloud = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-46 12a15 15 0 0 1 8-28 22 22 0 0 1 40-9 18 18 0 0 1 30 12 13 13 0 0 1 10 25z"/></g>`;
const SCENES = {
titan: () => `<rect width="400" height="260" class="s1"/><path d="M0 70h400v190H0z" class="s2"/><circle cx="362" cy="52" r="24" class="sun"/><path d="M0 128l52-34 40 24 46-40 50 44 60-30 44 26 50-36 58 42v60H0z" class="h1"/>
    <g class="giant"><path d="M226 150q-34-4-44 14h176q-10-20-46-14l-10-22q20-16 17-46-3-36-49-36t-50 36q-2 30 18 46z"/><path d="M248 84q9-7 18 0-9 7-18 0zM280 84q9-7 18 0-9 7-18 0z" class="eye"/><path d="M252 110q21 9 44 0l-4 12q-18 6-36 0z" class="teeth"/><path d="M262 113v11M270 114v11M278 114v11M286 113v10" class="gap"/></g>
    <g class="steam">${cloud(186, 96, 1)}${cloud(352, 84, 1.1)}${cloud(262, 34, .8)}</g>
    <path d="M0 150h14v-8h16v8h16v-8h16v8h16v-8h16v8h16v-8h16v8h16v-8h16v8h16v-8h16v8h16v-8h16v8h16v-8h16v8h16v-8h16v8h16v-8h16v8h16v-8h16v8h16v-8h16v8h16v-8h18v118H0z" class="stone"/><path d="M0 164h400M0 180h400M0 196h400${range(13, i => `M${i * 32 + 12} 150v14M${i * 32 + 28} 164v16M${i * 32 + 12} 180v16`)}" class="seam"/>
    <g class="giant hand">${[[214, 20], [228, 25], [242, 24], [256, 18]].map(([x, h]) => `<rect x="${x}" y="138" width="12" height="${h}" rx="6"/>`).join('')}</g>
    <path d="M0 260v-38l24-20 24 20 20-14 26 22 22-24 28 24 24-18 26 20 24-26 28 26 22-16 26 18 26-24 28 24 22-16 30 20v22z" class="roofs"/><g class="lit">${range(11, i => `<path d="M${i * 36 + 20} ${236 + (i * 5) % 9}h5v7h-5z"/>`)}</g>
    <g class="scout"><path d="M128 118L236 62M84 150L30 142" class="rope"/>${[[128, 118, 1.1], [84, 150, .8]].map(([x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})"><circle cx="3" cy="-7" r="3.600"/><path d="M5-4L-4 7l-9 3-6-5 9-2 6-7zM-4 6l-7 9 2 1 9-8zM3-2l10 4-1 2-10-3z"/><path d="M12 3l13-7M1 1l12-10" class="steel"/></g>`).join('')}</g>`,
  city: () => `<rect width="400" height="260" class="s1"/><path d="M0 62h400v198H0z" class="s2"/><path d="M0 112h400v148H0z" class="s3"/><circle cx="262" cy="140" r="52" class="sun"/><g class="cut">${range(5, i => `<path d="M200 ${122 + i * 12}h124v${2 + i}H200z"/>`)}</g>
    <path d="M0 190v-34h22v-22h26v30h20v-52h10v-12h8v12h12v46h28v-22h34v40h30v-58h26v44h24v-30h32v36h22v-62h8v-10h6v10h8v58h30v-26h34v76z" class="h1"/><g class="lit">${range(30, i => `<path d="M${[28, 38, 76, 86, 136, 148, 198, 210, 246, 258, 306, 364, 378][i % 13]} ${140 + (i * 17) % 42}h4v5h-4z"/>`)}</g>
    <path d="M0 190h400v70H0z" class="road"/><path d="M0 194h400" class="kerb"/><g class="lane">${range(7, i => `<path d="M${i * 64 - 10} 236h34l-4 5h-34z"/>`)}</g>
    ${[[34, 196, 1.15, 1], [364, 198, 1.3, -1], [318, 194, .8, 1]].map(([x, y, k, f]) => `<g class="palm" transform="translate(${x} ${y}) scale(${k * f} ${k})"><path d="M-4 0q6-46 14-84l5 1Q7-44 6 0z"/><path d="M12-84q-20-16-40 2 20-8 40-2zM12-84q-28-2-34 22 14-20 34-22zM12-84q20-18 42-2-22-8-42 2zM12-84q28 0 34 24-14-20-34-24zM12-84q-10-22-30-22 20 6 30 22zM12-84q8-22 30-22-22 6-30 22z"/></g>`).join('')}
    <g class="car" transform="translate(128 206)"><path d="M0 20q2-12 20-13l22-2Q54-9 76-9h26q12 1 22 14l26 3q10 2 10 14l-3 6H4z" class="body"/><path d="M50 4Q60-5 76-5h6v9zM87-5h14q9 1 16 9H87z" class="glass"/><path d="M4 14h150" class="trim"/>${[34, 126].map(x => `<circle cx="${x}" cy="27" r="11" class="tyre"/><circle cx="${x}" cy="27" r="6" class="rim"/>`).join('')}<path d="M157 13h5v5h-5z" class="lamp"/></g>`,
  arc: () => `<rect width="400" height="260" class="s1"/><g class="grid">${range(9, i => `<path d="M0 ${150 + i * i * 2}H400"/>`)}${range(13, i => `<path d="M200 130L${i * 110 - 460} 262"/>`)}</g>
    <g class="hud" transform="translate(292 104)"><circle r="78" class="thin"/><circle r="66" class="dash"/><circle r="50" class="thick"/>${range(12, i => `<path d="M0-44v10" transform="rotate(${i * 30})" class="coil"/>`)}<circle r="27" class="glow"/><circle r="17" class="core"/><path d="M0-9L8 5H-8z" class="tri"/></g>
    <g class="hud"><path d="M400 214h-46l-8-8h-60M386 228h-40" class="thin"/></g>
    <path d="M0 260V206l60-22 54 16 30 60z" class="h1"/><path d="M0 222l56-20 44 13 14 45H0z" class="h2"/><path d="M0 206l60-22 54 16" class="edge"/>`,
  quest: () => `<rect width="400" height="260" class="s1"/><circle cx="236" cy="50" r="20" class="sun"/><g class="cloud">${cloud(318, 56, .9)}${cloud(190, 92, .5)}</g>
    <path d="M0 150l54-52 38 34 50-62 62 70 44-40 56 54 46-36 50 42v110H0z" class="h1"/><path d="M142 70l-17 21 11 6 8-7 9 9 10-5zM54 98l-13 13 9 4 6-5 9 5 4-3z" class="snow"/>
    <path d="M0 178q100-30 210-12t190-10v104H0z" class="h2"/><g class="tree">${[[30, 176, 1], [64, 172, .8], [336, 164, 1.1], [372, 168, .85], [304, 166, .7]].map(([x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-3 0h6v10h-6z" class="trunk"/><path d="M0-44l17 24H9l13 21h-44l13-21h-8z"/></g>`).join('')}</g>
    <path d="M182 168q40 12 20 34t-60 58h112q16-34-8-52t4-40z" class="road"/>
    <g class="sign" transform="translate(262 196)"><path d="M12 14h4v20h-4z" class="trunk"/><path d="M-4-6h36v20H-4z" class="wall"/><path d="M2 0h24M2 6h16" class="ink"/></g>
    <g class="grass">${range(3, r => range(24, i => `<path d="M${i * 18 - 6 + (r % 2) * 9} ${222 + r * 17}q-2-13-9-17 9 1 12 9 1-10 6-16-1 9 1 16 4-8 11-9-7 6-8 17z" class="g${r}"/>`))}</g><g class="flies">${range(8, i => `<circle cx="${(i * 97 + 30) % 400}" cy="${130 + (i * 31) % 80}" r="2"/>`)}</g>`,
  web: () => `<rect width="400" height="260" class="s1"/><circle cx="246" cy="112" r="34" class="sun"/><g class="dots">${range(70, i => `<circle cx="${(i % 14) * 12 + 6}" cy="${Math.floor(i / 14) * 12 + 190}" r="${4.5 - Math.floor(i / 14) * .5}"/>`)}</g>
    <path d="M0 150h34v-26h28v40h22V96h36v60h26v-34h30v50h24v-74h12V82h8v16h12v60h28v-40h34v56h26v-30h40v130H0z" class="h1"/>
    <path d="M0 196h44v-30h40v44h30v-66h46v70h36v-40h40v56h34v-84h36v70h34v-32h60v116H0z" class="h2"/>
    <g class="lit">${range(26, i => `<path d="M${[10, 24, 56, 70, 122, 136, 148, 204, 218, 282, 296, 352, 372][i % 13]} ${(i < 13 ? 206 : 222) + (i * 5) % 9}h6v8h-6z"/>`)}</g>
    <g class="webline">${[0, 18, 36, 54, 72, 90].map(a => `<path d="M400 0L${400 - 190 * Math.cos(a * Math.PI / 180)} ${190 * Math.sin(a * Math.PI / 180)}"/>`).join('')}${[40, 75, 112, 150].map(d => `<path d="M${range(6, i => { const p = (a, q) => `${(400 - q * Math.cos(a * Math.PI / 180)).toFixed(1)} ${(q * Math.sin(a * Math.PI / 180)).toFixed(1)}`; return i ? `Q${p(i * 18 - 9, d * .86)} ${p(i * 18, d)}` : p(0, d); })}"/>`).join('')}</g>`,
};
const scene = (t = theme, cls = '', seed = dayOf(Date.now())) => slotImg('today', 'scene', t) || ownArt('scene', t, 'scene', seed) || (SCENES[t] && (!FX[t] || fx('Scene', t)) ? `<svg class="scene sc-${t} ${cls}" viewBox="0 0 400 260" preserveAspectRatio="xMidY${t === 'titan' ? 'Mid' : 'Max'} slice" aria-hidden="true">${SCENES[t]()}</svg>` : '');
const drawn = () => SCENES[theme] && (!FX[theme] || fx('Scene')) ? `<svg class="scene sc-${theme}" viewBox="0 0 400 260" preserveAspectRatio="xMidY${theme === 'titan' ? 'Mid' : 'Max'} slice" aria-hidden="true">${SCENES[theme]()}</svg>` : '';
const banner = s => { const x = slotImg('subject:' + s, 'scene') || ownArt('scene', theme, 'scene', s ? place(s) : 0) || drawn(); return x ? `<div class="banner">${x}</div>` : ''; };

const confetti = () => !set.confetti ? '' : `<div class="confetti" aria-hidden="true">${Array.from({ length: 26 }, (_, i) => `<i style="--x:${(i * 37) % 100};--d:${(i * 13) % 10};--c:${i % 4}"></i>`).join('')}</div>`;

// ---------- pages ----------
const ICONS = { today: '<path d="M4 5h16v15H4zM4 10h16M9 3v4M15 3v4"/>', subjects: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>', progress: '<path d="M5 20V11M12 20V4M19 20v-6"/>', settings: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.200 2.200M16.200 16.200l2.200 2.200M18.400 5.600l-2.200 2.200M7.800 16.200l-2.200 2.200"/>' };
const TABS = [['', 'Today', 'today'], ['subjects', 'Subjects', 'subjects'], ['find', 'Search', 'search'], ['progress', 'Progress', 'progress'], ['set', 'Settings', 'settings']];
const tabs = page => TABS.map(([to, name, icon]) => `<a href="#/${to}" ${to === page ? 'aria-current="page"' : ''} aria-label="${name}" title="${name}">${slotImg('tab:' + icon, 'tabpic') || `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg>`}</a>`).join('');
const bar = inner => `<div class="bar"><div>${inner}</div></div>`;
const loadBtn = (text, cls = '') => `<button class="wide ${cls}" data-do="file">${text}</button>`;
const meter = (a, n, cls = '') => `<progress class="${cls}" max="${n}" value="${a}" aria-hidden="true"></progress>`;
const row = (href, name, a, n, under = '', s = '') => `<a class="row ${s ? 'has' : ''}" ${s ? hue(s) : ''} href="${href}">${s ? badge(s) : ''}<b>${esc(name)}</b><span class="count num">${a} / ${n}</span>${under ? `<small>${under}</small>` : ''}${meter(a, n)}</a>`;
const strip = html => html.replace(/<[^>]*>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// The back ends with "<br><small>Subject 01 - Chapter · Topic > Section · page 1</small>".
function topic(q) {
  if (q[0].startsWith('own')) return 'My own cards';
  if (!topics.has(q[0])) { const at = q[2].lastIndexOf('<br><small>'), part = at < 0 ? [] : strip(q[2].slice(at)).split(' · '); topics.set(q[0], part.length > 1 && part[1].split(' > ').find(t => !/^\d+ - /.test(t)) || 'General'); }
  return topics.get(q[0]);
}
const byTopic = c => { const m = new Map(); c.q.forEach(q => m.set(topic(q), [...(m.get(topic(q)) || []), q])); return m; };
const missedIn = list => new Set(list.flatMap(q => q[3]).filter(g => cards.has(g) && inReviews(states.get(g)))).size;
const missedTag = n => n ? `<span class="mark num">${n} missed</span>` : '';
const title = (h, sub = '') => `<h1>${h}</h1>${sub ? `<p class="soft">${sub}</p>` : ''}`;
const up = (href, text) => `<a class="btn plain" style="margin-left:-.5rem" href="${href}">‹ ${esc(text)}</a>`;

function start() {
  const phone = /iPhone|iPad/.test(navigator.userAgent), installed = native || matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return `<div class="hi big">${buddy()}</div>` + title('Hi, I’m your revision card') + `<p>Load your card files and we can start. It stays on this device, and after that the app works without internet.</p>
    ${installed || !matchMedia('(pointer: coarse)').matches ? '' : `<p class="note"><b>First add the app to your home screen.</b> ${phone ? 'In Safari, tap Share, then Add to Home Screen. Open the app from there and load your cards in it: an iPhone keeps them apart from Safari.' : 'In Chrome, open the ⋮ menu and tap Add to Home screen.'}</p>`}
    ${loadBtn('Load card files', 'go')}${helpLink('How does it work?')}`;
}

// ---------- how it works ----------
function help() {
  const rate = [['r1', 'Again', 'I did not know it', 'back in 1 minute'], ['r2', 'Hard', 'I knew it, but struggled', 'back a little sooner'], ['r3 go', 'Good', 'I knew it', 'the normal choice'], ['r4', 'Easy', 'I knew it at once', 'back much later']];
  const step = (n, h, text) => `<section class="step"><h2><span class="no">${n}</span>${h}</h2>${text}</section>`;
  return up('#/', 'Today') + `<div class="hi"><div><h1>How it works</h1><p class="soft">Two minutes, then you can start.</p></div>${buddy()}</div>
    ${step(1, 'Solve section questions', `<p>Open <b>Subjects</b>, choose a chapter and press <b>Start solving</b>. Say the answer in your head or write it down <b>before</b> you tap <b>Show answer</b>. Trying to remember is what makes it stick.</p><p>Each question comes once. When you go on, it is put away.</p>`)}
    ${step(2, 'Tap what you missed', `<p>Under every answer you see its single facts. Tap only the ones you did not know. Try it:</p>
      <button class="fact" data-do="demo" aria-pressed="false"><span class="f">How many bones does an adult have?</span><span class="a">206</span><small></small></button>
      <p>A marked fact joins your daily reviews. The facts you knew stay away, so your pile stays small. Tapped by mistake? Tap it again.</p>`)}
    ${step(3, 'Do your daily reviews', `<p>Missed facts come back one by one, just before you would forget them. Be honest with the buttons:</p>
      <div class="list">${rate.map(([c, t, a, b]) => `<div class="how"><span class="rate ${c}">${t}</span><span>${a}<small>${b}</small></span></div>`).join('')}</div>
      <p>Each button shows when the card comes back. You get at most ${set.newDay} new facts a day, which you can change in Settings. The rest wait for the next days.</p>`)}
    ${step(4, 'Pictures and lookalikes', '<p>At the bottom of a subject you find the <b>Picture quiz</b> (what does this show?) and <b>Lookalikes</b> (conditions that are easy to mix up). <b>Knew it</b> puts the card away. <b>Did not know</b> sends it to your daily reviews. Tap a picture to make it bigger.</p>')}
    ${step(5, 'A good study day', '<ol><li><b>Reviews first</b>, while you are fresh. Try not to skip them: they pile up.</li><li><b>Read a chapter</b> in your notes.</li><li><b>Solve its section questions</b> the same day, and mark what you missed.</li><li><b>A few pictures or lookalikes</b> if you have time left.</li></ol><p>See <b>Most missed topics</b> under Progress to decide what to read again.</p>')}
    ${step(6, 'Keep your progress safe', `<p>Your progress is only on this device. Under <b>Settings > Cards and backup</b>, press <b>Save a backup</b> once a week and keep the file somewhere else. Clearing the browser’s data or losing the phone deletes everything without it.</p><p>On a new phone, load the card files first, then the backup.</p>`)}
    ${step(7, 'Add a subject', '<p>Under <b>Subjects</b>, press <b>Load card files</b>. You can choose several at once. A newer file for the same subject replaces the old cards and keeps your progress. After loading, everything works without internet.</p>')}
    ${step(8, 'If you know Anki', '<p>Press <b>⋯</b> on any card to flag, hide, suspend, reset, reschedule or edit it. <b>Today</b> has custom study and your own cards, <b>Search</b> can filter by flag or state, and <b>Settings</b> holds limits, steps, FSRS and difficult cards.</p>')}
    <section class="step keys"><h2>Keys on a laptop</h2><p><b>Space</b> show answer or go on · <b>1–4</b> rate a review · <b>1–9</b> mark a fact · <b>U</b> undo · <b>R</b> reviews · <b>/</b> search · <b>-</b> hide until tomorrow · <b>@</b> suspend · <b>E</b> edit · <b>I</b> card info · <b>Esc</b> close</p></section>
    <a class="btn go wide" href="#/${packs.size ? 'subjects' : ''}">${packs.size ? 'Choose a chapter' : 'Load your first card files'}</a>`;
}
const helpLink = (text = 'How it works') => `<a class="btn wide" href="#/help">${text}</a>`;

function resume() {       // the chapter last worked on, or the first one that is not finished
  const l = meta.get('last'), p = l && packs.get(l.subject);
  if (p?.chapters[l.i] && solved(p.chapters[l.i].q) < p.chapters[l.i].q.length) return [p, l.i];
  for (const s of [...(p ? [p] : []), ...packs.values()]) { const i = s.chapters.findIndex(c => solved(c.q) < c.q.length); if (i >= 0) return [s, i]; }
}

function home() {
  const q = due(), learning = q.soon.length + q.wait.length, n = q.n, more = q.fresh.length - q.left, r = resume(), at = meta.get('backup');
  const parts = [[q.repeat, 'to repeat'], [q.left, 'new'], [learning, 'being learnt']].filter(x => x[0]).map(x => x.join(' ')).join(', ');
  const hour = new Date().getHours(), did = doneToday(), hello = hour >= 4 && hour < 12 ? 'Good morning' : hour >= 12 && hour < 17 ? 'Good afternoon' : 'Good evening';
  const extra = [...packs.values()].flatMap(p => { const k = key(p.subject), i = (p.pics || []).findIndex(c => solved(c.q) < c.q.length); return [i >= 0 && ['Picture quiz', p.subject, `#/p/${k}/${i}`], solved(p.looks) < p.looks.length && ['Lookalikes', p.subject, `#/l/${k}`]].filter(Boolean); });
  return `<div class="hi"><div><h1>${hello}${set.name ? `, ${esc(set.name)}` : ''}</h1><p class="soft">${did ? `You’ve done ${plural(did, 'card')} today.` : 'Ready when you are.'}</p>${fx('Cash') ? counter() : ''}<a class="pick" href="#/set/look">Theme: ${THEMES[theme][0]}</a>${syncButton()}${syncLine()}${ankiLine()}</div>${buddy(n ? 'hello' : did ? 'happy' : 'sleepy')}</div>
    <section class="today ${n ? '' : 'none'} ${n && (artKeys('scene').length || art.has(slotKey('today'))) ? 'photo' : ''}">${n ? scene() : ''}${n ? `<div><b class="big num">${n}</b>${n === 1 ? say('card', 'job', 'titan') : say('cards', 'jobs', 'titans')} ${say('to review', 'to do', 'to face')}</div><p>${parts}${minutes(n) ? `<br>${minutes(n)}` : ''}</p><a class="btn" href="#/r">${say('Start reviews', 'Start the jobs', 'Move out')} <kbd>R</kbd></a>` : `<b>No reviews left today</b><p>${[...states.values()].some(inReviews) ? 'The next ones come back on the day they are due.' : 'Solve section questions and tap what you missed. Those facts come back here.'}</p>`}</section>
    ${laterLine()}${dutyLine(q)}${catchLine(q)}${topLine(q)}${more ? `<p class="soft">${more} more missed ${more === 1 ? 'card waits' : 'cards wait'} for the coming days, ${dutyOf(today_())?.now ? 'paused on duty' : q.pause ? 'paused until you have caught up' : set.newDay + ' new a day'}.</p>` : ''}
    <div class="pair"><a class="btn" href="#/custom">Custom study</a><a class="btn" href="#/new">Add a card</a></div>
    ${r ? `<h2>${say('Continue solving', 'Your mission', 'Your expedition')}</h2><div class="list film">${row(`#/q/${key(r[0].subject)}/${r[1]}`, r[0].chapters[r[1]].name, solved(r[0].chapters[r[1]].q), r[0].chapters[r[1]].q.length, esc(r[0].subject), r[0].subject)}</div>` : ''}
    ${set.heat ? `<h2>My days</h2>${heatmap()}` : ''}
    ${states.size < 20 ? `<h2>New here?</h2>${helpLink()}` : ''}
    ${extra.length ? `<h2>For a change</h2><div class="tiles">${extra.slice(0, 4).map(([t, s, h]) => `<a class="tile" ${hue(s)} href="${h}">${badge(s)}<span><b>${t}</b><small>${esc(s)}</small></span></a>`).join('')}</div>` : ''}
    ${weeklyLine()}${!link && !weeklyOn() && set.backupDays && states.size > 20 && (!at || Date.now() - at > set.backupDays * 86400000) ? `<p class="note">Your progress is only on this device. Last backup: ${at ? new Date(at).toLocaleDateString() : 'never'}.<br><button class="plain" style="padding-left:0" data-do="backup">Save a backup</button></p>` : ''}`;
}

const place = s => [...packs.keys()].sort().indexOf(s);       // neighbours get different pictures
const covers = () => artKeys('scene').length > 1 || artKeys('slot:subject:').length > 0;
const cover = s => { const x = covers() && (slotImg('subject:' + s, 'scene') || ownArt('scene', theme, 'scene', place(s)) || drawn()); return x ? `<span class="cover">${x}</span>` : ''; };
// topics of all subjects, or of the subject whose page is open; a hit opens its chapter at that topic
function foundTopics(text, all) {
  const only = route().p, most = all ? Infinity : 60;
  const words = plainText(text).split(/\s+/).filter(Boolean), box = document.getElementById('topics'); document.getElementById('all-subjects').hidden = all || words.length > 0; if (!words.length && !all) return box.innerHTML = '';
  const hit = (only ? [only] : [...packs.values()]).flatMap(p => p.chapters.flatMap((c, i) => [...byTopic(c)].map(([t, q], j) => ({ p, c, i, j, t, q })))).filter(x => { const name = plainText(`${x.t} ${x.c.name}`); return words.every(w => name.includes(w)); }).sort((a, b) => words.every(w => plainText(b.t).includes(w)) - words.every(w => plainText(a.t).includes(w)));       // the topic itself before its chapter's others
  box.innerHTML = `<p class="soft" role="status">${plural(hit.length, 'topic')}${hit.length > most ? `, first ${most} shown` : ''}</p>` + (hit.length ? `<div class="list">${hit.slice(0, most).map(x => row(`#/c/${key(x.p.subject)}/${x.i}/${x.j}`, x.t, solved(x.q), x.q.length, esc(only ? x.c.name : `${x.p.subject} · ${x.c.name}`), only ? '' : x.p.subject)).join('')}</div>` : '<p class="soft">To search inside questions and facts, use <a href="#/find">Search</a>.</p>');
}
const topicField = '<input type="search" id="find-topic" placeholder="Find a topic" aria-label="Find a topic" autocomplete="off">';
const subjects = () => (covers() ? '' : banner()) + title('Subjects') + `${topicField}<div id="topics"></div><div id="all-subjects"><div class="list ${covers() ? 'covers' : ''}">${[...packs.keys()].sort().map(s => { const all = allQuestions(packs.get(s)); return row('#/s/' + key(s), s, solved(all), all.length, missedTag(missedIn(all)), s).replace('<span class="badge"', cover(s) + '<span class="badge"'); }).join('')}</div><h2>Add more</h2>${loadBtn('Load card files')}</div>`;

function subject(p) {
  const k = key(p.subject);
  const only = due(Date.now(), p.subject).n;
  return up('#/subjects', 'Subjects') + banner(p.subject) + `<div class="named">${badge(p.subject)}<h1>${esc(p.subject)}</h1></div>` + (only ? `<a class="btn wide" href="#/r/${k}">${say('Review only this subject', 'Jobs in this subject', 'Titans in this subject')}: ${plural(only, 'card')}</a>` : '') + `<div class="topic-find">${topicField}<button data-do="browse" aria-pressed="false">Browse topics</button></div><div id="topics"></div><div id="all-subjects"><h2>${say('Chapters', 'Missions', 'Expeditions')}</h2><div class="list">${p.chapters.map((c, i) => row(`#/c/${k}/${i}`, c.name, solved(c.q), c.q.length, `${[...byTopic(c).keys()].map(esc).join(', ')} ${missedTag(missedIn(c.q))}${roundTag(p, c)}`)).join('')}</div>
    ${p.pics?.length ? `<h2>Picture quiz</h2><div class="list">${p.pics.map((c, i) => row(`#/p/${k}/${i}`, c.name, solved(c.q), c.q.length)).join('')}</div>` : ''}
    ${p.looks.length ? `<h2>Lookalikes</h2><div class="list">${row(`#/l/${k}`, 'Easy to mix up', solved(p.looks), p.looks.length, 'Compare conditions side by side')}</div>` : ''}
    <h2>Start again</h2><a class="btn wide" href="#/reset/${k}">Reset this subject or parts of it</a></div>`;
}

function chapter(p, i) {
  const c = p.chapters[i], k = key(p.subject), done = solved(c.q);
  return up('#/s/' + k, p.subject) + title(esc(c.name), `${done} of ${c.q.length} questions solved`) +
    (done < c.q.length ? `<a class="btn go wide" href="#/q/${k}/${i}">${done ? 'Continue' : say('Start solving', 'Start the mission', 'Start the expedition')}</a>` : `<button class="wide" data-do="again">${say('Solve this chapter again', 'Replay this mission', 'Repeat this expedition')}</button>`) + `<div class="pair"><a class="btn" href="#/reset/${k}/${i}">Reset progress</a><a class="btn" href="#/del/${k}">Delete cards</a></div>${done ? '<p class="soft">Solved by mistake? Tap its ✓ to take it back.</p>' : ''}` + roundBox(p, i) +
    [...byTopic(c)].map(([t, qs], j) => `<h2 id="t-${j}">${esc(t)} ${missedTag(missedIn(qs))}</h2><div class="list">${qs.map(q => { const on = isSolved(states.get(q[0])); return `<div class="row q">${on ? `<button class="tick on" data-do="unsolve" data-g="${q[0]}" aria-label="Solved. Mark as not solved">✓</button>` : '<span class="tick" role="img" aria-label="not solved"></span>'}<a href="#/q/${k}/${i}/${q[0]}">${q[1]}</a></div>`; }).join('')}</div>`).join('');
}

const palettes = which => Object.entries(SETTINGS.palette.o).filter(([k]) => which(k)).map(([k, n]) => `<button role="radio" aria-checked="${k === set.palette}" data-do="palette" data-k="${k}" data-theme="scrub" data-palette="${k}"><span class="dabs" aria-hidden="true"><i></i><i></i><i></i><i></i></span>${n}</button>`).join('');
const looks = () => `<div class="themes" role="radiogroup" aria-label="Theme">${Object.entries(THEMES).map(([t, [name, text]]) => `<button class="theme" role="radio" aria-checked="${t === theme}" data-do="theme" data-t="${t}" data-theme="${t}" data-palette="${set.palette}"><span class="shot">${scene(t)}${buddy('happy', t)}</span><span class="name"><b>${name}</b><small>${text}</small></span><span class="tick ${t === theme ? 'on' : ''}">${t === theme ? '✓' : ''}</span></button>`).join('')}</div>
  ${theme === 'scrub' ? `<h2>Colours of Earth</h2><div class="palettes" role="radiogroup" aria-label="Colours">${palettes(k => !k.startsWith('mono'))}</div><h2>One colour</h2><div class="palettes" role="radiogroup" aria-label="One colour">${palettes(k => k.startsWith('mono'))}</div>` : ''}
  ${FX[theme] ? `<a class="btn wide" href="#/set/${theme}">Turn effects on or off</a>` : ''}<a class="btn wide go" href="#/pics">Choose your own pictures for ${THEMES[theme][0]}</a>`;

// ---------- search ----------
const plainText = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();       // so mgso4 finds MgSO₄
function buildIndex() {
  const out = [], add = (kind, g, f, b, href) => out.push({ kind, g, f, b, href, text: plainText(strip(f + ' ' + b)) }), body = b => b.slice(0, b.lastIndexOf('<br><small>') >>> 0);
  packs.forEach(p => {
    const k = key(p.subject);
    Object.keys(p.facts).forEach(g => { const [f, b] = cards.get(g); add('fact', g, f, body(b)); });
    p.chapters.forEach((c, i) => c.q.forEach(q => add('question', q[0], q[1], body(q[2]), `#/q/${k}/${i}/${q[0]}`)));
  });
  mine.forEach((m, g) => { if (g.startsWith('own') && (!m.k || m.k === 'f') && cards.has(g)) { const [f, b] = cards.get(g); add('fact', g, f, b); } });
  return out;
}
const find = () => title('Search') + `<input type="search" id="find" placeholder="Try misoprostol, or HELLP" aria-label="Search all questions and facts" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(sessionStorage.find || '')}">${filterBar()}<div id="found" aria-live="polite"></div>`;
function found(text) {
  const words = plainText(text).split(/\s+/).filter(Boolean), box = document.getElementById('found'); sessionStorage.find = text;
  if (filter !== 'all') { const list = filtered(words); box.innerHTML = selectBar() + list; return; }
  if (text.trim().length < 2) { box.innerHTML = '<p class="soft">Searches every question and fact. Tap a fact to add it to your daily reviews.</p>'; return; }
  index ||= buildIndex();
  const hit = index.filter(x => words.every(w => x.text.includes(w))), facts = hit.filter(x => x.kind === 'fact'), qs = hit.filter(x => x.kind === 'question'), head = (n, w, of) => `<h2>${plural(n, w)}${n > of ? `, first ${of} shown` : ''}</h2>`; shown = hit.map(x => x.g);
  box.innerHTML = selectBar() + (!hit.length ? `<p>Nothing found for “${esc(text)}”. Try fewer words, or the short form used in the notes, such as MgSO4.</p>` :
    (qs.length ? head(qs.length, 'question', 15) + `<div class="list">${qs.slice(0, 15).map(x => selecting ? tickRow(x.g, x.f) : `<a class="row" href="${x.href}"><span>${x.f}</span></a>`).join('')}</div>` : '') + (facts.length ? head(facts.length, 'fact', 40) + facts.slice(0, 40).map(x => selecting ? tickRow(x.g, x.f) : withMenu(x.g, factRow(x.g))).join('') : ''));
}

// ---------- progress ----------
function progressPage() {
  const all = [...packs.values()].flatMap(allQuestions), on = [...states].filter(([g, s]) => inReviews(s) && cards.has(g)).map(x => x[1]);
  const waiting = on.filter(s => s.first === undefined).length, learnt = on.filter(s => s.step === -1), firm = learnt.filter(s => s.due - s.last >= 21).length;
  const weak = [...packs.values()].flatMap(p => p.chapters.flatMap((c, i) => [...byTopic(c)].map(([t, qs]) => ({ t, c, href: `#/c/${key(p.subject)}/${i}`, n: missedIn(qs) })))).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 8);
  const stat = (n, t) => `<div><b class="num">${n}</b><span class="soft">${t}</span></div>`;
  return title('Progress') + `<h2>Questions solved</h2><div class="list">${[...packs.keys()].sort().map(s => { const l = allQuestions(packs.get(s)); return row('#/s/' + key(s), s, solved(l), l.length, '', s); }).join('')}</div>
    <h2>Cards in your reviews</h2><div class="stats">${stat(waiting, 'not started')}${stat(on.length - waiting - learnt.length, 'being learnt')}${stat(learnt.length - firm, 'back within 3 weeks')}${stat(firm, 'back after 3 weeks or more')}</div>
    <h2>Most missed topics</h2>${weak.length ? `<div class="list">${weak.map(x => `<a class="row" href="${x.href}"><b>${esc(x.t)}</b><span class="count num">${x.n} missed</span><small>${esc(x.c.name)}</small>${meter(x.n, weak[0].n, 'm')}</a>`).join('')}</div>` : '<p class="soft">Topics show up here once you tap missed facts.</p>'}
    ${roundsOverview()}
    <a class="btn wide" href="#/stats">Statistics of my reviews</a>`;
}

// ---------- solving ----------
const top_ = (back, a, n, label) => `<header><a class="btn plain" href="${back}" data-back>‹ Close</a>${meter(a, n)}<span>${set.timer && cur ? '<span class="soft num" id="timer">0:00</span>' : ''}${past.length ? '<button class="plain" data-do="undo">Undo</button>' : ''}<span class="soft num">${label}</span>${cur && label ? `${/^#\/[qr]\b/.test(location.hash) ? `<button class="plain dots" data-do="later" data-g="${cur}" aria-label="Save for later"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg></button>` : ''}<button class="plain dots" data-do="menu" data-g="${cur}" aria-label="Card options">⋯</button>` : ''}</span></header>${cur && label ? hud() : ''}`;
const reveal = bar('<button class="go" data-do="show"><span>Show answer</span><kbd>Space</kbd></button>');
const finishedPage = (back, h, text, extra = '') => top_(back, 1, 1, '') + slotImg('finish', 'backdrop') + confetti() + `<div class="closed end">${buddy('happy')}${fx('Passed') ? `<h1 class="passed">${fx('Passed').passed[0]}</h1><p class="respect">${fx('Passed').passed[1]}</p><p><b>${h}</b></p>` : title(h)}<p>${text}</p>${extra}${meta.get('widget') ? widgetLink('Update the iPhone widget') : ''}<a class="btn wide" href="${back}">Close</a></div>`;
const factNote = s => !inReviews(s) ? '' : s.first === undefined ? 'Added to daily reviews' : 'Already in your reviews';
const factRow = g => { const s = states.get(g), f = cards.get(g); return `<button class="fact" data-do="miss" data-g="${g}" aria-pressed="${inReviews(s)}" ${s && s.first !== undefined ? 'disabled' : ''}><span class="f">${f[0]}</span><span class="a">${f[1].split('<br><small>')[0]}</span><small>${factNote(s)}</small></button>`; };
const flagged = () => { const f = states.get(cur)?.flag; return f ? `<span class="flag f${f}" role="img" aria-label="${FLAGS[f]} flag"></span>` : ''; };
const closed = (s, where, front) => `<div class="closed" data-do="show"><div class="sheet stack">${chip(s, where + flagged())}<div class="front">${front}</div></div></div>` + reveal;
const opened = (s, where, front, back) => `<div class="sheet">${chip(s, where + flagged())}<div class="front">${front}</div><div class="back">${back}</div></div>`;

function question(p, i, guid) {
  const c = p.chapters[i], back = `#/c/${key(p.subject)}/${i}`, q = guid ? c.q.find(x => x[0] === guid) : c.q.find(x => !isSolved(states.get(x[0])) && !isLater(states.get(x[0])));
  if (!q && solved(c.q) < c.q.length) { cur = null; return finishedPage(back, 'That is all for now', 'The other questions of this chapter are saved for later.', laterLine()); }
  if (!q) { cur = null; return finishedPage(back, say('Chapter finished', 'Mission finished', 'Expedition finished'), `You solved all ${c.q.length} questions of ${esc(c.name)}, and marked ${plural(missedIn(c.q), 'fact')} as missed.`, (due().left ? '<a class="btn wide go" href="#/r">Start reviews</a>' : '') + roundBox(p, i)); }
  cur = q[0];
  const facts = q[3].filter(g => cards.has(g)), n = solved(c.q), head = top_(back, n, c.q.length, `${n} / ${c.q.length}`), where = esc(topic(q));
  return head + (!open ? closed(p.subject, where, q[1]) : `<div class="${facts.length ? 'two' : ''}">${opened(p.subject, where, q[1], q[2])}${facts.length ? `<section><h2>Tap what you missed</h2>${facts.map(g => withPencil(g, factRow(g))).join('')}</section>` : ''}</div>` + bar('<button class="go" data-do="next"><span>Next question</span><kbd>Space</kbd></button>'));
}

function quiz(p, list, name) {       // pictures and lookalikes: known cards are put away, the others join the daily reviews
  const back = '#/s/' + key(p.subject), q = list.find(x => !isSolved(states.get(x[0]))), n = solved(list);
  if (!q) { cur = null; return finishedPage(back, `${name} finished`, `You went through all ${n}. The ones you did not know are in your daily reviews.`); }
  cur = q[0];
  return top_(back, n, list.length, `${n} / ${list.length}`) + (!open ? closed(p.subject, name, q[1]) : opened(p.subject, name, q[1], q[2]) + bar('<button data-do="unknown"><span>Did not know<br><small>to daily reviews</small></span><kbd>1</kbd></button><button class="go" data-do="next"><span>Knew it<br><small>put away</small></span><kbd>Space</kbd></button>'));
}

const rateBar = (names, s, now) => bar(names.map(([n, t, c, under]) => `<button class="rate r${n} ${c}" data-do="rate" data-n="${n}"><span>${t}${under === undefined ? set.times ? `<br><small>${waitText(answer(s, n, now, chance(cur, s)), now)}</small>` : '' : `<br><small>${under}</small>`}</span><kbd>${n}</kbd></button>`).join(''));
function review(p) {
  const only = p?.subject, back = only ? '#/s/' + key(only) : '#/', today = dayOf(Date.now()), ok = g => { const s = states.get(g); return inReviews(s) && cards.has(g) && !resting(s, today) && (!only || subjectOf(g) === only); };
  if (!cur || !ok(cur)) cur = nextCard(only);
  if (!cur) { const q = due(Date.now(), only), wait = q.wait.length; return finishedPage(back, say('Reviews finished', 'All jobs done', 'All titans defeated'), wait ? `${plural(wait, 'card')} will be ready again in a little while.` : dutyOf(today_())?.now && q.reviews.length ? 'That is all for a duty day. The rest waits for tomorrow.' : catching() && q.late ? `That was today’s share. ${plural(q.late, 'overdue card')} ${q.late === 1 ? 'is' : 'are'} spread over the coming days.` : 'Nothing is left right now. Missed facts come back on the day they are due.', laterLine() + '<a class="btn wide" href="#/custom">Custom study</a>'); }
  const [f, b, subj] = cards.get(cur), left = due(Date.now(), only).n, now = Date.now(), s = states.get(cur), done = new Set(answersOn(today).map(x => x[1])).size;
  return top_(back, done, done + left, `${left} left`) + (!open ? closed(subj, esc(subj), f) : opened(subj, esc(subj), f, b) +
    rateBar(set.two ? [[1, 'Again', ''], [3, 'Good', 'go']] : [[1, 'Again', ''], [2, 'Hard', ''], [3, 'Good', 'go'], [4, 'Easy', '']], s, now));
}
// The same card on the same day always gets the same fuzz, so a button does what it says.
function chance(g, s) { let h = (s.last || 0) >>> 0; for (const c of g) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; h ^= h >>> 15; return (Math.imul(h, 2246822519) >>> 0) / 2 ** 32; }

const route = () => { let [, page = '', s = '', i, g] = location.hash.split('/'), p; if (page === 'look') { page = 'set'; s = 'look'; } try { p = packs.get(decodeURIComponent(s)); } catch { } return { page, s, p, i, g }; };
const STUDY = ['q', 'l', 'p', 'r', 'x'];
function view({ page, s, p, i, g }) {
  if (page === 'help') return help();
  if (page === 'set') return settingsPage(s);
  if (page === 'sync') return syncPage();
  if (page === 'anki') return ankiPage();
  if (page === 'update') return updatePage();
  if (page === 'widget') return widgetPage();
  if (page === 'del') return partsPage(p);
  if (page === 'reset') return resetPage(p, i);
  if (page === 'feedback') return feedbackPage();
  if (page === 'pics') return picturesPage();
  if (page === 'pic') return picturePage(s);
  if (!packs.size) return start();
  if (page === 'r') return review(p);
  if (page === 'x') return cram();
  if (page === 'custom') return custom();
  if (page === 'catch') return catchPage();
  if (page === 'duty') return dutyPage();
  if (page === 'later') return laterPage();
  if (page === 'new' || page === 'edit') return editor(page === 'edit' ? s : null);
  if (page === 'stats') return stats();
  if (page === 'subjects') return subjects();
  if (page === 'find') return find();
  if (page === 'progress') return progressPage();
  if (p && page === 's') return subject(p);
  if (p && page === 'l') return quiz(p, p.looks, 'Lookalikes');
  if (p?.pics?.[i] && page === 'p') return quiz(p, p.pics[i].q, 'Picture quiz');
  if (p?.chapters[i]) { if (page === 'c') return chapter(p, i); if (page === 'q') return question(p, i, g); }
  return home();
}
function render() {
  const r = route(), study = STUDY.includes(r.page) && packs.size > 0; if (!study) cur = null;
  const page = view(r);
  $app.dataset.page = r.page; $app.innerHTML = page; $app.className = page.includes('class="two"') ? '' : 'solo';
  document.body.className = study ? 'study' : packs.size ? '' : 'empty';
  document.getElementById('nav').innerHTML = packs.size ? tabs({ s: 'subjects', c: 'subjects', edit: 'find', new: '', custom: '', catch: '', duty: '', later: '', stats: 'progress', pics: 'set', pic: 'set', del: 'set', reset: 'subjects', widget: 'set', sync: 'set', anki: 'set', update: 'set', feedback: 'set' }[r.page] ?? r.page) : '';
  $app.querySelectorAll('.back a[href]').forEach(a => { a.target = '_blank'; a.rel = 'noopener noreferrer'; });
  if (r.page === 'find') found(document.getElementById('find').value);
  showPictures(); heatToday(); afterRender(study); studyExtras(study); showWall(study); soundPage(study);
  shownAt = Date.now();
}
let urls = [];
async function showPictures() {
  urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
  for (const img of $app.querySelectorAll('img[data-pic]')) {
    img.alt = 'Picture for this question'; if (!img.closest('.edit')) { img.dataset.do = 'zoom'; img.tabIndex = 0; img.setAttribute('role', 'button'); }
    const blob = await req(db.transaction('media').objectStore('media').get(img.dataset.pic)).catch(() => null);
    if (!img.isConnected) return;
    if (blob) { const u = URL.createObjectURL(blob); urls.push(u); img.src = u; } else img.replaceWith('The picture is missing. Load the card file again.');
  }
}
const places = new Map(); let updated = false;       // where each page was scrolled to; a new version of the app is ready
history.scrollRestoration = 'manual';
function go(hash) { if (location.hash === hash) { open = false; cur = null; render(); } else location.hash = hash; }
window.addEventListener('hashchange', e => {
  places.set(new URL(e.oldURL).hash, scrollY); open = false; cur = null;
  const r = route(), study = STUDY.includes(r.page);
  if (updated && !study) return location.reload();
  if (r.page === 'q' && r.p?.chapters[r.i]) save('meta', meta, 'last', { subject: r.p.subject, i: +r.i });
  render(); scrollTo(0, study ? 0 : places.get(location.hash) || 0);
  if (r.page === 'c' && r.g) document.getElementById('t-' + r.g)?.scrollIntoView();
  if (r.page === 'find' && matchMedia('(hover: hover)').matches) document.getElementById('find').focus();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !open && db && !['find', 'new', 'edit', 'set', 'pic', 'sync'].includes(route().page)) render(); });     // counts of a new day

// ---------- taps ----------
async function put(v, entry) {        // answer the card on screen; the page moves on at once, saving goes on behind it
  const g = cur; past.push({ g, before: states.get(g), hash: location.hash, entry, list: session && [...session.list] }); if (past.length > 100) past.shift();
  const done = [setState(g, v)]; if (entry) { log.push(entry); done.push(save('log', new Map(), entry[0], entry)); }
  if (entry ? entry[2] === 1 : !v?.done) cue('wrong'); else if (!missedNow) cue('right'); missedNow = false; effect_(entry ? entry[2] > 1 : !!v?.done);
  if (session && location.hash === '#/x') session.list = session.list.filter(x => x !== g);
  if (!leaving) leaving = entry ? { 1: 'left', 2: 'down', 3: 'right', 4: 'up' }[entry[2]] : v?.done ? 'right' : 'left'; flyOut(); cur = null; open = false; render(); scrollTo(0, 0); await Promise.all(done);
}
function rated(g, s, n, now) {       // the state after an answer; a card forgotten too often is taken out or flagged
  const v = answer(s, n, now, chance(g, s)); if (!(set.leech && v.lapses > (s.lapses || 0) && v.lapses >= set.leech && (v.lapses - set.leech) % Math.ceil(set.leech / 2) === 0)) return v;       // as Anki: again every half threshold
  return set.leechDo === 'suspend' ? { ...v, susp: 1 } : { ...v, flag: 1 };
}
const ACTIONS = {
  zoom(img) {
    const d = document.createElement('dialog'), big = new Image(); big.src = img.src; big.alt = img.alt; d.className = 'zoom'; d.setAttribute('aria-label', 'Picture, tap to close'); d.append(big);
    d.addEventListener('click', () => d.close()); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
  },
  theme(b) { spread(b, () => { useTheme(b.dataset.t); studySettings(); render(); $app.querySelector('[aria-checked=true]').focus({ preventScroll: true }); }); },
  palette(b) { spread(b, () => { set.palette = b.dataset.k; applySettings(); studySettings(); const y = scrollY; render(); scrollTo(0, y); $app.querySelector('.palettes [aria-checked=true]').focus({ preventScroll: true }); }); },
  file: () => $file.click(), backup,
  browse(b) { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); document.getElementById('find-topic').value = ''; foundTopics('', on); },
  demo(b) { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); b.querySelector('small').textContent = on ? 'Added to daily reviews (only an example)' : ''; },
  show() { open = true; render(); cue('show'); },
  async next() {
    const { page, p, i, g } = route(), done = put({ ...flagOnly(states.get(cur)), done: Date.now() });
    if (page === 'q' && g) location.replace(`#/q/${key(p.subject)}/${i}`);     // opened from a list: go on with the next unsolved one
    await done;
  },
  unknown: () => put({ ...flagOnly(states.get(cur)), on: Date.now() }),
  rate(b) {
    const now = Math.max(Date.now(), (log.at(-1)?.[0] || 0) + 1), n = +b.dataset.n, g = cur, s = states.get(g);
    if (session && !session.save && location.hash === '#/x') return cramAnswer(n);
    const v = rated(g, s, n, now); if (v.susp || v.flag && !s.flag) toast(set.leechDo === 'suspend' ? 'Difficult card: taken out of the reviews. Find it under Search.' : 'Difficult card: flagged red.');
    return put(v, [now, g, n, s.step === -1 ? 1 : 0, Math.min(Date.now() - startedAt, 60000), s.step === -1 ? s.due - s.last : 0]);
  },
  async miss(b) {
    const g = b.dataset.g, s = states.get(g); if (s && s.first !== undefined) return;
    const on = inReviews(s), done = setState(g, on ? flagOnly(s) : { ...flagOnly(s), on: Date.now() });
    if (!on) { missedNow = true; cue('wrong'); } b.setAttribute('aria-pressed', !on); b.querySelector('small').textContent = factNote(states.get(g)); await done;      // no new page: keep the scroll position
  },
  async undo() {
    const l = past.pop(); if (!l) return; missedNow = false; const done = [setState(l.g, l.before)];
    if (l.entry) { log = log.filter(x => x !== l.entry); done.push(save('log', new Map(), l.entry[0])); }
    if (session && l.list) session.list = l.list;
    if (location.hash !== l.hash) { location.hash = l.hash; await new Promise(r => addEventListener('hashchange', r, { once: true })); }
    cur = l.g; open = !l.menu; render(); comeBack(); await Promise.all(done);
  },
  async again() {
    const { p, i } = route(), q = p.chapters[i].q;
    if (!confirm('Start this chapter again? Its questions count as unsolved. Your missed facts and their reviews stay.')) return;
    past.length = 0; await Promise.all(q.map(x => setState(x[0], flagOnly(states.get(x[0]))))); render();
  },
};
$app.addEventListener('click', e => {
  const b = e.target.closest('[data-do]'); if (!b) return;
  if (set.vibrate) navigator.vibrate?.(10);
  if (e.detail) b.blur();                                            // so Space does not press it again
  if (b.closest('.bar') && Date.now() - shownAt < 300) return;       // a double tap must not answer the card
  ACTIONS[b.dataset.do](b);
});
$app.addEventListener('input', e => { if (e.target.id === 'find-topic') { $app.querySelector('[data-do=browse]')?.setAttribute('aria-pressed', 'false'); return foundTopics(e.target.value); } if (e.target.id === 'find') { clearTimeout(found.wait); found.wait = setTimeout(() => document.getElementById('found') && found(e.target.value), 150); } });
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !packs.size || document.querySelector('dialog[open]')) return;
  const typing = e.target.matches?.('input:not([type=checkbox]), textarea, select, [contenteditable]'), press = s => { const b = $app.querySelector(s); if (b) { e.preventDefault(); b.click(); } return b; };
  if (typing) return;
  if (!document.body.classList.contains('study')) {
    if (e.key === '/') { e.preventDefault(); go('#/find'); } else if (e.key === 'r') go('#/r');
    return;
  }
  if (e.key === 'Escape') press('[data-back]');
  else if (e.key === 'u') press('[data-do=undo]');
  else if (KEYS[e.key] && cur) { e.preventDefault(); cardAction(KEYS[e.key], cur); }
  else if (e.key === ' ' || e.key === 'Enter') { if (e.target.dataset?.do === 'zoom') { e.preventDefault(); ACTIONS.zoom(e.target); } else if (!e.target.closest('button, a')) press('.bar .go'); }
  else if (/^[1-9]$/.test(e.key)) press(`.bar [data-n="${e.key}"]`) || (e.key === '1' && press('.bar [data-do=unknown]')) || $app.querySelectorAll('.fact')[e.key - 1]?.click();
});
$file.addEventListener('change', async () => {
  const files = [...$file.files]; $file.value = '';
  for (const [i, f] of files.entries()) {
    if (files.length > 1) $app.innerHTML = `<div class="hi big">${buddy()}</div><h1>Loading ${i + 1} of ${files.length}</h1><p class="soft">${esc(f.name)}</p>`;
    try { await load(f); } catch (e) { alert(`${f.name} could not be loaded completely.\n${e.name === 'QuotaExceededError' ? 'There is not enough free space on this device.' : e.message || e}`); topics.clear(); allCards(); render(); }
  }
  if (files.length > 1) { go('#/subjects'); render(); }
});
