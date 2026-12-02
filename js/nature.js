// Trees, ore nodes, boulders, hemp, mushrooms, barrels, crates, junkpiles, grass.
import * as THREE from 'three';
import G from './game.js';
import TEX from './textures.js';
import { MAT, pineGeos, oakGeos, rockGeo, crossedPlanes, mergeGeos, withMat, boxGeo, windUniform, addWind, oreify } from './models.js';
import { mulberry32, hash2, clamp } from './noise.js';
import { forestAt, boulderFieldAt, roadDist, roadRadius, ponds } from './terrain.js';
import { boxPoly, Physics } from './physics.js';
import { rollLoot } from './items.js';
import { A } from './assets.js';

// Instances every part (material) of a scanned model with shared matrices/colours
class MultiInst {
  constructor(model, n, shadow, matOverride) {
    this.meshes = model.parts.map(p => {
      const m = new THREE.InstancedMesh(p.geometry, matOverride || p.material, Math.max(1, n));
      m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false;
      G.scene.add(m);
      return m;
    });
    const self = this;
    this.instanceMatrix = { set needsUpdate(v) { for (const m of self.meshes) m.instanceMatrix.needsUpdate = v; } };
  }
  setMatrixAt(i, mat) { for (const m of this.meshes) m.setMatrixAt(i, mat); }
  set count(n) { for (const m of this.meshes) m.count = n; }
  setColorAt(i, c) { for (const m of this.meshes) m.setColorAt(i, c); }
  get instanceColor() { const s = this; return { set needsUpdate(v) { for (const m of s.meshes) if (m.instanceColor) m.instanceColor.needsUpdate = v; } }; }
}
const footprint = (model) => Math.max(model.size.x, model.size.z);

const dummy = new THREE.Object3D();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
function setInst(mesh, i, x, y, z, ry, sx, sy = sx, sz = sx, rx = 0, rz = 0) {
  dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz); dummy.scale.set(sx, sy, sz);
  dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); mesh.instanceMatrix.needsUpdate = true;
}
function hideInst(mesh, i) { mesh.setMatrixAt(i, ZERO); mesh.instanceMatrix.needsUpdate = true; }

export class Nature {
  constructor() {
    this.rng = mulberry32(2025);
    this.trees = []; this.nodes = []; this.boulders = []; this.hemps = []; this.mushrooms = [];
    this.barrels = []; this.crates = []; this.bushes = []; this.junk = [];
    this.falling = [];
    this.occ = new Set();
    this.generate();
    this.buildMeshes();
    this.buildMarkers();
    this.grassCenter = new THREE.Vector2(1e9, 1e9);
    this._ray = new THREE.Raycaster();
    this._tmpMesh = new THREE.Mesh();
    this._tmpMesh.matrixAutoUpdate = false;
  }

  // ------------------------------------------------ generation
  okGround(x, z, { minH = 2.4, maxH = 80, maxSlope = 0.35, road = 4.5, pond = 4 } = {}) {
    const T = G.terrain;
    const h = T.heightAt(x, z);
    if (h < minH || h > maxH) return null;
    if (1 - T.normalAt(x, z).y > maxSlope) return null;
    if (road > 0 && roadDist(x, z) < road) return null;
    for (const p of ponds) if (Math.hypot(x - p.x, z - p.z) < p.r + pond) return null;
    return h;
  }
  claim(x, z, r) {
    const cs = 2;
    const i0 = Math.floor((x - r) / cs), i1 = Math.floor((x + r) / cs), j0 = Math.floor((z - r) / cs), j1 = Math.floor((z + r) / cs);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (this.occ.has(i * 100000 + j)) return false;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) this.occ.add(i * 100000 + j);
    return true;
  }
  randomLandPoint(rng = Math.random, opts = {}) {
    for (let k = 0; k < 400; k++) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 300;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = this.okGround(x, z, Object.assign({ minH: 3, road: 0 }, opts));
      if (h !== null) return new THREE.Vector3(x, h, z);
    }
    return new THREE.Vector3(0, G.terrain.heightAt(0, 0), 0);
  }

  generate() {
    const rng = this.rng;
    const rp = () => { const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 330; return [Math.cos(a) * r, Math.sin(a) * r]; };
    // junk piles along the road first (claim their space)
    const nJunk = 16;
    for (let i = 0; i < nJunk; i++) {
      const a = (i + rng() * 0.6) / nJunk * Math.PI * 2;
      const side = rng() < 0.5 ? -1 : 1;
      const R = roadRadius(a) + side * (6 + rng() * 3);
      const x = Math.cos(a) * R, z = Math.sin(a) * R;
      const h = this.okGround(x, z, { road: 0, maxSlope: 0.3, minH: 1.5 });
      if (h === null || !this.claim(x, z, 5)) continue;
      this.junk.push({ x, y: h, z, rot: rng() * Math.PI * 2, seed: Math.floor(rng() * 1e6) });
    }
    // roadside barrels
    for (let i = 0; i < 70; i++) {
      const a = rng() * Math.PI * 2;
      const R = roadRadius(a) + (rng() < 0.5 ? -1 : 1) * (3.5 + rng() * 3);
      const x = Math.cos(a) * R, z = Math.sin(a) * R;
      const h = this.okGround(x, z, { road: 0, minH: 1.2 });
      if (h === null || !this.claim(x, z, 0.8)) continue;
      this.barrels.push({ x, y: h, z, blue: rng() < 0.4, rot: rng() * 6.28 });
    }
    // junk pile contents (barrels/crates)
    for (const j of this.junk) {
      const r2 = mulberry32(j.seed);
      const nb = 2 + Math.floor(r2() * 3);
      for (let k = 0; k < nb; k++) {
        const a = r2() * 6.28, d = 2.5 + r2() * 2.5;
        const x = j.x + Math.cos(a) * d, z = j.z + Math.sin(a) * d;
        const h = G.terrain.heightAt(x, z);
        this.barrels.push({ x, y: h, z, blue: r2() < 0.4, rot: r2() * 6.28 });
      }
      if (r2() < 0.85) {
        const a = r2() * 6.28, d = 3 + r2() * 2;
        const x = j.x + Math.cos(a) * d, z = j.z + Math.sin(a) * d;
        this.crates.push({ x, y: G.terrain.heightAt(x, z), z, rot: r2() * 6.28 });
      }
    }
    // a few hidden crates in the woods
    for (let i = 0; i < 400 && this.crates.length < 22; i++) {
      const [x, z] = rp();
      if (forestAt(x, z) < 0.5) continue;
      const h = this.okGround(x, z, { maxSlope: 0.2 });
      if (h === null || !this.claim(x, z, 1)) continue;
      this.crates.push({ x, y: h, z, rot: rng() * 6.28 });
    }
    // trees
    for (let i = 0; i < 16000 && this.trees.length < 1150; i++) {
      const [x, z] = rp();
      const f = forestAt(x, z);
      if (rng() > 0.015 + f * 0.85) continue;
      const h = this.okGround(x, z, { minH: 2.8, maxSlope: 0.4, road: 5 });
      if (h === null || !this.claim(x, z, 1.4)) continue;
      const pine = h > 22 ? rng() < 0.85 : rng() < 0.5;
      const s = 0.75 + rng() * 0.6;
      this.trees.push({ type: pine ? 'pine' : 'oak', x, y: h - 0.15, z, s, rot: rng() * 6.28, alive: true, woodMax: Math.round((pine ? 140 : 170) * s), wood: 0, respawn: 0 });
    }
    // ore nodes
    for (let i = 0; i < 9000 && this.nodes.length < 240; i++) {
      const [x, z] = rp();
      const b = boulderFieldAt(x, z);
      if (rng() > 0.03 + b * 0.6) continue;
      const h = this.okGround(x, z, { minH: 1.6, maxSlope: 0.5, road: 4 });
      if (h === null || !this.claim(x, z, 1.4)) continue;
      const kr = rng();
      this.nodes.push({ kind: kr < 0.33 ? 'metal' : kr < 0.58 ? 'sulfur' : 'stone', x, y: h - 0.2, z, s: 0.95 + rng() * 0.35, rot: rng() * 6.28, sy: 0.75 + rng() * 0.2, alive: true, respawn: 0 });
    }
    // decorative boulders
    for (let i = 0; i < 9000 && this.boulders.length < 170; i++) {
      const [x, z] = rp();
      const b = boulderFieldAt(x, z);
      const beach = G.terrain.heightAt(x, z) < 2.2 ? 0.05 : 0;
      if (rng() > 0.01 + b * 0.5 + beach) continue;
      const h = this.okGround(x, z, { minH: -2, maxSlope: 0.6, road: 6 });
      if (h === null || !this.claim(x, z, 3)) continue;
      this.boulders.push({ x, y: h - 0.6, z, s: 1.8 + rng() * 3.2, sy: 0.6 + rng() * 0.4, rot: rng() * 6.28 });
    }
    // hemp
    for (let i = 0; i < 9000 && this.hemps.length < 240; i++) {
      const [x, z] = rp();
      const f = forestAt(x, z);
      if (rng() > 0.3 * (1 - f * 0.7)) continue;
      const h = this.okGround(x, z, { minH: 2.4, maxSlope: 0.3, road: 3 });
      if (h === null || G.terrain.grassAt(x, z) < 0.4 || !this.claim(x, z, 0.6)) continue;
      this.hemps.push({ x, y: h, z, rot: rng() * 6.28, alive: true, respawn: 0 });
    }
    // mushrooms
    for (let i = 0; i < 9000 && this.mushrooms.length < 180; i++) {
      const [x, z] = rp();
      if (forestAt(x, z) < 0.45) continue;
      const h = this.okGround(x, z, { minH: 2.6, maxSlope: 0.35 });
      if (h === null || !this.claim(x, z, 0.4)) continue;
      this.mushrooms.push({ x, y: h, z, rot: rng() * 6.28, s: 0.8 + rng() * 0.5, alive: true, respawn: 0 });
    }
    // fallen logs
    this.logs = [];
    for (let i = 0; i < 6000 && this.logs.length < 90; i++) {
      const [x, z] = rp();
      if (forestAt(x, z) < 0.35 || rng() > 0.4) continue;
      const h = this.okGround(x, z, { minH: 2.8, maxSlope: 0.25, road: 5 });
      if (h === null || !this.claim(x, z, 2.5)) continue;
      this.logs.push({ x, y: h, z, rot: rng() * 6.28, len: 4 + rng() * 3 });
    }
    // ferns
    this.ferns = [];
    const nf = 2600;
    for (let i = 0; i < 30000 && this.ferns.length < nf; i++) {
      const [x, z] = rp();
      if (rng() > forestAt(x, z) * 0.8) continue;
      const h = this.okGround(x, z, { minH: 2.8, maxSlope: 0.45, road: 3 });
      if (h === null) continue;
      this.ferns.push({ x, y: h, z, rot: rng() * 6.28, s: 0.9 + rng() * 0.9 });
    }
    // berry bushes along forest edges
    this.berries = [];
    for (let i = 0; i < 12000 && this.berries.length < 160; i++) {
      const [x, z] = rp();
      const f = forestAt(x, z);
      if (f < 0.15 || f > 0.75 || rng() > 0.5) continue;
      const h = this.okGround(x, z, { minH: 2.8, maxSlope: 0.35, road: 3 });
      if (h === null || !this.claim(x, z, 1)) continue;
      this.berries.push({ x, y: h, z, rot: rng() * 6.28, s: 0.9 + rng() * 0.4, alive: true, respawn: 0 });
    }
    // decorative bushes
    for (let i = 0; i < 12000 && this.bushes.length < 1200; i++) {
      const [x, z] = rp();
      const f = forestAt(x, z);
      if (rng() > 0.05 + f * 0.6) continue;
      const h = this.okGround(x, z, { minH: 2.4, maxSlope: 0.45, road: 3 });
      if (h === null) continue;
      this.bushes.push({ x, y: h - 0.1, z, s: 0.6 + rng() * 0.8, rot: rng() * 6.28 });
    }
  }

  // ------------------------------------------------ meshes
  inst(geo, mat, n, shadow = true) {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
    m.castShadow = shadow; m.receiveShadow = true;
    m.frustumCulled = false;
    G.scene.add(m);
    return m;
  }

  buildMeshes() {
    const P = G.physics;
    const pg = this.pineGeo = pineGeos(), og = this.oakGeo = oakGeos();
    const pines = this.trees.filter(t => t.type === 'pine'), oaks = this.trees.filter(t => t.type === 'oak');
    this.pineTrunk = this.inst(pg.trunk, MAT.bark, pines.length);
    this.pineFol = this.inst(pg.foliage, MAT.pine, pines.length);
    this.oakTrunk = this.inst(og.trunk, MAT.barkOak, oaks.length);
    this.oakFol = this.inst(og.foliage, MAT.leaves, oaks.length);
    pines.forEach((t, i) => { t.idx = i; });
    oaks.forEach((t, i) => { t.idx = i; });
    for (const t of this.trees) this.spawnTree(t);
    // per-instance colour variation so forests don't look cloned
    const col = new THREE.Color();
    const tint = (mesh, n, seed, fn) => { const r = mulberry32(seed); for (let i = 0; i < n; i++) { fn(col, r); mesh.setColorAt(i, col); } if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; };
    tint(this.pineFol, pines.length, 11, (c, r) => { const k = 0.8 + r() * 0.3; c.setRGB(k * (0.85 + r() * 0.2), k * (0.95 + r() * 0.1), k * (0.8 + r() * 0.15)); });
    tint(this.oakFol, oaks.length, 12, (c, r) => { const k = 0.7 + r() * 0.3, y = r(); c.setRGB(k * (0.85 + y * 0.3), k * (0.92 + y * 0.08), k * 0.78); });
    tint(this.pineTrunk, pines.length, 13, (c, r) => c.setScalar(0.8 + r() * 0.35));
    tint(this.oakTrunk, oaks.length, 14, (c, r) => c.setRGB(0.85 + r() * 0.3, 0.85 + r() * 0.25, 0.8 + r() * 0.25));

    // ore nodes: scanned rocks; metal ore gets rusty mineral veins in its shader
    const nodeModels = [A.models.stone_01, A.models.rock_07];
    this.nodeVariants = [];
    for (const kind of ['stone', 'metal', 'sulfur']) {
      nodeModels.forEach((model, vi) => {
        const list = this.nodes.filter((n, k) => n.kind === kind && k % nodeModels.length === vi);
        const mi = new MultiInst(model, list.length, true);
        if (kind !== 'stone') for (const m of mi.meshes) m.material = oreify(m.material, kind);
        list.forEach((n, i) => { n.idx = i; n.mesh = mi; n.model = model; n.geo = model.parts[0].geometry; n.norm = 1.9 / footprint(model); });
        this.nodeVariants.push(mi);
      });
    }
    for (const n of this.nodes) this.spawnNode(n);

    // decorative boulders: every rock from the two mossy rock scan sets is a variant
    const bv = [...A.models.rock_moss_set_01.variants, ...A.models.rock_moss_set_02.variants];
    this.boulderMeshes = bv.map((model, vi) => {
      const list = this.boulders.filter((b, k) => k % bv.length === vi);
      const mi = new MultiInst(model, list.length, true);
      list.forEach((b, i) => {
        const sc = b.s * 2 / footprint(model);
        setInst(mi, i, b.x, b.y + 0.3, b.z, b.rot, sc, sc * (0.8 + b.sy * 0.3), sc);
        const top = model.size.y * sc * (0.8 + b.sy * 0.3);
        P.add({ shape: 'cyl', x: b.x, z: b.z, r: footprint(model) * sc * 0.42, y0: b.y - 3, y1: b.y + 0.3 + top * 0.92, solid: true, ray: true, kind: 'boulder', ref: b });
        b.mi = mi; b.idx = i;
      });
      return mi;
    });

    this.berryMesh = this.inst(crossedPlanes(1.5, 1.3, 3, -0.1), MAT.berryBush, this.berries.length, false);
    this.berries.forEach((b, i) => { b.idx = i; this.spawnBerry(b); });
    // hemp: the scanned fern, stretched tall and lightened so it reads as a distinct plant
    const hm = A.models.fern_02;
    this.hempMesh = new MultiInst(hm, this.hemps.length, false);
    this.hempMesh.meshes.forEach(m => { m.material = m.material.clone(); m.material.color.setRGB(1.25, 1.35, 0.8); });
    this.hempScale = 1.15 / footprint(hm);
    this.hemps.forEach((h, i) => { h.idx = i; this.spawnHemp(h); });

    const stem = withMat(new THREE.CylinderGeometry(0.035, 0.05, 0.16, 6).translate(0, 0.08, 0), 0);
    const cap = withMat(new THREE.SphereGeometry(0.11, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 1).translate(0, 0.15, 0), 1);
    const mg = mergeGeos([stem, cap]);
    this.mushMesh = this.inst(mg, [MAT.mushStem, MAT.mushCap], this.mushrooms.length, false);
    this.mushrooms.forEach((m, i) => { m.idx = i; this.spawnMush(m); });

    this.bushes = this.bushes.filter((b, i) => i % 4 === 0);
    this.bushMesh = this.inst(crossedPlanes(1.9, 1.7, 3, -0.15), MAT.bush, this.bushes.length, false);
    this.bushes.forEach((b, i) => setInst(this.bushMesh, i, b.x, b.y, b.z, b.rot, b.s));
    tint(this.bushMesh, this.bushes.length, 15, (c, r) => { const k = 0.5 + r() * 0.25; c.setRGB(k * 0.95, k, k * 0.85); });
    this.boulderMeshes.forEach((mi, k) => tint(mi, this.boulders.length, 16 + k, (c, r) => c.setScalar(0.8 + r() * 0.3)));
    this.nodeVariants.forEach((mi, k) => tint(mi, this.nodes.length, 40 + k, (c, r) => { const v = 0.6 + r() * 0.2; c.setRGB(v * 0.95, v, v * 1.02); }));

    // barrels
    const bm = A.models.barrel_03;
    this.barrelScale = 1.05 / bm.size.y;
    this.barrelMesh = new MultiInst(bm, this.barrels.length, true);
    this.barrels.forEach((b, i) => { b.idx = i; b.mesh = this.barrelMesh; });
    for (const b of this.barrels) this.spawnBarrel(b);
    tint(this.barrelMesh, this.barrels.length, 21, (c, r) => c.setScalar(0.8 + r() * 0.35));

    const cm = A.models.wooden_crate_01;
    this.crateScale = 1.1 / footprint(cm);
    this.crateSize = cm.size.clone().multiplyScalar(this.crateScale);
    this.crateMesh = new MultiInst(cm, this.crates.length, true);
    this.crates.forEach((c, i) => { c.idx = i; this.spawnCrate(c); });

    // tree stumps left behind by felled trees (hidden until needed)
    const sm = A.models.tree_stump_01;
    this.stumpMesh = new MultiInst(sm, 96, true);
    this.stumpMesh.count = 0;
    this.stumps = [];   // felled trees currently showing a stump (only these are drawn)
    this.stumpNorm = 1 / footprint(sm);

    // fallen logs and ferns on the forest floor
    const lm = A.models.dead_tree_trunk;
    const logs = this.logs || [];
    this.logMesh = new MultiInst(lm, Math.max(1, logs.length), true);
    logs.forEach((l, i) => {
      const sc = l.len / Math.max(lm.size.x, lm.size.z);
      setInst(this.logMesh, i, l.x, l.y - 0.05, l.z, l.rot, sc);
      // our yaw convention is the negative of three.js rotation.y; long axis may be local x or z
      const yaw = -l.rot + (lm.size.x >= lm.size.z ? 0 : Math.PI / 2);
      const hx = Math.max(lm.size.x, lm.size.z) * sc * 0.45, hz = Math.max(0.22, Math.min(lm.size.x, lm.size.z) * sc * 0.4);
      P.add(boxPoly(l.x, l.z, hx, hz, yaw, l.y - 1, l.y + lm.size.y * sc * 0.85, { kind: 'junk', ref: l, noStand: false }));
    });
    const fm = A.models.fern_02;
    for (const part of fm.parts) addWind(part.material, 0.05, 0, { trans: 0.6 });
    this.fernCap = G.settings.quality === 'low' ? 150 : G.settings.quality === 'medium' ? 300 : 600;
    this.fernMesh = new MultiInst(fm, this.fernCap, false);
    tint(this.fernMesh, this.fernCap, 22, (c, r) => { const k = 0.75 + r() * 0.35; c.setRGB(k, k, k * 0.9); });
    this.fernMesh.count = 0;

    this.buildJunk();
    this.buildGrass();
  }

  buildJunk() {
    const P = G.physics;
    const place = (model, size, parent, x, y, z, rx, ry, rz, byHeight) => {
      const g = new THREE.Group();
      const sc = size / (byHeight ? model.size.y : Math.max(model.size.x, model.size.z));
      for (const p of model.parts) { const m = new THREE.Mesh(p.geometry, p.material); m.castShadow = m.receiveShadow = true; g.add(m); }
      g.scale.setScalar(sc); g.position.set(x, y, z); g.rotation.set(rx, ry, rz);
      parent.add(g);
      return g;
    };
    for (const j of this.junk) {
      const r = mulberry32(j.seed + 5);
      const grp = new THREE.Group();
      grp.position.set(j.x, j.y, j.z);
      grp.rotation.y = j.rot;
      // leaning sheets of corrugated metal
      for (let k = 0; k < 3; k++) {
        const s = new THREE.Mesh(boxGeo(2.2, 1.6, 0.05, 2), MAT.sheet);
        s.position.set((r() - 0.5) * 3, 0.65, (r() - 0.5) * 3);
        s.rotation.set(-0.6 - r() * 0.4, r() * 6.28, (r() - 0.5) * 0.3);
        s.castShadow = s.receiveShadow = true;
        grp.add(s);
      }
      // tires
      const ty = A.models.old_tyre;
      const tyreFlat = ty.size.y < Math.max(ty.size.x, ty.size.z);
      for (let k = 0; k < 2 + Math.floor(r() * 2); k++) {
        place(ty, 0.8, grp, 1.4 + (r() - 0.5) * 0.3, k * (tyreFlat ? ty.size.y * 0.8 / Math.max(ty.size.x, ty.size.z) : 0.3), -1.2 + (r() - 0.5) * 0.2, tyreFlat ? 0 : Math.PI / 2, r() * 6, 0);
      }
      place(A.models.metal_jerrycan, 0.48, grp, 0.2 + r() * 0.5, 0, -0.4 - r() * 0.4, 0, r() * 6, 0, true);
      if (r() < 0.6) place(A.models.old_military_crate, 1.1, grp, -0.2, 0, 1.9, 0, r() * 6, 0);
      // pallet
      const pal = new THREE.Group();
      for (let k = 0; k < 5; k++) { const b = new THREE.Mesh(boxGeo(1.2, 0.04, 0.16, 1), MAT.planks); b.position.set(0, 0.14, -0.5 + k * 0.25); pal.add(b); }
      for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(boxGeo(0.12, 0.12, 1.2, 1), MAT.planks); b.position.set(-0.5 + k * 0.5, 0.06, 0); pal.add(b); }
      pal.position.set(-1.6, 0, 1.0); pal.rotation.set(0.15, r() * 3, 0);
      pal.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
      grp.add(pal);
      // tipped rusty drum
      const bm = A.models.barrel_03;
      place(bm, 1.0, grp, -0.4, Math.max(bm.size.x, bm.size.z) * 0.5 * (1.0 / bm.size.y), -1.6, 0, r() * 6, Math.PI / 2, true).children.forEach(m => m.position.y = -bm.size.y / 2);
      // engine block / scrap cube
      const blk = new THREE.Mesh(boxGeo(0.9, 0.6, 0.7, 1), MAT.rust);
      blk.position.set(0.4, 0.3, 0.7); blk.rotation.y = 0.4; blk.castShadow = true;
      grp.add(blk);
      G.scene.add(grp);
      P.add({ shape: 'cyl', x: j.x, z: j.z, r: 1.9, y0: j.y - 1, y1: j.y + 1.1, solid: true, ray: true, kind: 'junk', ref: j, noStand: true });
    }
  }

  buildGrass() {
    const N = G.settings.quality === 'low' ? 6000 : G.settings.quality === 'medium' ? 11000 : G.settings.quality === 'ultra' ? 22000 : 16000;
    this.grassMesh = new THREE.InstancedMesh(crossedPlanes(0.95, 0.6, 3, -0.02, 3), MAT.grass, N);
    this.grassMesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.grassMesh.receiveShadow = true;
    this.grassMesh.frustumCulled = false;
    this.grassMesh.count = 0;
    G.scene.add(this.grassMesh);
  }

  updateGrass(px, pz) {
    if (Math.hypot(px - this.grassCenter.x, pz - this.grassCenter.y) < 6) return;
    this.grassCenter.set(px, pz);
    const T = G.terrain;
    const max0 = this.grassMesh.instanceMatrix.count;
    const R = 44, sp = max0 > 15000 ? 0.62 : max0 > 9000 ? 0.72 : 0.9;
    const gc = this._gc || (this._gc = new THREE.Color());
    let n = 0;
    const max = this.grassMesh.instanceMatrix.count;
    const i0 = Math.floor((px - R) / sp), i1 = Math.floor((px + R) / sp);
    const j0 = Math.floor((pz - R) / sp), j1 = Math.floor((pz + R) / sp);
    for (let i = i0; i <= i1 && n < max; i++) for (let j = j0; j <= j1 && n < max; j++) {
      const h1 = hash2(i, j, 71);
      const x = i * sp + hash2(i, j, 72) * sp, z = j * sp + hash2(i, j, 73) * sp;
      const d = Math.hypot(x - px, z - pz);
      if (d > R) continue;
      const g = T.grassAt(x, z);
      if (h1 > g * 0.9 - 0.15) continue;
      if (d > 25 && h1 > 0.35) continue;
      const h = T.heightAt(x, z);
      if (h < 1.6) continue;
      const s = 0.6 + hash2(i, j, 74) * 0.55;
      dummy.position.set(x, h - 0.04, z); dummy.rotation.set(0, h1 * 30, 0); dummy.scale.set(s, s * (0.8 + h1 * 0.5), s);
      dummy.updateMatrix();
      const dry = hash2(Math.floor(x / 9), Math.floor(z / 9), 75);
      gc.setRGB(0.85 + dry * 0.35 + h1 * 0.1, 0.88 + h1 * 0.2, 0.75 + dry * 0.1);
      this.grassMesh.setColorAt(n, gc);
      this.grassMesh.setMatrixAt(n++, dummy.matrix);
    }
    this.grassMesh.count = n;
    this.grassMesh.instanceMatrix.needsUpdate = true;
    if (this.grassMesh.instanceColor) this.grassMesh.instanceColor.needsUpdate = true;
  }

  buildMarkers() {
    const xm = new THREE.MeshBasicMaterial({ map: TEX.xmark, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide });
    this.xMark = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), xm);
    this.xMark.visible = false;
    G.scene.add(this.xMark);
    const gm = new THREE.SpriteMaterial({ map: TEX.glint, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffe6a0, transparent: true });
    this.glint = new THREE.Sprite(gm);
    this.glint.scale.set(0.7, 0.7, 0.7);
    this.glint.visible = false;
    G.scene.add(this.glint);
    this.xTree = null; this.gNode = null;
  }

  // ------------------------------------------------ spawn helpers
  treeMeshes(t) { return t.type === 'pine' ? [this.pineTrunk, this.pineFol] : [this.oakTrunk, this.oakFol]; }
  spawnTree(t) {
    const [tm, fm] = this.treeMeshes(t);
    if (t.stumpCol) { G.physics.remove(t.stumpCol); t.stumpCol = null; }
    const si = this.stumps ? this.stumps.indexOf(t) : -1;
    if (si >= 0) { this.stumps.splice(si, 1); this.refreshStumps(); }
    setInst(tm, t.idx, t.x, t.y, t.z, t.rot, t.s);
    setInst(fm, t.idx, t.x, t.y, t.z, t.rot, t.s);
    t.alive = true; t.wood = t.woodMax; t.weak = null; t.streak = 0; t.wobble = 0;
    const rr = (t.type === 'pine' ? 0.3 : 0.38) * t.s;
    t.col = G.physics.add({ shape: 'cyl', x: t.x, z: t.z, r: rr, y0: t.y - 1, y1: t.y + (t.type === 'pine' ? 11 : 6) * t.s, solid: true, ray: true, kind: 'tree', ref: t });
  }
  spawnNode(n) {
    const sc = n.s * n.norm, sy = sc * (0.85 + n.sy * 0.2);
    n.sc = sc; n.scy = sy;
    setInst(n.mesh, n.idx, n.x, n.y, n.z, n.rot, sc, sy, sc);
    n.alive = true; n.left = Math.round((n.kind === 'stone' ? 260 : 160) * n.s); n.glintPos = null; n.streak = 0; n.shrink = 0;
    dummy.position.set(n.x, n.y, n.z); dummy.rotation.set(0, n.rot, 0); dummy.scale.set(sc, sy, sc); dummy.updateMatrix();
    n.matrix = dummy.matrix.clone();
    const r = footprint(n.model) * sc * 0.5;
    n.col = G.physics.add({ shape: 'cyl', x: n.x, z: n.z, r: r * 0.95, y0: n.y - 1, y1: n.y + n.model.size.y * sy, solid: true, ray: true, kind: 'node', ref: n, refine: (c, o, d, maxT) => this.refineNode(c.ref, o, d, maxT) });
  }
  refineNode(n, o, d, maxT) {
    const m = this._tmpMesh;
    m.geometry = n.geo; m.material = MAT.rock;
    m.matrixWorld.copy(n.matrix);
    this._ray.set(o, d); this._ray.far = maxT; this._ray.near = 0;
    const hits = this._ray.intersectObject(m, false);
    if (!hits.length) return null;
    const h = hits[0];
    const nrm = h.face.normal.clone().transformDirection(n.matrix);
    return { t: h.distance, nx: nrm.x, ny: nrm.y, nz: nrm.z };
  }
  spawnHemp(h) {
    setInst(this.hempMesh, h.idx, h.x, h.y - 0.05, h.z, h.rot, this.hempScale, this.hempScale * 2.6, this.hempScale);
    h.alive = true;
    h.col = G.physics.add({ shape: 'sphere', x: h.x, y: h.y + 0.7, z: h.z, r: 0.55, solid: false, ray: true, kind: 'hemp', ref: h });
  }
  spawnBerry(b) {
    setInst(this.berryMesh, b.idx, b.x, b.y, b.z, b.rot, b.s);
    b.alive = true;
    b.col = G.physics.add({ shape: 'sphere', x: b.x, y: b.y + 0.6, z: b.z, r: 0.75, solid: false, ray: true, kind: 'berry', ref: b });
  }
  pickBerry(b) {
    b.alive = false; b.respawn = 240;
    hideInst(this.berryMesh, b.idx);
    G.physics.remove(b.col);
    G.inv.give('berries', 3 + Math.floor(Math.random() * 3));
    G.audio.play('step_grass', { pos: new THREE.Vector3(b.x, b.y + 0.5, b.z) });
  }
  spawnMush(m) {
    setInst(this.mushMesh, m.idx, m.x, m.y, m.z, m.rot, m.s * 1.6);
    m.alive = true;
    m.col = G.physics.add({ shape: 'sphere', x: m.x, y: m.y + 0.15, z: m.z, r: 0.35, solid: false, ray: true, kind: 'mushroom', ref: m });
  }
  spawnBarrel(b) {
    setInst(b.mesh, b.idx, b.x, b.y - 0.05, b.z, b.rot, this.barrelScale);
    b.alive = true; b.hp = 35;
    b.col = G.physics.add({ shape: 'cyl', x: b.x, z: b.z, r: 0.42, y0: b.y - 0.5, y1: b.y + 1.0, solid: true, ray: true, kind: 'barrel', ref: b });
  }
  spawnCrate(c) {
    setInst(this.crateMesh, c.idx, c.x, c.y - 0.03, c.z, c.rot, this.crateScale);
    c.alive = true; c.hp = 60; c.opened = false;
    c.container = { name: 'Wooden Crate', slots: new Array(12).fill(null), pos: new THREE.Vector3(c.x, c.y, c.z) };
    rollLoot('crate').forEach((it, i) => { c.container.slots[i] = G.inv.newItem(it.id, it.qty); });
    const cs = this.crateSize;
    c.col = G.physics.add(boxPoly(c.x, c.z, cs.x / 2, cs.z / 2, -c.rot, c.y - 0.5, c.y + cs.y, { kind: 'crate', ref: c }));
  }

  refreshStumps() {
    this.stumps.forEach((t, i) => {
      const sr = (t.type === 'pine' ? 0.95 : 1.2) * t.s * this.stumpNorm;
      setInst(this.stumpMesh, i, t.x, t.y - 0.05, t.z, t.rot, sr, sr * 0.8, sr);
    });
    this.stumpMesh.count = this.stumps.length;
  }

  // ferns are only drawn near the player (re-filled as you move)
  updateFerns(px, pz) {
    if (this._fernC && Math.hypot(px - this._fernC[0], pz - this._fernC[1]) < 8) return;
    this._fernC = [px, pz];
    const fm = A.models.fern_02, cap = this.fernCap;
    let n = 0;
    for (const f of this.ferns) {
      if (n >= cap) break;
      if (Math.abs(f.x - px) > 75 || Math.abs(f.z - pz) > 75) continue;
      setInst(this.fernMesh, n++, f.x, f.y - 0.05, f.z, f.rot, f.s / footprint(fm));
    }
    this.fernMesh.count = n;
  }

  // ------------------------------------------------ gathering
  playerPos() { return G.player.pos; }

  hitTree(t, point, tool) {
    const P = this.playerPos();
    let weak = false;
    const r = (t.type === 'pine' ? 0.27 : 0.36) * t.s;
    if (t.weak && this.xTree === t) {
      const wx = t.x + Math.cos(t.weak.a) * r, wz = t.z + Math.sin(t.weak.a) * r;
      if (Math.hypot(point.x - wx, point.z - wz) < 0.28 && Math.abs(point.y - t.weak.y) < 0.28) weak = true;
    }
    if (this.xTree && this.xTree !== t) { this.xTree.weak = null; this.xTree.streak = 0; }
    this.xTree = t;
    const base = Math.atan2(P.z - t.z, P.x - t.x);
    if (!t.weak || weak) t.weak = { a: base + (Math.random() - 0.5) * 1.5, y: P.y + 0.95 + Math.random() * 0.6 };
    let amt = Math.max(1, Math.round(10 * tool.tree * (weak ? 2 : 1)));
    if (weak) { t.streak++; G.audio.play('weak_tree', { pos: point, pitch: 1 + Math.min(t.streak, 8) * 0.12 }); }
    else t.streak = 0;
    amt = Math.min(amt, t.wood);
    t.wood -= amt;
    if (amt > 0) G.inv.give('wood', amt);
    G.audio.play('chop', { pos: point, pitch: 0.9 + Math.random() * 0.2 });
    G.fx.burst(point, { count: weak ? 14 : 8, color: [0.55, 0.38, 0.2], speed: 3, size: 0.07, life: 0.8, gravity: 9 });
    t.wobble = 0.35;
    if (t.wood <= 0) this.fellTree(t);
    return { weak };
  }

  fellTree(t) {
    t.alive = false;
    G.physics.remove(t.col);
    if (this.stumps.length >= 96) this.stumps.shift();
    this.stumps.push(t);
    this.refreshStumps();
    t.stumpCol = G.physics.add({ shape: 'cyl', x: t.x, z: t.z, r: 0.45 * t.s, y0: t.y - 1, y1: t.y + 0.45, solid: true, ray: true, kind: 'junk', ref: t });
    const [tm, fm] = this.treeMeshes(t);
    hideInst(tm, t.idx); hideInst(fm, t.idx);
    if (this.xTree === t) { this.xTree = null; this.xMark.visible = false; }
    const g = t.type === 'pine' ? this.pineGeo : this.oakGeo;
    const grp = new THREE.Group();
    const a = new THREE.Mesh(g.trunk, t.type === 'pine' ? MAT.bark : MAT.barkOak), b = new THREE.Mesh(g.foliage, t.type === 'pine' ? MAT.pine : MAT.leaves);
    a.castShadow = b.castShadow = true;
    const P = this.playerPos();
    const dir = new THREE.Vector3(t.x - P.x, 0, t.z - P.z).normalize();
    const yaw = Math.atan2(dir.x, dir.z); // pivot falls along +z local
    const inner = new THREE.Group();
    inner.add(a, b); inner.rotation.y = t.rot - yaw; inner.scale.setScalar(t.s);
    const pivot = new THREE.Group();
    pivot.add(inner);
    grp.add(pivot);
    grp.position.set(t.x, t.y, t.z);
    grp.rotation.y = yaw;
    G.scene.add(grp);
    this.falling.push({ grp, pivot, ang: 0, vel: 0.15, state: 0, timer: 0, t, dir, len: (t.type === 'pine' ? 11 : 7) * t.s });
    G.audio.play('tree_creak', { pos: new THREE.Vector3(t.x, t.y + 3, t.z) });
    t.respawn = 300;
    G.hud.toast('Tree felled', 'wood');
  }

  hitNode(n, point, tool) {
    const P = G.camera.position;
    let weak = false;
    if (n.glintPos && this.gNode === n && point.distanceTo(n.glintPos) < 0.5) weak = true;
    if (this.gNode && this.gNode !== n) { this.gNode.glintPos = null; this.gNode.streak = 0; }
    this.gNode = n;
    if (!n.glintPos || weak) this.placeGlint(n, P);
    const mult = tool.ore * (weak ? 2 : 1);
    if (weak) { n.streak++; G.audio.play('weak_rock', { pos: point, pitch: 1 + Math.min(n.streak, 8) * 0.12 }); }
    else n.streak = 0;
    G.audio.play('stone_hit', { pos: point, pitch: 0.9 + Math.random() * 0.2 });
    G.fx.burst(point, { count: 10, color: [0.6, 0.58, 0.55], speed: 3.5, size: 0.06, life: 0.7, gravity: 12 });
    G.fx.burst(point, { count: weak ? 10 : 4, color: [1, 0.8, 0.4], speed: 5, size: 0.04, life: 0.3, gravity: 6, additive: true });
    if (n.kind === 'stone') {
      const a = Math.min(n.left, Math.max(1, Math.round(10 * mult)));
      n.left -= a; G.inv.give('stone', a);
    } else {
      const a = Math.min(n.left, Math.max(1, Math.round(7 * mult)));
      n.left -= a; G.inv.give(n.kind === 'sulfur' ? 'sulfur_ore' : 'metal_ore', a);
      const s = Math.max(1, Math.round(3 * mult)); G.inv.give('stone', s);
    }
    if (n.left <= 0) {
      n.alive = false; n.shrink = 1; n.respawn = 240;
      G.physics.remove(n.col);
      if (this.gNode === n) { this.gNode = null; this.glint.visible = false; }
      G.audio.play('demolish', { pos: point, vol: 0.6 });
      G.fx.burst(new THREE.Vector3(n.x, n.y + 0.6 * n.s, n.z), { count: 40, color: [0.55, 0.53, 0.5], speed: 4, size: 0.12, life: 1.2, gravity: 10, spread: 1 });
      G.fx.dust(new THREE.Vector3(n.x, n.y + 0.5, n.z), 1.5);
    }
    return { weak };
  }

  placeGlint(n, from) {
    const base = Math.atan2(from.z - n.z, from.x - n.x) + (Math.random() - 0.5) * 1.8;
    const el = 0.15 + Math.random() * 0.6;
    const dir = new THREE.Vector3(Math.cos(base) * Math.cos(el), Math.sin(el), Math.sin(base) * Math.cos(el));
    const c = new THREE.Vector3(n.x, n.y + 0.35 * n.s * n.sy, n.z);
    const o = c.clone().addScaledVector(dir, 4);
    const h = this.refineNode(n, o, dir.clone().negate(), 6);
    if (h) n.glintPos = o.addScaledVector(dir.clone().negate(), h.t).addScaledVector(dir, 0.05);
    else n.glintPos = c.addScaledVector(dir, n.s);
  }

  hitBarrel(b, dmg, point) {
    b.hp -= dmg;
    G.audio.play('barrel_hit', { pos: point, pitch: 0.9 + Math.random() * 0.2 });
    G.fx.burst(point, { count: 6, color: [1, 0.75, 0.35], speed: 5, size: 0.04, life: 0.25, gravity: 5, additive: true });
    if (b.hp <= 0) {
      b.alive = false; b.respawn = 240;
      hideInst(b.mesh, b.idx);
      G.physics.remove(b.col);
      G.audio.play('barrel_break', { pos: point });
      const c = b.blue ? [0.15, 0.25, 0.45] : [0.5, 0.15, 0.1];
      G.fx.burst(new THREE.Vector3(b.x, b.y + 0.5, b.z), { count: 30, color: c, speed: 4, size: 0.1, life: 1.2, gravity: 12, spread: 0.4 });
      G.fx.spawnDrops(new THREE.Vector3(b.x, b.y + 0.3, b.z), rollLoot('barrel'));
    }
  }

  hitCrate(c, dmg, point) {
    if (c.military) { G.audio.play('barrel_hit', { pos: point, pitch: 0.6 }); return; }
    c.hp -= dmg;
    G.audio.play('chop', { pos: point, pitch: 1.3 });
    G.fx.burst(point, { count: 6, color: [0.6, 0.45, 0.25], speed: 3, size: 0.06, life: 0.6, gravity: 9 });
    if (c.hp <= 0) this.breakCrate(c);
  }
  breakCrate(c) {
    c.alive = false; c.respawn = 300;
    hideInst(this.crateMesh, c.idx);
    G.physics.remove(c.col);
    G.audio.play('wood_break', { pos: new THREE.Vector3(c.x, c.y + 0.4, c.z) });
    G.fx.burst(new THREE.Vector3(c.x, c.y + 0.4, c.z), { count: 30, color: [0.6, 0.45, 0.25], speed: 4, size: 0.1, life: 1.2, gravity: 12, spread: 0.5 });
    const items = c.container.slots.filter(Boolean);
    if (items.length) G.fx.spawnDrops(new THREE.Vector3(c.x, c.y + 0.3, c.z), items);
    if (G.ui.lootTarget === c.container) G.ui.closeLoot();
  }
  crateClosed(c) {
    if (c.alive && c.container.slots.every(s => !s)) { this.breakCrate(c); }
  }

  pickHemp(h) {
    h.alive = false; h.respawn = 180;
    hideInst(this.hempMesh, h.idx);
    G.physics.remove(h.col);
    G.inv.give('cloth', 10);
    G.audio.play('pickup', { pos: new THREE.Vector3(h.x, h.y + 0.7, h.z) });
    G.audio.play('step_grass', { pos: new THREE.Vector3(h.x, h.y + 0.5, h.z) });
  }
  pickMush(m) {
    m.alive = false; m.respawn = 200;
    hideInst(this.mushMesh, m.idx);
    G.physics.remove(m.col);
    G.inv.give('mushroom', 1);
    G.audio.play('pickup', { pos: new THREE.Vector3(m.x, m.y, m.z) });
  }

  // ------------------------------------------------ per frame
  update(dt) {
    windUniform.value = G.time;
    const P = this.playerPos();
    this.updateGrass(P.x, P.z);
    this.updateFerns(P.x, P.z);

    // falling trees
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.timer += dt;
      if (f.state === 0) {
        f.vel += (0.5 + Math.sin(f.ang) * 3.2) * dt;
        f.ang += f.vel * dt;
        // ground stop: check terrain at the tree tip direction
        const lim = Math.PI / 2 - Math.atan2(G.terrain.heightAt(f.t.x + f.dir.x * f.len * 0.6, f.t.z + f.dir.z * f.len * 0.6) - f.t.y, f.len * 0.6) + 0.02;
        if (f.ang >= lim) {
          f.ang = lim; f.state = 1; f.timer = 0;
          const tip = new THREE.Vector3(f.t.x + f.dir.x * f.len * 0.6, f.t.y + 1, f.t.z + f.dir.z * f.len * 0.6);
          G.audio.play('tree_fall', { pos: tip });
          for (let k = 0; k < 5; k++) G.fx.dust(new THREE.Vector3(f.t.x + f.dir.x * f.len * k / 5, f.t.y + 0.5, f.t.z + f.dir.z * f.len * k / 5), 2.2);
          const d = Math.hypot(P.x - tip.x, P.z - tip.z);
          if (d < 25) G.player.shake(0.5 * (1 - d / 25));
        }
        f.pivot.rotation.x = f.ang;
      } else if (f.state === 1) {
        // small bounce then settle
        f.pivot.rotation.x = f.ang - Math.sin(Math.min(f.timer * 8, Math.PI)) * 0.05;
        if (f.timer > 4) { f.state = 2; f.timer = 0; }
      } else {
        f.grp.position.y -= dt * 0.8;
        if (f.timer > 3) { G.scene.remove(f.grp); this.falling.splice(i, 1); }
      }
    }
    // tree wobble on hit
    if (this.xTree && this.xTree.alive && this.xTree.wobble > 0) {
      const t = this.xTree;
      t.wobble = Math.max(0, t.wobble - dt);
      const w = Math.sin(t.wobble * 40) * t.wobble * 0.03;
      const [, fm] = this.treeMeshes(t);
      setInst(fm, t.idx, t.x, t.y, t.z, t.rot, t.s, t.s, t.s, w, w * 0.5);
    }
    // depleted node shrink
    for (const n of this.nodes) {
      if (n.shrink > 0) {
        n.shrink = Math.max(0, n.shrink - dt * 2.5);
        if (n.shrink > 0) setInst(n.mesh, n.idx, n.x, n.y - (1 - n.shrink) * 0.5, n.z, n.rot, n.sc * n.shrink, n.scy * n.shrink, n.sc * n.shrink);
        else hideInst(n.mesh, n.idx);
      }
    }
    // markers
    if (this.xTree && this.xTree.alive && this.xTree.weak && Math.hypot(P.x - this.xTree.x, P.z - this.xTree.z) < 14) {
      const t = this.xTree, r = (t.type === 'pine' ? 0.27 : 0.36) * t.s + 0.03;
      const x = t.x + Math.cos(t.weak.a) * r, z = t.z + Math.sin(t.weak.a) * r;
      this.xMark.position.set(x, t.weak.y, z);
      this.xMark.rotation.set(0, Math.atan2(Math.cos(t.weak.a), Math.sin(t.weak.a)), 0);
      this.xMark.visible = true;
    } else this.xMark.visible = false;
    if (this.gNode && this.gNode.alive && this.gNode.glintPos && P.distanceTo(this.gNode.glintPos) < 14) {
      this.glint.position.copy(this.gNode.glintPos);
      const s = 0.55 + Math.sin(G.time * 7) * 0.15;
      this.glint.scale.set(s, s, s);
      this.glint.material.rotation = G.time * 0.8;
      this.glint.visible = true;
    } else this.glint.visible = false;

    // respawns (amortized)
    this._rs = (this._rs || 0) + dt;
    if (this._rs > 1) {
      const step = this._rs; this._rs = 0;
      const far = (o, d = 30) => Math.hypot(P.x - o.x, P.z - o.z) > d;
      for (const t of this.trees) if (!t.alive && (t.respawn -= step) <= 0 && far(t)) this.spawnTree(t);
      for (const n of this.nodes) if (!n.alive && n.shrink <= 0 && (n.respawn -= step) <= 0 && far(n)) this.spawnNode(n);
      for (const h of this.hemps) if (!h.alive && (h.respawn -= step) <= 0 && far(h, 15)) this.spawnHemp(h);
      for (const m of this.mushrooms) if (!m.alive && (m.respawn -= step) <= 0 && far(m, 15)) this.spawnMush(m);
      for (const b of this.berries) if (!b.alive && (b.respawn -= step) <= 0 && far(b, 15)) this.spawnBerry(b);
      for (const b of this.barrels) if (!b.alive && (b.respawn -= step) <= 0 && far(b)) this.spawnBarrel(b);
      for (const c of this.crates) if (!c.alive && (c.respawn -= step) <= 0 && far(c)) this.spawnCrate(c);
    }
  }
}
