'use strict';
const NEW_A_DAY = 25, AHEAD = 20 * MIN;       // a card in its 10-minute wait is shown early when nothing else is left
const $app = document.getElementById('app'), $file = document.getElementById('file');
const packs = new Map(), states = new Map(), cards = new Map(), meta = new Map();   // subject: pack, guid: state, guid: [front, back]
let db, open = false, cur = null, last = null, shownAt = 0;

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const key = s => encodeURIComponent(s);

// ---------- storage ----------
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const finished = t => new Promise((ok, no) => { t.oncomplete = ok; t.onabort = t.onerror = () => no(t.error); });
async function openDb() {
  const r = indexedDB.open('revise', 1);
  r.onupgradeneeded = () => ['packs', 'states', 'meta'].forEach(n => r.result.createObjectStore(n));
  db = await req(r);
  for (const [name, map] of [['packs', packs], ['states', states], ['meta', meta]]) {
    const s = db.transaction(name).objectStore(name), [k, v] = await Promise.all([req(s.getAllKeys()), req(s.getAll())]);
    k.forEach((x, i) => map.set(x, v[i]));
  }
  packs.forEach(addCards);
}
async function save(store, map, k, v) {
  v === undefined ? map.delete(k) : map.set(k, v);
  try {
    const t = db.transaction(store, 'readwrite'), s = t.objectStore(store);
    v === undefined ? s.delete(k) : s.put(v, k);
    await finished(t);
  } catch (e) { alert('This answer could not be saved on your phone. Free some space, then close and open the app again.\n' + e); }
}
const setState = (g, v) => save('states', states, g, v);
function addCards(p) { Object.entries(p.facts).forEach(([g, c]) => cards.set(g, c)); p.looks.forEach(([g, f, b]) => cards.set(g, [f, b])); }

// ---------- loading files ----------
const isText = x => typeof x === 'string', isId = x => isText(x) && /^\w{1,60}$/.test(x);
const isCard = c => Array.isArray(c) && isId(c[0]) && isText(c[1]) && isText(c[2]);
const isObject = x => x && typeof x === 'object' && !Array.isArray(x);
function isPack(p) {
  return p.v === 1 && isText(p.subject) && p.subject && Array.isArray(p.chapters) && p.chapters.every(c => isObject(c) && isText(c.name) && Array.isArray(c.q) && c.q.every(q => isCard(q) && Array.isArray(q[3]) && q[3].every(isId)))
    && isObject(p.facts) && Object.entries(p.facts).every(([g, c]) => isCard([g, ...(Array.isArray(c) ? c : [])])) && Array.isArray(p.looks) && p.looks.every(isCard);
}
const isBackup = p => p.v === 1 && Number.isFinite(p.at) && isObject(p.states) && Object.entries(p.states).every(([g, s]) => isId(g) && isObject(s) && Object.values(s).every(Number.isFinite));

async function load(file) {
  let p; try { p = JSON.parse(await file.text()); } catch { p = null; }
  if (isObject(p) && p.kind === 'cards' && isPack(p)) {
    const t = db.transaction('packs', 'readwrite'); t.objectStore('packs').put(p, p.subject); await finished(t);
    packs.set(p.subject, p); index = null; topics.clear(); cards.clear(); packs.forEach(addCards);
    navigator.storage?.persist?.().catch(() => {});
    go('#/s/' + key(p.subject));
  } else if (isObject(p) && p.kind === 'backup' && isBackup(p)) {
    const n = Object.keys(p.states).length;
    if (!confirm(`Backup of ${new Date(p.at).toLocaleDateString()} with ${plural(n, 'card')}. It replaces the progress on this phone (${plural(states.size, 'card')}). Continue?`)) return;
    const t = db.transaction('states', 'readwrite'), s = t.objectStore('states'); s.clear(); Object.entries(p.states).forEach(([g, v]) => s.put(v, g)); await finished(t);
    states.clear(); Object.entries(p.states).forEach(([g, v]) => states.set(g, v)); last = cur = null; go('#/');
  } else alert('This is not a card file or a backup from this app. Nothing was changed.');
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
const allQuestions = p => p.chapters.flatMap(c => c.q);

// ---------- pages ----------
const ICONS = { today: '<path d="M4 5h16v15H4zM4 10h16M9 3v4M15 3v4"/>', subjects: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>', progress: '<path d="M5 20V11M12 20V4M19 20v-6"/>' };
const TABS = [['', 'Today', 'today'], ['subjects', 'Subjects', 'subjects'], ['find', 'Search', 'search'], ['progress', 'Progress', 'progress']];
const tabs = page => TABS.map(([to, name, icon]) => `<a href="#/${to}" ${to === page ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg>${name}</a>`).join('');
const bar = inner => `<div class="bar"><div>${inner}</div></div>`;
const loadBtn = (text, cls = '') => `<button class="wide ${cls}" data-do="file">${text}</button>`;
const meter = (a, n, cls = '') => `<progress class="${cls}" max="${n}" value="${a}" aria-hidden="true"></progress>`;
const row = (href, name, a, n, under = '') => `<a class="row" href="${href}"><b>${esc(name)}</b><span class="count num">${a} / ${n}</span>${under ? `<small>${under}</small>` : ''}${meter(a, n)}</a>`;
const strip = html => html.replace(/<[^>]*>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// The back ends with "<br><small>Subject 01 - Chapter · Topic > Section · page 1</small>".
const topics = new Map();
function topic(q) {
  if (!topics.has(q[0])) { const at = q[2].lastIndexOf('<br><small>'), part = at < 0 ? [] : strip(q[2].slice(at)).split(' · '); topics.set(q[0], part.length > 1 ? part[1].split(' > ')[0] : 'Other'); }
  return topics.get(q[0]);
}
const byTopic = c => { const m = new Map(); c.q.forEach(q => m.set(topic(q), [...(m.get(topic(q)) || []), q])); return m; };
const missedIn = list => new Set(list.flatMap(q => q[3]).filter(g => states.has(g))).size;
const missedTag = n => n ? `<span class="mark num">${n} missed</span>` : '';
const title = (h, sub = '') => `<h1>${h}</h1>${sub ? `<p class="soft">${sub}</p>` : ''}`;
const up = (href, text) => `<a class="btn plain" style="margin-left:-.5rem" href="${href}">‹ ${esc(text)}</a>`;

function start() {
  const phone = /iPhone|iPad/.test(navigator.userAgent), installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return title('Revise') + `<p>Load a card file to start. It stays on this device, and after that the app works without internet.</p>
    ${installed || !matchMedia('(pointer: coarse)').matches ? '' : `<p class="note"><b>First add the app to your home screen.</b> ${phone ? 'In Safari, tap Share, then Add to Home Screen. Open the app from there and load your cards in it: an iPhone keeps them apart from Safari.' : 'In Chrome, open the ⋮ menu and tap Add to Home screen.'}</p>`}
    ${loadBtn('Load a card file', 'go')}`;
}

function resume() {       // the chapter last worked on, or the first one that is not finished
  const l = meta.get('last'), p = l && packs.get(l.subject);
  if (p?.chapters[l.i] && solved(p.chapters[l.i].q) < p.chapters[l.i].q.length) return [p, l.i];
  for (const s of [...(p ? [p] : []), ...packs.values()]) { const i = s.chapters.findIndex(c => solved(c.q) < c.q.length); if (i >= 0) return [s, i]; }
}

function home() {
  const q = due(), learning = q.soon.length + q.wait.length, n = learning + q.reviews.length + q.left, more = q.fresh.length - q.left, r = resume(), at = meta.get('backup');
  const parts = [[q.reviews.length, 'to repeat'], [q.left, 'new'], [learning, 'being learnt']].filter(x => x[0]).map(x => x.join(' ')).join(', ');
  return title('Today') + `<section class="today ${n ? '' : 'none'}">${n ? `<div><b class="big num">${n}</b>${n === 1 ? 'card' : 'cards'} to review</div><p>${parts}</p><a class="btn" href="#/r">Start reviews <kbd>R</kbd></a>` : `<b>No reviews left today</b><p>${[...states.values()].some(inReviews) ? 'The next ones come back on the day they are due.' : 'Solve section questions and tap what you missed. Those facts come back here.'}</p>`}</section>
    ${more ? `<p class="soft">${more} more missed ${more === 1 ? 'fact waits' : 'facts wait'} for the coming days, ${NEW_A_DAY} new a day.</p>` : ''}
    ${r ? `<h2>Continue solving</h2><div class="list">${row(`#/q/${key(r[0].subject)}/${r[1]}`, r[0].chapters[r[1]].name, solved(r[0].chapters[r[1]].q), r[0].chapters[r[1]].q.length, esc(r[0].subject))}</div>` : ''}
    ${states.size > 20 && (!at || Date.now() - at > 7 * 86400000) ? `<p class="note">Your progress is only on this device. Last backup: ${at ? new Date(at).toLocaleDateString() : 'never'}.<br><button class="plain" style="padding-left:0" data-do="backup">Save a backup</button></p>` : ''}`;
}

const subjects = () => title('Subjects') + `<div class="list">${[...packs.keys()].sort().map(s => { const all = allQuestions(packs.get(s)); return row('#/s/' + key(s), s, solved(all), all.length, missedTag(missedIn(all))); }).join('')}</div><h2>Add more</h2>${loadBtn('Load a card file')}`;

function subject(p) {
  const k = key(p.subject);
  return up('#/subjects', 'Subjects') + title(esc(p.subject)) + `<h2>Chapters</h2><div class="list">${p.chapters.map((c, i) => row(`#/c/${k}/${i}`, c.name, solved(c.q), c.q.length, `${[...byTopic(c).keys()].map(esc).join(', ')} ${missedTag(missedIn(c.q))}`)).join('')}</div>
    ${p.looks.length ? `<h2>Lookalikes</h2><div class="list">${row(`#/l/${k}`, 'Easy to mix up', solved(p.looks), p.looks.length, 'Compare conditions side by side')}</div>` : ''}`;
}

function chapter(p, i) {
  const c = p.chapters[i], k = key(p.subject), done = solved(c.q);
  return up('#/s/' + k, p.subject) + title(esc(c.name), `${done} of ${c.q.length} questions solved`) +
    (done < c.q.length ? `<a class="btn go wide" href="#/q/${k}/${i}">${done ? 'Continue' : 'Start solving'}</a>` : '<button class="wide" data-do="again">Solve this chapter again</button>') +
    [...byTopic(c)].map(([t, qs]) => `<h2>${esc(t)} ${missedTag(missedIn(qs))}</h2><div class="list">${qs.map(q => { const on = states.has(q[0]); return `<a class="row q" href="#/q/${k}/${i}/${q[0]}"><span class="tick ${on ? 'on' : ''}" role="img" aria-label="${on ? 'solved' : 'not solved'}">${on ? '✓' : ''}</span><span>${q[1]}</span></a>`; }).join('')}</div>`).join('');
}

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
  return title('Progress') + `<h2>Questions solved</h2><div class="list">${[...packs.keys()].sort().map(s => { const l = allQuestions(packs.get(s)); return row('#/s/' + key(s), s, solved(l), l.length); }).join('')}</div>
    <h2>Missed facts</h2><div class="stats">${stat(waiting, 'not started')}${stat(on.length - waiting - learnt.length, 'being learnt')}${stat(learnt.length - firm, 'back within 3 weeks')}${stat(firm, 'back after 3 weeks or more')}</div>
    <h2>Most missed topics</h2>${weak.length ? `<div class="list">${weak.map(x => `<a class="row" href="${x.href}"><b>${esc(x.t)}</b><span class="count num">${x.n} missed</span><small>${esc(x.c.name)}</small>${meter(x.n, weak[0].n, 'm')}</a>`).join('')}</div>` : '<p class="soft">Topics show up here once you tap missed facts.</p>'}
    <h2>Backup</h2><p class="soft">Your progress is only on this device. Last backup: ${at ? new Date(at).toLocaleDateString() : 'never'}.</p><button class="wide" data-do="backup">Save a backup</button>${loadBtn('Load a backup')}`;
}

// ---------- solving ----------
const top_ = (back, a, n, label) => `<header><a class="btn plain" href="${back}" data-back>‹ Close</a>${meter(a, n)}<span>${last ? '<button class="plain" data-do="undo">Undo</button>' : ''}<span class="soft num">${label}</span></span></header>`;
const reveal = bar('<button class="go" data-do="show"><span>Show answer</span><kbd>Space</kbd></button>');
const finishedPage = (back, h, text, extra = '') => top_(back, 1, 1, '') + `<div class="closed" style="cursor:auto">${title(h)}<p>${text}</p>${extra}<a class="btn wide" href="${back}">Close</a></div>`;
const factNote = s => !s ? '' : s.first === undefined ? 'Added to daily reviews' : 'Already in your reviews';
const factRow = g => { const s = states.get(g), f = cards.get(g); return `<button class="fact" data-do="miss" data-g="${g}" aria-pressed="${!!s}" ${s && s.first !== undefined ? 'disabled' : ''}><span class="f">${f[0]}</span><span class="a">${f[1].split('<br><small>')[0]}</span><small>${factNote(s)}</small></button>`; };
const closed = (where, front) => `<div class="closed" data-do="show"><p class="soft where">${where}</p><div class="front">${front}</div></div>` + reveal;

function question(p, i, guid) {
  const c = p.chapters[i], back = `#/c/${key(p.subject)}/${i}`, q = guid ? c.q.find(x => x[0] === guid) : c.q.find(x => !states.has(x[0]));
  if (!q) { cur = null; return finishedPage(back, 'Chapter finished', `You solved all ${c.q.length} questions of ${esc(c.name)}, and marked ${plural(missedIn(c.q), 'fact')} as missed.`, due().left ? '<a class="btn wide go" href="#/r">Start reviews</a>' : ''); }
  cur = q[0];
  const facts = q[3].filter(g => cards.has(g)), n = solved(c.q), head = top_(back, n, c.q.length, `${n} / ${c.q.length}`), where = `${esc(c.name)} · ${esc(topic(q))}`;
  return head + (!open ? closed(where, q[1]) : `<p class="soft where">${where}</p><div class="front">${q[1]}</div>
    <div class="${facts.length ? 'two' : ''}"><div class="back">${q[2]}</div>${facts.length ? `<section><h2>Tap what you missed</h2>${facts.map(factRow).join('')}</section>` : ''}</div>` + bar('<button class="go" data-do="next"><span>Next question</span><kbd>Space</kbd></button>'));
}

function lookalike(p) {
  const back = '#/s/' + key(p.subject), q = p.looks.find(x => !states.has(x[0])), n = solved(p.looks);
  if (!q) { cur = null; return finishedPage(back, 'Lookalikes finished', `You went through all ${n}. The ones you did not know are in your daily reviews.`); }
  cur = q[0];
  return top_(back, n, p.looks.length, `${n} / ${p.looks.length}`) + (!open ? closed('Lookalikes', q[1]) : `<p class="soft where">Lookalikes</p><div class="front">${q[1]}</div><div class="back">${q[2]}</div>` + bar('<button data-do="unknown"><span>Did not know<br><small>to daily reviews</small></span><kbd>1</kbd></button><button class="go" data-do="next"><span>Knew it<br><small>put away</small></span><kbd>Space</kbd></button>'));
}

function review() {
  if (!cur || !states.get(cur)?.on || !cards.has(cur)) cur = nextCard();
  if (!cur) return finishedPage('#/', 'Reviews finished', 'Nothing is left right now. Missed facts come back on the day they are due.');
  const [f, b] = cards.get(cur), q = due(), now = Date.now(), s = states.get(cur), left = q.soon.length + q.wait.length + q.reviews.length + q.left, done = [...states.values()].filter(x => x.last === dayOf(now) && x.step === -1).length;
  return top_('#/', done, done + left, `${left} left`) + (!open ? closed('Daily reviews', f) : `<p class="soft where">Daily reviews</p><div class="front">${f}</div><div class="back">${b}</div>` +
    bar(['Again', 'Hard', 'Good', 'Easy'].map((t, i) => `<button class="${i === 2 ? 'go' : ''}" data-do="rate" data-n="${i + 1}"><span>${t}<br><small>${waitText(answer(s, i + 1, now, chance(cur, s)), now)}</small></span><kbd>${i + 1}</kbd></button>`).join('')));
}
// The same card on the same day always gets the same fuzz, so a button does what it says.
function chance(g, s) { let h = (s.last || 0) >>> 0; for (const c of g) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; h ^= h >>> 15; return (Math.imul(h, 2246822519) >>> 0) / 2 ** 32; }

const route = () => { const [, page = '', s = '', i, g] = location.hash.split('/'); let p; try { p = packs.get(decodeURIComponent(s)); } catch { } return { page, p, i, g }; };
function view({ page, p, i, g }) {
  if (!packs.size) return start();
  if (page === 'r') return review();
  if (page === 'subjects') return subjects();
  if (page === 'find') return find();
  if (page === 'progress') return progressPage();
  if (p && page === 's') return subject(p);
  if (p && page === 'l') return lookalike(p);
  if (p?.chapters[i]) { if (page === 'c') return chapter(p, i); if (page === 'q') return question(p, i, g); }
  return home();
}
function render() {
  const r = route(), html = view(r), study = ['q', 'l', 'r'].includes(r.page) && packs.size > 0;
  $app.innerHTML = html; $app.className = html.includes('class="two"') ? '' : 'solo';
  document.body.className = study ? 'study' : packs.size ? '' : 'empty';
  document.getElementById('nav').innerHTML = packs.size ? tabs(['s', 'c'].includes(r.page) ? 'subjects' : r.page) : '';
  $app.querySelectorAll('.back a[href]').forEach(a => { a.target = '_blank'; a.rel = 'noopener noreferrer'; });
  if (r.page === 'find') found(document.getElementById('find').value);
  shownAt = Date.now();
}
const places = new Map(); let updated = false;       // where each page was scrolled to; a new version of the app is ready
history.scrollRestoration = 'manual';
function go(hash) { if (location.hash === hash) { open = false; cur = null; render(); } else location.hash = hash; }
window.addEventListener('hashchange', e => {
  places.set(new URL(e.oldURL).hash, scrollY); open = false; cur = null;
  const r = route(), study = ['q', 'l', 'r'].includes(r.page);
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
  file: () => $file.click(), backup,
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
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !packs.size) return;
  const typing = e.target.id === 'find', press = s => { const b = $app.querySelector(s); if (b) { e.preventDefault(); b.click(); } return b; };
  if (typing) return;
  if (!document.body.classList.contains('study')) {
    if (e.key === '/') { e.preventDefault(); go('#/find'); } else if (e.key === 'r') go('#/r');
    return;
  }
  if (e.key === 'Escape') press('[data-back]');
  else if (e.key === 'u') press('[data-do=undo]');
  else if (e.key === ' ' || e.key === 'Enter') { if (!e.target.closest('button, a')) press('.bar .go'); }
  else if (/^[1-9]$/.test(e.key)) press(`.bar [data-n="${e.key}"]`) || (e.key === '1' && press('.bar [data-do=unknown]')) || $app.querySelectorAll('.fact')[e.key - 1]?.click();
});
$file.addEventListener('change', async () => {
  const f = $file.files[0]; $file.value = ''; if (!f) return;
  try { await load(f); } catch (e) { alert('The file could not be saved on this phone. Nothing was changed.\n' + e); }
});

openDb().then(() => render(), e => { $app.textContent = 'This browser does not let the app store cards. Private browsing may be on. ' + e; });
if ('serviceWorker' in navigator && navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { updated = true; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
