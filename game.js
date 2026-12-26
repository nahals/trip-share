// JINGLE JAM: the game behind the share page's Real-time button. Santa's sleigh, left to right, through traffic.
// Fetched only when the button is pressed (share.js openGame). Everything is made here: the pictures are drawn with
// rectangles on a 256x224 canvas, the sound with Web Audio, and the tunes are old carols in the public domain
// (Jingle Bells, 1857; Deck the Halls, a Welsh air of the 1700s). It asks the network for nothing but its own game.css.
"use strict";
window.SleighGame = (() => {
  const W = 256, H = 224, DT = 1 / 60;
  const LANES = 5, ROAD = 98, LANE_H = 20;               // lanes 0-1 come towards the sleigh, 2-4 go its way
  const PX = 26, HIT_L = 33, HIT_R = 81;                 // the sleigh's left edge, and the part of it that can be hit
  const laneY = l => ROAD + 1 + l * LANE_H;              // the top of a lane
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private window */ } } };
  function rng(a) { return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // ---------- the rules (no drawing or sound here; `emit` tells the rest what happened) ----------
  // w: width; k: how fast it closes in, as a share of the sleigh's own speed (oncoming traffic is over 1)
  const TYPES = {
    car: { w: 31, k: .62 }, tree: { w: 33, k: .58 }, pickup: { w: 33, k: .66 }, truck: { w: 62, k: .54 }, plow: { w: 42, k: .8 },
  };
  class Sim {
    constructor(seed, emit) {
      this.rnd = rng(seed); this.emit = emit || (() => {});
      Object.assign(this, { t: 0, v: 92, dist: 0, score: 0, lives: 3, inv: 1.5, lane: 3, y: laneY(3), cars: [], items: [], mult: 1, run: 0,
        nextCar: .8, nextGift: 1.6, nextCookie: 20, stage: 1, over: false, hold: 0, holdT: 0, hitT: 0 });
    }
    press(d) { this.hold = d; this.holdT = 0; this.move(d); }
    release(d) { if (!d || this.hold === d) this.hold = 0; }
    move(d) { const n = clamp(this.lane + d, 0, LANES - 1); if (n !== this.lane) { this.lane = n; this.emit("move", d); } }
    step(dt) {
      if (this.over) return;
      this.t += dt;
      this.v = 92 + 98 * (1 - Math.exp(-this.t / 80)) + Math.min(45, this.t * .12);
      this.dist += this.v * dt;
      this.score += this.v * dt * .1;
      this.inv = Math.max(0, this.inv - dt);
      this.hitT = Math.max(0, this.hitT - dt);
      const st = 1 + Math.floor(this.t / 25);
      if (st !== this.stage) { this.stage = st; this.emit("stage", st); }
      if (this.hold) { this.holdT += dt; if (this.holdT > .24) { this.holdT -= .13; this.move(this.hold); } }
      const ty = laneY(this.lane), dy = 175 * dt;
      this.y = Math.abs(ty - this.y) <= dy ? ty : this.y + Math.sign(ty - this.y) * dy;

      for (const c of this.cars) {
        c.x -= this.v * c.k * dt;
        if (c.lane < 2 && !c.honked && c.x < 236) { c.honked = true; if (c.lane === this.lane) this.emit("honk"); }
        if (!this.inv && c.x < HIT_R && c.x + c.w > HIT_L && Math.abs(laneY(c.lane) - this.y) < 11) this.hit();
      }
      for (const g of this.items) {
        g.x -= this.v * dt;
        if (g.x < HIT_R + 6 && g.x + 11 > HIT_L - 6 && Math.abs(laneY(g.lane) - this.y) < 13) {
          g.got = true;
          if (g.kind === "cookie") { this.lives = Math.min(3, this.lives + 1); this.emit("life", g); }
          else {
            const pts = (g.lane < 2 ? 200 : 100) * this.mult;       // braver lanes pay double
            this.score += pts; g.pts = pts;
            if (++this.run % 5 === 0) this.mult = Math.min(5, this.mult + 1);
            this.emit("gift", g);
          }
        }
      }
      this.cars = this.cars.filter(c => c.x + c.w > -4);
      this.items = this.items.filter(g => !g.got && g.x > -14);

      if ((this.nextCar -= dt) <= 0) {
        for (let n = 0; n < 8; n++) if (this.trySpawn()) break;
        this.nextCar = (.42 + .55 * Math.exp(-this.t / 60)) * (.7 + .6 * this.rnd());
      }
      if ((this.nextGift -= dt) <= 0) { this.dropItem("gift"); this.nextGift = .9 + this.rnd() * 1.1; }
      if ((this.nextCookie -= dt) <= 0) { if (this.lives < 3) this.dropItem("cookie"); this.nextCookie = 18 + this.rnd() * 8; }
    }
    hit() {
      this.lives--; this.inv = 2.2; this.hitT = .35; this.mult = 1; this.run = 0;
      if (this.lives <= 0) { this.over = true; this.hold = 0; }
      this.emit(this.over ? "over" : "hit");
    }
    trySpawn() {
      const r = this.rnd, lane = r() < .3 ? this.lane : Math.floor(r() * LANES), on = lane < 2, p = r();
      const kind = p < .5 ? "car" : p < .63 ? "tree" : p < .77 ? "pickup" : p < .91 ? "truck" : "plow", T = TYPES[kind];
      const k = on ? (kind === "truck" || kind === "plow" ? 1.08 : 1.18) : T.k;
      // oncoming traffic starts further out: its lane shows a warning before it arrives
      const c = { kind, lane, on, k, w: T.w, x: W + 6 + (on ? this.v * k * .75 : 0), hue: Math.floor(r() * 5), id: this.dist };
      for (const o of this.cars) if (o.lane === lane && this.meets(c, o, 14)) return false;
      for (const g of this.items) if (g.lane === lane && this.meets(c, g, 6)) return false;
      if (!this.passable([...this.cars, c])) return false;
      this.cars.push(c);
      return true;
    }
    // Do two things in one lane touch before the first of them is gone?
    meets(a, b, gap) {
      const [f, s] = a.x < b.x ? [a, b] : [b, a];         // f is in front, nearer the sleigh
      if (s.x < f.x + f.w + gap) return true;
      const t = (f.x + f.w + 4) / (this.v * f.k);         // when f has left the screen
      return s.x - this.v * s.k * t < f.x + f.w - this.v * f.k * t + gap;
    }
    // The promise that there is always a way through: from the lane the sleigh is in, looks for a series of unhurried lane
    // changes (.24 s each, where the sleigh needs about .11) that touches nothing until everything on the road has passed.
    passable(cars) {
      const dt = .12, v = this.v * 1.04, pad = 7;
      const end = Math.max(...cars.map(c => (c.x + c.w - HIT_L + pad) / (v * c.k))), N = Math.ceil(Math.max(0, end) / dt) + 1;
      const hitAt = (l, a, b) => cars.some(c => c.lane === l && c.x - v * c.k * b < HIT_R + pad && c.x + c.w - v * c.k * a > HIT_L - pad);
      const at = new Uint8Array(N + 3);
      at[0] = 1 << this.lane;
      for (let i = 0; i < N; i++) for (let l = 0; l < LANES; l++) {
        if (!(at[i] >> l & 1)) continue;
        const a = i * dt;
        if (!hitAt(l, a, a + dt)) at[i + 1] |= 1 << l;
        if (!hitAt(l, a, a + 2 * dt)) for (const m of [l - 1, l + 1]) if (m >= 0 && m < LANES && !hitAt(m, a, a + 2 * dt)) at[i + 2] |= 1 << m;
      }
      return at[N] > 0;
    }
    dropItem(kind) {
      for (let n = 0; n < 6; n++) {
        const lane = Math.floor(this.rnd() * LANES), g = { kind, lane, x: W + 4, w: 12, k: 1, hue: Math.floor(this.rnd() * 4) };
        if (this.items.some(o => o.lane === lane && o.x > W - 20) || this.cars.some(c => c.lane === lane && this.meets(g, c, 6))) continue;
        this.items.push(g); return;
      }
    }
  }

  // ---------- pictures ----------
  const C = { ink: "#0c0a24", white: "#f8f8ff", snow: "#dfe8ff", ice: "#a9bcf0", gold: "#ffd048", amber: "#f08c28", red: "#d8283c", dred: "#8c1434", green: "#28a858", dgreen: "#146040",
    blue: "#3c78e8", skin: "#f8c09c", brown: "#a86838", dbrown: "#6c3c28", tan: "#e0b080", glass: "#90d0f0", dglass: "#4878b0", tyre: "#181828", hub: "#a8b0c8" };
  function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
  // A sprite: fn draws rectangles; a dark one-pixel outline is added around whatever it drew.
  function sprite(w, h, fn, outline = C.ink) {
    const c = canvas(w + 2, h + 2), g = c.getContext("2d", { willReadFrequently: true });
    const r = (x, y, a, b, col) => { if (col) { g.fillStyle = col; g.fillRect(x + 1, y + 1, a, b); } else g.clearRect(x + 1, y + 1, a, b); };
    fn(r, g);
    if (outline) {
      const d = g.getImageData(0, 0, w + 2, h + 2).data, on = (x, y) => x >= 0 && y >= 0 && x < w + 2 && y < h + 2 && d[(y * (w + 2) + x) * 4 + 3] > 0;
      g.fillStyle = outline;
      for (let y = 0; y < h + 2; y++) for (let x = 0; x < w + 2; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) g.fillRect(x, y, 1, 1);
    }
    return c;
  }
  function flip(c) { const o = canvas(c.width, c.height), g = o.getContext("2d"); g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(c, 0, 0); return o; }

  // 5x7 letters: seven rows of five bits, each row one base-32 digit
  const FONT = { A: "ehhvhhh", B: "uhhuhhu", C: "ehggghe", D: "uhhhhhu", E: "vgguggv", F: "vgguggg", G: "ehgnhhf", H: "hhhvhhh", I: "e44444e", J: "72222ic", K: "hikokih", L: "ggggggv",
    M: "hrllhhh", N: "hhpljhh", O: "ehhhhhe", P: "uhhuggg", Q: "ehhhlid", R: "uhhukih", S: "fgge11u", T: "v444444", U: "hhhhhhe", V: "hhhhha4", W: "hhhllla", X: "hha4ahh", Y: "hhha444", Z: "v1248gv",
    0: "ehjlphe", 1: "4c4444e", 2: "eh1248v", 3: "v2421he", 4: "26aiv22", 5: "vgu11he", 6: "68guhhe", 7: "v124888", 8: "ehhehhe", 9: "ehhf12c",
    "!": "4444404", "?": "eh12404", ".": "00000cc", ",": "0000448", "'": "4480000", "-": "000e000", ":": "0cc0cc0", ";": "0cc0c48", ")": "8422248", "(": "2488842", "+": "044v440", "*": "00ha4ah", "/": "01248g0" };
  const bits = (ch, y) => FONT[ch] ? parseInt(FONT[ch][y], 32) : 0;
  const glyphs = new Map();
  function glyph(ch, col) {
    const k = col + ch;
    if (!glyphs.has(k)) { const c = canvas(5, 7), g = c.getContext("2d"); g.fillStyle = col; for (let y = 0; y < 7; y++) for (let x = 0; x < 5; x++) if (bits(ch, y) >> (4 - x) & 1) g.fillRect(x, y, 1, 1); glyphs.set(k, c); }
    return glyphs.get(k);
  }
  const textW = s => s.length * 6 - 1;
  function text(g, s, x, y, col = C.white, align = 0) {     // align: 0 left, .5 middle, 1 right
    x = Math.round(x - textW(s) * align);
    for (const dark of [true, false]) for (let i = 0; i < s.length; i++) if (s[i] !== " ") g.drawImage(glyph(s[i], dark ? C.ink : col), x + i * 6 + (dark ? 1 : 0), y + (dark ? 1 : 0));
  }
  function logo(s, k, cols) {                                // big letters in colour bands with snow lying on top
    return sprite(s.length * 6 * k - k + 2, 7 * k + 4, r => {
      for (let i = 0; i < s.length; i++) for (let x = 0; x < 5; x++) for (let y = 0; y < 7; y++) {
        if (!(bits(s[i], y) >> (4 - x) & 1)) continue;
        const X = (i * 6 + x) * k, Y = y * k + 3;
        for (let j = 0; j < k; j++) r(X, Y + j, k, 1, cols[Math.floor((y * k + j) / (7 * k) * cols.length)]);
        r(X, Y, 1, k, "#fff0a0");
        if (!y || !(bits(s[i], y - 1) >> (4 - x) & 1)) { r(X, Y - 1, k, 2, C.white); if ((i + x + y) % 2) r(X + 1, Y + 1, k - 2, 1, C.snow); if (!y) r(X + (x % 2), Y - 2, k - 1, 1, C.white); }
      }
    });
  }

  const PAINT = [["#e84848", "#a01c38", "#ff9080"], ["#3c80e8", "#204898", "#88b8ff"], ["#f0c040", "#b07820", "#fff098"], ["#48b868", "#1c7048", "#98e898"], ["#b8c0d8", "#707898", "#f0f4ff"]];
  function wheel(r, x, y) { r(x + 1, y, 4, 6, C.tyre); r(x, y + 1, 6, 4, C.tyre); r(x + 2, y + 2, 2, 2, C.hub); }
  function carArt(hue, tree) {
    const [m, d, l] = PAINT[hue], y0 = tree ? 6 : 0;
    return sprite(tree ? 33 : 31, 15 + y0, r => {
      r(8, 1 + y0, 13, 6, d); r(7, 3 + y0, 16, 4, d); r(6, 5 + y0, 19, 2, d);
      r(9, 2 + y0, 5, 4, C.glass); r(8, 4 + y0, 6, 2, C.glass); r(16, 2 + y0, 5, 4, C.glass); r(16, 4 + y0, 7, 2, C.glass); r(9, 5 + y0, 5, 1, C.dglass); r(16, 5 + y0, 7, 1, C.dglass);
      r(1, 7 + y0, 29, 5, m); r(0, 8 + y0, 31, 3, m); r(2, 7 + y0, 26, 1, l); r(0, 11 + y0, 31, 1, d); r(2, 12 + y0, 27, 1, d); r(15, 8 + y0, 1, 3, d); r(17, 8 + y0, 2, 1, d);
      r(29, 8 + y0, 2, 2, "#fff8b0"); r(0, 8 + y0, 2, 2, "#ff5050");
      wheel(r, 4, 9 + y0); wheel(r, 21, 9 + y0);
      if (!tree) r(9, 0, 11, 1, C.white);
      else {                                                 // a Christmas tree going home on the roof
        r(1, 4, 3, 2, C.brown); r(4, 1, 5, 6, C.dgreen); r(7, 0, 7, 7, C.green); r(13, 1, 7, 5, C.dgreen); r(18, 1, 5, 5, C.green); r(23, 2, 5, 3, C.dgreen); r(28, 3, 3, 1, C.green);
        r(8, 1, 3, 1, "#78d878"); r(19, 2, 3, 1, "#78d878"); r(11, 0, 1, 7, C.gold); r(20, 1, 1, 5, C.gold); r(8, 0, 2, 1, C.white); r(15, 1, 3, 1, C.white);
      }
    });
  }
  function pickupArt(hue) {
    const [m, d, l] = PAINT[hue];
    return sprite(33, 16, r => {
      r(13, 1, 11, 7, d); r(12, 3, 14, 4, d); r(14, 2, 4, 4, C.glass); r(19, 2, 5, 4, C.glass); r(20, 4, 5, 2, C.glass); r(14, 0, 9, 1, C.white);
      r(1, 5, 4, 3, C.red); r(2, 5, 1, 3, C.gold); r(5, 3, 5, 5, C.blue); r(7, 3, 1, 5, C.white); r(10, 5, 2, 3, C.green);
      r(0, 8, 33, 5, m); r(0, 8, 33, 1, l); r(0, 12, 33, 1, d); r(12, 8, 1, 4, d); r(31, 9, 2, 2, "#fff8b0"); r(0, 9, 2, 2, "#ff5050");
      wheel(r, 4, 10); wheel(r, 23, 10);
    });
  }
  function truckArt(hue) {
    const [m, d, l] = PAINT[hue];
    return sprite(62, 23, r => {
      r(0, 1, 43, 17, "#e8ecf8"); r(0, 0, 43, 1, C.white); r(0, 16, 43, 2, "#8890b0");
      for (let i = -14; i < 43; i += 10) for (let j = 0; j < 11; j++) { const x = i + j; r(Math.max(0, x), 4 + j, clamp(Math.min(5, 43 - x, x + 5), 0, 5), 1, x + 5 > 0 && x < 43 ? C.red : "#e8ecf8"); }
      r(0, 3, 43, 1, C.dred); r(0, 15, 43, 1, C.dred); r(14, 6, 15, 7, C.white); r(20, 6, 3, 7, C.green); r(14, 8, 15, 2, C.green); r(18, 5, 3, 1, C.gold); r(22, 5, 3, 1, C.gold);
      r(45, 4, 10, 14, m); r(53, 9, 8, 9, m); r(45, 4, 10, 1, l); r(55, 9, 6, 1, l); r(48, 6, 7, 5, C.glass); r(48, 10, 7, 1, C.dglass); r(45, 16, 16, 2, d); r(43, 12, 2, 5, "#404860"); r(46, 0, 1, 4, C.hub);
      r(60, 12, 2, 3, "#fff8b0"); r(46, 3, 8, 1, C.white); r(0, 13, 1, 3, "#ff5050");
      wheel(r, 3, 17); wheel(r, 10, 17); wheel(r, 34, 17); wheel(r, 51, 17);
    });
  }
  const plowArt = lit => sprite(42, 21, r => {
    r(0, 7, 21, 8, C.amber); r(0, 7, 21, 1, "#ffc070"); r(1, 5, 19, 2, C.white); r(3, 4, 14, 1, C.white); r(0, 13, 21, 2, "#a85818");
    r(22, 3, 11, 12, C.amber); r(22, 3, 11, 1, "#ffc070"); r(25, 5, 8, 5, C.glass); r(25, 9, 8, 1, C.dglass); r(32, 9, 4, 6, C.amber); r(0, 15, 36, 2, "#585878");
    r(25, 1, 4, 2, lit ? "#fff890" : "#c86818"); r(35, 10, 2, 2, "#fff8b0");
    r(38, 9, 2, 10, C.gold); r(39, 8, 2, 11, "#e8b020"); r(41, 7, 1, 3, C.gold); r(40, 17, 2, 2, C.gold); r(36, 14, 2, 2, "#585878"); r(39, 11, 2, 1, C.ink); r(39, 14, 2, 1, C.ink);
    wheel(r, 3, 14); wheel(r, 25, 14);
  });

  function deer(r, x, y, f, lead) {
    const b = C.brown, k = C.dbrown;
    r(x + 1, y + 7, 9, 4, b); r(x + 2, y + 6, 7, 1, "#c88850"); r(x + 2, y + 10, 7, 1, k); r(x, y + 6, 2, 2, C.white);
    r(x + 8, y + 4, 3, 4, b); r(x + 9, y + 3, 5, 3, b); r(x + 9, y + 3, 4, 1, "#c88850"); r(x + 12, y + 5, 2, 1, C.tan); r(x + 11, y + 4, 1, 1, C.ink);
    r(x + 14, y + 4, lead ? 2 : 1, lead ? 2 : 1, lead ? "#ff3040" : C.ink);
    r(x + 9, y, 1, 3, C.tan); r(x + 8, y, 1, 1, C.tan); r(x + 11, y, 1, 3, C.tan); r(x + 12, y, 1, 1, C.tan); r(x + 7, y + 3, 2, 1, b);
    r(x + 7, y + 6, 1, 5, C.red); r(x + 7, y + 8, 1, 1, C.gold);
    const L = [[[0, 11, 2, 1], [-1, 12, 2, 1], [2, 11, 1, 2], [9, 11, 2, 1], [11, 12, 2, 1], [8, 11, 1, 2]], [[1, 11, 1, 3], [3, 11, 1, 2], [8, 11, 1, 2], [9, 11, 1, 3]],
      [[2, 11, 1, 2], [3, 13, 2, 1], [4, 11, 1, 2], [7, 11, 1, 2], [6, 13, 2, 1], [9, 11, 1, 2]], [[1, 11, 1, 3], [3, 11, 1, 2], [8, 11, 1, 2], [9, 11, 1, 3]]][f];
    for (const [a, q, w, h] of L) r(x + a, y + q, w, h, k);
  }
  const sleighArt = f => sprite(60, 22, r => {
    const up = [0, 1, 1, 0][f];
    r(22, 10, 24, 1, "#c89050"); r(24, 9, 8, 1, "#c89050");
    r(1, 3, 8, 9, C.brown); r(2, 2, 6, 2, C.brown); r(2, 4, 2, 7, "#d09058"); r(1, 0, 4, 4, C.green); r(2, 0, 1, 4, C.gold); r(6, 1, 3, 3, C.blue); r(7, 1, 1, 3, C.white);
    r(10, 6, 7, 7, C.red); r(10, 10, 7, 1, C.ink); r(13, 10, 2, 1, C.gold); r(13, 5, 5, 3, C.white); r(14, 8, 3, 1, C.white); r(14, 3, 4, 2, C.skin); r(16, 3, 1, 1, C.ink); r(18, 4, 1, 1, "#f09080");
    r(11, 0, 5, 2, C.red); r(10, 1, 3, 3, C.red); r(12, 2, 6, 1, C.white); r(8, 3, 2, 2, C.white); r(15, 8, 5, 2, "#f04850"); r(20, 8, 2, 3, C.green);
    r(0, 11, 22, 6, "#c02038"); r(0, 8, 2, 4, "#c02038"); r(20, 8, 3, 7, "#c02038"); r(22, 6, 2, 3, C.gold); r(0, 11, 21, 1, C.gold); r(0, 7, 2, 1, C.gold); r(1, 15, 21, 2, C.dred); r(5, 13, 2, 1, C.gold); r(10, 13, 2, 1, C.gold); r(15, 13, 2, 1, C.gold);
    r(4, 17, 1, 2, C.gold); r(16, 17, 1, 2, C.gold); r(1, 19, 23, 1, C.gold); r(24, 18, 1, 1, C.gold); r(25, 16, 1, 2, C.gold);
    deer(r, 28, 3 + up, f, false); deer(r, 43, 3 + (1 - up), (f + 1) % 4, true);
  });
  const giftArt = h => sprite(11, 11, r => {
    const [m, d] = [["#e83848", "#981830"], ["#38a0f0", "#2058a8"], ["#40c060", "#187040"], ["#c060e0", "#703098"]][h], z = h === 2 ? C.red : C.gold;
    r(0, 3, 11, 8, m); r(0, 9, 11, 2, d); r(0, 3, 11, 2, d); r(0, 3, 11, 1, m); r(4, 3, 3, 8, z); r(2, 0, 3, 2, z); r(6, 0, 3, 2, z); r(4, 1, 3, 2, z); r(1, 5, 1, 3, C.white);
  });
  const cookieArt = () => sprite(11, 11, r => { r(2, 0, 7, 11, "#d8984c"); r(0, 2, 11, 7, "#d8984c"); r(1, 1, 9, 9, "#d8984c"); r(3, 1, 4, 1, "#f8d088"); r(2, 9, 7, 1, "#985820"); r(3, 3, 2, 2, C.dbrown); r(7, 4, 2, 2, C.dbrown); r(4, 7, 2, 2, C.dbrown); r(1, 6, 1, 1, C.dbrown); r(8, 8, 1, 1, C.dbrown); });
  const heartArt = full => sprite(9, 8, r => { const m = full ? "#f03850" : "#3a3c68"; r(1, 0, 3, 2, m); r(5, 0, 3, 2, m); r(0, 1, 9, 3, m); r(1, 4, 7, 1, m); r(2, 5, 5, 1, m); r(3, 6, 3, 1, m); r(4, 7, 1, 1, m); if (full) r(1, 1, 2, 1, "#ffb0b8"); });
  const pineArt = (w, h, a, b) => sprite(w, h, r => {
    const m = w >> 1, body = h - 3; r(m - 1, body, 3, 3, C.dbrown);
    for (let y = 0; y < body; y++) { const t = y / body, tier = t * 3 % 1, hw = Math.round((t * .55 + tier * .45) * m); r(m - hw, y, hw * 2 + 1, 1, a); r(m, y, hw + 1, 1, b); if (tier > .75 && hw > 1) { r(m - hw, y, 2, 1, C.white); r(m - hw + 3, y, Math.max(1, hw - 3), 1, C.snow); } }
    r(m, 0, 1, 2, C.white);
  });
  const caneArt = () => sprite(8, 26, r => { for (let y = 2; y < 26; y++) r(0, y, 3, 1, (y >> 1) % 3 ? C.white : C.red); r(1, 0, 6, 1, C.white); r(0, 1, 8, 2, C.white); r(3, 0, 2, 3, C.red); r(6, 2, 2, 4, C.white); r(6, 4, 2, 1, C.red); });
  const signArt = () => sprite(35, 31, (r, g) => { r(5, 21, 2, 10, "#707898"); r(28, 21, 2, 10, "#707898"); r(0, 0, 35, 22, C.white); r(1, 1, 33, 20, "#187848"); for (const [s, y] of [["SPEED", 3], ["OK ;)", 12]]) for (let i = 0; i < s.length; i++) if (s[i] !== " ") g.drawImage(glyph(s[i], C.white), 4 + i * 6, y + 1); });

  function hills(w, h, peaks, cap, cols, seed) {            // a strip of mountains that joins up with itself
    const c = canvas(w, h), g = c.getContext("2d"), r = rng(seed), n = Array.from({ length: w }, () => r());
    for (let x = 0; x < w; x++) {
      let top = 0, side = 0;
      for (const [px, ph, sl] of peaks) { let d = x - px; d = ((d + w / 2) % w + w) % w - w / 2; const q = ph - Math.abs(d) * sl; if (q > top) { top = q; side = d; } }
      top = Math.round(top + (n[x >> 1] - .5) * 2);
      const y = h - top, lit = side < 0, capH = Math.max(0, top - (h - cap)) * .8 + n[x >> 2] * 5;
      g.fillStyle = cols[lit ? 1 : 0]; g.fillRect(x, y, 1, top);
      if (top > h - cap) { g.fillStyle = cols[lit ? 3 : 2]; g.fillRect(x, y, 1, Math.round(capH)); }
      if (n[(x * 7) % w] > .72) { g.fillStyle = cols[lit ? 3 : 2]; g.fillRect(x, y + Math.round(capH) + 3 + (x % 5), 1, 3); }
    }
    return c;
  }
  function art() {
    const A = { sleigh: [0, 1, 2, 3].map(sleighArt), gift: [0, 1, 2, 3].map(giftArt), cookie: cookieArt(), heart: [heartArt(false), heartArt(true)], sign: signArt(), cane: caneArt() };
    const both = c => [c, flip(c)];
    A.car = PAINT.map((_, i) => both(carArt(i, false))); A.tree = PAINT.map((_, i) => both(carArt(i, true))); A.pickup = PAINT.map((_, i) => both(pickupArt(i)));
    A.truck = PAINT.map((_, i) => both(truckArt(i))); A.plow = [both(plowArt(false)), both(plowArt(true))];
    A.pine = [pineArt(15, 24, "#1c6058", "#103c48"), pineArt(21, 34, "#207050", "#124840")];
    A.logo = [logo("JINGLE", 5, ["#fff080", "#ffd048", "#ffb030", "#f88828", "#e85838", "#c83048"]), logo("JAM", 5, ["#c8fff0", "#80f0c0", "#48d888", "#28b068", "#188858", "#106050"])];

    // sky: flat bands with a checkered row where two meet, as an SNES would
    const s = A.sky = canvas(W, ROAD), g = s.getContext("2d"), bands = ["#0a0a30", "#10104a", "#1a1a60", "#282874", "#3c3488", "#584498", "#7c58a4", "#a470a8"];
    bands.forEach((b, i) => { const y = i * 12; g.fillStyle = b; g.fillRect(0, y, W, 14); if (i) { g.fillStyle = bands[i - 1]; for (let x = 0; x < W; x += 2) { g.fillRect(x, y, 1, 1); g.fillRect(x + 1, y + 1, 1, 1); } } });
    g.fillStyle = "#f8f0d0"; for (const [x, y, w, h] of [[230, 28, 14, 22], [226, 32, 22, 14], [228, 30, 18, 18]]) g.fillRect(x, y, w, h);
    g.fillStyle = "#d8cca8"; for (const [x, y, w, h] of [[232, 34, 4, 4], [239, 40, 5, 4], [235, 45, 3, 2], [240, 31, 2, 2]]) g.fillRect(x, y, w, h);
    A.far = hills(512, 62, [[40, 48, .8], [110, 58, .9], [190, 44, .75], [262, 60, .85], [340, 50, .8], [420, 61, .9], [486, 42, .7]], 34, ["#3c3c80", "#5054a0", "#a8b0e8", "#d8e0ff"], 7);
    A.near = hills(512, 40, [[20, 30, .5], [90, 38, .6], [170, 28, .45], [250, 36, .55], [330, 30, .5], [400, 39, .6], [470, 30, .5]], 18, ["#242858", "#303870", "#7884c8", "#a8b8f0"], 21);

    const t = A.trees = canvas(384, 38), q = t.getContext("2d"), r = rng(5);
    q.fillStyle = C.ice; q.fillRect(0, 31, 384, 7); q.fillStyle = C.snow; for (let x = 0; x < 384; x += 4) q.fillRect(x, 30 - Math.round(Math.sin(x / 384 * Math.PI * 6) * 2), 4, 3);
    for (let x = 2; x < 366; x += 9 + Math.floor(r() * 16)) { const p = A.pine[0]; q.drawImage(p, x, 7 + Math.floor(r() * 5)); }

    const d = A.road = canvas(64, H - ROAD + 8), p = d.getContext("2d"), n = rng(3);     // the road, 64 wide, repeated
    p.fillStyle = "#c8d4f8"; p.fillRect(0, 0, 64, 8); p.fillStyle = "#98a8dc"; p.fillRect(0, 5, 64, 3);
    p.fillStyle = "#b0b8d0"; p.fillRect(0, 1, 64, 2); p.fillStyle = "#6870a0"; p.fillRect(0, 3, 64, 1); for (const x of [6, 38]) { p.fillStyle = "#787ea8"; p.fillRect(x, 0, 2, 7); }
    p.fillStyle = "#3c3e5c"; p.fillRect(0, 8, 64, LANES * LANE_H + 2);
    for (let i = 0; i < 150; i++) { p.fillStyle = i % 2 ? "#444668" : "#343652"; p.fillRect(Math.floor(n() * 63), 9 + Math.floor(n() * 99), 2, 1); }
    p.fillStyle = "#e8ecff"; p.fillRect(0, 9, 64, 1); p.fillRect(0, 8 + LANES * LANE_H, 64, 1);
    for (let l = 1; l < LANES; l++) { const y = 8 + l * LANE_H; if (l === 2) { p.fillStyle = "#f0b838"; p.fillRect(0, y - 1, 64, 1); p.fillRect(0, y + 1, 64, 1); } else { p.fillStyle = "#c8ccec"; p.fillRect(4, y, 14, 1); p.fillRect(36, y, 14, 1); } }
    const by = 10 + LANES * LANE_H; p.fillStyle = "#98a8dc"; p.fillRect(0, by, 64, 30); p.fillStyle = "#d8e0ff"; p.fillRect(0, by, 64, 5); p.fillStyle = "#b8c4f0"; for (let x = 0; x < 64; x += 2) p.fillRect(x, by + 5, 1, 1);
    p.fillStyle = "#8494cc"; for (let i = 0; i < 26; i++) p.fillRect(Math.floor(n() * 62), by + 8 + Math.floor(n() * 14), 2, 1);
    return A;
  }

  // ---------- sound ----------
  const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const midi = n => { const s = n[1] === "#"; return 12 * (+n[s ? 2 : 1] + 1) + SEMI[n[0]] + (s ? 1 : 0); };
  const CHORD = { C: [0, 4, 7], F: [5, 9, 12], G: [7, 11, 14], G7: [7, 11, 17], D7: [2, 6, 12], Dm: [2, 5, 9], Am: [9, 12, 16] };
  // tune: note/beats, a bar per |; one chord a bar (or two halves with a comma)
  const PART = {
    verse: ["G4/1 E5/1 D5/1 C5/1|G4/3 G4/.5 G4/.5|G4/1 E5/1 D5/1 C5/1|A4/4|A4/1 F5/1 E5/1 D5/1|B4/4|G5/1 G5/1 F5/1 D5/1|E5/4|G4/1 E5/1 D5/1 C5/1|G4/4|G4/1 E5/1 D5/1 C5/1|A4/3 A4/1|A4/1 F5/1 E5/1 D5/1|G5/1 G5/1 G5/1 G5/1|A5/1 G5/1 F5/1 D5/1|C5/2 G5/2",
      "C C C F F G G C C C C F Dm G G7 C"],
    chorus: ["E5/1 E5/1 E5/2|E5/1 E5/1 E5/2|E5/1 G5/1 C5/1.5 D5/.5|E5/4|F5/1 F5/1 F5/1.5 F5/.5|F5/1 E5/1 E5/1 E5/.5 E5/.5|E5/1 D5/1 D5/1 E5/1|D5/2 G5/2|E5/1 E5/1 E5/2|E5/1 E5/1 E5/2|E5/1 G5/1 C5/1.5 D5/.5|E5/4|F5/1 F5/1 F5/1.5 F5/.5|F5/1 E5/1 E5/1 E5/.5 E5/.5|G5/1 G5/1 F5/1 D5/1|C5/4",
      "C C C C F C D7 G C C C C F C G7 C"],
    halls: ["G5/1.5 F5/.5 E5/1 D5/1|C5/1 D5/1 E5/1 C5/1|D5/.5 E5/.5 F5/.5 D5/.5 E5/1.5 D5/.5|C5/1 B4/1 C5/2|G5/1.5 F5/.5 E5/1 D5/1|C5/1 D5/1 E5/1 C5/1|D5/.5 E5/.5 F5/.5 D5/.5 E5/1.5 D5/.5|C5/1 B4/1 C5/2|D5/1.5 E5/.5 F5/1 D5/1|E5/1.5 F5/.5 G5/1 D5/1|E5/.5 F#5/.5 G5/1 A5/.5 B5/.5 C6/1|B5/1 A5/1 G5/2|G5/1.5 F5/.5 E5/1 D5/1|C5/1 D5/1 E5/1 C5/1|A5/.5 A5/.5 A5/.5 A5/.5 G5/1.5 F5/.5|E5/1 D5/1 C5/2",
      "C C G7,C G,C C C G7,C G,C G C,G C,D7 G C C F,C G,C"],
  };
  function score(names) {                                    // the parts, laid end to end as a list of notes by beat
    const ev = []; let bar = 0;
    for (const [name, up] of names) {
      const [mel, ch] = PART[name], chords = ch.split(" ");
      mel.split("|").forEach((b, i) => {
        const at = bar * 4, cs = chords[i].split(","), ch2 = q => CHORD[cs[Math.min(cs.length - 1, Math.floor(q / 4 * cs.length))]].map(x => x + up);
        let q = 0;
        for (const tok of b.split(" ")) {
          const [n, d] = tok.split("/"), m = midi(n) + up, c = ch2(q); let low = -1;
          for (const x of c) for (const o of [48, 60, 72]) if (x + o <= m - 3 && x + o > low) low = x + o;
          ev.push([at + q, "lead", m, +d]); if (low > 0) ev.push([at + q, "harm", low, +d]);
          q += +d;
        }
        for (let k = 0; k < 8; k++) { const c = ch2(k / 2); ev.push([at + k / 2, "arp", c[[0, 1, 2, 1, 0, 2, 1, 2][k]] + 72, .5]); ev.push([at + k / 2, "bell", k % 2 ? 0 : 1, .1]); }
        for (let k = 0; k < 4; k++) { const c = ch2(k); ev.push([at + k, "bass", (k % 2 ? c[2] - 12 : c[0]) + 36, .8]); ev.push([at + k, k % 2 ? "snare" : "kick", 0, .1]); }
        for (let k = 0; k < cs.length; k++) for (const x of CHORD[cs[k]]) ev.push([at + k * 4 / cs.length, "pad", x + up + 48, 4 / cs.length]);
        bar++;
      });
    }
    ev.sort((a, b) => a[0] - b[0]);
    return { ev, beats: bar * 4 };
  }
  class Sound {
    constructor(muted) {
      this.muted = muted; this.timer = 0; this.song = null;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const x = this.x = new AC();
      this.out = x.createGain(); this.out.gain.value = muted ? 0 : .8;
      const comp = x.createDynamicsCompressor(); this.out.connect(comp); comp.connect(x.destination);
      this.music = x.createGain(); this.music.gain.value = .5; this.music.connect(this.out);
      this.fx = x.createGain(); this.fx.gain.value = .6; this.fx.connect(this.out);
      // the console's trademark: a short, dull echo that feeds back into itself
      const d = x.createDelay(1), f = x.createGain(), lp = x.createBiquadFilter(), wet = x.createGain();
      d.delayTime.value = .19; f.gain.value = .34; lp.type = "lowpass"; lp.frequency.value = 2300; wet.gain.value = .32;
      this.echo = x.createGain(); this.echo.connect(d); d.connect(lp); lp.connect(f); f.connect(d); lp.connect(wet); wet.connect(this.music);
      const len = x.sampleRate, n = this.noise = x.createBuffer(1, len, len), a = n.getChannelData(0); for (let i = 0; i < len; i++) a[i] = Math.random() * 2 - 1;
      const wave = h => x.createPeriodicWave(new Float32Array(h.length), new Float32Array(h));
      this.wave = { flute: wave([0, 1, .42, .3, .12, .1, .05]), reed: wave([0, 1, .1, .55, .06, .32, .04, .16]), pluck: wave([0, 1, .5, .1, .25, 0, .1]) };
    }
    wake() { if (this.x && this.x.state !== "running") this.x.resume().catch(() => {}); }
    sleep() { if (this.x && this.x.state === "running") this.x.suspend().catch(() => {}); }
    mute(m) { this.muted = m; if (this.x) this.out.gain.setTargetAtTime(m ? 0 : .8, this.x.currentTime, .02); }
    tone(o) {                                                // one note: a wave with a shaped volume, straight or gliding
      const x = this.x, s = x.createOscillator(), g = x.createGain(), t = o.t, e = t + o.d;
      if (this.wave[o.wave]) s.setPeriodicWave(this.wave[o.wave]); else s.type = o.wave;
      s.frequency.setValueAtTime(o.f, t); if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, e);
      if (o.vib) { const v = x.createOscillator(), vg = x.createGain(); v.frequency.value = 5.5; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(o.f * .007, t + .25); v.connect(vg); vg.connect(s.frequency); v.start(t); v.stop(e + .1); }
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(o.v, t + (o.a || .008));
      if (o.hold) { g.gain.setValueAtTime(o.v * .8, Math.max(t + (o.a || .008), e - .05)); g.gain.linearRampToValueAtTime(.0001, e + .03); } else g.gain.exponentialRampToValueAtTime(.0008, e);
      s.connect(g); g.connect(o.bus || this.music); if (o.echo) g.connect(this.echo);
      s.start(t); s.stop(e + .1);
    }
    hiss(t, d, v, type, freq, bus) {
      const x = this.x, s = x.createBufferSource(), f = x.createBiquadFilter(), g = x.createGain();
      s.buffer = this.noise; f.type = type; f.frequency.value = freq; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d);
      s.connect(f); f.connect(g); g.connect(bus || this.music); s.start(t, Math.random() * .5, d + .05);
    }
    play(which) {
      if (!this.x) return;
      this.stop();
      this.song = which === "title" ? { ...score([["halls", 0]]), bpm: 132, soft: true } : { ...score([["verse", 0], ["chorus", 0], ["halls", 5], ["chorus", 2]]), bpm: 196, soft: false };
      this.i = 0; this.loop0 = 0; this.t0 = this.x.currentTime + .12; this.q0 = 0; this.rate = 1;
      this.timer = setInterval(() => this.feed(), 40); this.feed();
    }
    tempo(r) { if (!this.song || !this.x) return; const spb = 60 / (this.song.bpm * this.rate), now = this.x.currentTime + .3, q = this.q0 + (now - this.t0) / spb; if (q > this.q0) { this.t0 = now; this.q0 = q; } this.rate = r; }
    feed() {
      const S = this.song, x = this.x; if (!S || x.state !== "running") return;
      const spb = 60 / (S.bpm * this.rate);
      for (;;) {
        const [q, voice, m, d] = S.ev[this.i], t = this.t0 + (q + this.loop0 - this.q0) * spb;
        if (t > x.currentTime + .22) break;
        if (t > x.currentTime - .05) this.note(voice, m, Math.max(t, x.currentTime), d * spb, S.soft);
        if (++this.i >= S.ev.length) { this.i = 0; this.loop0 += S.beats; }
      }
    }
    note(voice, m, t, d, soft) {
      const f = 440 * 2 ** ((m - 69) / 12);
      if (voice === "lead") { this.tone({ wave: "flute", f, t, d: d * .92, v: soft ? .16 : .24, a: .015, hold: true, vib: d > .4, echo: true }); this.tone({ wave: "sine", f: f * 4, t, d: .16, v: .05, echo: true }); }
      else if (voice === "harm") this.tone({ wave: "reed", f, t, d: d * .85, v: soft ? .05 : .085, a: .02, hold: true, echo: true });
      else if (voice === "arp") this.tone({ wave: "pluck", f, t, d: .2, v: soft ? .07 : .05, echo: true });
      else if (voice === "bass") this.tone({ wave: "triangle", f, t, d: Math.min(d, .34), v: soft ? .2 : .32 });
      else if (voice === "pad") this.tone({ wave: "triangle", f, t, d: d * .97, v: .035, a: .09, hold: true });
      else if (voice === "bell") { this.hiss(t, m ? .09 : .05, (m ? .1 : .05) * (soft ? .5 : 1), "highpass", 7800); }
      else if (soft) return;
      else if (voice === "kick") this.tone({ wave: "sine", f: 140, to: 45, t, d: .13, v: .4 });
      else if (voice === "snare") this.hiss(t, .11, .17, "bandpass", 1900);
    }
    stop() { clearInterval(this.timer); this.timer = 0; this.song = null; }
    sfx(k) {
      const x = this.x; if (!x || this.muted || x.state !== "running") return;
      const t = x.currentTime, b = this.fx, seq = (ns, gap, wave, v, d) => ns.forEach((n, i) => this.tone({ wave, f: 440 * 2 ** ((n - 69) / 12), t: t + i * gap, d, v, bus: b, echo: true }));
      if (k === "up" || k === "down") { const u = k === "up"; this.tone({ wave: "triangle", f: u ? 330 : 520, to: u ? 620 : 290, t, d: .09, v: .22, bus: b }); this.hiss(t, .09, .06, "bandpass", 3000, b); }
      else if (k === "gift") seq([83, 88], .06, "square", .13, .16);
      else if (k === "life") seq([76, 79, 88, 84, 86, 91], .075, "square", .13, .14);
      else if (k === "stage") seq([72, 76, 79, 84], .07, "square", .1, .13);
      else if (k === "hit") { this.hiss(t, .4, .55, "lowpass", 1100, b); this.tone({ wave: "sawtooth", f: 300, to: 60, t, d: .35, v: .3, bus: b }); }
      else if (k === "honk") for (const f of [311, 392]) for (const o of [0, .16]) this.tone({ wave: "reed", f, t: t + o, d: .12, v: .12, hold: true, bus: b });
      else if (k === "start") seq([67, 72, 76, 79, 84], .055, "square", .12, .12);
      else if (k === "over") { seq([76, 74, 72, 67], .2, "reed", .22, .26); this.tone({ wave: "reed", f: 130.8, t: t + .8, d: .9, v: .25, bus: b, echo: true }); }
    }
    close() { this.stop(); if (this.x) this.x.close().catch(() => {}); this.x = null; }
  }

  // ---------- the overlay ----------
  const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = { x: svg('<path d="M18 6L6 18M6 6l12 12"/>'), pause: svg('<path d="M8 5v14M16 5v14"/>'), play: svg('<path d="M7 4l13 8-13 8z"/>'),
    on: svg('<path d="M4 9v6h4l5 4V5L8 9zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/>'), off: svg('<path d="M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6"/>'),
    up: svg('<path d="M12 19V5M5 12l7-7 7 7"/>'), down: svg('<path d="M12 5v14M5 12l7 7 7-7"/>') };
  const QUIPS = ["OFFICER, IT WAS THE REINDEER", "THE PRESENTS ARE FINE. MOSTLY.", "RUDOLPH WANTS A WORD", "THAT'S GOING ON THE LIST", "SHOULD HAVE TAKEN THE TRAIN"];
  let G = null, A = null, css = null;

  function loadCss() {
    return css = css || new Promise((ok, bad) => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "game.css" + ASSET_V; l.onload = ok; l.onerror = () => { l.remove(); css = null; bad(new Error("game.css")); }; document.head.appendChild(l); });
  }
  let opening = false;
  async function open(opt = {}) {
    if (G || opening) return;
    opening = true;
    try { await loadCss(); } finally { opening = false; }
    A = A || art();
    const el = document.createElement("div");
    el.className = "game"; el.id = "game"; el.tabIndex = -1;
    el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Jingle Jam: steer Santa's sleigh through traffic with up and down");
    el.innerHTML = `<div class="g-bar"><button data-a="mute"></button><button data-a="pause" aria-label="Pause">${I.pause}</button><button data-a="close" aria-label="Close the game">${I.x}</button></div>
      <div class="g-stage"><canvas width="${W}" height="${H}" aria-hidden="true"></canvas></div>
      <div class="g-pad"><button data-a="up" aria-label="Up a lane">${I.up}</button><button data-a="down" aria-label="Down a lane">${I.down}</button></div><div class="g-sr" aria-live="polite"></div>`;
    const inert = [...document.body.children].filter(e => !e.inert && !/^(SCRIPT|LINK|STYLE)$/.test(e.tagName));
    inert.forEach(e => e.inert = true);
    document.body.appendChild(el);
    const off = new AbortController(), on = (t, ev, fn, o) => t.addEventListener(ev, fn, { signal: off.signal, ...o });
    const cv = el.querySelector("canvas"), stage = el.querySelector(".g-stage"), btn = a => el.querySelector(`[data-a=${a}]`);
    G = { el, off, inert, opt, cv, lo: canvas(W, H), state: "title", sim: null, snd: new Sound(store.get("rt.game.mute") === "1"), best: +store.get("rt.game.best") || 0,
      raf: 0, last: 0, acc: 0, clock: 0, stateT: 0, scroll: 0, y: laneY(3), pops: [], sparks: [], flash: "", flashT: 0, coarse: matchMedia("(any-pointer: coarse)").matches,
      snow: Array.from({ length: 46 }, (_, i) => ({ x: Math.random() * W, y: Math.random() * H, v: 14 + i % 3 * 12, s: i % 3 === 2 ? 2 : 1 })) };
    el.classList.toggle("touch", G.coarse);
    drawMute();

    // fit: a whole number of real screen pixels per game pixel, so every pixel is the same size. Where that would leave a
    // lot of the screen empty (few pixels to go round), fill it instead: enlarge to the next whole number, ease back down.
    const fit = () => {
      const r = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1, most = Math.max(.5, Math.min(r.width * dpr / W, r.height * dpr / H)), whole = Math.floor(most);
      const k = whole / most > .86 ? whole : most, n = Math.ceil(k), w = W * k / dpr, h = H * k / dpr;
      if (cv.width !== W * n) { cv.width = W * n; cv.height = H * n; }
      cv.style.imageRendering = k === n ? "" : "auto";
      if (G.sim || G.clock) draw();
      cv.style.width = w + "px"; cv.style.height = h + "px";
      cv.style.left = Math.max(0, Math.floor((r.width - w) / 2 * dpr) / dpr) + "px"; cv.style.top = Math.max(0, Math.floor((r.height - h) / 2 * dpr) / dpr) + "px";
    };
    G.g = G.lo.getContext("2d");
    const ro = G.ro = new ResizeObserver(fit); ro.observe(stage); on(window, "resize", fit); fit();

    // keys
    const KEY = { ArrowUp: -1, KeyW: -1, ArrowDown: 1, KeyS: 1 };
    on(window, "keydown", e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const d = KEY[e.code] || KEY[e.key], b = document.activeElement && document.activeElement.closest(".game button");
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); return close(); }
      if (d) { e.preventDefault(); if (!e.repeat) { if (G.state === "play") G.sim.press(d); else if (G.state === "title") go(); } }
      else if (e.code === "KeyP" && !e.repeat) togglePause();
      else if (e.code === "KeyM" && !e.repeat) toggleMute();
      else if ((e.key === "Enter" || e.key === " ") && !b) { e.preventDefault(); if (!e.repeat) go(); }
    }, { capture: true });
    on(window, "keyup", e => { const d = KEY[e.code] || KEY[e.key]; if (d && G.sim) G.sim.release(d); }, { capture: true });
    on(window, "blur", () => G.sim && G.sim.release(0));

    // the picture: tap its top or bottom half, or swipe
    let p = null;
    on(stage, "pointerdown", e => { G.snd.wake(); touched(e); p = { id: e.pointerId, y: e.clientY, swiped: false, live: G.state === "play" }; if (!p.live) go(); });
    on(window, "pointermove", e => { if (!p || p.id !== e.pointerId || !p.live || G.state !== "play") return; const d = e.clientY - p.y; if (Math.abs(d) > 26) { G.sim.move(Math.sign(d)); p.y = e.clientY; p.swiped = true; } });
    on(window, "pointerup", e => { if (p && p.id === e.pointerId && p.live && !p.swiped && G.state === "play") { const r = cv.getBoundingClientRect(); G.sim.move(e.clientY < r.top + r.height / 2 ? -1 : 1); } if (p && p.id === e.pointerId) p = null; });
    on(window, "pointercancel", () => { p = null; });

    // the big buttons act as soon as they are touched, and repeat while held
    for (const [a, d] of [["up", -1], ["down", 1]]) {
      const b = btn(a), end = () => { b.classList.remove("on"); if (G && G.sim) G.sim.release(d); };
      on(b, "pointerdown", e => { e.preventDefault(); G.snd.wake(); b.classList.add("on"); if (G.state === "play") G.sim.press(d); else go(); });
      for (const ev of ["pointerup", "pointercancel", "pointerleave"]) on(b, ev, end);
      on(b, "click", e => { if (e.detail === 0 && G.state === "play") G.sim.move(d); });       // Enter or a screen reader
    }
    on(btn("close"), "click", () => close());
    on(btn("pause"), "click", () => togglePause());
    on(btn("mute"), "click", () => toggleMute());

    on(el, "touchmove", e => e.preventDefault(), { passive: false });                            // no scrolling or pinching the page behind
    for (const ev of ["gesturestart", "dblclick", "contextmenu"]) on(el, ev, e => e.preventDefault());
    on(document, "visibilitychange", () => { if (document.hidden) { pause(); G.snd.sleep(); } else if (G.state !== "pause") { G.last = 0; G.snd.wake(); } });
    on(window, "pagehide", () => { pause(); G.snd.sleep(); });
    history.pushState({ game: 1 }, "");                                                          // so a phone's Back closes the game, not the map
    on(window, "popstate", () => close(true));

    el.focus({ preventScroll: true });
    G.snd.wake(); G.snd.play("title");
    G.raf = requestAnimationFrame(frame);
  }
  function touched(e) { if (e.pointerType === "touch" && !G.coarse) { G.coarse = true; G.el.classList.add("touch"); } }
  function drawMute() { const b = G.el.querySelector("[data-a=mute]"), m = G.snd.muted; b.innerHTML = m ? I.off : I.on; b.setAttribute("aria-label", m ? "Turn the sound on" : "Turn the sound off"); }
  function toggleMute() { G.snd.mute(!G.snd.muted); store.set("rt.game.mute", G.snd.muted ? "1" : "0"); drawMute(); }
  function say(s) { G.el.querySelector(".g-sr").textContent = s; }
  function setState(s) { G.state = s; G.stateT = 0; const b = G.el.querySelector("[data-a=pause]"); b.innerHTML = s === "pause" ? I.play : I.pause; b.setAttribute("aria-label", s === "pause" ? "Resume" : "Pause"); }
  function go() {                                            // start, carry on or play again, whichever fits
    if (G.state === "pause") return togglePause();
    if (G.state === "play" || (G.state === "over" && G.stateT < .9)) return;
    G.sim = new Sim(G.opt.seed != null ? G.opt.seed : Date.now() & 0x7fffffff, happened);
    G.pops = []; G.flash = "GO GO GO!"; G.flashT = 1.4; G.newBest = false;
    setState("play"); G.snd.wake(); G.snd.play("game"); G.snd.sfx("start"); say("Go! Up and down change lanes.");
  }
  function pause() { if (G && G.state === "play") { G.sim.release(0); setState("pause"); G.snd.sleep(); say("Paused"); } }
  function togglePause() { if (G.state === "play") pause(); else if (G.state === "pause") { setState("play"); G.last = 0; G.snd.wake(); say("Playing"); } }
  function happened(k, d) {
    const S = G.sim, s = G.snd;
    if (k === "move") s.sfx(d < 0 ? "up" : "down");
    else if (k === "gift") { s.sfx("gift"); G.pops.push({ s: "+" + d.pts, x: 66, y: S.y - 13, t: .8 }); }
    else if (k === "life") { s.sfx("life"); G.pops.push({ s: "COOKIE! +1", x: 66, y: S.y - 13, t: 1.2 }); }
    else if (k === "stage") { s.sfx("stage"); s.tempo(Math.min(1.18, 1 + (d - 1) * .025)); G.flash = "STAGE " + d; G.flashT = 1.6; }
    else if (k === "over") {
      const n = Math.floor(S.score); s.stop(); s.sfx("hit"); s.sfx("over");
      G.newBest = n > G.best; if (G.newBest) { G.best = n; store.set("rt.game.best", n); }
      G.quip = QUIPS[Math.floor(Math.random() * QUIPS.length)]; setState("over"); say(`Game over. Score ${n}. Best ${G.best}.`);
    } else s.sfx(k);
  }
  function close(fromBack) {
    if (!G) return;
    const g = G; G = null;
    if (g.sim && Math.floor(g.sim.score) > g.best) store.set("rt.game.best", Math.floor(g.sim.score));   // left while ahead: it still counts
    cancelAnimationFrame(g.raf); g.off.abort(); g.ro.disconnect(); g.snd.close(); g.el.remove(); g.inert.forEach(e => e.inert = false);
    if (!fromBack && history.state && history.state.game) history.back();
    if (g.opt.onClose) g.opt.onClose();
  }

  // ---------- the loop: the rules always run 60 times a second, however often the screen redraws ----------
  function frame(now) {
    if (!G) return;
    G.raf = requestAnimationFrame(frame);
    if (!G.last) G.last = now;
    G.acc += Math.min(.1, (now - G.last) / 1000); G.last = now;
    while (G.acc >= DT) { G.acc -= DT; tick(DT); }
    draw();
  }
  function tick(dt) {
    G.stateT += dt;
    if (G.state === "pause") return;
    G.clock += dt;
    if (G.state === "play") G.sim.step(dt);
    const v = G.state === "play" ? G.sim.v : G.state === "over" ? 40 : 80;
    G.scroll += v * dt; G.flashT -= dt;
    if (G.state === "over") for (const c of G.sim.cars) c.x -= (c.on ? 120 : -30) * dt;
    G.y = G.sim ? G.sim.y : laneY(3);
    for (const s of G.snow) { s.x -= (v * .45 + s.v) * dt; s.y += s.v * dt; if (s.x < -2) s.x += W + 4; if (s.y > H) s.y -= H + 2; }
    if (G.state !== "over" && Math.random() < .5) G.sparks.push({ x: PX + 2, y: G.y + 12 + Math.random() * 6, t: .5, c: Math.random() < .5 ? C.gold : C.white });
    for (const s of G.sparks) { s.t -= dt; s.x -= v * .6 * dt; s.y += 8 * dt; } G.sparks = G.sparks.filter(s => s.t > 0 && s.x > -2);
    for (const p of G.pops) { p.t -= dt; p.y -= 16 * dt; } G.pops = G.pops.filter(p => p.t > 0);
  }

  function strip(g, c, speed, y) { const x = -Math.floor(G.scroll * speed % c.width); for (let a = x; a < W; a += c.width) g.drawImage(c, a, y); }
  function props(g, c, every, at, y) { const n = Math.floor((G.scroll - at) / every); for (let i = Math.max(0, n - 1); i <= n + 1; i++) { const x = Math.floor(W + at + i * every - G.scroll); if (x < W && x > -c.width) g.drawImage(c, x, y); } }
  function panel(g, x, y, w, h) { g.fillStyle = C.white; g.fillRect(x + 1, y, w - 2, h); g.fillRect(x, y + 1, w, h - 2); g.fillStyle = "#5868c8"; g.fillRect(x + 1, y + 1, w - 2, h - 2); g.fillStyle = "#141a58"; g.fillRect(x + 2, y + 2, w - 4, h - 4); g.fillStyle = "#1c2470"; g.fillRect(x + 2, y + 2, w - 4, (h - 4) >> 1); }
  function draw() {
    const g = G.g, S = G.sim, still = calm(), f = Math.floor(G.clock * 60), on = G.state !== "title";
    g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false;
    if (on && S.hitT > 0 && !still && G.state !== "pause") g.translate(Math.round(Math.sin(f * 2.1) * 3 * S.hitT / .35), Math.round(Math.cos(f * 2.7) * 2 * S.hitT / .35));
    g.drawImage(A.sky, 0, 0);
    for (let i = 0; i < 34; i++) { const x = (i * 73 + 19) % W, y = (i * 37) % 56; if (still || (f / 20 + i * 5 | 0) % 9) { g.fillStyle = i % 4 ? "#a0a8e0" : C.white; g.fillRect(x, y, 1, 1); } }
    strip(g, A.far, .06, 33); strip(g, A.near, .16, 53); strip(g, A.trees, .42, 58);
    strip(g, A.road, 1, ROAD - 8);
    props(g, A.sign, 1100, 240, ROAD - 36);

    // traffic and the sleigh, back lane first
    const list = [];
    if (on) {
      for (const c of S.cars) list.push([laneY(c.lane), () => car(g, c, f)]);
      for (const i of S.items) list.push([laneY(i.lane) - .5, () => { const y = laneY(i.lane), b = Math.round(Math.sin(G.clock * 6 + i.x * .02)); shade(g, i.x + 1, y + 16, 11); g.drawImage(i.kind === "gift" ? A.gift[i.hue] : A.cookie, Math.round(i.x), y + 2 + b); }]);
    }
    if (G.state === "title") list.push([G.y + 1, () => sleigh(g, f, false)]);
    else list.push([G.y + 1, () => sleigh(g, f, G.state === "over")]);
    list.sort((a, b) => a[0] - b[0]).forEach(x => x[1]());

    props(g, A.cane, 210, 60, 196); props(g, A.pine[1], 330, 130, 193); props(g, A.pine[1], 270, 20, 197);
    for (const s of G.snow) { g.fillStyle = s.s > 1 ? C.white : C.snow; g.fillRect(Math.round(s.x), Math.round(s.y), s.s, s.s); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (on) hud(g, S, f);
    if (G.state === "title") title(g, f, still);
    if (G.state === "pause") { panel(g, 58, 84, 140, 56); text(g, "PAUSED", W / 2, 95, C.gold, .5); text(g, "EVEN SANTA RESTS", W / 2, 108, C.white, .5); text(g, G.coarse ? "TAP TO GO ON" : "P OR CLICK TO GO ON", W / 2, 122, "#a8c8ff", .5); }
    if (G.state === "over") over(g, f, still);
    const big = G.cv.getContext("2d"); big.imageSmoothingEnabled = false; big.drawImage(G.lo, 0, 0, G.cv.width, G.cv.height);
  }
  function shade(g, x, y, w) { g.fillStyle = "rgba(8,8,32,.45)"; g.fillRect(Math.round(x) + 2, y, w - 4, 2); g.fillRect(Math.round(x), y + 1, w, 1); }
  function car(g, c, f) {
    const s = c.kind === "plow" ? A.plow[f >> 3 & 1][c.on ? 1 : 0] : A[c.kind][c.hue][c.on ? 1 : 0], x = Math.round(c.x) - 1, y = laneY(c.lane) + 18 - s.height;
    if (c.on && c.x > W - 2) { if (calm() || f >> 3 & 1) { g.fillStyle = C.ink; g.fillRect(W - 13, laneY(c.lane) + 3, 11, 13); g.fillStyle = "#e83040"; g.fillRect(W - 12, laneY(c.lane) + 4, 9, 11); g.drawImage(glyph("!", C.white), W - 10, laneY(c.lane) + 6); } return; }
    shade(g, x + 1, laneY(c.lane) + 17, s.width - 2);
    g.fillStyle = "rgba(255,248,176,.13)";                    // headlights on the road
    for (let i = 0; i < 4; i++) { const n = 6 + i * 6, h = 3 + i * 2; g.fillRect(c.on ? x - n : x + s.width, y + s.height - 6 - i, n, h); }
    g.drawImage(s, x, y);
    if (c.kind === "plow") { g.fillStyle = C.white; const nx = c.on ? x - 2 : x + s.width - 2; for (let i = 0; i < 5; i++) g.fillRect(nx + ((i * 5 + f) % 9 - 4), y + s.height - 3 - (i * 7 + f >> 1) % 9, 2, 2); }
  }
  function sleigh(g, f, crashed) {
    const S = G.sim, y = Math.round(G.y), bob = crashed ? 0 : Math.round(Math.sin(G.clock * 5) * 1.4), inv = S && S.inv > 0 && G.state !== "over" && S.t > 1.5;
    shade(g, PX + 5, y + 17, 50);
    for (const s of G.sparks) { g.fillStyle = s.c; g.fillRect(Math.round(s.x), Math.round(s.y), 1, 1); }
    if (inv && !calm() && f >> 2 & 1) return;
    if (inv && calm()) g.globalAlpha = .55;
    if (crashed) { g.save(); g.translate(PX + 30, y + 8); g.rotate(-.22); g.drawImage(A.sleigh[1], -31, -12); g.restore(); for (let i = 0; i < 4; i++) { const a = G.clock * 4 + i * 1.57; g.drawImage(glyph("*", i % 2 ? C.gold : C.white), Math.round(PX + 16 + Math.cos(a) * 13), Math.round(y - 10 + Math.sin(a) * 4)); } }
    else { g.drawImage(A.sleigh[(f >> 3) % 4], PX, y - 7 + bob); if (f >> 4 & 1 || calm()) { g.fillStyle = "rgba(255,64,72,.35)"; const n = y - 7 + bob + 7 + (((f >> 3) % 4 + 0) % 3 ? 0 : 1); g.fillRect(PX + 57, n, 5, 5); } }
    g.globalAlpha = 1;
  }
  function foot(g, s) { const w = textW(s) + 12, x = (W - w) >> 1; g.fillStyle = "rgba(12,10,48,.78)"; g.fillRect(x + 1, H - 14, w - 2, 13); g.fillRect(x, H - 13, w, 11); text(g, s, W / 2, H - 11, C.white, .5); }
  const six = n => String(Math.floor(n)).padStart(6, "0");
  function hud(g, S, f) {
    text(g, "SCORE", 6, 5, C.gold); text(g, six(S.score), 6, 14);
    text(g, "BEST", W / 2, 5, C.gold, .5); text(g, six(Math.max(G.best, S.score)), W / 2, 14, C.white, .5);
    for (let i = 0; i < 3; i++) g.drawImage(A.heart[i < S.lives ? 1 : 0], W - 40 + i * 12, 4);
    if (S.mult > 1) text(g, "GIFTS *" + S.mult, W - 6, 15, "#80f0c0", 1);
    foot(g, "SPEED: PERFECTLY LEGAL ;)");
    for (const p of G.pops) text(g, p.s, p.x, Math.round(p.y), C.gold, .5);
    if (G.flashT > 0 && G.state === "play") text(g, G.flash, W / 2, 80, f >> 3 & 1 || calm() ? C.gold : C.white, .5);
  }
  function title(g, f, still) {
    const a = A.logo[0], b = A.logo[1], y = still ? 0 : Math.round(Math.sin(G.clock * 2) * 1.5);
    g.drawImage(a, (W - a.width) >> 1, 8 + y); g.drawImage(b, (W - b.width) >> 1, 50 + y);
    panel(g, 48, 100, 160, 47);
    text(g, "SANTA VS. HOLIDAY TRAFFIC", W / 2 , 107, "#a8c8ff", .5);
    if (still || f % 60 < 42) text(g, G.coarse ? "TAP TO START" : "PRESS ENTER OR CLICK", W / 2, 120, C.gold, .5);
    text(g, G.best ? "BEST " + six(G.best) : "DODGE CARS. GRAB GIFTS.", W / 2, 133, C.white, .5);
    foot(g, G.coarse ? "BUTTONS, TAPS OR SWIPES STEER" : "UP / DOWN OR W / S TO STEER");
  }
  function over(g, f, still) {
    panel(g, 34, 66, 188, 86);
    text(g, "GAME OVER", W / 2, 74, "#ff7080", .5); text(g, G.quip, W / 2, 88, "#a8c8ff", .5);
    text(g, "SCORE  " + six(G.sim.score), W / 2, 103, C.white, .5);
    text(g, G.newBest ? "NEW BEST!" : "BEST   " + six(G.best), W / 2, 115, G.newBest && (still || f >> 3 & 1) ? C.gold : C.white, .5);
    if (G.stateT > .9 && (still || f % 60 < 42)) text(g, G.coarse ? "TAP TO RIDE AGAIN" : "ENTER OR CLICK TO RIDE AGAIN", W / 2, 134, C.gold, .5);
  }

  return { open, close: () => close(), Sim, get state() { return G; } };    // Sim and state are there for the checks (README)
})();
