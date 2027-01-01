'use strict';
// ---------- themes ----------
const THEMES = { scrub: ['Scrubs', 'Calm green and a yellow highlighter'], meadow: ['Meadow', 'Hand-drawn hills, big skies and paper'], web: ['Web City', 'Comic book red and blue, night rooftops'] };
let theme = 'scrub';
try { if (Object.hasOwn(THEMES, localStorage.theme)) theme = localStorage.theme; } catch { }
function useTheme(t) {
  theme = t; document.documentElement.dataset.theme = t; try { localStorage.theme = t; } catch { }
  document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); });
}
// Pictures the user chose for a theme. They are kept only on this device ('art:<theme>:<scene or buddy>' in the meta store).
const art = new Map();
function showArt(k, blob) { if (art.has(k)) URL.revokeObjectURL(art.get(k)); blob ? art.set(k, URL.createObjectURL(blob)) : art.delete(k); }
const ownArt = (kind, t, cls) => art.has(`art:${t}:${kind}`) ? `<img class="${cls} own" src="${art.get(`art:${t}:${kind}`)}" alt="">` : '';
useTheme(theme); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => useTheme(theme));
const NEW_A_DAY = 25, AHEAD = 20 * MIN;       // a card in its 10-minute wait is shown early when nothing else is left
const $app = document.getElementById('app'), $file = document.getElementById('file');
const packs = new Map(), states = new Map(), cards = new Map(), meta = new Map();   // subject: pack, guid: state, guid: [front, back, subject]
let db, open = false, cur = null, last = null, shownAt = 0;

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const key = s => encodeURIComponent(s);

// ---------- storage ----------
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const finished = t => new Promise((ok, no) => { t.oncomplete = ok; t.onabort = t.onerror = () => no(t.error); });
async function openDb() {
  const r = indexedDB.open('revise', 2);
  r.onupgradeneeded = () => ['packs', 'states', 'meta', 'media'].forEach(n => r.result.objectStoreNames.contains(n) || r.result.createObjectStore(n));     // 2: pictures
  r.onblocked = () => { $app.textContent = 'Revise is open in another tab. Close that tab to go on.'; };
  db = await req(r); db.onversionchange = () => db.close();
  for (const [name, map] of [['packs', packs], ['states', states], ['meta', meta]]) {
    const s = db.transaction(name).objectStore(name), [k, v] = await Promise.all([req(s.getAllKeys()), req(s.getAll())]);
    k.forEach((x, i) => map.set(x, v[i]));
  }
  packs.forEach(addCards);
  meta.forEach((v, k) => { if (k.startsWith('art:')) showArt(k, v); });
}
async function save(store, map, k, v) {
  v === undefined ? map.delete(k) : map.set(k, v);
  try {
    const t = db.transaction(store, 'readwrite'), s = t.objectStore(store);
    v === undefined ? s.delete(k) : s.put(v, k);
    await finished(t);
  } catch (e) { alert('This could not be saved on your device. Free some space, then close and open the app again.\n' + e); }
}
const setState = (g, v) => save('states', states, g, v);
function addCards(p) { Object.entries(p.facts).forEach(([g, c]) => cards.set(g, [...c, p.subject])); [...p.looks, ...allPics(p)].forEach(([g, f, b]) => cards.set(g, [f, b, p.subject])); }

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
const isBackup = p => p.v === 1 && Number.isFinite(p.at) && isObject(p.states) && Object.entries(p.states).every(([g, s]) => isId(g) && isObject(s) && Object.values(s).every(Number.isFinite));

async function load(file) {
  let p; try { p = JSON.parse(await file.text()); } catch { p = null; }
  if (isObject(p) && p.kind === 'cards' && isPack(p) && hasPics(p)) {
    const { media = {}, ...pack } = p, files = Object.entries(media).map(([n, b]) => [n, new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type: imageType(b) })]);
    const t = db.transaction(['packs', 'media'], 'readwrite'), m = t.objectStore('media'), done = finished(t);
    t.objectStore('packs').put(pack, p.subject); m.delete(IDBKeyRange.bound(p.subject + '/', p.subject + '/\uffff')); files.forEach(([n, b]) => m.put(b, n)); await done;
    packs.set(p.subject, pack); index = null; topics.clear(); cards.clear(); packs.forEach(addCards);
    navigator.storage?.persist?.().catch(() => {});
    go('#/s/' + key(p.subject));
  } else if (isObject(p) && p.kind === 'backup' && isBackup(p)) {
    const n = Object.keys(p.states).length;
    if (!confirm(`Backup of ${new Date(p.at).toLocaleDateString()} with ${plural(n, 'card')}. It replaces the progress on this phone (${plural(states.size, 'card')}). Continue?`)) return;
    const t = db.transaction('states', 'readwrite'), s = t.objectStore('states'); s.clear(); Object.entries(p.states).forEach(([g, v]) => s.put(v, g)); await finished(t);
    states.clear(); Object.entries(p.states).forEach(([g, v]) => states.set(g, v)); last = cur = null; go('#/');
  } else alert(`${file.name || 'This'} is not a card file or a backup from this app. It was skipped.`);
}

async function backup() {
  const now = Date.now(), d = new Date(now), name = `revise-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.txt`;
  const file = new File([JSON.stringify({ kind: 'backup', v: 1, at: now, states: Object.fromEntries(states) })], name, { type: 'text/plain' });   // .txt: Android does not share .json
  let shared = false;
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); shared = true; } catch (e) { if (e.name === 'AbortError') return; }
  }
  if (!shared) { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  await save('meta', meta, 'backup', now); render();
}

// ---------- what is due ----------
const inReviews = s => s.on !== undefined;
function due(now = Date.now()) {
  const today = dayOf(now), out = { soon: [], wait: [], reviews: [], fresh: [], started: 0 };
  for (const [g, s] of states) {
    if (!inReviews(s)) continue;
    if (s.first === today) out.started++;
    if (!cards.has(g)) continue;
    if (s.first === undefined) out.fresh.push(g);
    else if (s.step >= 0) (s.due <= now ? out.soon : out.wait).push(g);
    else if (s.due <= today) out.reviews.push(g);
  }
  out.left = Math.min(out.fresh.length, Math.max(0, NEW_A_DAY - out.started));
  return out;
}
const pickOne = a => a[Math.floor(Math.random() * a.length)];
function nextCard() {
  const now = Date.now(), q = due(now), soonest = a => a.reduce((x, y) => states.get(x).due <= states.get(y).due ? x : y);
  if (q.soon.length) return soonest(q.soon);
  const n = q.reviews.length + q.left;
  if (n) return Math.random() * n < q.left ? pickOne(q.fresh) : pickOne(q.reviews);     // new and old, all subjects mixed
  const ahead = q.wait.filter(g => states.get(g).due <= now + AHEAD);
  return ahead.length ? soonest(ahead) : null;
}
const solved = list => list.filter(q => states.has(q[0])).length;
const allQuestions = p => p.chapters.flatMap(c => c.q), allPics = p => (p.pics || []).flatMap(c => c.q);
const doneToday = () => { const t = dayOf(Date.now()); return [...states.values()].filter(s => s.last === t || s.done && dayOf(s.done) === t).length; };

// ---------- looks: the little card, subject colours and icons ----------
// mood: hello, happy or sleepy
function buddy(mood = 'hello', t = theme) {
  const own = ownArt('buddy', t, 'buddy'); if (own) return own;
  const extra = { scrub: '', meadow: '<path d="M66 13C64 3 72-5 84-6c0 11-7 19-18 19zM66 13L78 0" class="leaf"/>', web: '<path d="M62 14V-60" class="thread"/><path d="M29 47q16-9 33 0 17-10 35-3-1 14-16 15-11 0-18-7-6 9-18 10-14 0-16-15z" class="mask"/>' }[t];
  const eyes = { hello: '<g class="blink"><circle cx="47" cy="52" r="4.5"/><circle cx="75" cy="50" r="4.5"/></g>', happy: '<path d="M41 54q6-9 12 0M69 52q6-9 12 0" class="l"/>', sleepy: '<path d="M41 52q6 6 12 0M69 50q6 6 12 0" class="l"/>' }[mood];
  const mouth = { hello: '<path d="M54 64q8 8 16-1" class="l"/>', happy: '<path d="M52 62q10 17 20-1z"/>', sleepy: '<ellipse cx="63" cy="67" rx="3.5" ry="4"/>' }[mood];
  return `<svg class="buddy ${mood} b-${t}" viewBox="0 0 120 112" aria-hidden="true"><ellipse cx="62" cy="106" rx="34" ry="4" class="shade"/>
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
const badge = s => `<span class="badge" ${hue(s)}><svg viewBox="0 0 24 24" aria-hidden="true">${look(s)[1]}</svg></span>`;
const chip = (s, text) => `<p class="chip" ${hue(s)}>${text}</p>`;
// Scenery, drawn for this app. Colours come from the theme, so each scene has a day and a night.
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const cloud = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-46 12a15 15 0 0 1 8-28 22 22 0 0 1 40-9 18 18 0 0 1 30 12 13 13 0 0 1 10 25z"/></g>`;
const SCENES = {
  meadow: () => `<rect width="400" height="260" class="s1"/><circle cx="330" cy="48" r="20" class="sun"/><g class="cloud">${cloud(90, 78, 1.25)}${cloud(300, 112, 1.5)}${cloud(205, 46, .6)}</g>
    <path d="M0 176q60-48 130-24t120-16 150 18v106H0z" class="h1"/><path d="M0 206q90-46 190-14t210-22v90H0z" class="h2"/>
    <g class="tree">${[[38, 178, 1], [60, 184, .7], [352, 172, 1.2], [322, 182, .75], [378, 180, .8]].map(([x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-2 0h4v16h-4z" class="trunk"/><path d="M0-34c12 0 19 9 17 18 6 8-2 20-17 20s-23-12-17-20c-2-9 5-18 17-18z"/></g>`).join('')}</g>
    <g transform="translate(232 178)"><path d="M0 0h30v17H0z" class="wall"/><path d="M-5 1L15-15 35 1z" class="roof"/><path d="M12 6h6v11h-6zM22-16h4v10h-4z" class="door"/></g>
    <path d="M0 236q110-30 220-10t180-12v46H0z" class="h3"/><path d="M247 196q-6 20-40 30t-52 34h44q8-20 32-30t22-34z" class="road"/>
    <g class="flowers">${range(16, i => `<circle cx="${(i * 53 + 14) % 400}" cy="${238 + (i * 7) % 18}" r="${2 + i % 2}"/>`)}</g><g class="flies">${range(9, i => `<circle cx="${(i * 97 + 30) % 400}" cy="${120 + (i * 31) % 100}" r="2"/>`)}</g>`,
  web: () => `<rect width="400" height="260" class="s1"/><circle cx="246" cy="112" r="34" class="sun"/><g class="dots">${range(70, i => `<circle cx="${(i % 14) * 12 + 6}" cy="${Math.floor(i / 14) * 12 + 190}" r="${4.5 - Math.floor(i / 14) * .5}"/>`)}</g>
    <path d="M0 150h34v-26h28v40h22V96h36v60h26v-34h30v50h24v-74h12V82h8v16h12v60h28v-40h34v56h26v-30h40v130H0z" class="h1"/>
    <path d="M0 196h44v-30h40v44h30v-66h46v70h36v-40h40v56h34v-84h36v70h34v-32h60v116H0z" class="h2"/>
    <g class="lit">${range(26, i => `<path d="M${[10, 24, 56, 70, 122, 136, 148, 204, 218, 282, 296, 352, 372][i % 13]} ${(i < 13 ? 206 : 222) + (i * 5) % 9}h6v8h-6z"/>`)}</g>
    <g class="webline">${[0, 18, 36, 54, 72, 90].map(a => `<path d="M400 0L${400 - 190 * Math.cos(a * Math.PI / 180)} ${190 * Math.sin(a * Math.PI / 180)}"/>`).join('')}${[40, 75, 112, 150].map(d => `<path d="M${range(6, i => { const p = (a, q) => `${(400 - q * Math.cos(a * Math.PI / 180)).toFixed(1)} ${(q * Math.sin(a * Math.PI / 180)).toFixed(1)}`; return i ? `Q${p(i * 18 - 9, d * .86)} ${p(i * 18, d)}` : p(0, d); })}"/>`).join('')}</g>`,
};
const scene = (t = theme, cls = '') => ownArt('scene', t, 'scene') || (SCENES[t] ? `<svg class="scene sc-${t} ${cls}" viewBox="0 0 400 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${SCENES[t]()}</svg>` : '');
const banner = () => { const x = scene(); return x ? `<div class="banner">${x}</div>` : ''; };

const confetti = () => `<div class="confetti" aria-hidden="true">${Array.from({ length: 26 }, (_, i) => `<i style="--x:${(i * 37) % 100};--d:${(i * 13) % 10};--c:${i % 4}"></i>`).join('')}</div>`;

// ---------- pages ----------
const ICONS = { today: '<path d="M4 5h16v15H4zM4 10h16M9 3v4M15 3v4"/>', subjects: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>', progress: '<path d="M5 20V11M12 20V4M19 20v-6"/>' };
const TABS = [['', 'Today', 'today'], ['subjects', 'Subjects', 'subjects'], ['find', 'Search', 'search'], ['progress', 'Progress', 'progress']];
const tabs = page => TABS.map(([to, name, icon]) => `<a href="#/${to}" ${to === page ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg>${name}</a>`).join('');
const bar = inner => `<div class="bar"><div>${inner}</div></div>`;
const loadBtn = (text, cls = '') => `<button class="wide ${cls}" data-do="file">${text}</button>`;
const meter = (a, n, cls = '') => `<progress class="${cls}" max="${n}" value="${a}" aria-hidden="true"></progress>`;
const row = (href, name, a, n, under = '', s = '') => `<a class="row ${s ? 'has' : ''}" ${s ? hue(s) : ''} href="${href}">${s ? badge(s) : ''}<b>${esc(name)}</b><span class="count num">${a} / ${n}</span>${under ? `<small>${under}</small>` : ''}${meter(a, n)}</a>`;
const strip = html => html.replace(/<[^>]*>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// The back ends with "<br><small>Subject 01 - Chapter · Topic > Section · page 1</small>".
const topics = new Map();
function topic(q) {
  if (!topics.has(q[0])) { const at = q[2].lastIndexOf('<br><small>'), part = at < 0 ? [] : strip(q[2].slice(at)).split(' · '); topics.set(q[0], part.length > 1 && part[1].split(' > ').find(t => !/^\d+ - /.test(t)) || 'General'); }
  return topics.get(q[0]);
}
const byTopic = c => { const m = new Map(); c.q.forEach(q => m.set(topic(q), [...(m.get(topic(q)) || []), q])); return m; };
const missedIn = list => new Set(list.flatMap(q => q[3]).filter(g => states.has(g))).size;
const missedTag = n => n ? `<span class="mark num">${n} missed</span>` : '';
const title = (h, sub = '') => `<h1>${h}</h1>${sub ? `<p class="soft">${sub}</p>` : ''}`;
const up = (href, text) => `<a class="btn plain" style="margin-left:-.5rem" href="${href}">‹ ${esc(text)}</a>`;

function start() {
  const phone = /iPhone|iPad/.test(navigator.userAgent), installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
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
      <p>Each button shows when the card comes back. You get at most ${NEW_A_DAY} new facts a day. The rest wait for the next days.</p>`)}
    ${step(4, 'Pictures and lookalikes', '<p>At the bottom of a subject you find the <b>Picture quiz</b> (what does this show?) and <b>Lookalikes</b> (conditions that are easy to mix up). <b>Knew it</b> puts the card away. <b>Did not know</b> sends it to your daily reviews. Tap a picture to make it bigger.</p>')}
    ${step(5, 'A good study day', '<ol><li><b>Reviews first</b>, while you are fresh. Try not to skip them: they pile up.</li><li><b>Read a chapter</b> in your notes.</li><li><b>Solve its section questions</b> the same day, and mark what you missed.</li><li><b>A few pictures or lookalikes</b> if you have time left.</li></ol><p>See <b>Most missed topics</b> under Progress to decide what to read again.</p>')}
    ${step(6, 'Keep your progress safe', `<p>Your progress is only on this device. Under <b>Progress</b>, press <b>Save a backup</b> once a week and keep the file somewhere else. Clearing the browser’s data or losing the phone deletes everything without it.</p><p>On a new phone, load the card files first, then the backup.</p>`)}
    ${step(7, 'Add a subject', '<p>Under <b>Subjects</b>, press <b>Load card files</b>. You can choose several at once. A newer file for the same subject replaces the old cards and keeps your progress. After loading, everything works without internet.</p>')}
    <section class="step keys"><h2>Keys on a laptop</h2><p><b>Space</b> show answer or go on · <b>1–4</b> rate a review · <b>1–9</b> mark a fact · <b>U</b> undo · <b>R</b> reviews · <b>/</b> search · <b>Esc</b> close</p></section>
    <a class="btn go wide" href="#/${packs.size ? 'subjects' : ''}">${packs.size ? 'Choose a chapter' : 'Load your first card files'}</a>`;
}
const helpLink = (text = 'How it works') => `<a class="btn wide" href="#/help">${text}</a>`;

function resume() {       // the chapter last worked on, or the first one that is not finished
  const l = meta.get('last'), p = l && packs.get(l.subject);
  if (p?.chapters[l.i] && solved(p.chapters[l.i].q) < p.chapters[l.i].q.length) return [p, l.i];
  for (const s of [...(p ? [p] : []), ...packs.values()]) { const i = s.chapters.findIndex(c => solved(c.q) < c.q.length); if (i >= 0) return [s, i]; }
}

function home() {
  const q = due(), learning = q.soon.length + q.wait.length, n = learning + q.reviews.length + q.left, more = q.fresh.length - q.left, r = resume(), at = meta.get('backup');
  const parts = [[q.reviews.length, 'to repeat'], [q.left, 'new'], [learning, 'being learnt']].filter(x => x[0]).map(x => x.join(' ')).join(', ');
  const hour = new Date().getHours(), did = doneToday(), hello = hour >= 4 && hour < 12 ? 'Good morning' : hour >= 12 && hour < 17 ? 'Good afternoon' : 'Good evening';
  const extra = [...packs.values()].flatMap(p => { const k = key(p.subject), i = (p.pics || []).findIndex(c => solved(c.q) < c.q.length); return [i >= 0 && ['Picture quiz', p.subject, `#/p/${k}/${i}`], solved(p.looks) < p.looks.length && ['Lookalikes', p.subject, `#/l/${k}`]].filter(Boolean); });
  return `<div class="hi"><div><h1>${hello}</h1><p class="soft">${did ? `You’ve done ${plural(did, 'card')} today.` : 'Ready when you are.'}</p><a class="pick" href="#/look">Theme: ${THEMES[theme][0]}</a></div>${buddy(n ? 'hello' : did ? 'happy' : 'sleepy')}</div>
    <section class="today ${n ? '' : 'none'} ${n && art.has(`art:${theme}:scene`) ? 'photo' : ''}">${n ? scene() : ''}${n ? `<div><b class="big num">${n}</b>${n === 1 ? 'card' : 'cards'} to review</div><p>${parts}</p><a class="btn" href="#/r">Start reviews <kbd>R</kbd></a>` : `<b>No reviews left today</b><p>${[...states.values()].some(inReviews) ? 'The next ones come back on the day they are due.' : 'Solve section questions and tap what you missed. Those facts come back here.'}</p>`}</section>
    ${more ? `<p class="soft">${more} more missed ${more === 1 ? 'card waits' : 'cards wait'} for the coming days, ${NEW_A_DAY} new a day.</p>` : ''}
    ${r ? `<h2>Continue solving</h2><div class="list film">${row(`#/q/${key(r[0].subject)}/${r[1]}`, r[0].chapters[r[1]].name, solved(r[0].chapters[r[1]].q), r[0].chapters[r[1]].q.length, esc(r[0].subject), r[0].subject)}</div>` : ''}
    ${states.size < 20 ? `<h2>New here?</h2>${helpLink()}` : ''}
    ${extra.length ? `<h2>For a change</h2><div class="tiles">${extra.slice(0, 4).map(([t, s, h]) => `<a class="tile" ${hue(s)} href="${h}">${badge(s)}<span><b>${t}</b><small>${esc(s)}</small></span></a>`).join('')}</div>` : ''}
    ${states.size > 20 && (!at || Date.now() - at > 7 * 86400000) ? `<p class="note">Your progress is only on this device. Last backup: ${at ? new Date(at).toLocaleDateString() : 'never'}.<br><button class="plain" style="padding-left:0" data-do="backup">Save a backup</button></p>` : ''}`;
}

const subjects = () => banner() + title('Subjects') + `<div class="list">${[...packs.keys()].sort().map(s => { const all = allQuestions(packs.get(s)); return row('#/s/' + key(s), s, solved(all), all.length, missedTag(missedIn(all)), s); }).join('')}</div><h2>Add more</h2>${loadBtn('Load card files')}`;

function subject(p) {
  const k = key(p.subject);
  return up('#/subjects', 'Subjects') + banner() + `<div class="named">${badge(p.subject)}<h1>${esc(p.subject)}</h1></div>` + `<h2>Chapters</h2><div class="list">${p.chapters.map((c, i) => row(`#/c/${k}/${i}`, c.name, solved(c.q), c.q.length, `${[...byTopic(c).keys()].map(esc).join(', ')} ${missedTag(missedIn(c.q))}`)).join('')}</div>
    ${p.pics?.length ? `<h2>Picture quiz</h2><div class="list">${p.pics.map((c, i) => row(`#/p/${k}/${i}`, c.name, solved(c.q), c.q.length)).join('')}</div>` : ''}
    ${p.looks.length ? `<h2>Lookalikes</h2><div class="list">${row(`#/l/${k}`, 'Easy to mix up', solved(p.looks), p.looks.length, 'Compare conditions side by side')}</div>` : ''}`;
}

function chapter(p, i) {
  const c = p.chapters[i], k = key(p.subject), done = solved(c.q);
  return up('#/s/' + k, p.subject) + title(esc(c.name), `${done} of ${c.q.length} questions solved`) +
    (done < c.q.length ? `<a class="btn go wide" href="#/q/${k}/${i}">${done ? 'Continue' : 'Start solving'}</a>` : '<button class="wide" data-do="again">Solve this chapter again</button>') +
    [...byTopic(c)].map(([t, qs]) => `<h2>${esc(t)} ${missedTag(missedIn(qs))}</h2><div class="list">${qs.map(q => { const on = states.has(q[0]); return `<a class="row q" href="#/q/${k}/${i}/${q[0]}"><span class="tick ${on ? 'on' : ''}" role="img" aria-label="${on ? 'solved' : 'not solved'}">${on ? '✓' : ''}</span><span>${q[1]}</span></a>`; }).join('')}</div>`).join('');
}

const looks = () => up('#/progress', 'Progress') + title('Choose a theme', 'Each one follows the light or dark setting of your device.') + `<div class="themes" role="radiogroup" aria-label="Theme">${Object.entries(THEMES).map(([t, [name, text]]) => `<button class="theme" role="radio" aria-checked="${t === theme}" data-do="theme" data-t="${t}" data-theme="${t}"><span class="shot">${scene(t)}${buddy('happy', t)}</span><span class="name"><b>${name}</b><small>${text}</small></span><span class="tick ${t === theme ? 'on' : ''}">${t === theme ? '✓' : ''}</span></button>`).join('')}</div>
  <h2>Your own pictures for ${THEMES[theme][0]}</h2><p class="soft">Choose any picture from your device. It stays on this device and is not in the backup.</p>
  ${[['scene', 'Background', 'A wide picture works best.'], ['buddy', 'Character', 'A PNG with a clear background works best.']].map(([k, name, text]) => `<div class="own-pic"><div><b>${name}</b><small>${text}</small></div><button data-do="art" data-k="${k}">${art.has(`art:${theme}:${k}`) ? 'Change' : 'Choose'}</button>${art.has(`art:${theme}:${k}`) ? `<button class="plain" data-do="noArt" data-k="${k}" aria-label="Remove ${name.toLowerCase()} picture">Remove</button>` : ''}</div>`).join('')}`;

// ---------- search ----------
let index = null;
const plainText = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();       // so mgso4 finds MgSO₄
function buildIndex() {
  const out = [], add = (kind, g, f, b, href) => out.push({ kind, g, f, b, href, text: plainText(strip(f + ' ' + b)) }), body = b => b.slice(0, b.lastIndexOf('<br><small>') >>> 0);
  packs.forEach(p => {
    const k = key(p.subject);
    Object.entries(p.facts).forEach(([g, [f, b]]) => add('fact', g, f, body(b)));
    p.chapters.forEach((c, i) => c.q.forEach(q => add('question', q[0], q[1], body(q[2]), `#/q/${k}/${i}/${q[0]}`)));
  });
  return out;
}
const find = () => title('Search') + `<input type="search" id="find" placeholder="Try misoprostol, or HELLP" aria-label="Search all questions and facts" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(sessionStorage.find || '')}"><div id="found" aria-live="polite"></div>`;
function found(text) {
  const words = plainText(text).split(/\s+/).filter(Boolean), box = document.getElementById('found'); sessionStorage.find = text;
  if (text.trim().length < 2) { box.innerHTML = '<p class="soft">Searches every question and fact. Tap a fact to add it to your daily reviews.</p>'; return; }
  index ||= buildIndex();
  const hit = index.filter(x => words.every(w => x.text.includes(w))), facts = hit.filter(x => x.kind === 'fact'), qs = hit.filter(x => x.kind === 'question'), head = (n, w, of) => `<h2>${plural(n, w)}${n > of ? `, first ${of} shown` : ''}</h2>`;
  box.innerHTML = !hit.length ? `<p>Nothing found for “${esc(text)}”. Try fewer words, or the short form used in the notes, such as MgSO4.</p>` :
    (qs.length ? head(qs.length, 'question', 15) + `<div class="list">${qs.slice(0, 15).map(x => `<a class="row" href="${x.href}"><span>${x.f}</span></a>`).join('')}</div>` : '') + (facts.length ? head(facts.length, 'fact', 40) + facts.slice(0, 40).map(x => factRow(x.g)).join('') : '');
}

// ---------- progress ----------
function progressPage() {
  const all = [...packs.values()].flatMap(allQuestions), on = [...states].filter(([g, s]) => inReviews(s) && cards.has(g)).map(x => x[1]), at = meta.get('backup');
  const waiting = on.filter(s => s.first === undefined).length, learnt = on.filter(s => s.step === -1), firm = learnt.filter(s => s.due - s.last >= 21).length;
  const weak = [...packs.values()].flatMap(p => p.chapters.flatMap((c, i) => [...byTopic(c)].map(([t, qs]) => ({ t, c, href: `#/c/${key(p.subject)}/${i}`, n: missedIn(qs), of: new Set(qs.filter(q => states.has(q[0])).flatMap(q => q[3])).size })))).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 8);
  const stat = (n, t) => `<div><b class="num">${n}</b><span class="soft">${t}</span></div>`;
  return title('Progress') + `<h2>Questions solved</h2><div class="list">${[...packs.keys()].sort().map(s => { const l = allQuestions(packs.get(s)); return row('#/s/' + key(s), s, solved(l), l.length, '', s); }).join('')}</div>
    <h2>Cards in your reviews</h2><div class="stats">${stat(waiting, 'not started')}${stat(on.length - waiting - learnt.length, 'being learnt')}${stat(learnt.length - firm, 'back within 3 weeks')}${stat(firm, 'back after 3 weeks or more')}</div>
    <h2>Most missed topics</h2>${weak.length ? `<div class="list">${weak.map(x => `<a class="row" href="${x.href}"><b>${esc(x.t)}</b><span class="count num">${x.n} missed</span><small>${esc(x.c.name)}</small>${meter(x.n, weak[0].n, 'm')}</a>`).join('')}</div>` : '<p class="soft">Topics show up here once you tap missed facts.</p>'}
    <h2>Backup</h2><p class="soft">Your progress is only on this device. Last backup: ${at ? new Date(at).toLocaleDateString() : 'never'}.</p><button class="wide" data-do="backup">Save a backup</button>${loadBtn('Load a backup')}<h2>Look</h2><a class="btn wide" href="#/look">Change the theme</a><h2>Help</h2>${helpLink()}`;
}

// ---------- solving ----------
const top_ = (back, a, n, label) => `<header><a class="btn plain" href="${back}" data-back>‹ Close</a>${meter(a, n)}<span>${last ? '<button class="plain" data-do="undo">Undo</button>' : ''}<span class="soft num">${label}</span></span></header>`;
const reveal = bar('<button class="go" data-do="show"><span>Show answer</span><kbd>Space</kbd></button>');
const finishedPage = (back, h, text, extra = '') => top_(back, 1, 1, '') + confetti() + `<div class="closed end">${buddy('happy')}${title(h)}<p>${text}</p>${extra}<a class="btn wide" href="${back}">Close</a></div>`;
const factNote = s => !s ? '' : s.first === undefined ? 'Added to daily reviews' : 'Already in your reviews';
const factRow = g => { const s = states.get(g), f = cards.get(g); return `<button class="fact" data-do="miss" data-g="${g}" aria-pressed="${!!s}" ${s && s.first !== undefined ? 'disabled' : ''}><span class="f">${f[0]}</span><span class="a">${f[1].split('<br><small>')[0]}</span><small>${factNote(s)}</small></button>`; };
const closed = (s, where, front) => `<div class="closed" data-do="show"><div class="sheet stack">${chip(s, where)}<div class="front">${front}</div></div></div>` + reveal;
const opened = (s, where, front, back) => `<div class="sheet">${chip(s, where)}<div class="front">${front}</div><div class="back">${back}</div></div>`;

function question(p, i, guid) {
  const c = p.chapters[i], back = `#/c/${key(p.subject)}/${i}`, q = guid ? c.q.find(x => x[0] === guid) : c.q.find(x => !states.has(x[0]));
  if (!q) { cur = null; return finishedPage(back, 'Chapter finished', `You solved all ${c.q.length} questions of ${esc(c.name)}, and marked ${plural(missedIn(c.q), 'fact')} as missed.`, due().left ? '<a class="btn wide go" href="#/r">Start reviews</a>' : ''); }
  cur = q[0];
  const facts = q[3].filter(g => cards.has(g)), n = solved(c.q), head = top_(back, n, c.q.length, `${n} / ${c.q.length}`), where = esc(topic(q));
  return head + (!open ? closed(p.subject, where, q[1]) : `<div class="${facts.length ? 'two' : ''}">${opened(p.subject, where, q[1], q[2])}${facts.length ? `<section><h2>Tap what you missed</h2>${facts.map(factRow).join('')}</section>` : ''}</div>` + bar('<button class="go" data-do="next"><span>Next question</span><kbd>Space</kbd></button>'));
}

function quiz(p, list, name) {       // pictures and lookalikes: known cards are put away, the others join the daily reviews
  const back = '#/s/' + key(p.subject), q = list.find(x => !states.has(x[0])), n = solved(list);
  if (!q) { cur = null; return finishedPage(back, `${name} finished`, `You went through all ${n}. The ones you did not know are in your daily reviews.`); }
  cur = q[0];
  return top_(back, n, list.length, `${n} / ${list.length}`) + (!open ? closed(p.subject, name, q[1]) : opened(p.subject, name, q[1], q[2]) + bar('<button data-do="unknown"><span>Did not know<br><small>to daily reviews</small></span><kbd>1</kbd></button><button class="go" data-do="next"><span>Knew it<br><small>put away</small></span><kbd>Space</kbd></button>'));
}

function review() {
  if (!cur || !states.get(cur)?.on || !cards.has(cur)) cur = nextCard();
  if (!cur) return finishedPage('#/', 'Reviews finished', 'Nothing is left right now. Missed facts come back on the day they are due.');
  const [f, b, subj] = cards.get(cur), q = due(), now = Date.now(), s = states.get(cur), left = q.soon.length + q.wait.length + q.reviews.length + q.left, done = [...states.values()].filter(x => x.last === dayOf(now) && x.step === -1).length;
  return top_('#/', done, done + left, `${left} left`) + (!open ? closed(subj, esc(subj), f) : opened(subj, esc(subj), f, b) +
    bar(['Again', 'Hard', 'Good', 'Easy'].map((t, i) => `<button class="rate r${i + 1} ${i === 2 ? 'go' : ''}" data-do="rate" data-n="${i + 1}"><span>${t}<br><small>${waitText(answer(s, i + 1, now, chance(cur, s)), now)}</small></span><kbd>${i + 1}</kbd></button>`).join('')));
}
// The same card on the same day always gets the same fuzz, so a button does what it says.
function chance(g, s) { let h = (s.last || 0) >>> 0; for (const c of g) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; h ^= h >>> 15; return (Math.imul(h, 2246822519) >>> 0) / 2 ** 32; }

const route = () => { const [, page = '', s = '', i, g] = location.hash.split('/'); let p; try { p = packs.get(decodeURIComponent(s)); } catch { } return { page, p, i, g }; };
function view({ page, p, i, g }) {
  if (page === 'help') return help();
  if (page === 'look') return looks();
  if (!packs.size) return start();
  if (page === 'r') return review();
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
  const r = route(), html = view(r), study = ['q', 'l', 'p', 'r'].includes(r.page) && packs.size > 0;
  $app.innerHTML = html; $app.className = html.includes('class="two"') ? '' : 'solo';
  document.body.className = study ? 'study' : packs.size ? '' : 'empty';
  document.getElementById('nav').innerHTML = packs.size ? tabs(['s', 'c'].includes(r.page) ? 'subjects' : r.page === 'look' ? 'progress' : r.page) : '';
  $app.querySelectorAll('.back a[href]').forEach(a => { a.target = '_blank'; a.rel = 'noopener noreferrer'; });
  if (r.page === 'find') found(document.getElementById('find').value);
  showPictures();
  shownAt = Date.now();
}
let urls = [];
async function showPictures() {
  urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
  for (const img of $app.querySelectorAll('img[data-pic]')) {
    img.alt = 'Picture for this question'; img.dataset.do = 'zoom'; img.tabIndex = 0; img.setAttribute('role', 'button');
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
  const r = route(), study = ['q', 'l', 'p', 'r'].includes(r.page);
  if (updated && !study) return location.reload();
  if (r.page === 'q' && r.p?.chapters[r.i]) save('meta', meta, 'last', { subject: r.p.subject, i: +r.i });
  render(); scrollTo(0, study ? 0 : places.get(location.hash) || 0);
  if (r.page === 'find' && matchMedia('(hover: hover)').matches) document.getElementById('find').focus();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !open && db && route().page !== 'find') render(); });     // counts of a new day

// ---------- taps ----------
async function put(v) {        // answer the card on screen; the page moves on at once, saving goes on behind it
  const g = cur; last = { g, before: states.get(g), hash: location.hash }; const done = setState(g, v);
  cur = null; open = false; render(); scrollTo(0, 0); await done;
}
const ACTIONS = {
  zoom(img) {
    const d = document.createElement('dialog'), big = new Image(); big.src = img.src; big.alt = img.alt; d.className = 'zoom'; d.setAttribute('aria-label', 'Picture, tap to close'); d.append(big);
    d.addEventListener('click', () => d.close()); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
  },
  theme(b) { useTheme(b.dataset.t); render(); $app.querySelector('[aria-checked=true]').focus({ preventScroll: true }); },
  art(b) {
    const k = `art:${theme}:${b.dataset.k}`, i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.hidden = true; document.body.append(i);
    i.addEventListener('cancel', () => i.remove());
    i.addEventListener('change', async () => {
      const f = i.files[0]; i.remove(); if (!f) return;
      try {
        const bmp = await createImageBitmap(f), z = Math.min(1, 1280 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');     // phone photos are far bigger than the screen needs
        c.width = Math.max(1, Math.round(bmp.width * z)); c.height = Math.max(1, Math.round(bmp.height * z)); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        const blob = await new Promise((ok, no) => c.toBlob(x => x ? ok(x) : no(Error('empty')), 'image/webp', .85));
        await save('meta', meta, k, blob); showArt(k, blob); render();
      } catch { alert('This picture could not be used. Try a JPG or PNG.'); }
    });
    i.click();
  },
  async noArt(b) { const k = `art:${theme}:${b.dataset.k}`; showArt(k); const done = save('meta', meta, k); render(); await done; },
  file: () => $file.click(), backup,
  demo(b) { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); b.querySelector('small').textContent = on ? 'Added to daily reviews (only an example)' : ''; },
  show() { open = true; render(); },
  async next() {
    const { page, p, i, g } = route(), done = put({ done: Date.now() });
    if (page === 'q' && g) location.replace(`#/q/${key(p.subject)}/${i}`);     // opened from a list: go on with the next unsolved one
    await done;
  },
  unknown: () => put({ on: Date.now() }),
  rate(b) { const now = Date.now(), s = states.get(cur); return put(answer(s, +b.dataset.n, now, chance(cur, s))); },
  async miss(b) {
    const g = b.dataset.g, s = states.get(g); if (s && s.first !== undefined) return;
    const done = setState(g, s ? undefined : { on: Date.now() });
    b.setAttribute('aria-pressed', !s); b.querySelector('small').textContent = factNote(states.get(g)); await done;      // no new page: keep the scroll position
  },
  async undo() {
    const l = last; last = null; const done = setState(l.g, l.before);
    if (location.hash !== l.hash) { location.hash = l.hash; await new Promise(r => addEventListener('hashchange', r, { once: true })); }
    cur = l.g; open = true; render(); await done;
  },
  async again() {
    const { p, i } = route(), q = p.chapters[i].q;
    if (!confirm('Start this chapter again? Its questions count as unsolved. Your missed facts and their reviews stay.')) return;
    last = null; await Promise.all(q.map(x => setState(x[0]))); render();
  },
};
$app.addEventListener('click', e => {
  const b = e.target.closest('[data-do]'); if (!b) return;
  if (e.detail) b.blur();                                            // so Space does not press it again
  if (b.closest('.bar') && Date.now() - shownAt < 300) return;       // a double tap must not answer the card
  ACTIONS[b.dataset.do](b);
});
$app.addEventListener('input', e => { if (e.target.id === 'find') { clearTimeout(found.wait); found.wait = setTimeout(() => document.getElementById('found') && found(e.target.value), 150); } });
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !packs.size || document.querySelector('dialog[open]')) return;
  const typing = e.target.id === 'find', press = s => { const b = $app.querySelector(s); if (b) { e.preventDefault(); b.click(); } return b; };
  if (typing) return;
  if (!document.body.classList.contains('study')) {
    if (e.key === '/') { e.preventDefault(); go('#/find'); } else if (e.key === 'r') go('#/r');
    return;
  }
  if (e.key === 'Escape') press('[data-back]');
  else if (e.key === 'u') press('[data-do=undo]');
  else if (e.key === ' ' || e.key === 'Enter') { if (e.target.dataset?.do === 'zoom') { e.preventDefault(); ACTIONS.zoom(e.target); } else if (!e.target.closest('button, a')) press('.bar .go'); }
  else if (/^[1-9]$/.test(e.key)) press(`.bar [data-n="${e.key}"]`) || (e.key === '1' && press('.bar [data-do=unknown]')) || $app.querySelectorAll('.fact')[e.key - 1]?.click();
});
$file.addEventListener('change', async () => {
  const files = [...$file.files]; $file.value = '';
  for (const [i, f] of files.entries()) {
    if (files.length > 1) $app.innerHTML = `<div class="hi big">${buddy()}</div><h1>Loading ${i + 1} of ${files.length}</h1><p class="soft">${esc(f.name)}</p>`;
    try { await load(f); } catch (e) { alert(`${f.name} could not be saved on this device.\n${e}`); }
  }
  if (files.length > 1) { go('#/subjects'); render(); }
});

openDb().then(() => render(), e => { $app.textContent = 'This browser does not let the app store cards. Private browsing may be on. ' + e; });
if ('serviceWorker' in navigator && navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { updated = true; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
