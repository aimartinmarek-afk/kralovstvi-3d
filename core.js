/* GENEROVÁNO z rts/game.js – herní logika bez vykreslování */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hash2(x, y, s) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296;
}
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
function fbm(x, y, s, oct = 4) {
  let v = 0, a = .5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { v += a * vnoise(x * f, y * f, s + i * 17); n += a; f *= 2.03; a *= .5; }
  return v / n;
}

/* ============================== svět / iso ============================== */
const N = 100;                              // mapa N×N dlaždic 64×32
const PADX = 96, PADT = 110, CLIFF = 30;
const MAP_W = N * 64 + PADX * 2;
const MAP_H = PADT + N * 32 + CLIFF + 60;
const X0 = MAP_W / 2, Y0 = PADT;
const iso = (i, j) => ({ x: X0 + (i - j) * 32, y: Y0 + (i + j) * 16 });
const unIso = (x, y) => { const u = (x - X0) / 32, v = (y - Y0) / 16; return { i: (u + v) / 2, j: (v - u) / 2 }; };
const pathJ = i => N * 0.5 + 3.6 * Math.sin(i * 0.25 + 0.6) + 1.6 * Math.sin(i * 0.11 + 2.0);
function dirtAt(i, j) {
  const n = fbm(i * .8, j * .8, 11, 3) - .5;
  const d = Math.abs(j - pathJ(i));
  const w = 1.7 + (fbm(i * .25, j * .25, 12, 2) - .5) * 1.8;
  return { core: 1 - smooth(w - .5 + n * 1.4, w + .5 + n * 1.4, d), fringe: 1 - smooth(w + .2, w + 2.2 + n * 1.6, d), d: d };
}

const DPR = Math.min(parseFloat(new URLSearchParams(location.search).get('dpr')) || window.devicePixelRatio || 1, 2);
const ATT_FPS = 11, WALK_FPS = 13, IDLE_FPS = 3.2, CHOP_FPS = 8;
const TYPES = {
  knight:   { speed: 62, vision: 6.5, h: 66 },
  villager: { speed: 54, vision: 5.5, h: 58 },
  archer:   { speed: 58, vision: 7, h: 60 }
};
const UDEF = { villager: { name: 'Vesničan', cost: { food: 50 } }, knight: { name: 'Rytíř', cost: { food: 60, gold: 75 } }, archer: { name: 'Lučištník', cost: { food: 30, wood: 45 } } };
const STATS = {
  villager: { hp: 30, arm: 0, parm: 0 },
  knight:   { hp: 120, arm: 2, parm: 3, atk: 12, range: 36, cd: .7, hitAt: .5, aggro: 230 },
  archer:   { hp: 55, arm: 0, parm: 0, atk: 8, range: 200, cd: 1.2, hitAt: .62, aggro: 260, ranged: true }
};
const BHP = { tc: 1500, house: 350, barracks: 900, farm: 150, sawmill: 300, mine: 300, range: 700, stable: 750, wall: 450, tower: 800 };
const BDEF = {
  tc:       { name: 'Radnice',  half: 1.5, vol: 140, vision: 8.5, pop: 15, unit: 'villager', time: 8 },
  house:    { name: 'Dům',      half: 1,   vol: 80,  vision: 3.5, pop: 5,  cost: { wood: 30 }, build: 18 },
  barracks: { name: 'Kasárna',  half: 1.5, vol: 112, vision: 6,   pop: 0,  cost: { wood: 120, stone: 60 }, build: 36, unit: 'knight', units: ['knight', 'archer'], time: 12 },
  sawmill:  { name: 'Pila',     half: 1,   vol: 70,  vision: 4,   pop: 0,  cost: { wood: 100 }, build: 20, drop: ['wood'] },
  mine:     { name: 'Důl',      half: 1,   vol: 70,  vision: 4,   pop: 0,  cost: { wood: 100 }, build: 20, drop: ['gold', 'stone'] },
  range:    { name: 'Střelnice', half: 1.5, vol: 100, vision: 6,  pop: 0,  cost: { wood: 150, stone: 40 }, build: 30, unit: 'archer', time: 9, age: 1 },
  stable:   { name: 'Stáje',    half: 1.5, vol: 105, vision: 6,   pop: 0,  cost: { wood: 150, stone: 60 }, build: 34, unit: 'knight', time: 9, age: 2 },
  wall:     { name: 'Hradba',   half: .5, vol: 44,  vision: 2,   pop: 0,  cost: { stone: 8 }, build: 5, wall: true },
  tower:    { name: 'Věž',      half: 1,  vol: 130, vision: 9,   pop: 0,  cost: { wood: 60, stone: 120 }, build: 28, age: 2, tower: true },
  farm:     { name: 'Políčko',  half: 1,   vol: 12,  vision: 3,   pop: 0,  cost: { wood: 60 }, build: 14, node: { kind: 'food', amount: 175 } }
};
const ICON = { food: '🍖', wood: '🪵', gold: '🪙', stone: '🪨' };
const costStr = c => Object.entries(c).map(([k, v]) => v + ICON[k]).join(' ');
const G = N * 2;
const cellWorld = (a, b) => iso((a + .5) / 2, (b + .5) / 2);
const worldCell = (x, y) => { const q = unIso(x, y); return { a: Math.floor(q.i * 2), b: Math.floor(q.j * 2) }; };
const inGrid = (a, b) => a >= 0 && b >= 0 && a < G && b < G;
const flatDist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, (y2 - y1) * 2);
const TILE_FLAT = 45.25, CARRY_MAX = 10;
const RATE = { wood: 2, food: 2, gold: 2, stone: 2 };

/* ---------- A* s binární haldou ---------- */
class Heap {
  constructor() { this.a = []; }
  push(f, id) { const a = this.a; a.push([f, id]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
  get size() { return this.a.length; }
}
function findPath(blocked, sa, sb, ta, tb) {
  const id = (a, b) => b * G + a, start = id(sa, sb), goal = id(ta, tb);
  const gs = new Float32Array(G * G).fill(Infinity), came = new Int32Array(G * G).fill(-1), closed = new Uint8Array(G * G);
  const h = (a, b) => { const dx = Math.abs(a - ta), dy = Math.abs(b - tb); return Math.max(dx, dy) + .414 * Math.min(dx, dy); };
  const open = new Heap(); gs[start] = 0; open.push(h(sa, sb), start);
  const D = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (open.size) {
    const [, cur] = open.pop(); if (closed[cur]) continue; closed[cur] = 1;
    if (cur === goal) { const out = []; for (let c = goal; c !== -1; c = came[c]) out.push({ a: c % G, b: (c / G) | 0 }); return out.reverse(); }
    const ca = cur % G, cb = (cur / G) | 0;
    for (const [da, db] of D) {
      const na = ca + da, nb = cb + db; if (!inGrid(na, nb) || blocked[id(na, nb)]) continue;
      if (da && db && (blocked[id(ca + da, cb)] || blocked[id(ca, cb + db)])) continue;
      const ni = id(na, nb), ng = gs[cur] + (da && db ? 1.414 : 1);
      if (ng < gs[ni]) { gs[ni] = ng; came[ni] = cur; open.push(ng + h(na, nb), ni); }
    }
  }
  return null;
}
function lineFree(blocked, a0, b0, a1, b1) {
  const steps = Math.max(Math.abs(a1 - a0), Math.abs(b1 - b0)) * 2 || 1;
  for (let s = 0; s <= steps; s++) { const t = s / steps, a = Math.round(lerp(a0, a1, t)), b = Math.round(lerp(b0, b1, t)); if (blocked[b * G + a]) return false; }
  return true;
}
const rectTileDist = (ci, cj, half, i, j) => Math.hypot(Math.max(Math.abs(i - ci) - half, 0), Math.max(Math.abs(j - cj) - half, 0));

/* ============================== zvuk (WebAudio, syntetický) ============================== */
class Sfx {
  constructor() { this.ctx = null; this.on = true; this.last = {}; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)(); const c = this.ctx;
      this.master = c.createGain(); this.master.gain.value = .55; this.master.connect(c.destination);
      const b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.nb = b;
      const w = c.createBufferSource(); w.buffer = b; w.loop = true; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = .6;
      const g = c.createGain(); g.gain.value = .035; const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = .13; lg.gain.value = .02; lfo.connect(lg); lg.connect(g.gain); lfo.start();
      w.connect(f); f.connect(g); g.connect(this.master); w.start();
      const bird = () => { if (this.on) { const f0 = 2200 + Math.random() * 1500, n = 2 + (Math.random() * 3 | 0); for (let k = 0; k < n; k++) this.tone(f0 * (1 + k * .06), .09, 'sine', .028, 1.4, k * .11); } setTimeout(bird, 3500 + Math.random() * 6500); };
      setTimeout(bird, 2500);
    } catch (e) { this.ctx = null; }
  }
  toggle() { this.on = !this.on; if (this.master) this.master.gain.value = this.on ? .55 : 0; return this.on; }
  tone(f, dur, type = 'sine', vol = .2, slide = 0, delay = 0) {
    const c = this.ctx; if (!c) return; const o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime + delay;
    o.type = type; o.frequency.setValueAtTime(f, t0); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f * slide), t0 + dur);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + .01); g.gain.exponentialRampToValueAtTime(.001, t0 + dur);
    o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + dur + .05);
  }
  noise(dur, vol, type = 'lowpass', freq = 1000, slide = 0, delay = 0) {
    const c = this.ctx; if (!c) return; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t0 = c.currentTime + delay;
    s.buffer = this.nb; f.type = type; f.frequency.setValueAtTime(freq, t0); if (slide) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), t0 + dur);
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(.001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t0, Math.random() * .5); s.stop(t0 + dur + .02);
  }
  play(n) {
    if (!this.ctx || !this.on) return; const now = performance.now(); if (now - (this.last[n] || 0) < 55) return; this.last[n] = now;
    const T = (...a) => this.tone(...a), N = (...a) => this.noise(...a);
    switch (n) {
      case 'hit': N(.08, .35, 'bandpass', 1800); T(120, .09, 'triangle', .25, .5); T(900, .1, 'square', .05, .6); break;
      case 'bow': T(220, .09, 'sawtooth', .07, 2); N(.12, .1, 'highpass', 3000); break;
      case 'arrowhit': T(300, .05, 'triangle', .15, .4); N(.04, .15, 'bandpass', 2500); break;
      case 'thud': T(90, .16, 'sine', .32, .6); N(.1, .3, 'lowpass', 400); break;
      case 'die': T(200, .38, 'sawtooth', .09, .3); break;
      case 'crumble': N(.9, .5, 'lowpass', 900, .15); T(60, .7, 'sine', .3, .5); break;
      case 'chop': N(.05, .25, 'bandpass', 900); T(160, .06, 'square', .07); break;
      case 'mine': T(1400, .09, 'triangle', .08, .7); T(2100, .06, 'sine', .05); N(.03, .1, 'highpass', 4000); break;
      case 'rustle': N(.08, .07, 'bandpass', 3500); break;
      case 'built': [523, 659, 784].forEach((f, i) => T(f, .2, 'triangle', .13, 0, i * .1)); break;
      case 'ready': T(440, .12, 'sine', .14); T(660, .16, 'sine', .14, 0, .1); break;
      case 'select': T(700, .04, 'square', .045); break;
      case 'order': T(500, .05, 'triangle', .07); T(650, .05, 'triangle', .07, 0, .05); break;
      case 'place': T(150, .12, 'sine', .3, .6); N(.08, .2, 'lowpass', 700); break;
      case 'error': T(140, .16, 'square', .08, .8); break;
      case 'age': [392, 523, 659, 784, 1046].forEach((f, i) => { T(f, .35, 'sawtooth', .07, 0, i * .13); T(f / 2, .35, 'triangle', .1, 0, i * .13); }); break;
      case 'win': [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => { T(f, .3, 'triangle', .14, 0, i * .16); T(f / 2, .3, 'sawtooth', .05, 0, i * .16); }); break;
      case 'lose': [330, 311, 277, 247, 196].forEach((f, i) => T(f, .6, 'sawtooth', .09, .95, i * .3)); break;
    }
  }
}

const AGES = ['', 'Temný věk', 'Feudální věk'];
const TECHS = {
  age:   { name: 'Feudální věk', icon: '🏰', cost: { food: 400, gold: 150 }, time: 30, age: 1, desc: 'Odemkne lučištníky a další vylepšení' },
  axe:   { name: 'Ostré sekery', icon: '🪓', cost: { wood: 120, food: 60 }, time: 18, age: 1, desc: '+50 % dřeva' },
  plow:  { name: 'Těžký pluh', icon: '🌾', cost: { wood: 100, food: 80 }, time: 18, age: 1, desc: '+50 % jídla' },
  mine:  { name: 'Hlubinné doly', icon: '⛏️', cost: { wood: 100, gold: 60 }, time: 20, age: 2, desc: '+50 % zlata a kamene' },
  forge: { name: 'Kování zbraní', icon: '⚔️', cost: { food: 150, gold: 100 }, time: 22, age: 2, desc: '+3 útok vojáků' },
  mail:  { name: 'Plátové zbroje', icon: '🛡️', cost: { food: 150, gold: 100 }, time: 22, age: 2, desc: '+2 pancíř vojáků' }
};
const DIFF = { easy: { grace: 240, waveSize: 4, inc: .7, pts: 60 }, normal: { grace: 150, waveSize: 6, inc: 1, pts: 110 }, hard: { grace: 100, waveSize: 7, inc: 1.3, pts: 200 } };

export class Core {
  create() {
    this.sheet = buildKnightSheets(this);
    this.vsheet = buildVillagerSheets(this);
    this.asheet = buildArcherSheets(this, 'archer_');
    this.esheet = buildKnightSheets(this, 'eknight_', ECOL);
    this.easheet = buildArcherSheets(this, 'earcher_', ECOL);
    this.sheets = { villager: this.vsheet, knight: this.sheet, archer: this.asheet, eknight: this.esheet, earcher: this.easheet };
    this.terrainCv = buildTerrain();
    this.textures.addCanvas('terrain', this.terrainCv);
    this.add.image(0, 0, 'terrain').setOrigin(0, 0).setScale(.5).setDepth(-1e6);
    this.res = { food: 200, wood: 200, gold: 100, stone: 200 };

    /* ---- textury budov ---- */
    this.btex = {};
    const reg = (kind, cv) => { this.textures.addCanvas('b_' + kind, cv); this.btex[kind] = cv.anchor; };
    reg('tc', makeBuilding({ hw: 96, wallH: 48, roofH: 50, roof: [168, 64, 48], chimney: true, flag: true, door: true, seed: 99 }));
    reg('house', makeBuilding({ hw: 64, wallH: 30, roofH: 34, roof: [184, 118, 58], chimney: true, door: true, winL: [.5], winR: [.2, .8], seed: 7 }));
    reg('barracks', makeBuilding({ hw: 96, wallH: 46, roofH: 44, roof: [96, 116, 84], stone: true, door: true, flag: true, flagCol: [110, 26, 30], flagCol2: [176, 54, 52], seed: 21 }));
    reg('etc', makeBuilding({ hw: 96, wallH: 48, roofH: 50, roof: [52, 80, 156], chimney: true, flag: true, flagCol: [26, 48, 112], flagCol2: [62, 100, 184], door: true, seed: 55 }));
    reg('ebarracks', makeBuilding({ hw: 96, wallH: 46, roofH: 44, roof: [48, 70, 142], stone: true, door: true, flag: true, flagCol: [26, 48, 112], flagCol2: [62, 100, 184], seed: 61 }));
    reg('farm', makeFarmTex());

    /* ---- objekty ---- */
    const rnd = mulberry32(4242);
    for (let k = 0; k < 4; k++) this.textures.addCanvas('tree' + k, makeTree(100 + k * 31, k % 2));
    for (let k = 0; k < 3; k++) this.textures.addCanvas('bush' + k, makeBush(300 + k * 17));
    for (let k = 0; k < 3; k++) this.textures.addCanvas('berry' + k, makeBerry(700 + k * 13));
    this.textures.addCanvas('gold0', makeOre('gold', 801)); this.textures.addCanvas('gold1', makeOre('gold', 802));
    this.textures.addCanvas('stone0', makeOre('stone', 811)); this.textures.addCanvas('stone1', makeOre('stone', 812));
    const rockSizes = [14, 20, 28];
    for (let k = 0; k < 3; k++) this.textures.addCanvas('rock' + k, makeRock(500 + k * 23, rockSizes[k]));
    this.textures.addCanvas('shadowK', shadowTexture(20, 8));
    this.obst = []; this.mmDots = []; this.nodes = []; this.buildings = [];

    const ci = 6.5, cj = Math.round(pathJ(6) - 3.8) + .5;
    const spawnT = { i: ci + 3.4, j: cj + 3.4 }, spawn = iso(spawnT.i, spawnT.j); this.spawn = spawn;
    const placed = [[ci, cj, 3.8]];
    const ok = (i, j, minD) => {
      if (i < 1.4 || j < 1.4 || i > N - 1.4 || j > N - 1.4) return false;
      if (Math.hypot(i - spawnT.i, j - spawnT.j) < 3.2) return false;
      for (const q of placed) if (Math.hypot(i - q[0], j - q[1]) < Math.max(minD, q[2])) return false;
      return true;
    };
    this.tc = this.addBuilding('tc', ci, cj, true);
    const eci = N - ci, ecj = clamp(N - cj, 6.5, N - 5.5), ebi = eci, ebj = ecj - 4;
    placed.push([eci, ecj, 4.8], [ebi, ebj, 3.6], [eci, ecj + 4, 3.6]);
    this.etc = this.addBuilding('tc', eci, ecj, true, 1);
    this.addBuilding('barracks', ebi, ebj, true, 1);
    const putObj = (key, i, j, oy, scale = 1) => { const p = iso(i, j); return this.add.image(p.x, p.y, key).setOrigin(.5, oy).setScale(.5 * scale).setDepth(p.y); };
    const addNode = (kind, i, j, o = {}) => {
      placed.push([i, j, o.gap || 1.5]);
      const p = iso(i, j); let n;
      if (kind === 'wood') {
        const sc = .85 + rnd() * .35, s = putObj('tree' + ((rnd() * 4) | 0), i, j, (136 - 14) / 136, sc); if (rnd() < .5) s.setFlipX(true);
        n = { kind: 'wood', sprite: s, x: p.x, y: p.y, r: 8, amount: 100, anim: 'chop', hit: { rx: 26 * sc, ry: 32 * sc, dy: -34 * sc, trunk: true }, dotC: '#1f4a24', dotR: 2, fall: true };
      } else if (kind === 'berry') {
        n = { kind: 'food', sprite: putObj('berry' + ((rnd() * 3) | 0), i, j, (44 - 10) / 44, 1.15), x: p.x, y: p.y, r: 10, amount: 100, anim: 'farm', hit: { rx: 22, ry: 16, dy: -12 }, dotC: '#c0304c', dotR: 1.8 };
      } else {
        const k = kind + ((rnd() * 2) | 0);
        n = { kind, sprite: putObj(k, i, j, (76 - 16) / 76, 1), x: p.x, y: p.y, r: 17, amount: 400, anim: 'chop', hit: { rx: 30, ry: 20, dy: -14 }, dotC: kind === 'gold' ? '#f0c030' : '#a8b6c8', dotR: 2.4 };
      }
      n.ob = { x: p.x, y: p.y, r: n.r }; n.dot = { x: p.x, y: p.y, c: n.dotC, r: n.dotR }; n.max = n.amount;
      this.obst.push(n.ob); this.mmDots.push(n.dot); this.nodes.push(n); return n;
    };
    this.addNode = addNode;
    const cluster = (kind, ti, tj, count, spread, gap) => { let c = 0; for (let n = 0; n < 300 && c < count; n++) { const i = ti + (rnd() - .5) * spread, j = tj + (rnd() - .5) * spread; if (ok(i, j, gap) && dirtAt(i, j).d > 1.6) { addNode(kind, i, j, { gap }); c++; } } };
    cluster('berry', ci - 3.6, cj + 1.0, 6, 3.4, 1.0);          // bobule u radnice
    cluster('gold', ci + 5.2, cj - 3.2, 1, 1, 2.2); cluster('stone', ci - 1.2, cj + 6.0, 1, 1, 2.2);
    for (let n = 0; n < 200 && this.nodes.filter(x => x.kind === 'wood').length < 9; n++) { const i = ci + 1.5 + (rnd() - .5) * 5.5, j = cj - 5.2 + (rnd() - .5) * 3; if (ok(i, j, 1.5) && dirtAt(i, j).d > 2.6) addNode('wood', i, j); }
    for (let n = 0; n < 4000 && this.nodes.filter(x => x.kind === 'wood').length < 56; n++) {
      const i = rnd() * N, j = rnd() * N, f = fbm(i * .13, j * .13, 30, 3);
      if (f < .5 && rnd() > .12) continue; if (dirtAt(i, j).d < 2.8 || !ok(i, j, 1.5)) continue; addNode('wood', i, j);
    }
    cluster('berry', 20, 20, 5, 4, 1.0); cluster('gold', 21, 8, 1, 1, 2.2); cluster('gold', 7, 24, 1, 1, 2.2); cluster('stone', 22, 22, 1, 1, 2.2); cluster('stone', 13, 3.5, 1, 1, 2.2);
    for (let n = 0; n < 900 && placed.length < 118; n++) {
      const i = rnd() * N, j = rnd() * N; if (!ok(i, j, 1.9)) continue;
      const k = (rnd() * 3) | 0; placed.push([i, j, 1.9]);
      putObj('rock' + k, i, j, (1.8 * rockSizes[k] - rockSizes[k] * .6) / (1.8 * rockSizes[k]), 1);
      const p = iso(i, j); this.obst.push({ x: p.x, y: p.y, r: rockSizes[k] * .55 }); this.mmDots.push({ x: p.x, y: p.y, c: '#6a6660', r: 1.6 });
    }
    for (let n = 0; n < 1200 && placed.length < 150; n++) {
      const i = rnd() * N, j = rnd() * N; if (dirtAt(i, j).d < 1.7 || !ok(i, j, 1.1)) continue;
      placed.push([i, j, 1.1]); putObj('bush' + ((rnd() * 3) | 0), i, j, (44 - 10) / 44, .9 + rnd() * .3);
    }
    this.rebuildBlocked();
    this.arrows = []; this.arrG = this.add.graphics().setDepth(5.5e5); this.hpG = this.add.graphics().setDepth(7.5e5);
    { const rp = iso(eci - 4.5, ecj), rw = worldCell(rp.x, rp.y), rc = this.freeCellNear(rw.a, rw.b), rq = cellWorld(rc.a, rc.b);
      this.ai = { pts: 110, t: 0, tick: 1, wave: 0, waveSize: 6, grace: 150, built2: false, inc: 1, maxArmy: 40, s2: [eci, ecj + 4], rally: { x: rq.x, y: rq.y } }; }

    /* ---- jednotky ---- */
    this.units = [];
    const offs = []; for (let ix = -2; ix <= 2; ix++) for (let iy = -2; iy <= 2; iy++) offs.push([ix * 36, iy * 36]);
    offs.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    ['villager', 'villager', 'villager', 'villager', 'knight', 'knight'].forEach((t, n) => { const w = worldCell(spawn.x + offs[n][0], spawn.y + offs[n][1] / 2), c = this.freeCellNear(w.a, w.b), p = cellWorld(c.a, c.b); this.addUnit(t, p.x, p.y); });

    ['knight', 'knight', 'archer'].forEach((t, n) => { const w = worldCell(this.ai.rally.x + (n - 1) * 34, this.ai.rally.y + (n % 2) * 18), c = this.freeCellNear(w.a, w.b), p = cellWorld(c.a, c.b); this.addUnit(t, p.x, p.y, 1); });
    /* ---- kamera + vstup ---- */
    const cam = this.cameras.main; this.zoom = 1.1; cam.setBackgroundColor('#0f140d'); cam.roundPixels = true;
    cam.setZoom(this.zoom * DPR); const mid = iso(ci + 1.6, cj + 1.8); cam.centerOn(mid.x, mid.y - 20);
    this.input.mouse.disableContextMenu();
    this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT');
    this.pings = []; this.pingG = this.add.graphics().setDepth(5e5);
    this.placeG = this.add.graphics().setDepth(8e5); this.place = null;

    this.sfx = new Sfx(); this.age = 1; this.techs = new Set(); this.mods = { gather: { wood: 1, food: 1, gold: 1, stone: 1 }, atk: 0, arm: 0, parm: 0 }; this.started = false; this.paused = false;
    this.initFog(); this.initMinimap(); this.initInput(); this.initUI();
    this.updateFog(true); this.drawMinimap(); this.refreshUI();
    document.getElementById('menu').style.display = 'flex';
    this.scale.on('resize', () => cam.setZoom(this.zoom * DPR));
    document.getElementById('load').style.display = 'none';
    window.__scene = this;
  }

  /* ---------------- start, zvuk, věky ---------------- */
  archerAge() { return this.civ && this.civ.archerAge || 2; }
  begin(diff) {
    const d = DIFF[diff] || DIFF.normal, ai = this.ai; ai.grace = d.grace; ai.waveSize = d.waveSize; ai.inc = d.inc; ai.pts = d.pts;
    this.sfx.init(); this.started = true; document.getElementById('menu').style.display = 'none'; this.sfx.play('age');
  }
  snd(name, x, y) { if (x !== undefined && !this.cameras.main.worldView.contains(x, y)) return; this.sfx.play(name); }
  canTech(id) { const t = TECHS[id], b = this.tc; return !!b && b.done && !b.research && !this.techs.has(id) && this.age >= t.age && !(id === 'age' && this.age >= 2); }
  startTech(id) {
    const t = TECHS[id], b = this.tc; if (!t || !b) return;
    if (b.research) { this.flash('Radnice už něco zkoumá'); return; }
    if (this.age < t.age) { this.flash('Vyžaduje Feudální věk'); return; }
    if (!this.canTech(id)) return;
    if (!this.afford(t.cost)) { this.flash('Nedostatek surovin (' + costStr(t.cost) + ')'); return; }
    this.pay(t.cost); b.research = { id, t: 0, time: t.time }; this.snd('select');
  }
  finishTech(id) {
    const m = this.mods;
    if (id === 'age') { this.age = 2; this.flash('Nastal ' + AGES[2] + '!'); this.snd('age'); } else this.snd('built');
    if (id === 'axe') m.gather.wood = 1.5; if (id === 'plow') m.gather.food = 1.5; if (id === 'mine') { m.gather.gold = 1.5; m.gather.stone = 1.5; }
    if (id === 'forge') m.atk += 3; if (id === 'mail') { m.arm += 2; m.parm += 2; }
    if (id !== 'age') { this.techs.add(id); this.flash('Vynález: ' + TECHS[id].name); }
    this.floatText(this.tc.x, this.tc.y - 150, TECHS[id].name, '#ffe9a0');
  }
  renderTech(B) {
    const el = this.ui.tech, sig = this.age + '|' + [...this.techs].join() + '|' + (B.research ? B.research.id : '') + '|' + Object.keys(TECHS).map(k => this.afford(TECHS[k].cost) ? 1 : 0).join('');
    if (el.dataset.sig === sig) return; el.dataset.sig = sig;
    el.innerHTML = Object.keys(TECHS).filter(k => !this.techs.has(k) && !(k === 'age' && this.age >= 2)).map(k => { const t = TECHS[k], off = !this.canTech(k) || !this.afford(t.cost) || this.age < t.age; return `<button class="btn tech${off ? ' off' : ''}" data-id="${k}" title="${t.desc}"><span>${t.icon} ${t.name}${k === 'age' ? ' [A]' : ''}</span><span>${this.age < t.age ? '🔒 Feudální věk' : costStr(t.cost)}</span></button>`; }).join('');
  }

  /* ---------------- budovy ---------------- */
  addBuilding(kind, ci, cj, done, team = 0) {
    const key = (team ? 'e' : '') + kind, def = BDEF[kind], t = this.btex[key], p = iso(ci, cj), hh = def.half * 32;
    const b = { team, key, hp: BHP[kind], maxhp: BHP[kind], kind, def, ci, cj, half: def.half, x: p.x, y: p.y, done: !!done, progress: done ? 1 : 0, sel: false, queue: [], prog: 0, rally: null, ring: this.add.graphics() };
    b.sprite = this.add.image(p.x, p.y, 'b_' + key).setScale(.5).setOrigin(t.x / t.W, t.y / t.H).setDepth(p.y + hh);
    b.ghost = this.add.image(p.x, p.y, 'b_' + key).setScale(.5).setOrigin(t.x / t.W, t.y / t.H).setDepth(p.y + hh - .2).setAlpha(.28).setVisible(!done);
    b.obRect = { rect: true, ci, cj, half: def.half }; this.obst.push(b.obRect); this.buildings.push(b);
    this.setBuildProgress(b);
    if (done) this.onBuilt(b, true);
    if (!this.rebuilding && this.blocked) this.rebuildBlocked();
    return b;
  }
  setBuildProgress(b) {
    if (b.done) { b.sprite.setCrop(); b.sprite.setAlpha(1); return; }
    const p = clamp(b.progress, .02, 1), W = b.sprite.width, H = b.sprite.height;
    b.sprite.setCrop(0, H * (1 - p), W, H * p + 1);
  }
  onBuilt(b, initial) {
    b.done = true; b.progress = 1; this.setBuildProgress(b); b.ghost.setVisible(false);
    if (b.def.node) { b.node = { kind: b.def.node.kind, b, x: b.x, y: b.y, amount: b.def.node.amount, max: b.def.node.amount, anim: 'farm', r: 0, ob: b.obRect, hit: null }; this.nodes.push(b.node); }
    if (!initial && b.team !== 1) { this.snd('built'); this.floatText(b.x, b.y - b.def.vol * .6, b.def.name + ' dokončen', '#bfffc9'); this.pings.push({ x: b.x, y: b.y + b.half * 20, t: 0 }); }
  }
  popCap() { let c = 0; for (const b of this.buildings) if (b.done && b.team === 0) c += b.def.pop; return c; }
  pop() { return this.units.filter(u => u.team === 0).length + this.buildings.reduce((s, b) => s + (b.team === 0 ? b.queue.length : 0), 0); }
  selBuilding() { return this.buildings.find(b => b.sel) || null; }
  buildingAt(wx, wy, team) {
    for (let k = this.buildings.length - 1; k >= 0; k--) {
      if (team !== undefined && this.buildings[k].team !== team) continue;
      const b = this.buildings[k], dx = wx - b.x, dy = wy - b.y, hw = b.half * 64, hh = b.half * 32;
      if (Math.abs(dx) > hw || dy < -b.def.vol || dy > hh) continue;
      if (dy <= 0 || Math.abs(dx) / hw + dy / hh <= 1) return b;
    }
    return null;
  }

  /* ---------------- navigace ---------------- */
  rebuildBlocked() {
    this.rebuilding = true; this.blocked = this.blocked || new Uint8Array(G * G);
    for (let b = 0; b < G; b++) for (let a = 0; a < G; a++) {
      const p = cellWorld(a, b), ti = (a + .5) / 2, tj = (b + .5) / 2;
      let bl = a < 1 || b < 1 || a >= G - 1 || b >= G - 1;
      if (!bl) for (const o of this.obst) {
        if (o.rect) { if (Math.abs(ti - o.ci) <= o.half + .25 && Math.abs(tj - o.cj) <= o.half + .25) { bl = true; break; } }
        else if (flatDist(p.x, p.y, o.x, o.y) < o.r + 9) { bl = true; break; }
      }
      this.blocked[b * G + a] = bl ? 1 : 0;
    }
    this.dropCells = [];
    for (const d of this.buildings) if (d.team === 0 && d.done && !d.dead && (d.kind === 'tc' || d.def.drop)) {
      const R = d.half + 1; for (let b = 0; b < G; b++) for (let a = 0; a < G; a++) { const ti = (a + .5) / 2, tj = (b + .5) / 2; if (!this.blocked[b * G + a] && Math.abs(ti - d.ci) <= R && Math.abs(tj - d.cj) <= R) this.dropCells.push({ a, b, kinds: d.def.drop || null }); }
    }
    this.rebuilding = false;
  }
  freeCellNear(a, b) {
    a = clamp(a, 0, G - 1); b = clamp(b, 0, G - 1);
    if (!this.blocked[b * G + a]) return { a, b };
    for (let r = 1; r < 14; r++) for (let da = -r; da <= r; da++) for (let db = -r; db <= r; db++) {
      if (Math.max(Math.abs(da), Math.abs(db)) !== r) continue;
      const na = a + da, nb = b + db; if (inGrid(na, nb) && !this.blocked[nb * G + na]) return { a: na, b: nb };
    }
    return null;
  }
  givePath(u, goal) {
    const s = worldCell(u.x, u.y), st = this.freeCellNear(s.a, s.b); if (!st) return false;
    const raw = findPath(this.blocked, st.a, st.b, goal.a, goal.b); if (!raw) { u.path = []; return false; }
    const out = []; let i = 0;
    while (i < raw.length - 1) { let j = raw.length - 1; while (j > i + 1 && !lineFree(this.blocked, raw[i].a, raw[i].b, raw[j].a, raw[j].b)) j--; out.push(raw[j]); i = j; }
    u.path = out.map(c => cellWorld(c.a, c.b)); return true;
  }

  /* ---------------- jednotky ---------------- */
  addUnit(type, x, y, team = 0) {
    const key = (team ? 'e' : '') + type, sh = this.sheets[key], pref = (team ? 'e' : '') + { villager: 'vil_', knight: 'knight_', archer: 'archer_' }[type], S = STATS[type];
    const u = { id: this.units.length, type, team, pref, sh, x, y, ang: team ? Math.PI * .85 : Math.PI / 4, path: [], vel: 0, state: 'idle', animT: Math.random(), sel: false, job: null, carry: 0, carryKind: null, chopT: 0, workAnim: 'chop', hp: S.hp, maxhp: S.hp, cd: 0, acq: Math.random() * .3, rep: 0, target: null, forced: false, amove: null, flash: 0 };
    u.shadow = this.add.image(0, 0, 'shadowK').setScale(type === 'knight' ? .625 : .5).setAlpha(.9);
    u.sprite = this.add.sprite(x, y, pref + 'idle', '1_0').setOrigin(sh.AX / sh.FW, sh.AY / sh.FH).setScale(1 / sh.S);
    u.ring = this.add.graphics();
    this.units.push(u); return u;
  }
  selected() { return this.units.filter(u => u.sel); }
  faceTo(u, x, y) { u.ang = Math.atan2((y - u.y) * 2, x - u.x); }
  deselectAll() { this.units.forEach(u => u.sel = false); this.buildings.forEach(b => b.sel = false); }
  afford(c) { return Object.entries(c).every(([k, v]) => this.res[k] >= v); }
  pay(c) { for (const [k, v] of Object.entries(c)) this.res[k] -= v; }

  orderMove(units, wx, wy, quiet) {
    if (!units.length) return;
    const q = unIso(wx, wy), p = iso(clamp(q.i, 1, N - 1), clamp(q.j, 1, N - 1));
    const offs = []; for (let ix = -3; ix <= 3; ix++) for (let iy = -3; iy <= 3; iy++) offs.push([ix * 36, iy * 36]);
    offs.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    const order = units.slice().sort((a, b) => flatDist(a.x, a.y, p.x, p.y) - flatDist(b.x, b.y, p.x, p.y));
    const used = new Set();
    order.forEach((u, n) => {
      u.job = null; u.target = null; u.forced = false; u.amove = null; if (u.state === 'work') u.state = 'idle';
      const o = offs[n] || [0, 0], c = worldCell(p.x + o[0], p.y + o[1] / 2), f = this.freeCellNear(c.a, c.b); if (!f) return;
      let tf = f; if (used.has(f.a + ',' + f.b)) { const alt = this.freeCellNear(f.a + 1, f.b); if (alt) tf = alt; } used.add(tf.a + ',' + tf.b);
      this.givePath(u, tf);
    });
    if (!quiet) this.pings.push({ x: p.x, y: p.y, t: 0 });
  }

  /* ---------------- zdroje a práce ---------------- */
  tDist(t, x, y) {   // vzdálenost od cíle (zdroj nebo budova) v "plochých" pixelech
    const b = t.b; if (b) { const q = unIso(x, y); return rectTileDist(b.ci, b.cj, b.half, q.i, q.j) * TILE_FLAT - 14; }
    return flatDist(x, y, t.x, t.y) - t.r;
  }
  nodeAt(wx, wy) {
    let best = null, bd = 1e9;
    for (const n of this.nodes) {
      if (n.dead || !n.hit) continue;
      const h = n.hit, dx = (wx - n.x) / h.rx, dy = (wy - (n.y + h.dy)) / h.ry;
      const trunk = h.trunk && Math.abs(wx - n.x) < 8 && wy > n.y - 30 && wy < n.y + 6;
      if (dx * dx + dy * dy <= 1 || trunk) { const d = Math.hypot(wx - n.x, wy - n.y); if (d < bd) { bd = d; best = n; } }
    }
    return best;
  }
  approachCell(u, t) {
    const c0 = worldCell(t.b ? t.b.x : t.x, t.b ? t.b.y : t.y), R = t.b ? 12 : 9; let best = null, bd = 1e9;
    for (let da = -R; da <= R; da++) for (let db = -R; db <= R; db++) {
      const a = c0.a + da, b = c0.b + db; if (!inGrid(a, b) || this.blocked[b * G + a]) continue;
      const p = cellWorld(a, b); if (this.tDist(t, p.x, p.y) > 30) continue;
      let d = flatDist(u.x, u.y, p.x, p.y);
      for (const o of this.units) if (o !== u && o.state === 'work' && flatDist(o.x, o.y, p.x, p.y) < 14) d += 80;
      if (d < bd) { bd = d; best = { a, b }; }
    }
    return best;
  }
  startGather(u, node) {
    if (!node || node.dead) return false;
    if (u.state === 'work') u.state = 'idle';
    if (u.carry > 0 && u.carryKind !== node.kind) { u.job = { type: 'gather', node, phase: 'drop', retry: 0 }; this.goDrop(u); return !!u.job; }
    u.job = { type: 'gather', node, phase: 'go', retry: 0 };
    const c = this.approachCell(u, node); if (c && this.givePath(u, c)) return true;
    u.job = null; return false;
  }
  startBuild(u, b) {
    if (u.state === 'work') u.state = 'idle';
    u.job = { type: 'build', b, tgt: { b }, phase: 'go', retry: 0 };
    const c = this.approachCell(u, u.job.tgt); if (c && this.givePath(u, c)) return true;
    u.job = null; return false;
  }
  nextNode(u) {
    let best = null, bd = 560; const from = u.job && u.job.node ? u.job.node : u, kind = u.job && u.job.node ? u.job.node.kind : null;
    for (const n of this.nodes) { if (n.dead || n.kind !== kind) continue; const d = flatDist(from.x, from.y, n.x, n.y); if (d < bd) { bd = d; best = n; } }
    if (best && this.startGather(u, best)) return;
    u.job = null; u.state = 'idle';
  }
  dropB(u) { let best = null, bd = 1e9; for (const b of this.buildings) if (b.team === 0 && b.done && !b.dead && (b.kind === 'tc' || (b.def.drop && b.def.drop.includes(u.carryKind)))) { const d = flatDist(u.x, u.y, b.x, b.y); if (d < bd) { bd = d; best = b; } } return best; }
  goDrop(u) {
    let best = null, bd = 1e9; for (const c of this.dropCells) { if (c.kinds && !c.kinds.includes(u.carryKind)) continue; const p = cellWorld(c.a, c.b), d = flatDist(u.x, u.y, p.x, p.y); if (d < bd) { bd = d; best = c; } }
    if (best && this.givePath(u, best)) { u.job.phase = 'drop'; if (u.state === 'work') u.state = 'idle'; } else u.job = null;
  }
  killNode(n) {
    n.dead = true; const i = this.obst.indexOf(n.ob); if (i >= 0) this.obst.splice(i, 1); if (n.dot) n.dot.dead = true;
    if (n.b) { const b = n.b; b.dead = true; this.buildings.splice(this.buildings.indexOf(b), 1); b.sprite.destroy(); b.ghost.destroy(); b.ring.destroy(); }
    else this.tweens.add({ targets: n.sprite, alpha: 0, angle: n.fall ? (n.x % 2 > 1 ? 14 : -14) : 0, duration: 700, onComplete: () => n.sprite.destroy() });
    this.rebuildBlocked(); this.rebuildMinimapBase();
  }
  completeBuilding(b) {
    this.onBuilt(b, false);
    for (const u of this.units) if (u.job && u.job.type === 'build' && u.job.b === b) { if (b.node) this.startGather(u, b.node); else { u.job = null; u.state = 'idle'; } }
  }
  updateJob(u, dt) {
    const j = u.job, tc = this.tc; if (!tc) { u.job = null; return; }
    if (j.type === 'build') {
      const b = j.b; if (b.done || b.dead) { u.job = null; u.state = 'idle'; return; }
      if (j.phase === 'go') {
        if (u.path.length && this.tDist(j.tgt, u.x, u.y) < 30) u.path = [];
        if (!u.path.length) {
          if (this.tDist(j.tgt, u.x, u.y) < 38) { j.phase = 'work'; u.state = 'work'; u.workAnim = 'chop'; u.chopT = 0; u.vel = 0; this.faceTo(u, b.x, b.y); }
          else if (j.retry++ < 2) { const c = this.approachCell(u, j.tgt); if (!(c && this.givePath(u, c))) u.job = null; } else u.job = null;
        }
      } else { u.chopT += dt; b.progress = Math.min(1, b.progress + dt / b.def.build); this.setBuildProgress(b); if (b.progress >= 1) this.completeBuilding(b); }
      return;
    }
    const n = j.node;
    if (j.phase === 'go') {
      if (n.dead) { this.nextNode(u); return; }
      if (u.path.length && this.tDist(n, u.x, u.y) < 30) u.path = [];
      if (!u.path.length) {
        if (this.tDist(n, u.x, u.y) < 38) { j.phase = 'chop'; u.state = 'work'; u.workAnim = n.anim; u.chopT = 0; u.vel = 0; this.faceTo(u, n.x, n.y); }
        else if (j.retry++ < 2) { const c = this.approachCell(u, n); if (!(c && this.givePath(u, c))) u.job = null; } else u.job = null;
      }
    } else if (j.phase === 'chop') {
      if (n.dead) { this.nextNode(u); return; }
      const prev = u.chopT; u.chopT += dt; const cyc = 6 / CHOP_FPS, hit = .5 * cyc;
      if (Math.floor((prev - hit) / cyc) < Math.floor((u.chopT - hit) / cyc)) {
        const take = Math.min(Math.round(RATE[n.kind] * this.mods.gather[n.kind]), n.amount); n.amount -= take; u.carry += take; u.carryKind = n.kind;
        this.snd(n.kind === 'wood' ? 'chop' : n.kind === 'food' ? 'rustle' : 'mine', n.x, n.y);
        this.floatText(n.x, n.y - (n.hit ? Math.min(48, -n.hit.dy + 14) : 40), '+' + take, '#ffe08a');
        if (n.amount <= 0) this.killNode(n);
        if (u.carry >= CARRY_MAX) this.goDrop(u); else if (n.dead) this.nextNode(u);
      }
    } else if (j.phase === 'drop') {
      const db = this.dropB(u) || tc;
      if (u.path.length && flatDist(u.x, u.y, db.x, db.y) < 90 + db.half * 34) u.path = [];
      if (!u.path.length) {
        if (flatDist(u.x, u.y, db.x, db.y) < 100 + db.half * 60) {
          this.res[u.carryKind] += u.carry; this.floatText(u.x, u.y - 60, '+' + u.carry + ' ' + ICON[u.carryKind], '#ffe08a'); u.carry = 0;
          if (n.dead) this.nextNode(u); else if (!this.startGather(u, n)) this.nextNode(u);
        } else if (j.retry++ < 3) this.goDrop(u); else u.job = null;
      }
    }
  }
  floatText(x, y, str, col) {
    const t = this.add.text(x, y, str, { fontFamily: 'Segoe UI, sans-serif', fontSize: '13px', fontStyle: 'bold', color: col, stroke: '#1b1208', strokeThickness: 3 }).setOrigin(.5).setDepth(6e5);
    this.tweens.add({ targets: t, y: y - 26, alpha: 0, duration: 1100, ease: 'Quad.easeOut', onComplete: () => t.destroy() });
  }

  /* ---------------- výcvik ---------------- */
  train(idx = 0) {
    const b = this.selBuilding(); if (!b || !b.done) return; const us = b.def.units || (b.def.unit ? [b.def.unit] : []), type = us[idx]; if (!type) return;
    const ud = UDEF[type];
    if (type === 'archer' && this.age < this.archerAge()) { this.flash('Lučištníci vyžadují Feudální věk'); return; }
    if (!this.afford(ud.cost)) { this.flash('Nedostatek surovin (' + costStr(ud.cost) + ')'); return; }
    if (this.pop() >= this.popCap()) { this.flash('Limit populace – postavte dům'); return; }
    if (b.queue.length >= 5) { this.flash('Fronta je plná'); return; }
    this.pay(ud.cost); b.queue.push(type);
  }
  flash(msg) { this.snd('error'); const el = document.getElementById('flash'); el.textContent = msg; el.style.opacity = 1; clearTimeout(this._ft); this._ft = setTimeout(() => el.style.opacity = 0, 1700); }
  updateTraining(dt) {
    for (const b of this.buildings) {
      if (b.research && b.done) { b.research.t += dt; if (b.research.t >= b.research.time) { const id = b.research.id; b.research = null; this.finishTech(id); } }
      if (!b.done || !b.queue.length) { b.prog = 0; continue; }
      b.prog += dt * (b.team === 0 && this.civ ? this.civ.trainMul : 1); if (b.prog < b.def.time) continue;
      b.prog = 0; const type = b.queue.shift(), en = b.team === 1;
      const sp = en ? iso(b.ci - b.half - .9, b.cj + b.half * .4) : iso(b.ci + b.half + .9, b.cj + b.half * .4);
      const w = worldCell(sp.x, sp.y), c = this.freeCellNear(w.a, w.b), p = cellWorld(c.a, c.b);
      const u = this.addUnit(type, p.x, p.y, b.team); if (b.team === 0) this.snd('ready', p.x, p.y);
      if (en) { u.amove = { x: this.ai.rally.x, y: this.ai.rally.y }; continue; }
      const r = b.rally; if (!r) continue;
      if (r.node && !r.node.dead && type === 'villager') this.startGather(u, r.node); else if (r.x !== undefined) this.orderMove([u], r.x, r.y, true);
    }
  }

  /* ---------------- stavění ---------------- */
  startPlace(kind) {
    const def = BDEF[kind];
    if (!this.afford(def.cost)) { this.flash('Nedostatek surovin (' + costStr(def.cost) + ')'); return; }
    this.cancelPlace(); const t = this.btex[kind];
    this.place = { kind, ci: 0, cj: 0, valid: false, img: this.add.image(0, 0, 'b_' + kind).setScale(.5).setOrigin(t.x / t.W, t.y / t.H).setAlpha(.62).setDepth(7e5) };
  }
  cancelPlace() { if (this.place) { this.place.img.destroy(); this.place = null; this.placeG.clear(); } }
  canPlace(kind, ci, cj, nofog) {
    const def = BDEF[kind], h = def.half;
    if (ci - h < 1 || cj - h < 1 || ci + h > N - 1 || cj + h > N - 1) return false;
    const ei = clamp(Math.floor(ci), 0, N - 1), ej = clamp(Math.floor(cj), 0, N - 1); if (!nofog && !this.exp[ej * N + ei]) return false;
    for (const o of this.obst) {
      if (o.rect) { if (Math.abs(ci - o.ci) < h + o.half && Math.abs(cj - o.cj) < h + o.half) return false; }
      else { const q = unIso(o.x, o.y); if (rectTileDist(ci, cj, h, q.i, q.j) * TILE_FLAT < o.r + 8) return false; }
    }
    return true;
  }
  updatePlace() {
    const pl = this.place; if (!pl) return;
    const cam = this.cameras.main, ptr = this.input.activePointer, w = cam.getWorldPoint(ptr.x, ptr.y), q = unIso(w.x, w.y), h = BDEF[pl.kind].half;
    pl.ci = h === 1 ? Math.round(q.i) : Math.floor(q.i) + .5; pl.cj = h === 1 ? Math.round(q.j) : Math.floor(q.j) + .5;
    pl.valid = this.canPlace(pl.kind, pl.ci, pl.cj);
    const p = iso(pl.ci, pl.cj); pl.img.setPosition(p.x, p.y).setTint(pl.valid ? 0xc8ffc8 : 0xff8080);
    const g = this.placeG; g.clear(); const hw = h * 64, hh = h * 32, col = pl.valid ? 0x5dff7a : 0xff5a5a;
    const pts = [[0, -hh], [hw, 0], [0, hh], [-hw, 0]].map(a => new Phaser.Math.Vector2(p.x + a[0], p.y + a[1]));
    g.fillStyle(col, .22); g.fillPoints(pts, true); g.lineStyle(2, col, .95); g.strokePoints(pts, true);
  }
  tryPlace(keep) {
    const pl = this.place; if (!pl) return;
    const def = BDEF[pl.kind];
    if (!pl.valid) { this.flash('Sem to postavit nejde'); return; }
    if (!this.afford(def.cost)) { this.flash('Nedostatek surovin'); this.cancelPlace(); return; }
    this.pay(def.cost); this.snd('place'); if (pl.kind === 'wall') keep = true;
    const b = this.addBuilding(pl.kind, pl.ci, pl.cj, false);
    const vil = this.selected().filter(u => u.type === 'villager'); vil.forEach(u => this.startBuild(u, b));
    this.pings.push({ x: b.x, y: b.y, t: 0 });
    if (keep && this.afford(def.cost)) { /* zůstává režim */ } else this.cancelPlace();
  }

  /* ---------------- vstup ---------------- */
  initInput() {
    const cam = this.cameras.main, box = document.getElementById('selbox');
    this.sel = null; this.mouseIn = true;
    document.addEventListener('mouseleave', () => this.mouseIn = false); document.addEventListener('mouseenter', () => this.mouseIn = true);
    this.input.on('pointerdown', p => {
      if (p.rightButtonDown()) { if (this.place) this.cancelPlace(); else this.rightCommand(p.worldX, p.worldY); return; }
      if (p.middleButtonDown()) return;
      this.sel = { x: p.x, y: p.y, cx: p.event.clientX, cy: p.event.clientY, moved: false };
    });
    this.input.on('pointermove', p => {
      if (p.middleButtonDown()) { cam.scrollX -= (p.x - p.prevPosition.x) / cam.zoom; cam.scrollY -= (p.y - p.prevPosition.y) / cam.zoom; return; }
      const s = this.sel; if (!s || !p.isDown || this.place) return;
      if (!s.moved && Math.hypot(p.x - s.x, p.y - s.y) < 6 * DPR) return;
      s.moved = true; const cx = p.event.clientX, cy = p.event.clientY;
      Object.assign(box.style, { display: 'block', left: Math.min(s.cx, cx) + 'px', top: Math.min(s.cy, cy) + 'px', width: Math.abs(cx - s.cx) + 'px', height: Math.abs(cy - s.cy) + 'px' });
    });
    this.input.on('pointerup', p => {
      const s = this.sel; this.sel = null; box.style.display = 'none'; if (!s || p.button !== 0) return;
      if (this.place) { this.tryPlace(p.event.shiftKey); return; }
      const add = p.event.shiftKey;
      if (s.moved) {
        const a = cam.getWorldPoint(s.x, s.y), b = cam.getWorldPoint(p.x, p.y), x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
        this.buildings.forEach(bb => bb.sel = false);
        for (const u of this.units) { const hit = u.team === 0 && u.x >= x0 && u.x <= x1 && u.y - 24 >= y0 && u.y - 24 <= y1; u.sel = hit || (add && u.sel); }
      } else {
        let best = null, bd = 1e9;
        for (const u of this.units) if (u.team === 0 && Math.abs(p.worldX - u.x) < 16 && p.worldY > u.y - TYPES[u.type].h && p.worldY < u.y + 8) { const d = Math.abs(p.worldY - (u.y - 24)); if (d < bd) { bd = d; best = u; } }
        const bh = best ? null : this.buildingAt(p.worldX, p.worldY, 0);
        if (best) { this.buildings.forEach(bb => bb.sel = false); if (add) best.sel = !best.sel; else for (const u of this.units) u.sel = u === best; }
        else if (bh) { this.deselectAll(); bh.sel = true; }
        else if (!add) this.deselectAll();
      }
      if (this.selected().length || this.selBuilding()) this.snd('select');
    });
    this.input.on('wheel', (p, objs, dx, dy) => {
      const before = cam.getWorldPoint(p.x, p.y);
      this.zoom = clamp(this.zoom * (dy > 0 ? 1 / 1.12 : 1.12), .5, 3); cam.setZoom(this.zoom * DPR);
      const after = cam.getWorldPoint(p.x, p.y); cam.scrollX += before.x - after.x; cam.scrollY += before.y - after.y;
    });
    const kb = this.input.keyboard;
    kb.on('keydown-SPACE', () => { for (const u of this.selected()) { u.path = []; u.job = null; u.target = null; u.amove = null; u.forced = false; if (u.state === 'work') u.state = 'idle'; } });
    kb.on('keydown-ESC', () => { this.cancelPlace(); this.deselectAll(); });
    kb.on('keydown-E', () => { this.buildings.forEach(b => b.sel = false); this.units.forEach(u => u.sel = u.team === 0); });
    kb.on('keydown-A', () => { if (this.tc && this.tc.sel) this.startTech('age'); }); kb.on('keydown-M', () => { const on = this.sfx.toggle(); this.flash(on ? 'Zvuk zapnut' : 'Zvuk vypnut'); }); kb.on('keydown-P', () => { this.paused = !this.paused; document.getElementById('pause').style.display = this.paused ? 'flex' : 'none'; });
    kb.on('keydown-H', () => this.train(0)); kb.on('keydown-J', () => this.train(1));
    const hasVil = () => this.selected().some(u => u.type === 'villager');
    kb.on('keydown-ONE', () => { if (hasVil()) this.startPlace('house'); });
    kb.on('keydown-TWO', () => { if (hasVil()) this.startPlace('farm'); });
    kb.on('keydown-THREE', () => { if (hasVil()) this.startPlace('barracks'); });
    kb.on('keydown-C', () => { const b = this.selBuilding(), s = this.selected(); const t = b ? [b] : s.length ? s : this.units; cam.centerOn(t.reduce((a, u) => a + u.x, 0) / t.length, t.reduce((a, u) => a + u.y, 0) / t.length - 20); });
  }
  rightCommand(wx, wy) {
    this.snd('order');
    const B = this.selBuilding();
    const hitB = this.buildingAt(wx, wy, 0), node = (hitB && hitB.node && !hitB.node.dead) ? hitB.node : (hitB ? null : this.nodeAt(wx, wy));
    if (B) { if (B.def.unit) { B.rally = node ? { node } : { x: wx, y: wy }; this.pings.push({ x: node ? node.x : wx, y: node ? node.y : wy, t: 0 }); } return; }
    const sel = this.selected(), vil = sel.filter(u => u.type === 'villager'), rest = sel.filter(u => u.type !== 'villager');
    const en = this.enemyAt(wx, wy);
    if (en && rest.length) { rest.forEach(u => { u.job = null; u.target = en; u.forced = true; u.amove = null; u.path = []; }); this.pings.push({ x: en.x, y: en.y, t: 0 }); if (vil.length) this.orderMove(vil, wx, wy + 30, true); return; }
    if (hitB && !hitB.done) { vil.forEach(u => this.startBuild(u, hitB)); if (rest.length) this.orderMove(rest, hitB.x, hitB.y + hitB.half * 40); if (vil.length) this.pings.push({ x: hitB.x, y: hitB.y, t: 0 }); return; }
    if (node) { vil.forEach(u => this.startGather(u, node)); if (rest.length) this.orderMove(rest, node.x, node.y + 30); if (vil.length) this.pings.push({ x: node.x, y: node.y, t: 0 }); return; }
    this.orderMove(sel, wx, wy);
  }

  /* ---------------- UI ---------------- */
  initUI() {
    this.ui = { food: document.getElementById('rFood'), wood: document.getElementById('rWood'), gold: document.getElementById('rGold'), stone: document.getElementById('rStone'), pop: document.getElementById('rPop'), cmd: document.getElementById('cmd'),
      title: document.getElementById('cmdTitle'), sub: document.getElementById('cmdSub'), act: document.getElementById('cmdAct'), bar: document.getElementById('cmdBar'), train: document.getElementById('btnTrain'), train2: document.getElementById('btnTrain2'), tech: document.getElementById('cmdTech'), age: document.getElementById('rAge'), build: document.getElementById('cmdBuild') };
    this.ui.train.addEventListener('click', e => { e.stopPropagation(); this.train(0); }); this.ui.train2.addEventListener('click', e => { e.stopPropagation(); this.train(1); });
    this.ui.tech.addEventListener('click', e => { const bt = e.target.closest('button'); if (bt) { e.stopPropagation(); this.startTech(bt.dataset.id); } });
    for (const el of this.ui.build.querySelectorAll('button')) el.addEventListener('click', e => { e.stopPropagation(); this.startPlace(el.dataset.kind); });
    this.refreshUI();
  }
  refreshUI() {
    const r = this.res, ui = this.ui, B = this.selBuilding(), sel = this.selected(), hasVil = sel.some(u => u.type === 'villager');
    ui.food.textContent = r.food; ui.wood.textContent = r.wood; ui.gold.textContent = r.gold; ui.stone.textContent = r.stone;
    ui.pop.textContent = this.pop() + '/' + this.popCap(); ui.pop.parentElement.classList.toggle('full', this.pop() >= this.popCap());
    ui.cmd.style.display = B || sel.length ? 'block' : 'none';
    ui.act.style.display = 'none'; ui.bar.style.display = 'none'; ui.build.style.display = 'none'; ui.tech.style.display = 'none'; ui.age.textContent = AGES[this.age];
    if (B) {
      ui.title.textContent = B.def.name;
      if (!B.done) { ui.sub.textContent = `Staví se… ${Math.round(B.progress * 100)} %  (pravý klik vesničanem = pomoc)`; ui.bar.style.display = 'block'; ui.bar.firstElementChild.style.width = B.progress * 100 + '%'; }
      else if (B.def.unit) {
        const us = B.def.units || [B.def.unit], ud = UDEF[us[0]]; ui.sub.textContent = (B.queue.length ? `Ve výcviku: ${B.queue.length}` : 'Pravým tl. nastavíte místo shromáždění' + (B.def.unit === 'villager' ? ' (zdroj = těžba)' : '')) + ` · HP ${Math.ceil(B.hp)}/${B.maxhp}`;
        ui.act.style.display = 'flex'; ui.train.innerHTML = `<span>${ud.name} [H]</span><span>${costStr(ud.cost)}</span>`; ui.train.classList.toggle('off', !this.afford(ud.cost));
        ui.train2.style.display = us.length > 1 ? 'flex' : 'none'; if (us.length > 1) { const u2 = UDEF[us[1]]; ui.train2.innerHTML = `<span>${u2.name} [J]</span><span>${costStr(u2.cost)}</span>`; ui.train2.classList.toggle('off', !this.afford(u2.cost) || (us[1] === 'archer' && this.age < this.archerAge())); if (us[1] === 'archer' && this.age < this.archerAge()) ui.train2.innerHTML += '<span>🔒 Feudální věk</span>'; }
        if (B === this.tc) { ui.tech.style.display = 'flex'; this.renderTech(B); if (B.research) ui.sub.textContent += ` · Výzkum: ${TECHS[B.research.id].name} ${Math.round(B.research.t / B.research.time * 100)} %`; }
        ui.bar.style.display = B.queue.length ? 'block' : 'none'; ui.bar.firstElementChild.style.width = (B.prog / B.def.time * 100) + '%';
      } else if (B.node) ui.sub.textContent = `Zbývá jídla: ${B.node.amount}`;
      else ui.sub.textContent = B.def.pop ? `Zvyšuje limit populace o ${B.def.pop}` : '';
    } else if (sel.length) {
      const v = sel.filter(u => u.type === 'villager'), k = sel.filter(u => u.type === 'knight').length, ar = sel.filter(u => u.type === 'archer').length, busy = v.filter(u => u.job).length;
      ui.title.textContent = sel.length === 1 ? UDEF[sel[0].type].name : `Vybráno: ${sel.length}`;
      ui.sub.textContent = (sel.length === 1 ? `HP ${Math.ceil(sel[0].hp)}/${sel[0].maxhp}` : [v.length ? `Vesničané ${v.length}${busy ? ' (pracují: ' + busy + ')' : ''}` : '', k ? `Rytíři ${k}` : '', ar ? `Lučištníci ${ar}` : ''].filter(Boolean).join(' · ')) + (v.length ? ' — pravý klik na zdroj = těžit' : ' — pravý klik na nepřítele = útok');
      ui.train2.style.display = 'none';
      if (hasVil) { ui.build.style.display = 'flex'; for (const el of ui.build.querySelectorAll('button')) el.classList.toggle('off', !this.afford(BDEF[el.dataset.kind].cost)); }
    }
  }

  /* ---------------- mlha války ---------------- */
  initFog() {
    const w = Math.ceil(MAP_W / 2), h = Math.ceil(MAP_H / 2);
    this.fogA = document.createElement('canvas'); this.fogA.width = w; this.fogA.height = h;
    this.fogCv = document.createElement('canvas'); this.fogCv.width = w; this.fogCv.height = h;
    this.fogTex = this.textures.addCanvas('fog', this.fogCv);
    this.add.image(0, 0, 'fog').setOrigin(0, 0).setScale(2).setDepth(9e5);
    this.exp = new Uint8Array(N * N); this.vis = new Uint8Array(N * N); this.fogSig = '';
  }
  updateFog(force) {
    const vis = this.vis, exp = this.exp; vis.fill(0);
    const reveal = (q, R) => { for (let a = Math.floor(q.i - R); a <= Math.ceil(q.i + R); a++) for (let b = Math.floor(q.j - R); b <= Math.ceil(q.j + R); b++) { if (a < 0 || b < 0 || a >= N || b >= N) continue; if (Math.hypot(a + .5 - q.i, b + .5 - q.j) <= R) { vis[b * N + a] = 1; exp[b * N + a] = 1; } } };
    for (const b of this.buildings) if (b.done && b.team === 0) reveal({ i: b.ci, j: b.cj }, b.def.vision);
    for (const u of this.units) if (u.team === 0) reveal(unIso(u.x, u.y), TYPES[u.type].vision);
    let sig = ''; for (let k = 0; k < N * N; k++) sig += vis[k] + (exp[k] << 1);
    if (!force && sig === this.fogSig) return; this.fogSig = sig;
    const A = this.fogA.getContext('2d'), w = this.fogA.width, h = this.fogA.height;
    A.clearRect(0, 0, w, h); A.save(); A.scale(.5, .5);
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
      if (vis[b * N + a]) continue;
      A.fillStyle = exp[b * N + a] ? 'rgba(8,10,6,.5)' : 'rgba(6,8,5,.97)';
      const p0 = iso(a, b), p1 = iso(a + 1, b), p2 = iso(a + 1, b + 1), p3 = iso(a, b + 1);
      A.beginPath(); A.moveTo(p0.x, p0.y - .8); A.lineTo(p1.x + 1.6, p1.y); A.lineTo(p2.x, p2.y + .8); A.lineTo(p3.x - 1.6, p3.y); A.closePath(); A.fill();
    }
    A.restore();
    const F = this.fogCv.getContext('2d'); F.clearRect(0, 0, w, h); F.filter = 'blur(5px)'; F.drawImage(this.fogA, 0, 0); F.filter = 'none';
    this.fogTex.refresh();
  }

  /* ---------------- minimapa ---------------- */
  initMinimap() {
    const cv = document.getElementById('mm'), W = 240, H = Math.round(240 * MAP_H / MAP_W), d = DPR;
    cv.width = W * d; cv.height = H * d; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    this.mm = { cv, W, H, d, down: false, ctx: cv.getContext('2d') };
    this.rebuildMinimapBase();
    const toWorld = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / W * MAP_W, y: (e.clientY - r.top) / H * MAP_H }; };
    const move = e => { const p = toWorld(e); this.cameras.main.centerOn(p.x, p.y); };
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', e => { e.stopPropagation(); if (e.button === 2) { const p = toWorld(e); this.rightCommand(p.x, p.y); return; } this.mm.down = true; cv.setPointerCapture(e.pointerId); move(e); });
    cv.addEventListener('pointermove', e => { if (this.mm.down) move(e); });
    cv.addEventListener('pointerup', () => this.mm.down = false);
  }
  rebuildMinimapBase() {
    const { W, H, d } = this.mm, base = this.mm.base || document.createElement('canvas'); base.width = W * d; base.height = H * d; const b = base.getContext('2d');
    b.fillStyle = '#0b0f09'; b.fillRect(0, 0, base.width, base.height); b.imageSmoothingQuality = 'high'; b.drawImage(this.terrainCv, 0, 0, base.width, base.height);
    for (const o of this.mmDots) { if (o.dead) continue; b.fillStyle = o.c; b.beginPath(); b.arc(o.x / MAP_W * base.width, o.y / MAP_H * base.height, o.r * d, 0, TAU); b.fill(); }
    this.mm.base = base;
  }
  drawMinimap() {
    const { ctx, cv, d, base } = this.mm, sx = cv.width / MAP_W, sy = cv.height / MAP_H;
    ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(base, 0, 0);
    for (const b of this.buildings) { if (b.team === 1 && !this.expAt(b.x, b.y)) continue; ctx.fillStyle = b.team === 1 ? '#4a7bff' : b.kind === 'farm' ? '#d6b24a' : b.done ? '#e8d27a' : '#a8946a'; ctx.strokeStyle = '#150a04'; ctx.lineWidth = d; const s = (3 + b.half * 2.2) * d; ctx.beginPath(); ctx.rect(b.x * sx - s / 2, b.y * sy - s / 2, s, s); ctx.fill(); ctx.stroke(); }
    ctx.drawImage(this.fogCv, 0, 0, cv.width, cv.height);
    for (const u of this.units) { if (u.team === 1 && !this.visAt(u.x, u.y)) continue; ctx.fillStyle = u.team === 1 ? '#ff4a4a' : u.sel ? '#8dff9a' : '#39d353'; ctx.strokeStyle = '#06210c'; ctx.lineWidth = d; ctx.beginPath(); ctx.rect(u.x * sx - 2 * d, u.y * sy - 2 * d, 4 * d, 4 * d); ctx.fill(); ctx.stroke(); }
    const v = this.cameras.main.worldView; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.3 * d; ctx.strokeRect(v.x * sx, v.y * sy, v.width * sx, v.height * sy);
  }

  /* ---------------- boj ---------------- */
  visAt(x, y) { const q = unIso(x, y), a = Math.floor(q.i), b = Math.floor(q.j); return a >= 0 && b >= 0 && a < N && b < N && !!this.vis[b * N + a]; }
  expAt(x, y) { const q = unIso(x, y), a = Math.floor(q.i), b = Math.floor(q.j); return a >= 0 && b >= 0 && a < N && b < N && !!this.exp[b * N + a]; }
  distTo(u, t) { return t.def ? this.tDist({ b: t }, u.x, u.y) : flatDist(u.x, u.y, t.x, t.y) - 8; }
  findTarget(u) {
    const R = STATS[u.type].aggro; let best = null, bs = 1e9;
    for (const o of this.units) {
      if (o.dead || o.team === u.team) continue; if (u.team === 0 && !this.visAt(o.x, o.y)) continue;
      const d = flatDist(u.x, u.y, o.x, o.y); if (d > R) continue; const sc = d + (o.type === 'villager' ? 140 : 0); if (sc < bs) { bs = sc; best = o; }
    }
    if (!best) for (const b of this.buildings) {
      if (b.dead || b.team === u.team) continue; if (u.team === 0 && !this.expAt(b.x, b.y)) continue;
      const d = this.tDist({ b }, u.x, u.y); if (d < R && d < bs) { bs = d; best = b; }
    }
    return best;
  }
  chase(u, t) {
    if (t.def) { const c = this.approachCell(u, { b: t }); if (c) this.givePath(u, c); }
    else { const w = worldCell(t.x, t.y), c = this.freeCellNear(w.a, w.b); if (c) this.givePath(u, c); }
  }
  combat(u, dt) {
    const S = STATS[u.type]; u.cd = Math.max(0, u.cd - dt); u.acq -= dt; u.rep -= dt;
    let t = u.target;
    if (t && (t.dead || (!u.forced && this.distTo(u, t) > S.aggro * 1.8))) { u.target = null; u.forced = false; t = null; }
    if (!t && (!u.path.length || u.amove) && u.acq <= 0) { u.acq = .35; t = u.target = this.findTarget(u); u.forced = false; }
    if (t) {
      const d = this.distTo(u, t);
      if (d <= S.range) { u.path = []; this.faceTo(u, t.x, t.y); if (u.cd <= 0) { u.state = 'attack'; u.animT = 0; u.hit = false; u.cd = S.cd; } }
      else if (u.rep <= 0 || !u.path.length) { u.rep = .5; this.chase(u, t); }
    } else if (u.amove && !u.path.length) {
      if (flatDist(u.x, u.y, u.amove.x, u.amove.y) < 120) u.amove = null;
      else { const w = worldCell(u.amove.x, u.amove.y), c = this.freeCellNear(w.a, w.b); if (c) this.givePath(u, c); }
    }
  }
  strike(u) {
    const t = u.target; if (!t || t.dead) return; const S = STATS[u.type];
    if (S.ranged) this.snd('bow', u.x, u.y);
    if (S.ranged) this.arrows.push({ x0: u.x, y0: u.y - 30, t: 0, dur: Math.max(.25, flatDist(u.x, u.y, t.x, t.y) / 420), target: t, dmg: S.atk + (u.team === 0 ? this.mods.atk : 0), att: u });
    else if (this.distTo(u, t) <= S.range + 24) this.hurt(t, S.atk + (u.team === 0 ? this.mods.atk : 0), u, false);
  }
  hurt(t, raw, att, ranged) {
    if (t.dead) return;
    const dmg = t.def ? raw * (ranged ? .12 : .6) : Math.max(1, raw - (ranged ? STATS[t.type].parm + (t.team === 0 ? this.mods.parm : 0) : STATS[t.type].arm + (t.team === 0 ? this.mods.arm : 0)));
    t.hp -= dmg; t.flash = .12; this.snd(t.def ? 'thud' : ranged ? 'arrowhit' : 'hit', t.x, t.y);
    if (!t.def && t.type !== 'villager' && !t.target && !t.path.length && att && !att.dead && t.team !== att.team) t.target = att;
    if (t.hp <= 0) { if (t.def) this.destroyBuilding(t); else this.killUnit(t); }
  }
  killUnit(u) {
    u.dead = true; u.sel = false; this.reap = true; this.snd('die', u.x, u.y); u.ring.destroy(); u.shadow.destroy();
    for (const o of this.units) if (o.target === u) o.target = null;
    u.sprite.setTint(0xff8a8a);
    this.tweens.add({ targets: u.sprite, alpha: 0, angle: 82, duration: 1000, delay: 200, onComplete: () => u.sprite.destroy() });
  }
  destroyBuilding(b) {
    if (b.dead) return; b.dead = true; b.sel = false; this.snd('crumble', b.x, b.y);
    this.buildings.splice(this.buildings.indexOf(b), 1);
    const i = this.obst.indexOf(b.obRect); if (i >= 0) this.obst.splice(i, 1);
    if (b.node) b.node.dead = true;
    for (const u of this.units) { if (u.job && u.job.b === b) { u.job = null; if (u.state === 'work') u.state = 'idle'; } if (u.target === b) u.target = null; }
    for (let k = 0; k < 12; k++) {
      const e = this.add.ellipse(b.x + (Math.random() - .5) * b.half * 90, b.y + (Math.random() - .5) * b.half * 40, 26, 16, 0x4a4036, .85).setDepth(b.y + 300);
      this.tweens.add({ targets: e, y: e.y - 40 - Math.random() * 30, alpha: 0, scale: 2.2, duration: 900 + Math.random() * 600, onComplete: () => e.destroy() });
    }
    this.tweens.add({ targets: b.sprite, alpha: 0, duration: 500, onComplete: () => b.sprite.destroy() }); b.ghost.destroy(); b.ring.destroy();
    if (b === this.tc) this.tc = null;
    this.rebuildBlocked(); this.rebuildMinimapBase();
    if (b === this.etc) this.endGame(true); else if (!this.tc) this.endGame(false);
  }
  endGame(win) {
    if (this.over) return; this.over = true; this.sfx.play(win ? 'win' : 'lose');
    setTimeout(() => { const el = document.getElementById('end'); el.className = win ? 'win' : 'lose'; el.querySelector('h1').textContent = win ? 'VÍTĚZSTVÍ' : 'PORÁŽKA'; el.querySelector('p').textContent = win ? 'Nepřátelská radnice padla. Dobře odvedeno, veliteli!' : 'Vaše radnice byla zničena.'; el.style.display = 'flex'; }, 1200);
  }
  updateArrows(dt) {
    const g = this.arrG; g.clear();
    this.arrows = this.arrows.filter(a => {
      const t = a.target; if (t.dead) return false;
      a.t += dt / a.dur; if (a.t >= 1) { this.hurt(t, a.dmg, a.att, true); return false; }
      const ty = t.def ? t.y - 16 : t.y - 26, f = k => { k = Math.max(0, k); return { x: lerp(a.x0, t.x, k), y: lerp(a.y0, ty, k) - Math.sin(Math.PI * k) * 26 }; };
      const p1 = f(a.t), p0 = f(a.t - .07);
      if (a.att.team === 0 || this.visAt(p1.x, p1.y)) { g.lineStyle(2.2, 0x20150a, 1); g.lineBetween(p0.x, p0.y, p1.x, p1.y); g.lineStyle(1, 0xf0e4c4, .9); g.lineBetween(p0.x, p0.y, p1.x, p1.y); }
      return true;
    });
  }
  drawBars() {
    const g = this.hpG, dt = this.dt; g.clear();
    const bar = (x, y, w, f, col) => { g.fillStyle(0x0c0a08, .85); g.fillRect(x - w / 2 - 1, y - 1, w + 2, 5); g.fillStyle(col, 1); g.fillRect(x - w / 2, y, w * clamp(f, 0, 1), 3); };
    const colF = (f, en) => en ? 0xd44a4a : f > .5 ? 0x58dc62 : f > .25 ? 0xe6c040 : 0xe05040;
    for (const u of this.units) {
      if (u.dead || (!u.sel && u.hp >= u.maxhp)) continue; if (u.team === 1 && !this.visAt(u.x, u.y)) continue;
      bar(u.x, u.y - TYPES[u.type].h - 8, 26, u.hp / u.maxhp, colF(u.hp / u.maxhp, u.team === 1));
    }
    for (const b of this.buildings) {
      const v = b.team === 0 || this.expAt(b.x, b.y); b.sprite.setVisible(v); b.ghost.setVisible(v && !b.done);
      if (b.flash > 0) { b.flash -= dt; b.sprite.setTint(0xffb0a0); } else b.sprite.clearTint();
      if (v && (b.sel || b.hp < b.maxhp)) bar(b.x, b.y - b.def.vol - 8, 34 + b.half * 20, b.hp / b.maxhp, colF(b.hp / b.maxhp, b.team === 1));
    }
  }
  enemyAt(wx, wy) {
    for (const u of this.units) if (!u.dead && u.team === 1 && this.visAt(u.x, u.y) && Math.abs(wx - u.x) < 16 && wy > u.y - TYPES[u.type].h && wy < u.y + 8) return u;
    const b = this.buildingAt(wx, wy, 1); return b && this.expAt(b.x, b.y) ? b : null;
  }

  /* ---------------- nepřítel (AI) ---------------- */
  aiGoal(u) {
    let best = null, bd = 1e9;
    for (const b of this.buildings) if (b.team === 0 && !b.dead) { const d = flatDist(u.x, u.y, b.x, b.y); if (d < bd) { bd = d; best = b; } }
    if (!best) for (const o of this.units) if (o.team === 0 && !o.dead) { const d = flatDist(u.x, u.y, o.x, o.y); if (d < bd) { bd = d; best = o; } }
    return best;
  }
  updateAI(dt) {
    const ai = this.ai; ai.t += dt;
    for (const b of this.buildings) if (b.team === 1 && !b.done) { b.progress = Math.min(1, b.progress + dt / b.def.build); this.setBuildProgress(b); if (b.progress >= 1) this.onBuilt(b, false); }
    ai.tick -= dt; if (ai.tick > 0) return; ai.tick = 1;
    ai.pts += (2.6 + Math.min(2, ai.t / 240)) * ai.inc;
    const mil = this.units.filter(u => u.team === 1 && !u.dead), bars = this.buildings.filter(b => b.team === 1 && b.kind === 'barracks' && b.done);
    if (!ai.built2 && ai.t > 100 && ai.pts >= 120) { if (this.canPlace('barracks', ai.s2[0], ai.s2[1], true)) { ai.pts -= 120; this.addBuilding('barracks', ai.s2[0], ai.s2[1], false, 1); } ai.built2 = true; }
    const queued = bars.reduce((s, b) => s + b.queue.length, 0);
    if (mil.length + queued < ai.maxArmy) for (const b of bars) if (b.queue.length < 2) {
      const nk = mil.filter(u => u.type === 'knight').length, na = mil.filter(u => u.type === 'archer').length;
      const type = na < nk ? 'archer' : 'knight', cost = type === 'archer' ? 60 : 90;
      if (ai.pts >= cost) { ai.pts -= cost; b.queue.push(type); }
    }
    const threat = this.units.find(u => u.team === 0 && !u.dead && (flatDist(u.x, u.y, this.etc.x, this.etc.y) < 380 || bars.some(b => flatDist(u.x, u.y, b.x, b.y) < 300)));
    const free = mil.filter(u => !u.wave);
    if (ai.t > ai.grace && free.length >= ai.waveSize) { for (const u of free) { u.wave = true; u.amove = null; u.path = []; u.target = null; } ai.wave++; ai.waveSize = Math.min(22, ai.waveSize + 2); }
    for (const u of mil) {
      if (u.wave) { if (!u.target && !u.path.length && !u.amove) { const g = this.aiGoal(u); if (g) u.amove = { x: g.x, y: g.y }; else u.wave = false; } }
      else if (flatDist(u.x, u.y, this.etc.x, this.etc.y) > 520) { u.target = null; u.forced = false; u.path = []; u.amove = { x: ai.rally.x, y: ai.rally.y }; }
      else if (threat) { if (!u.amove || flatDist(u.amove.x, u.amove.y, threat.x, threat.y) > 200) u.amove = { x: threat.x, y: threat.y }; }
      else if (!u.target && !u.path.length && !u.amove && flatDist(u.x, u.y, ai.rally.x, ai.rally.y) > 110) u.amove = { x: ai.rally.x, y: ai.rally.y };
    }
  }

  /* ---------------- aktualizace ---------------- */
  update(time, delta) {
    if (!this.started || this.paused) { this.dt = 0; return; }
    const dt = Math.min(delta, 100) / 1000, cam = this.cameras.main, K = this.keys; this.dt = dt;
    const ps = 560 / this.zoom * dt; let ex = 0, ey = 0;
    const ptr = this.input.activePointer, E = 10 * DPR;
    if (this.mouseIn && document.hasFocus() && ptr.x >= 0 && !this.sel) { if (ptr.x < E) ex = -1; else if (ptr.x > cam.width - E) ex = 1; if (ptr.y < E) ey = -1; else if (ptr.y > cam.height - E) ey = 1; }
    if (K.A.isDown || K.LEFT.isDown) ex = -1; if (K.D.isDown || K.RIGHT.isDown) ex = 1; if (K.W.isDown || K.UP.isDown) ey = -1; if (K.S.isDown || K.DOWN.isDown) ey = 1;
    cam.scrollX += ex * ps; cam.scrollY += ey * ps;
    const ctr = cam.midPoint, c0 = iso(N / 2, N / 2);
    cam.centerOn(clamp(ctr.x, c0.x - N * 32, c0.x + N * 32), clamp(ctr.y, c0.y - N * 16, c0.y + N * 16));

    this.updateTraining(dt); if (!this.over && !this.mp) this.updateAI(dt);
    for (const u of this.units.slice()) this.updateUnit(u, dt);
    this.updateArrows(dt); if (this.reap) { this.units = this.units.filter(u => !u.dead); this.reap = false; }
    this.separate();
    for (const u of this.units) this.render(u);
    this.drawBuildingRings(); this.drawBars(); this.updatePlace();

    this.fogT = (this.fogT || 0) + dt; if (this.fogT > .12) { this.fogT = 0; this.updateFog(); this.drawMinimap(); this.refreshUI(); }
    const pg = this.pingG; pg.clear();
    for (const p of this.pings) p.t += dt;
    this.pings = this.pings.filter(p => p.t < .9);
    for (const p of this.pings) { const q = p.t / .9, r = 5 + q * 18; pg.lineStyle(2, 0x9bff9b, 1 - q); pg.strokeEllipse(p.x, p.y, r * 2, r); pg.lineStyle(1.4, 0xffffff, (1 - q) * .8); pg.strokeEllipse(p.x, p.y, 8 * (1 - q) + 3, 4 * (1 - q) + 1.5); }
  }
  drawBuildingRings() {
    for (const t of this.buildings) {
      const g = t.ring; g.clear(); if (!t.sel) continue; g.setDepth(t.y + t.half * 32 + .1);
      const e = 12, hw = t.half * 64, hh = t.half * 32, pts = [[0, -hh - e / 2], [hw + e, 0], [0, hh + e / 2], [-hw - e, 0]].map(q => new Phaser.Math.Vector2(t.x + q[0], t.y + q[1]));
      g.lineStyle(5, 0x39ff5a, .14); g.strokePoints(pts, true); g.lineStyle(1.8, 0x7dff8a, .95); g.strokePoints(pts, true);
      if (t.rally) { const rx = t.rally.node ? t.rally.node.x : t.rally.x, ry = t.rally.node ? t.rally.node.y : t.rally.y; g.lineStyle(1.4, 0xffe08a, .8); g.lineBetween(t.x, t.y + hh * .6, rx, ry); g.strokeEllipse(rx, ry, 18, 9); }
    }
  }

  updateUnit(u, dt) {
    if (u.dead) return;
    let moving = false; const T = TYPES[u.type];
    if (u.state === 'attack') {
      u.animT += dt; const S = STATS[u.type], n = u.sh.counts.attack;
      if (!u.hit && u.animT * ATT_FPS >= S.hitAt * n) { u.hit = true; this.strike(u); }
      if (u.animT * ATT_FPS >= n) { u.state = 'idle'; u.animT = 0; }
    } else {
      if (u.type !== 'villager' && !this.over) this.combat(u, dt);
      if (u.job) this.updateJob(u, dt);
      if (u.state !== 'work' && u.path.length) {
        const t = u.path[0], a = t.x - u.x, b = (t.y - u.y) * 2, dist = Math.hypot(a, b);
        if (dist < 3 + (u.path.length === 1 ? 1 : 5)) u.path.shift();
        else {
          const want = Math.atan2(b, a); let diff = want - u.ang; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          const step = 9 * dt; u.ang += Math.abs(diff) < step ? diff : Math.sign(diff) * step;
          if (Math.abs(diff) < .95) {
            u.vel = Math.min(1, u.vel + dt * 4.2);
            const last = u.path.length === 1, v = T.speed * (u.team === 0 && this.civ ? this.civ.speed : 1) * u.vel * (last ? Math.min(1, .3 + dist / 50) : 1), mv = Math.min(dist, v * dt);
            u.x += a / dist * mv; u.y += b / dist * mv / 2; moving = true;
          } else u.vel = 0;
        }
      }
    }
    if (!moving) u.vel = Math.max(0, u.vel - dt * 8);
    u.moving = moving;
  }
  separate() {
    const U = this.units, R = 20;
    for (let i = 0; i < U.length; i++) for (let j = i + 1; j < U.length; j++) {
      const a = U[i], b = U[j], dx = b.x - a.x, dy = (b.y - a.y) * 2, d = Math.hypot(dx, dy);
      if (d < R && d > .01) {
        const push = (R - d) / 2 * .5, nx = dx / d, ny = dy / d;
        const wa = a.state === 'work' ? 0 : (a.moving && !b.moving ? .3 : 1), wb = b.state === 'work' ? 0 : (b.moving && !a.moving ? .3 : 1);
        this.tryShift(a, -nx * push * wa, -ny * push * wa / 2); this.tryShift(b, nx * push * wb, ny * push * wb / 2);
      }
    }
    for (const u of U) { const q = unIso(u.x, u.y); if (q.i < .8 || q.j < .8 || q.i > N - .8 || q.j > N - .8) { const p = iso(clamp(q.i, .8, N - .8), clamp(q.j, .8, N - .8)); u.x = p.x; u.y = p.y; } }
  }
  tryShift(u, dx, dy) { const c = worldCell(u.x + dx, u.y + dy); if (inGrid(c.a, c.b) && this.blocked[c.b * G + c.a]) return; u.x += dx; u.y += dy; }

  render(u) {
    if (u.dead) return;
    const isV = u.type === 'villager'; let want;
    if (isV) want = u.state === 'work' ? u.workAnim : (u.moving ? (u.carry > 0 ? 'walkc' : 'walk') : 'idle');
    else want = u.state === 'attack' ? 'attack' : (u.moving ? 'walk' : 'idle');
    if (want === 'chop' || want === 'farm') u.animT = u.chopT;
    else if (want !== 'attack') { if (u.curAnim !== want) u.animT = 0; u.animT += this.dt; }
    u.curAnim = want;
    const n = u.sh.counts[want], fps = want === 'walk' || want === 'walkc' ? WALK_FPS : want === 'idle' ? IDLE_FPS : (want === 'chop' || want === 'farm') ? CHOP_FPS : ATT_FPS;
    const fr = want === 'attack' ? Math.min(n - 1, Math.floor(u.animT * fps)) : Math.floor(u.animT * fps) % n;
    const dir = ((Math.round(u.ang / (Math.PI / 4)) % 8) + 8) % 8;
    u.sprite.setTexture(u.pref + want, `${dir}_${fr}`).setPosition(u.x, u.y).setDepth(u.y);
    u.shadow.setPosition(u.x + 5, u.y + 1).setDepth(u.y - .5);
    const vs = u.team === 0 || this.visAt(u.x, u.y); u.sprite.setVisible(vs); u.shadow.setVisible(vs);
    if (u.flash > 0) { u.flash -= this.dt; u.sprite.setTint(0xff8a8a); } else u.sprite.clearTint();
    const g = u.ring; g.clear();
    if (u.sel) {
      g.setDepth(u.y - .3);
      g.lineStyle(4, 0x39ff5a, .16); g.strokeEllipse(u.x, u.y, 46, 23);
      g.lineStyle(1.6, 0x7dff8a, .95); g.strokeEllipse(u.x, u.y, 42, 21);
      g.lineStyle(1, 0x1d6a2b, .7); g.strokeEllipse(u.x, u.y, 38, 19);
    }
  }
}

export { TAU, clamp, lerp, smooth, mulberry32, fbm, N, iso, unIso, pathJ, dirtAt, TYPES, UDEF, STATS, BDEF, BHP, TECHS, AGES, DIFF, ICON, costStr, G, cellWorld, worldCell, inGrid, flatDist, TILE_FLAT, Sfx, ATT_FPS, CHOP_FPS, rectTileDist, findPath };
