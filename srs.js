// Spacing of the daily reviews: FSRS-6, as in Anki. configure() takes the user's settings; the defaults are Anki's.
// A card's state holds only numbers: on (when it was missed), first (day first studied), last (day last answered),
// s, d (FSRS memory), step (-1 = in reviews), re (1 = forgotten after being learnt), due (ms while learning, day number in reviews),
// lapses, flag (1-4), susp (1 = suspended), bury (day on which it is hidden). Solved questions have done (ms).
const W0 = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542];
const MIN = 60000, clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
let W = W0, F, cfg;
function configure(c = {}) {
  cfg = { retention: .9, steps: [1, 10], resteps: [10], maxIvl: 36500, dayStart: 4, ...c };
  W = c.weights || W0; F = Math.pow(0.9, -1 / W[20]) - 1;
}
configure();

// "1m 10m 1d" -> minutes, or null
function parseSteps(text) {
  const out = String(text).trim().split(/[\s,]+/).map(x => { const m = /^(\d+(?:\.\d+)?)(s|m|h|d)?$/.exec(x); return m ? m[1] * { s: 1 / 60, m: 1, h: 60, d: 1440 }[m[2] || 'm'] : NaN; });
  return out.length && out.length <= 10 && out.every(x => x > 0 && x <= 43200) ? out : null;
}
// Anki's "FSRS parameters": 21 numbers, or 19 from an older Anki -> list, or null
function parseWeights(text) {
  const n = (String(text).match(/-?\d+(?:\.\d+)?/g) || []).map(Number), w = n.length === 19 ? [...n, 0, .5] : n;
  return w.length === 21 && w.slice(0, 4).every(x => x > 0) && w[20] >= .1 && w[20] <= .8 ? w : null;
}

// Day number; a day starts at 4 in the morning unless the user changes it.
function dayOf(ms) { return Math.floor((ms - new Date(ms).getTimezoneOffset() * MIN - cfg.dayStart * 60 * MIN) / 86400000); }

const d0 = g => W[4] - Math.exp(W[5] * (g - 1)) + 1;
const recall = (s, days) => Math.pow(1 + F * days / s, -W[20]);
const interval = s => s / F * (Math.pow(cfg.retention, -1 / W[20]) - 1);
function memory(s, d, g, days) {
  if (!s) return [W[g - 1], clamp(d0(g), 1, 10)];
  let s2;
  if (days < 1) {
    const inc = Math.exp(W[17] * (g - 3 + W[18])) * Math.pow(s, -W[19]);
    s2 = s * (g >= 2 ? Math.max(1, inc) : inc);
  } else {
    const r = recall(s, days);
    s2 = g === 1
      ? Math.min(W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)), s / Math.exp(W[17] * W[18]))
      : s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1));
  }
  const moved = d - W[6] * (g - 3) * (10 - d) / 9;
  return [clamp(s2, 0.001, 36500), clamp(W[7] * d0(4) + (1 - W[7]) * moved, 1, 10)];
}

// Anki's fuzz, so cards learnt together do not stay together. r is 0..1. Same rules as Anki's own code (rslib/src/scheduler/states/fuzz.rs).
function fuzzRange(ivl, min, max) {
  min = Math.min(min, max); ivl = clamp(ivl, min, max); const by = ivl < 2.5 ? 0 : 1 + 0.15 * (Math.min(ivl, 7) - 2.5) + 0.1 * Math.max(0, Math.min(ivl, 20) - 7) + 0.05 * Math.max(0, ivl - 20);
  const lo = clamp(Math.round(ivl - by), min, max), hi = clamp(Math.round(ivl + by), min, max); return [lo, hi === lo && hi > 2 && hi < max ? lo + 1 : hi];
}
function fuzz(ivl, r, min = 1, max = cfg.maxIvl) { const [lo, hi] = fuzzRange(ivl, min, max); return lo + Math.floor(r * (hi - lo + 1)); }
// a wait that grows is longer than the one before; one that hardly changes is not made shorter by the fuzz
function notBefore(ivl, before) { const n = Math.round(ivl); return n > before ? before + 1 : before <= fuzzRange(ivl, 1, cfg.maxIvl)[1] ? before : 0; }

// State after answering g (1 Again, 2 Hard, 3 Good, 4 Easy).
function answer(st, g, now, r) {
  const today = dayOf(now), days = Math.max(0, today - st.last), [s, d] = memory(st.s, st.d, g, days), { bury, susp, later, ...keep } = st;
  const out = { ...keep, first: st.first ?? today, last: today, s, d, step: -1, re: st.re || 0, lapses: st.lapses || 0 };
  const learning = st.step === undefined || st.step >= 0, steps = st.re ? cfg.resteps : cfg.steps, step = learning ? Math.min(st.step || 0, steps.length - 1) : 0;
  const wait = (n, minutes) => ({ ...out, step: n, due: now + minutes * MIN });
  if (!learning && g === 1) return { ...wait(0, cfg.resteps[0]), re: 1, lapses: out.lapses + 1 };
  if (learning && g === 1) return wait(0, steps[0]);
  if (learning && g === 2) return wait(step, step ? steps[step] : steps.length > 1 ? (steps[0] + steps[1]) / 2 : Math.min(steps[0] * 1.5, steps[0] + 1440));
  if (learning && g === 3 && step + 1 < steps.length) return wait(step + 1, steps[step + 1]);
  const want = k => interval(memory(st.s, st.d, k, days)[0]), whole = x => Math.max(1, Math.round(x)); let ivl = 0;      // each better button waits at least a day longer
  if (learning) ivl = g === 4 ? fuzz(whole(want(4)), r, fuzz(want(3), r) + 1) : fuzz(whole(want(3)), r);
  else for (let k = 2; k <= g; k++) { const x = want(k); ivl = fuzz(x, r, Math.max(ivl + 1, notBefore(x, Math.max(0, st.due - st.last)))); }
  return { ...out, re: 0, due: today + ivl };
}

const spell = n => n < 31 ? n + (n === 1 ? ' day' : ' days') : n < 365 ? (n / 30.4).toFixed(1) + ' months' : (n / 365).toFixed(1) + ' years';
function waitText(st, now) {
  if (!(st.step >= 0)) return spell(st.due - dayOf(now));
  const m = Math.round((st.due - now) / MIN);
  return m < 1 ? 'under 1 min' : m < 100 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' hours' : spell(Math.round(m / 1440));
}
if (typeof module !== 'undefined') module.exports = { dayOf, memory, fuzz, answer, waitText, configure, interval, parseSteps, parseWeights, recall };
