// Live weather along the route.
//  - Forecast: Open-Meteo (free, no key), one request for every point of the route, hourly.
//    Each point is read at the hour you are expected there: your live ETA for today's points while
//    tracking, otherwise the plan's time (moved with your departure time).
//  - Official alerts: National Weather Service (api.weather.gov) active alerts at the plan's main points.
//  - Both come first from the live feed (feed.js), which a GitHub Action refreshes every 30 minutes.
// Rules below turn the numbers into warnings that say what to expect on the road and for the dog.
"use strict";
const WX_KEY = "rt.wx";
const WX = { data: null, alerts: null, fetched: 0, alertsFetched: 0, busy: false, error: "" };
try { Object.assign(WX, JSON.parse(localStorage.getItem(WX_KEY)) || {}); WX.busy = false; } catch (e) { /* none yet */ }
function wxSave() {
  const { data, alerts, fetched, alertsFetched, error } = WX;
  try { localStorage.setItem(WX_KEY, JSON.stringify({ data, alerts, fetched, alertsFetched, error })); } catch (e) { /* full */ }
}

const WMO = {
  0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Freezing fog",
  51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 56: "Freezing drizzle", 57: "Heavy freezing drizzle",
  61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Freezing rain", 67: "Heavy freezing rain",
  71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains", 80: "Rain showers", 81: "Rain showers",
  82: "Heavy rain showers", 85: "Snow showers", 86: "Heavy snow showers", 95: "Thunderstorm", 96: "Thunderstorm, hail", 99: "Thunderstorm, hail",
};
const VARS = ["temperature_2m", "apparent_temperature", "precipitation_probability", "precipitation", "snowfall",
  "weather_code", "wind_speed_10m", "wind_gusts_10m", "visibility"];

async function wxRefresh(force) {
  if (WX.busy) return;
  if (!force && Date.now() - WX.fetched < 30 * MS_MIN) return;
  if (!navigator.onLine) { WX.error = "Offline"; return; }
  WX.busy = true; WX.error = ""; renderAll();
  // The 30-minute feed first (feed.js): ask the weather services directly only when the feed is old or out of reach.
  if (typeof feedLoad === "function" && await feedLoad(force ? 35 : 75)) { WX.busy = false; wxSave(); renderAll(); return; }
  try {
    const lat = R.stops.map(s => s.lat.toFixed(3)).join(","), lon = R.stops.map(s => s.lon.toFixed(3)).join(",");
    const url = "https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon +
      "&hourly=" + VARS.join(",") + "&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch" +
      "&timezone=GMT&timeformat=unixtime&forecast_days=10";
    const r = await fetch(url);
    if (!r.ok) throw new Error("forecast " + r.status);
    let j = await r.json();
    if (!Array.isArray(j)) j = [j];
    // keep only what the rules use, per point
    WX.data = j.map(p => {
      const o = { t: p.hourly.time.map(x => x * 1000), units: p.hourly_units };
      for (const v of VARS) o[v] = p.hourly[v];
      return o;
    });
    WX.fetched = Date.now();
  } catch (e) {
    WX.error = "Forecast not loaded";
  }
  try { await wxAlerts(); } catch (e) { WX.error = (WX.error ? WX.error + ", " : "") + "alerts not loaded"; }
  WX.busy = false; wxSave(); renderAll();
}

// NWS active alerts at the main points of today and the days ahead.
async function wxAlerts() {
  const from = currentDay();
  const pts = R.stops.filter(s => s.day >= from && (s.timed || s.kind === "tz" || /Pass/.test(s.name)));
  const found = {};
  let i = 0, failed = 0;
  async function worker() {
    while (i < pts.length) {
      const s = pts[i++];
      try {
        const r = await fetch(`https://api.weather.gov/alerts/active?point=${s.lat.toFixed(4)},${s.lon.toFixed(4)}`,
          { headers: { Accept: "application/geo+json" } });
        if (!r.ok) { failed++; continue; }
        const j = await r.json();
        for (const f of j.features || []) {
          const p = f.properties;
          const a = found[p.id] || (found[p.id] = {
            id: p.id, event: p.event, severity: p.severity, headline: p.headline, desc: p.description,
            instr: p.instruction, onset: Date.parse(p.onset || p.effective), ends: Date.parse(p.ends || p.expires), stops: [],
          });
          a.stops.push(s.id);
        }
      } catch (e) { failed++; }
    }
  }
  await Promise.all([1, 2, 3, 4, 5].map(worker));
  if (failed === pts.length && pts.length) throw new Error("all failed");
  WX.alerts = Object.values(found);
  WX.alertsFetched = Date.now();
}

// When will you be at each stop? Live ETA for the rest of today while tracking, else the plan.
function expectedTimes() {
  const out = {}, P = progress(), L = live.loc;
  for (const s of R.stops) out[s.id] = { t: plannedAt(s) != null ? plannedAt(s) : null, how: "plan" };
  if (L && P.onRoute && live.status && live.status.tracking) {
    const mph = P.mph || 62;
    let restAdd = 0;
    for (const s of dayStops(P.di)) {
      if (s.mile <= L.mile) continue;
      out[s.id] = { t: Date.now() + (s.mile - L.mile) / mph * MS_H + restAdd * MS_MIN, how: "eta" };
      if (s.kind === "rest") restAdd += s.dwell;
    }
  }
  return out;
}

function wxAt(si, t) {
  const d = WX.data && WX.data[si];
  if (!d || t == null) return null;
  const T = d.t;
  if (t < T[0] - MS_H || t > T[T.length - 1] + MS_H) return null;   // outside the forecast window
  let best = 0;
  for (let i = 1; i < T.length; i++) if (Math.abs(T[i] - t) < Math.abs(T[best] - t)) best = i;
  const g = v => d[v] ? d[v][best] : null;
  let snow = g("snowfall");
  if (snow != null && d.units && /cm/.test(d.units.snowfall || "")) snow = snow / 2.54;
  return { temp: g("temperature_2m"), feels: g("apparent_temperature"), pop: g("precipitation_probability"),
    precip: g("precipitation"), snow, code: g("weather_code"), wind: g("wind_speed_10m"), gust: g("wind_gusts_10m"),
    vis: g("visibility"), at: T[best] };
}

// The rules: what the weather means for driving and for the dog. level: 3 high, 2 moderate, 1 heads-up.
function hazards(w, stop) {
  if (!w) return [];
  const H = [], c = w.code, pass = /Pass/.test(stop.name);
  const snowy = [71, 73, 75, 77, 85, 86].includes(c) || w.snow >= 0.05;
  if ([56, 57, 66, 67].includes(c)) H.push({ k: "ice", lv: 3, what: "Freezing rain/drizzle", how: "Glaze ice. Wait it out if you can." });
  if ([75, 86].includes(c) || w.snow >= 0.5) H.push({ k: "snow", lv: 3, what: `Heavy snow${w.snow ? " ~" + w.snow.toFixed(1) + " in/hr" : ""}`, how: "Snow-packed, low visibility. Chain controls likely." });
  else if (snowy) H.push({ k: "snow", lv: 2, what: `${[73].includes(c) || w.snow >= 0.15 ? "Snow" : "Light snow"}${w.snow ? " ~" + w.snow.toFixed(2) + " in/hr" : ""}`, how: "Slick and slushy." + (pass ? " Chains may be required." : "") });
  if (!snowy && w.precip > 0.01 && w.temp != null && w.temp <= 34 && ![56, 57, 66, 67].includes(c)) H.push({ k: "blackice", lv: 2, what: `Wet roads near freezing (${Math.round(w.temp)}°F)`, how: "Black ice on bridges and ramps." });
  if (w.gust >= 50) H.push({ k: "wind", lv: 3, what: `Gusts ${Math.round(w.gust)} mph`, how: "Dangerous crosswinds, blowing snow." });
  else if (w.gust >= 35) H.push({ k: "wind", lv: 2, what: `Gusts ${Math.round(w.gust)} mph`, how: "Strong crosswinds on open stretches." });
  if (w.vis != null && w.vis < 400) H.push({ k: "vis", lv: 3, what: `Visibility under ¼ mile`, how: "Whiteout or dense fog. Slow way down." });
  else if (w.vis != null && w.vis < 1600) H.push({ k: "vis", lv: 2, what: `Visibility ~${(w.vis / 1609).toFixed(1)} mi`, how: "Reduced visibility." });
  if ([95, 96, 99].includes(c)) H.push({ k: "storm", lv: 2, what: "Thunderstorm", how: "Heavy bursts, possible hail." });
  if (w.feels != null && w.feels <= -20) H.push({ k: "cold", lv: 3, what: `Feels like ${Math.round(w.feels)}°F`, how: "Frostbite in minutes. Dog out 5 min at most." });
  else if (w.feels != null && w.feels <= 0) H.push({ k: "cold", lv: 2, what: `Feels like ${Math.round(w.feels)}°F`, how: "Short dog breaks, booties on." });
  else if (w.feels != null && w.feels <= 15) H.push({ k: "cold", lv: 1, what: `Feels like ${Math.round(w.feels)}°F`, how: "Wipe road salt off paws." });
  return H;
}

// Group the warnings into legs of the trip: consecutive points of a day with the same kind of hazard.
function wxLegs() {
  const exp = expectedTimes(), legs = [];
  const fromDay = tripPhase() === "during" ? currentDay() : 0;
  R.days.forEach((day, di) => {
    if (di < fromDay) return;
    const st = dayStops(di);
    const open = {};
    st.forEach(s => {
      const si = R.stops.indexOf(s), e = exp[s.id];
      const H = hazards(wxAt(si, e.t), s), kinds = new Set(H.map(h => h.k));
      for (const k of Object.keys(open)) if (!kinds.has(k)) { legs.push(open[k]); delete open[k]; }
      for (const h of H) {
        const o = open[h.k];
        if (o) { o.to = s; o.t2 = e.t; o.n++; if (h.lv > o.lv) Object.assign(o, { lv: h.lv, what: h.what, how: h.how }); }
        else open[h.k] = { k: h.k, lv: h.lv, what: h.what, how: h.how, day: di, from: s, to: s, t1: e.t, t2: e.t, n: 1, src: e.how };
      }
    });
    legs.push(...Object.values(open));
  });
  // cold heads-ups (level 1) only when not part of a bigger warning, to keep the list short
  return legs.filter(l => l.lv >= 2 || l.k === "cold").sort((a, b) => a.day - b.day || b.lv - a.lv || a.t1 - b.t1);
}

// An alert matters only where its time window overlaps when you'll be at that point (an hour's margin).
// later=true gives the others: active alerts on the route that end before you get there.
function alertLegs(later) {
  if (!WX.alerts) return [];
  const exp = expectedTimes(), now = Date.now(), out = [];
  for (const a of WX.alerts) {
    if (a.ends && a.ends < now) continue;
    const all = a.stops.map(id => R.stops.find(s => s.id === id)).filter(Boolean).sort((x, y) => x.mile - y.mile);
    const hit = all.filter(s => { const t = exp[s.id].t; return t == null || ((!a.onset || t >= a.onset - MS_H) && (!a.ends || t <= a.ends + MS_H)); });
    const st = later ? (hit.length ? [] : all) : hit;
    if (!st.length) continue;
    const lv = /Extreme|Severe/.test(a.severity) ? 3 : a.severity === "Moderate" ? 2 : 1;
    out.push(Object.assign({}, a, { lv, from: st[0], to: st[st.length - 1], days: [...new Set(st.map(s => s.day))] }));
  }
  return out.sort((a, b) => b.lv - a.lv || a.from.mile - b.from.mile);
}
function legName(l) { return l.to.name !== l.from.name ? `${l.from.name} → ${l.to.name}` : l.from.name; }

function wxCounts(di) {
  const legs = wxLegs().filter(l => di == null || l.day === di), al = alertLegs().filter(a => di == null || a.days.includes(di));
  return { high: legs.filter(l => l.lv === 3).length + al.filter(a => a.lv === 3).length,
           mod: legs.filter(l => l.lv === 2).length + al.filter(a => a.lv === 2).length, legs, al };
}

const HAZ_ICON = { ice: "alert", snow: "snow", blackice: "snow", wind: "wind", vis: "fog", storm: "alert", cold: "temp" };
// What to show for a stop: the live forecast at the hour you'll be there, else the plan's own words.
function wxFor(s, exp) {
  const e = (exp || expectedTimes())[s.id], t = e && e.t, w = wxAt(R.stops.indexOf(s), t);
  const night = t != null && isNight(s.lat, s.lon, t);
  if (w) return { live: true, kind: wxKind(w.code), night, temp: w.temp, feels: w.feels, wind: w.wind, gust: w.gust, pop: w.pop, t, haz: hazards(w, s).sort((a, b) => b.lv - a.lv) };
  if (s.wx) {
    const m = /(-?\d+)(?:–(-?\d+))?°F/.exec(s.wx);
    return { live: false, kind: wxKindFromText(s.wx), night, temp: m ? (m[2] ? (+m[1] + +m[2]) / 2 : +m[1]) : null, t, haz: [] };
  }
  return { live: false, kind: null, night, temp: null, t, haz: [] };
}
// The worst warning level on each stop of a day (for the coloured rail of the timeline): stop id → 0..3.
function stopLevels(di) {
  const out = {}, st = dayStops(di);
  for (const l of wxLegs()) {
    if (l.day !== di || l.lv < 2) continue;
    const a = st.indexOf(l.from), b = st.indexOf(l.to);
    for (let i = a; i <= b; i++) if (i >= 0) out[st[i].id] = Math.max(out[st[i].id] || 0, l.lv);
  }
  for (const al of alertLegs()) {
    if (!al.days.includes(di)) continue;
    for (const id of al.stops) { const s = st.find(x => x.id === id); if (s && al.lv >= 2 && s.mile >= al.from.mile && s.mile <= al.to.mile) out[id] = Math.max(out[id] || 0, al.lv); }
  }
  return out;
}
function dayLevel(di) { const c = wxCounts(di); return c.high ? 3 : c.mod ? 2 : 0; }