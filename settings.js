'use strict';
const native = window.ReviseApp;       // inside the Android app: what the phone can do for the pages (android/…/Main.java)
// The Android app draws behind the clock and the gesture bar and says how high they are, in CSS pixels. Called again when they change.
function nativeInsets(top, bottom) { const s = document.documentElement.style; s.setProperty('--sat', top + 'px'); s.setProperty('--sab', bottom + 'px'); }
if (native?.insets) nativeInsets(...native.insets().split(',').map(Number));
// Every setting once: its panel, kind, default and limits. The panels, the saved values and a loaded backup all use this list.
// The app icon belongs to this device and is not shared. The logo at the start and the browser tab show it too.
const ICON_NAMES = { clay: 'Clay', night: 'Night', forest: 'Forest', rose: 'Rose', ink: 'Ink', pulse: 'Pulse', web: 'Web', core: 'Core', quest: 'Quest', street: 'Street', wall: 'Wall' };
const appIcon = () => Object.hasOwn(ICON_NAMES, localStorage.icon || '') ? localStorage.icon : 'clay', iconFile = k => k === 'clay' ? 'icon-192.png' : `icon-${k}.png`;
function showIcon() { document.querySelectorAll('link[rel$=icon]').forEach(l => { l.href = iconFile(appIcon()); }); const i = document.querySelector('#splash img'); if (i) i.src = iconFile(appIcon()); }
try { showIcon(); } catch { /* storage is blocked: the standard icon stays */ }
const PANELS = {
  look: ['Look', 'Themes, your own pictures for every part, text size, light or dark'], reviews: ['Daily reviews', 'How many cards a day and in which order'],
  spacing: ['Spacing', 'When cards come back: FSRS, steps, longest wait'], hard: ['Difficult cards', 'What happens to cards you keep forgetting'],
  solving: ['While solving', 'Buttons, timer, swipes, screen'], sound: ['Sounds and music', 'Built-in sounds or your own files for each moment'], city: ['Street Missions', 'Turn each effect of this theme on or off'], titan: ['Beyond the Wall', 'Turn each effect of this theme on or off'], data: ['Cards and backup', 'Load, add, back up, delete'],
};
const SETTINGS = {
  palette: { p: 'theme', t: 'pick', d: 'clay', o: { clay: 'Clay and olive', forest: 'Forest floor', desert: 'Desert dusk', coffee: 'Coffee', stone: 'River stone', harvest: 'Harvest', monogrey: 'Grey', monoblue: 'Blue', monoteal: 'Teal', monogreen: 'Green', monorose: 'Rose', monoviolet: 'Violet', monosepia: 'Sepia' }, n: 'Colours of Earth' },       // chosen under the theme, not in a panel
  same: { p: 'sync', t: 'on', d: true, n: 'Same settings on all my devices', h: 'Theme, name and every setting. Off: this device keeps its own look, and only the settings for reviews and spacing are shared.' },       // shown on the sync page
  name: { p: 'look', t: 'text', d: '', most: 30, n: 'My name', h: 'Shown after the greeting on Today. Leave it empty for no name.' },
  mode: { p: 'look', t: 'pick', d: 'auto', o: { auto: 'Same as my device', light: 'Always light', dark: 'Always dark' }, n: 'Light or dark' },
  size: { p: 'look', t: 'slide', d: 100, min: 80, max: 150, step: 5, u: '%', n: 'Text size' },
  sizeLock: { p: 'look', t: 'on', d: false, n: 'Lock the text size', h: 'The slider above stays still, so a stray touch cannot change it.' },
  glass: { p: 'look', t: 'on', d: true, n: 'Etched glass', h: 'Boxes and the dock are smooth and slightly see-through, with a thin soft border and the colours of your theme behind them. Off: each theme keeps its own solid boxes and edges.' },
  face: { p: 'look', t: 'pick', d: 'theme', o: { theme: 'From the theme', plain: 'Plain', round: 'Rounded', serif: 'Serif', narrow: 'Narrow', mono: 'Typewriter', hand: 'Handwriting', own: 'My own font file' }, n: 'Letters in the whole app', h: 'These are fonts of your device, so they can look different on another one.' },
  font: { p: 'look', t: 'pick', d: 'theme', o: { theme: 'Same as the app', plain: 'Plain', serif: 'Serif', round: 'Rounded' }, n: 'Letters on the cards' },
  center: { p: 'look', t: 'on', d: false, n: 'Centre the question' },
  buddy: { p: 'look', t: 'on', d: true, n: 'Show the character' },
  heat: { p: 'look', t: 'on', d: true, n: 'Show the heatmap on Today' },
  confetti: { p: 'look', t: 'on', d: true, n: 'Confetti when I finish' },
  motion: { p: 'look', t: 'on', d: true, n: 'Movement and animations' },
  forgive: { p: 'reviews', t: 'on', d: true, n: 'Forgiving streak', h: 'One missed day in any 7 does not break your days in a row. It does not count as a day either.' },
  newDay: { p: 'reviews', t: 'num', d: 25, min: 0, max: 9999, n: 'New cards a day', h: 'Missed facts that start each day. The rest wait.' },
  maxDay: { p: 'reviews', t: 'num', d: 9999, min: 0, max: 9999, n: 'Most repeats a day', h: 'A limit makes cards pile up. Better to keep it high.' },
  mix: { p: 'reviews', t: 'pick', d: 'mix', o: { mix: 'Mixed', after: 'After the repeats', before: 'Before the repeats' }, n: 'Show new cards' },
  newOrder: { p: 'reviews', t: 'pick', d: 'random', o: { random: 'Random', oldest: 'Oldest first', newest: 'Newest first' }, n: 'Order of new cards' },
  revOrder: { p: 'reviews', t: 'pick', d: 'random', o: { random: 'Random', due: 'Overdue first', hard: 'Hardest first', risk: 'Nearly forgotten first' }, n: 'Order of repeats' },
  ahead: { p: 'reviews', t: 'num', d: 20, min: 0, max: 1440, u: 'minutes', n: 'Learn ahead', h: 'When nothing else is left, cards that are due within this time are shown early.' },
  dayStart: { p: 'reviews', t: 'num', d: 4, min: 0, max: 23, u: 'o’clock', n: 'A new day starts at', h: 'In 24-hour time. 4 means that studying past midnight still counts as the same day.' },
  retention: { p: 'spacing', t: 'slide', d: 90, min: 70, max: 97, step: 1, u: '%', n: 'How much I want to remember', h: 'Higher means shorter waits and more cards a day. 90% is the usual choice. Above 95% the work grows very fast.' },
  steps: { p: 'spacing', t: 'steps', d: '1m 10m', n: 'Learning steps', h: 'Waits for a new card before it joins the reviews. Use m, h or d, for example: 1m 10m.' },
  resteps: { p: 'spacing', t: 'steps', d: '10m', n: 'Steps after forgetting', h: 'Waits for a card you press Again on in the reviews.' },
  maxIvl: { p: 'spacing', t: 'num', d: 36500, min: 1, max: 36500, u: 'days', n: 'Longest wait', h: 'For an exam, set this to about half the days that are left.' },
  weights: { p: 'spacing', t: 'weights', d: '', n: 'FSRS parameters', h: 'Leave this empty for the standard values. If you use Anki, you can paste yours from Deck options > FSRS.' },
  leech: { p: 'hard', t: 'num', d: 8, min: 0, max: 99, u: 'times', n: 'A card is difficult after forgetting it', h: '0 turns this off.' },
  leechDo: { p: 'hard', t: 'pick', d: 'suspend', o: { suspend: 'Take it out of the reviews', flag: 'Only put a red flag on it' }, n: 'Then', h: 'You find these cards under Search > Difficult. Rewrite them or read the topic again.' },
  times: { p: 'solving', t: 'on', d: true, n: 'Show the wait on each button' },
  two: { p: 'solving', t: 'on', d: false, n: 'Only two buttons', h: 'Again and Good. Many people are faster with two.' },
  swipe: { p: 'solving', t: 'on', d: true, n: 'Swipe to answer', h: 'Left: Again or Did not know. Right: Good or Knew it. Before the answer, any swipe shows it.' },
  timer: { p: 'solving', t: 'on', d: false, n: 'Show a timer on each card' },
  autoShow: { p: 'solving', t: 'num', d: 0, min: 0, max: 300, u: 'seconds', n: 'Show the answer by itself after', h: '0 turns this off.' },
  vibrate: { p: 'solving', t: 'on', d: false, n: 'Vibrate on a tap', h: 'Works on Android.' },
  awake: { p: 'solving', t: 'on', d: false, n: 'Keep the screen on' },
  sound: { p: 'sound', t: 'on', d: false, n: 'Play sounds and music' },
  radio: { p: 'sound', t: 'on', d: true, n: 'Radio while studying', h: 'Plays your stations below instead of the background music. Switch with the radio button above the card.' },
  soundVol: { p: 'sound', t: 'slide', d: 70, min: 0, max: 100, step: 5, u: '%', n: 'Loudness of the sounds' },
  musicVol: { p: 'sound', t: 'slide', d: 30, min: 0, max: 100, step: 5, u: '%', n: 'Loudness of the music' },
  gPassed: { p: 'city', t: 'on', d: true, n: '“Mission passed! Respect +” at the end' },
  gWasted: { p: 'city', t: 'on', d: true, n: '“Wasted” when I did not know a card', h: 'Shown for under a second. It never holds up the next card.' },
  gPlus: { p: 'city', t: 'on', d: true, n: '“+$10” when I knew a card' },
  gCash: { p: 'city', t: 'on', d: true, n: 'Cash counter on Today', h: '$10 for every answer you knew and every question you solved.' },
  gStars: { p: 'city', t: 'on', d: true, n: 'Wanted stars while studying', h: 'One star for each Again in your last 10 answers today, up to 5.' },
  gBars: { p: 'city', t: 'on', d: true, n: 'Health and armour bars' },
  gScene: { p: 'city', t: 'on', d: true, n: 'Sunset with palms and car' },
  gBuddy: { p: 'city', t: 'on', d: true, n: 'Sunglasses, cap and gold chain' },
  gMenu: { p: 'city', t: 'on', d: true, n: 'Menus like a pause screen' },
  gQuote: { p: 'city', t: 'on', d: true, n: '“Ah shit, here we go again” when I start' },
  gWords: { p: 'city', t: 'on', d: true, n: 'Missions and jobs instead of chapters and reviews' },
  tPassed: { p: 'titan', t: 'on', d: true, n: '“Titan defeated!” at the end' },
  tWasted: { p: 'titan', t: 'on', d: true, n: '“Wall breached” when I did not know a card', h: 'Shown for under a second. It never holds up the next card.' },
  tPlus: { p: 'titan', t: 'on', d: true, n: '“+1 titan” when I knew a card' },
  tCash: { p: 'titan', t: 'on', d: true, n: 'Titans defeated, on Today', h: 'One for every answer you knew and every question you solved.' },
  tStars: { p: 'titan', t: 'on', d: true, n: 'Walls standing while studying', h: 'You have three. They fall when you press Again often in your last 10 answers today.' },
  tBars: { p: 'titan', t: 'on', d: true, n: 'Gas tanks and steel as bars' },
  tScene: { p: 'titan', t: 'on', d: true, n: 'The wall, the giant and the scouts' },
  tBuddy: { p: 'titan', t: 'on', d: true, n: 'Green cloak and blades' },
  tMenu: { p: 'titan', t: 'on', d: true, n: 'Menus in leather and dark green' },
  tQuote: { p: 'titan', t: 'on', d: true, n: '“If you don’t fight, you can’t win!” when I start' },
  tWords: { p: 'titan', t: 'on', d: true, n: 'Expeditions and titans instead of chapters and reviews' },
  catch: { p: 'catch', t: 'text', d: '', most: 12, n: 'Catch-up plan' },       // 'day it ends' and 'p' if new cards pause; chosen on the page Catch-up plan
  duty: { p: 'duty', t: 'text', d: '', most: 400, n: 'Duty days' },       // numbers of days, chosen on the page Duty days
  dutyPart: { p: 'duty', t: 'pick', d: '25', o: { 0: 'None', 25: 'A quarter', 50: 'Half' }, n: 'Repeats on a duty day' },
  autoBackup: { p: 'data', t: 'on', d: true, n: 'Back up by itself every week', h: 'The last 4 copies stay in this browser. On a laptop a file also goes to your Downloads; on a phone or iPad, Today asks you to save it with one tap.' },       // web app only
  backupDays: { p: 'data', t: 'num', d: 7, min: 0, max: 365, u: 'days', n: 'Remind me to back up after', h: '0 turns this off.' },
};
function goodSetting(k, v) {       // the value if it is allowed, else undefined
  const s = SETTINGS[k]; if (!s) return;
  if (s.t === 'on') return typeof v === 'boolean' ? v : undefined;
  if (s.t === 'pick') return Object.hasOwn(s.o, v) ? v : undefined;
  if (s.t === 'text') return typeof v === 'string' ? v.trim().slice(0, s.most) : undefined;
  if (s.t === 'steps') return typeof v === 'string' && parseSteps(v) ? v.trim() : undefined;
  if (s.t === 'weights') return v === '' || typeof v === 'string' && parseWeights(v) ? v.trim() : undefined;
  return Number.isInteger(v) && v >= s.min && v <= s.max ? v : undefined;
}
const cleanSettings = x => Object.fromEntries(Object.entries(SETTINGS).map(([k, s]) => [k, goodSetting(k, x?.[k]) ?? s.d]));
let set; try { set = cleanSettings(JSON.parse(localStorage.settings || '{}')); if (!localStorage.swipes) { set.swipe = true; localStorage.swipes = 1; }       // on once for everyone, now that the card follows the finger
  } catch { set = cleanSettings(); }

// The blurred colours behind the glass, painted once as a small picture: three soft spots (--c1 to --c3 in style.css) on the ground colour. CSS gradients showed bands on dark screens and were heavy for the graphics.
let groundIs = '';
function paintGround() {
  const root = document.documentElement; if (!set.glass) return; const one = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), probe = document.createElement('i'); document.body.append(probe);
  const rgb = k => { probe.style.background = `var(${k})`; one.clearRect(0, 0, 1, 1); one.fillStyle = getComputedStyle(probe).backgroundColor; one.fillRect(0, 0, 1, 1); return [...one.getImageData(0, 0, 1, 1).data]; }, bg = rgb('--bg'), spots = ['--c1', '--c2', '--c3'].map(rgb).map(c => c[3] ? c : bg); probe.remove();
  const z = 460 / Math.max(innerWidth, innerHeight), w = Math.max(1, Math.round(innerWidth * z)), h = Math.max(1, Math.round(innerHeight * z)), now = [w, bg, ...spots].join(); if (now === groundIs) return; groundIs = now;
  const at = [[-.04 * w, -.04 * h, 331, 285], [1.08 * w, .46 * h, 294, 276], [.02 * w, 1.06 * h, 331, 285]], c = document.createElement('canvas'), x = c.getContext('2d'), d = x.createImageData(c.width = w, c.height = h), p = d.data;
  for (let j = 0, n = 0; j < h; j++) for (let i = 0; i < w; i++, n += 4) {
    let [r, g, b] = bg; for (let k = 0; k < 3; k++) { const [u, v, rx, ry] = at[k], t = 1 - Math.hypot((i - u) / rx, (j - v) / ry); if (t <= 0) continue; const a = t * t * (3 - 2 * t), s = spots[k]; r += (s[0] - r) * a; g += (s[1] - g) * a; b += (s[2] - b) * a; }
    const e = Math.random(); p[n] = r + e; p[n + 1] = g + e; p[n + 2] = b + e; p[n + 3] = 255;       // rounding up or down by chance hides the steps
  }
  x.putImageData(d, 0, 0); root.style.setProperty('--ground', `url(${c.toDataURL()})`);
}
addEventListener('resize', () => { if (+groundIs.split(',')[0] !== Math.round(innerWidth * 460 / Math.max(innerWidth, innerHeight)) && !document.activeElement?.matches('input, textarea, [contenteditable]')) paintGround(); });
const isDark = () => set.mode === 'dark' || set.mode === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches;
function applySettings() {
  try { localStorage.settings = JSON.stringify(set); } catch { }
  configure({ retention: set.retention / 100, steps: parseSteps(set.steps), resteps: parseSteps(set.resteps), maxIvl: set.maxIvl, dayStart: set.dayStart, weights: set.weights ? parseWeights(set.weights) : null });
  const h = document.documentElement; h.style.fontSize = set.size + '%'; h.dataset.mode = isDark() ? 'dark' : 'light'; h.dataset.font = set.font; h.dataset.face = set.face; for (const k of ['Bars', 'Menu']) h.toggleAttribute('data-' + k.toLowerCase(), !!fx(k)); h.dataset.palette = set.palette;
  for (const k of ['center', 'buddy', 'motion', 'glass']) h.toggleAttribute('data-' + k, set[k]);
  document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.content = getComputedStyle(h).getPropertyValue('--bg').trim(); });
  paintGround(); native?.colors(getComputedStyle(h).getPropertyValue('--bg').trim(), isDark());
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applySettings);
