'use strict';
// Movement. Everything here is decoration: with "Movement and animations" off, or the phone asking for less motion, the app works the same without it.
const moving = () => set.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches;
const play = (el, frames, ms, more = {}) => el && moving() ? el.animate(frames, { duration: ms, easing: 'cubic-bezier(.2,.8,.3,1)', ...more }) : null;

// ---------- cards ----------
let leaving = '', dragged = 0;       // where the card goes when it is answered, and how far the finger has moved it
const WAYS = { left: [-1.25, .1, -16], right: [1.25, .1, 16], down: [-.7, .9, -10], up: [.15, -1.3, 6] };
function flyOut() {       // a copy of the answered card leaves while the next one is already there
  const s = $app.querySelector('.sheet'), way = WAYS[leaving]; leaving = ''; if (!s || !way || !moving()) return;
  const from = s.style.transform || 'none'; s.style.transform = ''; const r = s.getBoundingClientRect(), g = s.cloneNode(true); g.className = 'sheet ghost'; g.setAttribute('aria-hidden', 'true'); g.inert = true;
  Object.assign(g.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', transform: '' }); document.body.append(g);
  const a = g.animate([{ transform: from, opacity: 1 }, { transform: `translate(${way[0] * innerWidth}px,${way[1] * 320}px) rotate(${way[2]}deg)`, opacity: .2 }], { duration: dragged ? 240 : 360, easing: 'cubic-bezier(.4,0,.8,.6)' }); a.onfinish = a.oncancel = () => g.remove(); setTimeout(() => g.remove(), 900);
}
const comeBack = () => play($app.querySelector('.sheet'), [{ transform: 'translateX(-90%) rotate(-12deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], 380);      // Undo

// ---------- swipes: the card follows the finger ----------
let touch = null;
const sideways = el => { for (let x = el; x && x !== $app; x = x.parentElement) if (x.scrollWidth > x.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(x).overflowX)) return true; return false; };
$app.addEventListener('touchstart', e => {
  const t = e.touches[0], sheet = e.target.closest('.sheet') || $app.querySelector('.sheet'); touch = set.swipe && cur && sheet && e.touches.length === 1 && !e.target.closest('button, a, input, .bar') && !sideways(e.target) ? { x: t.clientX, y: t.clientY, at: Date.now(), sheet, on: false } : null;
}, { passive: true });
$app.addEventListener('touchmove', e => {
  if (!touch) return; const t = e.touches[0], dx = t.clientX - touch.x, dy = t.clientY - touch.y;
  if (!touch.on) { if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { touch = null; return; } if (Math.abs(dx) < 10) return; touch.on = true; touch.sheet.classList.add('held'); if (open) touch.sheet.insertAdjacentHTML('beforeend', `<span class="say no" aria-hidden="true">${$app.querySelector('[data-do=unknown]') ? 'Did not know' : 'Again'}</span><span class="say yes" aria-hidden="true">${$app.querySelector('.bar [data-n]') ? 'Good' : $app.querySelector('[data-do=unknown]') ? 'Knew it' : 'Next'}</span>`); }
  const no = dx < 0 && open && !$app.querySelector('.bar [data-n="1"], .bar [data-do=unknown]'), x = no || !open ? dx * .35 : dx, far = Math.min(1, Math.abs(x) / 110); dragged = x;      // nothing to choose on this side: it only gives a little
  if (moving()) touch.sheet.style.transform = `translate(${x}px,${Math.abs(x) * .06}px) rotate(${x / 22}deg)`; const s = touch.sheet.querySelector(dx < 0 ? '.say.no' : '.say.yes'), o = touch.sheet.querySelector(dx < 0 ? '.say.yes' : '.say.no'); if (s && !no) s.style.opacity = far; if (o) o.style.opacity = 0;
  if (far === 1 && !touch.felt) { touch.felt = true; if (set.vibrate) navigator.vibrate?.(8); } else if (far < 1) touch.felt = false;
}, { passive: true });
function letGo(e) {
  if (!touch) return; const { sheet, x, at, on } = touch; touch = null; if (!on) { dragged = 0; return; }
  const dx = (e.changedTouches?.[0]?.clientX ?? x) - x, quick = Math.abs(dx) > 45 && Date.now() - at < 260, done = e.type === 'touchend' && (Math.abs(dx) > 90 || quick); sheet.classList.remove('held');
  const pick = done && open && $app.querySelector(dx > 0 ? '.bar [data-n="3"], .bar [data-do=next]' : '.bar [data-n="1"], .bar [data-do=unknown]');
  if (pick && Date.now() - shownAt > 300) { leaving = dx > 0 ? 'right' : 'left'; pick.click(); dragged = 0; return; }
  const from = sheet.style.transform; sheet.style.transform = ''; sheet.querySelectorAll('.say').forEach(s => s.remove()); dragged = 0;
  if (done && !open) return ACTIONS.show(); if (from) play(sheet, [{ transform: from }, { transform: 'none' }], 420, { easing: 'cubic-bezier(.3,1.6,.5,1)' });
}
$app.addEventListener('touchend', letGo); $app.addEventListener('touchcancel', letGo);

// ---------- after a page is drawn ----------
let pageBefore = '', depthBefore = 0, meterBefore = null; const depth = { '': 0, subjects: 0, find: 0, progress: 0, set: 0, s: 1, c: 2, stats: 1, custom: 1, catch: 1, new: 1, edit: 2, pics: 2, pic: 3, help: 1, del: 2, reset: 3, sync: 1, anki: 1, update: 1, feedback: 1, widget: 1 };
function countUp(el) {
  const n = +el.textContent; if (!moving() || !(n > 1 && n < 10000)) return; const t0 = performance.now(), ms = Math.min(900, 300 + n * 8);
  (function step(t) { if (!el.isConnected) return; const k = Math.min(1, (t - t0) / ms); el.textContent = Math.round(n * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(step); })(t0); setTimeout(() => { el.textContent = n; }, ms + 200);
}
function afterRender(study) {
  const here = location.hash.split('/').slice(0, 4).join('/'), page = route().page, d = route().page === 'set' && route().s ? 1 : depth[page] ?? 0, fresh = here !== pageBefore, head = $app.querySelector('header progress');
  if (head && meterBefore && meterBefore.max === head.max && meterBefore.value !== head.value && moving()) { const from = meterBefore.value, to = head.value, t0 = performance.now(); (function step(t) { const k = Math.min(1, (t - t0) / 450); head.value = from + (to - from) * (1 - (1 - k) ** 3); if (k < 1 && head.isConnected) requestAnimationFrame(step); })(t0); } meterBefore = head && { max: head.max, value: head.value };
  if (fresh && !study && moving()) {
    const way = d > depthBefore ? 1 : d < depthBefore ? -1 : 0; play($app, [{ transform: way ? `translateX(${way * 26}px)` : 'translateY(10px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 260);
    [...$app.querySelectorAll('.list > .row, .tile, .slot, .stats > div, .step')].slice(0, 12).forEach((x, i) => play(x, [{ transform: 'translateY(16px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 340, { delay: 30 * i, fill: 'backwards' }));
    $app.querySelectorAll('.today .big, .stats b').forEach(b => { if (/^\d+$/.test(b.textContent)) countUp(b); }); $app.querySelectorAll('.row progress').forEach((p, i) => play(p, [{ clipPath: 'inset(0 100% 0 0 round 99px)' }, { clipPath: 'inset(0 0 0 0 round 99px)' }], 600, { delay: 80 + 25 * Math.min(i, 12), fill: 'backwards' }));
    $app.querySelectorAll('.bars i').forEach((b, i) => play(b, [{ transform: 'scaleY(0)' }, { transform: 'none' }], 500, { delay: 14 * i, fill: 'backwards' })); play(document.querySelector('nav a[aria-current] :is(svg,.tabpic)'), [{ transform: 'scale(.6)' }, { transform: 'scale(1.25)' }, { transform: 'none' }], 380);
    const box = $app.querySelector('.cells'); if (box) play(box, [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], 900);
  }
  pageBefore = here; depthBefore = d;
}

// ---------- small things ----------
$app.addEventListener('click', e => {
  const b = e.target.closest('.buddy'); if (b) play(b, [{ transform: 'none' }, { transform: 'translateY(-22px) rotate(-8deg)' }, { transform: 'translateY(0) rotate(5deg)' }, { transform: 'translateY(-9px) rotate(-3deg)' }, { transform: 'none' }], 700);
  const f = e.target.closest('.fact'); if (f) play(f, [{ transform: 'scale(1)' }, { transform: 'scale(.96)' }, { transform: 'scale(1.02)' }, { transform: 'scale(1)' }], 260);
  const t = e.target.closest('button, .btn'); if (t && moving() && !t.matches('.plain, .theme')) { const r = t.getBoundingClientRect(), w = document.createElement('span'), size = Math.max(r.width, r.height) * 2; w.className = 'wave'; Object.assign(w.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: getComputedStyle(t).borderRadius }); w.innerHTML = `<i style="left:${(e.clientX || r.left + r.width / 2) - r.left}px;top:${(e.clientY || r.top + r.height / 2) - r.top}px;width:${size}px;height:${size}px"></i>`; document.body.append(w); setTimeout(() => w.remove(), 500); }
}, true);
// a new theme spreads from the place that was tapped
function spread(e, change) {
  if (!document.startViewTransition || !moving()) return change(); const r = e?.getBoundingClientRect?.() || { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 }, x = r.left + r.width / 2, y = r.top + r.height / 2;
  document.startViewTransition(change).ready.then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px at ${x}px ${y}px)`] }, { duration: 520, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' }), () => {});
}
