'use strict';
// ---------- starting a part again: a subject, chapter, picture quiz, lookalikes or own cards ----------
function resetParts(p) {       // like partsOf, and the user's own cards of this subject that live in no deck
  const own = [...mine].filter(([g, m]) => g.startsWith('own') && m.s === p.subject && (!m.k || m.k === 'f') && cards.has(g)).map(x => x[0]); return { ...partsOf(p), ...(own.length ? { 'Own cards': [['My own cards and wrong MCQs', own]] } : {}) };
}
const hasProgress = s => !!s && (s.on !== undefined || s.done !== undefined);
function resetPage(p, only) {
  if (!p) return settingsPage('data'); const last = meta.get('lastReset'), lines = Object.entries(resetParts(p)).map(([h, list]) => [h, list.map(([n, x], i) => [n, i, x.filter(g => hasProgress(states.get(g))).length, x.filter(g => inReviews(states.get(g))).length]).filter(x => x[2])]).filter(x => x[1].length);
  return up('#/s/' + key(p.subject), p.subject) + title(`Start again: ${esc(p.subject)}`, 'Tick what you want to do again. Those cards count as never solved. The cards themselves, your flags, edits and statistics stay.') +
    (lines.length ? `<button class="wide" data-do="resetAll">Tick all of ${esc(p.subject)}</button>` + lines.map(([h, list]) => `<h2>${h}</h2><div class="list">${list.map(([n, i, all, rev]) => `<label class="pick-card"><input type="checkbox" data-part="${h}:${i}" ${h === 'Chapters' && String(i) === only ? 'checked' : ''}><span>${esc(n)}<small>${plural(all, 'card')} with progress${rev ? `, ${rev} in your daily reviews` : ''}</small></span></label>`).join('')}</div>`).join('') +
      `<div class="list sets" style="margin-top:1.5rem"><div class="set t-on"><label for="r-keep">Keep my daily reviews</label><input type="checkbox" role="switch" id="r-keep" aria-describedby="r-help"><small id="r-help">On: only solved questions are reset. Cards you marked as missed keep their dates.</small></div></div><button class="wide go" data-do="resetPart">Reset the ticked parts</button>` : '<p class="note">There is no progress in this subject yet.</p>') +
    (last ? `<h2>Changed your mind?</h2><button class="wide" data-do="resetBack">Undo the last reset: ${esc(last.name)}, ${plural(last.old.length, 'card')}</button>` : '');
}
async function setMany(list) {       // many cards at once: [[id, state or undefined]]
  const t = Date.now(), stamp = link || meta.has('anki'), tr = db.transaction('states', 'readwrite'), at = tr.objectStore('states'), done = finished(tr);
  for (let [g, v] of list) { if (stamp) v = { ...v, m: t }; if (v && Object.keys(v).length) { states.set(g, v); at.put(v, g); } else { states.delete(g); at.delete(g); } } await done; if (link) touched(); ankiSoon(); past.length = 0; session = null;
}
Object.assign(ACTIONS, {
  resetAll() { const all = [...$app.querySelectorAll('[data-part]')], on = all.some(x => !x.checked); all.forEach(x => { x.checked = on; }); },
  async resetPart() {
    const p = route().p, parts = resetParts(p), ticked = [...$app.querySelectorAll('[data-part]:checked')].map(x => { const i = x.dataset.part.lastIndexOf(':'); return parts[x.dataset.part.slice(0, i)][+x.dataset.part.slice(i + 1)]; }), keep = document.getElementById('r-keep').checked;
    if (!ticked.length) return toast('Tick something first.'); const list = [...new Set(ticked.flatMap(x => x[1]))].filter(g => hasProgress(states.get(g)) && !(keep && inReviews(states.get(g)))); if (!list.length) return toast('There is nothing to reset in these parts.');
    const rev = list.filter(g => inReviews(states.get(g))).length; if (!confirm(`Reset ${plural(list.length, 'card')}${rev ? `, including ${rev} in your daily reviews` : ''}? You can undo this on the same page until the next reset.`)) return;
    const these = new Set(list), A = meta.get('anki'); await save('meta', meta, 'lastReset', { at: Date.now(), name: ticked.length === 1 ? ticked[0][0] : p.subject, old: list.map(g => [g, states.get(g)]) });
    if (A) { A.seen = [...new Set([...(A.seen || []), ...log.filter(x => these.has(x[1])).map(x => x[0])])]; await save('meta', meta, 'anki', A); }       // answers not sent yet must not reach Anki after the reset
    await setMany(list.map(g => { const s = flagOnly(states.get(g)); return [g, parts['Own cards']?.[0][1].includes(g) ? { ...s, on: Date.now() } : s]; })); render(); scrollTo(0, 0); toast(`${plural(list.length, 'card')} reset`);
  },
  async resetBack() { const last = meta.get('lastReset'); if (!last) return; await setMany(last.old); await save('meta', meta, 'lastReset'); render(); toast(`${plural(last.old.length, 'card')} back as before`); },
  async unsolve(b) { const y = scrollY; await cardAction('unsolve', b.dataset.g, 0); scrollTo(0, y); },
});

// ---------- sounds ----------
// One sound for each moment: built in (made here from simple tones), the user's own file, or none. Own files stay on this device ('snd:<moment>' in the meta store).
const MOMENTS = { open: ['App opened', 'Once when you open Revise, or come back after 10 minutes. It ends when you start studying'], start: ['Start', 'When you begin solving or reviewing'], show: ['Answer shown', 'When you turn a card over'], right: ['Right', 'Good, Easy, Hard, Knew it, or nothing missed'], wrong: ['Wrong', 'Again, Did not know, or a fact you missed'], finish: ['Finished', 'When a chapter or your reviews are done'], music: ['Background music', 'Plays again and again while you study'] };
const TONES = { open: [[392, 0, .16], [523, .14, .16], [659, .28, .16], [784, .42, .5]], start: [[523, 0, .12], [659, .1, .12], [784, .2, .22]], show: [[440, 0, .07]], right: [[660, 0, .1], [880, .09, .2]], wrong: [[300, 0, .14], [220, .13, .24]], finish: [[523, 0, .14], [659, .12, .14], [784, .24, .14], [1047, .36, .45]] };
const sound = k => meta.get('snd:' + k) || (k === 'show' || k === 'music' || k === 'open' ? 'off' : 'built');       // 'built', 'off' or {name, blob}
let ac, effect, music, tune, leftAt = 0, studying = false, atEnd = false, missedNow = false;
function audio() { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ac ||= new C(); if (ac.state === 'suspended') ac.resume().catch(() => {}); return ac; }
function playFile(blob, volume, loop) {       // -> {stop, pause, go}
  const url = URL.createObjectURL(blob), a = new Audio(url), c = audio(), gain = c?.createGain(); a.loop = loop; if (c) { gain.gain.value = volume / 100; c.createMediaElementSource(a).connect(gain).connect(c.destination); }
  let over = false; const stop = () => { if (over) return; over = true; a.pause(); gain?.disconnect(); URL.revokeObjectURL(url); }; a.onended = stop; a.play().catch(() => {});
  return { stop, pause: () => a.pause(), go: () => { if (!over) a.play().catch(() => {}); }, loud: v => { if (gain) gain.gain.value = v / 100; }, el: a };
}
function cue(k, always) {
  if (!set.sound && !always || document.hidden) return; const s = sound(k); if (s === 'off') return; effect?.stop(); effect = null;
  if (s !== 'built') { effect = playFile(s.blob, set.soundVol, false); return; } const c = audio(); if (!c) return; const out = c.createGain(), t = c.currentTime + .02; out.gain.value = set.soundVol / 100 * .35; out.connect(c.destination);
  for (const [f, at, len] of TONES[k] || []) { const o = c.createOscillator(), g = c.createGain(); o.type = k === 'wrong' ? 'triangle' : 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t + at); g.gain.linearRampToValueAtTime(1, t + at + .015); g.gain.exponentialRampToValueAtTime(.001, t + at + len + .12); o.connect(g).connect(out); o.start(t + at); o.stop(t + at + len + .15); }
  effect = { stop: () => out.disconnect() };
}
// Radio: the user's own files as stations ('radio:<number>' in the meta store). A station goes on while nobody listens, like a real one.
const stations = () => [...meta.keys()].filter(k => k.startsWith('radio:')).sort((a, b) => a.slice(6) - b.slice(6)), onAir = () => { const k = meta.get('station'); return k === 'off' ? null : meta.has(k) ? k : stations()[0] || null; };
function musicOn() {
  const radio = set.radio && stations().length, k = radio && onAir(), s = radio ? k && meta.get(k) : sound('music'); if (!set.sound || music || !s || typeof s !== 'object' || document.hidden) return; music = playFile(s.blob, set.musicVol, true);
  if (radio) { const a = music.el, tune_ = () => { if (Number.isFinite(a.duration) && a.duration > 0) a.currentTime = Date.now() / 1000 % a.duration; }; a.readyState ? tune_() : a.addEventListener('loadedmetadata', tune_, { once: true }); }
}
const radioName = k => k ? meta.get(k).name.replace(/\.\w+$/, '') : 'Radio off';
// ---------- themes with effects: Street Missions and Beyond the Wall ----------
const cash = () => 10 * (log.filter(x => x[2] > 1).length + [...states.values()].filter(s => s.done && !inReviews(s)).length), wanted = () => Math.min(5, answersOn(dayOf(Date.now())).slice(0, 10).filter(x => x[2] === 1).length);
const counter = () => { const n = cash() / 10; return theme === 'titan' ? `<p class="cash num">${plural(n, 'titan')} defeated</p>` : `<p class="cash num" aria-label="Cash: ${n * 10} dollars">$${String(n * 10).padStart(8, '0')}</p>`; };
const walls = n => { const up_ = n < 2 ? 3 : n < 4 ? 2 : n < 5 ? 1 : 0; return `<span class="walls" role="img" aria-label="Walls standing: ${up_} of 3">${[0, 1, 2].map(i => `<i class="${i < 3 - up_ ? 'down' : ''}"></i>`).join('')}</span>`; };       // the outer wall falls first
function hud() {       // above the card: wanted stars and the radio
  const n = wanted(), stars = theme === 'titan' ? fx('Stars') ? walls(n) : '' : fx('Stars') ? `<span class="wanted" role="img" aria-label="Wanted level ${n} of 5">${'★'.repeat(5).split('').map((x, i) => `<i class="${i < n ? 'on' : ''}">${x}</i>`).join('')}</span>` : '', radio = set.sound && set.radio && stations().length ? `<button class="station" data-do="station" aria-label="Radio: ${esc(radioName(onAir()))}. Next station">♪ ${esc(radioName(onAir()))}</button>` : '';
  return stars || radio ? `<div class="hud">${radio}${stars}</div>` : '';
}
function flash(text, cls, ms) { if (!moving()) return; document.querySelector('.flash')?.remove(); const d = document.createElement('div'); d.className = 'flash ' + cls; d.setAttribute('aria-hidden', 'true'); d.innerHTML = `<b>${text}</b>`; document.body.append(d); setTimeout(() => d.remove(), ms); }
function effect_(knew) { const x = fx(knew ? 'Plus' : 'Wasted'); if (x) flash(knew ? x.plus : x.wasted, knew ? 'plus' : 'wasted', knew ? 900 : 850); }
function musicOff() { music?.stop(); music = null; }
// Music for opening the app. A browser allows sound only after the first touch; the Android app plays at once.
async function opened_() {
  if (!set.sound || sound('open') === 'off' || studying) return; const c = audio(); if (!c) return; for (let i = 0; i < 6 && c.state !== 'running'; i++) await new Promise(r => setTimeout(r, 60));
  const go_ = () => { const s = sound('open'); if (!set.sound || s === 'off' || studying || tune || document.hidden) return; if (s === 'built') cue('open'); else { tune = playFile(s.blob, set.musicVol, false); tune.el.addEventListener('ended', () => { tune = null; }); } };
  if (c.state === 'running') return go_(); const first = () => { removeEventListener('pointerup', first); removeEventListener('keydown', first); setTimeout(go_, 60); }; addEventListener('pointerup', first); addEventListener('keydown', first);
}
function tuneOff() { tune?.stop(); tune = null; }
function soundPage(study) {       // after every drawn page
  if (study) tuneOff();
  const end = study && !!$app.querySelector('.closed.end'); if (study && !studying && !end) { cue('start'); if (fx('Quote')) flash(fx('Quote').quote, 'quote', 2200); } if (end && !atEnd) { const wait = effect ? 350 : 0; setTimeout(() => cue('finish'), wait); }
  study && !end ? musicOn() : musicOff(); studying = study; atEnd = end;
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { leftAt = Date.now(); music?.pause(); effect?.stop(); tuneOff(); } else if (leftAt && Date.now() - leftAt > 600000 && !studying) opened_(); else if (music) { audio(); music.go(); } });
for (const e of ['pointerup', 'touchend', 'keydown']) addEventListener(e, () => { if (set.sound) audio(); }, { passive: true, capture: true });       // phones allow sound only after a touch
const soundsOn = () => { if (!set.sound) { set.sound = true; applySettings(); studySettings(); } };
function pickAudio(most, many) {       // -> [{name, blob}], only files this device can play
  return new Promise(done => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'audio/*'; i.multiple = many; i.hidden = true; document.body.append(i); i.addEventListener('cancel', () => { i.remove(); done([]); });
    i.addEventListener('change', async () => {
      const out = []; i.remove(); for (const f of i.files) {
        if (f.size > most * 1e6) { toast(`${f.name} is too big. The limit is ${most} MB.`); continue; }
        const blob = new Blob([await f.arrayBuffer()], { type: f.type }), url = URL.createObjectURL(blob), a = new Audio(), fine = await new Promise(r => { a.oncanplay = () => r(true); a.onerror = () => r(false); setTimeout(() => r(false), 8000); a.src = url; a.load(); }); URL.revokeObjectURL(url);
        fine ? out.push({ name: f.name.slice(0, 80), blob }) : toast(`${f.name} cannot be played here. Try an MP3.`);
      } done(out);
    });
    i.click();
  });
}
const radioList = () => `<h2>Radio stations</h2><p class="soft">Each file is one station, for example a long mix. While you study, the radio button above the card goes to the next one. A station goes on while you are away.</p>${stations().length ? `<div class="list sets">${stations().map(k => `<div class="set"><span>${esc(radioName(k))}</span><button data-do="radioDrop" data-k="${k}" aria-label="Remove ${esc(radioName(k))}">Remove</button></div>`).join('')}</div>` : ''}<button class="wide" data-do="radioAdd">Add stations</button>`;
const soundList = () => `<h2>Your sounds</h2><p class="soft">Choose a file for any moment. MP3, M4A (AAC), WAV and FLAC work everywhere. Files stay on this device and are not in the backup.</p><div class="list sets">${Object.entries(MOMENTS).map(([k, [n, text]]) => { const s = sound(k), own = typeof s === 'object', b = (what, t) => `<button data-do="snd${what}" data-k="${k}" aria-label="${t}: ${n}">${t}</button>`;
  return `<div class="set snd"><span><b>${n}</b><small>${text}</small><small class="now">${own ? esc(s.name) : s === 'built' ? 'Built-in sound' : 'No sound'}</small></span><span class="snd-btn">${s === 'off' ? '' : b('Play', 'Play')}${b('File', own ? 'Change' : 'Choose file')}${own || s === 'off' && k !== 'music' ? b('Built', k === 'music' ? 'Remove' : 'Built-in') : ''}${s === 'off' || k === 'music' ? '' : b('Off', 'None')}</span></div>`; }).join('')}</div><p class="soft">On an iPhone the silent switch can mute these sounds.</p>${radioList()}`;
Object.assign(ACTIONS, {
  sndPlay(b) { const k = b.dataset.k, was = effect; if (b.textContent === 'Stop') { was?.stop(); effect = null; b.textContent = 'Play'; return; } tuneOff(); if (k === 'music') { was?.stop(); effect = playFile(sound(k).blob, set.musicVol, false); } else cue(k, true); if (typeof sound(k) === 'object') { b.textContent = 'Stop'; effect.el.addEventListener('ended', () => { b.textContent = 'Play'; }); } },
  async sndOff(b) { effect?.stop(); await save('meta', meta, 'snd:' + b.dataset.k, 'off'); keepPlace(); }, async sndBuilt(b) { effect?.stop(); await save('meta', meta, 'snd:' + b.dataset.k); keepPlace(); },
  async sndFile(b) {
    const k = b.dataset.k, [f] = await pickAudio(k === 'music' || k === 'open' ? 60 : 15, false); if (!f) return;
    effect?.stop(); await save('meta', meta, 'snd:' + k, f); soundsOn(); keepPlace(); toast(`${MOMENTS[k][0]}: ${f.name}`);
  },
  async radioAdd() { const list = await pickAudio(60, true); if (!list.length) return; let n = Math.max(0, ...stations().map(k => +k.slice(6))); for (const f of list) await save('meta', meta, 'radio:' + ++n, f); soundsOn(); keepPlace(); toast(`${plural(list.length, 'station')} added`); },
  async radioDrop(b) { if (!confirm(`Remove the station ${radioName(b.dataset.k)}?`)) return; await save('meta', meta, b.dataset.k); keepPlace(); },
  async station() { const all = [...stations(), 'off'], k = all[(all.indexOf(onAir() || 'off') + 1) % all.length]; await save('meta', meta, 'station', k); musicOff(); musicOn(); const h = $app.querySelector('.hud'); if (h) h.outerHTML = hud(); flash(esc(radioName(onAir())), 'tuned', 1300); },
});
function keepPlace() { const y = scrollY; render(); scrollTo(0, y); }
$app.addEventListener('input', e => { const k = e.target.dataset?.set; if (k === 'musicVol') { music?.loud(+e.target.value); tune?.loud(+e.target.value); if (effect?.loud) effect.loud(+e.target.value); } });
$app.addEventListener('change', e => { const k = e.target.dataset?.set; if (k === 'sound' && set.sound || k === 'soundVol') cue('right', true); });

// ---------- the user's own font, for the whole app ('font:own' in the meta store) ----------
async function useFont(f) { const face = await new FontFace('ReviseOwn', await f.blob.arrayBuffer()).load(); for (const x of [...document.fonts]) if (x.family === 'ReviseOwn') document.fonts.delete(x); document.fonts.add(face); }
const iconBox = () => `<h2>App icon</h2><div class="icons" role="radiogroup" aria-label="App icon">${Object.entries(ICON_NAMES).map(([k, n]) => `<button role="radio" aria-checked="${k === appIcon()}" data-do="appIcon" data-k="${k}"><img src="${iconFile(k)}" alt="">${n}</button>`).join('')}</div><p class="soft">${!native ? 'The browser tab and the opening logo change at once. An icon that is already on a home screen stays as it is. <b>On an iPhone or iPad, removing it also deletes your cards and progress there.</b> Choose the icon before you add Revise to the home screen, or save a backup first.' : native.icon ? 'It changes a moment after you leave the app. If Revise disappears from your home screen, drag it there again from the list of all apps.' : 'The icon on the home screen changes after the next app update.'}</p>`;
ACTIONS.appIcon = b => { localStorage.icon = b.dataset.k; showIcon(); native?.icon?.(b.dataset.k); $app.querySelectorAll('.icons button').forEach(x => x.setAttribute('aria-checked', x === b)); };
const fontBox = () => { const f = meta.get('font:own'); return `<h2>My own font</h2><p class="soft">${f ? `Loaded: <b>${esc(f.name)}</b>` : 'Load a TTF, OTF or WOFF2 file, for example one you downloaded.'} The file stays on this device.</p><button class="wide" data-do="fontFile">${f ? 'Choose another font file' : 'Choose a font file'}</button>${f ? '<button class="wide" data-do="fontDrop">Remove my font</button>' : ''}`; };
function setFace(v) { set.face = v; applySettings(); studySettings(); keepPlace(); }
Object.assign(ACTIONS, {
  fontFile() {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.ttf,.otf,.woff,.woff2'; i.hidden = true; document.body.append(i); i.addEventListener('cancel', () => i.remove());
    i.addEventListener('change', async () => {
      const f = i.files[0]; i.remove(); if (!f) return; if (f.size > 10e6) return toast('This file is too big. The limit is 10 MB.');
      const own = { name: f.name.slice(0, 80), blob: new Blob([await f.arrayBuffer()]) }; try { await useFont(own); } catch { return toast('This is not a font that works here. Try a TTF or OTF file.'); }
      await save('meta', meta, 'font:own', own); setFace('own'); toast(`Font: ${f.name}`);
    });
    i.click();
  },
  async fontDrop() { await save('meta', meta, 'font:own'); setFace('theme'); },
});

// ---------- feedback: an issue in the public project, or a file to send by any messenger; nothing leaves the device by itself ----------
const ISSUES = 'https://github.com/DrTakotsubo/revise/issues/new';
const feedbackPage = () => up('#/set', 'Settings') + title('Feedback', 'Found a bug, or have an idea? Write it here.') + `<label class="field">What is it?<select id="b-k"><option>Bug</option><option>Idea</option></select></label>
  <label class="field">What happened, or what should change?<textarea id="b-t" rows="6" maxlength="1500" placeholder="What did you do, what did you see, what did you expect?"></textarea></label>
  <button class="wide go" data-do="feedback" data-k="share">Send by message or mail</button><button class="wide" data-do="feedback" data-k="github">Post on GitHub</button>
  <p class="soft"><b>Message:</b> makes a small text file that you send to the person you got Revise from. <b>GitHub:</b> needs a free account, and everyone can read it, so leave out names.</p><p class="soft">Added to your text: version, theme, screen size and browser. No cards and no progress.</p>`;
ACTIONS.feedback = async b => {
  const el = id => document.getElementById(id), words = el('b-t').value.trim(), kind = el('b-k').value; if (!words) return toast('Please write a few words first.');
  const text = `${words}\n\n---\n${native ? 'Android app 1.' + native.version() : 'Web app ' + ((await caches.keys())[0] || '')}, theme ${theme}, ${innerWidth}x${innerHeight}\n${navigator.userAgent}`;
  if (b.dataset.k === 'share') { if (await giveFile(new File([`${kind}: ${text}`], 'revise-feedback.txt', { type: 'text/plain' })) !== false) toast('Thank you!'); return; }
  const a = document.createElement('a'); a.href = `${ISSUES}?title=${encodeURIComponent(`${kind}: ${words.split('\n')[0].slice(0, 60)}`)}&body=${encodeURIComponent(text)}`; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.click();
};
