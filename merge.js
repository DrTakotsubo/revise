// Combining the progress of two devices. Both are turned into the same kind of document; the merge gives the same result in either order.
// states: {id: state with m = time of the last change; only m left = no progress any more}, log: answers, undone: times of answers taken back,
// mine: own and edited cards with m ({m, x: 1} = deleted), gone: {id: time deleted, or minus the time restored}, set: {m, v: settings, t: {setting: time of its last change}} (older versions have no t: then m counts for all), cut: everything before this time was reset.
const sorted = o => o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.keys(o).sort().map(k => [k, sorted(o[k])])) : o;
const text = x => JSON.stringify(sorted(x));
function newer(a, b) {       // the later change; at the same moment the choice only has to be the same everywhere
  if (!a || !b) return a || b; const x = a.m || 0, y = b.m || 0; return x !== y ? (x > y ? a : b) : text(a) >= text(b) ? a : b;
}
function mergeSets(a, b) {       // setting by setting, so a theme chosen on one device and a limit changed on the other both stay
  if (!a && !b) return null; const at = (s, k) => s.t?.[k] ?? s.m, v = {}, t = {};
  for (const s of [a, b]) for (const k of Object.keys(s?.v || {})) { const n = at(s, k); if (!(k in v) || n > t[k] || n === t[k] && text(s.v[k]) > text(v[k])) { v[k] = s.v[k]; t[k] = n; } }
  return { m: Math.max(a?.m || 0, b?.m || 0), v, t };
}
function mergeDocs(a, b) {
  const both = (k, pick) => { const out = { ...a[k] }; for (const [g, v] of Object.entries(b[k] || {})) out[g] = g in out ? pick(out[g], v) : v; return out; }, cut = Math.max(a.cut || 0, b.cut || 0);
  const undone = [...new Set([...(a.undone || []), ...(b.undone || [])])].filter(t => t > cut).sort((x, y) => x - y), off = new Set(undone), log = new Map();
  for (const x of [...(a.log || []), ...(b.log || [])]) if (x[0] > cut && !off.has(x[0]) && !(log.has(x[0]) && JSON.stringify(log.get(x[0])) >= JSON.stringify(x))) log.set(x[0], x);
  return { v: 1, cut, states: both('states', newer), mine: both('mine', newer), gone: both('gone', (x, y) => Math.abs(x) !== Math.abs(y) ? (Math.abs(x) > Math.abs(y) ? x : y) : Math.max(x, y)), log: [...log.values()].sort((x, y) => x[0] - y[0]), undone, set: mergeSets(a.set, b.set) };
}
if (typeof module !== 'undefined') module.exports = { mergeDocs, newer, text };
