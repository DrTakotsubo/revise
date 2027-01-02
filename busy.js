'use strict';
// For busy days: how long today takes, duty days, cards saved for later, the weekend top-up, and answers given in the notification.

// ---------- how long it takes ----------
function minutes(n) {       // from the last 1000 answers: time for one card on one day, with its repeats; '' until enough is known
  const last = log.slice(-1000); if (!n || last.length < 20) return '';
  const m = n * last.reduce((a, x) => a + x[4], 0) / new Set(last.map(x => x[1] + dayOf(x[0]))).size / 60000; return m < 1 ? 'about a minute' : m < 90 ? `about ${Math.round(m)} min` : `about ${(m / 60).toFixed(1)} hours`;
}

// ---------- duty days ----------
// On a duty day only a part of the repeats is shown, the most urgent first, and no new cards. On the 3 days before, cards due on duty come early, a part each day. Cards get no new date by this.
const dutyDays = () => new Set(set.duty.split(',').filter(Boolean).map(Number));
function dutyOf(today) {       // {now} on a duty day; {in, first, len} up to 3 days before one or several in a row
  const on = dutyDays(); if (!on.size) return null; if (on.has(today)) { let first = today; while (on.has(first - 1)) first--; return { now: true, first }; }
  let d = 1; while (d < 4 && !on.has(today + d)) d++; if (d > 3) return null; let len = 1; while (on.has(today + d + len)) len++; return { in: d, first: today + d, len };
}
const dutyPart = () => set.dutyPart / 100;
function dutyLimit(D, total) { const p = meta.get('dutyPool'); return Math.ceil(dutyPart() * Math.max(total, p?.first === D.first ? p.n / p.len : 0)); }       // total: answered today and still waiting
function dutyEarly(D, today) {       // the cards taken early today, chosen once when the day begins
  // shortcut: each device chooses for itself, so studying on two devices that day can take a few more; share the list if that ever matters
  const sig = set.duty + '/' + set.dutyPart, old = meta.get('dutyEarly'); if (old?.day === today && old.sig === sig) return old.list;
  const pool = [...states].filter(([g, s]) => inReviews(s) && cards.has(g) && s.step === -1 && !resting(s, today) && s.due >= D.first && s.due < D.first + D.len); let p = meta.get('dutyPool');
  if (p?.first !== D.first || p.len !== D.len) { p = { first: D.first, len: D.len, n: pool.length }; save('meta', meta, 'dutyPool', p); }
  const list = soonest(pool, today).slice(0, Math.ceil(Math.max(0, pool.length - p.n * dutyPart()) / D.in)); save('meta', meta, 'dutyEarly', { day: today, sig, list }); return list;
}
const soonest = (pool, today) => pool.map(([g, s]) => [g, (s.due - today) / Math.max(1, s.due - s.last)]).sort((a, b) => a[1] - b[1]).map(x => x[0]);       // those that lose least by coming early
const dutyLine = q => { const D = dutyOf(today_()); return !D ? '' : D.now ? `<p class="note"><b>Duty day:</b> only the most urgent repeats and no new cards. The rest waits. <a href="#/duty">Change</a></p>` : q.early ? `<p class="note"><b>Duty ${D.in === 1 ? 'tomorrow' : `in ${D.in} days`}:</b> ${plural(q.early, 'card')} from that day ${q.early === 1 ? 'is' : 'are'} already in today’s number. <a href="#/duty">Change</a></p>` : ''; };
function dutyPage() {
  const t = today_(), first = t - (t + 3) % 7, on = dutyDays(), name = d => dateOf(d).toLocaleDateString(undefined, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
  return up('#/', 'Today') + title('Duty days', 'Tap the days you are on duty. Those days get fewer cards, and the 3 days before get a few more.') + `<div class="duty" role="group" aria-label="Days">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<b aria-hidden="true">${x}</b>`).join('')}${Array.from({ length: 42 }, (_, i) => { const d = first + i, D = dateOf(d); return d < t ? '<span></span>' : `<button data-do="duty" data-n="${d}" aria-pressed="${on.has(d)}" aria-label="${name(d)}"><span>${D.getUTCDate()}</span><small>${D.getUTCDate() === 1 || d === t ? D.toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short' }) : ''}</small></button>`; }).join('')}</div><div class="list sets">${setting('dutyPart')}</div>` +
    '<h2>Good to know</h2><p>On a duty day the cards you are about to forget come first, and new cards pause. What you do not see stays overdue for the next day; no card gets a new date. Anki on your laptop knows nothing of duty days and shows all cards.</p>';
}
ACTIONS.duty = b => { const on = dutyDays(), d = +b.dataset.n, t = today_(); on.has(d) ? on.delete(d) : on.add(d); set.duty = [...on].filter(x => x >= t - 7).sort((x, y) => x - y).join(','); applySettings(); studySettings(); b.setAttribute('aria-pressed', on.has(d)); };

// ---------- saved for later ----------
// {later: day} in the progress of a card: out of the way for that day. Tomorrow it is a normal card again.
const isLater = s => s?.later === today_();
function laterLists() {
  const on = new Set([...states].filter(([, s]) => isLater(s)).map(x => x[0])), q = []; if (on.size) packs.forEach(p => p.chapters.forEach((c, i) => c.q.forEach(x => { if (on.has(x[0]) && !isSolved(states.get(x[0]))) q.push([p, i, x]); })));
  return { c: [...on].filter(g => inReviews(states.get(g)) && !states.get(g).susp && cards.has(g)), q };
}
const laterText = ({ c, q }) => [c.length && plural(c.length, 'card'), q.length && plural(q.length, 'question')].filter(Boolean).join(' and ');
const laterLine = () => { const x = laterText(laterLists()); return x ? `<a class="btn wide" href="#/later">Saved for later: ${x}</a>` : ''; };
function laterPage() {
  const x = laterLists(); return up('#/', 'Today') + title('Saved for later', laterText(x) ? 'They wait here today. Tomorrow they are back in their usual place.' : 'Nothing is waiting here. While studying, press the clock above a card to save it for the evening.') +
    (x.c.length ? `<button class="wide go" data-do="laterGo">Go through ${plural(x.c.length, 'card')}</button>` : '') + (x.q.length ? `<h2>Questions</h2><div class="list">${x.q.map(([p, i, q]) => `<a class="row" href="#/q/${key(p.subject)}/${i}/${q[0]}"><span>${q[1]}<small>${esc(p.subject)}</small></span></a>`).join('')}</div>` : '') + (laterText(x) ? '<button class="wide" data-do="laterBack">Put them all back now</button>' : '');
}
Object.assign(ACTIONS, {
  later: b => cardAction('later', b.dataset.g),
  laterGo() { const list = laterLists().c; if (!list.length) return render(); session = { name: 'Saved for later', list, n: list.length, save: true }; go('#/x'); },
  async laterBack() { const done = [...states].filter(([, s]) => isLater(s)).map(([g, { later, ...s }]) => setState(g, Object.keys(s).some(k => k !== 'm') ? s : undefined)); render(); await Promise.all(done); },
});
KEYS.l = 'later';

// ---------- weekend top-up ----------
function topUp() {       // the cards above the average of the next 7 days, at most 60
  const t = today_(), on = dutyDays(), days = Array.from({ length: 7 }, () => []); states.forEach((s, g) => { const d = s.due - t - 1; if (inReviews(s) && cards.has(g) && s.step === -1 && !resting(s, t) && d >= 0 && d < 7) days[d].push([g, s]); });
  const mean = Math.ceil(days.reduce((n, d) => n + d.length, 0) / 7); return days.flatMap((d, i) => soonest(d, t).slice(0, Math.max(0, d.length - (on.has(t + 1 + i) ? Math.ceil(mean * dutyPart()) : mean)))).sort((a, b) => states.get(a).due - states.get(b).due).slice(0, 60);
}
PLANS.top = ['Make next week lighter', 'Cards from the fullest of the next 7 days, at most 60. They count as real reviews.', '', () => { save('meta', meta, 'topped', today_()); return topUp(); }, true];
function topLine(q) {
  const t = today_(); if (q.n || ![0, 6].includes(dateOf(t).getUTCDay()) || dutyOf(t)?.now || meta.get('topped') === t) return ''; const n = topUp().length;
  return n < 10 ? '' : `<p class="note"><b>A free moment?</b> ${n} cards from the fullest days of next week${minutes(n) ? `, ${minutes(n)},` : ''} would make the week lighter.<br><button class="plain" style="padding-left:0" data-do="plan" data-k="top">Do them now</button></p>`;
}

// ---------- answers from the notification (Android app) ----------
function askCards(q = due()) {       // repeats with short text for today and the next 3 days: [id, question, answer, day]
  const t = today_(), out = [], take = (list, most) => { let n = 0; for (const g of list) { if (n === most) break; const x = shortCard(g); if (x) { out.push([g, ...x, states.get(g).due]); n++; } } };
  take(q.reviews.filter(g => states.get(g).due <= t).sort((a, b) => states.get(a).due - states.get(b).due).slice(0, q.repeat), 25);
  take([...states].filter(([g, s]) => inReviews(s) && cards.has(g) && !s.susp && s.step === -1 && s.due > t && s.due <= t + 3).sort((a, b) => a[1].due - b[1].due).map(x => x[0]), 40); return out;
}
let answering = null;
function nativeAnswers() { return answering ||= takeAnswers().finally(() => { answering = null; if (native?.answers && JSON.parse(native.answers() || '[]').length) setTimeout(nativeAnswers, 1000); }); }       // one at a time: the app's copy goes only after everything is stored
async function takeAnswers() {       // the app keeps them until they are saved here; also called at once when the page is alive
  if (!native?.answers || !db) return; const list = JSON.parse(native.answers() || '[]'), done = []; if (!list.length) return; let n = 0;
  for (const [g, b, t, ms] of list) {
    const s = states.get(g); if (log.some(x => x[0] === t) || !inReviews(s) || s.susp || s.step !== -1 || s.due > dayOf(t) || s.last > dayOf(t)) continue;       // answered elsewhere meanwhile
    const e = [t, g, b, 1, Math.min(ms, 60000), s.due - s.last]; done.push(setState(g, rated(g, s, b, t)), save('log', new Map(), t, e)); log.push(e); n++; if (g === cur && open === false) cur = null;
  }
  log.sort((a, b) => a[0] - b[0]); await Promise.all(done); native.answersDone(list.at(-1)[2]); if (n && !open && ['', 'r'].includes(route().page)) { const y = scrollY; render(); scrollTo(0, y); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) nativeAnswers(); });

// ---------- weekly backup (web app) ----------
const weeklyOn = () => !native && set.autoBackup, fingers = () => matchMedia('(pointer: coarse)').matches;
async function weekly() {       // the last 4 copies stay in the browser; a browser lets a file out only after a tap
  if (!weeklyOn() || !db || states.size <= 20 || Date.now() - (meta.get('weekly') || 0) < 7 * 86400000) return;
  const at = Date.now(), file = await backupFile(); await save('meta', meta, 'weeklyCopies', [{ at, name: file.name, blob: new Blob([file]) }, ...(meta.get('weeklyCopies') || [])].slice(0, 4)); await save('meta', meta, 'weekly', at); await save('meta', meta, 'weeklyAsk', 1);
  if (route().page === '') { const y = scrollY; render(); scrollTo(0, y); }
}
const weeklyCopy = b => { const c = meta.get('weeklyCopies')[+b.dataset.n]; return new File([c.blob], c.name, { type: 'text/plain' }); };
document.addEventListener('click', e => { if (!weeklyOn() || !meta.get('weeklyAsk') || fingers() || e.target.closest?.('[data-do=backup], [data-do=weeklySave]')) return; meta.delete('weeklyAsk'); ACTIONS.weeklySave({ dataset: { n: 0 } }).then(() => toast('Weekly backup: the file is in your Downloads.')); });
Object.assign(ACTIONS, {
  async weeklySave(b) { if (!await giveFile(weeklyCopy(b))) return; await save('meta', meta, 'weeklyAsk'); await save('meta', meta, 'backup', Date.now()); if (['', 'set'].includes(route().page)) { const y = scrollY; render(); scrollTo(0, y); } },
  weeklyLoad: b => load(weeklyCopy(b)),
});
const weeklyLine = () => weeklyOn() && !link && fingers() && meta.get('weeklyAsk') ? '<p class="note">This week’s backup is ready. A copy outside the browser is the safest.<br><button class="plain" style="padding-left:0" data-do="weeklySave" data-n="0">Save the file</button></p>' : '';
const weeklyList = () => { const l = weeklyOn() && meta.get('weeklyCopies') || []; return l.length ? `<h3>Weekly copies in this browser</h3><div class="list">${l.map((c, n) => `<div class="set"><span>${new Date(c.at).toLocaleDateString()}</span><span class="two-btn"><button data-do="weeklySave" data-n="${n}" aria-label="Save the copy of ${new Date(c.at).toLocaleDateString()} as a file">Save</button><button data-do="weeklyLoad" data-n="${n}" aria-label="Go back to the copy of ${new Date(c.at).toLocaleDateString()}">Go back to it</button></span></div>`).join('')}</div><p class="soft">Clearing the browser’s data, or removing the app from an iPhone or iPad, deletes these copies too. Keep a file somewhere else.</p>` : ''; };
document.addEventListener('visibilitychange', () => { if (!document.hidden) weekly(); });
