// Line icons (24×24, drawn with the text colour) and small weather pictures.
// Several shapes follow the Feather icon set (MIT licence, feathericons.com).
"use strict";
const ICONS = {
  trip: '<circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="5" r="2.5"/><path d="M8.5 19H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5"/>',
  weather: '<path d="M20 17.58A5 5 0 0 0 18 8h-1.26A8 8 0 1 0 4 16.25"/><path d="M8 16h.01M8 20h.01M12 18h.01M12 22h.01M16 16h.01M16 20h.01"/>',
  map: '<polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><path d="M8 2v16M16 6v16"/>',
  prep: '<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  more: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  nav: '<polygon points="3 11 22 2 13 21 11 13 3 11"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  sun: '<circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/>',
  wind: '<path d="M9.59 4.59A2 2 0 1 1 11 8H2m10.59 11.41A2 2 0 1 0 14 16H2m15.73-8.27A2.5 2.5 0 1 1 19.5 12H2"/>',
  temp: '<path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/>',
  drop: '<path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  locate: '<circle cx="12" cy="12" r="8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="2" fill="currentColor"/>',
  bag: '<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
  link: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><path d="M10 14L21 3"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
  cam: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  chev: '<polyline points="9 18 15 12 9 6"/>',
  battery: '<rect x="1" y="6" width="18" height="12" rx="2"/><path d="M23 13v-2"/>',
  type: '<polyline points="4 7 4 4 20 4 20 7"/><path d="M9 20h6M12 4v16"/>',
  screen: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><path d="M12 3v12"/>',
  undo: '<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
  coffee: '<path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><path d="M6 1v3M10 1v3M14 1v3"/>',
  food: '<path d="M5 2v7a2 2 0 0 0 4 0V2M7 9v13M17 2c-2 2-3 4.500-3 8h3zM17 10v12"/>',
  fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M6 7h6v4H6z"/><path d="M14 9h2a2 2 0 0 1 2 2v6a1.500 1.500 0 0 0 3 0V8l-3-3"/>',
  bed: '<path d="M3 18V6M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="10.500" r="1.800"/>',
  bowl: '<path d="M3 11h18l-2 8H5z"/><path d="M8 7c0-1.500 1-1.500 1-3M12 7c0-1.500 1-1.500 1-3M16 7c0-1.500 1-1.500 1-3"/>',
  pill: '<rect x="2.500" y="8" width="19" height="8" rx="4" transform="rotate(-45 12 12)"/><path d="M9.200 9.200l5.600 5.600"/>',
  snow: '<path d="M12 2v20M3.340 7l17.320 10M20.660 7L3.340 17M9 4l3 3 3-3M9 20l3-3 3 3"/>',
  car: '<path d="M5 11l1.500-4.500A2 2 0 0 1 8.400 5h7.200a2 2 0 0 1 1.900 1.500L19 11"/><rect x="3" y="11" width="18" height="6" rx="2"/><path d="M6 17v2M18 17v2M7 14h.01M17 14h.01"/>',
  mountain: '<path d="M2 20l7-12 4 6 2-3 7 9z"/>',
  sparkle: '<path d="M11 3l1.900 5.100L18 10l-5.100 1.900L11 17l-1.900-5.100L4 10l5.100-1.900z"/><path d="M19 15l.800 2.200L22 18l-2.200.800L19 21l-.800-2.200L16 18l2.200-.800z"/>',
  store: '<path d="M3 9l1.500-5h15L21 9M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M5 12v8h14v-8M10 20v-5h4v5"/>',
  tool: '<path d="M14.700 6.300a1 1 0 0 0 0 1.400l1.600 1.600a1 1 0 0 0 1.400 0l3.770-3.770a6 6 0 0 1-7.940 7.940l-6.910 6.910a2.120 2.120 0 0 1-3-3l6.910-6.910a6 6 0 0 1 7.940-7.940l-3.760 3.760z"/>',
  sunrise: '<path d="M17 18a5 5 0 0 0-10 0M12 2v7M4.220 10.220l1.420 1.420M1 18h2M21 18h2M18.360 11.640l1.420-1.420M23 22H1M8 6l4-4 4 4"/>',
  sunset: '<path d="M17 18a5 5 0 0 0-10 0M12 9V2M4.220 10.220l1.420 1.420M1 18h2M21 18h2M18.360 11.640l1.420-1.420M23 22H1M16 5l-4 4-4-4"/>',
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
  tree: '<path d="M12 22v-6M12 2l5 7h-3l4 7H6l4-7H7z"/>',
  vet: '<circle cx="12" cy="12" r="10"/><path d="M12 7v10M7 12h10"/>',
  gps: '<path d="M5 12.550a11 11 0 0 1 14.080 0M1.420 9a16 16 0 0 1 21.160 0M8.530 16.110a6 6 0 0 1 6.950 0M12 20h.01"/>',
  road: '<path d="M7 21L9.500 3M17 21L14.500 3M12 5v2M12 11v2M12 17v2"/>',
  fog: '<path d="M3 8h13M6 12h15M3 16h11M17 16h4"/>',
  toll: '<circle cx="12" cy="12" r="9"/><path d="M15 9.500c-.500-1-1.600-1.500-3-1.500-1.700 0-3 .800-3 2s1 1.700 3 2 3 .800 3 2-1.300 2-3 2c-1.400 0-2.500-.500-3-1.500M12 6v2M12 16v2"/>',
  deer: '<path d="M8 3v3a3 3 0 0 0 3 3M5 5l3 1M16 3v3a3 3 0 0 1-3 3M19 5l-3 1M11 9h2l1 4-2 8-2-8z"/>',
  cone: '<path d="M10 3h4l5 16H5zM7.500 11h9M6 16h12M3 21h18"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.730 21a2 2 0 0 1-3.460 0"/>',
};
// Filled shapes: the paw reads better solid.
const ICONS_FILLED = {
  paw: '<ellipse cx="5.500" cy="10.500" rx="1.900" ry="2.600"/><ellipse cx="9.700" cy="6" rx="1.900" ry="2.700"/><ellipse cx="14.300" cy="6" rx="1.900" ry="2.700"/><ellipse cx="18.500" cy="10.500" rx="1.900" ry="2.600"/><path d="M12 11.500c-2.700 0-5.200 2.700-5.200 5.200 0 1.700 1.200 2.600 2.700 2.600 1 0 1.700-.500 2.500-.500s1.500.500 2.500.500c1.500 0 2.700-.900 2.700-2.600 0-2.500-2.500-5.200-5.200-5.200z"/>',
};
function ic(name, cls) {
  const c = "ic" + (cls ? " " + cls : "");
  if (ICONS_FILLED[name]) return `<svg class="${c}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICONS_FILLED[name]}</svg>`;
  return `<svg class="${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
}

// Weather pictures: sun or moon, cloud, and what falls. kind: clear | partly | cloud | fog | rain | snow | ice | storm.
function wxKind(code) {
  if (code == null) return "cloud";
  if (code <= 1) return "clear";
  if (code === 2) return "partly";
  if (code === 3) return "cloud";
  if (code === 45 || code === 48) return "fog";
  if ([56, 57, 66, 67].includes(code)) return "ice";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if (code >= 95) return "storm";
  return "rain";
}
// The plan's own words ("Snow showers (60%), ~26°F") when the live forecast does not reach that far.
function wxKindFromText(t) {
  t = (t || "").toLowerCase();
  if (/freezing/.test(t)) return "ice";
  if (/snow/.test(t)) return "snow";
  if (/rain|shower|drizzle/.test(t)) return "rain";
  if (/fog/.test(t)) return "fog";
  if (/partly|mostly sunny|partly\/mostly/.test(t)) return "partly";
  if (/sunny|clear/.test(t)) return "clear";
  return "cloud";
}
function wxGlyph(kind, night, cls) {
  const sun = night
    ? '<path d="M23 9.500A7 7 0 1 1 15.500 2a5.500 5.500 0 0 0 7.500 7.500z" fill="#a9b6ff"/>'
    : '<circle cx="16" cy="10" r="5" fill="#f5b301"/><path d="M16 1.500v2M16 16.500v2M7.500 10h2M22.500 10h2M10 4l1.400 1.400M20.600 14.600L22 16M22 4l-1.400 1.400M10 16l1.400-1.400" stroke="#f5b301" stroke-width="2" stroke-linecap="round"/>';
  const bigSun = night
    ? '<path d="M25 18A10 10 0 1 1 14 7a8 8 0 0 0 11 11z" fill="#a9b6ff"/>'
    : '<circle cx="16" cy="16" r="6.500" fill="#f5b301"/><path d="M16 4v3M16 25v3M4 16h3M25 16h3M7.500 7.500l2.100 2.100M22.400 22.400l2.100 2.100M24.500 7.500l-2.100 2.100M9.600 22.400l-2.100 2.100" stroke="#f5b301" stroke-width="2.200" stroke-linecap="round"/>';
  const cloud = (y, fill) => `<path transform="translate(0 ${y})" d="M9.500 21a5.500 5.500 0 0 1-.6-10.970A7.500 7.500 0 0 1 23.400 11.500 4.800 4.800 0 0 1 23 21z" fill="${fill}"/>`;
  let s;
  if (kind === "clear") s = bigSun;
  else if (kind === "partly") s = sun + cloud(3, "var(--cloud)");
  else if (kind === "cloud") s = cloud(1, "var(--cloud)");
  else if (kind === "fog") s = cloud(-3, "var(--cloud)") + '<path d="M6 23h20M9 27.500h14" stroke="var(--cloud)" stroke-width="2.200" stroke-linecap="round"/>';
  else if (kind === "rain") s = cloud(-3, "var(--cloud)") + '<path d="M11 22l-1.500 5M16.500 22L15 27M22 22l-1.500 5" stroke="#3b9bff" stroke-width="2.200" stroke-linecap="round"/>';
  else if (kind === "snow") s = cloud(-3, "var(--cloud)") + '<g fill="#5cc4ff"><circle cx="10" cy="23" r="1.700"/><circle cx="16" cy="26.500" r="1.700"/><circle cx="22" cy="23" r="1.700"/><circle cx="13" cy="29.500" r="1.300"/><circle cx="19" cy="29.800" r="1.300"/></g>';
  else if (kind === "ice") s = cloud(-3, "var(--cloud)") + '<path d="M11 22l-1.500 5M22 22l-1.500 5" stroke="#3b9bff" stroke-width="2.200" stroke-linecap="round"/><path d="M16 21.500l2.500 4-2.500 4-2.500-4z" fill="#ff6b6b"/>';
  else s = cloud(-3, "var(--cloud-dark)") + '<path d="M17.500 20l-4 5.500h4l-2.500 5" stroke="#f5b301" stroke-width="2.200" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
  return `<svg class="wxg${cls ? " " + cls : ""}" viewBox="0 0 32 32" aria-hidden="true">${s}</svg>`;
}
const WX_WORD = { clear: "Clear", partly: "Partly cloudy", cloud: "Cloudy", fog: "Fog", rain: "Rain", snow: "Snow", ice: "Freezing rain", storm: "Thunderstorm" };
