/* Procedurální 3D svět: materiály (PBR), příroda, budovy, postavy. Vše v metrech. */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { N, fbm, smooth, dirtAt, clamp, mulberry32 } from './core.js';

export const TS = 3;                                  // 1 dlaždice = 3 m
export const MAPM = N * TS;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------- výška terénu (i, j v dlaždicích) ---------- */
export function heightAt(i, j) {
  const c = Math.hypot(i - N / 2, j - N / 2) / (N / 2);
  const hills = smooth(1.05, 1.9, c) * 9 * (.4 + fbm(i * .09, j * .09, 71, 3));
  return (fbm(i * .11, j * .11, 5, 3) - .5) * 1.3 + hills;
}

/* ---------- mlha války přímo v materiálech ---------- */
export const fogU = { tFog: { value: null }, uMapSize: { value: new THREE.Vector2(MAPM, MAPM) } };
export function fogify(mat, key = 'std') {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.tFog = fogU.tFog; sh.uniforms.uMapSize = fogU.uMapSize;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFogPos;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 fw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          fw = instanceMatrix * fw;
        #endif
        vFogPos = (modelMatrix * fw).xz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFogPos; uniform sampler2D tFog; uniform vec2 uMapSize;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        vec2 fu = vFogPos / uMapSize; vec4 fg = texture2D(tFog, clamp(fu, 0.002, 0.998)); float vis = fg.r, ex = fg.g;
        if (fu.x < 0.0 || fu.y < 0.0 || fu.x > 1.0 || fu.y > 1.0) { vis = 0.0; ex = 1.0; }
        gl_FragColor.rgb *= mix(mix(0.015, 0.52, ex), 1.0, vis);`);
  };
  mat.customProgramCacheKey = () => 'fog' + key;
  return mat;
}

/* ---------- textury ---------- */
const loader = new THREE.TextureLoader();
export let maxAniso = 8;
export const setAniso = a => { maxAniso = a; };
function tex(id, kind, rx, ry) {
  const t = loader.load(`${import.meta.env.BASE_URL}textures/${id}/${kind}.jpg`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso; t.repeat.set(rx, ry);
  if (kind === 'Color') t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const mcache = new Map();
/** PBR materiál z ambientCG; UV dlaždice se řídí geometrií (boxUV). */
export function pbr(id, tint = 0xffffff, { normal = 1, rough = 1, key = '' } = {}) {
  const k = id + tint + normal + rough + key;
  if (!mcache.has(k)) mcache.set(k, fogify(new THREE.MeshStandardMaterial({ map: tex(id, 'Color', 1, 1), normalMap: tex(id, 'NormalGL', 1, 1), roughnessMap: tex(id, 'Roughness', 1, 1), color: tint, normalScale: new THREE.Vector2(normal, normal), roughness: rough, metalness: 0 })));
  return mcache.get(k);
}
export const std = (o, key = 'std') => fogify(new THREE.MeshStandardMaterial(o), key);

/** UV podle místní pozice a normály (box projekce); texel = metrů na jednu dlaždici textury */
export function boxUV(geo, texel = 2.5) {
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v; if (ay >= ax && ay >= az) { u = x; v = z; } else if (ax >= az) { u = z; v = y; } else { u = x; v = y; }
    uv[i * 2] = u / texel; uv[i * 2 + 1] = v / texel;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return geo;
}

/* ---------- pomocné tvary ---------- */
function mesh(geo, mat, x = 0, y = 0, z = 0, shadow = true) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; return m; }
function box(w, h, d, mat, x, y, z, texel) { const g = new THREE.BoxGeometry(w, h, d); if (texel) boxUV(g, texel); return mesh(g, mat, x, y, z); }
const n3 = (x, y, z) => Math.sin(x * 3.7 + y * 2.3 + 1.3) * Math.sin(y * 4.1 + z * 3.1 + .7) * Math.sin(z * 3.3 + x * 2.9 + 2.1);
function finish(g, color) {
  if (g.index) g = g.toNonIndexed();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (g.attributes.color) return g;
  const c = new THREE.Color(color), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
function blob(r, x, y, z, sx, sy, sz, amp, freq, detail = 2) {
  let g = new THREE.IcosahedronGeometry(r, detail); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-4);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i), d = 1 + amp * n3(vx * freq + x, vy * freq + y, vz * freq + z) + amp * .5 * n3(vx * freq * 2.3, vy * freq * 2.3 + y, vz * freq * 2.3);
    p.setXYZ(i, vx * d * sx + x, vy * d * sy + y, vz * d * sz + z);
  }
  g.computeVertexNormals(); return g;
}
function tint(g, topCol, botCol, y0, y1) {   // vertexové barvy podle výšky
  const p = g.attributes.position, a = new Float32Array(p.count * 3), t = new THREE.Color(), tc = new THREE.Color(topCol), bc = new THREE.Color(botCol);
  for (let i = 0; i < p.count; i++) { t.copy(bc).lerp(tc, clamp((p.getY(i) - y0) / (y1 - y0), 0, 1)); a[i * 3] = t.r; a[i * 3 + 1] = t.g; a[i * 3 + 2] = t.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}

/* ---------- materiály světa ---------- */
export const M = {
  leaf: std({ vertexColors: true, roughness: .82, metalness: 0 }, 'leaf'),
  bark: pbr('Ground111', 0x6b5440, { normal: 1.4, key: 'bark' }),
  rock: pbr('Ground111', 0xa8a092, { normal: 1.6, key: 'rock' }),
  plaster: pbr('Plaster007', 0xdcc9a0, { normal: 1.3 }),
  stoneWall: pbr('Plaster007', 0xa39d90, { normal: 1.6, key: 's' }),
  paving: pbr('PavingStones150', 0xa7a39a, { normal: 1 }),
  planks: pbr('Planks037A', 0x94683a, { normal: 1.2 }),
  darkWood: pbr('Planks037A', 0x33241a, { normal: 1.2, key: 'd' }),
  roofR: pbr('RoofingTiles014A', 0xc2492c, { normal: 1.4 }),
  thatch: pbr('Planks037A', 0xe0bd5c, { normal: 1.8, key: 'thatch' }),
  roofO: pbr('RoofingTiles014A', 0xe0802f, { normal: 1.4, key: 'o' }),
  roofB: pbr('RoofingTiles014A', 0x3f6ca8, { normal: 1.4, key: 'b' }),
  roofG: pbr('RoofingTiles014A', 0x4c9444, { normal: 1.4, key: 'g' }),
  soil: pbr('Ground111', 0x6a4a34, { normal: 1.3, key: 'soil' }),
  glass: std({ color: 0x14100c, roughness: .6, metalness: .1 }),
  steel: std({ color: 0x6a6e74, roughness: .62, metalness: .6 }, 'steel'),
  darkSteel: std({ color: 0x6f7780, roughness: .4, metalness: .9 }),
  gold: std({ color: 0xb88a2a, roughness: .45, metalness: .9, emissive: 0x1a1000 }, 'gold'),
  goldOre: std({ color: 0xe3a52a, roughness: .3, metalness: .9, emissive: 0x3a2400, emissiveIntensity: .35 }, 'goldOre'),
  skin: std({ color: 0xd9a98a, roughness: .7 }), leather: std({ color: 0x4a3322, roughness: .75 }), cloth: std({ color: 0xb59a6a, roughness: .9 }),
  straw: std({ color: 0xd8bd6a, roughness: .95 }), berry: std({ color: 0xc2253d, roughness: .4 }), wheat: std({ color: 0xcdb04a, roughness: .9 }),
  white: std({ color: 0xb4ab94, roughness: .9 }),
};

/* ---------- příroda ---------- */
export function treeGeos(kind, seed) {
  const r = mulberry32(seed), trunk = [], leaves = [];
  if (kind === 0) {   // dub / listnatý
    const h = 3.4 + r() * 1.2;
    const t = new THREE.CylinderGeometry(.22, .5, h, 9, 4); t.translate(0, h / 2, 0); boxUV(t, 1.6); trunk.push(finish(t, 0xffffff));
    for (let k = 0; k < 2; k++) { const br = new THREE.CylinderGeometry(.07, .15, 1.8, 6); br.rotateZ(k ? .8 : -.9); br.rotateY(k * 2.4 + r()); br.translate(k ? .5 : -.5, h - .5, .1); boxUV(br, 1.6); trunk.push(finish(br, 0xffffff)); }
    const PAL = [[0x4f9a2e, 0x62ad34, 0x3f8a2a, 0x7bc03c], [0x4f9a2e, 0x62ad34, 0x3f8a2a, 0x7bc03c], [0xd8902e, 0xe0a63a, 0xc8602e, 0xe8b84a], [0x5fb040, 0x86c848, 0x44973a, 0xa0d050]], cols = PAL[seed % 4 === 2 && seed % 3 ? 2 : seed % 4 === 3 ? 3 : 0];
    for (let k = 0; k < 7; k++) {
      const a = r() * 6.28, d = k ? 1 + r() * 1.1 : 0, y = h + 1.1 + (k ? r() * 1.6 - .2 : .8), rad = k ? 1.3 + r() * .6 : 2.0;
      const g = blob(rad, Math.cos(a) * d, y, Math.sin(a) * d, 1, .82, 1, .28, 1.3); tint(g, cols[(r() * 4) | 0], 0x2a5a1c, y - rad, y + rad); leaves.push(finish(g, 0xffffff));
    }
  } else {            // smrk
    const h = 2.4 + r() * .8, t = new THREE.CylinderGeometry(.16, .36, h, 8); t.translate(0, h / 2, 0); boxUV(t, 1.6); trunk.push(finish(t, 0xffffff));
    for (let k = 0; k < 6; k++) {
      const y = h * .5 + k * 1.05, rad = 2.3 - k * .34, ht = 1.8;
      let c = new THREE.ConeGeometry(rad, ht, 12, 3); c.deleteAttribute('uv'); c = mergeVertices(c, 1e-4); c.translate(0, y + ht / 2, 0);
      const p = c.attributes.position; for (let i = 0; i < p.count; i++) { const f = 1 + .22 * n3(p.getX(i) * 2, p.getY(i) * 1.6 + k, p.getZ(i) * 2); p.setXYZ(i, p.getX(i) * f, p.getY(i) + .15 * n3(p.getX(i) * 3, k, p.getZ(i) * 3), p.getZ(i) * f); }
      c.computeVertexNormals(); tint(c, 0x2f8a48, 0x1a4a2a, y, y + ht); leaves.push(finish(c, 0xffffff));
    }
  }
  return { trunk: mergeGeometries(trunk), leaves: mergeGeometries(leaves) };
}
export function rockGeo(seed, size = 1) {
  const r = mulberry32(seed); let g = new THREE.DodecahedronGeometry(size, 2); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-4);
  const p = g.attributes.position, sx = .8 + r() * .5, sy = .55 + r() * .3, sz = .8 + r() * .5;
  for (let i = 0; i < p.count; i++) { const d = 1 + .3 * n3(p.getX(i) * 1.3 + seed, p.getY(i) * 1.3, p.getZ(i) * 1.3) + .1 * n3(p.getX(i) * 4, p.getY(i) * 4 + seed, p.getZ(i) * 4); p.setXYZ(i, p.getX(i) * d * sx, Math.max(-size * .25, p.getY(i) * d * sy), p.getZ(i) * d * sz); }
  g.computeVertexNormals(); boxUV(g, 2.2); return g;
}
export function makeRock(seed, size) { const m = mesh(rockGeo(seed, size), M.rock); m.position.y = size * .25; const g = new THREE.Group(); g.add(m); return g; }
export function makeOre(kind, seed) {
  const g = new THREE.Group(), r = mulberry32(seed);
  const base = kind === 'gold' ? pbr('Ground111', 0x8f8676, { normal: 1.6, key: 'goldBase2' }) : pbr('Ground111', 0xe4e0d6, { normal: 1.6, key: 'stoneOre' });
  for (let k = 0; k < 5; k++) { const a = k / 5 * 6.28 + r(), d = k ? 1.1 + r() * .6 : 0, s = k ? .8 + r() * .5 : 1.5; const m = mesh(rockGeo(seed + k * 7, s), base, Math.cos(a) * d, s * .22, Math.sin(a) * d); m.rotation.y = r() * 6; g.add(m); }
  if (kind === 'gold') for (let k = 0; k < 20; k++) { const a = r() * 6.28, d = .2 + r() * 1.4, s = .17 + r() * .22; const q = mesh(new THREE.IcosahedronGeometry(s, 1), M.goldOre, Math.cos(a) * d, .35 + r() * .9, Math.sin(a) * d); q.scale.set(1, .8, 1.2); q.rotation.set(r() * 3, r() * 3, 0); g.add(q); }
  if (kind !== 'gold') { const crys = std({ color: 0xa8d8ff, roughness: .25, metalness: .2, emissive: 0x2a6aa8, emissiveIntensity: .5 }, 'crys'); for (let k = 0; k < 6; k++) { const a = r() * 6.28, d = .3 + r() * 1.3, h = .3 + r() * .5; const q = mesh(new THREE.ConeGeometry(.12 + r() * .08, h, 5), crys, Math.cos(a) * d, .5 + r() * .5, Math.sin(a) * d); q.rotation.set((r() - .5) * .8, 0, (r() - .5) * .8); g.add(q); } }
  return g;
}
export function makeBerry(seed) {
  const r = mulberry32(seed), leaves = [], berries = [];
  for (let k = 0; k < 4; k++) { const a = r() * 6.28, d = k ? .5 + r() * .4 : 0; const gg = blob(.62 + r() * .2, Math.cos(a) * d, .55, Math.sin(a) * d, 1, .8, 1, .3, 2); tint(gg, 0x468a28, 0x234a16, 0, 1.2); leaves.push(finish(gg, 0xffffff)); }
  for (let k = 0; k < 46; k++) { const a = r() * 6.28, d = .2 + r() * .85, b = new THREE.IcosahedronGeometry(.1, 1); b.translate(Math.cos(a) * d, .3 + r() * .65, Math.sin(a) * d); berries.push(finish(b, r() < .7 ? 0xff1f3a : 0x8a2ad0)); }
  const g = new THREE.Group(); g.add(mesh(mergeGeometries(leaves), M.leaf)); const bm = mesh(mergeGeometries(berries), M.leaf); bm.castShadow = false; g.add(bm); return g;
}
export function makeBush(seed) {
  const r = mulberry32(seed), l = [];
  for (let k = 0; k < 3; k++) { const a = r() * 6.28, d = k ? .4 : 0, gg = blob(.5 + r() * .25, Math.cos(a) * d, .35, Math.sin(a) * d, 1, .75, 1, .3, 2); tint(gg, 0x5a9a30, 0x2a521a, 0, .9); l.push(finish(gg, 0xffffff)); }
  return mesh(mergeGeometries(l), M.leaf);
}
/** Instanced trsy trávy (zkřížené plochy s alfa texturou) */
export function grassTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128; const x = c.getContext('2d'); const r = mulberry32(3);
  for (let k = 0; k < 22; k++) { const bx = 10 + r() * 108, h = 50 + r() * 70, w = 3 + r() * 4, lean = (r() - .5) * 26; const gr = x.createLinearGradient(0, 128, 0, 128 - h); gr.addColorStop(0, '#35561f'); gr.addColorStop(1, '#8fb84e'); x.fillStyle = gr; x.beginPath(); x.moveTo(bx - w, 128); x.quadraticCurveTo(bx, 128 - h * .6, bx + lean, 128 - h); x.quadraticCurveTo(bx + w * .2, 128 - h * .55, bx + w, 128); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/* ---------- terén ---------- */
export function createTerrain() {
  const B = 26, size = (N + B * 2) * TS, seg = Math.round(size / 1.4), geo = new THREE.PlaneGeometry(size, size, seg, seg); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, splat = new Float32Array(p.count * 4);
  for (let k = 0; k < p.count; k++) {
    const X = p.getX(k) + MAPM / 2, Z = p.getZ(k) + MAPM / 2, i = X / TS, j = Z / TS, h = heightAt(i, j); p.setXYZ(k, X, h, Z);
    const dt = dirtAt(i, j), inside = (i > 0 && j > 0 && i < N && j < N) ? 1 : 0;
    const dirt = clamp(dt.core * inside + dt.fringe * .35 * inside, 0, 1), rock = smooth(1.2, 5, h) * .9 + smooth(.55, .9, Math.abs(h - heightAt(i + .6, j))) * .0;
    splat.set([Math.max(0, 1 - dirt - rock), dirt, rock, 0], k * 4);
  }
  geo.setAttribute('splat', new THREE.BufferAttribute(splat, 4)); geo.computeVertexNormals();
  const uv = geo.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, p.getX(k), p.getZ(k));
  const gC = tex('Grass004', 'Color', 1, 1), gN = tex('Grass004', 'NormalGL', 1, 1), dC = tex('Ground111', 'Color', 1, 1), dN = tex('Ground111', 'NormalGL', 1, 1);
  const mat = new THREE.MeshStandardMaterial({ map: gC, normalMap: gN, normalScale: new THREE.Vector2(1.1, 1.1), roughness: .95, metalness: 0 });
  mat.onBeforeCompile = sh => {
    sh.uniforms.tDirt = { value: dC }; sh.uniforms.tDirtN = { value: dN };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 splat; varying vec4 vSplat; varying vec2 vWUv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat; vWUv = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vSplat; varying vec2 vWUv; uniform sampler2D tDirt; uniform sampler2D tDirtN;')
      .replace('#include <map_fragment>', `
        vec2 gu = vWUv / 3.2; vec2 du = vWUv / 2.6;
        vec3 g = texture2D(map, gu).rgb * (0.82 + 0.45 * texture2D(map, vWUv / 23.0).r) * vec3(0.62, 1.0, 0.38);
        vec3 d0 = texture2D(tDirt, du).rgb; vec3 d = vec3(dot(d0, vec3(0.33))) * vec3(.80, .54, .30);
        vec3 r0 = texture2D(tDirt, du * 0.6).rgb; vec3 r = vec3(dot(r0, vec3(0.33))) * vec3(1.0, 0.95, 0.88);
        diffuseColor.rgb *= g * vSplat.x + d * vSplat.y + r * vSplat.z;`)
      .replace('#include <normal_fragment_maps>', `
        #ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 mapN = texture2D(normalMap, vWUv / 3.2).xyz * 2.0 - 1.0; mapN.xy *= normalScale;
          vec3 mapD = texture2D(tDirtN, vWUv / 2.6).xyz * 2.0 - 1.0; mapD.xy *= normalScale;
          mapN = normalize(mix(mapN, mapD, clamp(vSplat.y + vSplat.z, 0.0, 1.0)));
          normal = normalize(tbn * mapN);
        #endif`);
  };
  fogify(mat, 'terr'); const prevKey = mat.customProgramCacheKey; mat.customProgramCacheKey = () => prevKey();
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.position.set(-B * TS, 0, -B * TS); m.position.set(-B * TS + 0, 0, -B * TS + 0);
  // vertexy jsou už v koordinátách 0..MAPM, posun jen o okraj
  m.position.set(0, 0, 0); return m;
}

/* ---------- budovy ---------- */
function roofGable(w, d, ridgeH, mat, over = .55, thick = .2, texel = 2.6) {
  const g = new THREE.Group(), half = d / 2 + over, ang = Math.atan2(ridgeH, d / 2), len = Math.hypot(ridgeH, d / 2) + over;
  for (const s of [1, -1]) {
    const geo = new THREE.BoxGeometry(w + over * 2, thick, len); boxUV(geo, texel);
    const m = mesh(geo, mat); m.rotation.x = s * ang; m.position.set(0, ridgeH / 2, s * (d / 4)); m.position.z = s * (len / 2 * Math.cos(ang) - .02); m.position.y = ridgeH - len / 2 * Math.sin(ang) + thick * .3; g.add(m);
  }
  g.add(box(w + over * 2 + .1, .22, .3, M.darkWood, 0, ridgeH + .05, 0, 1.2));
  const sh = new THREE.Shape(); sh.moveTo(-d / 2, 0); sh.lineTo(d / 2, 0); sh.lineTo(0, ridgeH); sh.closePath();
  for (const s of [1, -1]) { const geo = new THREE.ShapeGeometry(sh); boxUV(geo, 2.5); const m = mesh(geo, M.plaster); m.rotation.y = s * Math.PI / 2; m.position.x = s * (w / 2 - .01); g.add(m); }
  void half; return g;
}
function timberFace(g, w, h, z, side) {   // trámy na čelní/zadní straně
  const n = Math.max(2, Math.round(w / 1.7)); for (let k = 0; k <= n; k++) g.add(box(.2, h, .14, M.darkWood, -w / 2 + k * w / n, h / 2, z + side * .05, 1.2));
  g.add(box(w, .2, .14, M.darkWood, 0, .1, z + side * .05, 1.2)); g.add(box(w, .2, .14, M.darkWood, 0, h - .1, z + side * .05, 1.2)); g.add(box(w, .16, .14, M.darkWood, 0, h * .55, z + side * .05, 1.2));
}
function windowAt(g, x, y, z, side, s = 1) { g.add(box(.62 * s, .86 * s, .1, M.darkWood, x, y, z + side * .03)); g.add(box(.46 * s, .7 * s, .12, M.glass, x, y, z + side * .05)); g.add(box(.06, .7 * s, .14, M.darkWood, x, y, z + side * .06)); g.add(box(.62 * s, .08, .2, M.darkWood, x, y - .46 * s, z + side * .1)); for (const q of [-1, 1]) g.add(box(.3 * s, .86 * s, .06, M.planks, x + q * .46 * s, y, z + side * .07, 1)); }
function chimney(g, x, y, z, h = 1.8) { g.add(box(.8, h, .8, M.stoneWall, x, y + h / 2, z, 1.2)); g.add(box(1.0, .2, 1.0, M.paving, x, y + h, z, 1.2)); }
function flagPole(g, x, y, z, color, h = 3.6) {
  g.add(mesh(new THREE.CylinderGeometry(.06, .08, h, 6), M.darkWood, x, y + h / 2, z));
  const emb = color === CIVCOL[playerCiv] && color !== teamColor(1), cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.5, .9, 8, 2), emb ? std({ map: flagTexture(playerCiv), roughness: .8, side: THREE.DoubleSide }, 'flag' + playerCiv) : std({ color, roughness: .8, side: THREE.DoubleSide })); cloth.position.set(x + .8, y + h - .6, z); cloth.castShadow = true; cloth.userData.flag = true; g.add(cloth); return cloth;
}
/* ---------- civilizace: barvy a znaky ---------- */
export const CIVCOL = { kingdom: 0x9a2a2a, horde: 0xc08a2a, vikings: 0x3a3f52, scots: 0x2f6f4f, byzantines: 0x6a2a7a };
let playerCiv = 'kingdom';
export function setCiv(id) { playerCiv = CIVCOL[id] ? id : 'kingdom'; }
export function teamColor(team) { return team ? 0x2a4a86 : CIVCOL[playerCiv]; }
export function drawEmblem(ctx, id, w, h) {
  const hex = '#' + CIVCOL[id].toString(16).padStart(6, '0'), cx = w / 2, cy = h / 2, u = Math.min(w, h);
  ctx.fillStyle = hex; ctx.fillRect(0, 0, w, h); ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(0, h * .86, w, h * .14); ctx.fillRect(0, 0, w, h * .07);
  const gold = '#f1cf72', white = '#efe9d8'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (id === 'kingdom') { ctx.fillStyle = gold; ctx.fillRect(cx - u * .06, cy - u * .3, u * .12, u * .6); ctx.fillRect(cx - u * .22, cy - u * .1, u * .44, u * .12); ctx.beginPath(); ctx.arc(cx, cy - u * .36, u * .06, 0, 7); ctx.fill(); }
  else if (id === 'horde') { ctx.strokeStyle = '#2a1c10'; ctx.fillStyle = '#2a1c10'; ctx.lineWidth = u * .06; ctx.beginPath(); ctx.arc(cx, cy - u * .06, u * .2, 0, 7); ctx.stroke(); for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(cx + k * u * .08, cy + u * .12); ctx.lineTo(cx + k * u * .13, cy + u * .36); ctx.stroke(); } ctx.fillStyle = white; ctx.beginPath(); ctx.arc(cx, cy - u * .06, u * .07, 0, 7); ctx.fill(); }
  else if (id === 'vikings') { ctx.fillStyle = white; ctx.beginPath(); ctx.moveTo(cx - u * .34, cy + u * .12); ctx.quadraticCurveTo(cx, cy + u * .34, cx + u * .34, cy + u * .12); ctx.lineTo(cx + u * .26, cy + u * .04); ctx.lineTo(cx - u * .26, cy + u * .04); ctx.closePath(); ctx.fill(); ctx.fillRect(cx - u * .015, cy - u * .3, u * .03, u * .35); ctx.beginPath(); ctx.moveTo(cx + u * .02, cy - u * .28); ctx.lineTo(cx + u * .24, cy - u * .02); ctx.lineTo(cx + u * .02, cy - u * .02); ctx.closePath(); ctx.fill(); }
  else if (id === 'scots') { ctx.strokeStyle = white; ctx.lineWidth = u * .12; ctx.beginPath(); ctx.moveTo(cx - u * .3, cy - u * .3); ctx.lineTo(cx + u * .3, cy + u * .3); ctx.moveTo(cx + u * .3, cy - u * .3); ctx.lineTo(cx - u * .3, cy + u * .3); ctx.stroke(); }
  else { ctx.strokeStyle = gold; ctx.lineWidth = u * .05; ctx.beginPath(); ctx.arc(cx, cy, u * .27, 0, 7); ctx.stroke(); ctx.fillStyle = gold; ctx.fillRect(cx - u * .035, cy - u * .22, u * .07, u * .44); ctx.fillRect(cx - u * .22, cy - u * .035, u * .44, u * .07); for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { ctx.beginPath(); ctx.arc(cx + dx * u * .12, cy + dy * u * .12, u * .03, 0, 7); ctx.fill(); } }
}
const FLAGT = {};
function flagTexture(id) { if (FLAGT[id]) return FLAGT[id]; const c = document.createElement('canvas'); c.width = 256; c.height = 154; drawEmblem(c.getContext('2d'), id, 256, 154); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return FLAGT[id] = t; }

/* ---------- Horda: jurty, válečný stan, chánova síň (plsť, kůže, dřevěné tyče) ---------- */
const FELT = {}; const felt = (hex, k) => FELT[k] || (FELT[k] = std({ color: hex, roughness: .96 }, 'felt' + k));
function ger(g, r, h, roofH, tc, y0 = 0) {
  const wall = mesh(new THREE.CylinderGeometry(r, r * 1.02, h, 24, 1, true), felt(0xc4b896, 'w'), 0, y0 + h / 2, 0); wall.material.side = THREE.DoubleSide; g.add(wall);
  const roof = mesh(new THREE.ConeGeometry(r * 1.14, roofH, 24, 1, true), felt(0x8f7f5f, 'r'), 0, y0 + h + roofH / 2 - .02, 0); roof.material.side = THREE.DoubleSide; g.add(roof);
  g.add(mesh(new THREE.TorusGeometry(r * 1.01, .07, 6, 32), M.leather, 0, y0 + h * .62, 0)).rotation.x = Math.PI / 2;
  const band = mesh(new THREE.CylinderGeometry(r * 1.025, r * 1.04, .3, 24, 1, true), cm(tc, .8), 0, y0 + h * .86, 0); band.material.side = THREE.DoubleSide; g.add(band);
  g.add(mesh(new THREE.CylinderGeometry(.45, .55, .22, 14), M.darkWood, 0, y0 + h + roofH - .1, 0));
  const door = box(r * .3, h * .62, .1, M.darkWood, 0, y0 + h * .31, r * .985, 1); g.add(door); g.add(box(r * .38, .1, .16, M.planks, 0, y0 + h * .64, r * .99, 1));
  for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283; const p = mesh(new THREE.CylinderGeometry(.04, .04, roofH * 1.05, 5), M.planks, Math.cos(a) * r * .62, y0 + h + roofH * .47, Math.sin(a) * r * .62); p.rotation.set(Math.sin(a) * .58, 0, -Math.cos(a) * .58); g.add(p); }
}
function standard(g, x, y, z, tc, h = 4) {
  g.add(mesh(new THREE.CylinderGeometry(.06, .09, h, 6), M.darkWood, x, y + h / 2, z)); g.add(mesh(new THREE.TorusGeometry(.25, .05, 6, 12), M.gold, x, y + h - .5, z)).rotation.x = Math.PI / 2;
  for (let k = 0; k < 5; k++) { const t = mesh(new THREE.CapsuleGeometry(.06, .7, 3, 6), cm(k % 2 ? 0x2a2018 : 0xd9cdb0, .9), x + (k - 2) * .14, y + h - 1.1, z); t.rotation.z = (k - 2) * .1; g.add(t); }
  return flagPole(g, x + .1, y + h - .1, z, tc, 1.2);
}
function makeHorde(kind, team) {
  const g = new THREE.Group(), tc = teamColor(team);
  if (kind === 'house') {
    g.add(box(5.2, .25, 5.2, M.soil, 0, -.05, 0, 2)); ger(g, 2.25, 1.7, 1.55, tc, .1); g.userData.height = 3.6; g.userData.smoke = V3(0, 3.6, 0);
    for (const [x, z] of [[2.7, 1.6], [-2.6, -1.4]]) g.add(mesh(new THREE.CylinderGeometry(.22, .26, .5, 10), M.planks, x, .25, z));
  } else if (kind === 'barracks') {
    g.add(box(9, .25, 9, M.soil, 0, -.05, 0, 2)); ger(g, 3.7, 2.4, 2.7, tc, .1);
    for (const x of [-5, 5]) standard(g, x, 0, 3.4, tc, 5.2);
    for (let k = 0; k < 4; k++) { const sp = mesh(new THREE.CylinderGeometry(.03, .03, 2.4, 6), M.darkWood, -4.6, 1.2, -2 + k * .7); sp.rotation.z = .15; g.add(sp); g.add(mesh(new THREE.ConeGeometry(.07, .32, 6), M.steel, -4.72, 2.5, -2 + k * .7)); }
    for (let k = 0; k < 3; k++) { const b = mesh(new THREE.TorusGeometry(.32, .06, 6, 14), M.planks, 4.6, .35, -1.2 + k * 1.1); b.rotation.y = Math.PI / 2; g.add(b); }
    g.userData.height = 7.4; g.userData.smoke = V3(0, 6.2, 0);
  } else if (kind === 'tc') {
    g.add(box(9.4, .3, 8.4, M.soil, 0, -.08, 0, 2)); ger(g, 3.9, 2.7, 3.1, tc, .1);
    for (const [x, z, r] of [[-5.2, 2.2, 1.7], [5.2, 2.0, 1.7]]) { const sub = new THREE.Group(); sub.position.set(x, 0, z); ger(sub, r, 1.5, 1.3, tc, .1); g.add(sub); }
    standard(g, 0, 5.4, 0, tc, 4.4);
    for (let k = 0; k < 11; k++) { const a = -1.1 + k * .22; const st = mesh(new THREE.CylinderGeometry(.06, .09, 1.5, 5), M.planks, Math.sin(a) * 4.9, .7, Math.cos(a) * 4.9 + .4); g.add(st); g.add(mesh(new THREE.ConeGeometry(.09, .3, 5), M.planks, Math.sin(a) * 4.9, 1.6, Math.cos(a) * 4.9 + .4)); }
    g.userData.height = 12.5; g.userData.smoke = V3(0, 6.2, 0);
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/** kind: tc | house | barracks | farm ;  hodnoty v metrech, počátek = střed půdorysu na zemi */
const CS = {
  vikings: { wall: pbr('Planks037A', 0x7a5636, { normal: 1.2, key: 'vw' }), base: pbr('Ground111', 0x6a665e, { normal: 1.6, key: 'vb' }), roof: pbr('RoofingTiles014A', 0x7a3a28, { normal: 1.4, key: 'vr' }) },
  scots: { wall: pbr('Plaster007', 0x8d8b84, { normal: 1.8, key: 'sw' }), base: pbr('Ground111', 0x77756d, { normal: 1.6, key: 'sb' }), roof: pbr('Planks037A', 0x7fae4e, { normal: 1.9, key: 'sr' }) },
  byzantines: { wall: pbr('Plaster007', 0xd9c9a6, { normal: 1.1, key: 'bw' }), base: pbr('PavingStones150', 0xcfc4ae, { normal: 1, key: 'bb' }), roof: pbr('RoofingTiles014A', 0xd45a30, { normal: 1.3, key: 'br' }) }
};
const stripeTex = (a, b, c) => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); x.fillStyle = a; x.fillRect(0, 0, 64, 64); x.fillStyle = b; for (let i = 0; i < 64; i += 16) { x.globalAlpha = .7; x.fillRect(i, 0, 6, 64); x.fillRect(0, i, 64, 6); } x.globalAlpha = 1; x.fillStyle = c; x.fillRect(0, 28, 64, 3); x.fillRect(28, 0, 3, 64); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
let _tartan; const tartan = () => _tartan || (_tartan = std({ map: stripeTex('#2d5a3a', '#1c3a6e', '#e8e0c0'), roughness: .9, side: THREE.DoubleSide }, 'tartan'));
function civStyle(g, kind, civ, team) {
  const P = CS[civ]; if (!P) return g;
  g.traverse(o => { if (!o.isMesh) return; const m = o.material; if (m === M.plaster) o.material = P.wall; else if (m === M.stoneWall) o.material = civ === 'vikings' ? M.planks : P.base; else if (m === M.thatch || m === M.roofR || m === M.roofG || m === M.roofO) o.material = P.roof; else if (m === M.paving) o.material = P.base; });
  const hh = { house: [5.2, 4.4, 5.2], barracks: [8.6, 6.4, 6.7], tc: [8.8, 7.6, 8.0], sawmill: [4.8, 3.8, 3], mine: [3, 3, 2.2], range: [7.4, 4.6, 4.2], stable: [8.2, 5.6, 5.5] }[kind]; if (!hh) return g;
  const [w, d, hy] = hh;
  if (civ === 'vikings' && ['house', 'barracks', 'tc', 'stable', 'range'].includes(kind)) {
    for (const sx of [-1, 1]) { const h = new THREE.Group(); h.position.set(sx * (w / 2 + .35), hy + .6, 0); h.rotation.y = sx > 0 ? 0 : Math.PI; const neck = mesh(new THREE.CylinderGeometry(.09, .13, 1.3, 8), M.darkWood, 0, .2, 0); neck.rotation.z = -.4; h.add(neck); const hd = mesh(new THREE.ConeGeometry(.15, .55, 8), M.darkWood, .35, .85, 0); hd.rotation.z = -Math.PI / 2 - .3; h.add(hd); g.add(h); }
    const n = kind === 'house' ? 3 : 6; for (let k = 0; k < n; k++) { const x = -w / 2 + (k + .5) * w / n, c = [0xb03030, 0xd9c070, 0x2a4a86][k % 3]; const sh = mesh(new THREE.CylinderGeometry(.34, .34, .06, 16), std({ color: c, roughness: .6 }, 'vs' + c), x, 1.8 + (kind === 'house' ? 0 : .4), d / 2 + .22); sh.rotation.x = Math.PI / 2; g.add(sh); g.add(mesh(new THREE.SphereGeometry(.09, 8, 6), M.steel, x, 1.8 + (kind === 'house' ? 0 : .4), d / 2 + .27)); }
  } else if (civ === 'scots' && ['house', 'barracks', 'tc', 'stable', 'range'].includes(kind)) {
    for (const sx of [-1, 1]) { const bn = mesh(new THREE.PlaneGeometry(.9, 2.2, 1, 1), tartan(), sx * (w / 2 + .1), 2.3, d / 2 - .8); bn.rotation.y = Math.PI / 2; g.add(bn); }
    const b2 = mesh(new THREE.PlaneGeometry(1.1, 2.0), tartan(), 0, 2.3, d / 2 + .12); g.add(b2);
    for (let k = 0; k < 3; k++) g.add(mesh(new THREE.BoxGeometry(.35, 1.2 + k * .3, .25), M.rock, w / 2 + .9 + k * .2, .6 + k * .15, d / 2 - .5 - k * .7));
  } else if (civ === 'byzantines' && ['house', 'barracks', 'tc', 'stable', 'range'].includes(kind)) {
    const gold = M.gold, r = kind === 'tc' ? 2.6 : kind === 'house' ? 1.3 : 1.9, y = kind === 'tc' ? hy + 1.0 : hy + .3; const dome = mesh(new THREE.SphereGeometry(r, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), std({ color: 0xc9a24a, roughness: .35, metalness: .75 }, 'dome'), 0, y, kind === 'tc' ? 0 : -.2); g.add(dome);
    g.add(mesh(new THREE.CylinderGeometry(r * 1.05, r * 1.05, .3, 24), P.base, 0, y - .05, dome.position.z)); g.add(mesh(new THREE.BoxGeometry(.1, .8, .1), gold, 0, y + r + .35, dome.position.z)); g.add(mesh(new THREE.BoxGeometry(.5, .1, .1), gold, 0, y + r + .55, dome.position.z));
    for (let k = 0; k < 4; k++) { const x = -w / 2 + (k + .5) * w / 4; g.add(mesh(new THREE.CylinderGeometry(.14, .16, 2.2, 10), P.base, x, 1.4, d / 2 + .5)); }
  }
  g.userData.height = (g.userData.height || 6) + (civ === 'byzantines' ? 2 : 0);
  return g;
}
function makeSpecial(civ, team) {
  const g = new THREE.Group(); g.userData.parts = []; const tc = teamColor(team);
  if (civ === 'vikings') {   // Runový kámen
    g.add(box(4.4, .3, 4.4, M.base0 || M.paving, 0, -.05, 0, 2)); const st = mesh(new THREE.BoxGeometry(1.5, 4.2, .8), M.rock, 0, 2.1, 0); st.rotation.z = .05; g.add(st); g.add(mesh(new THREE.ConeGeometry(.75, 1.0, 4), M.rock, 0, 4.7, 0)).rotation.y = Math.PI / 4;
    const rune = std({ color: 0x66c8ff, emissive: 0x2288dd, emissiveIntensity: 1.4, roughness: .4 }, 'rune'); for (let k = 0; k < 5; k++) { g.add(mesh(new THREE.BoxGeometry(.1, .5, .05), rune, -.4 + (k % 2) * .5, 1.2 + k * .6, .43)); g.add(mesh(new THREE.BoxGeometry(.4, .09, .05), rune, -.1 + (k % 2) * .2, 1.4 + k * .6, .43)); }
    for (const [x, z] of [[-1.6, -1.2], [1.7, 1.0], [-1.3, 1.5]]) g.add(mesh(new THREE.BoxGeometry(.5, 1.4, .4), M.rock, x, .7, z));
    flagPole(g, 2.0, 0, -1.8, tc, 4.5); g.userData.height = 6;
  } else if (civ === 'scots') {   // Kamenný kruh
    g.add(mesh(new THREE.CylinderGeometry(2.8, 2.9, .2, 24), M.base0 || M.paving, 0, -.05, 0));
    for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; g.add(mesh(new THREE.BoxGeometry(.8, 2.6 + (k % 3) * .4, .5), M.rock, Math.cos(a) * 2.2, 1.4, Math.sin(a) * 2.2)).rotation.y = -a; }
    g.add(mesh(new THREE.BoxGeometry(1.6, .8, 1.0), M.rock, 0, .4, 0)); g.add(mesh(new THREE.CylinderGeometry(.35, .3, .5, 12), std({ color: 0x66aa66, emissive: 0x228822, emissiveIntensity: .8 }, 'cairn'), 0, 1.0, 0));
    flagPole(g, 2.5, 0, 2.5, tc, 4.5); g.userData.height = 4.6;
  } else if (civ === 'byzantines') {   // Katedrála
    g.add(box(6.2, .6, 5.4, M.paving, 0, -.05, 0, 2)); g.add(box(5.4, 3.0, 4.6, CS.byzantines.wall, 0, 2.1, 0, 2.2));
    for (const x of [-2.7, 2.7]) for (const z of [-2.3, 2.3]) g.add(mesh(new THREE.CylinderGeometry(.3, .34, 3.2, 10), CS.byzantines.base, x, 2.2, z));
    const gold = std({ color: 0xc9a24a, roughness: .35, metalness: .75 }, 'dome'); g.add(mesh(new THREE.SphereGeometry(2.1, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), gold, 0, 3.6, 0)); g.add(mesh(new THREE.CylinderGeometry(2.15, 2.15, .4, 24), CS.byzantines.base, 0, 3.55, 0));
    for (const x of [-2, 2]) g.add(mesh(new THREE.SphereGeometry(.9, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), gold, x, 3.6, 1.7));
    g.add(mesh(new THREE.BoxGeometry(.14, 1.1, .14), M.gold, 0, 6.5, 0)); g.add(mesh(new THREE.BoxGeometry(.7, .14, .14), M.gold, 0, 6.75, 0));
    g.add(mesh(new THREE.BoxGeometry(1.2, 2.0, .2), M.darkWood, 0, 1.3, 2.4)); flagPole(g, 3.3, 0, 2.6, tc, 5); g.userData.height = 8;
  } else if (civ === 'horde') {   // Šamanský totem
    for (let k = 0; k < 3; k++) g.add(mesh(new THREE.CylinderGeometry(.3 - k * .05, .35 - k * .05, 1.4, 10), k % 2 ? M.planks : M.darkWood, 0, .8 + k * 1.3, 0));
    g.add(mesh(new THREE.ConeGeometry(.6, .9, 4), std({ color: 0xc0392b, roughness: .6 }, 'tot'), 0, 4.6, 0)); for (const s of [-1, 1]) g.add(mesh(new THREE.SphereGeometry(.14, 8, 6), M.white, s * .22, 2.4, .3)); for (let k = 0; k < 4; k++) { const hg = mesh(new THREE.CylinderGeometry(.03, .03, 1.4, 5), M.white, Math.cos(k * 1.57) * .9, 1.8, Math.sin(k * 1.57) * .9); hg.rotation.z = .3; g.add(hg); }
    flagPole(g, 1.6, 0, 1.2, tc, 5); g.userData.height = 5.4;
  } else {   // Království: Kovárna
    g.add(box(6, .3, 5, M.paving, 0, -.05, 0, 2)); g.add(box(4.6, 2.4, 3.6, M.stoneWall, -.2, 1.4, -.2, 2.2)); const rf = roofGable(4.6, 3.6, 1.4, M.roofB, .5, .25); rf.position.set(-.2, 2.6, -.2); g.add(rf);
    g.add(box(1.0, .7, .6, M.darkSteel, 2.6, .5, 1.2, 1)); g.add(mesh(new THREE.BoxGeometry(.8, .12, .3), M.darkSteel, 2.6, .95, 1.2)); g.add(box(.5, .5, .5, M.rock, 2.8, 1.1, 2.0, 1));
    const em = std({ color: 0xff7a20, emissive: 0xff5a10, emissiveIntensity: 1.6, roughness: .6 }, 'ember'); g.add(mesh(new THREE.BoxGeometry(.5, .08, .4), em, 0, .85, 2.0)); chimney(g, -1.8, 3.2, -.8, 2.2);
    flagPole(g, -3.0, 0, 2.0, tc, 4.5); g.userData.height = 6; g.userData.smoke = V3(-1.8, 6, -.8);
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
export function makeBuilding(kind, team = 0, civ = 'kingdom') {
  if (kind === 'special') return makeSpecial(civ, team);
  if (civ === 'horde' && kind !== 'farm') return makeHorde(kind, team);
  if (CS[civ] && kind !== 'farm') return civStyle(makeBuildingBase(kind, team), kind, civ, team);
  return makeBuildingBase(kind, team);
}
function makeBuildingBase(kind, team = 0) {
  const g = new THREE.Group(); g.userData.parts = [];
  const tc = teamColor(team);
  if (kind === 'house') {
    const w = 5.2, d = 4.4, H = 2.7; g.add(box(w + .5, .8, d + .5, M.paving, 0, -.05, 0, 2)); g.add(box(w, H, d, M.plaster, 0, .35 + H / 2, 0, 2.6)); g.add(box(w + .14, 1.0, d + .14, M.stoneWall, 0, .35 + .5, 0, 2.2));
    const wall = new THREE.Group(); wall.position.y = .35; g.add(wall); timberFace(wall, w, H, d / 2 + .02, 1); timberFace(wall, w, H, -d / 2 - .02, -1);
    for (const s of [1, -1]) for (const x of [-d / 2, d / 2]) wall.add(box(.2, H, .2, M.darkWood, s * (w / 2 + .02), H / 2, x, 1.2));
    windowAt(wall, -1.5, 1.5, d / 2 + .04, 1); windowAt(wall, 1.6, 1.5, d / 2 + .04, 1); windowAt(wall, 0, 1.5, -d / 2 - .04, -1);
    wall.add(box(1.05, 1.9, .14, M.darkWood, .15, .95, d / 2 + .08, 1)); wall.add(mesh(new THREE.SphereGeometry(.05, 8, 6), M.gold, .55, .95, d / 2 + .17));
    const roof = roofGable(w, d, 2.2, team ? M.roofB : M.roofO, .75, .3); roof.position.y = .35 + H; g.add(roof); chimney(g, w / 2 - 1.0, .35 + H + .6, -.5, 1.8);
    g.userData.height = 5.2; g.userData.smoke = V3(w / 2 - 1.0, .35 + H + 2.5, -.5);
  } else if (kind === 'barracks') {
    const w = 8.6, d = 6.4, H = 3.3; g.add(box(w + .6, .9, d + .6, M.paving, 0, -.05, 0, 2)); g.add(box(w, H, d, M.stoneWall, 0, .4 + H / 2, 0, 2.4));
    const wall = new THREE.Group(); wall.position.y = .4; g.add(wall);
    for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) wall.add(box(.7, H + .1, .7, M.paving, x, H / 2, z, 1.4));
    wall.add(box(1.9, 2.5, .3, M.darkWood, 0, 1.25, d / 2 + .1, 1)); wall.add(box(2.4, .25, .5, M.paving, 0, 2.65, d / 2 + .1, 1.4)); wall.add(box(.1, 2.5, .34, M.steel, 0, 1.25, d / 2 + .12));
    for (const x of [-3, 3]) windowAt(wall, x, 1.9, d / 2 + .04, 1, 1.1); for (const x of [-2.4, 2.4]) windowAt(wall, x, 1.9, -d / 2 - .04, -1, 1.1);
    for (const x of [-2.2, 2.2]) { const sh = mesh(new THREE.CylinderGeometry(.5, .5, .1, 20), std({ color: tc, roughness: .6 }), x, 1.1, d / 2 + .16); sh.rotation.x = Math.PI / 2; wall.add(sh); const r = mesh(new THREE.TorusGeometry(.5, .05, 8, 24), M.steel, x, 1.1, d / 2 + .2); wall.add(r); }
    const roof = roofGable(w, d, 2.3, team ? M.roofB : M.roofG, .6); roof.position.y = .4 + H; g.add(roof);
    flagPole(g, w / 2 + .6, .4, d / 2 + .6, tc, 5.2); chimney(g, -w / 2 + 1.2, .4 + H + .8, -.8, 2.2);
    for (let k = 0; k < 3; k++) { const sp = mesh(new THREE.CylinderGeometry(.03, .03, 2.2, 6), M.darkWood, -w / 2 - .5, 1.1, -1 + k * .5); sp.rotation.z = .12; g.add(sp); const tip = mesh(new THREE.ConeGeometry(.06, .3, 6), M.steel, -w / 2 - .5 - .12, 2.3, -1 + k * .5); g.add(tip); }
    g.userData.height = 7; g.userData.smoke = V3(-w / 2 + 1.2, .4 + H + 3.2, -.8);
  } else if (kind === 'tc') {
    const w = 8.8, d = 7.6, H = 3.5; g.add(box(w + .8, 1.0, d + .8, M.paving, 0, -.1, 0, 2)); g.add(box(w, H, d, M.plaster, 0, .4 + H / 2, 0, 2.8)); g.add(box(w + .16, 1.2, d + .16, M.stoneWall, 0, .4 + .6, 0, 2.2));
    const wall = new THREE.Group(); wall.position.y = .4; g.add(wall); timberFace(wall, w, H, d / 2 + .02, 1); timberFace(wall, w, H, -d / 2 - .02, -1);
    for (const s of [1, -1]) for (const x of [-d / 2, 0, d / 2]) wall.add(box(.22, H, .22, M.darkWood, s * (w / 2 + .02), H / 2, x, 1.2));
    for (const x of [-3, -1.9, 1.9, 3]) windowAt(wall, x, 2.1, d / 2 + .05, 1, 1.05); for (const x of [-3, 0, 3]) windowAt(wall, x, 2.1, -d / 2 - .05, -1, 1.05);
    wall.add(box(2.1, 2.5, .16, M.darkWood, 0, 1.25, d / 2 + .1, 1)); wall.add(box(2.6, .2, .3, M.darkWood, 0, 2.55, d / 2 + .12, 1)); wall.add(mesh(new THREE.TorusGeometry(.2, .05, 8, 16), M.gold, .55, 1.2, d / 2 + .22));
    const roof = roofGable(w, d, 2.5, team ? M.roofB : M.roofR, .7, .28); roof.position.y = .4 + H; g.add(roof);
    const tw = 3.2, th = 4.6, tower = new THREE.Group(); tower.position.set(0, .4 + H + .6, -d * .12); g.add(tower);
    tower.add(box(tw, th, tw, M.stoneWall, 0, th / 2, 0, 2.2)); for (const x of [-1, 1]) for (const z of [-1, 1]) tower.add(box(.26, th, .26, M.darkWood, x * (tw / 2), th / 2, z * (tw / 2), 1.2));
    for (const s of [1, -1]) { windowAt(tower, 0, th * .55, s * (tw / 2 + .03), s, 1.1); const ww = new THREE.Group(); ww.rotation.y = Math.PI / 2; ww.position.set(0, 0, 0); tower.add(ww); windowAt(ww, 0, th * .55, s * (tw / 2 + .03), s, 1.1); }
    tower.add(box(tw + .5, .35, tw + .5, M.paving, 0, th + .17, 0, 1.4));
    for (const sd of [0, 1, 2, 3]) for (const k of [-1, 0, 1]) { const mx = k * (tw * .42), mz = (tw + .5) / 2 - .2; const m = box(.55, .7, .4, M.paving, 0, th + .7, 0, 1.2); m.rotation.y = sd * Math.PI / 2; m.position.set(Math.cos(sd * Math.PI / 2) * mx + Math.sin(sd * Math.PI / 2) * mz, th + .7, -Math.sin(sd * Math.PI / 2) * mx + Math.cos(sd * Math.PI / 2) * mz); tower.add(m); }
    const fl = flagPole(tower, 0, th + .35, 0, tc, 3.6); void fl;
    chimney(g, -w / 2 + 1.3, .4 + H + 1.0, .5, 2.4); chimney(g, w / 2 - 1.3, .4 + H + 1.0, .5, 2.0);
    for (const x of [-w / 2 - .7, w / 2 + .7]) { g.add(mesh(new THREE.CylinderGeometry(.3, .34, .7, 12), M.planks, x, .3, d / 2 - .4)); }
    g.userData.height = 13; g.userData.smoke = V3(-w / 2 + 1.3, .4 + H + 4.4, .5);
  } else if (kind === 'wall') {
    g.add(box(1.1, 3.0, 1.1, M.stoneWall, 0, 1.5, 0, 2)); g.add(box(1.35, .3, 1.35, M.paving, 0, 3.1, 0, 1.4)); for (const [x, z] of [[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]]) g.add(box(.3, .35, .3, M.paving, x, 3.4, z, 1.2));
    const arms = []; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = new THREE.Group(); const L = 1.5, ox = dx * (.55 + L / 2 - .05), oz = dz * (.55 + L / 2 - .05); const w = dx ? L : .8, d = dx ? .8 : L; a.add(box(w, 2.5, d, M.stoneWall, ox, 1.25, oz, 2)); a.add(box(dx ? L : 1.0, .22, dx ? 1.0 : L, M.paving, ox, 2.6, oz, 1.4)); for (let k = -1; k <= 1; k += 2) a.add(box(dx ? .3 : .28, .4, dx ? .28 : .3, M.paving, ox + (dx ? k * .5 : 0), 2.9, oz + (dx ? 0 : k * .5), 1.2)); a.visible = false; g.add(a); arms.push(a); }
    g.userData.arms = arms; g.userData.height = 3.6;
  } else if (kind === 'tower') {
    const w = 4.2, H = 8.5; g.add(box(w + 1.0, .7, w + 1.0, M.paving, 0, -.05, 0, 2)); g.add(box(w, H, w, M.stoneWall, 0, .3 + H / 2, 0, 2.2));
    for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(box(.6, H + .1, .6, M.paving, x * w / 2, .3 + H / 2, z * w / 2, 1.4));
    for (const s of [1, -1]) { g.add(box(.2, 1.1, .12, M.glass, 0, 3.2, s * (w / 2 + .03), 1)); g.add(box(.2, 1.1, .12, M.glass, 0, 6.0, s * (w / 2 + .03), 1)); const q = box(.12, 1.1, .2, M.glass, s * (w / 2 + .03), 4.6, 0, 1); g.add(q); }
    g.add(box(1.2, 2.0, .2, M.darkWood, 0, 1.3, w / 2 + .06, 1));
    const top = .3 + H; g.add(box(w + 1.2, .45, w + 1.2, M.paving, 0, top + .2, 0, 1.4));
    for (let sd = 0; sd < 4; sd++) for (const k of [-1.7, -.57, .57, 1.7]) { const m = box(.7, .8, .45, M.paving, 0, top + .85, 0, 1.2); m.rotation.y = sd * Math.PI / 2; const mz = (w + 1.2) / 2 - .25; m.position.set(Math.cos(sd * Math.PI / 2) * k + Math.sin(sd * Math.PI / 2) * mz, top + .85, -Math.sin(sd * Math.PI / 2) * k + Math.cos(sd * Math.PI / 2) * mz); g.add(m); }
    const rf = new THREE.Mesh(new THREE.ConeGeometry(w * .55, 2.2, 4), team ? M.roofB : M.roofR); rf.rotation.y = Math.PI / 4; rf.position.y = top + 1.5; rf.castShadow = true; g.add(rf);
    flagPole(g, 0, top + 2.4, 0, tc, 3.0); g.userData.height = 13;
  } else if (kind === 'sawmill') {
    const w = 4.8, d = 3.8; g.add(box(w + .4, .25, d + .4, M.planks, 0, -.05, 0, 1.4));
    for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) g.add(box(.26, 2.6, .26, M.darkWood, x, 1.3, z, 1.2));
    const rf = roofGable(w, d, 1.2, M.planks, .55, .22); rf.position.y = 2.6; g.add(rf);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 4 - r; k++) { const lg = mesh(new THREE.CylinderGeometry(.22, .22, 2.2, 10), M.bark, -w / 2 + 1.3 + (k + r * .5) * .46, .35 + r * .4, -d / 2 + .8); lg.rotation.z = Math.PI / 2; g.add(lg); }
    g.add(box(1.8, .7, .5, M.darkWood, .9, .7, .7, 1.2)); const bl = mesh(new THREE.CylinderGeometry(.5, .5, .04, 20), M.steel, .9, 1.05, .98); bl.rotation.x = Math.PI / 2; g.add(bl);
    for (let k = 0; k < 4; k++) g.add(box(2.2, .12, .3, M.planks, 1.6, .15 + k * .13, -1.0 + (k % 2) * .1, 1));
    g.userData.height = 4.3;
  } else if (kind === 'mine') {
    const mound = mesh(new THREE.SphereGeometry(2.2, 14, 10), M.rock, 0, .2, -.4); mound.scale.set(1.2, .8, 1); g.add(mound);
    g.add(box(1.5, 1.6, .3, M.glass, 0, .8, 1.0, 1)); for (const x of [-.95, .95]) g.add(box(.22, 2.0, .22, M.darkWood, x, 1.0, 1.0, 1.2)); g.add(box(2.4, .26, .28, M.darkWood, 0, 2.05, 1.0, 1.2));
    const cart = new THREE.Group(); cart.position.set(1.8, .2, 1.6); cart.add(box(1.0, .5, .7, M.planks, 0, .5, 0, 1)); for (const x of [-.35, .35]) for (const z of [-.4, .4]) { const wh = mesh(new THREE.CylinderGeometry(.18, .18, .08, 12), M.steel, x, .2, z); wh.rotation.x = Math.PI / 2; cart.add(wh); } for (let k = 0; k < 5; k++) cart.add(mesh(new THREE.DodecahedronGeometry(.14 + (k % 2) * .05), M.gold, -.3 + k * .15, .85, (k % 3 - 1) * .12)); g.add(cart);
    for (let k = 0; k < 5; k++) g.add(mesh(new THREE.DodecahedronGeometry(.3 + (k % 3) * .12, 0), M.rock, -2 + k * .55, .2, 1.5 + (k % 2) * .4));
    g.userData.height = 3.2;
  } else if (kind === 'range') {
    const w = 7.4, d = 4.6; g.add(box(w + .4, .3, d + .4, M.paving, 0, -.05, 0, 2));
    g.add(box(w, 2.3, .3, M.planks, 0, 1.3, -d / 2 + .15, 1.4)); for (const x of [-w / 2, w / 2]) g.add(box(.3, 2.3, d, M.planks, x, 1.3, 0, 1.4));
    for (const x of [-w / 2 + .3, 0, w / 2 - .3]) g.add(box(.26, 2.5, .26, M.darkWood, x, 1.35, d / 2 - .2, 1.2));
    const rf = roofGable(w, d, 1.5, M.thatch, .6, .3); rf.position.y = 2.5; g.add(rf);
    for (const x of [-2.2, 2.2]) { const tg = new THREE.Group(); tg.position.set(x, 0, 6.0 - d / 2 - 2.0); tg.add(box(.14, 1.8, .14, M.darkWood, 0, .9, 0, 1.2)); for (const [r2, col] of [[.62, 0xe8e0c8], [.46, 0x9a2a2a], [.3, 0xe8e0c8], [.14, 0x9a2a2a]]) { const rn = mesh(new THREE.CylinderGeometry(r2, r2, .08, 20), std({ color: col, roughness: .85 }), 0, 1.5, .08); rn.rotation.x = Math.PI / 2; tg.add(rn); } g.add(tg); }
    for (let k = 0; k < 3; k++) { const hb = mesh(new THREE.CylinderGeometry(.4, .4, .5, 14), M.straw, -w / 2 - .9, .25, -1 + k * .9); hb.rotation.x = Math.PI / 2; g.add(hb); }
    flagPole(g, w / 2 + .5, 0, d / 2 + .3, tc, 4.6); g.userData.height = 5.6;
  } else if (kind === 'stable') {
    const w = 8.2, d = 5.6, H = 2.7; g.add(box(w + .5, .3, d + .5, M.paving, 0, -.05, 0, 2)); g.add(box(w, H, d, M.planks, 0, .15 + H / 2, 0, 1.6));
    for (const x of [-w / 2, 0, w / 2]) g.add(box(.3, H, .3, M.darkWood, x, .15 + H / 2, d / 2 + .02, 1.2));
    for (const x of [-2.6, 2.6]) { g.add(box(2.0, 2.0, .16, M.darkWood, x, 1.15, d / 2 + .1, 1)); g.add(box(.12, 2.0, .2, M.steel, x, 1.15, d / 2 + .14)); }
    const rf = roofGable(w, d, 2.3, team ? M.roofB : M.roofR, .7, .28); rf.position.y = .15 + H; g.add(rf);
    for (const [x, z, sx, sz] of [[0, d / 2 + 2.4, w, .1], [-w / 2 - .1, d / 2 + 1.2, .1, 2.4], [w / 2 + .1, d / 2 + 1.2, .1, 2.4]]) g.add(box(sx, .9, sz, M.darkWood, x, .6, z, 1));
    for (let k = 0; k < 3; k++) { const hb = mesh(new THREE.CylinderGeometry(.4, .4, .6, 14), M.straw, -w / 2 - .9, .3, -1.2 + k * 1.0); hb.rotation.x = Math.PI / 2; g.add(hb); }
    g.add(box(2.0, .4, .5, M.planks, 1.2, .5, d / 2 + 1.4, 1));
    flagPole(g, w / 2 + .5, 0, -d / 2 - .3, tc, 5.0); chimney(g, -w / 2 + 1.2, .15 + H + .8, -.8, 2.0); g.userData.height = 6.6; g.userData.smoke = V3(-w / 2 + 1.2, .15 + H + 3, -.8);
  } else {   // farm – políčko 6×6 m
    const s = 5.6; g.add(box(s, .22, s, M.soil, 0, .02, 0, 1.6));
    for (let k = 0; k < 8; k++) g.add(box(s - .4, .12, .22, M.soil, 0, .2, -s / 2 + .5 + k * (s - 1) / 7, 1));
    const crop = new THREE.InstancedMesh(new THREE.ConeGeometry(.11, .8, 5), M.wheat, 8 * 14); crop.castShadow = true;
    const m4 = new THREE.Matrix4(), r = mulberry32(9); let q = 0;
    for (let k = 0; k < 8; k++) for (let c = 0; c < 14; c++) { m4.compose(V3(-s / 2 + .6 + c * (s - 1.2) / 13 + (r() - .5) * .1, .5, -s / 2 + .5 + k * (s - 1) / 7 + (r() - .5) * .1), new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - .5) * .3, 0, (r() - .5) * .3)), V3(1, .8 + r() * .5, 1)); crop.setMatrixAt(q++, m4); }
    g.add(crop); g.userData.crop = crop;
    for (const [x, z, w2, d2] of [[0, s / 2, s, .12], [0, -s / 2, s, .12], [s / 2, 0, .12, s], [-s / 2, 0, .12, s]]) g.add(box(w2, .4, d2, M.darkWood, x, .3, z, 1));
    g.userData.height = 1.2;
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/* ---------- postavy ---------- */
const capsule = (r, l, mat, x = 0, y = 0, z = 0) => mesh(new THREE.CapsuleGeometry(r, l, 4, 10), mat, x, y, z);
function pivot(parent, x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }
const clothMat = {};
const MAIL = std({ color: 0x5a5e63, roughness: .78, metalness: .5 }, 'mail');
const cm = (hex, rough = .9) => clothMat[hex + rough] || (clothMat[hex + rough] = std({ color: hex, roughness: rough }));

function shieldGeo() { const s = new THREE.Shape(); s.moveTo(-.3, .38); s.lineTo(.3, .38); s.lineTo(.3, .02); s.quadraticCurveTo(.28, -.3, 0, -.5); s.quadraticCurveTo(-.28, -.3, -.3, .02); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: .06, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 2 }); g.translate(0, 0, -.03); return g; }

export function createRig(type, team = 0, variant = 0, civ = 'kingdom') {
  const root = new THREE.Group(), tc = teamColor(team), R = { root, type, tools: {} };
  const hip = pivot(root, 0, .95, 0); R.hip = hip;
  const torso = pivot(hip, 0, 0, 0); R.torso = torso;
  const legs = [], arms = [];
  const metal = type === 'knight', pants = type === 'villager' ? cm([0x5b4a38, 0x4d5a40, 0x59473a][variant % 3]) : type === 'archer' ? cm(0x4a3f2c) : M.darkSteel;
  const body = type === 'villager' ? cm([0xb69a62, 0x8a6b4a, 0x6b7f93, 0xa5714a][variant % 4]) : type === 'archer' ? cm(0x4f7a3f) : MAIL;
  for (const s of [-1, 1]) {
    const th = pivot(hip, s * .1, 0, 0), thigh = capsule(.082, .3, pants, 0, -.22, 0); th.add(thigh);
    const sh = pivot(th, 0, -.44, 0), shin = capsule(.07, .3, metal ? MAIL : pants, 0, -.22, 0); sh.add(shin);
    const foot = mesh(new THREE.BoxGeometry(.11, .08, .26), M.leather, 0, -.45, .06); sh.add(foot);
    if (metal) { th.add(mesh(new THREE.SphereGeometry(.09, 10, 8), M.steel, 0, -.44, .02)); }
    legs.push({ th, sh });
  }
  R.legs = legs;
  const chestH = .52; torso.add(capsule(.19, .24, body, 0, .3, 0));
  if (type === 'villager') { torso.add(mesh(new THREE.CylinderGeometry(.2, .24, .3, 14), body, 0, .08, 0)); torso.add(mesh(new THREE.CylinderGeometry(.205, .205, .05, 14), M.leather, 0, .2, 0)); }
  if (type === 'archer') { torso.add(mesh(new THREE.CylinderGeometry(.2, .25, .32, 14), body, 0, .08, 0)); torso.add(mesh(new THREE.CylinderGeometry(.205, .205, .06, 14), M.leather, 0, .2, 0)); const sash = mesh(new THREE.BoxGeometry(.06, .5, .38), cm(tc), 0, .34, 0); sash.rotation.z = .6; torso.add(sash); }
  if (metal) {
    torso.add(mesh(new THREE.CylinderGeometry(.22, .26, .34, 16), cm(tc, .7), 0, .02, 0));   // tabard
    const front = mesh(new THREE.BoxGeometry(.3, .6, .03), cm(tc, .85), 0, .25, .2); torso.add(front); torso.add(mesh(new THREE.BoxGeometry(.3, .6, .03), cm(tc, .85), 0, .25, -.2));
    const cross = mesh(new THREE.BoxGeometry(.05, .4, .03), M.white, 0, .3, .215); torso.add(cross); torso.add(mesh(new THREE.BoxGeometry(.2, .05, .03), M.white, 0, .38, .215));
    torso.add(mesh(new THREE.TorusGeometry(.2, .03, 8, 20), M.leather, 0, .2, 0)).rotation.x = Math.PI / 2;
    const cape = mesh(new THREE.BoxGeometry(.4, .75, .03), cm(tc, .85), 0, -.05, -.24); cape.rotation.x = .08; torso.add(cape);
  }
  for (const s of [-1, 1]) {
    const sh = pivot(torso, s * .24, chestH, 0), up = capsule(.063, .22, type === 'villager' ? body : metal ? MAIL : body, 0, -.17, 0); sh.add(up);
    const el = pivot(sh, 0, -.32, 0), fo = capsule(.052, .2, metal ? MAIL : M.skin, 0, -.14, 0); el.add(fo);
    if (type === 'villager') el.add(mesh(new THREE.CylinderGeometry(.06, .06, .1, 10), body, 0, -.04, 0));
    const hand = pivot(el, 0, -.28, 0); hand.add(mesh(new THREE.SphereGeometry(.055, 10, 8), metal ? M.darkSteel : M.skin));
    if (metal) sh.add(mesh(new THREE.SphereGeometry(.085, 12, 10), MAIL, s * .03, .03, 0));
    arms.push({ sh, el, hand });
  }
  R.arms = arms;
  const neck = pivot(torso, 0, .72, 0); R.head = neck;
  neck.add(mesh(new THREE.CylinderGeometry(.06, .07, .1, 8), M.skin, 0, -.02, 0));
  if (type === 'knight') {
    neck.add(mesh(new THREE.SphereGeometry(.105, 16, 12), M.skin, 0, .1, .01));
    const coif = mesh(new THREE.SphereGeometry(.135, 16, 12), MAIL, 0, .1, -.02); coif.scale.set(1, 1.05, 1); neck.add(coif); neck.add(mesh(new THREE.SphereGeometry(.098, 14, 10), M.skin, 0, .09, .045));
    const helm = mesh(new THREE.SphereGeometry(.15, 18, 14, 0, Math.PI * 2, 0, Math.PI * .5), M.darkSteel, 0, .15, 0); helm.scale.set(.98, 1.15, 1.06); neck.add(helm);
    neck.add(mesh(new THREE.BoxGeometry(.028, .12, .022), M.darkSteel, 0, .12, .148)); neck.add(mesh(new THREE.TorusGeometry(.148, .016, 6, 20), M.darkSteel, 0, .155, 0)).rotation.x = Math.PI / 2;
  } else {
    neck.add(mesh(new THREE.SphereGeometry(.105, 16, 12), M.skin, 0, .1, 0)); neck.add(mesh(new THREE.SphereGeometry(.108, 14, 10, 0, 6.3, 0, 1.2), cm([0x46301f, 0x2a1d14, 0x7a5a30][variant % 3]), 0, .11, -.01));
    for (const s of [-1, 1]) neck.add(mesh(new THREE.SphereGeometry(.014, 6, 6), M.leather, s * .04, .11, .098));
    if (type === 'villager') { neck.add(mesh(new THREE.CylinderGeometry(.2, .2, .02, 18), M.straw, 0, .17, 0)); neck.add(mesh(new THREE.CylinderGeometry(.08, .1, .1, 12), M.straw, 0, .22, 0)); }
    else { const hood = mesh(new THREE.SphereGeometry(.125, 14, 10, 0, 6.3, 0, 1.55), cm(0x35552f), 0, .11, -.005); neck.add(hood); neck.add(mesh(new THREE.TorusGeometry(.11, .015, 6, 16), cm(tc), 0, .13, 0)).rotation.x = Math.PI / 2; const f = mesh(new THREE.CapsuleGeometry(.012, .16, 3, 5), M.white, .08, .22, -.04); f.rotation.z = -.9; neck.add(f); }
  }
  /* nástroje v pravé ruce */
  const hr = arms[1].hand, tools = {};
  const mk = (name, build) => { const g = new THREE.Group(); build(g); g.visible = false; hr.add(g); tools[name] = g; };
  const haft = (g, l) => { const h = mesh(new THREE.CylinderGeometry(.02, .025, l, 8), M.planks, 0, -l * .28 + .1, 0); g.add(h); };
  mk('axe', g => { haft(g, .85); g.add(mesh(new THREE.BoxGeometry(.04, .13, .2), M.steel, 0, -.62, .1)); g.rotation.x = -.15; });
  mk('pick', g => { haft(g, .85); const h = mesh(new THREE.BoxGeometry(.04, .05, .5), M.darkSteel, 0, -.62, 0); g.add(h); });
  mk('hoe', g => { haft(g, 1.0); g.add(mesh(new THREE.BoxGeometry(.04, .14, .17), M.darkSteel, 0, -.78, .08)); });
  mk('hammer', g => { haft(g, .55); g.add(mesh(new THREE.BoxGeometry(.09, .09, .18), M.darkSteel, 0, -.38, 0)); });
  mk('sword', g => { g.add(mesh(new THREE.BoxGeometry(.045, .85, .012), M.steel, 0, -.55, 0)); g.add(mesh(new THREE.BoxGeometry(.28, .03, .04), M.gold, 0, -.11, 0)); g.add(mesh(new THREE.CylinderGeometry(.018, .018, .13, 8), M.leather, 0, -.03, 0)); g.add(mesh(new THREE.SphereGeometry(.03, 8, 6), M.gold, 0, .04, 0)); g.rotation.x = -.2; });
  R.tools = tools;
  if (type === 'knight') {   // štít na levé ruce
    const sh = mesh(shieldGeo(), M.steel, .12, -.2, .04), face = mesh(shieldGeo(), cm(tc, .55), .12, -.2, .062); face.scale.set(.86, .86, .5); const cr = mesh(new THREE.BoxGeometry(.07, .62, .02), M.white, .12, -.17, .085), cr2 = mesh(new THREE.BoxGeometry(.4, .07, .02), M.white, .12, -.12, .085);
    for (const o of [sh, face, cr, cr2]) { o.rotation.y = Math.PI / 2; arms[0].el.add(o); }
    // zbroj rukou: lokty
    R.shield = sh;
  }
  if (type === 'archer') {
    const bow = new THREE.Group(); const pts = []; for (let k = 0; k <= 12; k++) { const t = k / 12 * 2 - 1; pts.push(V3(0, t * .62, -.12 * (1 - t * t))); }
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, .018, 6); bow.add(mesh(tube, M.planks)); const str = mesh(new THREE.CylinderGeometry(.004, .004, 1.24, 4), M.white, 0, 0, .0); bow.add(str); R.string = str;
    bow.position.set(0, -.08, .05); bow.rotation.y = 0; arms[0].hand.add(bow); R.bow = bow;
    const q = new THREE.Group(); q.position.set(-.05, .3, -.24); q.rotation.z = .35; torso.add(q); q.add(capsule(.07, .4, M.leather, 0, 0, 0)); for (let k = 0; k < 4; k++) { const f = mesh(new THREE.CylinderGeometry(.012, .012, .2, 5), M.planks, (k - 1.5) * .03, .3, 0); q.add(f); q.add(mesh(new THREE.SphereGeometry(.02, 5, 4), M.white, (k - 1.5) * .03, .42, 0)); }
    const arrow = new THREE.Group(); arrow.add(mesh(new THREE.CylinderGeometry(.008, .008, .7, 5), M.planks, 0, 0, 0)); arrow.add(mesh(new THREE.ConeGeometry(.02, .07, 5), M.steel, 0, .38, 0)); arrow.visible = false; arrow.rotation.x = Math.PI / 2; arrows: { arms[1].hand.add(arrow); } R.nock = arrow;
  }
  if (type === 'villager') { const sack = mesh(new THREE.SphereGeometry(.2, 12, 10), cm(0x8a7a52, .95), 0, .25, -.27); sack.scale.set(1, 1.1, .8); sack.visible = false; torso.add(sack); R.sack = sack; }
  if (civ !== 'kingdom') dressRig(R, type, civ, tc);
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return R;
}

function dressRig(R, type, civ, tc) {
  const { torso, head, arms } = R, hair = cm(0xd8b868), br = cm(0x6b4a2a, .95);
  if (civ === 'vikings') {
    if (type === 'knight') {
      torso.add(mesh(new THREE.CylinderGeometry(.27, .3, .1, 14), br, 0, .6, 0)); torso.add(mesh(new THREE.TorusGeometry(.26, .07, 8, 16), br, 0, .62, 0)).rotation.x = Math.PI / 2;
      head.add(mesh(new THREE.ConeGeometry(.13, .2, 12), M.steel, 0, .31, 0)); head.add(mesh(new THREE.BoxGeometry(.2, .14, .26), hair, 0, .02, .09)); for (const s of [-1, 1]) { const hn = mesh(new THREE.ConeGeometry(.03, .22, 6), M.white, s * .15, .26, 0); hn.rotation.z = -s * .6; head.add(hn); }
      if (R.shield) { R.shield.geometry = new THREE.CircleGeometry(.4, 20); R.shield.material = cm(tc, .6); R.shield.scale.set(.85, .85, .85); const bs = mesh(new THREE.SphereGeometry(.07, 10, 8), M.steel, 0, 0, .02); R.shield.add(bs); }
    } else if (type === 'archer') { head.add(mesh(new THREE.BoxGeometry(.18, .16, .22), cm(0xb07a3a), 0, .0, .09)); torso.add(mesh(new THREE.CylinderGeometry(.27, .3, .08, 12), br, 0, .58, 0)); }
    else { head.add(mesh(new THREE.BoxGeometry(.18, .12, .2), cm(0x9a5a2a), 0, .02, .09)); }
  } else if (civ === 'scots') {
    const kilt = tartanMat();
    torso.add(mesh(new THREE.CylinderGeometry(.25, .38, .42, 14), kilt, 0, -.12, 0));
    const sash = mesh(new THREE.BoxGeometry(.08, .75, .4), kilt, 0, .3, 0); sash.rotation.z = .65; torso.add(sash);
    if (type === 'knight') { head.add(mesh(new THREE.SphereGeometry(.14, 14, 8, 0, 6.3, 0, 1.0), cm(0x1c2f58), 0, .17, 0)).scale.y = .6; head.add(mesh(new THREE.BoxGeometry(.06, .22, .02), cm(0x2a5a9a), 0, .02, .1)); head.add(mesh(new THREE.BoxGeometry(.2, .16, .08), cm(0xb9602a), 0, -.01, .11)); }
    else if (type === 'archer') { head.add(mesh(new THREE.SphereGeometry(.14, 12, 8, 0, 6.3, 0, 1.0), cm(0x1c4a78), 0, .17, 0)).scale.y = .55; }
  } else if (civ === 'byzantines') {
    if (type === 'knight') {
      const gold = std({ color: 0xc9a24a, roughness: .4, metalness: .7 }, 'gld'); torso.add(mesh(new THREE.CylinderGeometry(.215, .245, .36, 16), gold, 0, .35, 0)).scale.set(1.04, 1, 1.1);
      const cr = mesh(new THREE.BoxGeometry(.04, .2, .32), cm(0xa02838), 0, .36, 0); head.add(cr); head.add(mesh(new THREE.CylinderGeometry(.15, .15, .05, 14), gold, 0, .22, 0));
      if (R.shield) { R.shield.geometry = new THREE.CircleGeometry(.4, 20); R.shield.material = gold; R.shield.scale.set(.85, .85, .85); }
    } else if (type === 'archer') { head.add(mesh(new THREE.SphereGeometry(.13, 12, 8, 0, 6.3, 0, 1.2), cm(0x6a2a7a), 0, .15, 0)); torso.add(mesh(new THREE.CylinderGeometry(.27, .3, .1, 12), cm(0xc9a24a), 0, .6, 0)); }
    else { head.add(mesh(new THREE.SphereGeometry(.13, 12, 8, 0, 6.3, 0, 1.3), cm(0xe8e0d0), 0, .14, 0)); }
  }
}
let _tm; const tartanMat = () => _tm || (_tm = std({ map: stripeTex('#2d5a3a', '#1c3a6e', '#e8e0c0'), roughness: .9 }, 'tartanU'));

/* ---------- animace (úhly v radiánech) ---------- */
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function poseRig(R, anim, t, o = {}) {
  const { hip, torso, legs, arms, head } = R, [aL, aR] = arms, kn = R.type === 'knight';
  const zero = () => { for (const l of legs) { l.th.rotation.set(0, 0, 0); l.sh.rotation.set(0, 0, 0); } for (const a of arms) { a.sh.rotation.set(0, 0, 0); a.el.rotation.set(0, 0, 0); } torso.rotation.set(0, 0, 0); hip.position.y = .95; hip.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0); };
  zero();
  for (const k in R.tools) R.tools[k].visible = false;
  if (R.sack) R.sack.visible = !!o.carry; if (R.nock) R.nock.visible = false;
  if (R.string) { R.string.scale.set(1, 1, 1); R.string.position.z = 0; }
  const P = t * Math.PI * 2, restArm = kn ? .12 : .08;
  if (anim === 'idle') {
    const b = Math.sin(P); torso.scale.y = 1 + b * .01; hip.position.y = .95 + b * .006; for (const a of arms) { a.sh.rotation.x = Math.sin(P + 1) * .03; a.sh.rotation.z = (a === aL ? 1 : -1) * restArm; a.el.rotation.x = -.15; } head.rotation.y = Math.sin(P * .5) * .15;
    legs[0].th.rotation.z = .02; legs[1].th.rotation.z = -.02;
    if (kn) { R.tools.sword.visible = true; aR.sh.rotation.x = -.1; } if (R.bow) { aL.sh.rotation.x = -.15; }
    if (R.type === 'villager' && o.carry) { aL.sh.rotation.x = .15; }
  } else if (anim === 'walk') {
    const s = Math.sin(P), c = Math.cos(P); hip.position.y = .95 - Math.abs(c) * .035; hip.rotation.y = s * .06; torso.rotation.y = -s * .1;
    legs[0].th.rotation.x = s * .62; legs[1].th.rotation.x = -s * .62; legs[0].sh.rotation.x = Math.max(0, -Math.cos(P + .5)) * .95 + .08; legs[1].sh.rotation.x = Math.max(0, Math.cos(P + .5)) * .95 + .08;
    aL.sh.rotation.x = -s * .5; aR.sh.rotation.x = s * .5; aL.el.rotation.x = -.35 - Math.max(0, -s) * .3; aR.el.rotation.x = -.35 - Math.max(0, s) * .3; aL.sh.rotation.z = restArm; aR.sh.rotation.z = -restArm;
    torso.rotation.x = .05 + (o.carry ? .1 : 0);
    if (kn) { R.tools.sword.visible = true; aR.sh.rotation.x = s * .25; } if (R.bow) { aL.sh.rotation.x = -.5; aL.el.rotation.x = -.5; }
  } else if (anim === 'work') {
    // t je fáze 0..1, dopad je v 0.5
    const kind = o.tool || 'axe', tool = R.tools[kind]; if (tool) tool.visible = true;
    const sw = t < .35 ? sm(0, .35, t) : t < .5 ? 1 - sm(.35, .5, t) * 1.0 : 0; const hitp = sm(.35, .52, t) * (1 - sm(.55, .85, t));
    const up = (t < .35 ? sm(0, .35, t) : t < .52 ? 1 - sm(.35, .52, t) : 1 - sm(.52, 1, t) * 0 - sm(.52, 1, t)); void sw;
    if (kind === 'hammer') { const k = Math.sin(P * 2) * .5 + .5; aR.sh.rotation.x = -1.1 - k * .8; aR.el.rotation.x = -.7 + k * .5; aL.sh.rotation.x = -.5; torso.rotation.x = .25 + k * .08; legs[0].th.rotation.x = .15; legs[1].th.rotation.x = -.2; }
    else if (kind === 'hoe') { aR.sh.rotation.x = -.5 - up * 1.6; aL.sh.rotation.x = -.5 - up * 1.4; aR.el.rotation.x = -.35; aL.el.rotation.x = -.35; torso.rotation.x = .5 - up * .2 + hitp * .3; hip.position.y = .91; legs[0].th.rotation.x = .3; legs[1].th.rotation.x = -.3; legs[0].sh.rotation.x = .3; legs[1].sh.rotation.x = .15; }
    else { aR.sh.rotation.x = -.5 - up * 2.1; aL.sh.rotation.x = -.5 - up * 1.9; aR.sh.rotation.z = -.1; aL.sh.rotation.z = .1; aR.el.rotation.x = -.5 + up * .2; aL.el.rotation.x = -.5 + up * .2; torso.rotation.x = .15 + (1 - up) * .35; torso.rotation.y = -.15 * up; legs[0].th.rotation.x = .25; legs[1].th.rotation.x = -.25; legs[0].sh.rotation.x = .2; hip.position.y = .93; }
  } else if (anim === 'attack') {
    if (kn) {
      R.tools.sword.visible = true; const w = sm(0, .45, t), s = sm(.45, .62, t), r = sm(.62, 1, t);
      aR.sh.rotation.x = -.2 - w * 2.4 + s * 2.4 * 1.0 + r * .2 - (1 - r) * 0; aR.sh.rotation.x = -.3 - w * 2.5 + s * 3.0 - r * .3; aR.el.rotation.x = -.5 - w * .4 + s * .5; aR.sh.rotation.z = -.1 - w * .3 + s * .3;
      aL.sh.rotation.x = -.9; aL.el.rotation.x = -.6; torso.rotation.y = .25 * w - .65 * s + .4 * r; torso.rotation.x = .1 + .25 * s - .2 * r; legs[0].th.rotation.x = .45; legs[1].th.rotation.x = -.35; legs[0].sh.rotation.x = .25; hip.position.y = .92;
    } else {   // lučištník
      const pull = t < .6 ? sm(0, .6, t) : Math.max(0, 1 - (t - .6) / .1); R.nock.visible = t < .62; hip.position.y = .94; torso.rotation.y = -.9; head.rotation.y = .85;
      aL.sh.rotation.x = -1.55; aL.sh.rotation.z = .08; aL.el.rotation.x = -.05; aR.sh.rotation.x = -1.5; aR.sh.rotation.z = -.15; aR.el.rotation.x = -.15 - pull * 2.1; aR.sh.rotation.y = -.5 * pull;
      legs[0].th.rotation.x = .1; legs[1].th.rotation.x = -.1; legs[0].th.rotation.z = .12; legs[1].th.rotation.z = -.12;
      R.string.scale.set(1, 1, 1); R.string.rotation.x = 0; R.string.position.z = -.2 * pull; R.string.position.y = 0;
    }
  }
}
