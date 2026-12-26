// The shared live map: the app's own pages (Trip, Weather, Roads, Map) for anyone with the link, read-only.
// The page holds no data of its own. feed.bin (made after each position push, when the phone finds it over an hour old, and on GitHub's schedule if it runs, by the GitHub Action in
// tools/feed/build_feed.py) is encrypted; the key is the part of the link after the #, which browsers never send to a
// server. The app's code (app.js, weather.js, icons.js, roads.js and style.css, copied here when the site is published)
// does the maths and the look, so this page says and looks like what the app would. On a phone it is the app: pages
// with a photo header and tabs at the bottom. On a computer the app's column sits on the left and the map fills the rest.
// The big header scrolls away under the page and a one-line status bar takes its place; it comes back at the top.
"use strict";
const LINK_KEY = location.hash.slice(1);
const $ = id => document.getElementById(id);
const PING_MIN = 2;                      // re-read the feed this often (minutes)
let FEED = null, MAPV = null, lay = {}, follow = true, booted = false, lastErr = "";
let MAP = null;                          // the same map under the name roads.js draws on
let TAB = "trip", wxDay = null, viewDay = null, viewed = false;   // wxDay: the Weather page's day (roads.js sets it too, as in the app)
const WIDE = () => innerWidth >= 900;

// ---------- the feed ----------
async function readFeed() {
  // no-cache: ask every time, but an unchanged feed comes back as a 304 with no body (it changes every 30 minutes)
  const r = await fetch("feed.bin", { cache: "no-cache" });
  if (!r.ok) throw new Error("feed " + r.status);
  const b = new Uint8Array(await r.arrayBuffer());
  if (String.fromCharCode(b[0], b[1], b[2]) !== "RT1") throw new Error("not a feed");
  const raw = Uint8Array.from(atob(LINK_KEY.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - LINK_KEY.length % 4) % 4)), c => c.charCodeAt(0));
  const k = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(3, 15), additionalData: b.slice(0, 3) }, k, b.slice(15));
  const text = await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  return JSON.parse(text);
}
// The site's own files carry the version site_files.sh put on this script (?v=...): GitHub Pages lets browsers keep a file
// for 10 minutes without asking, so without it a plain reload after an update still ran the old code.
const ASSET_V = new URL(document.currentScript.src).search;
function loadScript(src) {
  return new Promise((ok, bad) => { const s = document.createElement("script"); s.src = src + ASSET_V; s.onload = ok; s.onerror = () => bad(new Error(src)); document.body.appendChild(s); });
}

// Put the feed where the app's code looks for things: the route, the forecast, the alerts, the phone's position.
function useFeed(f) {
  FEED = f;
  if (!booted) window.ROUTE = f.route; else Object.assign(R, f.route);
}
function applyFeed() {
  const f = FEED;
  if (f.wx && f.wx.ids && f.wx.ids.join() === R.stops.map(s => s.id).join()) { WX.data = f.wx.data; WX.fetched = f.wx.fetched; }
  if (f.alerts) { WX.alerts = f.alerts.list; WX.alertsFetched = f.alerts.fetched; }
  if (f.roads && window.roadApply) roadApply(f.roads);
  // Wyoming's camera pictures: the phone reads WYDOT's page itself; here the Action read it (see build_feed fetch_wycams)
  if (f.wycams && typeof WY !== "undefined") for (const [site, urls] of Object.entries(f.wycams.sites || {})) {
    if (WY[site] && WY[site].urls.join() === urls.join()) continue;
    WY[site] = { urls, t: f.wycams.fetched, busy: false };
    for (const k of Object.keys(IMG)) if (k.startsWith("WY-" + site + "#")) delete IMG[k];
  }
  S.departAt = (f.loc && f.loc.departAt) || {};
  // Near home the feed has no coordinates (lat null, home true): the page says "In Kirkland" and draws no dot.
  live.home = !!(f.loc && f.loc.lat == null);
  const L = f.loc && f.loc.lat != null ? f.loc : null, age = L ? Date.now() - L.t : Infinity;
  const t0 = tripStart() - 12 * MS_H, t1 = tripEnd() + 24 * MS_H;
  live.track = (f.track || []).filter(p => p[0] >= t0 && p[0] <= t1).map(p => [p[0], p[1], p[2], 10, -1]);
  live.trackMiles = 0;
  for (let i = 1; i < live.track.length; i++) live.trackMiles += hav(live.track[i - 1][1], live.track[i - 1][2], live.track[i][1], live.track[i][2]);
  // A position counts as "now" for 20 minutes; after that it is shown as where they were last seen.
  live.fix = L && age < 20 * MS_MIN ? { t: L.t, lat: L.lat, lon: L.lon, acc: L.acc, speed: L.mph != null && L.mph >= 0 ? L.mph / 2.23694 : -1, bearing: L.bearing } : null;
  live.loc = live.fix ? locate(L.lat, L.lon) : null;
  live.status = { tracking: !!(L && L.tracking && live.fix), permission: true, gpsEnabled: true, points: live.track.length, fix: live.fix };
  live.speedMph = live.fix && L.mph >= 0 ? L.mph : null;
}

// ---------- small pieces (the app's, from views.js) ----------
function theme() {
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  return dark;
}
const tzOf = s => (s && s.tz) || "PST";
const city = s => s.split(",")[0];
const dayShort = d => d.title.split(" · ")[0];
const dayDate = d => d.title.split(" · ")[1];
const pad2 = n => String(n).padStart(2, "0");
const KIND_ICON = { depart: "car", rest: "fuel", overnight: "bed", arrive: "pin" };
function when(t, tz) { return t == null ? "" : `${fmtDay(t, tz)}, ${fmtTime(t, tz)}`; }
function span(a, b, tz) {
  if (a == null) return "";
  if (b == null || Math.abs(b - a) < 20 * MS_MIN) return when(a, tz);
  return fmtDay(a, tz) === fmtDay(b, tz) ? `${fmtDay(a, tz)}, ${fmtTime(a, tz, false)}–${fmtTime(b, tz)}` : `${when(a, tz)} – ${when(b, tz)}`;
}
function durShort(ms) {
  ms = Math.abs(ms);
  const d = Math.floor(ms / 86400e3), h = Math.floor(ms % 86400e3 / MS_H), m = Math.round(ms % MS_H / MS_MIN);
  return d ? `${d}d ${h}h` : h ? `${h}h ${pad2(m)}m` : `${m}m`;
}
function tempColor(f) { return f < 0 ? "#6d28d9" : f < 15 ? "#1d4ed8" : f < 32 ? "#0369a1" : f < 45 ? "#0f766e" : "#b45309"; }
function roadLink(st) { return (R.roadLinks || []).find(l => l.state === st); }
function heroImg(tab, name) {   // the app's photos, linked from the feed (see build_feed PHOTOS)
  const el = document.querySelector(`#hero-${tab} .hero-img`), p = (FEED.photos || {})[name];
  if (p && el.dataset.img !== name) { el.dataset.img = name; el.style.backgroundImage = `url("${p.src}")`; }
}
function heroBody(tab, html) { setHTML(document.querySelector(`#hero-${tab} .hero-body`), html); }
function dayChips(sel, on, pick, lvOf, sub) {
  return `<div class="chips" role="tablist">${R.days.map((d, i) => `<button class="chip ${i === sel ? "on" : ""}" role="tab" aria-selected="${i === sel}" ${on(() => pick(i))}>
    <i class="lvdot lv${lvOf(i)}"></i>${esc(dayShort(d))} · ${esc(sub(d))}</button>`).join("")}</div>`;
}
function openSheet(html) { $("sheetBody").innerHTML = html; $("sheet").hidden = false; }   // closes on a tap outside or Esc
function closeSheet() { $("sheet").hidden = true; $("sheetBody").innerHTML = ""; }
addEventListener("keydown", e => { if (e.key === "Escape" && !$("sheet").hidden) closeSheet(); });

// ---------- the speed, or something kinder ----------
// Over 60 mph the page never says the number, here or in any label: it says one of these instead (this page only, not the app).
const FAST_MPH = 60;
const FAST_WORDS = [
  "A perfectly reasonable, safe, and legal speed",
  "Exactly the speed limit ;)",
  "Dashing through the snow (responsibly)",
  "On Dasher! On Dancer! On cruise control!",
  "Officer, the reindeer were driving",
  "Still on the nice list. Probably.",
  "Ho ho whoa",
  "Fueled by cocoa and Christmas cheer",
  "Santa-on-a-deadline speed",
  "Rudolph has requested a seat belt",
  "It's the most wonderful mile of the year",
  "Making spirits bright, and good time",
  "Santa's sleigh called. It wants a rematch.",
  "Yippee-ki-yay, mile marker!",
  "Buddy the Elf, what's your favorite speed?",
  "Where we're going, we still need roads",
  "Kessel Run pace, with more snacks",
  "Not quite ludicrous speed",
  "I feel the need, the need for cruise control",
  "This is the way. Briskly.",
];
const fast = { t: null, i: -1 };          // t: the position the phrase was picked for (null at 60 or less)
function speedWords(mph, t) {             // null when the plain number is fine
  if (!(mph > FAST_MPH)) { fast.t = null; return null; }
  if (fast.t !== t) {                     // a new position, or just past 60: pick anew, never the same one twice running
    fast.t = t;
    const n = FAST_WORDS.length;
    fast.i = fast.i < 0 ? Math.floor(Math.random() * n) : (fast.i + 1 + Math.floor(Math.random() * (n - 1))) % n;
  }
  return FAST_WORDS[fast.i];
}

// ---------- the Real-time button: a small sleigh game (game.js, fetched only when it is asked for) ----------
let gameLoad = null;
async function openGame() {
  try {
    if (!window.SleighGame) await (gameLoad = gameLoad || loadScript("game.js"));
    await SleighGame.open({ onClose: () => { const b = document.querySelector("#nav [data-game]"); if (b) b.focus(); } });
  } catch (e) { gameLoad = null; toast("Couldn't load it. Check the connection."); }
}

// ---------- where they are, in one line (the bar that replaces the header on scroll, and the map card) ----------
function status() {
  const L0 = FEED.loc, L = L0 && L0.lat != null ? L0 : null, P = progress(), phase = tripPhase(), now = Date.now();
  const dot = live.fix ? (live.speedMph > 5 ? "go" : "idle") : "off";
  let head;
  const words = live.fix ? speedWords(live.speedMph, live.fix.t) : null;
  if (words) head = words;
  else if (live.fix) head = live.speedMph > 5 ? `Driving · ${Math.round(live.speedMph)} mph` : "Stopped";
  else if (live.home && phase !== "before" && now - L0.t < 60 * MS_MIN) head = `In ${city(R.days[0].from)}`;
  else if (L && phase !== "before") head = `Last seen ${ago(L.t)}`;
  else if (phase === "before") head = `Leaves in ${durShort(tripStart() - now)}`;
  else if (phase === "during") head = `${dayShort(R.days[P.di])} of ${R.days.length}`;
  else head = "Arrived";
  const mile = live.loc ? live.loc.mile : L ? locate(L.lat, L.lon).mile : phase === "after" ? R.totalMiles : 0;
  return { dot, head, fun: !!words, mile, pct: Math.max(0, Math.min(1, mile / R.totalMiles)) };
}
function renderMini() {
  const s = status();
  setHTML($("mini"), `<div class="row"><i class="sdot ${s.dot}"></i><b class="grow${s.fun ? " fun" : ""}">${esc(s.head)}</b>
    <span class="small muted num">${Math.round(s.mile).toLocaleString()} of ${Math.round(R.totalMiles).toLocaleString()} mi</span></div>
    <div class="minibar"><i style="width:${(s.pct * 100).toFixed(1)}%"></i>${R.days.slice(0, -1).map(d => `<b style="left:${(d.endMile / R.totalMiles * 100).toFixed(1)}%"></b>`).join("")}</div>`);
}
// The big header scrolls away under the page; once it's gone, the one-line bar shows. Back at the top, the header is back.
function onScroll() {
  const t = $("tab-" + TAB), hero = t && t.querySelector(".hero");
  $("mini").classList.toggle("on", !!hero && t.scrollTop > hero.offsetHeight - 72);
}

// ---------- navigation ----------
const TABS = [["trip", "Trip", "trip"], ["weather", "Weather", "weather"], ["roads", "Roads", "road"], ["map", "Map", "map"]];
function show(tab) {
  if (tab === "map" && WIDE()) tab = "trip";   // on a computer the map is always there
  TAB = tab;
  document.body.dataset.tab = tab;
  document.querySelectorAll(".tab").forEach(s => s.hidden = s.id !== "tab-" + tab);
  renderAll();
  // on a phone the map was made while its tab was hidden, so it has no size until now: size it, then frame the trip once
  if (tab === "map") setTimeout(() => { MAPV.invalidateSize(); if (!viewed) { viewed = true; firstView(); } }, 30);
  onScroll();
}
function renderNav() {
  const wc = wxCounts(tripPhase() === "during" ? currentDay() : null), n = wc.high || wc.mod, rb = roadBadge();
  setHTML($("nav"), TABS.map(([id, label, icon]) => {
    const badge = id === "weather" && n ? `<i class="badge ${wc.high ? "" : "amber"}">${n}</i>` : id === "roads" && rb.n ? `<i class="badge ${rb.high ? "" : "amber"}">${rb.n}</i>` : "";
    return `<button data-tab="${id}" class="${TAB === id ? "on" : ""} ${id === "map" ? "maponly" : ""}" aria-label="${label}" aria-current="${TAB === id ? "page" : "false"}"><span class="nico">${ic(icon)}</span>${label}${badge}</button>`;
  }).join("") + `<button data-game class="rtbtn" aria-haspopup="dialog"><span class="nico">${ic("gps")}</span>Real-time</button>`);
  $("nav").querySelector("[data-game]").onclick = openGame;
  $("nav").querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { $("tab-" + b.dataset.tab) && ($("tab-" + b.dataset.tab).scrollTop = 0); show(b.dataset.tab); });
}
// Show a place on the map: on a phone that means going to the Map tab.
function mapTo(la, lo, z) {
  follow = false; viewed = true;
  if (!WIDE() && TAB !== "map") show("map");
  setTimeout(() => { MAPV.invalidateSize(); MAPV.setView([la, lo], z, { animate: false }); }, 40);
  renderMapBar();
}

// ---------- Trip ----------
function stopRow(s, P, w, lv, on, today) {   // views.js stopRow, read-only
  const passed = today && P.mile != null && s.mile < P.mile - 0.5, isNext = today && P.next && P.next.id === s.id;
  const pl = plannedAt(s), key = KIND_ICON[s.kind], haz = w.showHaz;
  let tags = "";
  if (s.kind === "rest") tags += `<span class="tag rest">${ic("coffee")}${s.dwell} min</span>`;
  if (s.kind === "tz") tags += `<span class="tag tz">${ic("clock")}+1 h · ${s.tz}</span>`;
  if (haz) tags += `<span class="tag lv${haz.lv}">${ic(HAZ_ICON[haz.k])}${esc(haz.what)}</span>`;
  const body = `<button class="b" ${on(() => mapTo(s.lat, s.lon, 11))}><div class="n">${esc(s.name)}</div>${tags ? `<div class="tags">${tags}</div>` : ""}</button>`;
  return `<li class="${passed ? "passed" : ""} ${isNext ? "next" : ""} ${key ? "key " + s.kind : ""} lv${lv}">
    <div class="t">${s.timed ? fmtTime(pl, s.tz, false).replace(/ (AM|PM)/, "") : ""}<small>${s.timed ? fmtTime(pl, s.tz, false).slice(-2) + " " + s.tz : ""}</small></div>
    <div class="rail"><span class="dot">${key ? ic(key) : ""}</span></div>${body}
    <div class="wx ${w.live ? "" : "plan"}">${w.kind ? wxGlyph(w.kind, w.night) : ""}${w.temp != null ? Math.round(w.temp) + "°" : ""}</div></li>`;
}
function renderTrip() {
  const on = handlers("trip"), P = progress(), phase = tripPhase(), now = Date.now(), st = status();
  const cur = R.days[P.di], exp = expectedTimes();
  heroImg("trip", "d" + ((phase === "before" ? 0 : phase === "after" ? R.days.length - 1 : P.di) + 1));

  // header: as the app's, with who-is-where in the pill
  const pill = phase === "before" && !live.fix ? `Updated ${ago(FEED.made)}` : st.head;   // before the trip the header has the countdown
  let hb = `<div class="top"><span class="pill${st.fun ? " fun" : ""}"><i class="dot ${st.dot === "go" ? "" : st.dot === "idle" ? "wait" : "off"}"></i>${esc(lastErr ? "Offline · " + pill : pill)}</span>`;
  if (P.delta != null) {
    const m = Math.abs(P.delta);
    hb += m < 5 * MS_MIN ? `<span class="pill good">On time</span>` : P.delta > 0 ? `<span class="pill ${m > 30 * MS_MIN ? "warn" : ""}">${durShort(m)} behind</span>` : `<span class="pill good">${durShort(m)} ahead</span>`;
  }
  hb += `</div>`;
  const strip = `<div class="strip" aria-hidden="true">${R.days.map((d, i) => {
      const frac = P.mile == null ? (phase === "after" ? 1 : 0) : Math.max(0, Math.min(1, (P.mile - d.startMile) / d.miles));
      return `${i === 0 ? `<div class="node ${frac > 0 ? "done" : ""}"><b></b><span>${esc(city(d.from)).slice(0, 3).toUpperCase()}</span></div>` : ""}
        <div class="seg lv${dayLevel(i)}"><i style="width:${frac * 100}%"></i></div>
        <div class="node ${frac >= 1 ? "done" : ""}"><b></b><span>${esc(city(d.to)).slice(0, 3).toUpperCase()}</span></div>`; }).join("")}</div><div style="height:1.3rem"></div>`;
  if (P.mile != null && phase !== "after" && P.next) {
    const n = P.next, e = exp[n.id];
    hb += `<div class="eyebrow">${esc(dayShort(cur))} · next${n.kind === "rest" ? " · rest stop" : n.kind === "overnight" ? " · tonight" : ""}</div>
      <div class="h-title">${esc(n.name)}</div>
      <div class="h-sub num">${Math.round(n.mile - P.mile)} mi · ${fmtTime(e.t, n.tz)}</div>
      <div class="dayline" aria-hidden="true"><div class="track"></div><div class="done" style="width:${P.dayDone / cur.miles * 100}%"></div>
        ${dayStops(P.di).filter(s => s.timed && s.mile > cur.startMile && s.mile < cur.endMile).map(s => `<i class="tick ${s.kind === "rest" ? "rest" : ""}" style="left:${(s.mile - cur.startMile) / cur.miles * 100}%"></i>`).join("")}
        <div class="me" style="left:${Math.max(3, Math.min(97, P.dayDone / cur.miles * 100))}%">${ic("nav")}</div></div>
      <div class="small num" style="font-weight:650;margin-top:.15rem">${Math.round(P.dayLeft)} mi to ${esc(city(cur.to))} · ETA ${fmtTime(P.eta, cur.arriveTz)}</div>`;
  } else if (phase === "before") {
    hb += `<div class="eyebrow">${esc(city(R.days[0].from))} → ${esc(city(R.days[R.days.length - 1].to))} · ${R.totalMiles.toLocaleString()} mi</div>
      <div class="h-big num">${durShort(tripStart() - now)}</div>
      <div class="h-sub">${fmtDay(tripStart(), R.days[0].departTz)} · ${fmtTime(tripStart(), R.days[0].departTz, false)}</div>${strip}`;
  } else if (phase === "after") {
    hb += `<div class="eyebrow">${esc(city(R.days[0].from))} → ${esc(city(R.days[R.days.length - 1].to))}</div><div class="h-big">Arrived</div><div class="h-sub">${Math.round(live.trackMiles).toLocaleString()} mi recorded</div>${strip}`;
  } else {
    hb += `<div class="eyebrow">${esc(cur.title)}</div><div class="h-title">${esc(city(cur.from))} → ${esc(city(cur.to))}</div>
      <div class="h-sub">Leave ${fmtTime(cur.depart + dayShift(P.di), cur.departTz, false)} · ${cur.miles} mi</div>${strip}`;
  }
  heroBody("trip", hb);

  // page: as the app's: the day, its warnings folded into one row (roads.js warnCard), then the day's timeline
  let h = "";
  if (P.mile != null && !P.onRoute) h += `<div class="banner"><span class="bi">${ic("alert")}</span><span><div class="h">${Math.round(P.off)} mi off route</div><div class="w">Numbers use the nearest point on I-90</div></span></div>`;
  const di = viewDay == null ? (phase === "during" ? P.di : 0) : viewDay, day = R.days[di];
  const stops = dayStops(di).filter(s => s.kind !== "via"), lv = stopLevels(di), dwell = stops.reduce((a, s) => a + (s.dwell || 0), 0);
  h += dayChips(di, on, i => { viewDay = i; renderTrip(); }, i => Math.max(dayLevel(i), roadDayLevel(i)), d => dayDate(d).split(" ")[0]);
  if (phase !== "after") h += warnCard(di, on);
  h += `<div class="card"><div class="title">${esc(city(day.from))} → ${esc(city(day.to))}</div>
    <div class="stats small" style="margin-top:.35rem"><span class="stat">${ic("road")}${day.miles} mi</span><span class="stat">${ic("clock")}${durShort(day.arrive - day.depart - dwell * MS_MIN)}</span>
      ${dwell ? `<span class="stat">${ic("coffee")}${dwell} min</span>` : ""}</div>
    <div class="row" style="margin-top:.6rem"><span class="muted small" style="font-weight:700">Leave</span><b class="num">${fmtTime(day.depart + dayShift(di), day.departTz, false)}</b>
      <span class="grow"></span><span class="muted small" style="font-weight:700">Arrive</span><b class="num">${fmtTime(day.arrive + dayShift(di), day.arriveTz, false)}</b></div><ul class="tl">`;
  let wasNight = null, lastHaz = "";
  for (const s of stops) {
    const w = wxFor(s, exp), hz = w.haz.find(x => x.lv >= 2);
    w.showHaz = hz && hz.k !== lastHaz ? hz : null;
    lastHaz = hz ? hz.k : "";
    if (wasNight != null && w.night !== wasNight && w.t != null) h += `<li class="sun"><div></div><div class="rail"></div><div class="b">${ic(w.night ? "sunset" : "sunrise", "sm")}${w.night ? "Dark from here" : "Daylight"}</div><div></div></li>`;
    if (w.t != null) wasNight = w.night;
    h += stopRow(s, P, w, lv[s.id] || 0, on, phase === "during" && di === P.di);
  }
  h += `</ul></div>`;
  h += `<div class="credits center" style="margin:.5rem 0 1rem">Weather: Open-Meteo, National Weather Service · Roads: state DOT 511 sites · Map © OpenStreetMap contributors<br>
    Photos from Wikimedia Commons: ${Object.values(FEED.photos || {}).map(c => `<a href="${esc(c.page)}" target="_blank" rel="noopener noreferrer">${esc(c.title)}</a> (${esc(c.by)}, ${esc(c.lic)})`).join(" · ")}</div>`;
  setHTML($("page-trip"), h);
}

// ---------- Weather (the app's Weather page, views.js renderWeather, without its refresh button) ----------
function alertSheet(a) {
  openSheet(`<div class="title">${esc(a.event)}</div>
    <div class="chipwrap" style="margin:.5rem 0"><span class="tag lv${a.lv}">${esc(a.severity)}</span><span class="tag">${ic("pin")}${esc(legName(a))}</span>
      ${a.ends ? `<span class="tag">${ic("clock")}until ${fmtDay(a.ends, a.from.tz)} ${fmtTime(a.ends, a.from.tz)}</span>` : ""}</div>
    ${a.headline ? `<div style="font-weight:650">${esc(a.headline)}</div>` : ""}<pre>${esc((a.desc || "") + (a.instr ? "\n\n" + a.instr : ""))}</pre>`);
}
function wxGroups(di) {   // a day's warnings, one per kind of trouble, each listing the stretches it covers
  const out = [];
  for (const l of wxLegs()) {
    if (l.day !== di || l.lv < 2) continue;
    let g = out.find(x => x.k === l.k);
    if (!g) out.push(g = { k: l.k, lv: 0, segs: [] });
    if (l.lv > g.lv) Object.assign(g, { lv: l.lv, what: l.what, how: l.how });
    g.segs.push(l);
  }
  return out.sort((a, b) => b.lv - a.lv);
}
function hazAhead() {
  const L = live.loc;
  if (!(WX.data && tripPhase() === "during" && L && progress().onRoute)) return undefined;
  const di = currentDay();
  return [...wxLegs().filter(l => l.day === di && l.lv >= 2), ...alertLegs().filter(a => a.days.includes(di) && a.lv >= 2)]
    .filter(l => l.to.mile > L.mile + 1).sort((a, b) => a.from.mile - b.from.mile || b.lv - a.lv);
}
const aheadWhen = l => l.from.mile <= live.loc.mile + 1 ? "Now" : "In " + Math.round(l.from.mile - live.loc.mile) + " mi";
function renderWeather() {
  const on = handlers("weather"), from = tripPhase() === "during" ? currentDay() : 0;
  const all = wxCounts(tripPhase() === "during" ? currentDay() : null);
  const n = R.days.reduce((a, d, i) => a + (i >= from ? wxGroups(i).length + alertLegs().filter(x => x.days.includes(i)).length : 0), 0);
  heroImg("weather", "weather");
  if (wxDay == null || wxDay < from) { const first = R.days.findIndex((d, i) => i >= from && dayLevel(i) > 0); wxDay = first >= 0 ? first : from; }
  const di = wxDay, exp = expectedTimes();
  const bad = R.days.map((d, i) => i).filter(i => i >= from && dayLevel(i) > 0);
  const L = live.loc, ahList = hazAhead(), ahead = ahList && (ahList[0] || null);
  heroBody("weather", `<div class="top"><span class="pill">${WX.fetched ? "Updated " + ago(WX.fetched) : "No forecast yet"}</span></div>
    <div class="row" style="align-items:flex-end"><div class="grow">${ahead !== undefined ? `<div class="eyebrow">${ahead ? aheadWhen(ahead) : "Today"}</div>` : ""}
      <div class="h-title">${!WX.data ? "Weather" : ahead ? esc(ahead.what || ahead.event) : ahead === null ? "Clear ahead" : n ? `${n} warning${n > 1 ? "s" : ""}` : "Clear run"}</div>
      <div class="h-sub">${!WX.data ? "Comes with the next update" : ahead ? (ahead.from.mile <= L.mile + 1 ? "until " + esc(city(ahead.to.name)) : esc(legName(ahead))) : ahead === null ? "to " + esc(city(R.days[from].to)) : n ? bad.map(i => dayShort(R.days[i])).join(" · ") : "Nothing in the way"}</div></div>
      ${WX.data ? `<div style="filter:drop-shadow(0 1px 3px rgba(0,0,0,.6))">${wxGlyph(all.legs.some(l => l.k === "snow") ? "snow" : n ? "cloud" : "partly", false, "big")}</div>` : ""}</div>`);

  let h = dayChips(di, on, i => { wxDay = i; renderWeather(); }, dayLevel, d => dayDate(d).split(" ")[0]);
  if (!WX.data) return setHTML($("page-weather"), h + `<div class="banner ok"><span class="bi">${ic("refresh")}</span><span><div class="h">No forecast yet</div><div class="w">It comes with the next update</div></span></div>`);
  const al = alertLegs().filter(a => a.days.includes(di)), legs = wxLegs().filter(l => l.day === di);
  for (const a of al) h += `<button class="banner lv${a.lv}" ${on(() => alertSheet(a))}><span class="bi">${ic("alert")}</span><span class="grow"><div class="h">${esc(a.event)}</div>
    <div class="w">${esc(legName(a))}${a.ends ? ` · until ${fmtDay(a.ends, a.from.tz)} ${fmtTime(a.ends, a.from.tz, false)}` : ""}</div></span>${ic("chev")}</button>`;
  for (const g of wxGroups(di)) h += `<div class="banner lv${g.lv}"><span class="bi">${ic(HAZ_ICON[g.k])}</span><span class="grow"><div class="h">${esc(g.what)} <span class="w">· ${esc(g.how)}</span></div>
    ${g.segs.slice(0, 4).map(l => `<div class="w num">${fmtTime(l.t1, l.from.tz, false)}${l.t2 !== l.t1 ? "–" + fmtTime(l.t2, l.to.tz, false) : ""} · ${esc(legName(l))}</div>`).join("")}</span></div>`;
  if (!al.length && !legs.some(l => l.lv >= 2)) h += `<div class="banner ok"><span class="bi">${ic("check")}</span><span><div class="h">No warnings</div><div class="w">${esc(dayShort(R.days[di]))}, at the hours they'll be there</div></span></div>`;
  const rows = dayStops(di).filter(s => s.timed || s.kind === "tz").map(s => ({ s, w: wxFor(s, exp) }));
  const temps = rows.flatMap(r => r.w.temp != null ? [r.w.temp, r.w.live ? r.w.feels : r.w.temp] : []);
  const lo = Math.min(...temps) - 3, hi = Math.max(...temps) + 3, lv = stopLevels(di);
  const pos = f => Math.max(14, Math.min(86, (f - lo) / (hi - lo || 1) * 72 + 14));
  h += `<div class="card" style="padding-top:.3rem;padding-bottom:.3rem">${rows.map(({ s, w }) => `<button class="wxrow lv${lv[s.id] || 0}" ${on(() => mapTo(s.lat, s.lon, 10))}>
      <div class="t">${w.t != null ? fmtTime(w.t, s.tz, false).replace(/ (AM|PM)/, "") : ""}<small>${w.t != null ? fmtTime(w.t, s.tz, false).slice(-2) + " " + s.tz : ""}</small></div>
      ${w.kind ? wxGlyph(w.kind, w.night) : "<span></span>"}
      <div style="min-width:0"><div class="n">${esc(s.name)}</div><div class="sub">${w.live ? `<span>${ic("wind")} ${Math.round(w.gust)} mph</span>${w.pop ? `<span>${ic("drop")} ${w.pop}%</span>` : ""}` : w.kind ? "From the plan" : ""}</div></div>
      <div class="tbar">${w.temp != null ? `${w.live ? `<i style="left:${pos(Math.min(w.feels, w.temp))}%;width:${Math.abs(pos(w.temp) - pos(w.feels))}%;background:${tempColor(w.temp)}"></i>` : ""}<b style="left:clamp(1.3rem, ${pos(w.temp)}%, calc(100% - 1.3rem));background:${tempColor(w.temp)}">${Math.round(w.temp)}°</b>` : ""}</div></button>`).join("")}</div>`;
  const later = alertLegs(true);
  if (later.length) h += `<button class="chip quiet" ${on(() => openSheet(`<div class="title" style="margin-bottom:.5rem">Ending before they arrive</div>${later.map(a => `<div class="set"><div class="grow"><b>${esc(a.event)}</b><span>${esc(legName(a))} · until ${fmtDay(a.ends, a.from.tz)} ${fmtTime(a.ends, a.from.tz)}</span></div></div>`).join("")}`))}>${later.length} alert${later.length > 1 ? "s" : ""} end before they arrive${ic("chev")}</button>`;
  h += `<div class="credits center" style="margin-top:.75rem">Open-Meteo · National Weather Service</div>`;
  setHTML($("page-weather"), h);
}

// ---------- Roads (the app's Roads page, roads.js renderRoads, without its refresh button) ----------
function renderRoadsPage() {
  const on = handlers("roads"), P = progress(), phase = tripPhase(), from = phase === "during" ? P.di : 0;
  if (roadDay == null || (phase === "during" && roadDay < from)) roadDay = from;
  const di = roadDay, d = R.days[di], ahead = roadAhead(), top = ahead[0];
  const sv = Object.values(RD.states), lastOk = Math.max(0, ...sv.map(s => s.t || 0));
  const fails = Object.entries(RD.states).filter(([, s]) => s.ok === false).map(([st]) => st);
  heroImg("roads", "d1");
  heroBody("roads", `<div class="top"><span class="pill">${lastOk ? "Checked " + ago(lastOk) : "Not checked yet"}</span></div>
    <div class="eyebrow">${phase === "during" ? "Road ahead" : esc(dayShort(R.days[from]))}</div>
    <div class="h-title">${top ? esc(headline(top)) : RD.checked ? "No trouble reported" : "Roads"}</div>
    <div class="h-sub">${top ? `${top.st} · ${where(top.m, top.m2)} ${esc(nearPlace(top.m))}${ahead.length > 1 ? ` · +${ahead.length - 1} more` : ""}` : RD.checked ? "Closures, chain laws and crashes show here" : "Comes with the next update"}</div>`);

  let h = `<div class="seg" role="tablist">${[["reports", "Reports", dayReports(di, 2).filter(serious).length], ["cams", "Cameras", CAMS.filter(c => c.m >= d.startMile && c.m < d.endMile).length]].map(([id, t, n]) =>
    `<button class="${roadSeg === id ? "on" : ""}" role="tab" aria-selected="${roadSeg === id}" ${on(() => { roadSeg = id; renderRoadsPage(); })}>${ic(id === "cams" ? "cam" : "road")}${t}<span class="n">${n}</span></button>`).join("")}</div>`;
  h += dayChips(di, on, i => { roadDay = i; renderRoadsPage(); }, roadDayLevel, x => x.states.join(" "));
  if (roadSeg === "reports") {
    const reps = dayReports(di), big = reps.filter(serious), minor = dayMinor(di);
    h += `<div class="card">${roadBar(di, reps)}</div>`;
    if (!RD.checked) h += `<div class="banner ok"><span class="bi">${ic("refresh")}</span><span><div class="h">No road reports yet</div><div class="w">They come with the next update</div></span></div>`;
    else if (!big.length) h += `<div class="banner ok"><span class="bi">${ic("check")}</span><span><div class="h">Nothing serious reported</div><div class="w">${esc(dayShort(d))} · ${d.states.join(", ")}</div></span></div>`;
    h += big.map(r => repBanner(r, on)).join("");
    if (minor.length) h += `<button class="chip quiet" style="margin-bottom:.75rem" ${on(() => minorSheet(di))}>${ic("cone")}${minor.length} minor: work zones, off-road closures, notices${ic("chev")}</button>`;
    h += `<div class="chipwrap" style="margin-bottom:.75rem">${d.states.map(st => {
      const s = RD.states[st], bad = s && s.ok === false, url = (allReports().find(r => r.st === st && r.url) || {}).url || (roadLink(st) || {}).url;
      return `<button class="chip ${bad ? "flag" : ""}" ${on(() => url && openUrl(url))}><i class="lvdot ${bad ? "lv2" : s ? "" : "lv0"}"></i>${st}${s && s.t ? " · " + ago(s.t).replace(" ago", "") : ""}${ic("link")}</button>`;
    }).join("")}</div>`;
    const dayFails = fails.filter(st => d.states.includes(st));
    if (dayFails.length) h += `<div class="credits center">Couldn't reach ${dayFails.join(", ")} last time; showing the last reading.</div>`;
  } else {
    const here = phase === "during" && P.onRoute && di === P.di ? P.mile : null;
    let cams = CAMS.filter(c => c.m >= d.startMile && c.m < d.endMile);
    if (here != null) cams = cams.filter(c => c.m >= here - 3);
    h += `<div class="camgrid">${cams.map(c => `<button class="cam" ${on(() => camSheet(c.id))}>${camPh(c)}
      <div class="cn">${esc(camName(c))}</div><div class="cm">${c.st} · ${here != null ? where(c.m) : "mile " + Math.round(c.m)}</div></button>`).join("")}</div>`;
    if (!cams.length) h += `<div class="banner ok"><span class="bi">${ic("check")}</span><span><div class="h">No more cameras today</div></span></div>`;
    h += `<div class="credits center" style="margin-top:.75rem">Live pictures from each state's DOT</div>`;
  }
  setHTML($("page-roads"), h);
  if (TAB === "roads") fillCams();
}

// ---------- Map ----------
function initMap() {
  MAPV = MAP = L.map("map", { zoomControl: false, maxZoom: 17, zoomSnap: .5 });   // half steps: the route fills more of a wide map
  firstView();
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 17, attribution: "© OpenStreetMap contributors", className: "osmtiles" }).addTo(MAPV);
  const line = R.pts.map(p => [p[0], p[1]]);
  L.polyline(line, { color: "#fff", weight: 9, opacity: .9 }).addTo(MAPV);
  L.polyline(line, { color: "#2f7df6", weight: 5 }).addTo(MAPV);
  lay.haz = L.layerGroup().addTo(MAPV);
  lay.track = L.polyline([], { weight: 5 }).addTo(MAPV);
  lay.me = null;
  for (const s of R.stops) {
    if (s.kind === "via") continue;
    const key = KIND_ICON[s.kind], size = key ? 26 : 14, bg = s.kind === "rest" ? "#16a34a" : key ? "#0b1622" : s.kind === "tz" ? "#7c3aed" : "#2f7df6";
    L.marker([s.lat, s.lon], { icon: L.divIcon({ className: "", iconSize: [size, size], html: `<div class="stopmk" style="width:${size}px;height:${size}px;background:${bg}">${key ? ic(key) : ""}</div>` }), keyboard: false })
      .bindTooltip(`${esc(s.name)}${plannedAt(s) != null ? " · " + esc(when(plannedAt(s), tzOf(s))) : ""}`, { direction: "top" }).addTo(MAPV);
  }
  MAPV.on("dragstart", () => { follow = false; renderMapBar(); });
}
function firstView() {   // the map needs a view before its lines can be drawn
  const P = progress();
  if (live.fix) MAPV.setView([live.fix.lat, live.fix.lon], 8);
  // a phone is too narrow for the whole route to say much (as in the app): it starts on today's leg
  else MAPV.fitBounds((tripPhase() === "during" || !WIDE() ? dayStops(currentDay()) : R.stops).map(s => [s.lat, s.lon]), { padding: [30, 30] });
}
// The last known position: an elf at the wheel. The dot between the wheels is the exact spot (blue now, grey when it is
// an older position). The car stays upright and only turns round to face left when they are driving west.
const ELF_CAR = `<svg viewBox="0 0 64 56" width="64" height="56" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">
  <path d="M41 32 46 20" stroke="#1b2b3a" stroke-width="2.4" fill="none"/>
  <path d="M20 36v-7q0-5 7-5t7 5v7z" fill="#1f9d49" stroke="#0d5a28" stroke-width="1.4"/>
  <path d="M20 17 11.5 12.5 18.5 22z" fill="#f3b98c" stroke="#a5653a" stroke-width="1.2"/>
  <circle cx="26.5" cy="18" r="8" fill="#ffd0a6" stroke="#a5653a" stroke-width="1.2"/>
  <circle cx="30.5" cy="17.6" r="1.4" fill="#1b2b3a"/><circle cx="34.6" cy="19.6" r="1.6" fill="#f08a6a"/>
  <path d="M27.5 22q2.4 1.7 4.6 0" stroke="#8a3b22" stroke-width="1.3" fill="none"/>
  <path d="M18 13Q17 4 7 4.5 20-3 29 4q4 3.5 5.5 8.5z" fill="#1f9d49" stroke="#0d5a28" stroke-width="1.4"/>
  <path d="M18 13.5 34.5 12.5" stroke="#fff" stroke-width="4.2"/><circle cx="7" cy="5.5" r="3" fill="#ffd34d" stroke="#b27a00" stroke-width="1"/>
  <path d="M28 29 37.5 28.5" stroke="#1f9d49" stroke-width="4"/><circle cx="38" cy="28.5" r="2.2" fill="#ffd0a6"/>
  <path d="M4 45V37q0-4 4-4H41l13 2.5q6 1.5 6 6.5v3q0 2-2 2H6q-2 0-2-2z" fill="#e0262e" stroke="#7d0f15" stroke-width="1.5"/>
  <path d="M8 40.5H50" stroke="#fff" stroke-width="1.8"/><circle cx="57" cy="40" r="2.2" fill="#ffe27a"/>
  <g stroke="#fff" stroke-width="1.2"><circle cx="16" cy="46" r="6.4" fill="#1b2b3a"/><circle cx="48" cy="46" r="6.4" fill="#1b2b3a"/></g>
  <circle cx="16" cy="46" r="2.4" fill="#d5dde5"/><circle cx="48" cy="46" r="2.4" fill="#d5dde5"/>
</svg>`;
function elfIcon(p) {
  const west = p.mph > 5 && p.bearing >= 0 && Math.sin(p.bearing * Math.PI / 180) < -.2;
  return L.divIcon({ className: "", iconSize: [64, 56], iconAnchor: [32, 52],
    html: `<div class="elfmk${live.fix ? "" : " old"}${west ? " west" : ""}" role="img" aria-label="${live.fix ? "Where they are now" : "Last known location"}: an elf driving a car"><i class="me-dot${live.fix ? "" : " old"}"></i>${ELF_CAR}</div>` });
}
function drawMap() {
  if (!MAPV) return;
  const dark = theme();
  lay.haz.clearLayers();
  for (const l of wxLegs()) if (l.lv >= 2) {
    const a = R.stops.indexOf(l.from), b = R.stops.indexOf(l.to), pts = R.stops.slice(a, b + 1).map(s => [s.lat, s.lon]);
    const col = l.lv === 3 ? "#ef4444" : "#f59e0b";
    (pts.length > 1 ? L.polyline(pts, { color: col, weight: 15, opacity: .6 }) : L.circleMarker(pts[0], { radius: 16, color: col, weight: 4, fillOpacity: .25 }))
      .bindTooltip(`${esc(l.what)} · ${esc(legName(l))}`).addTo(lay.haz);
  }
  for (const a of alertLegs()) if (a.lv >= 2) {
    for (const id of a.stops) { const s = R.stops.find(x => x.id === id); if (s) L.circleMarker([s.lat, s.lon], { radius: 7, color: a.lv === 3 ? "#ef4444" : "#f59e0b", weight: 3, fillOpacity: .6 }).bindTooltip(esc(a.event)).addTo(lay.haz); }
  }
  mapRoads();   // roads.js: serious reports as coloured stretches of road (tap for the report), cameras from zoom 10
  lay.track.setLatLngs(live.track.map(p => [p[1], p[2]])).setStyle({ color: dark ? "#9be7ff" : "#0b2e6b" });
  lay.track.bringToFront();
  const L0 = FEED.loc && FEED.loc.lat != null ? FEED.loc : null;
  if (!L0 && lay.me) { lay.me.remove(); lay.me = null; }
  if (L0) {
    const ll = [L0.lat, L0.lon], icon = elfIcon(L0);
    if (!lay.me) lay.me = L.marker(ll, { icon, zIndexOffset: 1000 }).addTo(MAPV);
    else { lay.me.setLatLng(ll); lay.me.setIcon(icon); }
    lay.me.bindTooltip(live.fix ? "Now" : `Last seen ${ago(L0.t)}`, { direction: "top", offset: [0, -56] });
    if (follow && live.fix) MAPV.panTo(ll);
  }
}
function renderMapTop() {   // the phone's Map tab: where they are, in one card (as the app's map card)
  const on = handlers("maptop"), s = status(), P = progress();
  const sub = P.mile != null && P.next ? `Next ${esc(P.next.name)} · ${Math.round(P.next.mile - P.mile)} mi · ${fmtTime(expectedTimes()[P.next.id].t, P.next.tz)}`
    : `${Math.round(s.mile).toLocaleString()} of ${Math.round(R.totalMiles).toLocaleString()} mi`;
  setHTML($("mapTop"), `<button class="mapcard" ${on(() => show("trip"))}><i class="sdot ${s.dot}"></i><span class="grow"><b>${esc(s.head)}</b><span class="num">${sub}</span></span>${ic("chev")}</button>`);
}
function renderMapBar() {
  const on = handlers("mapbar");
  setHTML($("mapBar"), `<button class="fab ${follow ? "on" : ""}" aria-label="Follow the car" ${on(() => { follow = true; renderMapBar(); if (FEED.loc && FEED.loc.lat != null) MAPV.setView([FEED.loc.lat, FEED.loc.lon], Math.max(MAPV.getZoom(), 9)); })}>${ic("locate")}</button>
    <button class="fab" aria-label="Whole route" ${on(() => { follow = false; renderMapBar(); MAPV.fitBounds(R.pts.map(p => [p[0], p[1]]), { padding: [24, 24] }); })}>${ic("trip")}</button>
    <button class="fab" aria-label="Today's leg" ${on(() => { follow = false; renderMapBar(); MAPV.fitBounds(dayStops(currentDay()).map(s => [s.lat, s.lon]), { padding: [30, 30] }); })}>${ic("sun")}</button>`);
}

// ---------- the loop ----------
function renderAll() {
  applyFeed();
  renderNav(); renderMini();
  if (TAB === "trip" || WIDE()) renderTrip();
  if (TAB === "weather") renderWeather();
  if (TAB === "roads") renderRoadsPage();
  renderMapTop(); renderMapBar(); drawMap();
}
async function refresh() {
  try { useFeed(await readFeed()); lastErr = ""; }
  catch (e) { lastErr = navigator.onLine ? "couldn't update" : "offline"; }
  if (FEED) renderAll();
}
function sizes() {   // the Map tab sits above the tabs on a phone
  document.documentElement.style.setProperty("--navh", $("nav").offsetHeight + "px");
  if (TAB === "map" && WIDE()) show("trip");
  if (MAPV) MAPV.invalidateSize();
}

// On a computer: drag the border between the column and the map (or use the arrow keys on it); double-click resets.
// The width is kept in this browser only.
function initSplit() {
  const el = $("split"), root = document.documentElement, rem = parseFloat(getComputedStyle(root).fontSize) || 16;
  const set = px => {
    if (px == null) { root.style.removeProperty("--col"); localStorage.removeItem("rt.col"); }
    else {
      px = Math.round(Math.max(22 * rem, Math.min(px, innerWidth - 5.5 * rem - 18 * rem)));
      root.style.setProperty("--col", px + "px"); localStorage.setItem("rt.col", px);
    }
    if (MAPV) MAPV.invalidateSize();
  };
  const saved = +localStorage.getItem("rt.col");
  if (saved) set(saved);
  el.addEventListener("pointerdown", e => {
    e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add("drag"); document.body.classList.add("resizing");
    const left = $("nav").getBoundingClientRect().right;
    const move = ev => set(ev.clientX - left);
    const up = () => { el.classList.remove("drag"); document.body.classList.remove("resizing");
      el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  });
  el.addEventListener("dblclick", () => set(null));
  el.addEventListener("keydown", e => {
    const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (d) { e.preventDefault(); set($("tab-trip").parentElement.offsetWidth + d * 2 * rem); }
  });
}

async function boot() {
  theme();
  if (!LINK_KEY || LINK_KEY.length < 40) { $("boot").innerHTML = `<b>This link is missing its key.</b><div class="small muted">Ask for the whole link, including the part after #.</div>`; return; }
  try { useFeed(await readFeed()); }
  catch (e) {
    $("boot").innerHTML = `<b>Can't open the trip.</b><div class="small muted">${/decrypt|OperationError/i.test(e.name + e.message) ? "This link's key is out of date: ask for a new link." : "Check the connection and reload."}</div>`;
    return;
  }
  for (const s of ["icons.js", "app.js", "weather.js"]) await loadScript(s);
  bridge.roads = () => "null";              // no made-up preview reports (roads.js adds them when there is no phone)
  // the road and its cameras trace the route, so they come in the encrypted feed rather than as files on the site
  window.ROAD = FEED.road || []; window.CAMS = FEED.cams || [];
  await loadScript("roads.js");
  mapFocus = (la, lo, z) => mapTo(la, lo, z);
  booted = true;
  $("boot").remove();
  document.querySelectorAll(".tab").forEach(t => t.addEventListener("scroll", onScroll, { passive: true }));
  applyFeed();
  initMap();
  initSplit();
  viewed = WIDE();
  show("trip");
  sizes();
  addEventListener("resize", sizes);
  setInterval(refresh, PING_MIN * MS_MIN);
  setInterval(() => { if (FEED) { renderMini(); renderMapTop(); if (TAB === "trip" || WIDE()) renderTrip(); } }, 30e3);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { theme(); drawMap(); });
  addEventListener("hashchange", () => location.reload());
}
boot();
