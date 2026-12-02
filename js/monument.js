// "Abandoned Radio Station": a coastal monument with concrete bunkers, a lattice radio
// mast with a blinking beacon, scattered junk and military crates holding high-tier loot.
import * as THREE from 'three';
import G from './game.js';
import { MAT, boxGeo } from './models.js';
import { A } from './assets.js';
import { boxPoly } from './physics.js';
import { rollLoot } from './items.js';
import { mulberry32 } from './noise.js';
import { roadDist } from './terrain.js';

export class Monument {
  constructor() {
    this.crates = [];
    this.group = new THREE.Group();
    G.scene.add(this.group);
    this.findSite();
    this.build();
  }

  findSite() {
    const rng = mulberry32(31337);
    const T = G.terrain;
    let best = null, bestScore = 1e9;
    for (let i = 0; i < 4000; i++) {
      const a = rng() * Math.PI * 2, r = 120 + rng() * 140;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = T.heightAt(x, z);
      if (h < 4 || h > 30) continue;
      let mn = 1e9, mx = -1e9;
      for (let k = 0; k < 16; k++) {
        const aa = k / 16 * Math.PI * 2;
        for (const rr of [8, 16, 22]) { const hh = T.heightAt(x + Math.cos(aa) * rr, z + Math.sin(aa) * rr); mn = Math.min(mn, hh); mx = Math.max(mx, hh); }
      }
      if (T.inWaterPond(x, z)) continue;
      const score = (mx - mn) + Math.max(0, 15 - roadDist(x, z)) * 0.2;
      if (score < bestScore) { bestScore = score; best = { x, z, y: mn + 0.05, rot: rng() * Math.PI * 2 }; }
    }
    this.site = best || { x: 0, z: 0, y: T.heightAt(0, 0), rot: 0 };
    this.pos = new THREE.Vector3(this.site.x, this.site.y, this.site.z);
    // clear nature from the site
    const N = G.nature;
    const clear = (o) => Math.hypot(o.x - this.site.x, o.z - this.site.z) < 26;
    for (const t of N.trees) if (t.alive && clear(t)) N.fellTreeSilent ? N.fellTreeSilent(t) : (G.physics.remove(t.col), t.alive = false, t.respawn = 1e9, this._hideTree(t));
    for (const n of N.nodes) if (n.alive && clear(n)) { G.physics.remove(n.col); n.alive = false; n.respawn = 1e9; n.mesh.setMatrixAt(n.idx, new THREE.Matrix4().makeScale(0, 0, 0)); n.mesh.instanceMatrix.needsUpdate = true; }
    for (const b of N.boulders) if (clear(b) && b.mi) { b.mi.setMatrixAt(b.idx, new THREE.Matrix4().makeScale(0, 0, 0)); b.mi.instanceMatrix.needsUpdate = true; }
    for (const list of [N.hemps, N.mushrooms, N.berries]) for (const o of list) if (o.alive && clear(o)) { o.alive = false; o.respawn = 1e9; G.physics.remove(o.col); }
    N.bushes = N.bushes.filter(b => !clear(b));
  }

  _hideTree(t) {
    const [tm, fm] = G.nature.treeMeshes(t);
    const z = new THREE.Matrix4().makeScale(0, 0, 0);
    tm.setMatrixAt(t.idx, z); fm.setMatrixAt(t.idx, z);
    tm.instanceMatrix.needsUpdate = fm.instanceMatrix.needsUpdate = true;
  }

  // local (x,z) in site frame -> world
  w(lx, lz) {
    const c = Math.cos(this.site.rot), s = Math.sin(this.site.rot);
    return [this.site.x + lx * c - lz * s, this.site.z + lx * s + lz * c];
  }

  box(lx, ly, lz, w, h, d, mat, solid = true, uv = 2) {
    const m = new THREE.Mesh(boxGeo(w, h, d, uv), mat);
    const [x, z] = this.w(lx, lz);
    m.position.set(x, this.site.y + ly + h / 2, z);
    m.rotation.y = -this.site.rot;
    m.castShadow = m.receiveShadow = true;
    this.group.add(m);
    if (solid) G.physics.add(boxPoly(x, z, w / 2, d / 2, this.site.rot, this.site.y + ly, this.site.y + ly + h, { kind: 'junk', ref: this }));
    return m;
  }

  model(name, size, lx, lz, rotY = 0, byHeight = false, collide = true) {
    const md = A.models[name];
    const g = new THREE.Group();
    const sc = size / (byHeight ? md.size.y : Math.max(md.size.x, md.size.z));
    for (const p of md.parts) { const m = new THREE.Mesh(p.geometry, p.material); m.castShadow = m.receiveShadow = true; g.add(m); }
    const [x, z] = this.w(lx, lz);
    g.scale.setScalar(sc); g.position.set(x, this.site.y, z); g.rotation.y = -this.site.rot + rotY;
    this.group.add(g);
    if (collide) G.physics.add({ shape: 'cyl', x, z, r: Math.max(md.size.x, md.size.z) * sc * 0.45, y0: this.site.y - 1, y1: this.site.y + md.size.y * sc, solid: true, ray: true, kind: 'junk', ref: this });
    return g;
  }

  bunker(cx, cz, w, d) {
    const H = 3.2, t = 0.35;
    const C = MAT.concrete;
    this.box(cx, 0, cz - d / 2, w, H, t, C);                 // back
    this.box(cx - w / 2, 0, cz, t, H, d, C);                 // left
    this.box(cx + w / 2, 0, cz, t, H, d, C);                 // right
    const gap = 1.6;
    this.box(cx - (w / 4 + gap / 4), 0, cz + d / 2, w / 2 - gap / 2, H, t, C);
    this.box(cx + (w / 4 + gap / 4), 0, cz + d / 2, w / 2 - gap / 2, H, t, C);
    this.box(cx, 2.4, cz + d / 2, gap, H - 2.4, t, C);
    this.box(cx, H, cz, w + 0.6, 0.3, d + 0.6, C);            // roof (walkable)
    this.box(cx, 0, cz, w, 0.12, d, C, false);              // floor
    // rusted roof vent + sheet metal patch
    this.box(cx + w / 4, H + 0.3, cz - d / 4, 0.8, 0.6, 0.8, MAT.rust);
  }

  build() {
    const C = MAT.concrete;
    // cracked concrete apron
    this.box(0, -0.4, 0, 34, 0.5, 26, C, false, 3);
    this.bunker(-8, -4, 9, 7);
    this.bunker(8, 3, 7, 6);
    // radio mast: four legs, cross bracing, platform, beacon
    const H = 28;
    const leg = new THREE.CylinderGeometry(0.09, 0.14, H, 6);
    const base = [[-1.4, -1.4], [1.4, -1.4], [1.4, 1.4], [-1.4, 1.4]];
    const mx = 6, mz = -7;
    for (const [lx, lz] of base) {
      const m = new THREE.Mesh(leg, MAT.metalDark);
      const top = [lx * 0.25, lz * 0.25];
      const [x0, z0] = this.w(mx + lx, mz + lz), [x1, z1] = this.w(mx + top[0], mz + top[1]);
      m.position.set((x0 + x1) / 2, this.site.y + H / 2, (z0 + z1) / 2);
      m.lookAt(x1, this.site.y + H, z1); m.rotateX(Math.PI / 2);
      m.castShadow = true; this.group.add(m);
      G.physics.add({ shape: 'cyl', x: x0, z: z0, r: 0.2, y0: this.site.y - 1, y1: this.site.y + 4, solid: true, ray: true, kind: 'junk', ref: this });
    }
    for (let k = 1; k < 9; k++) {
      const y = k * H / 9, s = 1.4 * (1 - y / H * 0.75);
      for (const [a, b] of [[[-s, -s], [s, -s]], [[s, -s], [s, s]], [[s, s], [-s, s]], [[-s, s], [-s, -s]]]) {
        const [x0, z0] = this.w(mx + a[0], mz + a[1]), [x1, z1] = this.w(mx + b[0], mz + b[1]);
        const len = Math.hypot(x1 - x0, z1 - z0);
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, len), MAT.rust);
        m.position.set((x0 + x1) / 2, this.site.y + y, (z0 + z1) / 2);
        m.lookAt(x1, this.site.y + y, z1); m.castShadow = true;
        this.group.add(m);
      }
    }
    const [bx, bz] = this.w(mx, mz);
    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1a10, emissiveIntensity: 0 }));
    this.beacon.position.set(bx, this.site.y + H + 0.3, bz);
    this.group.add(this.beacon);
    this.beaconLight = new THREE.PointLight(0xff2010, 0, 40, 2);
    this.beaconLight.position.copy(this.beacon.position);
    this.group.add(this.beaconLight);
    // satellite dish on the big bunker roof
    const dish = new THREE.Mesh(new THREE.SphereGeometry(1.4, 18, 10, 0, Math.PI * 2, 0, Math.PI / 3.2), MAT.sheet);
    const [dx, dz] = this.w(-10, -5);
    dish.position.set(dx, this.site.y + 4.4, dz); dish.rotation.set(-1.0, -this.site.rot + 0.6, 0);
    dish.material = MAT.sheet; dish.castShadow = true;
    this.group.add(dish);
    // fences of corrugated sheets
    for (const [lx, lz, w, r] of [[-16, 6, 6, 0], [-16, -10, 6, 0], [16, -9, 5, 0.1], [0, 12.5, 7, Math.PI / 2]]) {
      const m = this.box(lx, 0, lz, 0.06, 2, w, MAT.sheet, true, 2);
      m.rotation.y += r; m.rotation.z = 0.04;
    }
    // props
    this.model('barrel_03', 1.0, -3, 5, 0, true); this.model('barrel_03', 1.0, -2.2, 5.6, 1, true);
    this.model('old_tyre', 0.8, 13, 6, 0.4); this.model('metal_jerrycan', 0.48, 3, -2, 0.8, true);
    this.model('old_tyre', 0.8, -13, 1, 1.2);
    // loot barrels via the nature system's barrels would be instanced; here we place static military crates
    for (const [lx, lz, r] of [[-8, -5.5, 0.1], [-10.5, -3, 1.57], [8, 2, 0.2], [2, 8, 0.6]]) this.addCrate(lx, lz, r);
  }

  addCrate(lx, lz, rot) {
    const md = A.models.old_military_crate;
    const sc = 1.25 / Math.max(md.size.x, md.size.z);
    const g = this.model('old_military_crate', 1.25, lx, lz, rot, false, false);
    const [x, z] = this.w(lx, lz);
    const c = { military: true, alive: true, x, z, y: this.site.y, mesh: g, respawn: 0 };
    c.container = { name: 'Military Crate', slots: new Array(12).fill(null), pos: new THREE.Vector3(x, this.site.y, z) };
    this.fill(c);
    c.col = G.physics.add(boxPoly(x, z, md.size.x * sc / 2, md.size.z * sc / 2, this.site.rot - rot, this.site.y - 0.5, this.site.y + md.size.y * sc, { kind: 'crate', ref: c }));
    this.crates.push(c);
  }

  fill(c) {
    c.container.slots.fill(null);
    rollLoot('military').forEach((it, i) => { c.container.slots[i] = G.inv.newItem(it.id, it.qty); });
    c.mesh.visible = true; c.alive = true;
  }

  closed(c) {
    if (c.container.slots.every(s => !s)) {
      c.alive = false; c.mesh.visible = false; c.respawn = 360;
      G.physics.remove(c.col);
      G.hud.toast('Military crate emptied - it will be restocked later', 'info');
    }
  }

  update(dt) {
    const blink = (G.time % 2) < 0.25 ? 1 : 0;
    this.beacon.material.emissiveIntensity = blink * 6;
    this.beaconLight.intensity = blink * 20 * (1 - G.sky.daylight * 0.8);
    for (const c of this.crates) {
      if (!c.alive && (c.respawn -= dt) <= 0 && G.player.pos.distanceTo(c.container.pos) > 40) { this.fill(c); G.physics.add(c.col); }
    }
    if (!G.stats.visitedMonument && G.player.pos.distanceTo(this.pos) < 30) {
      G.stats.visitedMonument = true;
      G.hud.toast('Discovered: Abandoned Radio Station', 'good');
    }
  }
}
