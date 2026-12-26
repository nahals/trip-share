// Roads: what each state's DOT says about our road, and its traffic cameras.
// Reports come from the phone (RoadWatch.java polls the state feeds and keeps files/roads.json) or from the
// published feed (roadApply); cameras are the fixed list in cams.js, their pictures loaded live.
"use strict";
const ROAD = window.ROAD || [], CAMS = window.CAMS || [];
const RD = { byState: {}, states: {}, log: [], alerts: true, busy: false, win: null, checked: 0 };
let roadSeg = "reports", roadDay = null;
const KIND = { closure: ["x", "Closed"], cond: ["snow", "Conditions"], pass: ["mountain", "Pass"], incident: ["car", "Incident"],
  work: ["cone", "Work zone"], restrict: ["alert", "Restriction"], event: ["alert", "Event"] };
const LV_WORD = ["", "Info", "Caution", "Serious"];

// ---------- data ----------
// Takes {checked, states: {ST: {t, ok, n, err}}, reports, log?, alerts?, busy?, win?}; per state, the newer reading wins.
window.roadApply = function (d) {
  if (!d || typeof d !== "object") return;
  const reps = Array.isArray(d.reports) ? d.reports : [];
  for (const [st, s] of Object.entries(d.states || {})) {
    const cur = RD.states[st];
    if (s.ok !== false && s.t && (!cur || !cur.t || s.t >= cur.t)) {
      RD.byState[st] = reps.filter(r => r.st === st);
      RD.states[st] = s;
    } else if (!cur || (s.tried || 0) > (cur.tried || 0)) {
      RD.states[st] = cur ? Object.assign({}, cur, { ok: false, err: s.err, tried: s.tried }) : Object.assign({}, s);
      if (!RD.byState[st]) RD.byState[st] = reps.filter(r => r.st === st);
    }
  }
  if (Array.isArray(d.log)) RD.log = d.log;
  for (const k of ["alerts", "busy", "win"]) if (k in d) RD[k] = d[k];
  RD.checked = Math.max(RD.checked, d.checked || 0);
};
function roadsLoad() { try { roadApply(JSON.parse(bridge.roads())); } catch (e) { } }
function roadsRefresh(force) { if (bridge.roadsRefresh) bridge.roadsRefresh(true, !!force); if (force) { RD.busy = true; renderAll(); } }
window.onRoads = () => { roadsLoad(); renderAll(); };
const allReports = () => Object.values(RD.byState).flat();
const repEnd = r => r.m2 != null ? r.m2 : r.m;
function dayOfMile(m) { const i = R.days.findIndex(d => m < d.endMile); return i < 0 ? R.days.length - 1 : i; }
function dayReports(di, minLv = 1) {
  const d = R.days[di];
  return allReports().filter(r => r.lv >= minLv && repEnd(r) >= d.startMile - 0.5 && r.m <= d.endMile + 0.5).sort((a, b) => a.m - b.m || b.lv - a.lv);
}
// Closures off the main road (a rest area, an RV dump, a ramp, an exit, an overpass, a shoulder) don't stop the drive:
// they count as warnings only from 3 hours before we get there (by the live ETA, else the plan). Until then they wait
// with the minor reports.
const OFF_ROAD = /rest area|dump station|weigh station|port of entry|(visitor|welcome) cent|\bramps?\b|overpass|\bshoulder\b|\bexit \d/i;
const MAIN_SHUT = /\b(i-\d+|interstate|highway|road)( is)? closed|closed in both directions|both directions (are )?closed|full closure/i;
function offRoad(r) {
  if (r.k === "cond" || r.k === "pass") return false;
  const s = r.t + " " + (r.d || "");
  return /clos/i.test(s) && OFF_ROAD.test(s) && !MAIN_SHUT.test(s);
}
const SOON_H = 3;
function timeAtMile(m) {
  const P = progress(), L = live.loc, di = dayOfMile(m);
  if (L && P.onRoute && tripPhase() === "during" && di === P.di && m >= L.mile) return Date.now() + (m - L.mile) / (P.mph || 62) * MS_H;
  return plannedAtMile(m, di);
}
function soon(r) { const t = timeAtMile(r.m), now = Date.now(); return t != null && t >= now - 30 * MS_MIN && t <= now + SOON_H * MS_H; }
// A warning: serious, and not an off-road closure that is still more than 3 hours away.
const serious = r => r.lv >= 2 && !(offRoad(r) && !soon(r));
// Reports that matter on the road about to be driven: from our position (or the start of today's leg) to the leg's end.
function roadAhead() {
  const P = progress(), phase = tripPhase();
  if (phase === "after") return [];
  const di = phase === "during" ? P.di : 0, from = P.onRoute && phase === "during" ? P.mile - 1 : R.days[di].startMile;
  const to = RD.win ? Math.max(RD.win[1], R.days[di].endMile) : R.days[di].endMile;
  return allReports().filter(r => serious(r) && repEnd(r) >= from && r.m <= to).sort((a, b) => b.lv - a.lv || a.m - b.m);
}
function roadDayLevel(di) { return dayReports(di, 2).filter(serious).reduce((a, r) => Math.max(a, r.lv), 0); }
// Minor for the day: notices, work zones, and off-road closures not due yet (normal conditions are not news).
const dayMinor = di => dayReports(di).filter(r => !serious(r) && !isNormal(r));
// Normal conditions are not news: hide "good / normal / dry" condition segments.
const isNormal = r => r.lv === 1 && (r.k === "cond" || r.k === "pass") && /normal|good|dry|seasonal|no restriction|bare|clear/i.test(r.t);
function where(m, m2) {
  const P = progress();
  if (P.onRoute && tripPhase() === "during") {
    if (m <= P.mile + 1 && (m2 == null ? m : m2) >= P.mile - 1) return "Here now";
    if (m > P.mile) return `In ${Math.round(m - P.mile)} mi`;
    return `${Math.round(P.mile - m)} mi back`;
  }
  return `Mile ${Math.round(m)}${m2 != null && m2 - m >= 1 ? "–" + Math.round(m2) : ""}`;
}
// A few words for a headline: what the report means for driving.
const HEADS = [[/travel not advised|no (unnecessary )?travel/i, "No travel advised"], [/chain/i, "Chains required"],
  [/\b(road|highway|interstate|pass|i-\d+)\b[^.]{0,40}\bclosed\b|\bclosed in both|full closure/i, "Road closed"], [/traction tires/i, "Traction tires advised"],
  [/rolling closure/i, "Rolling closures"], [/crash|collision|accident/i, "Crash"], [/lanes? (closed|blocked)|blocked/i, "Lanes blocked"],
  [/\bice\b|icy|slick|slush|packed|snow|frost/i, "Snow and ice"], [/fog|visibility/i, "Low visibility"], [/wind/i, "High winds"], [/closed/i, "Closure"]];
function headline(r) { const h = HEADS.find(x => x[0].test(r.t)); return h ? h[1] : (KIND[r.k] || KIND.event)[1]; }
function nearPlace(m) {   // the closest stop on the plan, so a mile number means something
  let best = null;
  for (const s of R.stops) if (s.kind !== "via" && (!best || Math.abs(s.mile - m) < Math.abs(best.mile - m))) best = s;
  return best ? (Math.abs(best.mile - m) < 3 ? "at " : "near ") + city(best.name.replace(/\s*\(.*\)/, "")) : "";
}

// ---------- cameras ----------
const IMG = {}, WY = {};   // cached <img> elements (so redraws don't reload them); Wyoming image addresses per site
function camImgs(c) { return c.wy ? (WY[c.wy] && WY[c.wy].urls) || [] : c.img; }
// Wyoming's camera page names its current images; the phone reads it (no CORS in the WebView).
function wyLoad(c, force) {
  const w = WY[c.wy];
  if (w && (w.busy || (!force && Date.now() - w.t < 5 * MS_MIN))) return;
  WY[c.wy] = Object.assign(w || { urls: [] }, { busy: true, t: Date.now() });
  if (!bridge.fetchText) { WY[c.wy].busy = false; return; }
  bridge.fetchText("https://www.wyoroad.info/highway/webcameras/view?site=" + encodeURIComponent(c.wy), "wy-" + c.wy.replace(/\W/g, ""));
}
window.onFetched = (id, text) => {
  const site = Object.keys(WY).find(s => "wy-" + s.replace(/\W/g, "") === id);
  if (!site) return;
  const urls = [];
  for (const m of (text || "").matchAll(/src="(\/web-cam\/cache\?ref=[^"]+)"/g)) {
    const u = "https://www.wyoroad.info" + m[1].replace(/&#x3D;/g, "=").replace(/&amp;/g, "&");
    if (!urls.includes(u)) urls.push(u);
  }
  WY[site] = { urls, t: Date.now(), busy: false };
  for (const k of Object.keys(IMG)) if (k.startsWith("WY-" + site + "#")) delete IMG[k];
  fillCams();
};
function imgEl(c, i, bust) {
  const key = c.id + "#" + i, url = camImgs(c)[i];
  if (!url) return null;
  let el = IMG[key];
  if (!el || bust) {
    el = IMG[key] || document.createElement("img");
    el.alt = ""; el.decoding = "async"; el.loading = "lazy"; el.referrerPolicy = "no-referrer";
    el.onerror = () => el.classList.add("bad");
    el.onload = () => el.classList.remove("bad");
    el.src = bust && !c.wy ? url + (url.includes("?") ? "&" : "?") + "_=" + Date.now() : url;
    IMG[key] = el;
  }
  return el;
}
// After a redraw: put each camera's live picture into its placeholder.
function fillCams() {
  for (const ph of document.querySelectorAll(".camimg[data-cam]")) {
    const c = CAMS.find(x => x.id === ph.dataset.cam);
    if (!c) continue;
    if (c.wy && !WY[c.wy]) wyLoad(c);
    const el = imgEl(c, +(ph.dataset.view || 0));
    if (el && el.parentNode !== ph) { ph.textContent = ""; ph.appendChild(el); }
  }
}
// "I-90 at MP 96.2: Rocky Canyon" → "Rocky Canyon" (the road is always ours)
const camName = c => c.n.replace(/^(I-\d+|US \d+|SR \d+)\s*(@|at)?\s*(MP [\d.]+\s*:?)?\s*:?\s*/i, "").replace(/^[\/\s:-]+/, "") || c.n;
const camPh = (c, view, cls) => `<div class="camimg ${cls || ""}" data-cam="${esc(c.id)}" data-view="${view || 0}">${ic("cam")}</div>`;
function camsNear(m, span, max) { return CAMS.filter(c => Math.abs(c.m - m) <= span).sort((a, b) => Math.abs(a.m - m) - Math.abs(b.m - m)).slice(0, max); }
function camSheet(id) {
  const i = CAMS.findIndex(c => c.id === id), c = CAMS[i];
  if (!c) return;
  if (c.wy) wyLoad(c);
  const on = handlers("sheet"), n = Math.max(1, camImgs(c).length);
  const near = allReports().filter(r => r.lv >= 2 && repEnd(r) >= c.m - 10 && r.m <= c.m + 10);
  openSheet(`<div class="row"><div class="grow"><div class="title">${esc(c.n)}</div>
      <div class="muted small">${c.st} · ${where(c.m)}${c.dir ? " · " + esc(c.dir) : ""}</div></div>
      <button class="iconbtn" aria-label="Reload the picture" ${on(() => { for (let v = 0; v < n; v++) imgEl(c, v, true); if (c.wy) wyLoad(c, true); fillCams(); })}>${ic("refresh")}</button></div>
    <div class="camviews">${Array.from({ length: n }, (_, v) => camPh(c, v, "big")).join("")}</div>
    ${near.map(r => repBanner(r, on)).join("")}
    <div class="acts"><button class="act" ${on(() => camSheet(CAMS[i - 1].id))} ${i > 0 ? "" : "disabled"}>${ic("chev", "flip")}West</button>
      <button class="act" ${on(() => { closeSheet(); mapFocus(c.la, c.lo, 12); })}>${ic("map")}Map</button>
      <button class="act" ${on(() => camSheet(CAMS[i + 1].id))} ${i < CAMS.length - 1 ? "" : "disabled"}>${ic("chev")}East</button></div>`);
  fillCams();
}

// ---------- report pieces ----------
function repBanner(r, on) {
  const k = KIND[r.k] || KIND.event;
  return `<button class="banner lv${r.lv >= 3 ? 3 : r.lv === 2 ? 2 : 1}" ${on(() => repSheet(r.id))}><span class="bi">${ic(k[0])}</span>
    <span class="grow"><div class="h">${esc(r.t)}</div><div class="w">${r.st} · ${where(r.m, r.m2)}${r.u ? " · " + ago(r.u) : ""}</div></span>${ic("chev")}</button>`;
}
function repSheet(id) {
  const r = allReports().find(x => x.id === id);
  if (!r) return toast("That report has cleared");
  const on = handlers("sheet"), k = KIND[r.k] || KIND.event, cams = camsNear((r.m + repEnd(r)) / 2, Math.max(8, (repEnd(r) - r.m) / 2 + 3), 3);
  openSheet(`<div class="title">${esc(r.t)}</div>
    <div class="chipwrap" style="margin:.5rem 0"><span class="tag lv${r.lv}">${ic(k[0])}${k[1]}</span><span class="tag">${ic("pin")}${r.st} · ${where(r.m, r.m2)} ${esc(nearPlace(r.m))}</span>
      ${r.u ? `<span class="tag">${ic("clock")}${ago(r.u)}</span>` : ""}</div>
    ${r.d && r.d !== r.t ? `<pre>${esc(r.d)}</pre>` : ""}
    ${cams.length ? `<div class="camstrip">${cams.map(c => `<button class="cam" ${on(() => camSheet(c.id))}>${camPh(c)}<div class="cn">${esc(camName(c))}</div></button>`).join("")}</div>` : ""}
    <div class="acts"><button class="act" ${on(() => { closeSheet(); mapFocus(r.la, r.lo, 11); })}>${ic("map")}Map</button>
      ${r.url ? `<button class="act" ${on(() => openUrl(r.url))}>${ic("link")}${r.st} DOT</button>` : ""}</div>`);
  fillCams();
}
// The day's road as a bar: coloured where a report says trouble, ticks at state lines, a dot where we are.
function roadBar(di, reps) {
  const d = R.days[di], span = d.endMile - d.startMile, x = m => Math.max(0, Math.min(100, (m - d.startMile) / span * 100));
  const P = progress(), me = P.onRoute && P.mile >= d.startMile && P.mile <= d.endMile ? x(P.mile) : null;
  const lines = [];
  for (const s of R.stops) if (/state line|\(\w\w\/\w\w\)/i.test(s.name) && s.mile > d.startMile && s.mile < d.endMile) lines.push(s);
  return `<div class="roadbar" aria-hidden="true">${reps.filter(serious).map(r => `<i class="lv${r.lv}" style="left:${x(r.m)}%;width:max(.5rem, ${x(repEnd(r)) - x(r.m)}%)"></i>`).join("")}
    ${lines.map(s => `<b style="left:${x(s.mile)}%"></b>`).join("")}${me != null ? `<span class="me" style="left:${me}%">${ic("nav")}</span>` : ""}</div>
    <div class="roadbar-l"><span>${esc(city(d.from))}</span><span>${d.states.join(" · ")}</span><span>${esc(city(d.to))}</span></div>`;
}

// ---------- the page ----------
function renderRoads() {
  const on = handlers("roads"), P = progress(), phase = tripPhase();
  const from = phase === "during" ? P.di : 0;
  if (roadDay == null || (phase === "during" && roadDay < from)) roadDay = from;
  const di = roadDay, ahead = roadAhead(), top = ahead[0];
  const fails = Object.entries(RD.states).filter(([, s]) => s.ok === false).map(([st]) => st);
  heroImg("roads", "d1");
  // the last check: did any state answer? (Java stamps a state's t, or its tried on failure, with the check's time)
  const sv = Object.values(RD.states), lastOk = Math.max(0, ...sv.map(s => s.t || 0));
  const offline = sv.some(s => s.ok === false && s.tried === RD.checked) && !sv.some(s => s.t === RD.checked);
  heroBody("roads", `<div class="top"><span class="pill">${RD.busy ? "Checking…" : offline ? `<i class="dot off"></i>No connection${lastOk ? " · " + ago(lastOk) : ""}` : lastOk ? "Checked " + ago(lastOk) : "Not checked yet"}</span>
      <button class="iconbtn glass" aria-label="Check the roads now" ${on(() => roadsRefresh(true))} ${RD.busy ? "disabled" : ""}>${ic("refresh")}</button></div>
    <div class="eyebrow">${phase === "during" ? "Road ahead" : esc(dayShort(R.days[from]))}</div>
    <div class="h-title">${top ? esc(headline(top)) : RD.checked ? "No trouble reported" : "Roads"}</div>
    <div class="h-sub">${top ? `${top.st} · ${where(top.m, top.m2)} ${esc(nearPlace(top.m))}${ahead.length > 1 ? ` · +${ahead.length - 1} more` : ""}` : RD.checked ? "Closures, chain laws and crashes show here" : "Needs a connection"}</div>`);

  let h = `<div class="seg" role="tablist">${[["reports", "Reports", dayReports(di, 2).filter(serious).length], ["cams", "Cameras", CAMS.filter(c => c.m >= R.days[di].startMile && c.m < R.days[di].endMile).length]].map(([id, t, n]) =>
    `<button class="${roadSeg === id ? "on" : ""}" role="tab" aria-selected="${roadSeg === id}" ${on(() => { roadSeg = id; $("tab-roads").scrollTop = 0; renderAll(); })}>${ic(id === "cams" ? "cam" : "road")}${t}<span class="n">${n}</span></button>`).join("")}</div>`;
  h += `<div class="chips" role="tablist">${R.days.map((d, i) => `<button class="chip ${i === di ? "on" : ""}" role="tab" aria-selected="${i === di}" ${on(() => { roadDay = i; renderAll(); })}>
    <i class="lvdot lv${roadDayLevel(i)}"></i>${esc(dayShort(d))} · ${d.states.join(" ")}</button>`).join("")}</div>`;

  if (roadSeg === "reports") {
    const reps = dayReports(di), big = reps.filter(serious), minor = dayMinor(di);
    h += `<div class="card">${roadBar(di, reps)}</div>`;
    if (!RD.checked) h += `<button class="btn primary wide" ${on(() => roadsRefresh(true))}>${ic("refresh")}Check the roads</button>`;
    else if (!big.length) h += `<div class="banner ok"><span class="bi">${ic("check")}</span><span><div class="h">Nothing serious reported</div><div class="w">${esc(dayShort(R.days[di]))} · ${R.days[di].states.join(", ")}</div></span></div>`;
    h += big.map(r => repBanner(r, on)).join("");
    if (minor.length) h += `<button class="chip quiet" style="margin-bottom:.75rem" ${on(() => minorSheet(di))}>${ic("cone")}${minor.length} minor: work zones, off-road closures, notices${ic("chev")}</button>`;
    // each state's feed: when it was read, and a way to its own map
    h += `<div class="chipwrap" style="margin-bottom:.75rem">${R.days[di].states.map(st => {
      const s = RD.states[st], bad = s && s.ok === false, url = (allReports().find(r => r.st === st && r.url) || {}).url || (roadLink(st) || {}).url;
      return `<button class="chip ${bad ? "flag" : ""}" ${on(() => url && openUrl(url))}><i class="lvdot ${bad ? "lv2" : s ? "" : "lv0"}"></i>${st}${s && s.t ? " · " + ago(s.t).replace(" ago", "") : ""}${ic("link")}</button>`;
    }).join("")}</div>`;
    const log = RD.log.filter(e => e.m >= R.days[di].startMile - 1 && e.m <= R.days[di].endMile + 1).slice(0, 8);
    if (log.length) h += `<div class="card"><div class="label">${ic("clock", "sm")}Changes</div>${log.map(e => {
      const icon = e.ch === "cleared" || e.ch === "better" ? "check" : e.ch === "worse" ? "alert" : (KIND[e.k] || KIND.event)[0];
      const cls = e.ch === "cleared" || e.ch === "better" ? "good" : e.lv >= 3 ? "bad" : "warn";
      return `<button class="logrow chg" ${on(() => repSheet(e.id))}><span class="lic ${cls}">${ic(icon)}</span>
        <div><b>${esc(e.ch === "cleared" ? "Cleared: " + e.t : e.t)}</b>${e.wt && e.wt !== e.t && e.ch !== "cleared" ? `<div class="small muted">was: ${esc(e.wt)}</div>` : ""}</div>
        <span class="small muted num">${ago(e.at)}</span></button>`; }).join("")}</div>`;
    const dayFails = fails.filter(st => R.days[di].states.includes(st));
    if (dayFails.length) h +=`<div class="credits center">Couldn't reach ${dayFails.join(", ")} last time; showing the last reading.</div>`;
  } else {
    const d = R.days[di], here = phase === "during" && P.onRoute && di === P.di ? P.mile : null;
    let cams = CAMS.filter(c => c.m >= d.startMile && c.m < d.endMile);
    if (here != null) cams = cams.filter(c => c.m >= here - 3);
    h += `<div class="camgrid">${cams.map(c => `<button class="cam" ${on(() => camSheet(c.id))}>${camPh(c)}
      <div class="cn">${esc(camName(c))}</div><div class="cm">${c.st} · ${here != null ? where(c.m) : "mile " + Math.round(c.m)}</div></button>`).join("")}</div>`;
    if (!cams.length) h += `<div class="banner ok"><span class="bi">${ic("check")}</span><span><div class="h">No more cameras today</div></span></div>`;
    h += `<div class="credits center" style="margin-top:.75rem">Live pictures from each state's DOT</div>`;
  }
  setHTML($("page-roads"), h);
  fillCams();
}
function minorSheet(di) {
  const on = handlers("sheet"), list = dayMinor(di);
  openSheet(`<div class="title">Minor · ${esc(dayShort(R.days[di]))}</div>
    <div class="muted small" style="margin:.3rem 0 .7rem">Closures off the road (rest areas, ramps, exits) move up to the warnings ${SOON_H} hours before you get there.</div>
    ${list.map(r => repBanner(r, on)).join("")}`);
}

// ---------- elsewhere in the app ----------
// Trip page: the day's warnings (forecast, weather service, roads), folded into one row; tap to open the list.
// On the road, today's list holds only what is still ahead.
let warnOpen = false;
function dayWarnings(di) {
  const P = progress(), here = tripPhase() === "during" && di === P.di && P.onRoute ? P.mile : -Infinity, out = [];
  for (const l of wxLegs()) {
    if (l.day !== di || l.lv < 2 || l.to.mile <= here + 1) continue;
    const g = out.find(x => x.wk === l.k);
    if (g) { g.n++; if (l.lv > g.lv) Object.assign(g, { lv: l.lv, title: l.what }); continue; }
    out.push({ wk: l.k, n: 1, lv: l.lv, icon: HAZ_ICON[l.k] || "alert", word: l.what.split(" ~")[0].split(" (")[0], title: l.what,
      sub: `${legName(l)} · ${fmtTime(l.t1, l.from.tz, false)}`, mile: l.from.mile, go: () => { wxDay = di; show("weather"); } });
  }
  for (const g of out) if (g.n > 1) g.sub += ` · ${g.n} stretches`;
  for (const a of alertLegs()) if (a.days.includes(di) && a.lv >= 2 && a.to.mile > here + 1)
    out.push({ lv: a.lv, icon: "alert", word: a.event, title: a.event, mile: a.from.mile, go: () => alertSheet(a),
      sub: `${legName(a)}${a.ends ? ` · until ${fmtDay(a.ends, a.from.tz)} ${fmtTime(a.ends, a.from.tz, false)}` : ""}` });
  const conds = {};   // a state's road-condition stretches ("Wet", "Slush", "Icy Patches") make one row
  for (const r of dayReports(di, 2)) {
    if (!serious(r) || repEnd(r) < here - 1) continue;
    if (r.k === "cond") { (conds[r.st] = conds[r.st] || []).push(r); continue; }
    out.push({ lv: r.lv, icon: (KIND[r.k] || KIND.event)[0], word: headline(r), title: r.t, mile: r.m, go: () => repSheet(r.id),
      sub: `${r.st} · ${where(r.m, r.m2)}${r.u ? " · " + ago(r.u) : ""}` });
  }
  for (const [st, rs] of Object.entries(conds)) {
    const what = [...new Set(rs.map(r => r.t.split(": ").pop().trim()))], m1 = Math.min(...rs.map(r => r.m)), m2 = Math.max(...rs.map(repEnd));
    out.push({ lv: Math.max(...rs.map(r => r.lv)), icon: "snow", word: headline(rs[0]), mile: m1,
      title: `${st} roads: ${what.join(", ")}`, sub: `${st} · ${where(m1, m2)}${rs.length > 1 ? ` · ${rs.length} stretches` : ""}`,
      go: () => { if (rs.length === 1) return repSheet(rs[0].id); roadDay = di; roadSeg = "reports"; show("roads"); } });
  }
  return out.sort((a, b) => b.lv - a.lv || a.mile - b.mile);
}
function warnCard(di, on) {
  const P = progress(), here = tripPhase() === "during" && di === P.di && P.onRoute ? P.mile : -Infinity;
  const list = dayWarnings(di), later = dayReports(di, 2).filter(r => !serious(r) && repEnd(r) >= here - 1);
  const goWx = () => { wxDay = di; show("weather"); };
  const goRoads = () => { roadDay = di; roadSeg = "reports"; if (S.roadsOn) { S.roadsOn[R.days[di].id] = true; save(); } show("roads"); };
  const laterSheet = () => {
    const so = handlers("sheet");
    openSheet(`<div class="title">Off-road closures · ${esc(dayShort(R.days[di]))}</div>
      <div class="muted small" style="margin:.3rem 0 .7rem">Rest areas, ramps, exits. Each moves up to the warnings ${SOON_H} hours before you get there.</div>
      ${later.map(r => repBanner(r, so)).join("")}`);
  };
  const laterChip = later.length ? `<button class="chip quiet" ${on(laterSheet)}>${ic("cone")}${later.length} off-road closure${later.length > 1 ? "s" : ""} later${ic("chev")}</button>` : "";
  if (!list.length) return `<div class="card wcard"><div class="whead"><span class="wic">${ic("check")}</span><span class="grow"><b>No warnings</b>
    <span class="wsum">${esc(dayShort(R.days[di]))}${here > -Infinity ? ", the rest of the way" : ""} · forecast, weather service, roads</span></span></div>
    <div class="wfoot"><button class="chip quiet" ${on(goWx)}>${ic("weather")}Weather${ic("chev")}</button><button class="chip quiet" ${on(goRoads)}>${ic("road")}Roads${ic("chev")}</button>${laterChip}</div></div>`;
  const top = list.reduce((a, x) => Math.max(a, x.lv), 0), words = [...new Set(list.map(x => x.word))];
  const sum = words.slice(0, 3).join(" · ") + (words.length > 3 ? ` · +${words.length - 3}` : "");
  let h = `<div class="card wcard ${warnOpen ? "open" : ""}"><button class="whead" aria-expanded="${warnOpen}" ${on(() => { warnOpen = !warnOpen; renderAll(); })}>
    <span class="wic lv${top}">${ic(list[0].icon)}</span><span class="grow"><b>${list.length} warning${list.length > 1 ? "s" : ""}${here > -Infinity ? " ahead" : ""}</b><span class="wsum">${esc(sum)}</span></span>${ic("chev")}</button>`;
  if (warnOpen) h += `<div class="wlist">${list.map(x => `<button class="wrow" ${on(x.go)}><i class="lvdot lv${x.lv}"></i><span class="grow"><b>${esc(x.title)}</b><span>${esc(x.sub)}</span></span>${ic("chev")}</button>`).join("")}</div>
    <div class="wfoot"><button class="chip quiet" ${on(goWx)}>${ic("weather")}Weather${ic("chev")}</button><button class="chip quiet" ${on(goRoads)}>${ic("road")}Roads${ic("chev")}</button>${laterChip}</div>`;
  return h + `</div>`;
}
// Stop sheet: the cameras nearest the stop.
function stopCams(s, on) {
  const cams = camsNear(s.mile, 12, 3);
  return cams.length ? `<div class="camstrip" style="margin-top:.7rem">${cams.map(c => `<button class="cam" ${on(() => camSheet(c.id))}>${camPh(c)}<div class="cn">${esc(camName(c))}</div></button>`).join("")}</div>` : "";
}
function roadBadge() {
  const a = tripPhase() === "after" ? [] : roadAhead();
  return { n: a.length, high: a.some(r => r.lv >= 3) };
}
// Map: serious reports as coloured stretches of road (or rings), cameras as small markers once zoomed in.
let roadLayer = null, camLayer = null;
function roadPath(m1, m2) { return ROAD.filter(p => p[2] >= m1 && p[2] <= m2).map(p => [p[0], p[1]]); }
function mapRoads() {
  if (!MAP || !window.L) return;
  if (!roadLayer) {
    roadLayer = L.layerGroup().addTo(MAP);
    camLayer = L.layerGroup();
    const camIcon = L.divIcon({ className: "", iconSize: [22, 22], html: `<div class="cammk">${ic("cam")}</div>` });
    for (const c of CAMS) L.marker([c.la, c.lo], { icon: camIcon, keyboard: false }).addTo(camLayer).on("click", () => camSheet(c.id));
    const zoomCams = () => { if (MAP.getZoom() >= 10) camLayer.addTo(MAP); else camLayer.remove(); };
    MAP.on("zoomend", zoomCams); zoomCams();
  }
  const shown = allReports().filter(serious), key = shown.map(r => r.id + r.lv).join();
  if (roadLayer._key === key) return;
  roadLayer._key = key;
  roadLayer.clearLayers();
  for (const r of shown) {
    const col = r.lv >= 3 ? "#ef4444" : "#f59e0b", pts = r.m2 != null ? roadPath(r.m, r.m2) : [];
    const shape = pts.length > 1 ? L.polyline(pts, { color: col, weight: 11, opacity: .85 })
      : L.circleMarker([r.la, r.lo], { radius: 11, color: "#fff", weight: 3, fillColor: col, fillOpacity: 1 });
    shape.addTo(roadLayer).on("click", () => repSheet(r.id));
  }
}
function mapFocus(la, lo, z) { show("map"); follow = false; setTimeout(() => { MAP.setView([la, lo], z); renderMapBar(); }, 80); }

// ---------- browser preview: a few made-up reports so the page can be seen ----------
if (SIM && !bridge.roads) {
  const now = Date.now(), at = m => { const p = pointAtMile(m); return { la: p[0], lo: p[1] }; };
  const fake = [
    ["WA-pass-11", "WA", "pass", 3, "Snoqualmie Pass: Chains required on all vehicles except all wheel drive", 52, null],
    ["ID-1", "ID", "cond", 2, "I-90: Snow covered, slippery in places from MP 60 to MP 73", 370, 383],
    ["MT-9", "MT", "work", 1, "I-90 bridge deck repair near Deer Lodge, right lane closed", 545, null],
    ["MN-2", "MN", "cond", 1, "I-90: Normal driving conditions.", 1450, 1500],
    ["WI-7", "WI", "incident", 2, "I-90/94 EB crash near Wisconsin Dells, left lane blocked", 1905, null],
  ];
  const reports = fake.map(([id, st, k, lv, t, m, m2]) => Object.assign({ id, st, k, lv, t, d: t, m, u: now - 25 * MS_MIN, url: "https://example.org" }, m2 ? { m2 } : {}, at(m)));
  const states = {};
  for (const st of ["WA", "ID", "MT", "WY", "SD", "MN", "WI", "IL", "IN", "MI"]) states[st] = { t: now - 3 * MS_MIN, ok: st !== "IN", n: 0, err: st === "IN" ? "timeout" : undefined };
  const snap = { checked: now - 3 * MS_MIN, states, reports, log: [
    { at: now - 20 * MS_MIN, ch: "worse", id: "WA-pass-11", st: "WA", k: "pass", lv: 3, t: reports[0].t, wt: "Snoqualmie Pass: Traction tires advised", m: 52 },
    { at: now - 70 * MS_MIN, ch: "cleared", id: "MT-4", st: "MT", k: "closure", lv: 0, t: "I-90 WB closed at Exit 150 for a crash", m: 470 }], alerts: true };
  Object.assign(bridge, { roads: () => JSON.stringify(snap), roadsRefresh() { }, setRoadAlerts(v) { snap.alerts = v; } });
}
