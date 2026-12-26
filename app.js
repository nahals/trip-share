// Core: saved state, the phone bridge (or a simulator in a desktop browser), route maths, trip progress.
"use strict";
const R = window.ROUTE;
const MS_H = 3600e3, MS_MIN = 60e3;

// ---------- saved state ----------
const KEY = "rt.v1";
const S = Object.assign({
  checks: {}, custom: {}, lodging: {}, dogLog: [], arrivals: {}, departAt: {}, daily: {},
  dogName: "", keepAwake: true, trackFrom: 0,
  got: {}, noStore: {}, theme: "auto", textSize: 0, autoTrack: true, stoppedOn: "", mapSeen: false, roadsOn: {},
}, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })());
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

// ---------- phone bridge; in a desktop browser a simulator stands in (?sim=mile) ----------
const SIM = !window.Android;
const sim = { mile: Number(new URLSearchParams(location.search).get("sim") || -1), tracking: false, track: [], speed: 29 };
const bridge = window.Android || {
  status() {
    let fix = null;
    if (sim.mile >= 0) { const p = pointAtMile(sim.mile); fix = { t: Date.now(), lat: p[0], lon: p[1], acc: 8, speed: sim.speed, bearing: -1 }; }
    return JSON.stringify({ tracking: sim.tracking, permission: true, gpsEnabled: true, points: sim.track.length, fix });
  },
  trackSince(i) { return JSON.stringify(sim.track.slice(i)); },
  startTracking() { sim.tracking = true; setTimeout(() => window.onTrackingChanged(true)); },
  stopTracking() { sim.tracking = false; setTimeout(() => window.onTrackingChanged(false)); },
  clearTrack() { sim.track = []; },
  openUrl(u) { if (/^https?:/.test(u)) window.open(u, "_blank"); else toast("Phone only: " + u.split("?")[0]); },
  askLocation() { toast("Phone only"); }, setTheme() {},
  share(s, t) { navigator.clipboard && navigator.clipboard.writeText(t); toast("Copied to clipboard"); },
  keepScreenOn() {}, openBatterySettings() { toast("Phone only"); }, openLocationSettings() { toast("Phone only"); },
  version() { return "browser preview"; },
};
function simStep(miles) {   // desktop preview: move along the route and record a track point
  sim.mile = Math.max(0, Math.min(R.totalMiles, (sim.mile < 0 ? 0 : sim.mile) + miles));
  const p = pointAtMile(sim.mile);
  if (sim.tracking) sim.track.push([Date.now(), p[0], p[1], 8, sim.speed]);
}

// ---------- geometry ----------
function hav(a1, o1, a2, o2) {
  const r = 3958.8, rad = Math.PI / 180, dp = (a2 - a1) * rad, dl = (o2 - o1) * rad;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(a1 * rad) * Math.cos(a2 * rad) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}
// Nearest point on the route: miles along it and miles off it (same maths as Route.java).
function locate(lat, lon) {
  const k = Math.cos(lat * Math.PI / 180), P = R.pts;
  let best = { mile: 0, off: Infinity };
  for (let i = 0; i + 1 < P.length; i++) {
    const ax = P[i][1] * k, ay = P[i][0], bx = P[i + 1][1] * k, by = P[i + 1][0], px = lon * k, py = lat;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
    const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy)) * 69.05;
    if (d < best.off) best = { mile: P[i][2] + t * (P[i + 1][2] - P[i][2]), off: d };
  }
  return best;
}
function pointAtMile(m) {
  const P = R.pts;
  for (let i = 0; i + 1 < P.length; i++) {
    if (m <= P[i + 1][2]) {
      const t = (m - P[i][2]) / (P[i + 1][2] - P[i][2] || 1);
      return [P[i][0] + t * (P[i + 1][0] - P[i][0]), P[i][1] + t * (P[i + 1][1] - P[i][1])];
    }
  }
  return [P[P.length - 1][0], P[P.length - 1][1]];
}

// ---------- time ----------
const OFF = R.tzOffsets;
function wall(ms, tz) { return new Date(ms + OFF[tz] * MS_H); }   // read with getUTC*
function fmtTime(ms, tz, withTz = true) {
  if (ms == null) return "–";
  const d = wall(ms, tz); let h = d.getUTCHours(); const m = d.getUTCMinutes(), ap = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${String(m).padStart(2, "0")} ${ap}${withTz ? " " + tz : ""}`;
}
function fmtDay(ms, tz) {
  const d = wall(ms, tz);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()] + " " +
    ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()] + " " + d.getUTCDate();
}
function fmtDur(ms) {
  const neg = ms < 0; ms = Math.abs(ms);
  const d = Math.floor(ms / 86400e3), h = Math.floor(ms % 86400e3 / MS_H), m = Math.round(ms % MS_H / MS_MIN);
  const s = d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
  return neg ? "−" + s : s;
}
function ago(ms) { const d = Date.now() - ms; return d < 90e3 ? "just now" : fmtDur(d) + " ago"; }
function localDate(ms = Date.now()) { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

// ---------- the plan, with your own departure times ----------
// A day's whole schedule moves with its departure time (More → Departure times).
function dayShift(di) {
  const day = R.days[di], v = S.departAt[day.id];
  if (!v) return 0;
  const [h, m] = v.split(":").map(Number), [y, mo, d] = day.date.split("-").map(Number);
  return Date.UTC(y, mo - 1, d, h, m) - OFF[day.departTz] * MS_H - day.depart;
}
function plannedAt(stop) { return stop.t == null ? null : stop.t + dayShift(stop.day); }
function dayStops(di) { const d = R.days[di]; return R.stops.slice(d.firstStop, d.lastStop + 1); }
function plannedAtMile(m, di) {
  const st = dayStops(di);
  for (let i = 0; i + 1 < st.length; i++) {
    const a = st[i], b = st[i + 1];
    if (m <= b.mile) {
      const leave = plannedAt(a) + a.dwell * MS_MIN, arr = plannedAt(b);
      if (m <= a.mile) return plannedAt(a);
      return leave + (arr - leave) * (m - a.mile) / (b.mile - a.mile || 1);
    }
  }
  return plannedAt(st[st.length - 1]);
}
// A night is settled when a stay is picked, or when there is nothing to book (route lodging `family`).
function lodgeSet(l) { return !!l.family || !!(S.lodging[l.night] && S.lodging[l.night].choice != null); }
function lodgeToBook() { return R.lodging.filter(l => !l.family); }
function tripStart() { return R.days[0].depart + dayShift(0); }
function tripEnd() { const l = R.days.length - 1; return R.days[l].arrive + dayShift(l); }

// ---------- live position and trip progress ----------
const live = { status: null, fix: null, loc: null, track: [], trackMiles: 0, todayMiles: 0, speedMph: null, lastUpdate: 0 };

function refreshLive() {
  try { live.status = JSON.parse(bridge.status()); } catch (e) { live.status = null; }
  const st = live.status;
  live.fix = st && st.fix && Date.now() - st.fix.t < 15 * MS_MIN ? st.fix : null;
  live.loc = live.fix ? locate(live.fix.lat, live.fix.lon) : null;
  // new track points
  if (st && st.points < live.track.length) { live.track = []; live.trackMiles = 0; }
  if (st && st.points > live.track.length) {
    try {
      const add = JSON.parse(bridge.trackSince(live.track.length));
      for (const p of add) {
        const prev = live.track[live.track.length - 1];
        if (prev) live.trackMiles += hav(prev[1], prev[2], p[1], p[2]);
        live.track.push(p);
      }
    } catch (e) { /* keep what we have */ }
  }
  const today = localDate();
  let tm = 0;
  for (let i = 1; i < live.track.length; i++) if (localDate(live.track[i][0]) === today) tm += hav(live.track[i - 1][1], live.track[i - 1][2], live.track[i][1], live.track[i][2]);
  live.todayMiles = tm;
  live.speedMph = live.fix && live.fix.speed >= 0 ? live.fix.speed * 2.23694 : null;
  live.lastUpdate = Date.now();
}

// Average moving speed over the last 45 minutes of track, else 62 mph (interstate in winter).
function cruiseMph() {
  const T = live.track, now = Date.now();
  let d = 0, t0 = null;
  for (let i = T.length - 1; i > 0 && now - T[i][0] < 45 * MS_MIN; i--) { d += hav(T[i - 1][1], T[i - 1][2], T[i][1], T[i][2]); t0 = T[i - 1][0]; }
  if (t0 && now - t0 > 10 * MS_MIN) { const v = d / ((now - t0) / MS_H); if (v > 25) return Math.min(v, 75); }
  return 62;
}

// Which driving day is it? Position first (when on the route), then the date.
function currentDay() {
  const now = Date.now(), today = localDate();
  const byDate = R.days.findIndex(d => d.date === today);
  const L = live.loc;
  if (L && L.off < 25) {
    for (let i = 0; i < R.days.length; i++) {
      const d = R.days[i];
      if (L.mile < d.endMile - 3) return i;
      if (L.mile < d.endMile + 3) {   // at an overnight stop: the next day once its date has come
        const next = R.days[i + 1];
        return next && (today >= next.date || byDate > i) ? i + 1 : i;
      }
    }
    return R.days.length - 1;
  }
  if (byDate >= 0) return byDate;
  if (now < tripStart()) return 0;
  // a day off between driving days: still the day that ended there
  for (let i = R.days.length - 1; i > 0; i--) if (R.days[i].date <= today) return i;
  return 0;
}

function tripPhase() {
  const now = Date.now();
  if (now < tripStart() - 6 * MS_H) return "before";
  if (now > tripEnd() + 12 * MS_H) return "after";
  return "during";
}

// Everything the Trip tab shows about where you are against the plan.
function progress() {
  const di = currentDay(), day = R.days[di], L = live.loc, now = Date.now();
  const out = { di, day, onRoute: !!(L && L.off < 15), mile: L ? L.mile : null, off: L ? L.off : null };
  if (L) {
    out.next = R.stops.find(s => s.timed && s.mile > L.mile + 0.5) || null;
    out.dayDone = Math.max(0, Math.min(day.miles, L.mile - day.startMile));
    out.dayLeft = Math.max(0, day.endMile - L.mile);
    const mph = cruiseMph();
    const restLeft = dayStops(di).filter(s => s.kind === "rest" && s.mile > L.mile + 1 && !S.arrivals[s.id]).reduce((a, s) => a + s.dwell, 0);
    out.eta = now + out.dayLeft / mph * MS_H + restLeft * MS_MIN;
    out.mph = mph;
    if (out.onRoute && L.mile >= day.startMile - 1 && L.mile <= day.endMile + 1) {
      const planned = plannedAtMile(L.mile, di);
      if (now > planned - 3 * MS_H && now < planned + 8 * MS_H) out.delta = now - planned;   // + behind, − ahead
    }
  }
  return out;
}

// Mark timed stops as reached when you pass within 2 miles of them.
function autoArrivals() {
  const L = live.loc;
  if (!L || L.off > 3) return;
  const di = currentDay();
  for (const s of dayStops(di)) {
    if (!s.timed || S.arrivals[s.id]) continue;
    if (Math.abs(s.mile - L.mile) < 2) { S.arrivals[s.id] = Date.now(); save(); }
  }
}

// ---------- checklists: items, their parts, what is done ----------
function prepItems(sec) {
  return sec.items.map(i => Object.assign({ key: sec.id + "." + i.id, sec: sec.id }, i))
    .concat((S.custom[sec.id] || []).map(customItem.bind(null, sec.id)));
}
// Your own items. A "buy" item is one part with the kinds of store that carry it, so the Shop page plans it
// like the rest ("-": no store kind, it goes under Elsewhere with a Find button). A shared link opens from the row.
function customItem(secId, c) {
  const it = { key: secId + ".c" + c.id, sec: secId, id: "c" + c.id, t: c.text, custom: c.id };
  if (c.kind === "buy") { it.parts = [{ id: "buy", t: c.text, at: c.at || "S" }]; it.tag = "To buy"; }
  if (c.url) it.act = { url: c.url, icon: "link", label: "Link" };
  return it;
}
function allPrepItems() { return PREP.flatMap(prepItems); }
function findItem(key) { return allPrepItems().find(i => i.key === key); }
function partGot(it, p) { return !!(S.checks[it.key] || S.got[it.key + "/" + p.id]); }
function setItem(key, on) {
  const it = findItem(key);
  S.checks[key] = !!on;
  for (const p of (it && it.parts) || []) { if (on) S.got[key + "/" + p.id] = true; else delete S.got[key + "/" + p.id]; }
  save();
}
function setPart(key, pid, on) {
  const it = findItem(key);
  if (!it) return;
  if (!on && S.checks[key]) for (const p of it.parts) S.got[key + "/" + p.id] = true;   // un-ticking one part of a done item
  if (on) S.got[key + "/" + pid] = true; else delete S.got[key + "/" + pid];
  S.checks[key] = it.parts.every(p => S.got[key + "/" + p.id]);
  save();
}
function prepStats() {
  const items = allPrepItems(), done = items.filter(i => S.checks[i.key]).length;
  return { done, total: items.length, left: items.length - done, pct: items.length ? Math.round(done / items.length * 100) : 0 };
}
// Things the app can see for itself get ticked for you.
function autoPrep() {
  const st = live.status || {}, d1 = R.days[0], today = localDate();
  let changed = false;
  const part = (key, pid, ok) => { if (ok && !S.got[key + "/" + pid]) { setPart(key, pid, true); changed = true; } };
  const item = (key, ok) => { if (ok && !S.checks[key]) { setItem(key, true); changed = true; } };
  part("docs.appready", "loc", !SIM && st.permission);
  part("docs.appready", "wx", typeof WX !== "undefined" && WX.fetched > 0);
  part("docs.appready", "map", S.mapSeen);
  item("veh.lodging", R.lodging.every(lodgeSet));
  if (today === d1.date) {
    item("morning.wxapp", typeof WX !== "undefined" && localDate(WX.fetched) === today);
    item("morning.track", !!st.tracking);
    item("morning.dogwalk", S.dogLog.some(e => e.type === "walk" && localDate(e.t) === today));
  }
  return changed;
}

// ---------- the sun: day or night at a place and time (for the theme and the weather pictures) ----------
function sunAlt(lat, lon, ms) {
  const rad = Math.PI / 180, d = ms / 86400e3 - 10957.5;          // days since 2000-01-01 12:00 UTC
  const g = (357.529 + 0.98560028 * d) * rad, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad, e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24, ha = (gmst * 15 + lon) * rad - ra;
  return Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha)) / rad;
}
function isNight(lat, lon, ms) { return sunAlt(lat, lon, ms) < -2; }
// Where the phone is, else where the plan says you are, else home.
function hereNow() {
  if (live.fix) return [live.fix.lat, live.fix.lon];
  const now = Date.now();
  if (now > tripStart() && now < tripEnd()) {
    const s = R.stops.filter(x => plannedAt(x) != null && plannedAt(x) <= now).pop();
    if (s) return [s.lat, s.lon];
  }
  return now >= tripEnd() ? [R.stops[R.stops.length - 1].lat, R.stops[R.stops.length - 1].lon] : [R.stops[0].lat, R.stops[0].lon];
}
// Light by day for sun glare, dark after dusk so the screen does not dazzle at night. More → Display overrides it.
let THEME = "";
function applyTheme() {
  const here = hereNow();
  const dark = S.theme === "dark" || (S.theme !== "light" && isNight(here[0], here[1], Date.now()));
  const name = dark ? "dark" : "light";
  document.documentElement.style.fontSize = [16, 18, 20][S.textSize || 0] + "px";
  if (name === THEME) return;
  THEME = name;
  document.documentElement.dataset.theme = name;
  if (bridge.setTheme) bridge.setTheme(dark);
}

// ---------- tracking that starts itself on driving days ----------
function autoTrack() {
  const st = live.status;
  if (SIM || !S.autoTrack || !st || st.tracking || !st.permission) return;
  const today = localDate(), di = R.days.findIndex(d => d.date === today);
  if (di < 0 || S.stoppedOn === today) return;
  const d = R.days[di], now = Date.now();
  if (now > d.depart + dayShift(di) - 45 * MS_MIN && now < d.arrive + dayShift(di) + 3 * MS_H) bridge.startTracking();
}
function trackingOn() { S.stoppedOn = ""; save(); bridge.startTracking(); }
function trackingOff() { S.stoppedOn = localDate(); save(); bridge.stopTracking(); }

// ---------- maps, phone ----------
function openUrl(u) { bridge.openUrl(u); }
function mapsNav(dest) { openUrl("https://www.google.com/maps/dir/?api=1&travelmode=driving&dir_action=navigate&destination=" + encodeURIComponent(dest)); }
function mapsPlace(q) { openUrl("https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q)); }
// Search around a point, or around the phone when no point is given.
function mapsNear(q, lat, lon) {
  if (SIM) return openUrl("https://www.google.com/maps/search/" + encodeURIComponent(q) + (lat != null ? `/@${lat},${lon},12z` : ""));
  openUrl(`geo:${lat != null ? lat + "," + lon : "0,0"}?q=${encodeURIComponent(q)}`);
}
function callPhone(p) { openUrl("tel:" + p); }
function fmtPhone(p) { const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(p); return m ? `(${m[1]}) ${m[2]}-${m[3]}` : p; }

// ---------- small UI helpers ----------
// Click handlers for generated HTML, kept per screen area so a redraw of one does not drop another's.
const H = {};
function handlers(scope) { const list = H[scope] = []; return fn => { list.push(fn); return `onclick="H.${scope}[${list.length - 1}](event)"`; }; }
function setHTML(el, html) { if (el._h !== html) { el.innerHTML = html; el._h = html; } }
function toast(msg, actionLabel, action) {
  const t = document.createElement("div"); t.className = "toast";
  const s = document.createElement("span"); s.textContent = msg; t.appendChild(s);
  if (actionLabel) { const b = document.createElement("button"); b.textContent = actionLabel; b.onclick = () => { t.remove(); action(); }; t.appendChild(b); }
  document.getElementById("toasts").appendChild(t);
  setTimeout(() => t.remove(), actionLabel ? 6000 : 2600);
}