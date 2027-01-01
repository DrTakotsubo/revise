// Spacing of the daily reviews: FSRS-6 with Anki's default numbers, 90% retention, steps 1m 10m, relearning 10m.
// A card's state holds only numbers: on (when it was missed), first (day first studied), last (day last answered),
// s, d (FSRS memory), step (-1 = in reviews), re (1 = forgotten after being learnt), due (ms while learning, day number in reviews).
const W = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542];
const MIN = 60000, clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const F = Math.pow(0.9, -1 / W[20]) - 1;

// Day number; a day starts at 4 in the morning, as in Anki.
function dayOf(ms) { return Math.floor((ms - new Date(ms).getTimezoneOffset() * MIN - 4 * 60 * MIN) / 86400000); }

const d0 = g => W[4] - Math.exp(W[5] * (g - 1)) + 1;
function memory(s, d, g, days) {
  if (!s) return [W[g - 1], clamp(d0(g), 1, 10)];
  let s2;
  if (days < 1) {
    const inc = Math.exp(W[17] * (g - 3 + W[18])) * Math.pow(s, -W[19]);
    s2 = s * (g >= 2 ? Math.max(1, inc) : inc);
  } else {
    const r = Math.pow(1 + F * days / s, -W[20]);
    s2 = g === 1
      ? Math.min(W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)), s / Math.exp(W[17] * W[18]))
      : s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1));
  }
  const moved = d - W[6] * (g - 3) * (10 - d) / 9;
  return [clamp(s2, 0.001, 36500), clamp(W[7] * d0(4) + (1 - W[7]) * moved, 1, 10)];
}

// Anki's fuzz, so cards learnt together do not stay together. r is 0..1.
function fuzz(ivl, r) {
  if (ivl < 2.5) return Math.max(1, Math.round(ivl));
  const by = 1 + 0.15 * (Math.min(ivl, 7) - 2.5) + 0.1 * Math.max(0, Math.min(ivl, 20) - 7) + 0.05 * Math.max(0, ivl - 20);
  const lo = Math.max(2, Math.round(ivl - by)), hi = Math.round(ivl + by);
  return lo + Math.floor(r * (hi - lo + 1));
}

// State after answering g (1 Again, 2 Hard, 3 Good, 4 Easy).
function answer(st, g, now, r) {
  const today = dayOf(now), [s, d] = memory(st.s, st.d, g, today - st.last);
  const out = { on: st.on, first: st.first ?? today, last: today, s, d, step: -1, re: st.re || 0 };
  const learning = st.step === undefined || st.step >= 0, steps = st.re ? [10] : [1, 10], step = learning ? st.step || 0 : 0;
  const wait = (n, minutes) => ({ ...out, step: n, due: now + minutes * MIN });
  if (!learning && g === 1) return { ...wait(0, 10), re: 1 };
  if (learning && g === 1) return wait(0, steps[0]);
  if (learning && g === 2) return wait(step, step ? steps[step] : st.re ? 15 : 6);
  if (learning && g === 3 && step + 1 < steps.length) return wait(step + 1, steps[step + 1]);
  let ivl = 0;      // each better button waits at least a day longer
  for (let k = learning ? 3 : 2; k <= g; k++) ivl = Math.max(ivl + 1, fuzz(memory(st.s, st.d, k, today - st.last)[0], r));
  return { ...out, re: 0, due: today + Math.min(ivl, 36500) };
}

function waitText(st, now) {
  if (st.step >= 0) return Math.round((st.due - now) / MIN) + ' min';
  const n = st.due - dayOf(now);
  return n < 31 ? n + (n === 1 ? ' day' : ' days') : n < 365 ? (n / 30.4).toFixed(1) + ' months' : (n / 365).toFixed(1) + ' years';
}
if (typeof module !== 'undefined') module.exports = { dayOf, memory, fuzz, answer, waitText };
