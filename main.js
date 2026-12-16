/* Království 3D – vykreslování (Three.js) nad herní logikou z core.js */
import { Net } from './net.js';
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Core, UDEF, TECHS, costStr, N, iso, unIso, clamp, lerp, mulberry32, pathJ, dirtAt, fbm, TYPES, BDEF, BHP, STATS, G, cellWorld, worldCell, flatDist, ATT_FPS, CHOP_FPS, Sfx } from './core.js';
import { TS, MAPM, heightAt, fogU, fogify, std, M, createTerrain, treeGeos, makeRock, rockGeo, makeOre, makeBerry, makeBush, grassTexture, makeBuilding, createRig, poseRig, setAniso, teamColor, setCiv, drawEmblem, CIVCOL } from './assets3d.js';

const CIVS = {
  kingdom: { name: 'Království Aldorn', tag: 'Stavitelé a obránci', gather: 1.15, trainMul: 1, speed: 1, bhp: 1.45, knightHp: 1.2, archerAge: 2, noFarm: false, plunder: null, house: 7, tc: 20, tech: .8, atk: 0,
    start: { wood: 150, stone: 100 }, units: [], cost: {}, pts: ['+15 % těžby, levnější vylepšení', 'Pevné budovy (+45 % HP), domy po 7', 'Těžcí rytíři (+20 % HP)'], style: 'Pomalu rosteš, ale jsi těžko zničitelný.' },
  horde: { name: 'Horda Karakorum', tag: 'Nájezdníci', gather: 1, trainMul: 1.6, speed: 1.25, bhp: .7, knightHp: 1, archerAge: 1, noFarm: true, plunder: { unit: { food: 25, gold: 10 }, building: { food: 150, wood: 100, gold: 60 } }, house: 5, tc: 12, tech: .7, atk: 2,
    start: { food: 150 }, units: ['archer', 'archer', 'knight'], cost: { villager: { food: 40 }, knight: { food: 45, gold: 50 }, archer: { food: 20, wood: 30 } }, pts: ['Bez políček – jídlo z plenění', 'Rychlé a levné jednotky, výcvik o 60 % rychlejší', 'Lučištníci hned, křehké budovy'], style: 'Útoč brzy a často.' },
  vikings: { name: 'Vikingové z Norska', tag: 'Dobyvatelé', gather: 1, trainMul: 1.15, speed: 1.1, bhp: .9, knightHp: 1.35, archerAge: 2, noFarm: false, plunder: { unit: { food: 12, gold: 8 }, building: { food: 100, wood: 80, gold: 40 } }, house: 5, tc: 15, tech: .9, atk: 2,
    start: { wood: 100, gold: 40 }, units: ['knight'], cost: { knight: { food: 55, gold: 60 } }, pts: ['Berserkři: rytíři +35 % HP, +2 útok', 'Drobné plenění po každém zabití', 'Rychlejší pohyb (+10 %)'], style: 'Silný tlak a boj zblízka, průměrná ekonomika.' },
  scots: { name: 'Skotské klany', tag: 'Horalé', gather: 1, trainMul: 1.2, speed: 1.1, bhp: 1, knightHp: 1.05, archerAge: 1, noFarm: false, plunder: null, house: 6, tc: 15, tech: .85, atk: 1,
    start: { wood: 140 }, units: ['archer', 'archer'], cost: { archer: { food: 25, wood: 35 }, knight: { food: 55, gold: 60 } }, pts: ['Lučištníci hned a levnější', '+25 % dřeva z lesů', 'Rychlý výcvik a pohyb'], style: 'Mobilní střelci a partyzánský boj.' },
  byzantines: { name: 'Byzantská říše', tag: 'Technologové', gather: 1.05, trainMul: .9, speed: .95, bhp: 1.7, knightHp: 1.1, archerAge: 2, noFarm: false, plunder: null, house: 8, tc: 22, tech: .6, atk: 0,
    start: { stone: 150, gold: 60 }, units: [], cost: {}, pts: ['Nejlevnější vylepšení (−40 %)', 'Nejpevnější budovy (+70 % HP)', 'Domy po 8, velká populace'], style: 'Pozdní síla, trpělivá obrana a technologie.' }
};
const Q = new URLSearchParams(location.search), LOW = Q.get('q') === 'low';
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const toTile = (x, y) => unIso(x, y);                                   // logická px -> dlaždice
const toW = (x, y) => { const q = unIso(x, y); return { X: q.i * TS, Z: q.j * TS, Y: heightAt(q.i, q.j) }; };
const fromTile = (i, j) => iso(i, j);

class Game3D extends Core {
  constructor() {
    super();
    const el = document.getElementById('game');
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LOW ? 1 : 1.5));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace; this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = .96;
    this.renderer.shadowMap.enabled = !LOW; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.localClippingEnabled = true;
    this.renderer.domElement.style.filter = 'saturate(1.3) contrast(1.14) brightness(1.0)'; el.appendChild(this.renderer.domElement); setAniso(Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, .5, 4000);
    this.ov = document.createElement('canvas'); this.ov.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:3'; document.body.appendChild(this.ov);
    this.cam = { x: 0, z: 0, yaw: 0, dist: 44, pitch: .92 };
    this.setupPost();
    window.addEventListener('resize', () => { this.renderer.setSize(innerWidth, innerHeight); if (this.composer) this.composer.setSize(innerWidth, innerHeight); this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); });
  }

  /* ---------- post-processing: GTAO (stíny v koutech), jemný bloom, tone mapping ---------- */
  setupPost() {
    if (LOW || Q.get('post') !== '1') return;
    const w = innerWidth, h = innerHeight, c = new EffectComposer(this.renderer); c.addPass(new RenderPass(this.scene, this.camera));
    const ao = new GTAOPass(this.scene, this.camera, w, h); ao.blendIntensity = .7; ao.updateGtaoMaterial({ radius: .6, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 12, distanceFallOff: 1 }); c.addPass(ao);
    c.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), .16, .6, .94)); c.addPass(new OutputPass()); this.composer = c; this.ao = ao;
  }
  /* ---------- svět ---------- */
  setupEnvironment() {
    const scene = this.scene, sky = new Sky(); sky.scale.setScalar(2500); scene.add(sky);
    const u = sky.material.uniforms; u.turbidity.value = 6; u.rayleigh.value = 1.2; u.mieCoefficient.value = .004; u.mieDirectionalG.value = .82;
    const el = THREE.MathUtils.degToRad(42), az = THREE.MathUtils.degToRad(215), sunDir = V3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)); u.sunPosition.value.copy(sunDir);
    const pm = new THREE.PMREMGenerator(this.renderer), tmp = new THREE.Scene(); const s2 = new Sky(); s2.scale.setScalar(2500); Object.keys(u).forEach(k => { s2.material.uniforms[k].value = u[k].value.clone ? u[k].value.clone() : u[k].value; }); tmp.add(s2);
    scene.environment = pm.fromScene(tmp, 0, .1, 3000).texture; scene.environmentIntensity = .8;
    scene.fog = new THREE.FogExp2(0xb4d2e4, .0030);
    const sun = new THREE.DirectionalLight(0xffe2b0, 2.9); sun.position.copy(sunDir).multiplyScalar(160).add(V3(MAPM / 2, 0, MAPM / 2)); sun.target.position.set(MAPM / 2, 0, MAPM / 2);
    sun.castShadow = !LOW; sun.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048); const sc = sun.shadow.camera; sc.left = -85; sc.right = 85; sc.top = 85; sc.bottom = -85; sc.near = 10; sc.far = 420; sun.shadow.bias = -.0006; sun.shadow.normalBias = .5;
    scene.add(sun, sun.target); this.sunDir = sunDir.clone(); scene.add(new THREE.HemisphereLight(0xdcecff, 0xa8955c, 1.7)); this.sun = sun;
    const fogTex = document.createElement('canvas'); fogTex.width = fogTex.height = N * 8; this.fogCv = fogTex; this.fogA = document.createElement('canvas'); this.fogA.width = this.fogA.height = N * 8;
    this.fogTex = new THREE.CanvasTexture(fogTex); this.fogTex.flipY = false; this.fogTex.colorSpace = THREE.NoColorSpace; this.fogTex.minFilter = this.fogTex.magFilter = THREE.LinearFilter; fogU.tFog.value = this.fogTex;
  }
  groundMesh(g, i, j, yOff = 0) { g.position.set(i * TS, heightAt(i, j) + yOff, j * TS); return g; }

  create() {
    this.uTime = { value: 0 }; { const prev = M.leaf.onBeforeCompile, ut = this.uTime; M.leaf.onBeforeCompile = (sh, r) => { sh.uniforms.uTime = ut; prev(sh, r); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\n float sw = smoothstep(1.5, 8.0, position.y); transformed.x += sin(uTime * 1.3 + position.x * .9 + position.y * .4) * .07 * sw; transformed.z += cos(uTime * 1.1 + position.z * .9) * .05 * sw;'); }; }
    this.setupEnvironment();
    this.sfx = new Sfx(); this.age = 1; this.techs = new Set(); this.mods = { gather: { wood: 1, food: 1, gold: 1, stone: 1 }, atk: 0, arm: 0, parm: 0 }; this.started = false; this.paused = false;
    this.res = { food: 200, wood: 200, gold: 100, stone: 200 };
    this.obst = []; this.mmDots = []; this.nodes = []; this.buildings = []; this.units = []; this.pings = []; this.arrows = []; this.fx = []; this.parts = []; this.floats = []; this.exp = new Uint8Array(N * N); this.vis = new Uint8Array(N * N);
    this.scene.add(createTerrain());
    this.ringGeo = new THREE.RingGeometry(.52, .66, 40); this.ringGeo.rotateX(-Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0x5dff7a, transparent: true, opacity: .9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.pingMat = new THREE.MeshBasicMaterial({ color: 0x9bff9b, transparent: true, opacity: 1, depthWrite: false });
    this.glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 30); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();

    /* geometrie stromů (sdílené) */
    this.treeSets = []; for (const [kind, seed] of [[0, 11], [0, 23], [0, 37], [1, 51], [1, 63]]) this.treeSets.push(treeGeos(kind, seed));
    this.leafMat = M.leaf;
    const rnd = mulberry32(4242), A = Math.min(4, (N / 28) ** 2), AR = Math.min(3, A), AB = Math.min(2.5, A);
    const ci = 6.5, cj = Math.round(pathJ(6) - 3.8) + .5, spawnT = { i: ci + 3.4, j: cj + 3.4 }; this.spawn = iso(spawnT.i, spawnT.j);
    const placed = [[ci, cj, 3.8]];
    const ok = (i, j, minD) => { if (i < 1.4 || j < 1.4 || i > N - 1.4 || j > N - 1.4) return false; if (Math.hypot(i - spawnT.i, j - spawnT.j) < 3.2) return false; for (const q of placed) if (Math.hypot(i - q[0], j - q[1]) < Math.max(minD, q[2])) return false; return true; };
    this.tc = this.addBuilding('tc', ci, cj, true);
    const eci = N - ci, ecj = clamp(N - cj, 6.5, N - 5.5), ebi = eci, ebj = ecj - 4;
    placed.push([eci, ecj, 4.8], [ebi, ebj, 3.6], [eci, ecj + 4, 3.6]);
    this.etc = this.addBuilding('tc', eci, ecj, true, 1); this.addBuilding('barracks', ebi, ebj, true, 1);

    const addNode = (kind, i, j, o = {}) => {
      placed.push([i, j, o.gap || 1.5]); const p = iso(i, j); let n, g;
      if (kind === 'wood') {
        const k = rnd() < .3 ? 3 + ((rnd() * 2) | 0) : (rnd() * 3) | 0, set = this.treeSets[k], sc = .62 + rnd() * .3; g = new THREE.Group();
        const tr = new THREE.Mesh(set.trunk, M.bark), lf = new THREE.Mesh(set.leaves, M.leaf); tr.castShadow = lf.castShadow = true; tr.receiveShadow = lf.receiveShadow = true; g.add(tr, lf); g.scale.setScalar(sc); g.rotation.y = rnd() * 6.28;
        n = { kind: 'wood', x: p.x, y: p.y, r: 8, amount: 100, anim: 'chop', pick: { cy: 4.2 * sc, r: 2.3 * sc }, dotC: '#1f4a24', dotR: 2, fall: true };
      } else if (kind === 'berry') { g = makeBerry(700 + ((rnd() * 99) | 0)); g.scale.setScalar(1.15); g.rotation.y = rnd() * 6; n = { kind: 'food', x: p.x, y: p.y, r: 10, amount: 100, anim: 'farm', pick: { cy: .7, r: 1.2 }, dotC: '#c0304c', dotR: 1.8 }; }
      else { g = makeOre(kind, 800 + ((rnd() * 99) | 0)); g.rotation.y = rnd() * 6; n = { kind, x: p.x, y: p.y, r: 17, amount: 400, anim: 'chop', pick: { cy: .9, r: 2.2 }, dotC: kind === 'gold' ? '#f0c030' : '#a8b6c8', dotR: 2.4 }; }
      this.groundMesh(g, i, j, kind === 'wood' ? -.12 : 0); this.scene.add(g); n.g = g; n.hit = { dy: -30 }; n.pos = V3(i * TS, heightAt(i, j), j * TS);
      n.ob = { x: p.x, y: p.y, r: n.r }; n.dot = { x: p.x, y: p.y, c: n.dotC, r: n.dotR }; n.max = n.amount; this.obst.push(n.ob); this.mmDots.push(n.dot); this.nodes.push(n); return n;
    };
    const cluster = (kind, ti, tj, count, spread, gap) => { let c = 0; for (let n = 0; n < 300 && c < count; n++) { const i = ti + (rnd() - .5) * spread, j = tj + (rnd() - .5) * spread; if (ok(i, j, gap) && dirtAt(i, j).d > 1.6) { addNode(kind, i, j, { gap }); c++; } } };
    cluster('berry', ci - 3.6, cj + 1.0, 6, 3.4, 1.0); cluster('gold', ci + 5.2, cj - 3.2, 1, 1, 2.2); cluster('stone', ci - 1.2, cj + 6.0, 1, 1, 2.2);
    /* volná místa pro další hráče (6 základen: 2 na cestě + 4 v rozích) */
    this.sites = [[N * .3, 13], [N * .7, 13], [N * .3, N - 13], [N * .7, N - 13]];
    for (const [si, sj] of this.sites) { const sg = sj < N / 2 ? 1 : -1; placed.push([si, sj, 6]); const p0 = iso(si, sj); this.mmDots.push({ x: p0.x, y: p0.y, c: '#ffd24a', r: 3.2 });
      cluster('berry', si - 4, sj + 3 * sg, 5, 3.2, 1.0); cluster('gold', si + 5, sj - 2 * sg, 1, 1, 2.2); cluster('gold', si + 6.5, sj + 1 * sg, 1, 1, 2.2); cluster('stone', si + 1, sj + 5 * sg, 1, 1, 2.2); cluster('stone', si - 5, sj - 2 * sg, 1, 1, 2.2); }
    for (let n = 0; n < 200 && this.nodes.filter(x => x.kind === 'wood').length < 9; n++) { const i = ci + 1.5 + (rnd() - .5) * 5.5, j = cj - 5.2 + (rnd() - .5) * 3; if (ok(i, j, 1.5) && dirtAt(i, j).d > 2.6) addNode('wood', i, j); }
    { const cnt = () => this.nodes.filter(x => x.kind === 'wood').length, centers = [];
      for (let n = 0; n < 9000 && centers.length < Math.round(8 * A + 4); n++) { const i = 2 + rnd() * (N - 4), j = 2 + rnd() * (N - 4); if (dirtAt(i, j).d < 3.2 || !ok(i, j, 2.4) || centers.some(c => Math.hypot(c[0] - i, c[1] - j) < 6.5)) continue; centers.push([i, j]); }
      for (const [ci2, cj2] of centers) { const want = 6 + ((rnd() * 4) | 0); let c = 0; for (let n = 0; n < 80 && c < want && cnt() < Math.round(62 * A); n++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 2.6, i = ci2 + Math.cos(a) * r, j = cj2 + Math.sin(a) * r; if (dirtAt(i, j).d < 2.4 || !ok(i, j, 1.0)) continue; addNode('wood', i, j, { gap: 1.0 }); c++; } } }
    const F = N / 28; cluster('berry', 20 * F, 20 * F, 5, 4, 1.0); cluster('gold', 21 * F, 8 * F, 1, 1, 2.2); cluster('gold', 7 * F, 24 * F, 1, 1, 2.2); cluster('stone', 22 * F, 22 * F, 1, 1, 2.2); cluster('stone', 13 * F, 3.5 * F, 1, 1, 2.2);
    cluster('berry', 12 * F, 8 * F, 4, 3, 1.0); cluster('berry', 30 * F, 24 * F, 4, 3, 1.0); cluster('gold', 14 * F, 20 * F, 1, 1, 2.2); cluster('stone', 8 * F, 12 * F, 1, 1, 2.2); cluster('gold', 27 * F, 16 * F, 1, 1, 2.2);
    for (let q = 0; q < Math.round(10 * AR); q++) { const i = 6 + rnd() * (N - 12), j = 6 + rnd() * (N - 12), t = ['gold', 'stone', 'berry', 'berry'][q % 4]; if (ok(i, j, 2.2)) cluster(t, i, j, t === 'berry' ? 4 : 1, t === 'berry' ? 3 : 1, t === 'berry' ? 1 : 2.2); }
    const rockSizes = [14, 20, 28];
    for (let n = 0; n < 4000 && placed.length < Math.round(118 * AR); n++) {
      const i = rnd() * N, j = rnd() * N; if (!ok(i, j, 1.9)) continue; const k = (rnd() * 3) | 0; placed.push([i, j, 1.9]);
      const rm = rockSizes[k] * .55 / 45.25 * TS * 1.3, g = makeRock(500 + ((rnd() * 99) | 0) + k, rm); g.rotation.y = rnd() * 6; this.groundMesh(g, i, j, -rm * .1); this.scene.add(g);
      const p = iso(i, j); this.obst.push({ x: p.x, y: p.y, r: rockSizes[k] * .55 }); this.mmDots.push({ x: p.x, y: p.y, c: '#6a6660', r: 1.6 });
    }
    for (let n = 0; n < 5000 && placed.length < Math.round(150 * AR + 60 * AB); n++) { const i = rnd() * N, j = rnd() * N; if (dirtAt(i, j).d < 1.7 || !ok(i, j, 1.1)) continue; placed.push([i, j, 1.1]); const g = makeBush(300 + ((rnd() * 20) | 0)); g.scale.setScalar(.9 + rnd() * .5); g.rotation.y = rnd() * 6; this.groundMesh(g, i, j); this.scene.add(g); }
    this.decor(rnd);
    this.rebuildBlocked();
    this.hpFx = [];

    { const rp = iso(eci - 4.5, ecj), rw = worldCell(rp.x, rp.y), rc = this.freeCellNear(rw.a, rw.b), rq = cellWorld(rc.a, rc.b);
      this.ai = { pts: 110, t: 0, tick: 1, wave: 0, waveSize: 6, grace: 150, built2: false, inc: 1, maxArmy: 40, s2: [eci, ecj + 4], rally: { x: rq.x, y: rq.y } }; }
    const offs = []; for (let ix = -2; ix <= 2; ix++) for (let iy = -2; iy <= 2; iy++) offs.push([ix * 36, iy * 36]); offs.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    ['villager', 'villager', 'villager', 'villager', 'knight', 'knight'].forEach((t, n) => { const w = worldCell(this.spawn.x + offs[n][0], this.spawn.y + offs[n][1] / 2), c = this.freeCellNear(w.a, w.b), p = cellWorld(c.a, c.b); this.addUnit(t, p.x, p.y); });
    ['knight', 'knight', 'archer'].forEach((t, n) => { const w = worldCell(this.ai.rally.x + (n - 1) * 34, this.ai.rally.y + (n % 2) * 18), c = this.freeCellNear(w.a, w.b), p = cellWorld(c.a, c.b); this.addUnit(t, p.x, p.y, 1); });

    const mid = V3((ci + 1.6) * TS, 0, (cj + 1.8) * TS); this.cam.x = mid.x; this.cam.z = mid.z;
    this.placeRing = null; this.place = null; this._pk = null; this.mouse = { x: innerWidth / 2, y: innerHeight / 2, in: false };
    this.keys = {}; this.initFog(); this.initMinimap(); this.initInput(); this.initUI(); this.updateFog(true); this.drawMinimap(); this.refreshUI();
    document.getElementById('load').style.display = 'none'; document.getElementById('menu').style.display = 'flex';
    window.__scene = this; this.buildMenu(); this.loadProps();
  }

  /* okolní les, tráva (instancované) */
  decor(rnd) {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), B = 24;
    const per = this.treeSets.map(() => []);
    let tries = 0; while (per.reduce((a, b) => a + b.length, 0) < (LOW ? 120 : 700) && tries++ < 20000) {
      const i = -B + rnd() * (N + B * 2), j = -B + rnd() * (N + B * 2); const inside = i > -1 && j > -1 && i < N + 1 && j < N + 1; if (inside) continue;
      const edge = Math.min(Math.abs(i - N / 2), Math.abs(j - N / 2)) - N / 2; if (rnd() > Math.exp(-Math.max(0, (Math.max(Math.abs(i - N / 2), Math.abs(j - N / 2)) - N / 2) - 6) / 9) && edge > 0) continue;
      per[rnd() < .12 ? (rnd() * 3) | 0 : 3 + ((rnd() * 2) | 0)].push([i, j, .9 + rnd() * .6, rnd() * 6.28]);
    }
    per.forEach((list, k) => {
      if (!list.length) return; const set = this.treeSets[k], tm = new THREE.InstancedMesh(set.trunk, M.bark, list.length), lm = new THREE.InstancedMesh(set.leaves, M.leaf, list.length);
      list.forEach(([i, j, s, a], n) => { pos.set(i * TS, heightAt(i, j) - .15, j * TS); q.setFromAxisAngle(V3(0, 1, 0), a); sc.setScalar(s * 1.0); m4.compose(pos, q, sc); tm.setMatrixAt(n, m4); lm.setMatrixAt(n, m4); });
      tm.castShadow = lm.castShadow = false; tm.receiveShadow = lm.receiveShadow = true; this.scene.add(tm, lm);
    });
    if (LOW) return;
    const gq = new THREE.PlaneGeometry(1.15, .95); gq.translate(0, .47, 0); const g2 = gq.clone(); g2.rotateY(Math.PI / 2); const gg = mergeGeometries([gq, g2]);
    const gm = std({ map: grassTexture(), alphaTest: .5, side: THREE.DoubleSide, roughness: 1, color: 0xffffff }, 'grass'), cnt = LOW ? 0 : 30000, gi = new THREE.InstancedMesh(gg, gm, cnt); let c = 0; const col = new THREE.Color();
    for (let n = 0; n < 250000 && c < cnt; n++) { const i = -3 + rnd() * (N + 6), j = -3 + rnd() * (N + 6); if (i > 0 && j > 0 && i < N && j < N && dirtAt(i, j).d < 1.9) continue; pos.set(i * TS, heightAt(i, j) - .02, j * TS); q.setFromAxisAngle(V3(0, 1, 0), rnd() * 6.28); sc.set(.34 + rnd() * .3, .3 + rnd() * .34, 1); sc.z = sc.x; m4.compose(pos, q, sc); gi.setMatrixAt(c, m4); col.setHSL(.2 + rnd() * .05, .26 + rnd() * .12, .24 + rnd() * .1); gi.setColorAt(c++, col); }
    gi.count = c; gi.receiveShadow = true; this.scene.add(gi);
  }

  /* ---------- civilizace ---------- */
  applyCiv(id) {
    const SP = {
      kingdom: { name: 'Kovárna', icon: '⚒️', cost: { wood: 120, stone: 120 }, desc: '+2 útok vojákům' },
      horde: { name: 'Šamanův totem', icon: '🪶', cost: { wood: 100, gold: 60 }, desc: '+12 % rychlost' },
      vikings: { name: 'Runový kámen', icon: '🪨', cost: { wood: 100, stone: 100 }, desc: '+2 útok, léčí vojáky' },
      scots: { name: 'Kamenný kruh', icon: '⭕', cost: { wood: 60, stone: 150 }, desc: '+10 % těžba (max 3×)' },
      byzantines: { name: 'Katedrála', icon: '⛪', cost: { stone: 200, gold: 100 }, desc: '+10 populace, léčí' }
    };
    const sp = SP[id] || SP.kingdom; this.sp = sp;
    BDEF.special = { name: sp.name, half: 1.5, vol: 110, vision: 6, pop: id === 'byzantines' ? 10 : 0, cost: sp.cost, build: 40 }; BHP.special = 600;
    const UN = { vikings: { villager: 'Thrall', knight: 'Huskarl', archer: 'Lovec' }, scots: { villager: 'Rolník', knight: 'Horal', archer: 'Lučištník klanu' }, byzantines: { villager: 'Rolník', knight: 'Kataftrakt', archer: 'Toxotés' }, horde: { villager: 'Pastevec', knight: 'Nukér', archer: 'Jezdecký lučištník' } }[id] || { villager: 'Vesničan', knight: 'Rytíř', archer: 'Lučištník' };
    for (const k in UN) UDEF[k].name = UN[k];
    const spb = document.querySelector('#cmdBuild button[data-kind="special"]'); if (spb) spb.innerHTML = `<span>${sp.icon} ${sp.name} [8]</span><span>${costStr(sp.cost)}</span>`;
    const C = this.civ = CIVS[id] || CIVS.kingdom; this.civId = CIVS[id] ? id : 'kingdom'; setCiv(this.civId);
    if (!this.orig) this.orig = { u: JSON.parse(JSON.stringify(UDEF)), t: JSON.parse(JSON.stringify(TECHS)), h: BDEF.house.pop, c: BDEF.tc.pop };
    for (const k in UDEF) UDEF[k].cost = { ...this.orig.u[k].cost, ...(C.cost[k] ? (UDEF[k].cost = {}, C.cost[k]) : {}) };
    for (const k in TECHS) { const o = this.orig.t[k]; TECHS[k].time = Math.round(o.time * C.tech); TECHS[k].cost = Object.fromEntries(Object.entries(o.cost).map(([r, v]) => [r, Math.round(v * C.tech / 5) * 5])); }
    BDEF.house.pop = C.house; BDEF.tc.pop = C.tc;
    for (const r in this.res) this.mods.gather[r] = C.gather; if (id === 'scots') this.mods.gather.wood *= 1.25; if (id === 'vikings') this.mods.gather.gold *= 1.15; this.mods.atk = C.atk;
    for (const r in C.start) this.res[r] += C.start[r];
    for (const b of this.buildings) if (b.team === 0) { b.hp = b.maxhp = Math.round(BHP[b.kind] * C.bhp); }
    C.units.forEach((t, n) => { const w = worldCell(this.spawn.x + 60 + n * 30, this.spawn.y + 30), cc = this.freeCellNear(w.a, w.b), p = cellWorld(cc.a, cc.b); this.addUnit(t, p.x, p.y); });
    const fb = document.querySelector('#cmdBuild button[data-kind="farm"]'); if (fb) fb.style.display = C.noFarm ? 'none' : '';
    const tag = document.getElementById('civTag'); if (tag) tag.textContent = C.name;
    const NAMES = { kingdom: { tc: 'Radnice', house: 'Dům', barracks: 'Kasárna' }, horde: { tc: 'Chánova síň', house: 'Jurta', barracks: 'Válečný stan' } }[id] || {};
    for (const k in NAMES) BDEF[k].name = NAMES[k];
    for (const bt of document.querySelectorAll('#cmdBuild button')) { const kk = bt.dataset.kind; if (NAMES[kk]) bt.innerHTML = bt.innerHTML.replace(/Dům|Jurta|Kasárna|Válečný stan/, NAMES[kk]); }
    for (const b of this.buildings) if (b.team === 0) this.reskin(b);
    for (const u of this.units) if (u.team === 0) this.reskinUnit(u);
    this.refreshUI();
  }
  updateTowers(dt) {
    this._wt = (this._wt || 0) - dt; if (this._wt <= 0) { this._wt = .4; this.updateWalls(); }
    for (const b of this.buildings) {
      if (!b.def.tower || !b.done || b.dead || b.team !== 0 || b.puppet) continue; b.cd = (b.cd || 0) - dt; if (b.cd > 0) continue;
      let best = null, bd = 330; for (const u of this.units) { if (u.dead || u.team === 0) continue; const d = flatDist(b.x, b.y, u.x, u.y); if (d < bd) { bd = d; best = u; } }
      if (!best) { b.cd = .25; continue; } b.cd = 2.0; this.arrows.push({ x0: b.x, y0: b.y - 110, t: 0, dur: Math.max(.3, bd / 420), target: best, dmg: 13 + this.mods.atk, att: b }); this.snd('arrow', b.x, b.y);
    }
  }
  updateWalls() {
    const W = this.buildings.filter(b => b.def.wall && !b.dead); const at = (i, j) => W.some(w => Math.abs(w.ci - i) < .1 && Math.abs(w.cj - j) < .1);
    for (const w of W) { const a = w.group.userData.arms; if (!a) continue; const n = [at(w.ci + 1, w.cj), at(w.ci - 1, w.cj), at(w.ci, w.cj + 1), at(w.ci, w.cj - 1)]; a.forEach((o, k) => o.visible = n[k]); }
  }
  civFx(dt) {
    const sp = this.sp; if (!sp) return; const bs = this.buildings.filter(b => b.team === 0 && b.kind === 'special' && b.done && !b.dead), n = bs.length, id = this.civId, C = this.civ;
    this.mods.atk = C.atk + ((id === 'kingdom' || id === 'vikings') && n ? 2 : 0);
    if (id === 'scots') for (const r in this.mods.gather) this.mods.gather[r] = (r === 'wood' ? C.gather * 1.25 : C.gather) * (1 + .1 * Math.min(3, n));
    if (id === 'horde') this.civ.speed = 1.25 * (n ? 1.12 : 1);
    if ((id === 'vikings' || id === 'byzantines') && n) { this._hl = (this._hl || 0) + dt; if (this._hl > 1000) { this._hl = 0; for (const u of this.units) if (u.team === 0 && !u.dead && u.hp < u.maxhp && bs.some(b => flatDist(u.x, u.y, b.x, b.y) < 420)) u.hp = Math.min(u.maxhp, u.hp + 2); } }
  }
  updateUnit(u, dt) { if (u.puppet) return this.puppetStep(u, dt); super.updateUnit(u, dt); }
  /* ---------- online (P2P) ---------- */
  mpSend(m) { if (this.mp) this.mp.send(m); }
  refl(x, y) { const q = unIso(x, y); return iso(N - q.i, N - q.j); }
  mpTick(delta) {
    this._sn = (this._sn || 0) + delta; if (this._sn < 110) return; this._sn = 0;
    const U = [], B = [];
    for (const u of this.units) { if (u.dead || u.team !== 0) continue; if (!u.nid) u.nid = ++this._nid; const st = u.state === 'attack' ? 2 : u.state === 'work' ? 3 : u.moving ? 1 : 0, k = st === 3 ? (u.job && u.job.type === 'build' ? 'build' : u.job && u.job.node ? u.job.node.kind : 'wood') : '';
      U.push([u.nid, u.type, Math.round(u.x), Math.round(u.y), Math.round(u.hp), Math.round(u.maxhp), +u.ang.toFixed(2), st, k]); }
    for (const b of this.buildings) { if (b.dead || b.team !== 0) continue; if (!b.nid) b.nid = ++this._nid; B.push([b.nid, b.kind, b.ci, b.cj, Math.round(b.hp), Math.round(b.maxhp), b.done ? 1 : 0, +b.progress.toFixed(2)]); }
    this.mp.send({ t: 'snap', u: U, b: B });
  }
  mpMsg(m) {
    if (m.t === 'snap') this.mpSnap(m);
    else if (m.t === 'dmg') { const e = (m.k === 'u' ? this.units : this.buildings).find(x => x.team === 0 && x.nid === m.id && !x.dead); if (e) this.hurt(e, m.raw, null, !!m.r); }
  }
  mpSnap(m) {
    if (!this.started || this.over) return; const seenU = new Set(), seenB = new Set(); this.pu = this.pu || new Map(); this.pb = this.pb || new Map();
    for (const [id, type, x, y, hp, mhp, ang, st, k] of m.u) {
      seenU.add(id); const p = this.refl(x, y); let u = this.pu.get(id);
      if (!u) { u = this.addUnit(type, p.x, p.y, 1); u.puppet = true; u.rid = id; this.pu.set(id, u); }
      u.tx = p.x; u.ty = p.y; u.hp = hp; u.maxhp = mhp; u.ang = ang + Math.PI; u.pst = st; u.pk = k;
    }
    for (const [id, u] of this.pu) if (!seenU.has(id)) { this.pu.delete(id); if (!u.dead) this.killUnit(u); }
    for (const [id, kind, ci, cj, hp, mhp, done, prog] of m.b) {
      seenB.add(id); let b = this.pb.get(id);
      if (!b) {
        if (kind === 'tc' && this.etc && !this.etc.rid) b = this.etc; else { b = this.addBuilding(kind, N - ci, N - cj, !!done, 1); }
        b.puppet = true; b.rid = id; this.pb.set(id, b); if (b === this.etc && this.remoteCiv && this.remoteCiv !== 'kingdom') this.reskin(b, this.remoteCiv);
      }
      b.hp = hp; b.maxhp = mhp; if (done && !b.done) this.onBuilt(b, true); b.progress = prog; if (!done) this.setBuildProgress(b);
    }
    for (const [id, b] of this.pb) if (!seenB.has(id)) { this.pb.delete(id); if (!b.dead) this.destroyBuilding(b); }
  }
  puppetStep(u, dt) {
    if (u.dead) return; const dx = u.tx - u.x, dy = u.ty - u.y, d = Math.hypot(dx, dy), k = Math.min(1, dt * 9);
    u.x += dx * k; u.y += dy * k; u.moving = d > 3 && u.pst !== 3; u.state = u.pst === 2 ? 'attack' : u.pst === 3 ? 'work' : 'idle';
    if (u.pst === 2) { u.animT += dt; if (u.animT * 12 >= 6) u.animT = 0; } else u.animT = 0;
    if (u.pst === 3) { u.chopT += dt * 9; u.workAnim = u.pk === 'food' ? 'farm' : 'chop'; u.job = u.pk === 'build' ? { type: 'build' } : { type: 'gather', node: { kind: u.pk || 'wood' } }; } else u.job = null;
    if (u.flash > 0) u.flash -= dt;
  }
  mpBegin() {
    if (this.started) return; this.mpActive = true; this._nid = 0; this.begin('normal');
    for (const b of this.buildings.slice()) if (b.team === 1 && b !== this.etc) { b.dead = true; this.buildings.splice(this.buildings.indexOf(b), 1); this.scene.remove(b.group); if (b.props) b.props.forEach(o => this.scene.remove(o)); b.ring.visible = false; const i = this.obst.indexOf(b.obRect); if (i >= 0) this.obst.splice(i, 1); }
    for (const u of this.units.slice()) if (u.team === 1) { this.scene.remove(u.root); u.dead = true; } this.units = this.units.filter(u => !u.dead); this.rebuildBlocked();
    this.etc.puppet = true; this.flash('Online hra: ' + (CIVS[this.remoteCiv] ? CIVS[this.remoteCiv].name : 'protivník'));
  }
  setupMpUi() {
    const $ = id => document.getElementById(id), g = this, net = new Net(); this.net = net;
    const CAP = { '1v1': [1, 1], '1v2': [1, 2], '2v2': [2, 2], '3v3': [3, 3] };
    let room = null, myId = null;
    const msg = t => { $('mpMsg').textContent = t || ''; };
    const myCiv = () => window.__civ || 'kingdom';
    const civName = id => (CIVS[id] ? CIVS[id].name : '—');
    const full = r => { const c = CAP[r.mode]; return r.players.filter(p => p.team === 0).length === c[0] && r.players.filter(p => p.team === 1).length === c[1]; };
    const render = () => {
      $('mpMenu').style.display = room ? 'none' : ''; $('room').style.display = room ? 'block' : 'none'; if (!room) return;
      $('roomCode').textContent = net.code; const host = net.role === 'host', cap = CAP[room.mode];
      document.querySelectorAll('#roomModes button').forEach(b => { b.className = b.dataset.m === room.mode ? 'on' : ''; b.disabled = !host; });
      for (const t of [0, 1]) {
        const box = $('team' + t); box.innerHTML = '';
        const ps = room.players.filter(p => p.team === t);
        for (let k = 0; k < cap[t]; k++) { const p = ps[k], d = document.createElement('div'); d.className = 'slot' + (p ? (p.pid === myId ? ' me' : '') : ' empty'); d.innerHTML = p ? `<b>${p.name}${p.host ? ' ★' : ''}</b><span>${civName(p.civ)}</span>` : '<b>volné místo</b><span>klikni pro přesun</span>'; if (!p) d.onclick = () => move(t); box.appendChild(d); }
      }
      const ok = full(room), st = $('mpStart'); st.style.display = host ? '' : 'none'; st.disabled = !ok; st.textContent = ok ? 'Spustit hru' : 'Čekám na hráče…';
      $('roomHint').textContent = host ? (ok ? (room.players.length === 2 ? 'Všichni jsou připraveni.' : 'Lobby je hotové, ale hra pro více než 2 hráče zatím není dokončena – spustí se jen 1v1.') : 'Čekejte, až se místnost zaplní, nebo změňte mód.') : 'Čekejte, až majitel spustí hru.';
    };
    const broadcast = () => { net.send({ t: 'room', room }); render(); };
    const me = () => room.players.find(p => p.pid === myId);
    const move = t => { if (net.role === 'host') { const p = me(), c = CAP[room.mode]; if (p.team !== t && room.players.filter(x => x.team === t).length < c[t]) { p.team = t; broadcast(); } } else net.send({ t: 'team', team: t }); };
    const setMode = m => { if (net.role !== 'host') return; const c = CAP[m]; const over = t => room.players.filter(p => p.team === t).length > c[t]; if (over(0) || over(1)) { for (const t of [0, 1]) { const o = 1 - t; for (const p of room.players.filter(x => x.team === t).slice(c[t])) if (room.players.filter(x => x.team === o).length < c[o]) p.team = o; } if (over(0) || over(1)) { g.flash('Hráčů je víc než míst v tomto módu'); return; } } room.mode = m; broadcast(); };
    document.querySelectorAll('#roomModes button').forEach(b => b.onclick = () => setMode(b.dataset.m));
    const addPlayer = (pid, civ) => { const c = CAP[room.mode]; const t = room.players.filter(p => p.team === 0).length < c[0] ? 0 : room.players.filter(p => p.team === 1).length < c[1] ? 1 : -1; if (t < 0) return false; room.players.push({ pid, name: 'Hráč ' + (room.players.length + 1), civ, team: t, host: pid === myId }); return true; };
    net.on((m, conn) => {
      if (net.role === 'host') {
        if (m.t === 'hello') { if (!addPlayer(conn.peer, m.civ || 'kingdom')) { net.send({ t: 'full' }, conn); setTimeout(() => conn.close(), 300); return; } broadcast(); }
        else if (m.t === 'pick') { const p = room.players.find(x => x.pid === conn.peer); if (p) { p.civ = m.civ; broadcast(); } }
        else if (m.t === 'team') { const p = room.players.find(x => x.pid === conn.peer), c = CAP[room.mode]; if (p && room.players.filter(x => x.team === m.team).length < c[m.team]) { p.team = m.team; broadcast(); } }
      }
      if (m.t === 'room') { room = m.room; render(); }
      else if (m.t === 'full') { room = null; render(); msg('Místnost je plná'); }
      else if (m.t === 'go') { const other = room && room.players.find(p => p.pid !== myId); if (other) g.remoteCiv = other.civ; g.mpBegin(); }
      else g.mpMsg(m);
    });
    net.onstate = (st, c) => {
      if (st === 'open') { g.mp = net; if (net.role === 'guest') net.send({ t: 'hello', civ: myCiv() }); }
      else if (st === 'closed') {
        if (net.role === 'host' && room && !g.started) { room.players = room.players.filter(p => p.pid !== c.peer); broadcast(); }
        else if (net.role === 'host' && g.started && !g.over) { g.flash('Protivník se odpojil'); g.endGame(true); }
        else if (net.role === 'guest') { if (g.started && !g.over) { g.flash('Protivník se odpojil'); g.endGame(true); } else { const was = $('mpMsg').textContent; room = null; render(); msg(was === 'Místnost je plná' ? was : 'Spojení s místností bylo ukončeno'); } }
      }
    };
    window.__civ_cb = () => { if (!room) return; if (net.role === 'host') { const p = me(); if (p) { p.civ = myCiv(); broadcast(); } } else net.send({ t: 'pick', civ: myCiv() }); };
    $('mpHost').onclick = async () => { msg('Vytvářím místnost…'); try { await net.host(); myId = net.id; room = { mode: '1v1', players: [] }; addPlayer(myId, myCiv()); msg(''); render(); } catch (e) { msg('Chyba: ' + e.message); } };
    $('mpJoin').onclick = () => { $('mpJoinRow').style.display = 'flex'; $('mpIn').focus(); };
    $('mpGo').onclick = async () => { msg('Připojuji…'); try { await net.join($('mpIn').value); myId = net.id; msg(''); } catch (e) { msg('Chyba: ' + e.message); } };
    $('mpCopy').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(net.code); };
    $('mpLeave').onclick = () => { net.close(); location.reload(); };
    $('mpStart').onclick = () => { if (!full(room)) return; if (room.players.length !== 2) { g.flash('Zatím lze spustit jen 1v1'); return; } const other = room.players.find(p => p.pid !== myId); g.remoteCiv = other.civ; net.send({ t: 'go' }); g.mpBegin(); };
  }
  reskin(b, civ = this.civId) {
    const old = b.group; this.scene.remove(old); const g = makeBuilding(b.kind, b.team, civ); this.groundMesh(g, b.ci, b.cj, 0); this.scene.add(g); b.group = g; b.baseY = g.position.y;
    b.height = g.userData.height || 6; b.smoke = g.userData.smoke; b.flags = null; b.origMats = null; if (b.props) { b.props.forEach(o => this.scene.remove(o)); b.props = null; } this.addProps(b);
  }
  reskinUnit(u) {
    const pos = u.root.position.clone(); this.scene.remove(u.root); u.rig = createRig(u.type, 0, u.id, this.civId); u.root = u.rig.root; this.scene.add(u.root); u.root.position.copy(pos);
    u.ring = new THREE.Mesh(this.ringGeo, this.ringMat); u.ring.position.y = .08; u.ring.visible = false; u.ring.scale.setScalar(u.type === 'knight' ? 1.1 : 1); u.root.add(u.ring);
  }
  buildMenu() {
    if (!this.net) this.setupMpUi(); 
    const box = document.getElementById('civs'); if (!box) return; box.innerHTML = '';
    for (const id in CIVS) {
      const C = CIVS[id], b = document.createElement('button'); b.className = 'civ' + (id === (window.__civ || 'kingdom') ? ' sel' : ''); b.dataset.civ = id;
      const cv = document.createElement('canvas'); cv.width = 168; cv.height = 100; drawEmblem(cv.getContext('2d'), id, 168, 100); b.appendChild(cv);
      b.insertAdjacentHTML('beforeend', `<b>${C.name}</b><em>${C.tag}</em><ul>${C.pts.map(p => `<li>${p}</li>`).join('')}</ul><i>${C.style}</i>`);
      b.onclick = () => { window.__civ = id; window.__civ_cb && window.__civ_cb(); box.querySelectorAll('.civ').forEach(x => x.classList.toggle('sel', x === b)); };
      box.appendChild(b);
    }
  }
  begin(diff) { this.cam.yaw = 0; this.applyCiv(window.__civ || 'kingdom'); super.begin(diff); }
  startPlace(kind) { const dd = BDEF[kind]; if (dd && dd.age && this.age < dd.age) { this.flash(dd.name + ' vyžaduje Feudální věk'); return; } if (kind === 'farm' && this.civ && this.civ.noFarm) { this.flash('Horda nestaví políčka – jídlo získáte plením'); return; } super.startPlace(kind); }
  /* ---------- Kenney Retro Medieval Kit (CC0): rekvizity kolem budov ---------- */
  async loadProps() {
    const L = new GLTFLoader(), base = import.meta.env.BASE_URL + 'models/kenney_retro/Models/GLB%20format/', cache = this.kn = {};
    await Promise.all(['detail-barrel', 'detail-crate', 'detail-crate-small', 'barrels', 'fence', 'fence-wood'].map(n => L.loadAsync(base + n + '.glb').then(g => {
      g.scene.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (!o.material.userData.fg) { fogify(o.material, 'kn' + o.material.uuid.slice(0, 4)); o.material.userData.fg = 1; } } }); cache[n] = g.scene; }).catch(() => { })));
    for (const b of this.buildings) this.addProps(b);
  }
  prop(name, x, z, s, rot = 0) { const t = this.kn && this.kn[name]; if (!t) return null; const o = t.clone(true), w = V3(x, 0, z);
    { const TINT = name.includes('barrel') ? [0xff9a60, 0x7fb0ff, 0xffd24a, 0x9be07a, 0xff7a7a] : name.includes('crate') ? [0xffc070, 0x8fd0ff, 0xd0a0ff, 0xffe070] : [0xffffff]; this._tn = (this._tn || 0) + 1; const tint = TINT[(this._tn * 7 + ((x * 3 + z) | 0)) % TINT.length]; this.tintCache = this.tintCache || {};
      o.traverse(q => { if (!q.isMesh) return; const key = q.material.uuid + tint; let m2 = this.tintCache[key]; if (!m2) { m2 = q.material.clone(); m2.onBeforeCompile = q.material.onBeforeCompile; m2.customProgramCacheKey = q.material.customProgramCacheKey; m2.color.multiply(new THREE.Color(tint)); this.tintCache[key] = m2; } q.material = m2; }); } o.position.set(x, heightAt(x / TS, z / TS) - .02, z); o.scale.set(s, name.startsWith('fence') ? s * 1.9 : s, s); o.rotation.y = rot; this.scene.add(o); return o; }
  addProps(b) {
    if (b.props || !this.kn || b.def.wall || b.def.tower) return; const P = b.props = [], hw = b.half * TS, cx = b.pos.x, cz = b.pos.z, r = mulberry32(b.ci * 31 + b.cj * 17 + (b.team ? 5 : 0)), add = o => o && P.push(o);
    if (b.kind === 'farm') {
      const n = Math.round(hw * 2 / 2.1), st = hw * 2 / n;
      for (let k = 0; k < n; k++) { const t = -hw + st * (k + .5); add(this.prop('fence-wood', cx + t, cz - hw - .15, st, 0)); if (k !== (n >> 1)) add(this.prop('fence-wood', cx + t, cz + hw + .15, st, 0)); add(this.prop('fence-wood', cx - hw - .15, cz + t, st, Math.PI / 2)); add(this.prop('fence-wood', cx + hw + .15, cz + t, st, Math.PI / 2)); }
      return;
    }
    const sx = r() < .5 ? 1 : -1, off = hw + 1.0;
    add(this.prop('barrels', cx + sx * off, cz + hw * .55, 3.2, r() * 6)); add(this.prop('detail-barrel', cx + sx * (off + .1), cz + hw * .1, 3.2, r() * 6));
    add(this.prop('detail-crate', cx - sx * off, cz - hw * .5, 3.4, r() * 6)); add(this.prop('detail-crate-small', cx - sx * off - .3, cz - hw * .2, 3.4, r() * 6));
    if ((b.kind === 'tc' || b.kind === 'barracks') && !(b.team === 0 && this.civId === 'horde')) { const n = b.kind === 'tc' ? 5 : 3; for (let k = 0; k < n; k++) add(this.prop('fence', cx - hw + (k + .5) * (hw * 2 / n), cz + hw + 1.4, hw * 2 / n * 1.0, 0)); add(this.prop('detail-crate', cx + sx * off, cz + hw + 1.2, 3.4, r() * 6)); }
  }
  /* ---------- budovy ---------- */
  addBuilding(kind, ci, cj, done, team = 0) {
    const key = (team ? 'e' : '') + kind, def = BDEF[kind], p = iso(ci, cj);
    const hpm = team === 0 && this.civ && done !== true ? this.civ.bhp : 1, b = { team, key, hp: BHP[kind] * hpm, maxhp: BHP[kind] * hpm, kind, def, ci, cj, half: def.half, x: p.x, y: p.y, done: !!done, progress: done ? 1 : 0, sel: false, queue: [], prog: 0, rally: null };
    b.ghost = { setVisible() { } };
    b.group = makeBuilding(kind, team, team === 0 ? this.civId : (this.remoteCiv || 'kingdom')); this.groundMesh(b.group, ci, cj, 0); b.baseY = b.group.position.y; b.group.rotation.y = 0; this.scene.add(b.group);
    b.height = b.group.userData.height || 6; b.smoke = b.group.userData.smoke; b.smokeT = Math.random();
    b.pos = V3(ci * TS, b.baseY, cj * TS);
    const hw = def.half * TS, ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([V3(-hw, .2, -hw), V3(hw, .2, -hw), V3(hw, .2, hw), V3(-hw, .2, hw)]), new THREE.LineBasicMaterial({ color: 0x7dff8a })); ring.position.copy(b.pos); ring.visible = false; this.scene.add(ring); b.ring = ring;
    b.obRect = { rect: true, ci, cj, half: def.half }; this.obst.push(b.obRect); this.buildings.push(b);
    this.setBuildProgress(b);
    if (done) { this.onBuilt(b, true); this.addProps(b); }
    if (!this.rebuilding && this.blocked) this.rebuildBlocked();
    return b;
  }
  buildSite(b) {
    if (b.site) return; const hw = b.half * TS, g = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: .9 }), dirt = new THREE.MeshStandardMaterial({ color: 0x6b5a44, roughness: 1 });
    const pl = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + .4, .25, hw * 2 + .4), dirt); pl.position.y = .12; pl.receiveShadow = true; g.add(pl);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.25, 2.4, .25), wood); p.position.set(x * hw, 1.3, z * hw); p.castShadow = true; g.add(p); }
    for (const [x, z, w, d] of [[0, -hw, hw * 2, .15], [0, hw, hw * 2, .15], [-hw, 0, .15, hw * 2], [hw, 0, .15, hw * 2]]) { const r = new THREE.Mesh(new THREE.BoxGeometry(w, .18, d), wood); r.position.set(x, 2.3, z); g.add(r); }
    for (let k = 0; k < 4; k++) { const pl2 = new THREE.Mesh(new THREE.BoxGeometry(hw * .8, .12, .5), wood); pl2.position.set((k - 1.5) * hw * .4, .3, (k % 2 ? 1 : -1) * hw * .3); pl2.rotation.y = k * .6; g.add(pl2); }
    g.position.set(b.pos.x, b.baseY, b.pos.z); this.scene.add(g); b.site = g;
  }
  setBuildProgress(b) {
    if (b.site && (b.done || b.dead)) { this.scene.remove(b.site); b.site = null; }
    if (!b.done && !b.dead && b.team !== undefined) this.buildSite(b);
    if (b.done) { if (b.origMats) { b.group.traverse(o => { if (o.isMesh && b.origMats.has(o)) { o.material = b.origMats.get(o); } }); b.origMats = null; b.clip = null; b.group.traverse(o => { if (o.isMesh) o.castShadow = true; }); } return; }
    if (!b.origMats) {
      b.origMats = new Map(); b.clip = new THREE.Plane(V3(0, -1, 0), b.baseY);
      b.group.traverse(o => { if (!o.isMesh) return; b.origMats.set(o, o.material); const m = o.material.clone(); m.onBeforeCompile = o.material.onBeforeCompile; m.customProgramCacheKey = o.material.customProgramCacheKey; m.clippingPlanes = [b.clip]; m.clipShadows = true; o.material = m; o.castShadow = false; });
    }
    b.clip.constant = b.baseY - .6 + (.04 + .96 * clamp(b.progress, 0, 1)) * (b.height + 1.4);
  }
  onBuilt(b, initial) { super.onBuilt(b, initial); if (b.def.drop && !this.rebuilding) this.rebuildBlocked(); if (!initial) this.addProps(b); if (!initial && b.team === 0) this.burst(b.pos.clone().add(V3(0, 1, 0)), 0xd8cdb4, 14, 3); }
  destroyBuilding(b) { const wasWall = b.def.wall; this._destroyB(b); if (wasWall) this.updateWalls(); }
  _destroyB(b) {
    if (b.site) { this.scene.remove(b.site); b.site = null; }
    if (b.dead) return; b.dead = true; b.sel = false; if (b.props) { b.props.forEach(o => this.scene.remove(o)); b.props = null; } b.ring.visible = false; this.snd('crumble', b.x, b.y);
    this.buildings.splice(this.buildings.indexOf(b), 1);
    const i = this.obst.indexOf(b.obRect); if (i >= 0) this.obst.splice(i, 1);
    if (b.node) b.node.dead = true;
    for (const u of this.units) { if (u.job && u.job.b === b) { u.job = null; if (u.state === 'work') u.state = 'idle'; } if (u.target === b) u.target = null; }
    this.burst(b.pos.clone().add(V3(0, 2, 0)), 0x6a5d4c, 40, b.half * 3.2); this.fx.push({ k: 'collapse', g: b.group, t: 0, y0: b.baseY, h: b.height, rm: [b.ring] });
    if (b === this.tc) this.tc = null;
    this.rebuildBlocked(); this.rebuildMinimapBase();
    if (b === this.etc) this.endGame(true); else if (!this.tc) this.endGame(false);
  }
  killNode(n) {
    n.dead = true; const i = this.obst.indexOf(n.ob); if (i >= 0) this.obst.splice(i, 1); if (n.dot) n.dot.dead = true;
    if (n.b) { const b = n.b; b.dead = true; if (b.props) { b.props.forEach(p => this.scene.remove(p)); b.props = null; } this.buildings.splice(this.buildings.indexOf(b), 1); this.fx.push({ k: 'fade', g: b.group, t: 0, rm: [b.ring] }); }
    else this.fx.push({ k: n.fall ? 'fall' : 'sink', g: n.g, t: 0, dir: (n.x % 2 > 1) ? 1 : -1 });
    this.rebuildBlocked(); this.rebuildMinimapBase();
  }

  /* ---------- jednotky ---------- */
  addUnit(type, x, y, team = 0) {
    const S = STATS[type], id = this.units.length + (this._uid = (this._uid || 0) + 1);
    const u = { id, type, team, pref: '', sh: { counts: { attack: 6 } }, x, y, ang: team ? Math.PI * .85 : Math.PI / 4, path: [], vel: 0, state: 'idle', animT: Math.random(), sel: false, job: null, carry: 0, carryKind: null, chopT: 0, workAnim: 'chop', hp: S.hp * (team === 0 && type === 'knight' && this.civ ? this.civ.knightHp : 1), maxhp: S.hp * (team === 0 && type === 'knight' && this.civ ? this.civ.knightHp : 1), cd: 0, acq: Math.random() * .3, rep: 0, target: null, forced: false, amove: null, flash: 0, wp: Math.random(), hdg: 0 };
    u.rig = createRig(type, team, id, team === 0 ? this.civId : (this.remoteCiv || 'kingdom')); u.root = u.rig.root; this.scene.add(u.root);
    u.ring = new THREE.Mesh(this.ringGeo, this.ringMat); u.ring.position.y = .08; u.ring.visible = false; u.ring.scale.setScalar(type === 'knight' ? 1.1 : 1); u.root.add(u.ring);
    const w = toW(x, y); u.root.position.set(w.X, w.Y, w.Z); u.hdg = Math.atan2(Math.cos(u.ang) + Math.sin(u.ang), Math.sin(u.ang) - Math.cos(u.ang));
    this.units.push(u); return u;
  }
  killUnit(u) {
    u.dead = true; u.sel = false; this.reap = true; this.snd('die', u.x, u.y); u.ring.visible = false;
    for (const o of this.units) if (o.target === u) o.target = null;
    this.burst(u.root.position.clone().add(V3(0, 1.1, 0)), 0xa01818, 10, 1.2); this.fx.push({ k: 'die', g: u.root, t: 0, rig: u.rig, side: u.id % 2 ? 1 : -1 });
  }
  hurt(t, raw, att, ranged) {
    if (t.puppet) { if (t.dead) return; if (att && att.team === 0) this.mpSend({ t: 'dmg', k: t.def ? 'b' : 'u', id: t.rid, raw, r: ranged ? 1 : 0 }); t.flash = .12; this.snd(t.def ? 'thud' : ranged ? 'arrowhit' : 'hit', t.x, t.y); if (t.def) this.burst(t.pos.clone().add(V3((Math.random() - .5) * t.half * 3, 1.5 + Math.random() * 2, (Math.random() - .5) * t.half * 3)), 0xb7ab94, 5, 1); else this.burst(t.root.position.clone().add(V3(0, 1.2, 0)), 0xb02020, 4, .8); return; }
    const was = t.dead; super.hurt(t, raw, att, ranged); if (was) return;
    if (t.dead && att && att.team === 0 && t.team === 1 && this.civ && this.civ.plunder) { const g = t.def ? this.civ.plunder.building : this.civ.plunder.unit; for (const r in g) { this.res[r] += g[r]; } this.floatText(t.def ? t.x : t.x, t.def ? t.y : t.y, '+' + costStr(g).replace(/\s+/g, ' '), '#ffd36a'); }
    if (t.def) this.burst(t.pos.clone().add(V3((Math.random() - .5) * t.half * 3, 1.5 + Math.random() * 2, (Math.random() - .5) * t.half * 3)), 0xb7ab94, 5, 1);
    else if (!t.dead) this.burst(t.root.position.clone().add(V3(0, 1.2, 0)), 0xb02020, 4, .8);
  }
  renderUnit(u, dt) {
    if (u.dead) return; const R = u.rig, w = toW(u.x, u.y);
    u.root.position.set(w.X, w.Y, w.Z);
    const th = Math.atan2(Math.cos(u.ang) + Math.sin(u.ang), Math.sin(u.ang) - Math.cos(u.ang)); let d = th - u.hdg; d = Math.atan2(Math.sin(d), Math.cos(d)); u.hdg += d * Math.min(1, dt * 14); u.root.rotation.y = u.hdg;
    let anim, t = 0, o = { carry: u.carry > 0 };
    if (u.state === 'attack' && u.type !== 'villager') { anim = 'attack'; t = clamp(u.animT * ATT_FPS / 6, 0, 1); }
    else if (u.state === 'work') { anim = 'work'; const cyc = 6 / CHOP_FPS; t = (u.chopT % cyc) / cyc; o.tool = u.job && u.job.type === 'build' ? 'hammer' : u.workAnim === 'farm' ? 'hoe' : (u.job && u.job.node && (u.job.node.kind === 'gold' || u.job.node.kind === 'stone')) ? 'pick' : 'axe'; }
    else if (u.moving) { anim = 'walk'; u.wp += dt * 2.3; t = u.wp % 1; }
    else { anim = 'idle'; u.wp += dt * .45; t = u.wp % 1; }
    poseRig(R, anim, t, o);
    const vis = u.team === 0 || this.visAt(u.x, u.y); u.root.visible = vis; u.ring.visible = !!u.sel && vis;
  }

  /* ---------- efekty ---------- */
  burst(pos, color, n = 8, spread = 1) {
    if (this.parts.length > 260) return;
    for (let k = 0; k < n; k++) {
      const m = new THREE.SpriteMaterial({ map: this.glowTex, color, transparent: true, opacity: .8, depthWrite: false }), s = new THREE.Sprite(m);
      s.position.copy(pos); const a = Math.random() * 6.28, sp = (.5 + Math.random()) * spread; s.scale.setScalar(.4 + Math.random() * .5); this.scene.add(s);
      this.parts.push({ s, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: .6 + Math.random() * 1.4 * spread, life: 0, max: .7 + Math.random() * .8, g: 1.5, grow: 1.6 });
    }
  }
  puff(pos) { const m = new THREE.SpriteMaterial({ map: this.glowTex, color: 0xc9c9c6, transparent: true, opacity: .22, depthWrite: false }), s = new THREE.Sprite(m); s.position.copy(pos); s.scale.setScalar(.6); this.scene.add(s); this.parts.push({ s, vx: .25 + Math.random() * .15, vz: .1, vy: .9, life: 0, max: 2.6, g: 0, grow: 1.1 }); }
  updateFx(dt) {
    for (const p of this.parts) { p.life += dt; p.vy -= p.g * dt; p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt; const k = p.life / p.max; p.s.material.opacity = Math.max(0, (1 - k) * (p.s.material.opacity > .5 ? .8 : .35)); p.s.scale.setScalar(p.s.scale.x + p.grow * dt * .5); }
    this.parts = this.parts.filter(p => { if (p.life >= p.max) { this.scene.remove(p.s); p.s.material.dispose(); return false; } return true; });
    this.fx = this.fx.filter(f => {
      f.t += dt;
      if (f.k === 'die') { const k = clamp(f.t / .55, 0, 1); f.g.rotation.x = -k * 1.5; f.g.rotation.z = f.side * k * .4; f.g.position.y -= clamp((f.t - 1.2) / 1.5, 0, 1) * .02; if (f.t > 3.2) { this.scene.remove(f.g); return false; } }
      else if (f.k === 'collapse') { const k = clamp(f.t / 1.1, 0, 1); f.g.scale.y = 1 - k * .85; f.g.position.y = f.y0 - k * .6; f.g.rotation.z = Math.sin(f.t * 40) * .01 * (1 - k); if (f.t > 1.2) { this.scene.remove(f.g); for (const r of f.rm || []) this.scene.remove(r); return false; } }
      else if (f.k === 'fall') { const k = clamp(f.t / .9, 0, 1); f.g.rotation.z = f.dir * k * k * 1.45; if (f.t > 1.6) { this.scene.remove(f.g); return false; } }
      else if (f.k === 'sink') { const k = clamp(f.t / .8, 0, 1); f.g.scale.multiplyScalar(1 - dt * 1.2); f.g.position.y -= dt * .8; if (k >= 1) { this.scene.remove(f.g); return false; } }
      else if (f.k === 'fade') { f.g.position.y -= dt * 1.5; if (f.t > .8) { this.scene.remove(f.g); for (const r of f.rm || []) this.scene.remove(r); return false; } }
      return true;
    });
  }
  updateArrows(dt) {
    this.arrows = this.arrows.filter(a => {
      const t = a.target; if (t.dead) { if (a.m) this.scene.remove(a.m); return false; }
      if (!a.m) { a.m = new THREE.Mesh(new THREE.CylinderGeometry(.015, .015, 1, 5), M.planks); a.m.castShadow = false; const tip = new THREE.Mesh(new THREE.ConeGeometry(.04, .14, 5), M.steel); tip.position.y = .55; a.m.add(tip); this.scene.add(a.m); a.s = toW(a.x0, a.y0); a.s.Y += 1.5; }
      a.t += dt / a.dur;
      const end = t.def ? V3(t.pos.x, t.pos.y + 1.5, t.pos.z) : (() => { const w = toW(t.x, t.y); return V3(w.X, w.Y + 1.15, w.Z); })();
      const f = k => V3(lerp(a.s.X, end.x, k), lerp(a.s.Y, end.y, k) + Math.sin(Math.PI * k) * 2.4, lerp(a.s.Z, end.z, k));
      if (a.t >= 1) { this.scene.remove(a.m); this.hurt(t, a.dmg, a.att, true); return false; }
      const p1 = f(a.t), p0 = f(Math.max(0, a.t - .04)), dir = p1.clone().sub(p0).normalize(); a.m.position.copy(p1); a.m.quaternion.setFromUnitVectors(V3(0, 1, 0), dir.lengthSq() ? dir : V3(0, 1, 0)); a.m.scale.set(1, .9, 1);
      a.m.visible = a.att.team === 0 || this.visAt(a.x0 + 0, a.y0 + 0) || this.visAt(t.x, t.y); return true;
    });
  }
  updatePings(dt) {
    for (const p of this.pings) { p.t += dt; if (!p.m) { p.m = new THREE.Mesh(this.ringGeo, this.pingMat.clone()); this.scene.add(p.m); const w = toW(p.x, p.y); p.m.position.set(w.X, w.Y + .15, w.Z); } const k = p.t / .9; p.m.scale.setScalar(1 + k * 1.8); p.m.material.opacity = Math.max(0, 1 - k); }
    this.pings = this.pings.filter(p => { if (p.t >= .9) { if (p.m) { this.scene.remove(p.m); p.m.material.dispose(); } return false; } return true; });
  }
  floatText(x, y, str, col) { const w = toW(x, y); this.floats.push({ X: w.X, Y: w.Y + 3.2, Z: w.Z, str, col, t: 0 }); }

  /* ---------- placení stavby (duch) ---------- */
  startPlace(kind) {
    const def = BDEF[kind]; if (!this.afford(def.cost)) { this.flash('Nedostatek surovin'); return; }
    this.cancelPlace(); const g = makeBuilding(kind, 0, this.civId), mat = new THREE.MeshBasicMaterial({ color: 0x66ff88, transparent: true, opacity: .5, depthWrite: false });
    g.traverse(o => { if (o.isMesh) { o.material = mat; o.castShadow = false; } }); this.scene.add(g);
    const hw = def.half * TS, fp = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, hw * 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x66ff88, transparent: true, opacity: .25, depthWrite: false })); fp.position.y = .3; g.add(fp);
    this.place = { kind, ci: 0, cj: 0, valid: false, img: g, mat, fp };
  }
  cancelPlace() { if (this.place) { this.scene.remove(this.place.img); this.place = null; } }
  updatePlace() {
    const pl = this.place; if (!pl) return; const gp = this.ground(this.mouse.x, this.mouse.y); if (!gp) return; const h = BDEF[pl.kind].half, qi = gp.x / TS, qj = gp.z / TS;
    pl.ci = h === 1 ? Math.round(qi) : Math.floor(qi) + .5; pl.cj = h === 1 ? Math.round(qj) : Math.floor(qj) + .5; pl.valid = this.canPlace(pl.kind, pl.ci, pl.cj);
    pl.img.position.set(pl.ci * TS, heightAt(pl.ci, pl.cj), pl.cj * TS); const c = pl.valid ? 0x66ff88 : 0xff5a5a; pl.mat.color.setHex(c); pl.fp.material.color.setHex(c);
  }

  /* ---------- kamera a picking ---------- */
  camUpdate() {
    const c = this.cam, cp = Math.cos(c.pitch), h = heightAt(c.x / TS, c.z / TS);
    this.camera.position.set(c.x + Math.sin(c.yaw) * cp * c.dist, h + Math.sin(c.pitch) * c.dist, c.z + Math.cos(c.yaw) * cp * c.dist); this.camera.lookAt(c.x, h, c.z); this.camera.updateMatrixWorld();
  }
  ray(cx, cy) { const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1), this.camera); return r.ray; }
  ground(cx, cy) {
    const ray = this.ray(cx, cy), pl = new THREE.Plane(V3(0, 1, 0), 0), out = V3(); let y = 0;
    for (let k = 0; k < 3; k++) { pl.constant = -y; if (!ray.intersectPlane(pl, out)) return null; y = heightAt(out.x / TS, out.z / TS); } return out;
  }
  toLogic(p) { return iso(p.x / TS, p.z / TS); }
  pickEntity(cx, cy) {
    const ray = this.ray(cx, cy), best = { d: 1e9 }, sp = new THREE.Sphere(), hit = V3(), bx = new THREE.Box3();
    const take = (d, o) => { if (d < best.d) { best.d = d; best.o = o; } };
    for (const u of this.units) { if (u.dead) continue; if (u.team === 1 && !this.visAt(u.x, u.y)) continue; sp.center.copy(u.root.position).y += .95; sp.radius = .95; if (ray.intersectSphere(sp, hit)) take(ray.origin.distanceTo(hit), { unit: u }); }
    for (const b of this.buildings) { if (b.team === 1 && !this.expAt(b.x, b.y)) continue; const hw = b.half * TS; bx.min.set(b.pos.x - hw, b.baseY - .5, b.pos.z - hw); bx.max.set(b.pos.x + hw, b.baseY + b.height * .8, b.pos.z + hw); if (ray.intersectBox(bx, hit)) take(ray.origin.distanceTo(hit), { building: b }); }
    for (const n of this.nodes) { if (n.dead || !n.pick) continue; sp.center.set(n.pos.x, n.pos.y + n.pick.cy, n.pos.z); sp.radius = n.pick.r; if (ray.intersectSphere(sp, hit)) take(ray.origin.distanceTo(hit), { node: n }); }
    const o = best.o || {}; o.enemy = (o.unit && o.unit.team === 1) ? o.unit : (o.building && o.building.team === 1) ? o.building : null; return o;
  }
  nodeAt() { return this._pk && this._pk.node || null; }
  buildingAt(wx, wy, team) { const b = this._pk && this._pk.building; if (!b) return null; if (team !== undefined && b.team !== team) return null; return b; }
  enemyAt() { return (this._pk && this._pk.enemy) || null; }
  snd(name, x, y) { if (x !== undefined) { const w = toW(x, y), v = V3(w.X, w.Y, w.Z).project(this.camera); if (Math.abs(v.x) > 1.15 || Math.abs(v.y) > 1.15 || v.z > 1) return; } this.sfx.play(name); }

  /* ---------- vstup ---------- */
  initInput() {
    const el = this.renderer.domElement, box = document.getElementById('selbox'); this.selDrag = null;
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => {
      this.sfx.init(); this.mouse.x = e.clientX; this.mouse.y = e.clientY;
      if (e.button === 2) { if (this.place) { this.cancelPlace(); return; } const g = this.ground(e.clientX, e.clientY); this._pk = this.pickEntity(e.clientX, e.clientY); if (g) { const p = this.toLogic(g); this.rightCommand(p.x, p.y); } return; }
      if (e.button === 1) { this.mid = { x: e.clientX, y: e.clientY }; return; }
      this.selDrag = { x: e.clientX, y: e.clientY, moved: false };
    });
    window.addEventListener('pointermove', e => {
      this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.in = true;
      if (this.mid) { const dx = e.clientX - this.mid.x, dy = e.clientY - this.mid.y; this.mid = { x: e.clientX, y: e.clientY }; if (e.shiftKey) { this.cam.yaw -= dx * .006; } else this.panScreen(dx * this.cam.dist * .0022, dy * this.cam.dist * .0022); return; }
      const s = this.selDrag; if (!s || this.place) return; if (!s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 6) return; s.moved = true;
      Object.assign(box.style, { display: 'block', left: Math.min(s.x, e.clientX) + 'px', top: Math.min(s.y, e.clientY) + 'px', width: Math.abs(e.clientX - s.x) + 'px', height: Math.abs(e.clientY - s.y) + 'px' });
    });
    window.addEventListener('pointerup', e => {
      if (e.button === 1) { this.mid = null; return; } const s = this.selDrag; this.selDrag = null; box.style.display = 'none'; if (!s || e.button !== 0) return;
      if (this.place) { this.tryPlace(e.shiftKey); return; }
      const add = e.shiftKey;
      if (s.moved) {
        const x0 = Math.min(s.x, e.clientX), x1 = Math.max(s.x, e.clientX), y0 = Math.min(s.y, e.clientY), y1 = Math.max(s.y, e.clientY); this.buildings.forEach(b => b.sel = false);
        for (const u of this.units) { if (u.team !== 0 || u.dead) continue; const v = u.root.position.clone(); v.y += .9; v.project(this.camera); const sx = (v.x + 1) / 2 * innerWidth, sy = (1 - v.y) / 2 * innerHeight; const hit = v.z < 1 && sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1; u.sel = hit || (add && u.sel); }
      } else {
        const pk = this.pickEntity(e.clientX, e.clientY);
        const nowc = performance.now(); if (pk.unit && pk.unit.team === 0 && this._lc && this._lc.u === pk.unit && nowc - this._lc.t < 350) { this.units.forEach(u => { if (u.team === 0 && u.type === pk.unit.type && !u.dead) { const v = u.root.position.clone(); v.y += .9; v.project(this.camera); u.sel = Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1; } }); this._lc = null; this.snd('select'); return; }
        this._lc = pk.unit ? { u: pk.unit, t: nowc } : null;
        if (pk.unit && pk.unit.team === 0) { this.buildings.forEach(b => b.sel = false); if (add) pk.unit.sel = !pk.unit.sel; else this.units.forEach(u => u.sel = u === pk.unit); }
        else if (pk.building && pk.building.team === 0) { this.deselectAll(); pk.building.sel = true; }
        else if (!add) this.deselectAll();
      }
      if (this.selected().length || this.selBuilding()) this.snd('select');
    });
    el.addEventListener('wheel', e => { e.preventDefault(); this.cam.dist = clamp(this.cam.dist * (e.deltaY > 0 ? 1.1 : 1 / 1.1), 12, 95); }, { passive: false });
    document.addEventListener('mouseleave', () => this.mouse.in = false);
    window.addEventListener('keydown', e => {
      if (e.repeat) return; const k = e.key.toLowerCase(); if (e.ctrlKey && /^[1-9]$/.test(k)) e.preventDefault(); this.keys[k] = true; const hasVil = () => this.selected().some(u => u.type === 'villager');
      if (k === ' ') { e.preventDefault(); for (const u of this.selected()) { u.path = []; u.job = null; u.target = null; u.amove = null; u.forced = false; if (u.state === 'work') u.state = 'idle'; } }
      else if (k === 'escape') { this.cancelPlace(); this.deselectAll(); }
      else if (k === 'e') { this.buildings.forEach(b => b.sel = false); this.units.forEach(u => u.sel = u.team === 0 && !u.dead); }
      else if (k === 'a') { if (this.tc && this.tc.sel) this.startTech('age'); }
      else if (k === 'm') { const on = this.sfx.toggle(); this.flash(on ? 'Zvuk zapnut' : 'Zvuk vypnut'); }
      else if (k === 'p') { this.paused = !this.paused; document.getElementById('pause').style.display = this.paused ? 'flex' : 'none'; }
      else if (k === 'h') this.train(0); else if (k === 'j') this.train(1);
      else if (k === 't') { if (hasVil()) this.startPlace('tower'); } else if (k === 'g') { if (hasVil()) this.startPlace('wall'); }
      else if (k >= '4' && k <= '8') { if (hasVil()) this.startPlace({ 4: 'sawmill', 5: 'mine', 6: 'range', 7: 'stable', 8: 'special' }[k]); }
      else if (k === '1') { if (hasVil()) this.startPlace('house'); } else if (k === '2') { if (hasVil()) this.startPlace('farm'); } else if (k === '3') { if (hasVil()) this.startPlace('barracks'); }
      else if (k === '.' || k === ',') { const iv = this.units.filter(u => u.team === 0 && !u.dead && u.type === 'villager' && u.state === 'idle' && !u.job); if (!iv.length) this.flash('Žádný nečinný vesničan'); else { this._iv = ((this._iv || 0) + 1) % iv.length; const u = iv[this._iv]; this.deselectAll(); u.sel = true; this.cam.x = u.root.position.x; this.cam.z = u.root.position.z; } }
      else if (/^[1-9]$/.test(k) && e.ctrlKey) { e.preventDefault(); this.groups = this.groups || {}; this.groups[k] = this.selected().slice(); this.flash('Skupina ' + k + ' uložena (' + this.groups[k].length + ')'); }
      else if (/^[1-9]$/.test(k) && this.groups && this.groups[k] && this.groups[k].some(u => !u.dead) && !(k <= '8' && hasVil())) { const g = this.groups[k].filter(u => !u.dead); this.buildings.forEach(b => b.sel = false); this.units.forEach(u => u.sel = g.includes(u)); const now = performance.now(); if (this._gk === k && now - this._gt < 400) { const p = g[0].root.position; this.cam.x = p.x; this.cam.z = p.z; } this._gk = k; this._gt = now; }
      else if (k === 'c') { const b = this.selBuilding(), s = this.selected(), t = b ? [b] : s.length ? s : this.units.filter(u => u.team === 0); const p = t.map(o => o.pos || o.root.position); this.cam.x = p.reduce((a, q) => a + q.x, 0) / p.length; this.cam.z = p.reduce((a, q) => a + q.z, 0) / p.length; }
    });
    window.addEventListener('keyup', e => { this.keys[e.key.toLowerCase()] = false; });
  }
  panScreen(rx, fw) { const c = this.cam; c.x += Math.cos(c.yaw) * rx - Math.sin(c.yaw) * fw; c.z += -Math.sin(c.yaw) * rx - Math.cos(c.yaw) * fw; }
  moveCam(dt) {
    const c = this.cam, K = this.keys, sp = c.dist * .9 * dt; let mx = 0, mz = 0;
    if (K['a'] || K['arrowleft']) mx -= 1; if (K['d'] || K['arrowright']) mx += 1; if (K['w'] || K['arrowup']) mz += 1; if (K['s'] || K['arrowdown']) mz -= 1;
    const m = this.mouse, E = 8; if (m.in && document.hasFocus() && !this.selDrag) { if (m.x < E) mx -= 1; else if (m.x > innerWidth - E) mx += 1; if (m.y < E) mz += 1; else if (m.y > innerHeight - E) mz -= 1; }
    const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
    c.x += (rx * mx + fx * mz) * sp; c.z += (rz * mx + fz * mz) * sp;
    if (K['q']) c.yaw += dt * 1.4; if (K['r']) c.yaw -= dt * 1.4;
    c.x = clamp(c.x, -6, MAPM + 6); c.z = clamp(c.z, -6, MAPM + 6);
  }

  /* ---------- mlha války ---------- */
  initFog() { this.fogSig = ''; }
  updateFog(force) {
    const vis = this.vis, exp = this.exp; vis.fill(0);
    const reveal = (q, R) => { for (let a = Math.floor(q.i - R); a <= Math.ceil(q.i + R); a++) for (let b = Math.floor(q.j - R); b <= Math.ceil(q.j + R); b++) { if (a < 0 || b < 0 || a >= N || b >= N) continue; if (Math.hypot(a + .5 - q.i, b + .5 - q.j) <= R) { vis[b * N + a] = 1; exp[b * N + a] = 1; } } };
    for (const b of this.buildings) if (b.done && b.team === 0) reveal({ i: b.ci, j: b.cj }, b.def.vision);
    for (const u of this.units) if (u.team === 0 && !u.dead) reveal(unIso(u.x, u.y), TYPES[u.type].vision);
    let sig = ''; for (let k = 0; k < N * N; k++) sig += vis[k] + (exp[k] << 1); if (!force && sig === this.fogSig) return; this.fogSig = sig;
    const A = this.fogA.getContext('2d'), w = this.fogA.width; A.fillStyle = '#000'; A.fillRect(0, 0, w, w);
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) { if (!exp[b * N + a]) continue; A.fillStyle = vis[b * N + a] ? '#ffff00' : '#00ff00'; A.fillRect(a * 8, b * 8, 8, 8); }
    const F = this.fogCv.getContext('2d'); F.clearRect(0, 0, w, w); F.filter = 'blur(5px)'; F.drawImage(this.fogA, 0, 0); F.filter = 'none'; this.fogTex.needsUpdate = true;
    const mf = this.mmFog || (this.mmFog = document.createElement('canvas')); mf.width = mf.height = N; const mx = mf.getContext('2d'), id = mx.createImageData(N, N); for (let k = 0; k < N * N; k++) { id.data[k * 4] = 5; id.data[k * 4 + 1] = 8; id.data[k * 4 + 2] = 4; id.data[k * 4 + 3] = vis[k] ? 0 : exp[k] ? 120 : 245; } mx.putImageData(id, 0, 0);
  }

  /* ---------- minimapa (půdorys) ---------- */
  initMinimap() {
    const cv = document.getElementById('mm'), W = 220, d = Math.min(window.devicePixelRatio || 1, 2); cv.width = W * d; cv.height = W * d; cv.style.width = W + 'px'; cv.style.height = W + 'px'; this.mm = { cv, W, d, down: false, ctx: cv.getContext('2d') };
    this.rebuildMinimapBase();
    const toTileP = e => { const r = cv.getBoundingClientRect(); return { i: (e.clientX - r.left) / W * N, j: (e.clientY - r.top) / W * N }; };
    const move = e => { const p = toTileP(e); this.cam.x = p.i * TS; this.cam.z = p.j * TS; };
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', e => { e.stopPropagation(); if (e.button === 2) { const p = toTileP(e), q = iso(p.i, p.j); this._pk = null; this.rightCommand(q.x, q.y); return; } this.mm.down = true; cv.setPointerCapture(e.pointerId); move(e); });
    cv.addEventListener('pointermove', e => { if (this.mm.down) move(e); }); cv.addEventListener('pointerup', () => this.mm.down = false);
  }
  rebuildMinimapBase() {
    const { W, d } = this.mm, base = this.mm.base || document.createElement('canvas'); base.width = base.height = W * d; const b = base.getContext('2d'), n = 110, im = b.createImageData(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = x / n * N, j = y / n * N, dt = dirtAt(i, j), f = fbm(i * .5, j * .5, 3, 2), k = (y * n + x) * 4, dd = dt.core; im.data[k] = 70 + f * 40 + dd * 90; im.data[k + 1] = 112 + f * 36 - dd * 14; im.data[k + 2] = 52 + f * 16 + dd * 20; im.data[k + 3] = 255; }
    const t = document.createElement('canvas'); t.width = t.height = n; t.getContext('2d').putImageData(im, 0, 0); b.imageSmoothingQuality = 'high'; b.drawImage(t, 0, 0, W * d, W * d);
    for (const o of this.mmDots) { if (o.dead) continue; const q = unIso(o.x, o.y); b.fillStyle = o.c; b.beginPath(); b.arc(q.i / N * W * d, q.j / N * W * d, o.r * d, 0, 7); b.fill(); }
    this.mm.base = base;
  }
  drawMinimap() {
    const { ctx, cv, d, base, W } = this.mm, k = W * d / N; ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(base, 0, 0);
    for (const b of this.buildings) { if (b.team === 1 && !this.expAt(b.x, b.y)) continue; ctx.fillStyle = b.team === 1 ? '#4a7bff' : b.kind === 'farm' ? '#d6b24a' : b.done ? '#e8d27a' : '#a8946a'; ctx.strokeStyle = '#150a04'; ctx.lineWidth = d; const s = b.half * 2 * k; ctx.beginPath(); ctx.rect(b.ci * k - s / 2, b.cj * k - s / 2, s, s); ctx.fill(); ctx.stroke(); }
    if (this.mmFog) { ctx.imageSmoothingEnabled = true; ctx.drawImage(this.mmFog, 0, 0, cv.width, cv.height); }
    for (const u of this.units) { if (u.dead || (u.team === 1 && !this.visAt(u.x, u.y))) continue; const q = unIso(u.x, u.y); ctx.fillStyle = u.team === 1 ? '#ff4a4a' : u.sel ? '#8dff9a' : '#39d353'; ctx.strokeStyle = '#06210c'; ctx.lineWidth = d; ctx.beginPath(); ctx.rect(q.i * k - 2 * d, q.j * k - 2 * d, 4 * d, 4 * d); ctx.fill(); ctx.stroke(); }
    const pts = [[0, 0], [innerWidth, 0], [innerWidth, innerHeight], [0, innerHeight]].map(([x, y]) => this.ground(x, y)); if (pts.every(Boolean)) { ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.3 * d; ctx.beginPath(); pts.forEach((p, i) => { const x = p.x / TS * k, y = p.z / TS * k; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); ctx.stroke(); }
  }

  /* ---------- překryv (HP, texty) ---------- */
  drawOverlay() {
    const c = this.ov, dpr = Math.min(window.devicePixelRatio || 1, 2); if (c.width !== Math.round(innerWidth * dpr)) { c.width = Math.round(innerWidth * dpr); c.height = Math.round(innerHeight * dpr); }
    const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, innerWidth, innerHeight); const p = V3();
    const scr = (X, Y, Z) => { p.set(X, Y, Z).project(this.camera); return p.z > 1 ? null : { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight }; };
    const bar = (s, w, f, col) => { x.fillStyle = 'rgba(12,10,8,.85)'; x.fillRect(s.x - w / 2 - 1, s.y - 1, w + 2, 6); x.fillStyle = col; x.fillRect(s.x - w / 2, s.y, w * clamp(f, 0, 1), 4); };
    const col = (f, en) => en ? '#d44a4a' : f > .5 ? '#58dc62' : f > .25 ? '#e6c040' : '#e05040';
    for (const u of this.units) { if (u.dead || (!u.sel && u.hp >= u.maxhp) || !u.root.visible) continue; const s = scr(u.root.position.x, u.root.position.y + 2.15, u.root.position.z); if (s) bar(s, 30, u.hp / u.maxhp, col(u.hp / u.maxhp, u.team === 1)); }
    for (const b of this.buildings) { if (!b.group.visible || (b.team === 1 && !this.expAt(b.x, b.y))) continue; if (b.sel || b.hp < b.maxhp || !b.done) { const s = scr(b.pos.x, b.baseY + b.height + .8, b.pos.z); if (s) { if (b.done) bar(s, 44 + b.half * 14, b.hp / b.maxhp, col(b.hp / b.maxhp, b.team === 1)); else bar(s, 44, b.progress, '#e6c870'); } } }
    x.font = 'bold 14px "Segoe UI",sans-serif'; x.textAlign = 'center'; x.lineWidth = 3.5; x.strokeStyle = '#1b1208';
    for (const f of this.floats) { const s = scr(f.X, f.Y + f.t * 1.4, f.Z); if (!s) continue; x.globalAlpha = Math.max(0, 1 - f.t / 1.2); x.strokeText(f.str, s.x, s.y); x.fillStyle = f.col; x.fillText(f.str, s.x, s.y); } x.globalAlpha = 1;
  }

  /* ---------- hlavní smyčka ---------- */
  update(time, delta) {
    const dt = Math.min(delta, 100) / 1000; this.dt = dt;
    if (!this.started) { this.cam.yaw += dt * .05; }
    if (!this.started || this.paused) { this.dt = 0; return; }
    this.moveCam(dt);
    this.civFx(delta); if (this.mp) this.mpTick(delta); this.updateTowers(dt);
    this.updateTraining(dt); if (!this.over && !this.mp) this.updateAI(dt);
    for (const u of this.units.slice()) this.updateUnit(u, dt);
    this.updateArrows(dt); if (this.reap) { this.units = this.units.filter(u => !u.dead); this.reap = false; }
    this.separate();
    for (const u of this.units) this.renderUnit(u, dt);
    this.updateWorldVisuals(dt); this.updatePlace(); this.updatePings(dt); this.updateFx(dt);
    for (const f of this.floats) f.t += dt; this.floats = this.floats.filter(f => f.t < 1.2);
    this.fogT = (this.fogT || 0) + dt; if (this.fogT > .12) { this.fogT = 0; this.updateFog(); this.drawMinimap(); this.refreshUI(); }
  }
  updateWorldVisuals(dt) {
    const tm = performance.now() / 1000;
    for (const b of this.buildings) {
      const v = b.team === 0 || this.expAt(b.x, b.y); b.group.visible = v; if (b.props) b.props.forEach(o => o.visible = v); b.ring.visible = b.sel && v;
      if (b.sel) { b.ring.material.color.setHex(0x7dff8a); }
      (b.flags || (b.flags = (() => { const a = []; b.group.traverse(o => { if (o.userData.flag) a.push(o); }); return a; })())).forEach(o => { { const p = o.geometry.attributes.position, o0 = o.userData.o0 || (o.userData.o0 = p.array.slice()); for (let i = 0; i < p.count; i++) { const x = o0[i * 3] + .75; p.setZ(i, Math.sin(x * 3 - tm * 5) * .1 * x); } p.needsUpdate = true; } });
      if (b.done && b.smoke && v) { b.smokeT -= dt; if (b.smokeT < 0 && this.vis[clamp(Math.floor(b.cj), 0, N - 1) * N + clamp(Math.floor(b.ci), 0, N - 1)]) { b.smokeT = .5 + Math.random() * .4; this.puff(b.pos.clone().add(b.smoke).setY(b.baseY + b.smoke.y)); } }
      if (b.node && b.group.userData.crop) { const s = .3 + .7 * clamp(b.node.amount / b.node.max, 0, 1); b.group.userData.crop.scale.y = s; }
    }
  }
  frame(now) {
    const delta = this.last ? now - this.last : 16; this.last = now; this.update(now, delta);
    { const c = this.cam; this.sun.target.position.set(c.x, 0, c.z); const el = this.sunDir; this.sun.position.set(c.x + el.x * 160, el.y * 160, c.z + el.z * 160); }
    this.camUpdate(); this.drawOverlay(); this.uTime.value = now / 1000; if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera); requestAnimationFrame(t => this.frame(t));
  }
}

const g = new Game3D(); g.create(); requestAnimationFrame(t => g.frame(t)); window.__game = g;
