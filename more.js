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
    ${fact && !on ? b('add', 'Add to my daily reviews') : ''}${fact ? b('edit', 'Edit this card') : ''}${on ? b('drop', 'Take out of my reviews') : ''}${b('info', 'Card info')}${b('delete', 'Delete this card')}`, 'Card options');
}
async function cardAction(what, g, n) {
  const s = states.get(g), today = today_(), on = inReviews(s); let v;
  if (what === 'info') return cardInfo(g);
  if (what === 'delete') return remove([g]);
  if (what === 'edit') return cards.has(g) ? go('#/edit/' + g) : toast('Section questions cannot be edited. Edit the single facts under them.');
  if (!on && ['bury', 'susp', 'plan', 'forget', 'drop'].includes(what)) return toast('This card is not in your daily reviews.');
  if (what === 'flag') { v = { ...s, flag: n }; if (!n) delete v.flag; if (!Object.keys(v).length) v = undefined; }
  if (what === 'bury') { v = { ...s, bury: today }; if (s.bury === today) delete v.bury; }
  if (what === 'susp') { v = { ...s, susp: 1 }; if (s.susp) delete v.susp; }
  if (what === 'add') v = { ...flagOnly(s), on: Date.now() };
  if (what === 'drop') v = flagOnly(s);
  if (what === 'forget') v = { ...flagOnly(s), on: Date.now() };
  if (what === 'plan') {
    const days = prompt('In how many days should this card come back? (0 = today)', '7'); if (days === null) return;
    if (!/^\d{1,4}$/.test(days.trim())) return toast('Please write a whole number of days.');
    const d = +days, { bury, susp, ...keep } = s, m = s.s ? [s.s, s.d] : [Math.max(d, 1), 5]; v = { ...keep, s: m[0], d: m[1], first: s.first ?? today, last: s.last ?? today, step: -1, re: 0, due: today + d };
  }
  past.push({ g, before: s, hash: location.hash, menu: true, list: session && [...session.list] });
  if (session && ['bury', 'susp', 'drop', 'forget', 'plan'].includes(what)) session.list = session.list.filter(x => x !== g);
  const done = setState(g, v), gone = ['bury', 'susp', 'plan', 'forget', 'drop'].includes(what), study = STUDY.includes(route().page);
  if (study && gone && route().page !== 'q') { cur = null; open = false; }
  const y = scrollY; render(); scrollTo(0, study && gone ? 0 : y);
  toast({ flag: n ? `${FLAGS[n]} flag` : 'Flag removed', bury: v?.bury ? 'Hidden until tomorrow' : 'Shown again', susp: v?.susp ? 'Suspended. Find it under Search.' : 'Back in the reviews', plan: v && `Comes back on ${when(v.due || 0)}`, forget: 'Starts over as a new card', add: 'Added to your daily reviews', drop: 'Taken out of your reviews' }[what]);
  await done;
}
function cardInfo(g) {
  const s = states.get(g) || {}, seen = log.filter(x => x[1] === g), line = (a, b) => b === undefined ? '' : `<tr><th scope="row">${a}</th><td>${b}</td></tr>`, day = d => d === undefined ? undefined : when(d);
  sheet(`<h2>Card info</h2><table class="info">${line('State', stateText(s))}${line('Missed on', s.on && new Date(s.on).toLocaleDateString())}${line('First studied', day(s.first))}${line('Last answered', day(s.last))}${s.step === -1 ? line('Next time', day(s.due)) : ''}
    ${line('Answers', seen.length || undefined)}${line('Times forgotten', s.lapses)}${s.s ? line('Memory lasts about', spell(Math.max(1, Math.round(s.s)))) + line('Difficulty', `${s.d.toFixed(1)} of 10`) + (s.step === -1 ? line('Chance you know it now', Math.round(recall(s.s, Math.max(0, today_() - s.last)) * 100) + '%') : '') : ''}</table>
    ${seen.length ? `<h3>Last answers</h3><p class="soft">${seen.slice(-10).reverse().map(x => `${new Date(x[0]).toLocaleDateString()}: ${['', 'Again', 'Hard', 'Good', 'Easy'][x[2]]}`).join('<br>')}</p>` : ''}`, 'Card info');
}

// ---------- browse: filters on the search page ----------
const FILTERS = { all: ['Everything'], on: ['In my reviews', s => inReviews(s)], due: ['Due today', s => inReviews(s) && !resting(s, today_()) && s.first !== undefined && (s.step >= 0 || s.due <= today_())], fresh: ['New', s => inReviews(s) && s.first === undefined && !s.susp], flag: ['Flagged', s => s.flag], susp: ['Suspended', s => s.susp], hard: ['Difficult', s => s.lapses >= (set.leech || 8)], mine: ['My own cards'], gone: ['Deleted'] };
const filterBar = () => `<div class="chips" role="group" aria-label="Show">${Object.entries(FILTERS).map(([k, [n]]) => `<button data-do="filter" data-k="${k}" aria-pressed="${k === filter}">${n}</button>`).join('')}</div>`;
// selecting several cards on the search page
let selecting = false, shown = []; const chosen = new Set();
const tickRow = (g, f) => `<label class="pick-card"><input type="checkbox" data-pickcard="${g}" ${chosen.has(g) ? 'checked' : ''}><span>${f.replace(/<img[^>]*>(<br>)?/g, '')}</span></label>`;
function selectBar() {
  if (!shown.length && !selecting) return '';
  if (!selecting) return '<button class="plain sel" data-do="select">Select several</button>';
  const n = chosen.size, off = n ? '' : 'disabled'; return `<div class="selbar"><b class="num">${n} selected</b><button data-do="selectAll">${n === shown.length ? 'Select none' : `Select all ${shown.length}`}</button>${filter === 'gone' ? `<button data-do="bulk" data-k="restore" ${off}>Restore</button>` : `<button data-do="bulk" data-k="susp" ${off}>Suspend</button><button data-do="bulk" data-k="delete" ${off}>Delete</button>`}<button class="plain" data-do="select">Done</button></div>`;
}
const refind = () => { const y = scrollY; found(document.getElementById('find').value); scrollTo(0, y); };

// ---------- deleting: the cards stay in the loaded subject, so they can be restored ----------
async function setGone(list) { await save('meta', meta, 'gone', list); allCards(); topics.clear(); past.length = 0; if (session) session.list = session.list.filter(g => cards.has(g)); }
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
  if (!p) return settingsPage('data'); const lost = ids(whole.get(p.subject)).filter(g => gone.has(g)).length;
  return up('#/set/data', 'Cards and backup') + title(`Delete cards: ${esc(p.subject)}`, 'Tick what you do not want. A chapter includes its questions and their facts. You can restore everything later.') +
    Object.entries(partsOf(p)).map(([h, list]) => list.length ? `<h2>${h}</h2><div class="list">${list.map(([n, x], i) => `<label class="pick-card"><input type="checkbox" data-part="${h}:${i}"><span>${esc(n)}<small>${plural(x.length, 'card')}</small></span></label>`).join('')}</div>` : '').join('') +
    `<button class="wide go" data-do="dropParts">Delete the ticked cards</button>${lost ? `<button class="wide" data-do="restoreSubject" data-s="${esc(p.subject)}">Restore ${plural(lost, 'deleted card')} of this subject</button>` : ''}<h2>Only some cards?</h2><p class="soft">Open <b>Search</b>, find them and press <b>Select several</b>. Or press <b>⋯</b> on one card.</p>`;
}
const withMenu = (g, inner) => `<div class="with">${inner}<button class="plain dots" data-do="menu" data-g="${g}" aria-label="Card options">⋯</button></div>`;
function filtered(words) {
  const questions = new Map(); if (filter === 'gone') whole.forEach(p => { [...allQuestions(p), ...p.looks, ...allPics(p)].forEach(x => questions.set(x[0], [x[1], x[2], p.subject])); Object.entries(p.facts).forEach(([g, c]) => questions.set(g, [...c, p.subject])); }); if (filter === 'gone') mine.forEach((m, g) => { if (gone.has(g) && g.startsWith('own')) questions.set(g, [html(m.f), html(m.b), m.s]); });
  if (filter === 'flag') packs.forEach(p => p.chapters.forEach((c, i) => c.q.forEach(q => questions.set(q[0], [q[1], q[2], p.subject, `#/q/${key(p.subject)}/${i}/${q[0]}`]))));
  const list = filter === 'gone' ? [...gone] : filter === 'mine' ? [...mine.keys()] : [...states].filter(([, s]) => FILTERS[filter][1](s)).map(x => x[0]);
  const hit = list.map(g => [g, cards.get(g) || questions.get(g)]).filter(([, c]) => c && words.every(w => plainText(strip(c[0] + ' ' + c[1])).includes(w))); shown = hit.map(x => x[0]);
  if (selecting) return `<h2>${plural(hit.length, 'card')}${hit.length > 200 ? ', first 200 shown' : ''}</h2><div class="list">${hit.slice(0, 200).map(([g, c]) => tickRow(g, c[0])).join('')}</div>`;
  const line = (g, inner) => filter === 'gone' ? `<div class="with back-row">${inner}<button data-do="restoreOne" data-g="${g}">Restore</button></div>` : withMenu(g, inner);
  return `<h2>${plural(hit.length, 'card')}${hit.length > 60 ? ', first 60 shown' : ''}</h2>` + (hit.length ? hit.slice(0, 60).map(([g, c]) => line(g, `<div class="fact"><span class="f">${c[3] ? `<a href="${c[3]}">${c[0]}</a>` : c[0].replace(/<img[^>]*>(<br>)?/g, '')}${states.get(g)?.flag ? `<span class="flag f${states.get(g).flag}"></span>` : ''}</span>${c[3] || filter === 'gone' ? '' : `<span>${c[1].split('<br><small>')[0].replace(/<img[^>]*>/g, '')}</span>`}<small>${esc(c[2])} · ${stateText(states.get(g))}</small></div>`)).join('') : '<p class="soft">No cards here.</p>');
}

// ---------- own cards, and changing a card ----------
const lines = h => strip(h.replace(/<br\s*\/?>/g, '\u0001')).replace(/ ?\u0001 ?/g, '\n');
function editor(g) {
  const c = g && cards.get(g); if (g && !c) return title('This card is not on this device');
  const own = !g || g.startsWith('own'), m = mine.get(g) || (c ? { f: lines(c[0].replace(/<img[^>]*>(<br>)?/g, '')), b: lines(c[1].split('<br><small>')[0]), s: c[2] } : { f: '', b: '', s: meta.get('newIn') || [...packs.keys()].sort()[0] || 'My cards' });
  const pic = /<img/.test(c?.[0] + c?.[1]) && !mine.has(g);
  return up(g ? '#/find' : '#/', g ? 'Search' : 'Today') + title(g ? 'Edit card' : 'Add a card', g ? '' : 'It joins your daily reviews as a new card.') + (pic ? '<p class="note">Cards with a picture cannot be edited.</p>' : `
    ${own ? `<label class="field">Subject<input type="text" id="e-s" list="subj" maxlength="60" value="${esc(m.s)}"></label><datalist id="subj">${[...new Set([...packs.keys(), ...[...mine.values()].map(x => x.s)])].map(s => `<option value="${esc(s)}">`).join('')}</datalist>` : `<p class="soft">${esc(m.s)}</p>`}
    <label class="field">Question<textarea id="e-f" rows="3">${esc(m.f)}</textarea></label><label class="field">Answer<textarea id="e-b" rows="5">${esc(m.b)}</textarea></label>
    <button class="wide go" data-do="saveCard" data-g="${g || ''}">Save</button>${g && own ? `<button class="wide" data-do="dropCard" data-g="${g}">Delete this card</button>` : g && mine.has(g) ? `<button class="wide" data-do="dropCard" data-g="${g}">Go back to the original text</button>` : ''}`);
}

// ---------- custom study ----------
const PLANS = {
  ahead: ['Review ahead', 'Cards that are due in the next days. Useful before a trip.', 'days', d => [...states].filter(([g, s]) => inReviews(s) && cards.has(g) && !resting(s, today_()) && s.step === -1 && s.due > today_() && s.due <= today_() + d).sort((a, b) => a[1].due - b[1].due).map(x => x[0]), true],
  forgot: ['Repeat what I forgot', 'Cards you pressed Again on in the last days. Their next date does not change.', 'days', d => [...new Set(log.filter(x => x[2] === 1 && dayOf(x[0]) > today_() - d).map(x => x[1]))].filter(g => inReviews(states.get(g)) && cards.has(g) && !states.get(g).susp), false],
  flag: ['Go through my flagged cards', 'All flagged cards in your reviews. Their next date does not change.', '', () => [...states].filter(([g, s]) => s.flag && inReviews(s) && cards.has(g)).map(x => x[0]), false],
  quick: ['Practise a subject at random', 'Missed cards of one subject, in any order. Their next date does not change.', 'subject', s => [...states].filter(([g, x]) => inReviews(x) && !x.susp && subjectOf(g) === s).map(x => x[0]).sort(() => Math.random() - .5), false],
};
function custom() {
  const subj = [...new Set([...states].filter(([g, s]) => inReviews(s) && cards.has(g)).map(x => subjectOf(x[0])))].sort(), q = due();
  return up('#/', 'Today') + title('Custom study') + `<section class="step"><h2>More new cards today</h2><p class="soft">${plural(q.fresh.length - q.left, 'missed card')} waiting beyond today’s limit.</p><div class="inline"><label>How many <input type="number" id="c-more" value="10" min="1" max="999" inputmode="numeric"></label><button data-do="moreNew">Add to today</button></div></section>` +
    Object.entries(PLANS).map(([k, [n, text, kind]]) => `<section class="step"><h2>${n}</h2><p class="soft">${text}</p><div class="inline">${kind === 'days' ? `<label>Days <input type="number" id="c-${k}" value="${k === 'ahead' ? 2 : 1}" min="1" max="365" inputmode="numeric"></label>` : kind === 'subject' ? `<label>Subject <select id="c-${k}">${subj.map(s => `<option>${esc(s)}</option>`).join('')}</select></label>` : '<span></span>'}<button data-do="plan" data-k="${k}">Start</button></div></section>`).join('');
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
  cur = null; open = false; render(); scrollTo(0, 0);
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
    `<h2>Today</h2><div class="stats">${stat(now.length, 'answers')}${stat(sec < 90 ? Math.round(sec) + ' s' : Math.round(sec / 60) + ' min', 'time')}${stat(now.length ? (sec / now.length).toFixed(0) + ' s' : '–', 'per card')}${stat(pct(now), 'not Again')}</div>
    <h2>Coming back in the next 14 days</h2>${chart('Cards due', coming, coming.map((_, i) => i ? `in ${i} d` : 'today'), 'cards')}
    <h2>Answers in the last 30 days</h2>${chart('Answers', days, days.map((_, i) => i === 29 ? 'today' : `${29 - i} d ago`), 'answers')}
    <h2>How well you remember</h2><p class="soft">Repeats in the last 30 days that were not Again. You aim for ${set.retention}%.</p><div class="stats">${stat(pct(rep), 'all repeats')}${stat(pct(rep.filter(x => x[5] < 21)), 'waited under 3 weeks')}${stat(pct(rep.filter(x => x[5] >= 21)), 'waited 3 weeks or more')}${stat(rep.length, 'repeats')}</div>
    <h2>Buttons, last 30 days</h2><div class="list">${['Again', 'Hard', 'Good', 'Easy'].map((n, i) => `<div class="row"><b>${n}</b><span class="count num">${buttons[i]}${total ? ` (${Math.round(buttons[i] / total * 100)}%)` : ''}</span>${meter(buttons[i], total || 1)}</div>`).join('')}</div>`;
}

// ---------- settings ----------
function setting(k) {
  const s = SETTINGS[k], v = set[k], id = `id="s-${k}" data-set="${k}"`, help = s.h ? `<small id="h-${k}">${s.h}</small>` : '', by = s.h ? `aria-describedby="h-${k}"` : '';
  const box = { on: () => `<input type="checkbox" role="switch" ${id} ${by} ${v ? 'checked' : ''}>`, num: () => `<span class="unit"><input type="number" inputmode="numeric" ${id} ${by} value="${v}" min="${s.min}" max="${s.max}">${s.u || ''}</span>`,
    pick: () => `<select ${id} ${by}>${Object.entries(s.o).map(([o, t]) => `<option value="${o}" ${o === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`, slide: () => `<output class="num" for="s-${k}">${v}${s.u}</output><input type="range" ${id} ${by} value="${v}" min="${s.min}" max="${s.max}" step="${s.step}">`,
    steps: () => `<input type="text" ${id} ${by} value="${esc(v)}" autocapitalize="off" autocomplete="off">`, weights: () => `<textarea rows="3" ${id} ${by} placeholder="Standard values">${esc(v)}</textarea>` }[s.t]();
  return `<div class="set t-${s.t}"><label for="s-${k}">${s.n}</label>${box}${help}</div>`;
}
function settingsPage(panel) {
  if (!Object.hasOwn(PANELS, panel)) return (packs.size ? '' : up('#/', 'Start')) + title('Settings') + `<div class="list">${Object.entries(PANELS).map(([k, [n, text]]) => `<a class="row" href="#/set/${k}"><b>${n}</b><span class="count" aria-hidden="true">›</span><small>${text}</small></a>`).join('')}</div><h2>Help</h2>${helpLink()}<h2>Reset</h2><button class="wide" data-do="resetSettings">Put all settings back to standard</button>`;
  const at = meta.get('backup'), items = Object.keys(SETTINGS).filter(k => SETTINGS[k].p === panel).map(setting).join('');
  return up('#/set', 'Settings') + title(PANELS[panel][0]) + (panel === 'look' ? '<h2>Theme</h2>' + looks() + '<h2>Display</h2>' : '') +
    (panel === 'data' ? `${loadBtn('Load card files or a backup')}<a class="btn wide" href="#/new">Add a card of my own</a><h2>Backup</h2><p class="soft">Your progress, own cards and settings are only on this device. Last backup: ${at ? new Date(at).toLocaleDateString() : 'never'}.</p><button class="wide go" data-do="backup">Save a backup</button>${packs.size ? `<h2>All cards in one file</h2><p class="soft">All ${plural(packs.size, 'subject')} with pictures and your own cards, without your progress. Load it on another device with the button above.</p><button class="wide" data-do="exportAll">Export all cards</button>` : ''}` : '') + `<div class="list sets">${items}</div>` +
    (panel === 'data' ? `<h2>Delete cards</h2>${gone.size ? `<p class="soft">${plural(gone.size, 'card')} deleted. <button class="plain" data-do="restoreAll">Restore them all</button></p>` : ''}${packs.size ? `<div class="list">${[...packs.keys()].sort().map(s => `<div class="set"><span>${esc(s)}</span><span class="two-btn"><a class="btn" href="#/del/${key(s)}" aria-label="Delete parts of ${esc(s)}">Parts</a><button data-do="dropSubject" data-s="${esc(s)}" aria-label="Delete all of ${esc(s)}">All</button></span></div>`).join('')}</div><p class="soft"><b>Parts</b> deletes chapters, pictures or lookalikes, and you can restore them. <b>All</b> removes the whole subject and frees its space. Your progress in it returns when you load its file again.</p>` : '<p class="soft">None yet.</p>'}<h2>Start from zero</h2><button class="wide" data-do="resetProgress">Delete all my progress</button>` : '');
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
    await Promise.all(on.map(g => setState(g, { ...states.get(g), susp: 1 }))); chosen.clear(); refind(); toast(`${plural(on.length, 'card')} suspended`);
  },
  restoreOne: b => restore([b.dataset.g]), restoreAll: () => confirm(`Restore all ${plural(gone.size, 'deleted card')}?`) && restore([...gone]), restoreSubject: b => restore(ids(whole.get(b.dataset.s))),
  async dropParts() { const p = route().p, parts = partsOf(p), list = [...$app.querySelectorAll('[data-part]:checked')].flatMap(x => { const i = x.dataset.part.lastIndexOf(':'); return parts[x.dataset.part.slice(0, i)][+x.dataset.part.slice(i + 1)][1]; }); if (!list.length) return toast('Tick something first.'); await remove(list); },
  async saveCard(b) {
    const v = id => document.getElementById(id)?.value.trim() ?? '', f = v('e-f'), a = v('e-b'); let g = b.dataset.g; if (!f || !a) return toast('Please fill in the question and the answer.');
    const isNew = !g, s = isNew || g.startsWith('own') ? v('e-s') || 'My cards' : subjectOf(g); if (isNew) g = 'own' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const done = [save('mine', mine, g, { f, b: a, s })]; if (isNew) done.push(setState(g, { on: Date.now() }), save('meta', meta, 'newIn', s));
    allCards(); await Promise.all(done); toast(isNew ? 'Added. Write the next one, or go back.' : 'Saved'); if (isNew) { render(); document.getElementById('e-f').focus(); } else history.length > 1 ? history.back() : go('#/find');
  },
  async dropCard(b) {
    const g = b.dataset.g, own = g.startsWith('own'); if (!confirm(own ? 'Delete this card? This cannot be undone.' : 'Go back to the original text?')) return;
    const done = [save('mine', mine, g)]; if (own) { done.push(setState(g)); for (let i = past.length; i--;) if (past[i].g === g) past.splice(i, 1); } allCards(); await Promise.all(done); own ? go('#/find') : render();
  },
  async moreNew() { const n = +document.getElementById('c-more').value, old = meta.get('extra'); if (!(Number.isInteger(n) && n > 0 && n < 1000)) return toast('Please write a number from 1 to 999.'); await save('meta', meta, 'extra', { day: today_(), n: n + (old?.day === today_() ? old.n : 0) }); go('#/r'); },
  plan(b) { const k = b.dataset.k, [name, , kind, pick, keep] = PLANS[k], x = document.getElementById('c-' + k)?.value, list = pick(kind === 'days' ? Math.max(1, +x || 1) : x); if (!list.length) return toast('There are no cards for this right now.'); session = { name, list, n: list.length, save: keep }; go('#/x'); },
  resetSettings() { if (!confirm('Put all settings back to standard? Your cards and progress stay.')) return; set = cleanSettings(); applySettings(); render(); },
  async exportAll(b) {
    b.disabled = true; const old = b.textContent, index = [], parts = [];
    try {
      for (const s of [...packs.keys()].sort()) {
        b.textContent = `Collecting ${s}…`; const text = new Blob([JSON.stringify(packs.get(s))]), range = IDBKeyRange.bound(s + '/', s + '/\uffff'), store = db.transaction('media').objectStore('media'), [names, blobs] = await Promise.all([req(store.getAllKeys(range)), req(store.getAll(range))]);
        index.push({ subject: s, size: text.size, media: names.map((n, i) => [n, blobs[i].size]) }); parts.push(text, ...blobs);
      }
      const head = new Blob([JSON.stringify({ kind: 'bundle', v: 1, packs: index, mine: Object.fromEntries(mine) })]);
      await giveFile(new File([`${MAGIC}${head.size}\n`, head, ...parts], 'All subjects.revise', { type: 'application/octet-stream' }));
    } catch (e) { alert('The file could not be made.\n' + e); }
    b.disabled = false; b.textContent = old;
  },
  async resetProgress() {
    if (!confirm(`Delete all progress: ${plural(states.size, 'card')} and ${plural(log.length, 'answer')}? This cannot be undone. Save a backup first if you are not sure.`)) return;
    const t = db.transaction(['states', 'log'], 'readwrite'), done = finished(t); t.objectStore('states').clear(); t.objectStore('log').clear(); await done; states.clear(); log = []; past.length = 0; session = null; render(); toast('All progress deleted');
  },
  async dropSubject(b) {
    const s = b.dataset.s; if (!confirm(`Delete the cards of ${s} from this device?`)) return;
    const t = db.transaction(['packs', 'media'], 'readwrite'), done = finished(t); t.objectStore('packs').delete(s); t.objectStore('media').delete(IDBKeyRange.bound(s + '/', s + '/\uffff')); await done; whole.delete(s); topics.clear(); past.length = 0; allCards(); render();
  },
});
$app.addEventListener('input', e => { const k = e.target.dataset?.set; if (k && SETTINGS[k].t === 'slide') e.target.previousElementSibling.textContent = e.target.value + SETTINGS[k].u; });
$app.addEventListener('change', e => { const g = e.target.dataset?.pickcard; if (!g) return; e.target.checked ? chosen.add(g) : chosen.delete(g); $app.querySelector('.selbar').outerHTML = selectBar(); });
$app.addEventListener('change', e => {
  const k = e.target.dataset?.set; if (!k) return;
  const s = SETTINGS[k], x = e.target, v = goodSetting(k, s.t === 'on' ? x.checked : s.t === 'num' || s.t === 'slide' ? (x.value.trim() === '' ? NaN : +x.value) : x.value.trim());
  x.setAttribute('aria-invalid', v === undefined);
  if (v === undefined) return toast(s.t === 'steps' ? 'Write waits like 1m 10m or 1d.' : s.t === 'weights' ? 'These are not FSRS parameters. Paste all 21 numbers, or leave it empty.' : `Please write a whole number from ${s.min} to ${s.max}.`);
  set[k] = v; applySettings(); if (k === 'buddy' || k === 'confetti') { const y = scrollY; render(); scrollTo(0, y); }
});

// swipes: only sideways, and not on a table that scrolls sideways itself
let touch = null;
$app.addEventListener('touchstart', e => { const t = e.touches[0]; let x = e.target, wide = false; for (; x && x !== $app; x = x.parentElement) if (x.scrollWidth > x.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(x).overflowX)) wide = true; touch = set.swipe && cur && e.touches.length === 1 && !wide ? [t.clientX, t.clientY] : null; }, { passive: true });
$app.addEventListener('touchend', e => {
  if (!touch) return; const t = e.changedTouches[0], dx = t.clientX - touch[0], dy = t.clientY - touch[1]; touch = null;
  if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) / 2 || Date.now() - shownAt < 300) return;
  if (!open) return ACTIONS.show();
  const pick = dx > 0 ? '.bar [data-n="3"], .bar [data-do=next]' : '.bar [data-n="1"], .bar [data-do=unknown]'; $app.querySelector(pick)?.click();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) studyExtras(document.body.classList.contains('study')); });

openDb().then(() => render(), e => { $app.textContent = 'This browser does not let the app store cards. Private browsing may be on. ' + e; });
if ('serviceWorker' in navigator && navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { updated = true; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
