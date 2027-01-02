'use strict';
// Settings pages and the things Anki has around its reviews: card options, filters, own cards, custom study, statistics.
const FLAGS = { 1: 'Red', 2: 'Orange', 3: 'Green', 4: 'Blue' }, KEYS = { '-': 'bury', '@': 'susp', e: 'edit', i: 'info' };
let startedAt = Date.now(), ticking, showing, lock, filter = 'all';

function toast(text) {
  let t = document.getElementById('toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = text; t.hidden = false; clearTimeout(toast.off); toast.off = setTimeout(() => { t.hidden = true; }, 4000);
}
function studyExtras(study) {        // timer, answer after a while, screen on
  clearInterval(ticking); clearTimeout(showing);
  if (study && !open) startedAt = Date.now();
  if (study && cur && set.timer) ticking = setInterval(() => { const t = document.getElementById('timer'), s = Math.floor((Date.now() - startedAt) / 1000); if (t) t.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, 500);
  if (study && cur && !open && set.autoShow) showing = setTimeout(() => { if (!document.querySelector('dialog[open]')) ACTIONS.show(); }, set.autoShow * 1000);
  const want = study && set.awake;
  if (native) return native.awake(!!want);
  if (want && !lock) { lock = 'asked'; navigator.wakeLock?.request('screen').then(l => { lock = l; l.addEventListener('release', () => { lock = null; }); }, () => { lock = null; }); }
  else if (!want && lock?.release) lock.release();
}

// ---------- card options ----------
const today_ = () => dayOf(Date.now()), when = d => new Date(Date.now() + (d - today_()) * 86400000).toLocaleDateString();
function stateText(s) {
  if (s?.susp) return 'Suspended'; if (s?.bury === today_()) return 'Hidden until tomorrow';
  if (!inReviews(s)) return s?.done ? 'Solved' : 'Not in your reviews';
  if (s.first === undefined) return 'New, not started'; if (s.step >= 0) return 'Being learnt';
  const n = s.due - today_(); return n <= 0 ? 'Due now' : `Comes back in ${spell(n)}`;
}
function sheet(inner, label) {
  const d = document.createElement('dialog'); d.className = 'menu'; d.setAttribute('aria-label', label); d.innerHTML = inner + '<button class="wide" data-m="">Close</button>';
  d.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b && e.target !== d) return; d.close(); if (b?.dataset.m) cardAction(b.dataset.m, b.dataset.g, +b.dataset.n); });
  d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); return d;
}
function cardMenu(g) {
  const s = states.get(g), on = inReviews(s), fact = cards.has(g), b = (m, t, n = 0) => `<button class="wide" data-m="${m}" data-g="${g}" data-n="${n}">${t}</button>`;
  sheet(`<p class="soft">${stateText(s)}</p><div class="flags" role="group" aria-label="Flag">${[0, 1, 2, 3, 4].map(n => `<button data-m="flag" data-g="${g}" data-n="${n}" aria-pressed="${(s?.flag || 0) === n}" aria-label="${n ? FLAGS[n] + ' flag' : 'No flag'}"><span class="flag f${n}"></span></button>`).join('')}</div>
    ${on ? b('bury', s.bury === today_() ? 'Show again today' : 'Hide until tomorrow') + b('susp', s.susp ? 'Put back into the reviews' : 'Suspend: stop showing it') + b('plan', 'Choose when it comes back') + b('forget', 'Start over as a new card') : ''}
    ${s?.done && !on ? b('unsolve', 'Mark as not solved') : ''}${fact && !on ? b('add', 'Add to my daily reviews') : ''}${b('edit', 'Edit this card')}${on ? b('drop', 'Take out of my reviews') : ''}${b('info', 'Card info')}${b('delete', 'Delete this card')}`, 'Card options');
}
async function cardAction(what, g, n) {
  const s = states.get(g), today = today_(), on = inReviews(s); let v;
  if (what === 'info') return cardInfo(g);
  if (what === 'delete') return remove([g]);
  if (what === 'edit') return go('#/edit/' + g);
  if (!on && ['bury', 'susp', 'plan', 'forget', 'drop'].includes(what)) return toast('This card is not in your daily reviews.');
  if (what === 'flag') { v = { ...s, flag: n }; if (!n) delete v.flag; if (!Object.keys(v).length) v = undefined; }
  if (what === 'later') { if (!['q', 'r'].includes(route().page)) return; v = { ...s, later: today }; }
  if (what === 'bury') { v = { ...s, bury: today }; if (s.bury === today) delete v.bury; }
  if (what === 'susp') { v = { ...s, susp: 1 }; if (s.susp) delete v.susp; }
  if (what === 'add') v = { ...flagOnly(s), on: Date.now() };
  if (what === 'drop') v = flagOnly(s);
  if (what === 'unsolve') { if (!s?.done || on) return; v = flagOnly(s); }
  if (what === 'forget') v = { ...flagOnly(s), on: Date.now() };
  if (what === 'plan') {
    const days = prompt('In how many days should this card come back? (0 = today)', '7'); if (days === null) return;
    if (!/^\d{1,4}$/.test(days.trim())) return toast('Please write a whole number of days.');
    const d = +days, { bury, susp, ...keep } = s, m = s.s ? [s.s, s.d] : [Math.max(d, 1), 5]; v = { ...keep, s: m[0], d: m[1], first: s.first ?? today, last: s.last ?? today, step: -1, re: 0, due: today + d };
  }
  past.push({ g, before: s, hash: location.hash, menu: true, list: session && [...session.list] });
  if (session && ['bury', 'susp', 'later', 'drop', 'forget', 'plan'].includes(what)) session.list = session.list.filter(x => x !== g);
  const done = setState(g, v), gone = ['bury', 'susp', 'later', 'plan', 'forget', 'drop'].includes(what), study = STUDY.includes(route().page);
  if (study && gone && (what === 'later' || route().page !== 'q')) { cur = null; open = false; }
  if (what === 'later' && route().g) { const r = route(); location.replace(`#/q/${key(r.p.subject)}/${r.i}`); }
  const y = scrollY; render(); scrollTo(0, study && gone ? 0 : y);
  toast({ flag: n ? `${FLAGS[n]} flag` : 'Flag removed', bury: v?.bury ? 'Hidden until tomorrow' : 'Shown again', susp: v?.susp ? 'Suspended. Find it under Search.' : 'Back in the reviews', plan: v && `Comes back on ${when(v.due || 0)}`, forget: 'Starts over as a new card', add: 'Added to your daily reviews', later: 'Saved for later. Find it on Today.', drop: 'Taken out of your reviews' }[what]);
  await done;
}
function cardInfo(g) {
  const s = states.get(g) || {}, seen = log.filter(x => x[1] === g), line = (a, b) => b === undefined ? '' : `<tr><th scope="row">${a}</th><td>${b}</td></tr>`, day = d => d === undefined ? undefined : when(d);
  sheet(`<h2>Card info</h2><table class="info">${line('State', stateText(s))}${line('Missed on', s.on && new Date(s.on).toLocaleDateString())}${line('First studied', day(s.first))}${line('Last answered', day(s.last))}${s.step === -1 ? line('Next time', day(s.due)) : ''}
    ${line('Answers', seen.length || undefined)}${line('Times forgotten', s.lapses)}${s.s ? line('Memory lasts about', spell(Math.max(1, Math.round(s.s)))) + line('Difficulty', `${s.d.toFixed(1)} of 10`) + (s.step === -1 ? line('Chance you know it now', Math.round(recall(s.s, Math.max(0, today_() - s.last)) * 100) + '%') : '') : ''}</table>
    ${seen.length ? `<h3>Last answers</h3><p class="soft">${seen.slice(-10).reverse().map(x => `${new Date(x[0]).toLocaleDateString()}: ${['', 'Again', 'Hard', 'Good', 'Easy'][x[2]]}`).join('<br>')}</p>` : ''}`, 'Card info');
}

// ---------- browse: filters on the search page ----------
const FILTERS = { all: ['Everything'], done: ['Solved lately'], on: ['In my reviews', s => inReviews(s)], due: ['Due today', s => inReviews(s) && !resting(s, today_()) && s.first !== undefined && (s.step >= 0 || s.due <= today_())], fresh: ['New', s => inReviews(s) && s.first === undefined && !s.susp], flag: ['Flagged', s => s.flag], susp: ['Suspended', s => s.susp], hard: ['Difficult', s => s.lapses >= (set.leech || 8)], mcq: ['My wrong MCQs'], mine: ['Mine and edited'], gone: ['Deleted'] };
const filterBar = () => `<div class="chips" role="group" aria-label="Show">${Object.entries(FILTERS).map(([k, [n]]) => `<button data-do="filter" data-k="${k}" aria-pressed="${k === filter}">${n}</button>`).join('')}</div>`;
// selecting several cards on the search page
let selecting = false, shown = []; const chosen = new Set();
const tickRow = (g, f) => `<label class="pick-card"><input type="checkbox" data-pickcard="${g}" ${chosen.has(g) ? 'checked' : ''}><span>${f.replace(/<img[^>]*>(<br>)?/g, '')}</span></label>`;
function selectBar() {
  if (!shown.length && !selecting) return '';
  if (!selecting) return '<button class="plain sel" data-do="select">Select several</button>';
  const n = chosen.size, off = n ? '' : 'disabled'; return `<div class="selbar"><b class="num">${n} selected</b><button data-do="selectAll">${n === shown.length ? 'Select none' : `Select all ${shown.length}`}</button>${filter === 'gone' ? `<button data-do="bulk" data-k="restore" ${off}>Restore</button>` : `<button data-do="bulk" data-k="${filter === 'susp' ? 'back' : 'susp'}" ${off}>${filter === 'susp' ? 'Unsuspend' : 'Suspend'}</button><button data-do="bulk" data-k="delete" ${off}>Delete</button>`}<button class="plain" data-do="select">Done</button></div>`;
}
const refind = () => { const y = scrollY; found(document.getElementById('find').value); scrollTo(0, y); };

// ---------- deleting: the cards stay in the loaded subject, so they can be restored ----------
async function replaced(now, old) {       // a loaded backup counts as the newest state, also for the other devices
  const t = Date.now(), keep = new Set(now), tr = db.transaction('states', 'readwrite'), done = finished(tr); for (const g of new Set([...now, ...old])) { const s = keep.has(g) ? { ...states.get(g), m: t } : { m: t }; states.set(g, s); tr.objectStore('states').put(s, g); } await done; for (const g of mine.keys()) await save('mine', mine, g, mine.get(g)); touched();
}
async function setGone(list) {
  if (link) { const now = new Set(list), at = { ...meta.get('goneAt') }, t = Date.now(); for (const g of list) if (!gone.has(g)) at[g] = t; for (const g of gone) if (!now.has(g)) at[g] = -t; await save('meta', meta, 'goneAt', at); touched(); }
  await save('meta', meta, 'gone', list); allCards(); topics.clear(); past.length = 0; if (session) session.list = session.list.filter(g => cards.has(g)); }
async function remove(list, ask = true) {
  const own = list.filter(g => g.startsWith('own'));
  if (ask && !confirm(`Delete ${plural(list.length, 'card')}? You can restore them under Search > Deleted.`)) return false;
  await setGone([...new Set([...gone, ...list])]); cur = null; open = false; chosen.clear(); const y = scrollY;
  if (STUDY.includes(route().page) && route().g) location.replace(`#/c/${location.hash.split('/')[2]}/${route().i}`); else render(); scrollTo(0, y); toast(`${plural(list.length, 'card')} deleted`); return true;
}
async function restore(list) { const back = new Set(list); await setGone([...gone].filter(g => !back.has(g))); chosen.clear(); render(); toast(`${plural(back.size, 'card')} restored`); }
function partsOf(p) {       // [name, ids]: a chapter takes its questions and the facts that no other chapter uses
  const uses = new Map(); p.chapters.forEach((c, i) => c.q.forEach(x => x[3].forEach(g => uses.set(g, uses.has(g) && uses.get(g) !== i ? -1 : i))));
  return { Chapters: p.chapters.map((c, i) => [c.name, [...c.q.map(x => x[0]), ...[...uses].filter(x => x[1] === i && p.facts[x[0]]).map(x => x[0])]]), 'Picture quiz': (p.pics || []).map(c => [c.name, c.q.map(x => x[0])]), Lookalikes: p.looks.length ? [['All lookalikes', p.looks.map(x => x[0])]] : [] };
}
function partsPage(p) {
  if (!p) return settingsPage('data'); const lost = (whole.has(p.subject) ? ids(whole.get(p.subject)) : []).filter(g => gone.has(g)).length;
  return up('#/set/data', 'Cards and backup') + title(`Delete cards: ${esc(p.subject)}`, 'Tick what you do not want. A chapter includes its questions and their facts. You can restore everything later.') +
    Object.entries(partsOf(p)).map(([h, list]) => list.length ? `<h2>${h}</h2><div class="list">${list.map(([n, x], i) => `<label class="pick-card"><input type="checkbox" data-part="${h}:${i}"><span>${esc(n)}<small>${plural(x.length, 'card')}</small></span></label>`).join('')}</div>` : '').join('') +
    `<button class="wide go" data-do="dropParts">Delete the ticked cards</button>${lost ? `<button class="wide" data-do="restoreSubject" data-s="${esc(p.subject)}">Restore ${plural(lost, 'deleted card')} of this subject</button>` : ''}<h2>Only some cards?</h2><p class="soft">Open <b>Search</b>, find them and press <b>Select several</b>. Or press <b>⋯</b> on one card.</p>`;
}
const withPencil = (g, inner) => `<div class="with">${inner}<button class="plain dots" data-do="reword" data-g="${g}" aria-label="Edit the wording"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4.5L16.5 4a2 2 0 0 1 3 0l.5.5a2 2 0 0 1 0 3L8.5 19z"/></svg></button></div>`;
ACTIONS.reword = ({ dataset: { g } }) => {       // the wording of a fact, changed without leaving the question
  const c = findCard(g), d = sheet(`<h2>Edit the wording</h2>${box('e-f', 'Question', c.f)}${box('e-b', 'Answer', c.b.slice(0, c.b.length - source(c.b).length))}<button class="wide go" data-g="${g}">Save</button>`, 'Edit the wording');
  d.addEventListener('click', e => { if (e.target === d) e.stopImmediatePropagation(); }, true);       // a tap beside the text must not throw it away
  d.querySelector('.go').addEventListener('click', e => ACTIONS.saveCard(e.currentTarget)); d.querySelector('#e-f').focus();
};
const withMenu = (g, inner) => `<div class="with">${inner}<button class="plain dots" data-do="menu" data-g="${g}" aria-label="Card options">⋯</button></div>`;
function filtered(words) {
  const questions = new Map(); if (filter === 'gone') whole.forEach(p => { [...allQuestions(p), ...p.looks, ...allPics(p)].forEach(x => questions.set(x[0], [x[1], x[2], p.subject])); Object.entries(p.facts).forEach(([g, c]) => questions.set(g, [...c, p.subject])); }); if (filter === 'gone') mine.forEach((m, g) => { if (gone.has(g) && g.startsWith('own')) questions.set(g, [sideOf(m, 'f'), sideOf(m, 'b'), m.s]); });
  if (filter === 'flag' || filter === 'mine' || filter === 'done') packs.forEach(p => p.chapters.forEach((c, i) => c.q.forEach(q => questions.set(q[0], [q[1], q[2], p.subject, `#/q/${key(p.subject)}/${i}/${q[0]}`]))));
  const list = filter === 'gone' ? [...gone] : filter === 'mine' ? [...mine.keys()] : filter === 'mcq' ? mistakes() : filter === 'done' ? [...states].filter(([, s]) => s.done && !inReviews(s)).sort((x, y) => y[1].done - x[1].done).map(x => x[0]) : [...states].filter(([, s]) => FILTERS[filter][1](s)).map(x => x[0]);
  const hit = list.map(g => [g, cards.get(g) || questions.get(g)]).filter(([, c]) => c && words.every(w => plainText(strip(c[0] + ' ' + c[1])).includes(w))); shown = hit.map(x => x[0]);
  if (selecting) return `<h2>${plural(hit.length, 'card')}${hit.length > 200 ? ', first 200 shown' : ''}</h2><div class="list">${hit.slice(0, 200).map(([g, c]) => tickRow(g, c[0])).join('')}</div>`;
  const line = (g, inner) => filter === 'gone' ? `<div class="with back-row">${inner}<button data-do="restoreOne" data-g="${g}">Restore</button></div>` : withMenu(g, inner);
  return `<h2>${plural(hit.length, 'card')}${hit.length > 60 ? ', first 60 shown' : ''}</h2>` + (hit.length ? hit.slice(0, 60).map(([g, c]) => line(g, `<div class="fact"><span class="f">${c[3] ? `<a href="${c[3]}">${c[0]}</a>` : c[0].replace(/<img[^>]*>(<br>)?/g, '')}${states.get(g)?.flag ? `<span class="flag f${states.get(g).flag}"></span>` : ''}</span>${c[3] || filter === 'gone' ? '' : `<span>${c[1].split('<br><small>')[0].replace(/<img[^>]*>/g, '')}</span>`}<small>${esc(c[2])} · ${stateText(states.get(g))}</small></div>`)).join('') : '<p class="soft">No cards here.</p>');
}

// ---------- own cards, and changing a card ----------
const KINDS = { f: 'Daily reviews', q: 'Section questions', p: 'Picture quiz', l: 'Lookalikes' };
function findCard(g) {       // any card, wherever it lives: {f, b, s, kind, facts}
  for (const [s, p] of packs) {
    for (const c of p.chapters) for (const x of c.q) if (x[0] === g) return { f: x[1], b: x[2], s, kind: 'q', facts: x[3].filter(y => cards.has(y)) };
    if (p.facts[g]) return { f: p.facts[g][0], b: p.facts[g][1], s, kind: 'f' };
    for (const x of p.looks) if (x[0] === g) return { f: x[1], b: x[2], s, kind: 'l' }; for (const c of p.pics || []) for (const x of c.q) if (x[0] === g) return { f: x[1], b: x[2], s, kind: 'p' };
  }
  const c = cards.get(g); return c && { f: c[0], b: c[1], s: c[2], kind: 'f' };
}
function deckChoice(s, k = 'f', c = '') {       // the decks of one subject
  const p = packs.get(s), pick = (kind, name, label) => `<option value="${esc(kind + ':' + name)}" ${k === kind && (c || '') === name ? 'selected' : ''}>${esc(label)}</option>`, names = key_ => [...new Set([...(p?.[key_] || []).map(x => x.name), ...(k === (key_ === 'pics' ? 'p' : 'q') && c ? [c] : [])])];
  return `<select id="e-d" data-deck>${pick('f', '', 'Daily reviews: starts as a new card')}<optgroup label="Section questions">${names('chapters').map(n => pick('q', n, n)).join('')}<option value="new:q">New chapter…</option></optgroup><optgroup label="Picture quiz">${names('pics').map(n => pick('p', n, n)).join('')}<option value="new:p">New picture deck…</option></optgroup><optgroup label="Compare">${pick('l', '', 'Lookalikes')}</optgroup></select>`;
}
const box = (id, label, h) => `<div class="field"><span id="${id}-l">${label}</span><div class="edit" id="${id}" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="${id}-l">${h}</div></div>`;
function editor(g) {
  const c = g && findCard(g); if (g && !c) return title('This card is not on this device');
  const own = !g || g.startsWith('own'), m = mine.get(g), last = meta.get('newIn') || {}, s = own && g ? m.s : g ? c.s : packs.has(last.s) || last.s ? last.s : [...packs.keys()].sort()[0] || 'My cards', k = g ? m?.k : last.k, ch = g ? m?.c : last.c;
  const all = [...new Set([...packs.keys(), ...[...mine.values()].map(x => x.s), s])].sort(), b = c ? c.b.slice(0, c.b.length - source(c.b).length) : '', tail = c ? strip(source(c.b)) : '';
  return up(g ? '#/find' : '#/', g ? 'Search' : 'Today') + title(g ? 'Edit card' : 'Add a card', g ? esc(own ? '' : tail || c.s) : '') +
    (own ? `<label class="field">Subject<select id="e-s">${all.map(x => `<option ${x === s ? 'selected' : ''}>${esc(x)}</option>`).join('')}<option value="">New subject…</option></select></label><input type="text" id="e-s2" class="extra" maxlength="60" placeholder="Name of the new subject" aria-label="Name of the new subject" hidden>
      <label class="field">Deck<span id="decks">${deckChoice(s, k || 'f', ch)}</span></label><input type="text" id="e-c2" class="extra" maxlength="80" placeholder="Name of the new deck" aria-label="Name of the new deck" hidden>` : '') +
    `<div class="tools" role="toolbar" aria-label="Formatting">${[['bold', '<b>B</b>', 'Bold'], ['italic', '<i>I</i>', 'Italic'], ['underline', '<u>U</u>', 'Underline'], ['insertUnorderedList', '• List', 'List'], ['picture', 'Picture', 'Add a picture'], ['undo', 'Undo', 'Undo typing']].map(([x, t, n]) => `<button data-do="format" data-k="${x}" aria-label="${n}">${t}</button>`).join('')}</div>` +
    box('e-f', 'Question', c ? c.f : '') + box('e-b', 'Answer', b) + `<button class="wide go" data-do="saveCard" data-g="${g || ''}">Save</button>` +
    (g && own ? `<button class="wide" data-do="dropCard" data-g="${g}">Delete this card</button>` : g && m ? `<button class="wide" data-do="dropCard" data-g="${g}">Go back to the original text</button>` : '') +
    (c?.facts?.length ? `<h2>Facts under this question</h2><div class="list">${c.facts.map(x => `<a class="row" href="#/edit/${x}"><span>${cards.get(x)[0]}<small>${cards.get(x)[1].split('<br><small>')[0]}</small></span></a>`).join('')}</div>` : '');
}
let writing = null;       // the field the cursor was in last
$app.addEventListener('focusin', e => { if (e.target.classList?.contains('edit')) writing = e.target; });
$app.addEventListener('mousedown', e => { if (e.target.closest('.tools')) e.preventDefault(); });
$app.addEventListener('click', e => { if (e.target.matches('.edit img') && confirm('Remove this picture from the card?')) e.target.remove(); });
$app.addEventListener('paste', e => { const at = e.target.closest?.('.edit'); if (!at) return; e.preventDefault(); const h = e.clipboardData.getData('text/html'), t = e.clipboardData.getData('text/plain'); document.execCommand('insertHTML', false, h ? clean(h) : html(t)); });
$app.addEventListener('change', e => {
  if (e.target.id === 'e-s') { const s = e.target.value; document.getElementById('e-s2').hidden = !!s; document.getElementById('decks').innerHTML = deckChoice(s); document.getElementById('e-c2').hidden = true; if (!s) document.getElementById('e-s2').focus(); }
  if (e.target.id === 'e-d') { const n = e.target.value.startsWith('new:'); document.getElementById('e-c2').hidden = !n; if (n) document.getElementById('e-c2').focus(); }
});

// ---------- heatmap: a year at a time, past answers and coming reviews ----------
let heatPage = 0;       // 0: the last nine months and the next three, -1: the year before that
const dateOf = d => new Date(d * 86400000), longDate = d => dateOf(d).toLocaleDateString(undefined, { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
function activity() {       // day -> answers in the reviews and questions solved
  const a = new Map(), add = t => { const d = dayOf(t); a.set(d, (a.get(d) || 0) + 1); }; log.forEach(x => add(x[0])); states.forEach(s => { if (s.done) add(s.done); }); return a;
}
function streak(a, today = today_()) {       // days in a row now and at best; with 'forgive' one missed day in any 7 is passed over
  let run = 0, longest = 0, before = -99, missed = -99; const free = d => set.forgive && d - missed >= 7;
  for (const d of [...a.keys()].sort((x, y) => x - y)) { if (d > today) break; if (d === before + 1) run++; else if (d === before + 2 && free(d - 1)) { missed = d - 1; run++; } else { run = 1; missed = -99; } longest = Math.max(longest, run); before = d; }
  return { longest, now: before >= today - 1 || before === today - 2 && free(today - 1) ? run : 0 };
}
function heatmap() {
  const today = today_(), a = activity(), next = new Map(), end = today + 91 + heatPage * 364, first = end - 370 + (8 - dateOf(end - 370).getUTCDay()) % 7, short = d => dateOf(d).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short', year: 'numeric' }), name = `${short(first)} – ${short(end)}`;       // starts on a Monday
  states.forEach((s, g) => { if (inReviews(s) && cards.has(g) && !s.susp && s.step === -1) { const d = Math.max(today + 1, s.due); if (s.due > today) next.set(d, (next.get(d) || 0) + 1); } });
  const days = [...a.keys()].sort((x, y) => x - y), mean = days.length ? [...a.values()].reduce((x, y) => x + y, 0) / days.length : 1, level = n => n < mean * .5 ? 1 : n < mean ? 2 : n < mean * 1.6 ? 3 : 4;
  const { now, longest } = streak(a, today), since = days.length ? today - days[0] + 1 : 1;
  const cells = Array.from({ length: end - first + 1 }, (_, i) => { const d = first + i, n = a.get(d) || 0, f = next.get(d) || 0; return `<i data-day="${d}" data-n="${d > today ? f : n}" class="${d > today ? f ? 'f' + Math.min(4, Math.ceil(f / 10)) : '' : n ? 'h' + level(n) : ''}${d === today ? ' now' : ''}"></i>`; }).join('');
  const months = Array.from({ length: end - first + 1 }, (_, i) => first + i).filter(d => dateOf(d).getUTCDate() === 1).map(d => `<span style="grid-column:${Math.floor((d - first) / 7) + 1}">${dateOf(d).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short' })}</span>`).join(''), total = days.filter(d => d >= first && d <= end).reduce((x, d) => x + a.get(d), 0);
  return `<section class="heat"><div class="heat-top"><button class="plain" data-do="year" data-n="-1" aria-label="Earlier">‹</button><b class="num">${name}</b><button class="plain" data-do="year" data-n="1" aria-label="Later" ${heatPage >= 0 ? 'disabled' : ''}>›</button><span class="legend" aria-hidden="true">less <i></i><i class="h1"></i><i class="h2"></i><i class="h3"></i><i class="h4"></i> more</span></div>
    <div class="heat-scroll" tabindex="0" role="group" aria-label="${name}: ${total} cards answered or solved on ${days.filter(d => d >= first && d <= end).length} days"><div class="months" aria-hidden="true">${months}</div><div class="cells" aria-hidden="true">${cells}</div></div>
    <p class="soft" id="heat-day" aria-live="polite">Tap a day to see its number. Outlined colours are reviews still to come.</p>
    <div class="heat-sum"><span><b class="num">${Math.round(days.length ? mean : 0)}</b> cards on an average day</span><span><b class="num">${days.length ? Math.round(days.length / since * 100) : 0}%</b> of days studied</span><span><b class="num">${longest}</b> days in a row at best</span><span><b class="num">${now}</b> days in a row now</span></div></section>`;
}
function heatToday() { const box = $app.querySelector('.heat-scroll'), now = box?.querySelector('.now'); if (now) box.scrollLeft = now.offsetLeft - box.clientWidth * .7; else if (box) box.scrollLeft = box.scrollWidth; }
$app.addEventListener('click', e => { const d = e.target.dataset?.day; if (!d) return; $app.querySelector('.picked')?.classList.remove('picked'); e.target.classList.add('picked'); const n = +e.target.dataset.n, later = +d > today_(); document.getElementById('heat-day').textContent = `${longDate(+d)}: ${later ? `${plural(n, 'review')} due` : n ? `${plural(n, 'card')} done` : 'nothing done'}`; });
$app.addEventListener('mouseover', e => { const d = e.target.dataset?.day; if (d && !e.target.title) e.target.title = `${longDate(+d)}: ${e.target.dataset.n}${+d > today_() ? ' due' : ''}`; });

// ---------- custom study ----------
async function smallPicture(file, most) {       // -> [webp, width, height]
  const bmp = await createImageBitmap(file), z = Math.min(1, most / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * z)); c.height = Math.max(1, Math.round(bmp.height * z)); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return [await new Promise((ok, no) => c.toBlob(x => x ? ok(x) : no(Error('empty')), 'image/webp', .85)), c.width, c.height];
}
const isMistake = g => /^ownq\d+$/.test(g), mistakes = () => [...mine.keys()].filter(g => isMistake(g) && cards.has(g));       // wrong MCQs, made on the laptop
const PLANS = {
  mcq: ['Go through my wrong MCQs', 'Cards made from your MCQ screenshots, newest first. Their next date does not change.', '', () => mistakes().filter(g => inReviews(states.get(g)) && !states.get(g).susp).reverse(), false],
  ahead: ['Review ahead', 'Cards that are due in the next days. Useful before a trip.', 'days', d => [...states].filter(([g, s]) => inReviews(s) && cards.has(g) && !resting(s, today_()) && s.step === -1 && s.due > today_() && s.due <= today_() + d).sort((a, b) => a[1].due - b[1].due).map(x => x[0]), true],
  forgot: ['Repeat what I forgot', 'Cards you pressed Again on in the last days. Their next date does not change.', 'days', d => [...new Set(log.filter(x => x[2] === 1 && dayOf(x[0]) > today_() - d).map(x => x[1]))].filter(g => inReviews(states.get(g)) && cards.has(g) && !states.get(g).susp), false],
  flag: ['Go through my flagged cards', 'All flagged cards in your reviews. Their next date does not change.', '', () => [...states].filter(([g, s]) => s.flag && inReviews(s) && cards.has(g)).map(x => x[0]), false],
  quick: ['Practise a subject at random', 'Missed cards of one subject, in any order. Their next date does not change.', 'subject', s => [...states].filter(([g, x]) => inReviews(x) && !x.susp && subjectOf(g) === s).map(x => x[0]).sort(() => Math.random() - .5), false],
};
// ---------- catch-up plan ----------
const catchLine = q => { const c = catching(); return c && q.late ? `<p class="note"><b>Catching up:</b> ${plural(q.late, 'overdue card')} left, ${plural(c.left, 'day')} to go. The most urgent come first. <a href="#/catch">Change</a></p>` : !c && q.late >= 50 ? `<p class="note">${q.late} cards are overdue from earlier days. <a href="#/catch">Spread them over some days</a></p>` : ''; };
function catchPage() {
  const q = due(), c = catching(), days = [3, 5, 7, 10, 14];
  return up('#/', 'Today') + title('Catch-up plan', 'After missed days: a part of the overdue cards each day, those you are about to forget first.') + `<div class="stats"><div><b class="num">${q.late}</b><span class="soft">overdue</span></div><div><b class="num">${c ? c.left : '–'}</b><span class="soft">days left in the plan</span></div></div>` +
    (q.late || c ? `<div class="list sets"><div class="set"><label for="c-days">Spread over</label><select id="c-days">${days.map(d => `<option value="${d}" ${d === 7 ? 'selected' : ''}>${d} days: ${Math.ceil(q.late / d)} more a day</option>`).join('')}</select></div><div class="set"><label for="c-pause">Pause new cards until I have caught up</label><input type="checkbox" role="switch" id="c-pause" ${c && !c.pause ? '' : 'checked'}></div></div><button class="wide go" data-do="catchUp">${c ? 'Start the plan again from today' : 'Start the plan'}</button>${c ? '<button class="wide" data-do="catchOff">End the plan: show all cards again</button>' : ''}` : '<p class="note">Nothing is overdue. You do not need a plan now.</p>') +
    '<h2>Good to know</h2><p>The cards that are due on each day come on top. No card gets a new date, so the spacing and Anki stay right. Anki on your laptop knows nothing of the plan and still shows all overdue cards.</p>';
}
Object.assign(ACTIONS, {
  catchUp() { set.catch = today_() + +document.getElementById('c-days').value + (document.getElementById('c-pause').checked ? 'p' : ''); save('meta', meta, 'catchDay'); applySettings(); studySettings(); go('#/'); toast('The plan starts today.'); },
  catchOff() { set.catch = ''; applySettings(); studySettings(); render(); toast('The plan has ended.'); },
  // Revision rounds are kept with the progress, as {r1: time, r2: time, …}, so backup and sync carry them without anything new.
  round(b) { const [k, r] = roundOf(b.dataset.s, b.dataset.c), y = scrollY; setState(k, { ...states.get(k), ['r' + (r.length + 1)]: Date.now() }, true); render(); scrollTo(0, y); toast(`Round ${r.length + 1} done`); },
  roundBack(b) { const [k, r] = roundOf(b.dataset.s, b.dataset.c), y = scrollY, { ['r' + r.length]: last, ...rest } = states.get(k); setState(k, r.length > 1 ? rest : undefined, true); render(); scrollTo(0, y); },
});

// ---------- revision rounds ----------
function roundOf(s, c) { const k = 'round_' + hash(s + '/' + c).toString(36), x = states.get(k) || {}, r = []; while (x['r' + (r.length + 1)]) r.push(x['r' + (r.length + 1)]); return [k, r]; }
const dayText = t => { const d = today_() - dayOf(t); return d < 1 ? 'today' : d === 1 ? 'yesterday' : d < 60 ? `${d} days ago` : new Date(t).toLocaleDateString(); };
const roundTag = (p, c) => { const [, r] = roundOf(p.subject, c.name); return r.length ? ` <span class="round">Round ${r.length} · ${dayText(r.at(-1))}</span>` : ''; };
function roundBox(p, i) {
  const c = p.chapters[i], [, r] = roundOf(p.subject, c.name), at = `data-s="${esc(p.subject)}" data-c="${esc(c.name)}"`;
  return `<section class="step rounds"><h2>Revision rounds</h2><p class="soft">${r.length ? r.map((t, n) => `Round ${n + 1}: ${new Date(t).toLocaleDateString()}`).join('<br>') : 'Not read yet. Mark it each time you have gone through the whole chapter.'}</p><button class="wide" data-do="round" ${at}>Round ${r.length + 1} done</button>${r.length ? `<button class="plain" data-do="roundBack" ${at}>Take round ${r.length} back</button>` : ''}</section>`;
}
function roundsOverview() {
  const all = [...packs.values()].flatMap(p => p.chapters.map((c, i) => ({ p, c, i, r: roundOf(p.subject, c.name)[1] }))), n = k => all.filter(x => k === 3 ? x.r.length > 2 : x.r.length === k).length, old = all.filter(x => x.r.length).sort((a, b) => a.r.at(-1) - b.r.at(-1)).slice(0, 5), stat = (k, t) => `<div><b class="num">${n(k)}</b><span class="soft">${t}</span></div>`;
  return `<h2>Revision rounds</h2><div class="stats">${stat(0, 'chapters not read yet')}${stat(1, 'read once')}${stat(2, 'read twice')}${stat(3, 'three times or more')}</div>${old.length ? `<h3>Longest ago</h3><div class="list">${old.map(x => `<a class="row" href="#/c/${key(x.p.subject)}/${x.i}"><b>${esc(x.c.name)}</b><span class="count">round ${x.r.length}</span><small>${esc(x.p.subject)} · ${dayText(x.r.at(-1))}</small></a>`).join('')}</div>` : '<p class="soft">Open a chapter and press <b>Round 1 done</b> when you have read it.</p>'}`;
}

// ---------- daily reminder (Android app) ----------
function remindBox() {
  if (!native?.remind) return native ? '' : '<p class="soft">A daily reminder is possible in the Android app.</p>'; const t = native.remindAt(), off = t && !native.remindAllowed();
  return `<div id="remind"><h2>Daily reminder</h2><div class="list sets"><div class="set"><label for="r-on">Remind me when cards are waiting</label><input type="checkbox" role="switch" id="r-on" data-remind ${t ? 'checked' : ''}></div>${t ? `<div class="set"><label for="r-at">Time</label><input type="time" id="r-at" data-remind value="${t}" required></div>` : ''}</div>${off ? '<p class="note">Notifications are off for Revise, so nothing can be shown.</p><button class="wide go" data-do="remindAllow">Allow notifications</button>' : ''}<p class="soft">Only on this device. It can come some minutes late to save battery, and it stays silent when nothing is due. Press <b>Answer here</b> on it to do short repeats without opening the app.</p>${t && !off && native.remindNow ? '<button class="wide" data-do="remindNow">Show it now</button>' : ''}</div>`;
}
function nativeRemind() { const b = document.getElementById('remind'); if (b) b.outerHTML = remindBox(); }       // also called by the app after Android's question
ACTIONS.remindNow = () => { nativeWidget(); native.remindNow(); if (!due().n) toast('Nothing is due, so it stays silent.'); };
ACTIONS.remindAllow = () => native.remindAllow();
document.addEventListener('visibilitychange', () => { if (!document.hidden) nativeRemind(); });
$app.addEventListener('change', e => { if (!('remind' in (e.target.dataset || {}))) return; native.remind(document.getElementById('r-on').checked ? document.getElementById('r-at')?.value || '20:00' : ''); nativeRemind(); });
function custom() {
  const subj = [...new Set([...states].filter(([g, s]) => inReviews(s) && cards.has(g)).map(x => subjectOf(x[0])))].sort(), q = due();
  return up('#/', 'Today') + title('Custom study') + `<section class="step"><h2>More new cards today</h2><p class="soft">${plural(q.fresh.length - q.left, 'missed card')} waiting beyond today’s limit.</p><div class="inline"><label>How many <input type="number" id="c-more" value="10" min="1" max="999" inputmode="numeric"></label><button data-do="moreNew">Add to today</button></div></section>` +
    `<section class="step"><h2>Catch up after missed days</h2><p class="soft">${q.late ? plural(q.late, 'card') + ' overdue.' : 'Nothing is overdue now.'} Spread them over several days.</p><a class="btn wide" href="#/catch">Catch-up plan</a></section><section class="step"><h2>Duty days</h2><p class="soft">Fewer cards on the days you are on duty, a few more before.</p><a class="btn wide" href="#/duty">Choose my duty days</a></section>` + Object.entries(PLANS).map(([k, [n, text, kind]]) => `<section class="step"><h2>${n}</h2><p class="soft">${text}</p><div class="inline">${kind === 'days' ? `<label>Days <input type="number" id="c-${k}" value="${k === 'ahead' ? 2 : 1}" min="1" max="365" inputmode="numeric"></label>` : kind === 'subject' ? `<label>Subject <select id="c-${k}">${subj.map(s => `<option>${esc(s)}</option>`).join('')}</select></label>` : '<span></span>'}<button data-do="plan" data-k="${k}">Start</button></div></section>`).join('');
}
function cram() {
  if (!session) return custom();
  session.list = session.list.filter(g => inReviews(states.get(g)) && cards.has(g)); cur = session.list[0];
  if (!cur) { const name = session.name; cur = null; return finishedPage('#/custom', 'Finished', `${esc(name)}: all ${session.n} cards done.`); }
  const [f, b, subj] = cards.get(cur), now = Date.now(), n = session.list.length;
  return top_('#/custom', session.n - n, session.n, `${n} left`) + (!open ? closed(subj, esc(subj), f) : opened(subj, esc(subj), f, b) +
    (session.save ? rateBar([[1, 'Again', ''], [2, 'Hard', ''], [3, 'Good', 'go'], [4, 'Easy', '']], states.get(cur), now) : rateBar([[1, 'Again', '', 'once more'], [3, 'Knew it', 'go', 'next']], states.get(cur), now)));
}
function cramAnswer(n) {
  const g = cur; past.push({ g, before: states.get(g), hash: location.hash, list: [...session.list] }); session.list = session.list.filter(x => x !== g);
  if (n === 1) session.list.splice(Math.min(4, session.list.length), 0, g);
  cue(n === 1 ? 'wrong' : 'right'); if (n === 1) effect_(false); leaving ||= n === 1 ? 'left' : 'right'; flyOut(); cur = null; open = false; render(); scrollTo(0, 0);
}

// ---------- iPhone widget, drawn by the app Scriptable (revise-widget.js) ----------
let widgetScript = ''; fetch('revise-widget.js').then(r => r.ok ? r.text() : '').then(t => { widgetScript = t; }, () => {});      // ready before the tap: Safari copies only at once
const lineOf = h => new DOMParser().parseFromString(h.replace(/<(br|\/div|\/p|\/li|\/tr|\/td)\b/gi, ' $&'), 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
function shortCard(g) {       // [question, answer] as plain text, or null if it has a picture or is too long for a small space
  const [f, b] = edited(g, cards.get(g)[0], cards.get(g)[1]); if (/<img/i.test(f + b)) return null;
  const x = [lineOf(f), lineOf(b.slice(0, b.length - source(b).length))]; return x[0] && x[1] && x[0].length <= 220 && x[1].length <= 260 ? x : null;
}
function widgetCards() {       // up to 30 short cards without pictures, the waiting ones first
  const q = due(), rest = [...states].filter(([g, s]) => inReviews(s) && !s.susp && cards.has(g)).map(([g]) => g), out = [];
  for (const g of new Set([...[...q.reviews, ...q.fresh].sort(), ...rest.sort()])) {
    const pair = shortCard(g); if (pair && out.push(pair) === 30) break;
  }
  return out;
}
function widgetData() {
  const t = today_(), q = due(), a = activity(), coming = Array(61).fill(0), early = new Set(q.early ? q.reviews.slice(-q.early) : []), duty = dutyDays(); coming[0] = q.repeat;
  states.forEach((s, g) => { if (inReviews(s) && cards.has(g) && !s.susp && s.step === -1 && s.due > t && s.due <= t + 60 && !early.has(g)) coming[s.due - t]++; });
  const plan = catching(), rest = q.reviews.length - q.repeat; for (let i = 1; plan && i < plan.left; i++) coming[i] += Math.ceil(rest / (plan.left - 1));       // the widget and the reminder know the plan too
  for (let i = 1; i < 60; i++) if (duty.has(t + i)) { const n = Math.ceil(coming[i] * dutyPart()); coming[i + 1] += coming[i] - n; coming[i] = n; }
  const runs = [0, 1, 2, 3].map(i => streak(a, t + i).now), run = runs[0];       // the widget also knows how long the streak lives if the app stays closed
  const css = getComputedStyle(document.documentElement);
  return { v: 1, day: t, start: set.dayStart, left: q.left, fresh: q.fresh.length - q.left, perDay: q.pause ? 0 : set.newDay, off: [...duty], learn: q.soon.length + q.wait.length, run, runs, due: coming, done: Array.from({ length: 84 }, (_, i) => a.get(t - 83 + i) || 0), q: [...packs.values()].map(allQuestions).reduce(([n, all], l) => [n + solved(l), all + l.length], [0, 0]), c: ['card', 'ink', 'soft', 'go'].map(k => css.getPropertyValue('--' + k).trim()) };
}
const widgetLink = text => `<a class="btn wide" data-widget href="scriptable:///run/Revise?data=${encodeURIComponent(JSON.stringify(widgetData()))}">${text}</a>`;
$app.addEventListener('click', e => { if (e.target.closest('[data-widget]')) save('meta', meta, 'widget', Date.now()); });
const WIDGETS = [['Today', 'Cards waiting and your last 14 weeks'], ['Small count', 'Only the number of cards, for a small space'], ['Streak', 'Days in a row and your last 7 days'], ['Next 7 days', 'How many repeats are coming each day'], ['Questions solved', 'A ring that fills as you finish the questions'], ['Flashcard', 'One of your cards. Tap to see the answer, then Next']];
ACTIONS.addWidget = b => { if (!native.addWidget(+b.dataset.n)) toast('Your home screen does not allow this. Hold an empty place on it, tap Widgets and choose Revise.'); };
function widgetPage() {
  if (native) return up('#/set', 'Settings') + title('Widgets', 'They use the colours of your theme and count on by themselves.') + `<div class="list">${WIDGETS.map(([n, h], i) => `<div class="set"><span>${n}</span>${native.addWidget ? `<button data-do="addWidget" data-n="${i}" aria-label="Add ${n}">Add</button>` : ''}<small>${h}</small></div>`).join('')}</div><p class="soft">You can also hold an empty place on your home screen, tap <b>Widgets</b> and choose <b>Revise</b>. Hold a widget to change its size. The flashcard is only for reading: its answers do not count as reviews.</p>`;
  const ios = /iPhone|iPad/.test(navigator.userAgent), at = meta.get('widget'), step = (n, h, text) => `<section class="step"><h2><span class="no">${n}</span>${h}</h2>${text}</section>`;
  return up('#/set', 'Settings') + title('iPhone widget', 'Shows your cards for today on the home screen or lock screen. It needs the free app Scriptable.') + (ios ? '' : '<p class="note">This works only on an iPhone or iPad.</p>') +
    step(1, 'Copy the script', '<button class="wide go" data-do="copyWidget">Copy the script</button>') + step(2, 'Put it into Scriptable', '<p>Open Scriptable and tap <b>+</b>. Paste. Tap the name at the top, call it <b>Revise</b>, then <b>Done</b>. The name must be exactly this.</p>') +
    step(3, 'Send your numbers', `<p>Scriptable opens and shows what the widget will look like.</p>${widgetLink('Send my numbers')}${at ? `<p class="soft">Last sent: ${new Date(at).toLocaleString()}</p>` : ''}`) +
    step(4, 'Add the widget', '<p>Hold an empty place on the home screen, tap <b>Edit</b> or <b>+</b>, then <b>Scriptable</b>. Choose the small or medium size. Hold the new widget, tap <b>Edit Widget</b>, and choose the script <b>Revise</b>.</p><p>For another kind, write one of these words under <b>Parameter</b>: <b>streak</b>, <b>week</b> or <b>solved</b>. Leave it empty for today’s cards.</p>') +
    '<h2>Good to know</h2><p>The widget counts on by itself for the next 60 days, but it cannot see what you answer. After a study session, press <b>Update the iPhone widget</b> on the last page, or send your numbers here. To study, open Revise from its own icon. Did you copy the script before 2 January 2027? Copy it again for the new kinds.</p>';
}

// ---------- statistics ----------
function chart(name, values, labels, unit) {      // one bar per day; every bar says its number, the tallest one shows it
  const max = Math.max(1, ...values);
  return `<figure class="chart"><div class="bars" role="img" aria-label="${name}: ${values.map((v, i) => `${labels[i]} ${v}`).join(', ')}">${values.map((v, i) => `<span title="${labels[i]}: ${v} ${unit}"><i style="height:${v ? Math.max(3, v / max * 100) : 0}%">${v === max && v ? `<b class="num">${v}</b>` : ''}</i></span>`).join('')}</div><figcaption class="soft"><span>${labels[0]}</span><span>${labels.at(-1)}</span></figcaption></figure>`;
}
function stats() {
  const t = today_(), now = answersOn(t), month = log.filter(x => dayOf(x[0]) > t - 30), pct = a => a.length ? Math.round(a.filter(x => x[2] > 1).length / a.length * 100) + '%' : '–', stat = (n, x) => `<div><b class="num">${n}</b><span class="soft">${x}</span></div>`;
  const coming = Array(14).fill(0), days = Array(30).fill(0); states.forEach((s, g) => { if (inReviews(s) && cards.has(g) && !s.susp && s.step === -1) { const d = Math.max(0, s.due - t); if (d < 14) coming[d]++; } }); month.forEach(x => { days[29 - (t - dayOf(x[0]))]++; });
  const rep = month.filter(x => x[3] === 1), sec = now.reduce((n, x) => n + x[4], 0) / 1000, buttons = [1, 2, 3, 4].map(n => month.filter(x => x[2] === n).length), total = month.length;
  return up('#/progress', 'Progress') + title('Statistics') + (log.length ? '' : '<p class="note">Answers are counted from now on. Do a few reviews and come back.</p>') +
    `<h2>My days</h2>${heatmap()}<h2>Today</h2><div class="stats">${stat(now.length, 'answers')}${stat(sec < 90 ? Math.round(sec) + ' s' : Math.round(sec / 60) + ' min', 'time')}${stat(now.length ? (sec / now.length).toFixed(0) + ' s' : '–', 'per card')}${stat(pct(now), 'not Again')}</div>
    <h2>Coming back in the next 14 days</h2>${chart('Cards due', coming, coming.map((_, i) => i ? `in ${i} d` : 'today'), 'cards')}
    <h2>Answers in the last 30 days</h2>${chart('Answers', days, days.map((_, i) => i === 29 ? 'today' : `${29 - i} d ago`), 'answers')}
    <h2>How well you remember</h2><p class="soft">Repeats in the last 30 days that were not Again. You aim for ${set.retention}%.</p><div class="stats">${stat(pct(rep), 'all repeats')}${stat(pct(rep.filter(x => x[5] < 21)), 'waited under 3 weeks')}${stat(pct(rep.filter(x => x[5] >= 21)), 'waited 3 weeks or more')}${stat(rep.length, 'repeats')}</div>
    <h2>Buttons, last 30 days</h2><div class="list">${['Again', 'Hard', 'Good', 'Easy'].map((n, i) => `<div class="row"><b>${n}</b><span class="count num">${buttons[i]}${total ? ` (${Math.round(buttons[i] / total * 100)}%)` : ''}</span>${meter(buttons[i], total || 1)}</div>`).join('')}</div>`;
}

// ---------- settings ----------
// Every changed setting gets its time, so the sync can combine two devices. setV: the values when this was last looked at.
const nowSet = () => { const { same, ...x } = set; return { ...x, theme }; }, sharedKeys = () => set.same ? Object.keys(nowSet()) : STUDY_SETTINGS;
const setTimes = () => meta.get('setT') || (meta.has('setAt') ? Object.fromEntries(STUDY_SETTINGS.map(k => [k, meta.get('setAt')])) : {});
function studySettings() {
  const v = nowSet(), old = meta.get('setV') || v, t = { ...setTimes() }, on = new Set(sharedKeys()), at = Date.now(); let n = 0; for (const k of Object.keys(v)) if (v[k] !== old[k] && on.has(k)) { t[k] = at; n++; }
  save('meta', meta, 'setV', v); if (n) save('meta', meta, 'setT', t); touched();
}
function setting(k) {
  const s = SETTINGS[k], v = set[k], id = `id="s-${k}" data-set="${k}"`, help = s.h ? `<small id="h-${k}">${s.h}</small>` : '', by = s.h ? `aria-describedby="h-${k}"` : '';
  const box = { on: () => `<input type="checkbox" role="switch" ${id} ${by} ${v ? 'checked' : ''}>`, num: () => `<span class="unit"><input type="number" inputmode="numeric" ${id} ${by} value="${v}" min="${s.min}" max="${s.max}">${s.u || ''}</span>`,
    pick: () => `<select ${id} ${by}>${Object.entries(s.o).map(([o, t]) => `<option value="${o}" ${o === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`, slide: () => `<output class="num" for="s-${k}">${v}${s.u}</output><input type="range" ${id} ${by} value="${v}" min="${s.min}" max="${s.max}" step="${s.step}" ${k === 'size' && set.sizeLock ? 'disabled' : ''}>`,
    text: () => `<input type="text" ${id} ${by} value="${esc(v)}" maxlength="${s.most}" autocomplete="off">`, steps: () => `<input type="text" ${id} ${by} value="${esc(v)}" autocapitalize="off" autocomplete="off">`, weights: () => `<textarea rows="3" ${id} ${by} placeholder="Standard values">${esc(v)}</textarea>` }[s.t]();
  return `<div class="set t-${s.t}"><label for="s-${k}">${s.n}</label>${box}${help}</div>`;
}
function settingsPage(panel) {
  if (!Object.hasOwn(PANELS, panel)) return (packs.size ? '' : up('#/', 'Start')) + title('Settings') + `<div class="list">${Object.entries(PANELS).filter(([k]) => !FX[k] || k === theme).map(([k, [n, text]]) => `<a class="row" href="#/set/${k}"><b>${n}</b><span class="count" aria-hidden="true">›</span><small>${text}</small></a>`).join('')}</div><h2>Sync</h2><a class="btn wide" href="#/sync">${link ? 'Sync is on' : 'Sync between my devices'}</a>${native ? `<a class="btn wide" href="#/anki">${meta.has('anki') ? 'Anki is connected' : 'Connect Anki on my laptop'}</a>` : ''}${canUpdate ? '<h2>App</h2><a class="btn wide" href="#/update">App updates</a>' : ''}${native ? '<h2>Widgets</h2><a class="btn wide" href="#/widget">Widgets for the home screen</a>' : '<h2>iPhone widget</h2><a class="btn wide" href="#/widget">Show my cards on the home screen</a>'}<h2>Help</h2>${helpLink()}<a class="btn wide" href="#/feedback">Report a bug or suggest a change</a><h2>Reset</h2><button class="wide" data-do="resetSettings">Put all settings back to standard</button>`;
  const at = meta.get('backup'), items = Object.keys(SETTINGS).filter(k => SETTINGS[k].p === panel && !(native && k === 'autoBackup')).map(setting).join('');
  return up('#/set', 'Settings') + title(PANELS[panel][0]) + (panel === 'look' ? '<h2>Theme</h2>' + looks() + '<h2>Display</h2>' : '') +
    (panel === 'data' ? `${loadBtn('Load card files or a backup')}<a class="btn wide" href="#/new">Add a card of my own</a><h2>Backup</h2><p class="soft">Your progress, own cards and settings are only on this device. Last backup: ${at ? new Date(at).toLocaleDateString() : 'never'}.</p><button class="wide go" data-do="backup">Save a backup</button>${weeklyList()}${packs.size ? `<h2>All cards in one file</h2><p class="soft">All ${plural(packs.size, 'subject')} with pictures and your own cards, without your progress. Load it on another device with the button above.</p><button class="wide" data-do="exportAll">Export all cards</button>` : ''}` : '') + `<div class="list sets">${items}</div>` + (panel === 'reviews' ? remindBox() : panel === 'look' ? iconBox() + fontBox() : panel === 'sound' ? soundList() : panel === 'spacing' ? `<p class="soft">The dates come from FSRS-6, the same system as in Anki, with the same rules.${meta.get('anki')?.conf ? ` These values are the ones from your Anki, taken over on ${new Date(meta.get('anki').confAt).toLocaleDateString()}. If you change them in Anki, they change here too.` : ''}</p>` : '') +
    (panel === 'data' ? `<h2>Delete cards</h2>${gone.size ? `<p class="soft">${plural(gone.size, 'card')} deleted. <button class="plain" data-do="restoreAll">Restore them all</button></p>` : ''}${packs.size ? `<div class="list">${[...packs.keys()].sort().map(s => `<div class="set"><span>${esc(s)}</span><span class="two-btn"><a class="btn" href="#/del/${key(s)}" aria-label="Delete parts of ${esc(s)}">Parts</a><button data-do="dropSubject" data-s="${esc(s)}" aria-label="Delete all of ${esc(s)}">All</button></span></div>`).join('')}</div><p class="soft"><b>Parts</b> deletes chapters, pictures or lookalikes, and you can restore them. <b>All</b> removes the whole subject and frees its space. Your progress in it returns when you load its file again.</p>` : '<p class="soft">None yet.</p>'}<h2>Start a part again</h2>${packs.size ? `<div class="list">${[...packs.keys()].sort().map(s => `<a class="row" href="#/reset/${key(s)}"><b>${esc(s)}</b><span class="count" aria-hidden="true">›</span></a>`).join('')}</div>` : '<p class="soft">None yet.</p>'}<h2>Start from zero</h2><button class="wide" data-do="resetProgress">Delete all my progress</button>` : '');
}

// ---------- a picture for every part of a theme ----------
const SLOTS = {       // part: [name, hint, shape]
  wall: ['Page background', 'Behind every page', 'tint'], solve: ['Background while solving', 'Behind the cards', 'tint'], card: ['Question card', 'On the card itself', 'tint'], button: ['Main buttons', 'Show answer, Start reviews, Save', 'tint'],
  today: ['Today box', 'The big box with today’s cards', 'wide'], film: ['Continue box', 'The chapter you are in', 'tint'], finish: ['Finished screen', 'When a chapter or your reviews are done', 'tall'],
  'buddy-hello': ['Character: ready', 'On Today, when cards are waiting', 'free'], 'buddy-happy': ['Character: happy', 'When you finish something', 'free'], 'buddy-sleepy': ['Character: resting', 'On Today, when nothing is waiting', 'free'],
  'tab:today': ['Today', '', 'icon'], 'tab:subjects': ['Subjects', '', 'icon'], 'tab:search': ['Search', '', 'icon'], 'tab:progress': ['Progress', '', 'icon'], 'tab:settings': ['Settings', '', 'icon'],
};
function slotInfo(slot) {
  if (Object.hasOwn(SLOTS, slot)) return SLOTS[slot]; const [kind, ...rest] = slot.split(':'), s = rest.join(':');
  return packs.has(s) ? kind === 'subject' ? [s, 'On the subject list and page', 'wide'] : kind === 'icon' ? [s, 'The small icon of the subject', 'icon'] : null : null;
}
function picturesPage() {
  const subj = [...packs.keys()].sort(), row = slot => { const [n, hint] = slotInfo(slot), on = art.has(slotKey(slot)); return `<a class="slot" href="#/pic/${key(slot)}"><span class="pic">${on ? slotImg(slot, '') : ''}</span><span><b>${esc(n)}</b><small>${on ? 'Your picture' : hint || 'Original'}</small></span></a>`; };
  const group = (h, list, text = '') => list.length ? `<h2>${h}</h2>${text ? `<p class="soft">${text}</p>` : ''}<div class="slots">${list.map(row).join('')}</div>` : '', set_ = artKeys('scene');
  return up('#/set/look', 'Look') + title(`Pictures for ${THEMES[theme][0]}`, 'Tap a part and choose a picture from your device. Each theme keeps its own. They stay on this device and are not in the backup.') +
    `<h2>Picture set</h2><div class="own-pic"><p class="soft">Add many at once. They fill the Today box and the subjects wherever you have not chosen a picture yourself.</p><button data-do="pic" data-k="scene">Add</button></div>${set_.length ? `<div class="thumbs">${set_.map((x, i) => `<button data-do="noArt" data-k="${x}" aria-label="Remove picture ${i + 1}"><img src="${art.get(x)}" alt=""><span aria-hidden="true">×</span></button>`).join('')}</div>` : ''}` +
    group('Whole app', ['wall', 'solve', 'card', 'button']) + group('Today and finish', ['today', 'film', 'finish']) + group('Character', ['buddy-hello', 'buddy-happy', 'buddy-sleepy'], 'A PNG with a clear background works best.') +
    group('Subjects', subj.map(s => 'subject:' + s)) + group('Subject icons', subj.map(s => 'icon:' + s)) + group('Menu icons', ['tab:today', 'tab:subjects', 'tab:search', 'tab:progress', 'tab:settings']) +
    (artKeys('').length ? `<h2>Reset</h2><button class="wide" data-do="noArts">Remove all my pictures from ${THEMES[theme][0]}</button>` : '');
}
function picturePage(raw) {
  let slot; try { slot = decodeURIComponent(raw); } catch { } const info = slot && slotInfo(slot); if (!info) return picturesPage();
  const [n, hint, shape] = info, on = art.has(slotKey(slot)), o = slotSet(slot), slide = (k, label) => `<div class="set t-slide"><label for="p-${k}">${label}</label><output class="num">${o[k]}%</output><input type="range" id="p-${k}" data-pic="${k}" data-slot="${esc(slot)}" min="${k === 'v' ? 5 : 0}" max="100" value="${o[k]}"></div>`;
  return up('#/pics', 'Pictures') + title(esc(n), hint) + `<div class="preview p-${shape}">${on ? slotImg(slot, '') : '<span class="soft">No picture yet</span>'}${shape === 'tint' ? '<span class="sample">This is how text looks</span>' : ''}</div>
    <button class="wide go" data-do="pic" data-k="${esc(slot)}">${on ? 'Choose another picture' : 'Choose a picture'}</button>
    ${on && shape !== 'free' ? `<h2>Adjust</h2><div class="list">${slide('y', 'Up and down')}${slide('x', 'Left and right')}${shape === 'tint' ? slide('v', 'How strongly it shows') : ''}</div>${shape === 'tint' ? '<p class="soft">If the text is hard to read, make the picture weaker.</p>' : ''}` : ''}
    ${on ? `<button class="wide" data-do="noArt" data-k="${esc(slotKey(slot))}">Go back to the original</button>` : ''}`;
}
function showPreview(slot) {        // live while the sliders move
  const o = slotSet(slot), img = $app.querySelector('.preview img'); if (!img) return;
  img.style.objectPosition = `${o.x}% ${o.y}%`; if (slotInfo(slot)[2] === 'tint') img.style.opacity = o.v / 100; applyArt(); showWall(false);
}
$app.addEventListener('input', e => { const { pic, slot } = e.target.dataset || {}; if (!pic) return; meta.set('set:' + slotKey(slot), { ...slotSet(slot), [pic]: +e.target.value }); e.target.previousElementSibling.textContent = e.target.value + '%'; showPreview(slot); });
$app.addEventListener('change', e => { const { pic, slot } = e.target.dataset || {}; if (pic) { const k = 'set:' + slotKey(slot); save('meta', meta, k, meta.get(k)); } });

Object.assign(ACTIONS, {
  pic(b) {
    const slot = b.dataset.k, many = slot === 'scene', shape = many ? 'wide' : slotInfo(slot)[2], most = { icon: 192, free: 720 }[shape] || 1280, i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.multiple = many; i.hidden = true; document.body.append(i);
    i.addEventListener('cancel', () => i.remove());
    i.addEventListener('change', async () => {
      const files = [...i.files].slice(0, 40); i.remove(); let bad = 0;
      for (const [n, f] of files.entries()) try {
        const bmp = await createImageBitmap(f), z = Math.min(1, most / (shape === 'icon' ? Math.min(bmp.width, bmp.height) : Math.max(bmp.width, bmp.height))), c = document.createElement('canvas');     // phone photos are far bigger than the screen needs
        c.width = Math.max(1, Math.round(bmp.width * z)); c.height = Math.max(1, Math.round(bmp.height * z)); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        const blob = await new Promise((ok, no) => c.toBlob(x => x ? ok(x) : no(Error('empty')), 'image/webp', .85)), k = many ? `art:${theme}:scene:${Date.now()}-${String(n).padStart(2, '0')}` : slotKey(slot);
        await save('meta', meta, k, blob); if (!many && meta.has('set:' + k)) await save('meta', meta, 'set:' + k); showArt(k, blob);
      } catch { bad++; }
      applyArt(); render(); if (bad) alert(`${plural(bad, 'picture')} could not be used. Try a JPG or PNG.`);
    });
    i.click();
  },
  async noArt(b) { const k = b.dataset.k; if (!confirm('Remove this picture from the theme?')) return; showArt(k); const done = [save('meta', meta, k), save('meta', meta, 'set:' + k)]; applyArt(); const y = scrollY; render(); scrollTo(0, y); await Promise.all(done); },
  async noArts() { if (!confirm(`Remove all your pictures from ${THEMES[theme][0]}?`)) return; const done = artKeys('').flatMap(k => { showArt(k); return [save('meta', meta, k), save('meta', meta, 'set:' + k)]; }); applyArt(); render(); await Promise.all(done); },
  menu: b => cardMenu(b.dataset.g),
  filter(b) { filter = b.dataset.k; chosen.clear(); render(); },
  select() { selecting = !selecting; chosen.clear(); refind(); },
  selectAll() { const all = chosen.size === shown.length; chosen.clear(); if (!all) shown.forEach(g => chosen.add(g)); refind(); },
  async bulk(b) {
    const list = [...chosen], k = b.dataset.k; if (k === 'restore') return restore(list); if (k === 'delete') return remove(list);
    const on = list.filter(g => inReviews(states.get(g))); if (!on.length) return toast('None of these cards are in your daily reviews.');
    await Promise.all(on.map(g => { const { susp, ...s } = states.get(g); return setState(g, k === 'back' ? s : { ...s, susp: 1 }); })); chosen.clear(); refind(); toast(`${plural(on.length, 'card')} ${k === 'back' ? 'back in the reviews' : 'suspended'}`);
  },
  restoreOne: b => restore([b.dataset.g]), restoreAll: () => confirm(`Restore all ${plural(gone.size, 'deleted card')}?`) && restore([...gone]), restoreSubject: b => restore(ids(whole.get(b.dataset.s))),
  async dropParts() { const p = route().p, parts = partsOf(p), list = [...$app.querySelectorAll('[data-part]:checked')].flatMap(x => { const i = x.dataset.part.lastIndexOf(':'); return parts[x.dataset.part.slice(0, i)][+x.dataset.part.slice(i + 1)][1]; }); if (!list.length) return toast('Tick something first.'); await remove(list); },
  async copyWidget(b) {
    if (!widgetScript) return toast('The script is not ready yet. Try again in a moment.');
    try { await navigator.clipboard.writeText(widgetScript); } catch { const t = document.createElement('textarea'); t.value = widgetScript; document.body.append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); if (!ok) return toast('This browser did not allow copying.'); }
    b.textContent = 'Copied'; toast('Copied. Now paste it into Scriptable.');
  },
  year(b) { heatPage = Math.min(0, heatPage + +b.dataset.n); const box = $app.querySelector('.heat'); box.outerHTML = heatmap(); heatToday(); },
  format(b) {
    const k = b.dataset.k, at = writing?.isConnected ? writing : document.getElementById('e-f'); if (k !== 'picture') { at.focus(); return document.execCommand(k); }
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.hidden = true; document.body.append(i); i.addEventListener('cancel', () => i.remove());
    i.addEventListener('change', async () => {
      const f = i.files[0]; i.remove(); if (!f) return;
      try {
        const [blob, w, h] = await smallPicture(f, 1000), n = 'mine/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); await save('media', new Map(), n, blob);
        const img = document.createElement('img'); img.dataset.pic = n; img.width = w; img.height = h; img.alt = 'Your picture'; img.src = URL.createObjectURL(blob); at.prepend(img);
      } catch { alert('This picture could not be used. Try a JPG or PNG.'); }
    });
    i.click();
  },
  async saveCard(b) {
    const el = id => document.getElementById(id), full = x => x.textContent.trim() || x.querySelector('img'); let g = b.dataset.g; if (!full(el('e-f')) || !full(el('e-b'))) return toast('Please fill in the question and the answer.');
    const isNew = !g, own = isNew || g.startsWith('own'), m = { f: clean(el('e-f').innerHTML), b: clean(el('e-b').innerHTML), s: own ? el('e-s').value || el('e-s2').value.trim() : findCard(g).s, h: 1 }; if (!m.s) return toast('Please write the name of the new subject.');
    if (own) { let [k, ...c] = el('e-d').value.split(':'); c = c.join(':'); if (k === 'new') { k = c; c = el('e-c2').value.trim(); if (!c) return toast('Please write the name of the new deck.'); } m.k = k; if (c) m.c = c; }
    if (isNew) g = 'own' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); const was = mine.get(g), done = [save('mine', mine, g, m)], s = states.get(g);
    if (own && m.k === 'f' && !inReviews(s)) done.push(setState(g, { ...flagOnly(s), on: Date.now() })); else if (own && m.k !== 'f' && (!was || was.k !== m.k) && s) done.push(setState(g, flagOnly(s)));
    if (isNew) done.push(save('meta', meta, 'newIn', { s: m.s, k: m.k, c: m.c })); allCards(); await Promise.all(done); toast(isNew ? `Added to ${m.s}: ${m.c || KINDS[m.k]}` : 'Saved'); if (isNew) { render(); scrollTo(0, 0); el('e-f').focus(); } else if (b.closest('dialog')) { b.closest('dialog').close(); const y = scrollY; render(); scrollTo(0, y); } else history.length > 1 ? history.back() : go('#/find');
  },
  async dropCard(b) {
    const g = b.dataset.g, own = g.startsWith('own'); if (!confirm(own ? 'Delete this card? This cannot be undone.' : 'Go back to the original text?')) return;
    const done = [save('mine', mine, g)]; if (own) { done.push(setState(g)); for (let i = past.length; i--;) if (past[i].g === g) past.splice(i, 1); } allCards(); await Promise.all(done); own ? go('#/find') : render();
  },
  async moreNew() { const n = +document.getElementById('c-more').value, old = meta.get('extra'); if (!(Number.isInteger(n) && n > 0 && n < 1000)) return toast('Please write a number from 1 to 999.'); await save('meta', meta, 'extra', { day: today_(), n: n + (old?.day === today_() ? old.n : 0) }); go('#/r'); },
  plan(b) { const k = b.dataset.k, [name, , kind, pick, keep] = PLANS[k], x = document.getElementById('c-' + k)?.value, list = pick(kind === 'days' ? Math.max(1, +x || 1) : x); if (!list.length) return toast('There are no cards for this right now.'); session = { name, list, n: list.length, save: keep }; go('#/x'); },
  resetSettings() { if (!confirm('Put all settings back to standard? Your cards and progress stay.')) return; set = cleanSettings(); applySettings(); studySettings(); render(); },
  async exportAll(b) {
    b.disabled = true; const old = b.textContent, index = [], parts = [];
    try {
      for (const s of [...whole.keys()].sort()) {
        b.textContent = `Collecting ${s}…`; const text = new Blob([JSON.stringify(withoutGone(whole.get(s)))]), range = IDBKeyRange.bound(s + '/', s + '/\uffff'), store = db.transaction('media').objectStore('media'), [names, blobs] = await Promise.all([req(store.getAllKeys(range)), req(store.getAll(range))]);
        index.push({ subject: s, size: text.size, media: names.map((n, i) => [n, blobs[i].size]) }); parts.push(text, ...blobs);
      }
      const head = new Blob([JSON.stringify({ kind: 'bundle', v: 1, packs: index, mine: Object.fromEntries(mine), pics: await ownPics() })]);
      await giveFile(new File([`${MAGIC}${head.size}\n`, head, ...parts], 'All subjects.revise', { type: 'application/octet-stream' }));
    } catch (e) { alert('The file could not be made.\n' + e); }
    b.disabled = false; b.textContent = old;
  },
  async resetProgress() {
    if (!confirm(`Delete all progress: ${plural(states.size, 'card')} and ${plural(log.length, 'answer')}? This cannot be undone. Save a backup first if you are not sure.`)) return;
    const t = db.transaction(['states', 'log'], 'readwrite'), done = finished(t); t.objectStore('states').clear(); t.objectStore('log').clear(); await done; const were = [...states.keys()]; states.clear(); log = []; past.length = 0; if (link) { await save('meta', meta, 'cut', Date.now()); await replaced([], were); } session = null; render(); toast('All progress deleted');
  },
  async dropSubject(b) {
    const s = b.dataset.s; if (!confirm(`Delete the cards of ${s} from this device?`)) return;
    const t = db.transaction(['packs', 'media'], 'readwrite'), done = finished(t); t.objectStore('packs').delete(s); t.objectStore('media').delete(IDBKeyRange.bound(s + '/', s + '/\uffff')); await done; whole.delete(s); past.length = 0; allCards(); render();
  },
});
$app.addEventListener('input', e => { const k = e.target.dataset?.set; if (k && SETTINGS[k].t === 'slide') e.target.previousElementSibling.textContent = e.target.value + SETTINGS[k].u; });
$app.addEventListener('change', e => { const g = e.target.dataset?.pickcard; if (!g) return; e.target.checked ? chosen.add(g) : chosen.delete(g); $app.querySelector('.selbar').outerHTML = selectBar(); });
$app.addEventListener('change', e => {
  const k = e.target.dataset?.set; if (!k) return;
  const s = SETTINGS[k], x = e.target, v = goodSetting(k, s.t === 'on' ? x.checked : s.t === 'num' || s.t === 'slide' ? (x.value.trim() === '' ? NaN : +x.value) : x.value.trim());
  x.setAttribute('aria-invalid', v === undefined);
  if (v === undefined) return toast(s.t === 'steps' ? 'Write waits like 1m 10m or 1d.' : s.t === 'weights' ? 'These are not FSRS parameters. Paste all 21 numbers, or leave it empty.' : `Please write a whole number from ${s.min} to ${s.max}.`);
  set[k] = v; applySettings(); studySettings(); if (k === 'buddy' || k === 'confetti' || k === 'sizeLock' || k === 'autoBackup' || FX[s.p]) { const y = scrollY; render(); scrollTo(0, y); }
});

document.addEventListener('visibilitychange', () => { if (!document.hidden) studyExtras(document.body.classList.contains('study')); });
