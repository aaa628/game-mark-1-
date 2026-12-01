// Shared geometry builders + materials
import * as THREE from 'three';
import TEX from './textures.js';
import { hash2, mulberry32 } from './noise.js';

export const windUniform = { value: 0 };

export function mergeGeos(geos) {
  const parts = geos.map(g => (g.index ? g.toNonIndexed() : g));
  let n = 0;
  for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let o = 0;
  const groups = [];
  for (const g of parts) {
    const c = g.attributes.position.count;
    if (!g.attributes.normal) g.computeVertexNormals();
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    groups.push([o, c, g.userData.mat || 0]);
    o += c;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (groups.some(g => g[2] !== 0)) for (const g of groups) out.addGroup(g[0], g[1], g[2]);
  out.computeBoundingSphere(); out.computeBoundingBox();
  return out;
}

export function withMat(g, i) { g.userData.mat = i; return g; }

// Box with UVs scaled to world size so textures tile at `scale` meters
export function boxGeo(w, h, d, scale = 1.5) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    uv.setXY(i, uv.getX(i) * dims[f][0] / scale, uv.getY(i) * dims[f][1] / scale);
  }
  return g;
}

function vnoise3(x, y, z, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const s = (t) => t * t * (3 - 2 * t);
  const ux = s(fx), uy = s(fy), uz = s(fz);
  const h = (a, b, c) => hash2(a * 31 + c * 977, b * 57 + c * 13, seed);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(h(ix, iy, iz), h(ix + 1, iy, iz), ux), l(h(ix, iy + 1, iz), h(ix + 1, iy + 1, iz), ux), uy),
    l(l(h(ix, iy, iz + 1), h(ix + 1, iy, iz + 1), ux), l(h(ix, iy + 1, iz + 1), h(ix + 1, iy + 1, iz + 1), ux), uy), uz) * 2 - 1;
}

export function rockGeo(seed = 1, detail = 2, rough = 0.25) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let r = 1 + rough * vnoise3(v.x * 1.6 + 5, v.y * 1.6, v.z * 1.6, seed) + rough * 0.35 * vnoise3(v.x * 4, v.y * 4, v.z * 4, seed + 1);
    v.multiplyScalar(r);
    if (v.y < -0.25) v.y = -0.25 + (v.y + 0.25) * 0.25;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  // average normals of coincident vertices (geometry is non-indexed) for smooth shading
  const n = g.attributes.normal, acc = new Map();
  const key = (i) => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
  for (let i = 0; i < p.count; i++) {
    const k = key(i); let a = acc.get(k); if (!a) { a = [0, 0, 0]; acc.set(k, a); }
    a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i);
  }
  for (let i = 0; i < p.count; i++) {
    const a = acc.get(key(i)); const l = Math.hypot(a[0], a[1], a[2]) || 1;
    n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l);
  }
  g.computeBoundingSphere();
  return g;
}

export function pineGeos() {
  const trunk = new THREE.CylinderGeometry(0.09, 0.33, 11.5, 9, 4);
  trunk.translate(0, 5.75, 0);
  const uvT = trunk.attributes.uv; for (let i = 0; i < uvT.count; i++) uvT.setXY(i, uvT.getX(i) * 2, uvT.getY(i) * 5);
  const cones = [];
  for (let k = 0; k < 6; k++) {
    const r = 2.7 - k * 0.38, h = 3.0 - k * 0.12;
    const c = new THREE.ConeGeometry(r, h, 13, 3, true);
    const p = c.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const a = Math.atan2(z, x);
      const rr = Math.hypot(x, z);
      const jit = 1 + (hash2(Math.round(a * 20), k, 3) - 0.5) * 0.35;
      const droop = y < -h / 2 + 0.01 ? -0.35 * hash2(Math.round(a * 20), k, 5) : 0;
      p.setXYZ(i, Math.cos(a) * rr * jit, y + droop, Math.sin(a) * rr * jit);
    }
    c.computeVertexNormals();
    c.translate(0, 3.0 + k * 1.5 + h / 2 - 0.4, 0);
    const uv = c.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 1.5);
    cones.push(c);
  }
  const fol = mergeGeos(cones);
  // soften normals outward so lighting looks volumetric
  const pp = fol.attributes.position, nn = fol.attributes.normal;
  for (let i = 0; i < pp.count; i++) {
    const x = pp.getX(i), y = pp.getY(i) - 6, z = pp.getZ(i);
    const l = Math.hypot(x, y * 0.4, z) || 1;
    nn.setXYZ(i, nn.getX(i) * 0.5 + x / l * 0.5, nn.getY(i) * 0.5 + 0.35, nn.getZ(i) * 0.5 + z / l * 0.5);
  }
  return { trunk, foliage: fol };
}

export function oakGeos() {
  const parts = [];
  const t = new THREE.CylinderGeometry(0.2, 0.45, 6.2, 9, 3);
  t.translate(0, 3.1, 0);
  parts.push(t);
  const rng = mulberry32(42);
  for (let i = 0; i < 4; i++) {
    const b = new THREE.CylinderGeometry(0.07, 0.14, 3.2, 6);
    b.translate(0, 1.6, 0);
    b.rotateZ(0.7 + rng() * 0.4);
    b.rotateY(i / 4 * Math.PI * 2 + rng());
    b.translate(0, 3.6 + rng() * 1.2, 0);
    parts.push(b);
  }
  const trunk = mergeGeos(parts);
  const uvT = trunk.attributes.uv; for (let i = 0; i < uvT.count; i++) uvT.setXY(i, uvT.getX(i) * 2, uvT.getY(i) * 3);
  const cards = [];
  const center = new THREE.Vector3(0, 7.2, 0);
  for (let i = 0; i < 26; i++) {
    const pl = new THREE.PlaneGeometry(3.4, 3.4);
    const dir = new THREE.Vector3(rng() - 0.5, (rng() - 0.35) * 0.9, rng() - 0.5).normalize();
    pl.rotateX((rng() - 0.5) * Math.PI);
    pl.rotateY(rng() * Math.PI * 2);
    pl.rotateZ((rng() - 0.5) * 0.8);
    const off = dir.multiplyScalar(1.3 + rng() * 1.3);
    pl.translate(center.x + off.x * 1.25, center.y + off.y * 0.85, center.z + off.z * 1.25);
    cards.push(pl);
  }
  const foliage = mergeGeos(cards);
  const p = foliage.attributes.position, n = foliage.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3(p.getX(i) - center.x, (p.getY(i) - center.y) * 1.3 + 1.5, p.getZ(i) - center.z).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return { trunk, foliage };
}

export function crossedPlanes(w, h, count = 3, y0 = 0) {
  const ps = [];
  for (let i = 0; i < count; i++) {
    const p = new THREE.PlaneGeometry(w, h);
    p.translate(0, h / 2 + y0, 0);
    p.rotateY(i / count * Math.PI);
    ps.push(p);
  }
  const g = mergeGeos(ps);
  const n = g.attributes.normal, pp = g.attributes.position;
  for (let i = 0; i < n.count; i++) {
    const yy = pp.getY(i) / h;
    n.setXYZ(i, pp.getX(i) * 0.3, 0.8 + yy * 0.2, pp.getZ(i) * 0.3);
  }
  return g;
}

export function addWind(mat, amp, base = 0) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = windUniform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ipw = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #else
        vec3 ipw = vec3(modelMatrix[3][0], modelMatrix[3][1], modelMatrix[3][2]);
      #endif
      float swa = max(position.y - ${base.toFixed(2)}, 0.0) * ${amp.toFixed(4)};
      transformed.x += sin(uWind * 1.6 + ipw.x * 0.35 + ipw.z * 0.21 + position.y * 0.3) * swa;
      transformed.z += cos(uWind * 1.25 + ipw.z * 0.31 + ipw.x * 0.1) * swa * 0.7;`);
  };
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh) => {
    prev(sh);
    // foliage cards: keep the authored (outward) normal on both faces so back faces are not black
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      normal = normalize(vNormal);`);
  };
  mat.customProgramCacheKey = () => 'wind' + amp + '_' + base;
  return mat;
}

export const MAT = {};
export function buildMaterials() {
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.9, metalness: 0 }, o));
  MAT.bark = std({ map: TEX.bark.map, normalMap: TEX.bark.normal, roughness: 0.95 });
  MAT.pine = addWind(std({ map: TEX.pine, side: THREE.DoubleSide, roughness: 0.85 }), 0.012, 3);
  MAT.leaves = addWind(std({ map: TEX.leaves, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 }), 0.014, 3);
  MAT.bush = addWind(std({ map: TEX.leaves, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 }), 0.06, 0);
  MAT.hemp = addWind(std({ map: TEX.hemp, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 }), 0.06, 0);
  MAT.grass = addWind(new THREE.MeshLambertMaterial({ map: TEX.grassBlades, alphaTest: 0.4, side: THREE.DoubleSide }), 0.18, 0);
  MAT.rock = std({ map: TEX.rock.map, normalMap: TEX.rock.normal, roughness: 0.92 });
  MAT.stoneNode = std({ map: TEX.oreStone.map, normalMap: TEX.oreStone.normal, roughness: 0.9 });
  MAT.metalNode = std({ map: TEX.oreMetal.map, normalMap: TEX.oreMetal.normal, roughness: 0.6, metalness: 0.25 });
  MAT.barrelRed = std({ map: TEX.barrelRed.map, normalMap: TEX.barrelRed.normal, roughness: 0.6, metalness: 0.4 });
  MAT.barrelBlue = std({ map: TEX.barrelBlue.map, normalMap: TEX.barrelBlue.normal, roughness: 0.6, metalness: 0.4 });
  MAT.crate = std({ map: TEX.crate.map, normalMap: TEX.crate.normal, roughness: 0.85 });
  MAT.rust = std({ map: TEX.rust, roughness: 0.7, metalness: 0.5 });
  MAT.sheet = std({ map: TEX.sheetMetal.map, normalMap: TEX.sheetMetal.normal, roughness: 0.55, metalness: 0.5 });
  MAT.rubber = std({ color: 0x1a1a1a, roughness: 0.95 });
  MAT.planks = std({ map: TEX.planks.map, normalMap: TEX.planks.normal, roughness: 0.85 });
  MAT.woodgrain = std({ map: TEX.woodgrain, roughness: 0.8 });
  MAT.twig = std({ map: TEX.twig, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95 });
  MAT.stoneBlocks = std({ map: TEX.stoneBlocks.map, normalMap: TEX.stoneBlocks.normal, roughness: 0.9 });
  MAT.burlap = std({ map: TEX.burlap, roughness: 1 });
  MAT.skin = std({ map: TEX.skin, roughness: 0.7 });
  MAT.mushStem = std({ color: 0xe8dcc0, roughness: 0.8 });
  MAT.mushCap = std({ color: 0x9a5426, roughness: 0.6 });
  MAT.charcoal = std({ color: 0x151210, roughness: 1 });
  MAT.ash = std({ color: 0x333030, roughness: 1 });
  MAT.metalDark = std({ color: 0x3a3a3c, roughness: 0.5, metalness: 0.7 });
  MAT.metalLight = std({ color: 0x9a9a9e, roughness: 0.35, metalness: 0.8 });
  MAT.rope = std({ color: 0x9b8155, map: TEX.burlap, roughness: 1 });
  MAT.blueprint = std({ map: TEX.blueprint, roughness: 0.9 });
  MAT.meatRaw = std({ color: 0xb03a44, roughness: 0.5 });
  MAT.meatCooked = std({ color: 0x6a3416, roughness: 0.6 });
  MAT.white = std({ color: 0xeeeeee, roughness: 0.8 });
  MAT.bag = std({ color: 0x5a4a32, map: TEX.burlap, roughness: 1 });
  MAT.sleepBag = std({ color: 0x4d6c7c, map: TEX.burlap, roughness: 1 });
  MAT.furDeer = std({ map: TEX.furDeer, roughness: 1 });
  MAT.furBoar = std({ map: TEX.furBoar, roughness: 1 });
  MAT.furWolf = std({ map: TEX.furWolf, roughness: 1 });
  MAT.furBear = std({ map: TEX.furBear, roughness: 1 });
  MAT.horn = std({ color: 0xd8c8a0, roughness: 0.6 });
  MAT.hoof = std({ color: 0x1c1612, roughness: 0.7 });
  MAT.nose = std({ color: 0x111111, roughness: 0.4 });
  MAT.eye = std({ color: 0x050505, roughness: 0.2 });
  MAT.tusk = std({ color: 0xeee8d8, roughness: 0.5 });
  return MAT;
}
