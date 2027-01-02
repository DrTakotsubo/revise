'use strict';
// Exchanging progress with the Anki on the user's laptop, through the add-on AnkiConnect. Only in the Android app: a web page may not ask other computers.
// Anki plans the reviews: new answers from Revise are given to Anki, and the plan Anki makes of them comes back. What changed is found by comparing both sides with the last exchange.
const NO_LAPTOP = 'The laptop does not answer. Is it on, with Tailscale on both or both in the same network?';
const asks = new Map(); let askId = 0, ankiBusy = false, ankiNote = '';
window.nativeReply = (id, code, body) => { asks.get(id)?.(code, body); asks.delete(id); };
const ask = (path, body, key = '', to = meta.get('anki').address) => new Promise((ok, no) => {
  asks.set(++askId, (code, t) => { if (!code) return no(Error(NO_LAPTOP)); if (code === 401 || code === 403) return no(Error('AnkiConnect does not accept the key.')); try { ok(JSON.parse(t)); } catch { no(Error(code === 502 ? 'The laptop answers, but Anki is not open.' : `The laptop answered ${code}.`)); } });
  native.post(askId, to + path, key, JSON.stringify(body));
});
async function anki(action, params = {}) { const r = await ask('/', { action, version: 6, key: meta.get('anki').key, params }); if (r.error) throw Error(/key/.test(r.error) ? 'AnkiConnect does not accept the key.' : 'Anki: ' + r.error); return r.result; }
// ---------- finding the laptop ----------
// Through Tailscale the helper on the laptop answers (anki_link.py): it opens Anki when it is closed, and says the laptop's address in the home network, which is the second way.
const pause = ms => new Promise(r => setTimeout(r, ms)), helperAt = () => { const m = [meta.get('anki').address, meta.get('anki').far, localStorage.updateFrom].map(a => /^https:\/\/([\w.-]+\.ts\.net)/.exec(a || '')).find(Boolean); return m && `https://${m[1]}:8444`; };
async function hello(to, wake) {       // -> {anki: is it open, lan}
  const say = key => ask('/', { action: 'reviseHello', version: 6, ...(key ? { key } : {}), params: { wake } }, '', to), key = meta.get('anki').key;
  if (to.startsWith('http:')) { const r = await say(''); if (!/key/.test(r.error || '')) throw Error(NO_LAPTOP); }       // not encrypted: the key is only sent to something that asks for it like AnkiConnect
  const r = await say(key); if (/unsupported/.test(r.error || '')) return { anki: true }; if (r.error) throw Error(/key/.test(r.error) ? 'AnkiConnect does not accept the key.' : 'Anki: ' + r.error); return r.result;
}
async function findLaptop(A, wake) {       // -> true if Anki is ready; Tailscale first, the home network a moment later
  const far = helperAt(), near = [...new Set([A.address, ...(A.lan || []).map(ip => `http://${ip}:8765`)])].filter(a => a?.startsWith('http:')); let found = false, bad = null;
  const go_ = async (to, wait) => { await pause(wait); if (found) throw Error('late'); const r = await hello(to, wake); if (found) throw Error('late'); found = true; return { to, ...r }; }, failed = e => { if (/key/.test(e.message)) bad = e; throw e; };
  let r; try { r = await Promise.any([...(far ? [go_(far, 0).catch(failed)] : []), ...near.map(a => go_(a, far ? 2500 : 0).catch(failed))]); } catch { throw bad || Error(NO_LAPTOP); }
  A.address = r.to; if (r.to.startsWith('https:')) A.far = r.to; A.way = r.to.startsWith('https:') ? 'Tailscale' : 'Wi-Fi'; if (Array.isArray(r.lan)) A.lan = r.lan.filter(ip => laptopAddress(ip)).slice(0, 4); if (r.anki) return true; if (!wake) return false;
  showAnki('Opening Anki on the laptop…'); for (let i = 0; i < 40; i++) { await pause(1200); if ((await hello(r.to, wake)).anki) return true; } throw Error('Anki did not open on the laptop. Please open it there.');
}
async function ankiCards(ids) {       // full card states, in pieces
  const out = new Map(); for (let i = 0; i < ids.length; i += 200) { const r = await ask('/api/v1', { jsonrpc: '2.0', id: 1, method: 'cards.getMany', params: { ids: ids.slice(i, i + 200).map(String) } }, meta.get('anki').key); if (r.error) throw Error('Anki: ' + r.error.message); r.result.items.forEach(x => { if (x.result) out.set(+x.result.id, x.result); }); } return out;
}
let TOP = '';       // name of the main deck, sent along with the list of cards
const wrongDeck = k => `${TOP}::2 Fact Cards::${k === 'p' ? 'Image cards' : 'Lookalikes'}`;
function kindsOf() { const k = new Map(); whole.forEach(p => { p.chapters.forEach(c => c.q.forEach(q => k.set(q[0], 'q'))); Object.keys(p.facts).forEach(g => k.set(g, 'f')); p.looks.forEach(q => k.set(q[0], 'l')); allPics(p).forEach(q => k.set(q[0], 'p')); }); return k; }
const reviseSig = s => { if (!s) return ''; const { m, bury, later, ...x } = s; return Object.keys(x).length ? text({ ...x, on: x.on === undefined ? undefined : 1, done: x.done === undefined ? undefined : 1, s: x.s && +x.s.toFixed(2), d: x.d && +x.d.toFixed(2) }) : ''; };
const ankiSig = c => c.solved ? 'solved' : [c.scheduling.type, c.scheduling.queue === 'suspended' ? 1 : 0, c.scheduling.due.day ?? c.scheduling.due.at ?? '', c.scheduling.lapses, c.flags, c.scheduling.repetitions].join();

function fromAnki(c, k, seen, today, old) {       // an Anki card as a Revise state; seen: its answers
  const x = c.scheduling, st = {}, off = x.queue === 'suspended', moved = c.deck.name.startsWith(`${TOP}::2 `); if (c.flags > 0 && c.flags < 5) st.flag = c.flags;
  if (k === 'q' || (k !== 'f' && !moved && x.type === 'new')) { if (off || x.type !== 'new') st.done = old?.done || Date.now(); return st; }
  if (x.type === 'new') { if (!off) st.on = old?.on || Date.now(); return st; }
  const times = seen.filter(r => r.ease > 0).map(r => r.id).sort((a, b) => a - b), last = times.at(-1) || Date.parse(c.modifiedAt), rev = x.type === 'review', again = x.type === 'relearning';
  Object.assign(st, { on: old?.on || times[0] || last, first: dayOf(times[0] || last), last: dayOf(last), s: x.fsrsMemory?.stabilityDays || Math.max(1, x.intervalDays), d: x.fsrsMemory?.difficulty || 5, lapses: x.lapses, re: again ? 1 : 0, step: -1, due: 0 });
  if (rev) st.due = dayOf(Date.now()) + ((x.due.day ?? today) - today); else { const n = (again ? cfg.resteps : cfg.steps).length; st.step = Math.max(0, n - Math.max(1, x.remainingSteps % 1000)); st.due = x.due.at ? Date.parse(x.due.at) : Date.now() + Math.max(0, x.due.day - today) * 86400000; }
  if (off) st.susp = 1; return st;
}
// ---------- new cards, both ways ----------
// Wrong MCQs made on the laptop (tag mcq_mistake) come here as own cards 'ownq<note>'; cards written in Revise go to the decks "My Cards" in Anki (tag revise_own::<id>).
// A.notes = {id: [note, text there, text here]} after the last exchange, so a change or a deletion on one side is recognised. Nothing is erased: deleted here = suspended there with the tag revise_deleted, deleted there = under "Deleted" here.
const shortHash = t => { let a = 0xdeadbeef, b = 0x41c6ce57; for (const ch of t) { const c = ch.codePointAt(0); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
const mineSig = m => shortHash(JSON.stringify([m.f, m.b, m.s])), HOMES = { f: '2 Fact Cards', q: '1 Section Questions', p: '3 Image Quiz', l: '4 Lookalikes' };
async function textFromAnki(html, A) {       // pictures are fetched once and made smaller
  const t = document.createElement('template'); t.innerHTML = html;
  for (const img of t.content.querySelectorAll('img')) {
    const file = img.getAttribute('src') || '', own = /^revise-(\w+)\.webp$/.exec(file), n = 'mine/' + (own ? own[1] : 'a' + shortHash(file)); if (!own) A.pics[n] = file;
    if (!await req(db.transaction('media').objectStore('media').get(n))) { const b = await anki('retrieveMediaFile', { filename: file }); if (!b) { img.remove(); continue; } try { const [blob, w, h] = await smallPicture(new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))]), 1400); await save('media', new Map(), n, blob); img.width = w; img.height = h; } catch { img.remove(); continue; } }
    img.removeAttribute('src'); img.dataset.pic = n;
  }
  return clean(t.innerHTML);
}
async function textToAnki(html, A) {
  const t = document.createElement('template'); t.innerHTML = html;
  for (const img of t.content.querySelectorAll('img')) {
    const n = img.dataset.pic || '', file = A.pics[n] || `revise-${n.slice(5)}.webp`; if (!/^mine\/\w+$/.test(n)) { img.remove(); continue; }
    if (!A.pics[n]) { const b = await req(db.transaction('media').objectStore('media').get(n)); if (!b) { img.remove(); continue; } await anki('storeMediaFile', { filename: file, data: base64(new Uint8Array(await b.arrayBuffer())) }); }
    for (const a of [...img.attributes]) img.removeAttribute(a.name); img.setAttribute('src', file);
  }
  return t.innerHTML;
}
const noteSig = n => shortHash(n.fields.Front.value + '\n' + n.fields.Back.value), noteNow = async id => { const n = (await anki('notesInfo', { notes: [id] }))[0]; return { ...n, sig: noteSig(n) }; };
async function ankiTexts(A) {       // -> {ids: Map(id -> Anki card), added: Set(new in Anki), n: how many cards changed}
  A.notes ||= {}; A.pics ||= {}; const there = new Map(), out = { ids: new Map(), added: new Set(), n: 0 }, drop = [], found = await anki('findNotes', { query: `"deck:${TOP}" (tag:mcq_mistake or tag:revise_own::*)` });
  for (let i = 0; i < found.length; i += 100) for (const n of await anki('notesInfo', { notes: found.slice(i, i + 100) })) if (n.cards?.length && n.fields?.Front && n.fields.Back) { const own = n.tags.map(t => /^revise_own::(\w+)$/i.exec(t)?.[1]).find(Boolean); there.set(own || 'ownq' + n.noteId, { ...n, sig: noteSig(n), off: n.tags.includes('revise_deleted') }); }
  const here = [...mine.keys()].filter(g => g.startsWith('own')), decks = new Set(here.length ? await anki('deckNames') : []);
  for (const g of new Set([...there.keys(), ...here, ...Object.keys(A.notes)])) {
    const N = there.get(g), M = mine.get(g), K = A.notes[g], hidden = !M || gone.has(g); if (N) out.ids.set(g, N.cards[0]);
    if (N && hidden) {
      if (N.off) { A.notes[g] = [N.noteId, N.sig, M ? mineSig(M) : '']; continue; }
      if (K) { await anki('addTags', { notes: [N.noteId], tags: 'revise_deleted' }); await anki('suspend', { cards: N.cards }); out.n++; continue; }
      if (M) { await anki('addTags', { notes: [N.noteId], tags: 'revise_deleted' }); await anki('suspend', { cards: N.cards }); continue; }
      const tag = n => n.tags.find(t => t.includes('::') && !/^revise_/.test(t))?.split('::')[0].replaceAll('_', ' '), s = tag(N), deck = (await anki('getDecks', { cards: N.cards })), k = Object.keys(HOMES).find(k => Object.keys(deck)[0]?.startsWith(`${TOP}::${HOMES[k]}`)) || 'f';
      const m = { f: await textFromAnki(N.fields.Front.value, A), b: await textFromAnki(N.fields.Back.value, A), s: s && s !== 'Unsorted' ? s : 'My cards', h: 1, k: isMistake(g) ? 'f' : k }; await save('mine', mine, g, m); A.notes[g] = [N.noteId, N.sig, mineSig(m)]; out.n++;
    } else if (N) {
      if (N.off) { await anki('removeTags', { notes: [N.noteId], tags: 'revise_deleted' }); if (A.snap) delete A.snap[g]; out.added.add(g); }
      const mine_ = mineSig(M); if (!K) { A.notes[g] = [N.noteId, N.sig, mine_]; continue; }
      if (mine_ !== K[2]) { const fields = { Front: await textToAnki(sideOf(M, 'f'), A), Back: await textToAnki(sideOf(M, 'b'), A) }; await anki('updateNoteFields', { note: { id: N.noteId, fields } }); A.notes[g] = [N.noteId, (await noteNow(N.noteId)).sig, mine_]; out.n++; }
      else if (N.sig !== K[1]) { const m = { ...M, f: await textFromAnki(N.fields.Front.value, A), b: await textFromAnki(N.fields.Back.value, A), h: 1 }; await save('mine', mine, g, m); A.notes[g] = [N.noteId, N.sig, mineSig(m)]; out.n++; }
    } else if (M && !hidden) {
      if (K && K[0]) { drop.push(g); A.notes[g] = [0, '', '']; out.n++; continue; }       // deleted in Anki; restoring it here adds it there again
      if (!K && isMistake(g)) continue;       // came from another phone, and is no longer in Anki
      const deck = `${TOP}::${HOMES[M.k || 'f']}::My Cards`; if (!decks.has(deck)) { await anki('createDeck', { deck }); decks.add(deck); const like = await anki('getDeckConfig', { deck: `${TOP}::${HOMES[M.k || 'f']}` }); if (like) await anki('setDeckConfigId', { decks: [deck], configId: like.id }); }
      const id = await anki('addNote', { note: { deckName: deck, modelName: 'Basic', fields: { Front: await textToAnki(sideOf(M, 'f'), A), Back: await textToAnki(sideOf(M, 'b'), A) }, tags: ['revise_own::' + g, M.s.replace(/[^\p{L}\p{N}_&-]+/gu, '_') + '::My_cards'], options: { allowDuplicate: true } } }), n = await noteNow(id);
      A.notes[g] = [id, n.sig, mineSig(M)]; await save('meta', meta, 'anki', A); out.ids.set(g, n.cards[0]); out.added.add(g); if (A.snap) delete A.snap[g]; out.n++;
      const s = states.get(g); if (s?.step === -1) await anki('setDueDate', { cards: [n.cards[0]], days: String(Math.max(0, s.due - dayOf(Date.now()))) });
    } else if (!M && K) delete A.notes[g];
  }
  if (drop.length) await setGone([...gone, ...drop]); if (out.n) allCards(); await save('meta', meta, 'anki', A); return out;
}
// how: 'full' also exchanges with AnkiWeb; 'quick' is the one during and after studying; 'look' only fetches, and never opens Anki
let ankiDirty = false, ankiLater = 0, ankiDown = 0;
function ankiSoon(wait = 15000) {       // something changed here: send it once there is a short pause
  if (!native || !meta.has('anki')) return; ankiDirty = true; clearTimeout(ankiLater); ankiLater = setTimeout(() => { if (Date.now() - ankiDown < 120000 && !document.hidden) return ankiSoon(60000); ankiSync(false, 'quick'); }, wait);
}
// Spacing: the user's own FSRS values live in Anki. They are taken over whenever they changed there, so both sides plan alike; a change made here stays until then.
async function ankiSpacing(A) {
  const c = await anki('getDeckConfig', { deck: `${TOP}::${HOMES.f}` }); if (!isObject(c)) return; const P = c.fsrsParams6, mins = x => Array.isArray(x) ? x.map(n => +(+n).toFixed(2) + 'm').join(' ') : '';
  const got = { weights: Array.isArray(P) && P.length === 21 ? P.map(x => +(+x).toFixed(4)).join(', ') : '', retention: Math.round(c.desiredRetention * 100), steps: mins(c.new?.delays), resteps: mins(c.lapse?.delays), maxIvl: c.rev?.maxIvl }, sig = JSON.stringify(got); if (sig === A.conf) return;
  let n = 0; for (const [k, v] of Object.entries(got)) { const ok = goodSetting(k, v); if (ok !== undefined && ok !== set[k]) { set[k] = ok; n++; } } A.conf = sig; A.confAt = Date.now(); if (n) { applySettings(); studySettings(); }
}
async function ankiSync(asked = false, how = 'full') {
  const A = meta.get('anki'); if (!native || !A || !db) return; if (ankiBusy) { if (how === 'quick') ankiSoon(3000); return; } ankiBusy = true; clearTimeout(ankiLater); const quietly = how !== 'full' && !asked; if (!quietly) showAnki('Exchanging with Anki…'); const began = Date.now(); let changed = false; ankiDirty = false;
  try {
    if (!await findLaptop(A, how !== 'look')) { if (how !== 'look') throw Error(NO_LAPTOP); showAnki(''); return; } if (!quietly) showAnki('Exchanging with Anki…');
    const list = JSON.parse(atob(await anki('retrieveMediaFile', { filename: '_revise-ids.json' }) || 'bnVsbA==')); if (!isObject(list) || list.v !== 1 || !isObject(list.ids) || !isText(list.top) || /["\\]/.test(list.top)) throw Error('The list of cards is missing in Anki.'); TOP = list.top;
    let cloud = how === 'full'; if (cloud) try { await anki('sync'); } catch (e) { if (!e.message.startsWith('Anki:')) throw e; cloud = false; }       // brings what was done in AnkiDroid
    await ankiSpacing(A); const own = await ankiTexts(A); if (own.n) changed = true;
    const kinds = kindsOf(), idOf = new Map([...Object.entries(list.ids).filter(([g]) => kinds.has(g)), ...[...own.ids].filter(([g]) => mine.has(g) && !gone.has(g))]); idOf.forEach((c, g) => { if (own.ids.has(g)) kinds.set(g, mine.get(g).k || 'f'); }); const guidOf = new Map([...idOf].map(([g, c]) => [c, g])), today = dayOf(Date.now()) - dayOf(list.crt * 1000), find = q => anki('findCards', { query: q }), deck = n => `"deck:${TOP}::${n}"`;
    const [facts, rest, quiz] = [await find(`${deck('2 Fact Cards')} -is:suspended`), await find(`"deck:${TOP}" (-is:new or -flag:0)`), await find(`(${deck('1 Section Questions')} or ${deck('3 Image Quiz')} or ${deck('4 Lookalikes')}) is:suspended is:new`)];
    const now = new Map(); for (const [id, c] of await ankiCards([...new Set([...facts, ...rest])].filter(id => guidOf.has(id)))) now.set(guidOf.get(id), c); quiz.forEach(id => { const g = guidOf.get(id); if (g && !now.has(g)) now.set(g, { solved: true }); });
    const snap = A.snap || {}, done = new Set(A.seen || []); log.forEach(x => { if (own.added.has(x[1])) done.add(x[0]); }); const fresh = log.filter(x => !done.has(x[0]) && idOf.has(x[1])), answers = new Map(); fresh.forEach(x => answers.set(x[1], [...(answers.get(x[1]) || []), x]));
    const push = [], pull = []; for (const g of new Set([...now.keys(), ...states.keys(), ...Object.keys(snap)])) {
      if (!idOf.has(g) || gone.has(g)) continue; const [a0 = '', r0 = ''] = snap[g] || [], c = now.get(g), a = c && !(c.scheduling?.type === 'new' && c.scheduling.queue === 'suspended' && kinds.get(g) === 'f' && !c.flags) ? ankiSig(c) : '', r = reviseSig(states.get(g)), theirs = a !== a0, ours = r !== r0 || answers.has(g);
      if (ours && (!theirs || answers.has(g) || own.added.has(g) || (states.get(g)?.m || 0) >= (c?.modifiedAt ? Date.parse(c.modifiedAt) : 0))) push.push(g); else if (theirs) pull.push(g);
    }
    const was = new Map([...push, ...pull].map(g => [g, states.get(g)])), sentAnswers = answers.size;
    // Revise -> Anki
    const on = [], off = [], reset = [], flags = {}, move = { p: [], l: [] }, plan = new Map(), stop = [];
    for (const g of push) {
      const s = states.get(g) || {}, id = idOf.get(g), k = kinds.get(g), c = now.get(g), isNew = !c || c.solved || c.scheduling.type === 'new', offNow = c ? c.solved || c.scheduling.queue === 'suspended' : k === 'f', want = inReviews(s);
      if (k !== 'q' && k !== 'f' && want && !(c?.deck?.name || '').startsWith(`${TOP}::2 `)) move[k].push(id);
      if (k === 'q' || (!want && k !== 'f')) { if (isNew && !!s.done !== offNow) (s.done ? off : on).push(id); }
      else if (!want) { if (!offNow) off.push(id); }
      else { if (offNow) on.push(id); if (!isNew && s.s === undefined) reset.push(id); if (s.susp) stop.push(id); else if (!answers.has(g) && s.step === -1 && !isNew && today + s.due - dayOf(Date.now()) !== c.scheduling.due.day) { const d = String(Math.max(0, s.due - dayOf(Date.now()))); plan.set(d, [...(plan.get(d) || []), id]); } }
      const f = s.flag || 0; if (f !== (c?.flags || 0) && !(c?.flags > 4 && !f)) (flags[f] ||= []).push(id);
    }
    if (on.length) await anki('unsuspend', { cards: on }); for (const k of ['p', 'l']) if (move[k].length) await anki('changeDeck', { cards: move[k], deck: wrongDeck(k) }); if (reset.length) await anki('forgetCards', { cards: reset });
    const inOrder = fresh.filter(x => push.includes(x[1])), accepted = new Map(Object.entries(A.owed || {})); for (let i = 0; i < inOrder.length; i += 50) { const part = inOrder.slice(i, i + 50), r = await anki('answerCards', { answers: part.map(x => ({ cardId: idOf.get(x[1]), ease: x[2] })) }); part.forEach((x, j) => { if (r[j]) { done.add(x[0]); accepted.set(x[1], (accepted.get(x[1]) || 0) + 1); } }); A.seen = [...done]; A.owed = Object.fromEntries(accepted); await save('meta', meta, 'anki', A); }       // saved after every piece, so an answer is never given or counted twice, even if the phone closes the app now
    for (const [d, ids] of plan) await anki('setDueDate', { cards: ids, days: d }); for (const [f, ids] of Object.entries(flags)) for (const id of ids) await anki('setSpecificValueOfCard', { card: id, keys: ['flags'], newValues: [+f] }); const end = [...off, ...stop]; if (end.length) await anki('suspend', { cards: end });
    // Anki -> Revise: what changed there, and Anki's plan for what was just answered
    const after = await ankiCards([...new Set([...push, ...pull])].filter(g => now.get(g)?.scheduling || push.includes(g)).map(g => idOf.get(g))), back = new Set([...pull, ...answers.keys()].filter(g => idOf.has(g) && !gone.has(g))), seen = {}; const ask2 = [...back].filter(g => after.get(idOf.get(g))?.scheduling.type !== 'new').map(g => idOf.get(g)); for (let i = 0; i < ask2.length; i += 200) Object.assign(seen, await anki('getReviewsOfCards', { cards: ask2.slice(i, i + 200) }));
    const next = { ...snap }, put = [];
    for (const g of new Set([...push, ...pull])) {
      const rows = (seen[idOf.get(g)] || []).filter(r => r.ease > 0 && r.type < 3 && !done.has(r.id)).sort((x, y) => x.id - y.id); if (accepted.has(g) && seen[idOf.get(g)]) { rows.splice(-accepted.get(g)).forEach(r => done.add(r.id)); accepted.delete(g); }       // the newest ones are those just given; the clocks of the two devices may differ
      if (states.get(g) !== was.get(g)) { ankiDirty = true; continue; }       // studied on meanwhile: the newer state goes with the next exchange
      const c = after.get(idOf.get(g)), k = kinds.get(g); if (back.has(g)) { const st = c ? fromAnki(c, k, seen[idOf.get(g)] || [], today, states.get(g)) : now.get(g)?.solved ? { done: states.get(g)?.done || Date.now() } : {}; put.push(setState(g, Object.keys(st).length ? st : undefined, true)); changed = true;
        for (const r of rows) { done.add(r.id); const e = [r.id, g, r.ease, r.type === 1 ? 1 : 0, Math.min(60000, r.time), Math.max(0, r.lastIvl)]; if (!log.some(x => x[0] === r.id)) { log.push(e); put.push(save('log', new Map(), r.id, e)); } } }
      const a = c ? (c.scheduling.type === 'new' && c.scheduling.queue === 'suspended' ? (k === 'f' ? (c.flags ? ankiSig(c) : '') : c.flags ? ankiSig(c) : 'solved') : k !== 'f' && c.scheduling.type === 'new' && !c.flags && !c.deck.name.startsWith(`${TOP}::2 `) ? '' : ankiSig(c)) : now.get(g)?.solved ? 'solved' : '', r = reviseSig(states.get(g)); if (a || r) next[g] = [a, r]; else delete next[g];
    }
    log.sort((x, y) => x[0] - y[0]); await Promise.all(put); if (cloud && (push.length || own.n || !A.at)) await anki('sync').catch(() => {}); ankiDown = 0;
    Object.assign(A, { snap: next, seen: [...done], owed: Object.fromEntries(accepted), at: Date.now(), sent: push.length, got: pull.length }); if (push.length + pull.length + own.n) A.hist = [[Date.now(), push.length, pull.length, own.n, fresh.length], ...(A.hist || [])].slice(0, 12); await save('meta', meta, 'anki', A); showAnki(''); if (asked) toast(`Anki: ${plural(push.length, 'card')} sent, ${plural(pull.length, 'card')} received${own.n ? `, ${plural(own.n, 'new or changed card')}` : ''}${cloud || how !== 'full' ? '' : '. Anki could not sync with your account.'}`);
  } catch (e) { ankiDown = Date.now(); ankiDirty ||= how !== 'look'; showAnki(quietly && e.message === NO_LAPTOP ? '' : e.message); if (asked) toast(e.message); } finally { ankiBusy = false; if (ankiDirty && !document.hidden) ankiSoon(ankiDown ? 120000 : 15000); }
  if (route().page === 'anki' && !document.activeElement?.matches('input')) { const y = scrollY; render(); scrollTo(0, y); }
  if (changed && !STUDY.includes(route().page) && !['new', 'edit', 'find', 'set', 'pic', 'del'].includes(route().page)) { const y = scrollY; render(); scrollTo(0, y); }
}
const ankiLine = () => { const A = meta.get('anki'); return !native || !A ? '' : `<span class="anki-line sync-line" role="status">${ankiNote ? esc(ankiNote) : A.at ? `Anki: exchanged ${ago(A.at)}` : 'Anki: not exchanged yet'}</span>`; };
function showAnki(note) { ankiNote = note; document.querySelectorAll('.anki-line').forEach(x => { x.outerHTML = ankiLine(); }); }
// what the user types -> full address; only the own network or Tailscale
function laptopAddress(t) {
  t = t.trim().replace(/\/+$/, ''); const far = /^(?:https:\/\/)?([\w-]+(?:\.[\w-]+)*\.ts\.net)(?::\d+)?$/i.exec(t); if (far) return `https://${far[1].toLowerCase()}:8444`;
  const m = /^(?:http:\/\/)?(\d{1,3}(?:\.\d{1,3}){3})(:\d{2,5})?$/.exec(t); return m && m[1].split('.').every(n => +n < 256) && /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(m[1]) ? `http://${m[1]}${m[2] || ':8765'}` : null;
}
const BAD_ADDRESS = 'The address looks like laptop.name.ts.net or 192.168.1.20.', ankiField = v => `<label class="field">Address of your laptop<input type="text" id="k-a" value="${esc(v)}" placeholder="laptop.name.ts.net" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false"></label>`, bare = a => (a || '').replace(/^https?:\/\/|:(8765|8444)$/g, '');
function ankiWaiting(A) { const done = new Set(A.seen || []), from = A.at || 0; return new Set([...log.filter(x => x[0] > from && !done.has(x[0])).map(x => x[1]), ...[...states].filter(([, s]) => (s.m || 0) > from).map(x => x[0])]).size; }
function ankiPage() {
  const A = meta.get('anki'); if (!native) return up('#/set', 'Settings') + title('Anki on my laptop', 'This works only in the Android app.');
  const head = up('#/set', 'Settings') + title('Anki on my laptop', 'Exchanges progress and cards with Anki, which syncs with AnkiWeb and AnkiDroid.');
  if (!A) return head + ankiField(bare(localStorage.updateFrom).replace(/:\d+$/, '')) + '<label class="field">Key<input type="password" id="k-k" autocomplete="off"></label><button class="wide go" data-do="ankiOn">Connect</button><p class="soft">You get both from the laptop.</p>';
  const n = ankiWaiting(A), when = t => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), line = ([t, sent, got, cards, ans]) => `<div class="set"><span>${when(t)}</span><small>${[ans && plural(ans, 'answer') + ' sent', sent && plural(sent, 'card') + ' to Anki', got && plural(got, 'card') + ' from Anki', cards && plural(cards, 'new or changed card')].filter(Boolean).join(' · ')}</small></div>`;
  return head + `<section class="step"><h2>${A.way ? `Connected through ${A.way}` : 'Connected'}</h2><p>${ankiLine()}</p><p>${n ? `${plural(n, 'card')} waiting to be sent.` : 'Everything is in Anki.'}</p><button class="wide go" data-do="ankiNow">Exchange now</button></section>
    ${A.hist?.length ? `<h2>Last exchanges</h2><div class="list sets">${A.hist.slice(0, 6).map(line).join('')}</div>` : ''}
    <h2>How it works</h2><p>Revise sends your answers in the short pauses while you study and when you leave it, and fetches what you did in Anki when you open it. Through Tailscale it works from anywhere, and the laptop opens Anki by itself. Without Tailscale both must be in the same network and Anki open.</p><p>Anki plans the next dates, so they can differ a little from what the button said.</p>
    <h2>Address</h2>${ankiField(bare(A.address))}<button class="wide" data-do="ankiMove">Use this address</button><button class="wide" data-do="ankiOff">Disconnect</button>`;
}
Object.assign(ACTIONS, {
  ankiNow: () => ankiSync(true),
  async ankiOn(b) {
    const address = laptopAddress(document.getElementById('k-a').value), k = document.getElementById('k-k').value.trim(); if (!address) return toast(BAD_ADDRESS); if (!k) return toast('Please write the key.');
    const A = { address, key: k }; b.disabled = true; meta.set('anki', A); try { await findLaptop(A, true); await save('meta', meta, 'anki', A); render(); await ankiSync(true); render(); } catch (e) { meta.delete('anki'); ankiNote = ''; b.disabled = false; toast(e.message); }
  },
  async ankiMove() { const address = laptopAddress(document.getElementById('k-a').value); if (!address) return toast(BAD_ADDRESS); await save('meta', meta, 'anki', { ...meta.get('anki'), address, lan: [] }); await ankiSync(true); render(); },
  async ankiOff() { if (!confirm('Disconnect from Anki? Nothing is deleted on either side.')) return; clearTimeout(ankiLater); await save('meta', meta, 'anki'); ankiNote = ''; render(); },
});
if (native) {
  document.addEventListener('visibilitychange', () => { const A = meta.get('anki'); if (!A) return; if (document.hidden) { if (ankiDirty) ankiSync(false, 'quick'); } else if (Date.now() - (A.at || 0) > 600000) ankiSync(); else if (Date.now() - (A.at || 0) > 60000) ankiSync(false, 'look'); });
  setInterval(() => { const A = meta.get('anki'); if (A && !document.hidden && !STUDY.includes(route().page) && Date.now() - Math.max(A.at || 0, ankiDown) > 180000) ankiSync(false, 'look'); }, 60000);       // what is done in Anki meanwhile
}

// one button on Today for everything that is connected; without a connection it leads to the page that explains it
const ICON_SYNC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.500-4L3.500 9.500M3.500 4.500v5h5M4 13a8 8 0 0 0 14.500 4l2-2.500M20.500 19.500v-5h-5"/></svg>';
let syncingAll = false; const syncButton = () => link || native && meta.has('anki') ? `<button class="sync-btn ${syncingAll ? 'on' : ''}" data-do="syncAll" ${syncingAll ? 'disabled' : ''}>${ICON_SYNC}<span>${syncingAll ? 'Syncing…' : 'Sync now'}</span></button>` : packs.size ? `<a class="btn sync-btn" href="#/sync">${ICON_SYNC}<span>Set up sync</span></a>` : '';
const showSyncButton = () => { const b = $app.querySelector('button.sync-btn'); if (b) b.outerHTML = syncButton(); };
ACTIONS.syncAll = async () => {
  if (syncingAll) return; syncingAll = true; showSyncButton(); const both = link && native && meta.has('anki'); let bad = '';
  try { if (link) { await sync(true); bad = syncNote; } if (native && meta.has('anki')) { await ankiSync(true); if (both && meta.get('dirty')) await sync(true); } else if (!bad) toast('Synced'); } finally { syncingAll = false; }       // other devices first, so Anki gets their answers too
  if (route().page === '') { const y = scrollY; render(); scrollTo(0, y); } else showSyncButton();
};

// Android's back button: close a menu, else go up one page; 0 = leave the app
function phoneBack() {
  const d = document.querySelector('dialog[open]'), up_ = $app.querySelector('[data-back], a.btn.plain[href^="#/"]'); if (d) { d.close(); return 1; } if (up_) { up_.click(); return 1; } if (route().page) { location.hash = '#/'; return 1; } return 0;
}
// Android widget: the app keeps the numbers of the last visit
const nativeWidget = () => native.widget(JSON.stringify({ ...widgetData(), cards: widgetCards(), ask: askCards() }));
let widgetLater; function phoneWidget() { clearTimeout(widgetLater); widgetLater = setTimeout(() => { if (db) nativeWidget(); }, 400); }
if (native) { window.addEventListener('hashchange', phoneWidget); document.addEventListener('visibilitychange', () => { if (document.hidden && db) nativeWidget(); }); }

openDb().then(() => { if (meta.has('font:own')) useFont(meta.get('font:own')).catch(() => {}); if (!meta.has('setV')) save('meta', meta, 'setV', nowSet()); render(); opened_(); sync(); weekly(); if (native) { nativeAnswers().finally(phoneWidget); ankiSync(); updateCheck(); } }, e => { $app.textContent = 'This browser does not let the app store cards. Private browsing may be on. ' + e; }).finally(splashOff);
// the logo stays at least a second, then fades into the page
function splashOff() { const s = document.getElementById('splash'); setTimeout(() => { s.classList.add('out'); setTimeout(() => s.remove(), 500); }, Math.max(350, 1000 - performance.now())); }
if ('serviceWorker' in navigator && navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { updated = true; });
if ('serviceWorker' in navigator && !native) navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
