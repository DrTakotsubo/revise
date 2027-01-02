// Revise widget for the iPhone app Scriptable. Name this script: Revise
// The numbers come from Revise: Settings > iPhone widget > Send my numbers. They stay on this phone.
const files = FileManager.local(), path = files.joinPath(files.documentsDirectory(), "revise-widget.json");
const sent = args.queryParameters.data;

function read(text) {
  try {
    const x = JSON.parse(text), num = n => typeof n === "number" && isFinite(n), list = a => Array.isArray(a) && a.length <= 400 && a.every(num);
    const ok = x.v === 1 && [x.day, x.start, x.left, x.fresh, x.perDay, x.learn, x.run].every(num) && list(x.due) && list(x.done) && Array.isArray(x.c) && x.c.length === 4 && x.c.every(c => /^#[0-9a-f]{3,8}$/i.test(c));
    if (!(list(x.q) && x.q.length === 2)) x.q = null;       // sent by an older version
    return ok ? x : null;
  } catch (e) { return null; }
}
if (sent && read(sent)) files.writeString(path, sent);
const data = files.fileExists(path) ? read(files.readString(path)) : null;

// What is waiting today. Nothing was answered since the numbers were sent, so later days add up.
function count(x, now) {
  const today = Math.floor((now.getTime() - now.getTimezoneOffset() * 60000 - x.start * 3600000) / 86400000), ago = Math.max(0, today - x.day);
  const repeat = x.due.slice(0, ago + 1).reduce((a, b) => a + b, 0), fresh = ago && (x.off || []).includes(today) ? 0 : ago ? Math.min(x.perDay, x.left + x.fresh) : x.left;
  return { ago, repeat: repeat + x.learn, fresh, total: repeat + x.learn + fresh, run: Array.isArray(x.runs) ? x.runs[ago] || 0 : ago > 1 ? 0 : x.run, today };
}
const parts = n => [n.repeat ? n.repeat + " to repeat" : "", n.fresh ? n.fresh + " new" : ""].filter(Boolean).join(", ");

function days(x, n, weeks) {       // the last weeks, one square a day, Monday on top; clear colours suit light and dark
  const size = 11, gap = 3, step = size + gap, d = new DrawContext(), weekday = (n.today + 3) % 7, all = x.done.filter(v => v > 0), mean = all.length ? all.reduce((a, b) => a + b, 0) / all.length : 1;
  d.size = new Size(weeks * step, 7 * step); d.opaque = false; d.respectScreenScale = true;
  for (let w = 0; w < weeks; w++) for (let r = 0; r < 7; r++) {
    const back = (weeks - 1 - w) * 7 + weekday - r; if (back < 0) continue;
    const i = x.done.length - 1 - (back - n.ago), v = back < n.ago ? 0 : x.done[i] || 0, p = new Path();
    p.addRoundedRect(new Rect(w * step, r * step, size, size), 3, 3); d.addPath(p);
    d.setFillColor(v ? new Color(x.c[3], v < mean * .5 ? .35 : v < mean ? .55 : v < mean * 1.6 ? .78 : 1) : new Color("#808080", .2)); d.fillPath();
  }
  return d.getImage();
}

function line(box, text, font, color) { const t = box.addText(text); t.font = font; if (color) t.textColor = color; t.minimumScaleFactor = .6; t.lineLimit = 1; return t; }
function numbers(box, x, n) {
  const [, ink, soft, go] = x.c.map(c => new Color(c));
  line(box, "Revise", Font.semiboldSystemFont(13), go); box.addSpacer(null);
  if (n.total) { line(box, String(n.total), Font.boldRoundedSystemFont(44), ink); line(box, n.total === 1 ? "card to review" : "cards to review", Font.systemFont(13), ink); line(box, parts(n), Font.systemFont(11), soft); }
  else { line(box, "All done", Font.boldRoundedSystemFont(26), ink); line(box, "Nothing to review today", Font.systemFont(12), soft); }
  box.addSpacer(null);
  line(box, n.ago > 1 ? "Numbers from " + n.ago + " days ago" : n.run > 1 ? n.run + " days in a row" : n.ago ? "Numbers from yesterday" : "Up to date", Font.systemFont(11), soft);
}

// Other kinds, chosen with the word under Parameter: streak, week, solved
function canvas(w, h, draw) { const d = new DrawContext(); d.size = new Size(w, h); d.opaque = false; d.respectScreenScale = true; draw(d); return d.getImage(); }
const letter = day => "MTWTFSS"[(day + 3) % 7], last = (x, n, back) => back < n.ago ? 0 : x.done[x.done.length - 1 - (back - n.ago)] || 0;
function week(d, labels, values, color, soft) {       // seven columns with a letter below
  const top = Math.max(1, ...values); d.setFont(Font.mediumSystemFont(10)); d.setTextAlignedCenter();
  values.forEach((v, i) => { const h = Math.max(3, v / top * 44), p = new Path(); p.addRoundedRect(new Rect(i * 19 + 2, 60 - h, 15, h), 4, 4); d.addPath(p); d.setFillColor(v ? color : new Color("#808080", .25)); d.fillPath(); d.setTextColor(soft); d.drawTextInRect(labels[i], new Rect(i * 19, 63, 19, 13)); });
}
function other(box, kind, x, n) {
  const [, ink, soft, go] = x.c.map(c => new Color(c)), big = t => line(box, String(t), Font.boldRoundedSystemFont(34), ink), seven = [0, 1, 2, 3, 4, 5, 6];
  if (kind === "streak") { big(n.run); line(box, n.run === 1 ? "day in a row" : "days in a row", Font.systemFont(12), soft); box.addSpacer(6); box.addImage(canvas(133, 77, d => week(d, seven.map(i => letter(n.today - 6 + i)), seven.map(i => last(x, n, 6 - i)), go, soft))); }
  else if (kind === "week") { const v = seven.map(i => i ? x.due[n.ago + i] || 0 : n.repeat); big(v.reduce((a, b) => a + b, 0)); line(box, "repeats in 7 days", Font.systemFont(12), soft); box.addSpacer(6); box.addImage(canvas(133, 77, d => week(d, seven.map(i => letter(n.today + i)), v, go, soft))); }
  else {
    const [a, b] = x.q || [0, 0], part = b ? a / b : 0; big(Math.floor(part * 100) + "%"); line(box, "of the questions solved", Font.systemFont(12), soft); box.addSpacer(8);
    box.addImage(canvas(133, 12, d => { const bar = (w, c) => { const p = new Path(); p.addRoundedRect(new Rect(0, 0, w, 12), 6, 6); d.addPath(p); d.setFillColor(c); d.fillPath(); }; bar(133, new Color("#808080", .25)); if (a) bar(Math.max(12, part * 133), go); })); box.addSpacer(6);
    line(box, x.q ? a + " of " + b : "Send your numbers again", Font.systemFont(11), soft);
  }
}

function build(family) {
  const w = new ListWidget(), small = family.startsWith("accessory");
  if (!data) { const t = w.addText(small ? "Revise –" : "Open Revise, then Settings > iPhone widget > Send my numbers"); t.font = Font.systemFont(small ? 12 : 14); return w; }
  const now = new Date(), n = count(data, now);
  if (small) {
    if (family === "accessoryInline") w.addText(n.total ? n.total + " cards in Revise" : "Revise: all done");
    else if (family === "accessoryCircular") { w.addAccessoryWidgetBackground = true; const t = line(w, String(n.total), Font.boldRoundedSystemFont(22)); t.centerAlignText(); const u = line(w, "cards", Font.systemFont(10)); u.centerAlignText(); }
    else { line(w, n.total ? n.total + " cards to review" : "All done today", Font.boldSystemFont(15)); line(w, parts(n) || "Nothing waiting", Font.systemFont(12)); }
  } else {
    w.backgroundColor = new Color(data.c[0]); w.setPadding(14, 15, 14, 15);
    const kind = String(args.widgetParameter || "").trim().toLowerCase();
    if (["streak", "week", "solved"].includes(kind)) other(w, kind, data, n);
    else if (family === "small") numbers(w, data, n);
    else { const row = w.addStack(); row.centerAlignContent(); const left = row.addStack(); left.layoutVertically(); numbers(left, data, n); row.addSpacer(null); row.addImage(days(data, n, 12)).imageSize = new Size(168, 98); }
  }
  const next = new Date(now); next.setHours(data.start, 1, 0, 0); if (next <= now) next.setDate(next.getDate() + 1); w.refreshAfterDate = next;      // a new day brings new cards
  return w;
}

if (config.runsInWidget) Script.setWidget(build(config.widgetFamily || "small"));
else await build("medium").presentMedium();       // shows that the numbers arrived
Script.complete();
