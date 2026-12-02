// Base building: snapped placement previews, tiers/upgrades, repair, decay, tool cupboard,
// doors, and deployables (campfire, furnace, tool cupboard, storage box, sleeping bag).
import * as THREE from 'three';
import G from './game.js';
import { MAT, boxGeo, mergeGeos, rockGeo } from './models.js';
import { TIERS, TIER_ORDER, ITEMS } from './items.js';
import { makePoly, boxPoly, Physics } from './physics.js';
import { A } from './assets.js';

const SQ3 = Math.sqrt(3);
const SHAPE = {
  sq: { n: 4, inr: 1.5, phi0: 0 },
  tri: { n: 3, inr: 3 / (2 * SQ3), phi0: Math.PI / 2 },
};
export const PIECES = {
  foundation: { name: 'Foundation', shape: 'sq', f: 1, cell: true, found: true },
  tri_foundation: { name: 'Triangle Foundation', shape: 'tri', f: 0.5, cell: true, found: true },
  wall: { name: 'Wall', f: 1, wall: true },
  doorway: { name: 'Doorway', f: 0.7, wall: true },
  door: { name: 'Wooden Door', door: true, cost: { wood: 150 }, hp: 200 },
  floor: { name: 'Floor', shape: 'sq', f: 0.5, cell: true },
  tri_floor: { name: 'Triangle Floor', shape: 'tri', f: 0.25, cell: true },
  stairs: { name: 'Stairs', f: 1, stairs: true },
};
const PLAN_ORDER = ['foundation', 'tri_foundation', 'wall', 'doorway', 'door', 'floor', 'tri_floor', 'stairs'];
const TIER_MAT = () => ({ twig: MAT.twig, wood: MAT.planks, stone: MAT.stoneBlocks, metal: MAT.sheet });
const TC_RADIUS = 30;
const DECAY = { twig: 1 / 600, wood: 1 / 10800, stone: 1 / 18000, metal: 1 / 28800 };

const ang = (a) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
const k4 = (v) => Math.round(v * 4);
const keyOf = (x, y, z) => `${k4(x)},${k4(y)},${k4(z)}`;

function shapeVerts(shape, cx, cz, yaw, scale = 1) {
  const S = SHAPE[shape];
  const R = S.inr / Math.cos(Math.PI / S.n) * scale;
  const out = [];
  for (let k = 0; k < S.n; k++) {
    const a = yaw + S.phi0 + (k + 0.5) * Math.PI * 2 / S.n;
    out.push([cx + Math.cos(a) * R, cz + Math.sin(a) * R]);
  }
  return out;
}
function shapeEdges(shape, cx, cz, yaw) {
  const S = SHAPE[shape];
  const out = [];
  for (let k = 0; k < S.n; k++) {
    const a = yaw + S.phi0 + k * Math.PI * 2 / S.n;
    out.push({ a, x: cx + Math.cos(a) * S.inr, z: cz + Math.sin(a) * S.inr });
  }
  return out;
}

// Convex polygon overlap (SAT) in XZ
function polysOverlap(A, B) {
  for (const P of [A, B]) {
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      const nx = b[1] - a[1], nz = -(b[0] - a[0]);
      let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
      for (const p of A) { const d = p[0] * nx + p[1] * nz; minA = Math.min(minA, d); maxA = Math.max(maxA, d); }
      for (const p of B) { const d = p[0] * nx + p[1] * nz; minB = Math.min(minB, d); maxB = Math.max(maxB, d); }
      if (maxA <= minB || maxB <= minA) return false;
    }
  }
  return true;
}

// prism geometry from local polygon pts [[x,z]..] (CCW by angle), world-scaled UVs
function prismGeo(pts, y0, y1, sc = 1.5) {
  const pos = [], uv = [];
  const P = (x, y, z, u, v) => { pos.push(x, y, z); uv.push(u, v); };
  const n = pts.length;
  for (let i = 1; i < n - 1; i++) {
    const a = pts[0], b = pts[i + 1], c = pts[i];
    P(a[0], y1, a[1], a[0] / sc, a[1] / sc); P(b[0], y1, b[1], b[0] / sc, b[1] / sc); P(c[0], y1, c[1], c[0] / sc, c[1] / sc);
    const b2 = pts[i], c2 = pts[i + 1];
    P(a[0], y0, a[1], a[0] / sc, a[1] / sc); P(b2[0], y0, b2[1], b2[0] / sc, b2[1] / sc); P(c2[0], y0, c2[1], c2[0] / sc, c2[1] / sc);
  }
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) / sc;
    const v0 = y0 / sc, v1 = y1 / sc;
    P(a[0], y0, a[1], 0, v0); P(b[0], y1, b[1], L, v1); P(b[0], y0, b[1], L, v0);
    P(a[0], y0, a[1], 0, v0); P(a[0], y1, a[1], 0, v1); P(b[0], y1, b[1], L, v1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export class Building {
  constructor() {
    this.pieces = [];
    this.deploys = [];
    this.cells = new Map();   // cellKey -> piece (foundation/floor)
    this.walls = new Map();   // edgeKey -> piece (wall/doorway)
    this.planType = 'foundation';
    this.rot = 0;
    this.geoCache = {};
    this.previewMatOk = new THREE.MeshBasicMaterial({ color: 0x3aa0ff, transparent: true, opacity: 0.38, depthWrite: false });
    this.previewMatBad = new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.38, depthWrite: false });
    this.preview = null; this.previewKey = '';
    this.pending = null;
    this._t = 0;
  }

  // ------------------------------------------------------------ geometry
  geo(type, shape) {
    const k = type + (shape || '');
    if (this.geoCache[k]) return this.geoCache[k];
    let g;
    const local = (sh) => shapeVerts(sh, 0, 0, 0);
    switch (type) {
      case 'foundation': case 'tri_foundation': g = prismGeo(local(PIECES[type].shape), -3, 0); break;
      case 'floor': case 'tri_floor': g = prismGeo(local(PIECES[type].shape), -0.15, 0); break;
      case 'wall': g = boxGeo(0.2, 3, 3).translate(0, 1.5, 0); break;
      case 'doorway': g = mergeGeos([
        boxGeo(0.2, 3, 0.9).translate(0, 1.5, -1.05), boxGeo(0.2, 3, 0.9).translate(0, 1.5, 1.05), boxGeo(0.2, 0.8, 1.2).translate(0, 2.6, 0)]); break;
      case 'door': g = mergeGeos([boxGeo(0.07, 2.15, 1.15, 1.2).translate(0, 1.075, 0.575),
        new THREE.CylinderGeometry(0.03, 0.03, 0.18, 6).rotateZ(Math.PI / 2).translate(0, 1.05, 1.0)]); break;
      case 'stairs': {
        const parts = [];
        for (let k2 = 0; k2 < 6; k2++) parts.push(boxGeo(0.5, (k2 + 1) * 0.5, 2.6).translate(-1.25 + k2 * 0.5, (k2 + 1) * 0.25, 0));
        g = mergeGeos(parts); break;
      }
    }
    this.geoCache[k] = g;
    return g;
  }

  pieceMesh(type, tier) {
    const d = PIECES[type];
    const mat = d.door ? MAT.door : TIER_MAT()[tier];
    const m = new THREE.Mesh(this.geo(type, d.shape), mat);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  // ------------------------------------------------------------ queries
  nearby(p, r = 16) {
    return this.pieces.filter(q => Math.abs(q.x - p.x) < r && Math.abs(q.z - p.z) < r && Math.abs(q.y - p.y) < r);
  }
  cellPieces(list) { return list.filter(q => PIECES[q.type].cell); }
  wallPieces(list) { return list.filter(q => PIECES[q.type].wall); }

  privilegeAt(p) {
    for (const d of this.deploys) if (d.type === 'tool_cupboard' && Math.hypot(d.pos.x - p.x, d.pos.z - p.z) < TC_RADIUS && Math.abs(d.pos.y - p.y) < 30) return d;
    return null;
  }
  decayingNear(p) {
    if (this._decNearT && G.time - this._decNearT.t < 1) return this._decNearT.v;
    let v = false;
    for (const q of this.pieces) if (Math.hypot(q.x - p.x, q.z - p.z) < 20 && !this.privilegeAt(q)) { v = true; break; }
    this._decNearT = { t: G.time, v };
    return v;
  }

  static distToRay(p, o, d) {
    const v = new THREE.Vector3().subVectors(p, o);
    const t = Math.max(0, Math.min(12, v.dot(d)));
    return { d: v.addScaledVector(d, -t).length(), t };
  }

  // ------------------------------------------------------------ candidates
  attachCells(list, shape, out) {
    const S = SHAPE[shape];
    for (const c of list) {
      for (const e of shapeEdges(PIECES[c.type].shape, c.x, c.z, c.yaw)) {
        const cx = e.x + Math.cos(e.a) * S.inr, cz = e.z + Math.sin(e.a) * S.inr;
        out.push({ x: cx, z: cz, y: c.y, yaw: e.a + Math.PI - S.phi0, shape });
      }
    }
  }

  candidates(type, o, d, aim) {
    const def = PIECES[type];
    const near = this.nearby(aim || o, 16);
    const out = [];
    if (type === 'foundation' || type === 'tri_foundation') {
      this.attachCells(near.filter(q => PIECES[q.type].found), def.shape, out);
    } else if (type === 'floor' || type === 'tri_floor') {
      const S = SHAPE[def.shape];
      for (const w of this.wallPieces(near)) {
        for (const s of [0, Math.PI]) {
          const a = w.yaw + s;
          out.push({ x: w.x + Math.cos(a) * S.inr, z: w.z + Math.sin(a) * S.inr, y: w.y + 3, yaw: a + Math.PI - S.phi0, shape: def.shape });
        }
      }
      this.attachCells(near.filter(q => q.type === 'floor' || q.type === 'tri_floor'), def.shape, out);
    } else if (def.wall) {
      for (const c of this.cellPieces(near)) for (const e of shapeEdges(PIECES[c.type].shape, c.x, c.z, c.yaw)) out.push({ x: e.x, z: e.z, y: c.y, yaw: e.a });
      for (const w of this.wallPieces(near)) out.push({ x: w.x, z: w.z, y: w.y + 3, yaw: w.yaw });
    } else if (def.door) {
      for (const w of near) if (w.type === 'doorway' && !w.door) out.push({ x: w.x, z: w.z, y: w.y, yaw: w.yaw + (this.rot % 2) * Math.PI, parent: w });
    } else if (def.stairs) {
      for (const c of near) if (c.type === 'foundation' || c.type === 'floor') out.push({ x: c.x, z: c.z, y: c.y, yaw: c.yaw + (this.rot % 4) * Math.PI / 2, cellOf: c });
    }
    // score by distance to aim ray
    let best = null, bd = 1e9;
    for (const c of out) {
      if (def.cell && this.cells.has(keyOf(c.x, c.y, c.z))) continue;
      if (def.wall && this.walls.has(keyOf(c.x, c.y, c.z))) continue;
      if (def.stairs && this.pieces.some(q => q.type === 'stairs' && Math.abs(q.x - c.x) < 0.3 && Math.abs(q.z - c.z) < 0.3 && Math.abs(q.y - c.y) < 0.3)) continue;
      const center = new THREE.Vector3(c.x, c.y + (def.wall || def.door || def.stairs ? 1.4 : 0), c.z);
      const r = Building.distToRay(center, o, d);
      if (r.t < 0.5) continue;
      const score = r.d;
      if (score < bd) { bd = score; best = c; }
    }
    const thr = def.cell ? 2.2 : 1.8;
    return best && bd < thr ? best : null;
  }

  // ------------------------------------------------------------ validation
  terrainCheck(pts, top) {
    const T = G.terrain;
    let mx = -1e9, mn = 1e9;
    for (const p of pts) { const h = T.heightAt(p[0], p[1]); mx = Math.max(mx, h); mn = Math.min(mn, h); }
    return { mx, mn };
  }

  blockedByWorld(poly, y0, y1, ignoreKinds = []) {
    const pc = makePoly(poly, y0, y1);
    const list = G.physics.query(pc.x - pc.br - 2, pc.z - pc.br - 2, pc.x + pc.br + 2, pc.z + pc.br + 2, []);
    for (const c of list) {
      if (!c.solid || c.kind === 'piece' || ignoreKinds.includes(c.kind)) continue;
      if (Physics.colYTop(c) <= y0 + 0.05 || Physics.colYBot(c) >= y1) continue;
      if (c.shape === 'poly') { if (polysOverlap(poly, c.pts)) return c; }
      else if (Physics.circlePush(pc, c.x, c.z, (c.cr ?? c.r) * 0.85)) return c;
    }
    // player
    const P = G.player;
    if (P.pos.y < y1 - 0.05 && P.pos.y + 1.8 > y0 && Physics.circlePush(pc, P.pos.x, P.pos.z, 0.3)) return { kind: 'player' };
    for (const a of G.animals.list) if (a.alive && Math.abs(a.pos.y - y0) < 4 && Physics.circlePush(pc, a.pos.x, a.pos.z, a.radius)) return { kind: 'animal' };
    return null;
  }

  evaluate(type, o, d) {
    const def = PIECES[type];
    const hit = G.physics.raycast(o, d, 10, { filter: c => c.solid });
    const aim = hit ? hit.point : o.clone().addScaledVector(d, 6);
    let c = this.candidates(type, o, d, aim);
    const res = { type, valid: false, reason: '', c: null };
    if (!c) {
      if (def.found) {
        if (!hit || hit.t > 8) { res.reason = 'Too far'; c = { x: aim.x, z: aim.z, y: aim.y, yaw: -G.player.yaw - Math.PI / 2 + this.rot * Math.PI / 12, free: true, shape: def.shape }; }
        else c = { x: aim.x, z: aim.z, y: 0, yaw: -G.player.yaw - Math.PI / 2 + this.rot * Math.PI / 12, free: true, shape: def.shape };
      } else {
        res.reason = def.door ? 'Aim at a doorway' : def.stairs ? 'Aim at a foundation or floor' : def.wall ? 'Aim at a foundation/floor edge' : 'Needs a wall or floor to attach to';
        res.c = { x: aim.x, z: aim.z, y: aim.y, yaw: -G.player.yaw - Math.PI / 2, shape: def.shape, ghost: true };
        return res;
      }
    }
    res.c = c;
    if (res.reason) return res;
    const dist = Math.hypot(c.x - G.player.pos.x, c.z - G.player.pos.z);
    if (dist > 9) { res.reason = 'Too far'; return res; }
    if (def.cell) {
      const poly = shapeVerts(def.shape, c.x, c.z, c.yaw);
      const small = shapeVerts(def.shape, c.x, c.z, c.yaw, 0.92);
      if (def.found) {
        const tc = this.terrainCheck(poly.concat([[c.x, c.z]]));
        if (c.free) {
          c.y = Math.max(tc.mx + 0.1, 0.4);
          if (tc.mx - tc.mn > 2.6) { res.reason = 'Ground too steep'; return res; }
        } else {
          if (tc.mx > c.y + 0.15) { res.reason = 'Blocked by terrain'; return res; }
          if (tc.mn < c.y - 2.9) { res.reason = 'Too high above ground'; return res; }
        }
        if (G.terrain.heightAt(c.x, c.z) < -1.2) { res.reason = 'Cannot build in water'; return res; }
      }
      const cy = c.y;
      for (const q of this.pieces) {
        const qd = PIECES[q.type];
        if (qd.cell) {
          const dy = Math.abs(q.y - cy);
          const tol = def.found && qd.found ? 2.9 : 0.4;
          if (dy < tol && polysOverlap(small, shapeVerts(qd.shape, q.x, q.z, q.yaw, 0.92))) { res.reason = 'Space occupied'; return res; }
        } else if (qd.stairs) {
          if (Math.abs(q.y + 3 - cy) < 0.4 && polysOverlap(small, shapeVerts('sq', q.x, q.z, q.yaw, 0.92))) { res.reason = 'Blocked by stairs'; return res; }
        }
      }
      const blk = this.blockedByWorld(small, def.found ? cy - 2.5 : cy - 0.15, cy + (def.found ? 0 : 0.1) + (def.found ? 0 : 0));
      if (blk) { res.reason = blk.kind === 'player' ? 'Blocked by you' : 'Blocked by ' + (blk.kind === 'tree' ? 'a tree' : blk.kind === 'animal' ? 'an animal' : 'an obstacle'); return res; }
    } else if (def.wall) {
      if (this.walls.has(keyOf(c.x, c.y, c.z))) { res.reason = 'Already a wall here'; return res; }
      const cx = Math.cos(c.yaw), cz = Math.sin(c.yaw);
      const poly = [[-0.1, -1.4], [0.1, -1.4], [0.1, 1.4], [-0.1, 1.4]].map(([lx, lz]) => [c.x + lx * cx - lz * cz, c.z + lx * cz + lz * cx]);
      const blk = this.blockedByWorld(poly, c.y + 0.1, c.y + 2.9);
      if (blk) { res.reason = blk.kind === 'player' ? 'Blocked by you' : 'Blocked'; return res; }
    } else if (def.door) {
      // ok
    } else if (def.stairs) {
      for (const q of this.pieces) {
        if (q.type === 'stairs' && Math.abs(q.x - c.x) < 0.3 && Math.abs(q.z - c.z) < 0.3 && Math.abs(q.y - c.y) < 0.3) { res.reason = 'Already stairs here'; return res; }
        if (PIECES[q.type].cell && Math.abs(q.y - (c.y + 3)) < 0.4 && polysOverlap(shapeVerts('sq', c.x, c.z, c.yaw, 0.9), shapeVerts(PIECES[q.type].shape, q.x, q.z, q.yaw, 0.9))) { res.reason = 'Floor above blocks stairs'; return res; }
      }
      const blk = this.blockedByWorld(shapeVerts('sq', c.x, c.z, c.yaw, 0.85), c.y + 0.05, c.y + 3);
      if (blk) { res.reason = blk.kind === 'player' ? 'Blocked by you' : 'Blocked'; return res; }
    }
    res.valid = true;
    return res;
  }

  costOf(type) {
    const def = PIECES[type];
    return def.door ? def.cost : TIERS.twig.cost(def.f);
  }
  costText(cost) {
    return Object.entries(cost).map(([id, n]) => `<span class="${G.inv.count(id) >= n ? 'ok' : 'bad'}">${n} ${ITEMS[id].name}</span>`).join(' ');
  }

  // ------------------------------------------------------------ preview (Building Plan)
  updatePlan(o, d) {
    const type = this.planType;
    const res = this.evaluate(type, o, d);
    const cost = this.costOf(type);
    const afford = G.inv.has(cost);
    this.pending = res;
    const key = type;
    if (this.previewKey !== key) {
      if (this.preview) G.scene.remove(this.preview);
      const def = PIECES[type];
      this.preview = new THREE.Mesh(this.geo(type, def.shape), this.previewMatOk);
      this.preview.renderOrder = 10;
      G.scene.add(this.preview);
      this.previewKey = key;
    }
    const c = res.c;
    const ok = res.valid && afford;
    this.preview.material = ok ? this.previewMatOk : this.previewMatBad;
    this.preview.visible = !!c;
    if (c) {
      const def = PIECES[type];
      if (def.door) {
        const ex = -Math.sin(c.yaw), ez = Math.cos(c.yaw);
        this.preview.position.set(c.x - ex * 0.575, c.y, c.z - ez * 0.575);
      } else this.preview.position.set(c.x, c.y, c.z);
      this.preview.rotation.set(0, -c.yaw, 0);
    }
    let txt = `<b>${PIECES[type].name}</b> · ${this.costText(cost)}`;
    if (!res.valid && res.reason) txt += `<br><span class="bad">${res.reason}</span>`;
    else if (!afford) txt += `<br><span class="bad">Not enough resources</span>`;
    txt += `<br><span class="muted">Hold RMB: choose piece · R: rotate · LMB: place</span>`;
    G.hud.setPrompt(txt);
  }
  hidePreview() {
    if (this.preview) this.preview.visible = false;
    if (this.dprev) this.dprev.visible = false;
  }

  placePending() {
    const r = this.pending;
    if (!r || !r.valid) { G.audio.play('error'); if (r && r.reason) G.hud.toast(r.reason, 'warn'); return false; }
    const cost = this.costOf(r.type);
    if (!G.inv.takeCost(cost)) { G.audio.play('error'); G.hud.toast('Not enough resources', 'warn'); return false; }
    const p = this.addPiece(r.type, r.c.x, r.c.y, r.c.z, r.c.yaw, PIECES[r.type].door ? 'wood' : 'twig', r.c.parent);
    G.audio.play('build_place', { pos: new THREE.Vector3(p.x, p.y + 1, p.z) });
    G.fx.dust(new THREE.Vector3(p.x, p.y, p.z), 1.2);
    return true;
  }

  // ------------------------------------------------------------ pieces
  addPiece(type, x, y, z, yaw, tier, parent) {
    const def = PIECES[type];
    const p = { type, x, y, z, yaw, tier, cols: [], created: G.time };
    p.maxHp = def.door ? def.hp : Math.round(TIERS[tier].hp * Math.max(0.5, def.f));
    p.hp = p.maxHp;
    if (def.door) {
      p.parent = parent; parent.door = p;
      p.open = 0; p.target = 0;
      const pivot = new THREE.Group();
      const m = this.pieceMesh(type, tier);
      pivot.add(m);
      const ex = -Math.sin(yaw), ez = Math.cos(yaw); // edge direction (local +z)
      p.hinge = new THREE.Vector3(x - ex * 0.575, y, z - ez * 0.575);
      pivot.position.copy(p.hinge);
      pivot.rotation.y = -yaw;
      p.mesh = pivot;
    } else {
      p.mesh = this.pieceMesh(type, tier);
      p.mesh.position.set(x, y, z);
      p.mesh.rotation.y = -yaw;
    }
    p.mesh.traverse(o => { o.userData.piece = p; });
    G.scene.add(p.mesh);
    this.pieces.push(p);
    if (def.cell) this.cells.set(keyOf(x, y, z), p);
    if (def.wall) this.walls.set(keyOf(x, y, z), p);
    this.buildColliders(p);
    return p;
  }

  buildColliders(p) {
    for (const c of p.cols) G.physics.remove(c);
    p.cols = [];
    const def = PIECES[p.type];
    const add = (c) => { c.kind = 'piece'; c.ref = p; G.physics.add(c); p.cols.push(c); };
    const box = (lx, lz, hx, hz, y0, y1) => {
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      add(boxPoly(p.x + lx * c - lz * s, p.z + lx * s + lz * c, hx, hz, p.yaw, y0, y1));
    };
    if (def.cell) add(makePoly(shapeVerts(def.shape, p.x, p.z, p.yaw), p.y - (def.found ? 3 : 0.15), p.y));
    else if (p.type === 'wall') box(0, 0, 0.1, 1.5, p.y, p.y + 3);
    else if (p.type === 'doorway') { box(0, -1.05, 0.1, 0.45, p.y, p.y + 3); box(0, 1.05, 0.1, 0.45, p.y, p.y + 3); box(0, 0, 0.1, 0.6, p.y + 2.2, p.y + 3); }
    else if (p.type === 'stairs') { for (let k = 0; k < 6; k++) box(-1.25 + k * 0.5, 0, 0.25, 1.3, p.y, p.y + (k + 1) * 0.5); }
    else if (def.door) {
      const a = p.yaw + p.open * Math.PI / 2; // swing
      const ex = -Math.sin(a), ez = Math.cos(a);
      add(boxPoly(p.hinge.x + ex * 0.575, p.hinge.z + ez * 0.575, 0.05, 0.56, a, p.y, p.y + 2.15));
    }
  }

  removePiece(p, silent) {
    const i = this.pieces.indexOf(p);
    if (i < 0) return;
    this.pieces.splice(i, 1);
    for (const c of p.cols) G.physics.remove(c);
    G.scene.remove(p.mesh);
    const def = PIECES[p.type];
    if (def.cell) this.cells.delete(keyOf(p.x, p.y, p.z));
    if (def.wall) this.walls.delete(keyOf(p.x, p.y, p.z));
    if (p.door) this.removePiece(p.door, true);
    if (def.door && p.parent) p.parent.door = null;
    for (const d of [...this.deploys]) if (d.support === p) this.removeDeploy(d, true);
    if (!silent) {
      G.audio.play('demolish', { pos: new THREE.Vector3(p.x, p.y + 1, p.z) });
      G.fx.dust(new THREE.Vector3(p.x, p.y + 1, p.z), 2);
    }
    this.checkSupport();
  }

  edgeHasCell(x, y, z) {
    for (const c of this.pieces) {
      const d = PIECES[c.type];
      if (!d.cell || Math.abs(c.y - y) > 0.1 || Math.hypot(c.x - x, c.z - z) > 2.5) continue;
      for (const e of shapeEdges(d.shape, c.x, c.z, c.yaw)) if (Math.abs(e.x - x) < 0.1 && Math.abs(e.z - z) < 0.1) return true;
    }
    return false;
  }

  checkSupport() {
    let changed = true;
    while (changed) {
      changed = false;
      // floors: BFS from directly supported
      const floors = this.pieces.filter(q => q.type === 'floor' || q.type === 'tri_floor');
      const sup = new Set();
      for (const f of floors) {
        for (const e of shapeEdges(PIECES[f.type].shape, f.x, f.z, f.yaw)) {
          const w = this.walls.get(keyOf(e.x, f.y - 3, e.z));
          if (w) { sup.add(f); break; }
        }
      }
      let grow = true;
      while (grow) {
        grow = false;
        for (const f of floors) {
          if (sup.has(f)) continue;
          for (const g of sup) {
            if (Math.abs(g.y - f.y) > 0.1 || Math.hypot(g.x - f.x, g.z - f.z) > 3.5) continue;
            const ge = shapeEdges(PIECES[g.type].shape, g.x, g.z, g.yaw);
            if (shapeEdges(PIECES[f.type].shape, f.x, f.z, f.yaw).some(e => ge.some(h => Math.abs(h.x - e.x) < 0.1 && Math.abs(h.z - e.z) < 0.1))) { sup.add(f); grow = true; break; }
          }
        }
      }
      for (const p of [...this.pieces]) {
        const d = PIECES[p.type];
        let ok = true;
        if (d.wall) ok = this.edgeHasCell(p.x, p.y, p.z) || !!this.walls.get(keyOf(p.x, p.y - 3, p.z));
        else if (p.type === 'floor' || p.type === 'tri_floor') ok = sup.has(p);
        else if (d.stairs) ok = this.pieces.some(c => (c.type === 'foundation' || c.type === 'floor') && Math.abs(c.x - p.x) < 0.2 && Math.abs(c.z - p.z) < 0.2 && Math.abs(c.y - p.y) < 0.1);
        if (!ok) { this.removePiece(p, false); changed = true; break; }
      }
    }
  }

  setTier(p, tier) {
    p.tier = tier;
    p.maxHp = Math.round(TIERS[tier].hp * Math.max(0.5, PIECES[p.type].f));
    p.hp = p.maxHp;
    p.mesh.material = TIER_MAT()[tier];
  }

  // ------------------------------------------------------------ hammer
  hammerTarget(o, d) {
    const hit = G.physics.raycast(o, d, 4.5, { filter: c => c.kind === 'piece' || c.kind === 'deploy' });
    if (!hit || !hit.col) return null;
    return hit.col.kind === 'piece' ? { piece: hit.col.ref, hit } : { deploy: hit.col.ref, hit };
  }

  repair(p) {
    if (p.hp >= p.maxHp) { G.audio.play('hammer', { pos: new THREE.Vector3(p.x, p.y + 1, p.z) }); return; }
    const def = PIECES[p.type];
    const full = def.door ? def.cost : TIERS[p.tier].cost(def.f);
    const cost = {};
    for (const [id, n] of Object.entries(full)) cost[id] = Math.max(1, Math.round(n * 0.1));
    if (!G.inv.takeCost(cost)) { G.audio.play('error'); G.hud.toast('Not enough resources to repair', 'warn'); return; }
    p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.25);
    G.audio.play('hammer', { pos: new THREE.Vector3(p.x, p.y + 1, p.z) });
    G.fx.burst(new THREE.Vector3(p.x, p.y + 1.2, p.z), { count: 8, color: [0.6, 0.5, 0.35], speed: 2, size: 0.06 });
  }

  hammerWheel(t) {
    if (t.deploy) {
      const d = t.deploy;
      G.hud.openRadial(ITEMS[d.type].name, [
        { label: 'Pick Up', icon: '⤴', sub: 'Returns the item (contents go to your inventory)' },
        { label: 'Rotate', icon: '⟳', sub: 'Rotate 90°' },
      ], (o) => {
        if (o.label === 'Pick Up') this.pickUpDeploy(d);
        else { d.yaw += Math.PI / 2; d.mesh.rotation.y = -d.yaw; G.audio.play('hammer'); }
      });
      return;
    }
    const p = t.piece;
    const def = PIECES[p.type];
    const opts = [];
    if (!def.door) {
      for (const tier of ['wood', 'stone', 'metal']) {
        const cost = TIERS[tier].cost(def.f);
        const idx = TIER_ORDER.indexOf(tier), cur = TIER_ORDER.indexOf(p.tier);
        const can = G.inv.has(cost);
        opts.push({ label: TIERS[tier].name, icon: tier === 'wood' ? '🪵' : tier === 'stone' ? '🪨' : '⛓', sub: this.costText(cost), disabled: idx <= cur || !can, why: idx <= cur ? 'Already at or above this tier' : 'Not enough resources', tier, cost });
      }
    }
    if (def.stairs || def.wall) opts.push({ label: 'Rotate', icon: '⟳', sub: def.stairs ? 'Rotate 90°' : 'Flip side', rot: true });
    if (def.door) opts.push({ label: p.target ? 'Close' : 'Open', icon: '🚪', sub: 'Toggle door', toggle: true });
    opts.push({ label: 'Demolish', icon: '✖', sub: 'Remove (refunds 50%)', demolish: true });
    G.hud.openRadial(def.name + ` (${def.door ? 'Wood' : TIERS[p.tier].name})`, opts, (o) => {
      if (o.tier) {
        if (!G.inv.takeCost(o.cost)) { G.audio.play('error'); return; }
        this.setTier(p, o.tier);
        G.audio.play('upgrade_' + o.tier, { pos: new THREE.Vector3(p.x, p.y + 1, p.z) });
        G.fx.dust(new THREE.Vector3(p.x, p.y + 1, p.z), 1.6);
      } else if (o.rot) {
        p.yaw += def.stairs ? Math.PI / 2 : Math.PI;
        p.mesh.rotation.y = -p.yaw;
        this.buildColliders(p);
        G.audio.play('hammer');
      } else if (o.toggle) this.toggleDoor(p);
      else if (o.demolish) {
        const full = def.door ? def.cost : TIERS[p.tier].cost(def.f);
        for (const [id, n] of Object.entries(full)) { const k = Math.floor(n * 0.5); if (k > 0) G.inv.give(id, k); }
        if (p.door) G.inv.give('wood', 75);
        this.removePiece(p);
      }
    });
  }

  toggleDoor(p) {
    p.target = p.target ? 0 : 1;
    G.audio.play(p.target ? 'door_open' : 'door_close', { pos: p.hinge });
  }

  // ------------------------------------------------------------ deployables
  deployModel(type) {
    const g = new THREE.Group();
    const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
    switch (type) {
      case 'campfire': {
        // photoscanned stone fire pit ring
        const fp = A.models.stone_fire_pit;
        const sc = 1.35 / Math.max(fp.size.x, fp.size.z);
        for (const part of fp.parts) { const m = add(part.geometry, part.material); m.scale.setScalar(sc); }
        add(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 14), MAT.ash, 0, 0.04, 0);
        for (let i = 0; i < 4; i++) {
          const l = add(new THREE.CylinderGeometry(0.055, 0.07, 0.8, 7), i % 2 ? MAT.bark : MAT.charcoal, 0, 0.18, 0);
          l.rotation.set(0.95, i * Math.PI / 2 + 0.3, 0);
        }
        break;
      }
      case 'furnace': {
        add(new THREE.CylinderGeometry(0.42, 0.7, 1.4, 12, 1), MAT.stoneBlocks, 0, 0.7, 0);
        add(new THREE.CylinderGeometry(0.2, 0.28, 0.5, 10, 1), MAT.stoneBlocks, 0, 1.6, 0);
        const mouth = add(new THREE.BoxGeometry(0.36, 0.3, 0.1), new THREE.MeshStandardMaterial({ color: 0x080504, emissive: 0x000000 }), 0, 0.32, 0.63);
        mouth.rotation.x = -0.2;
        g.userData.mouth = mouth;
        break;
      }
      case 'tool_cupboard': {
        add(boxGeo(0.8, 1.7, 0.5, 1), MAT.planks, 0, 0.85, 0);
        add(boxGeo(0.74, 0.04, 0.46, 1), MAT.woodgrain, 0, 1.2, 0.05);
        for (let i = 0; i < 3; i++) { const t = add(new THREE.BoxGeometry(0.05, 0.4, 0.05), MAT.metalLight, -0.2 + i * 0.2, 1.45, 0.2); t.rotation.z = (i - 1) * 0.2; }
        add(boxGeo(0.6, 0.3, 0.3, 1), MAT.door, 0, 0.35, 0.12);
        break;
      }
      case 'wood_box': add(boxGeo(1.1, 0.6, 0.62, 0.8), MAT.planks, 0, 0.3, 0); add(boxGeo(1.14, 0.06, 0.66, 1), MAT.woodgrain, 0, 0.6, 0); break;
      case 'workbench': {
        add(boxGeo(1.6, 0.08, 0.75, 1), MAT.planks, 0, 0.86, 0);
        for (const [x, z] of [[-0.72, -0.3], [0.72, -0.3], [-0.72, 0.3], [0.72, 0.3]]) add(boxGeo(0.08, 0.84, 0.08, 1), MAT.woodgrain, x, 0.42, z);
        add(boxGeo(1.44, 0.05, 0.6, 1), MAT.planks, 0, 0.25, 0);
        add(boxGeo(0.34, 0.16, 0.18, 1), MAT.metalDark, -0.45, 0.98, 0.1);   // vise
        const saw = add(new THREE.BoxGeometry(0.45, 0.12, 0.005), MAT.metalLight, 0.25, 0.92, -0.15); saw.rotation.y = 0.3;
        add(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6).rotateZ(Math.PI / 2), MAT.woodgrain, 0.5, 0.93, 0.15);
        add(boxGeo(0.5, 0.35, 0.35, 1), MAT.rust, 0.4, 0.42, 0);              // scrap pile under the bench
        break;
      }
      case 'sleeping_bag': {
        const b = add(new THREE.CapsuleGeometry(0.35, 1.4, 4, 10), MAT.sleepBag, 0, 0.1, 0);
        b.rotation.x = Math.PI / 2; b.scale.set(1, 1, 0.3);
        add(new THREE.CapsuleGeometry(0.22, 0.3, 4, 8).rotateZ(Math.PI / 2), MAT.burlap, 0, 0.12, -0.75).scale.set(1, 0.5, 1);
        break;
      }
    }
    return g;
  }

  updateDeployPreview(type, o, d) {
    const hit = G.physics.raycast(o, d, 5.5, { filter: c => c.solid });
    if (!this.dprev || this.dprevType !== type) {
      if (this.dprev) G.scene.remove(this.dprev);
      this.dprev = this.deployModel(type);
      this.dprev.traverse(m => { if (m.isMesh) { m.material = this.previewMatOk; m.castShadow = false; } });
      this.dprevType = type;
      G.scene.add(this.dprev);
    }
    const res = { type, valid: false, reason: '' };
    this.dpending = res;
    if (!hit) { this.dprev.visible = false; G.hud.setPrompt(`<b>${ITEMS[type].name}</b><br><span class="bad">Aim at the ground</span>`); return; }
    const p = hit.point;
    const yaw = -G.player.yaw + this.rot * Math.PI / 2;
    res.pos = p.clone(); res.yaw = yaw; res.support = hit.col && hit.col.kind === 'piece' ? hit.col.ref : null;
    const r = type === 'wood_box' ? 0.55 : type === 'sleeping_bag' ? 0.5 : type === 'tool_cupboard' ? 0.45 : type === 'workbench' ? 0.85 : 0.55;
    const h = type === 'furnace' ? 1.8 : type === 'tool_cupboard' ? 1.7 : 0.6;
    if (hit.normal.y < 0.8) res.reason = 'Surface too steep';
    else if (type === 'tool_cupboard' && !(res.support && PIECES[res.support.type].cell)) res.reason = 'Must be placed on a foundation or floor';
    else if (p.y < 0.2 && G.terrain.heightAt(p.x, p.z) < 0.2) res.reason = 'Cannot place in water';
    else {
      const poly = [];
      for (let k = 0; k < 8; k++) poly.push([p.x + Math.cos(k / 8 * 6.283) * r, p.z + Math.sin(k / 8 * 6.283) * r]);
      const blk = this.blockedByWorld(poly, p.y + 0.05, p.y + h);
      let walls = false;
      const pc = makePoly(poly, p.y + 0.05, p.y + h);
      for (const q of this.pieces) for (const c of q.cols) if (Physics.colYTop(c) > p.y + 0.1 && Physics.colYBot(c) < p.y + h && c.shape === 'poly' && polysOverlap(poly, c.pts)) walls = true;
      for (const q of this.deploys) if (q.pos.distanceTo(p) < r + q.r) walls = true;
      if (blk || walls) res.reason = 'Not enough space';
      else res.valid = true;
    }
    this.dprev.visible = true;
    this.dprev.position.copy(p);
    this.dprev.rotation.y = -yaw;
    this.dprev.traverse(m => { if (m.isMesh) m.material = res.valid ? this.previewMatOk : this.previewMatBad; });
    G.hud.setPrompt(`<b>${ITEMS[type].name}</b>${res.reason ? `<br><span class="bad">${res.reason}</span>` : ''}<br><span class="muted">R: rotate · LMB: place</span>`);
  }

  placeDeploy(item, slotRef) {
    const r = this.dpending;
    if (!r || !r.valid || r.type !== item.id) { G.audio.play('error'); if (r && r.reason) G.hud.toast(r.reason, 'warn'); return false; }
    this.addDeploy(r.type, r.pos, r.yaw, r.support);
    G.audio.play('build_place', { pos: r.pos });
    return true;
  }

  addDeploy(type, pos, yaw, support) {
    const d = { type, pos: pos.clone(), yaw, support, on: false, r: type === 'wood_box' ? 0.55 : 0.5 };
    d.mesh = this.deployModel(type);
    d.mesh.position.copy(pos); d.mesh.rotation.y = -yaw;
    G.scene.add(d.mesh);
    const c = (col) => { col.kind = 'deploy'; col.ref = d; G.physics.add(col); d.col = col; };
    switch (type) {
      case 'campfire':
        c({ shape: 'cyl', x: pos.x, z: pos.z, r: 0.6, y0: pos.y - 0.2, y1: pos.y + 0.3, solid: true, ray: true });
        d.container = this.mkContainer(d, 'Camp Fire', 6, 'Wood is fuel (leaves Charcoal). Raw Meat cooks over time.');
        d.light = new THREE.PointLight(0xff8833, 0, 22, 2);
        d.light.position.set(pos.x, pos.y + 0.7, pos.z);
        G.scene.add(d.light);
        d.sound = G.audio.createFire(new THREE.Vector3(pos.x, pos.y + 0.4, pos.z));
        d.fuelT = 0; d.cookT = 0; d.burnT = 0;
        break;
      case 'furnace':
        c({ shape: 'cyl', x: pos.x, z: pos.z, r: 0.72, y0: pos.y - 0.2, y1: pos.y + 1.85, solid: true, ray: true });
        d.container = this.mkContainer(d, 'Furnace', 6, 'Wood is fuel. Smelts Metal Ore and Sulfur Ore. Burnt wood leaves Charcoal.');
        d.light = new THREE.PointLight(0xff7722, 0, 8, 2);
        d.light.position.set(pos.x - Math.sin(yaw) * 0.8, pos.y + 0.4, pos.z + Math.cos(yaw) * 0.8);
        G.scene.add(d.light);
        d.sound = G.audio.createFire(new THREE.Vector3(pos.x, pos.y + 0.4, pos.z));
        d.fuelT = 0; d.cookT = 0;
        break;
      case 'tool_cupboard':
        c(boxPoly(pos.x, pos.z, 0.4, 0.25, yaw, pos.y, pos.y + 1.7));
        d.container = this.mkContainer(d, 'Tool Cupboard', 12, `Grants building privilege within ${TC_RADIUS}m and prevents decay.`);
        G.hud.toast('Building privilege established', 'good');
        break;
      case 'workbench':
        c(boxPoly(pos.x, pos.z, 0.8, 0.38, yaw, pos.y, pos.y + 0.92));
        G.hud.toast('Workbench placed - advanced recipes unlocked nearby', 'good');
        break;
      case 'wood_box':
        c(boxPoly(pos.x, pos.z, 0.55, 0.31, yaw, pos.y, pos.y + 0.62));
        d.container = this.mkContainer(d, 'Wood Storage Box', 18);
        break;
      case 'sleeping_bag':
        c({ shape: 'sphere', x: pos.x, y: pos.y + 0.15, z: pos.z, r: 0.6, solid: false, ray: true });
        G.hud.toast('Sleeping bag placed - you can respawn here', 'good');
        break;
    }
    this.deploys.push(d);
    return d;
  }

  mkContainer(d, name, n, hint) {
    const cont = { name, slots: new Array(n).fill(null), pos: d.pos, hint };
    if (d.type === 'campfire' || d.type === 'furnace') {
      cont.isOn = () => d.on;
      cont.toggle = () => this.setFire(d, !d.on);
      cont.status = () => {
        const w = cont.slots.reduce((s, it) => s + (it && it.id === 'wood' ? it.qty : 0), 0);
        return d.on ? `Burning · ${w} wood left` : (w ? 'Ready to light' : 'Needs wood');
      };
    }
    return cont;
  }

  setFire(d, on) {
    if (on) {
      const has = d.container.slots.some(it => it && it.id === 'wood');
      if (!has) { G.hud.toast('Needs wood to burn', 'warn'); G.audio.play('error'); return; }
    }
    if (d.on === on) return;
    d.on = on;
    if (on && d.type === 'campfire') G.stats.fireLit = true;
    G.audio.setFire(d.sound, on);
    G.audio.play(on ? 'fire_on' : 'fire_off', { pos: d.pos });
    if (d.mesh.userData.mouth) d.mesh.userData.mouth.material.emissive.setHex(on ? 0xff5510 : 0x000000);
  }

  removeDeploy(d, drop = true) {
    const i = this.deploys.indexOf(d); if (i < 0) return;
    this.deploys.splice(i, 1);
    G.scene.remove(d.mesh);
    if (d.light) G.scene.remove(d.light);
    if (d.col) G.physics.remove(d.col);
    if (d.sound) G.audio.removeFire(d.sound);
    if (drop && d.container) {
      const items = d.container.slots.filter(Boolean);
      if (items.length) G.fx.spawnDrops(d.pos.clone().add(new THREE.Vector3(0, 0.5, 0)), items);
    }
    if (G.ui.lootTarget === d.container) G.ui.closeLoot();
  }

  pickUpDeploy(d) {
    if (d.container) for (const it of d.container.slots) if (it) { const left = G.inv.giveItem(it); if (left > 0) G.fx.dropItem(it, d.pos.clone().add(new THREE.Vector3(0, 0.6, 0))); }
    if (d.container) d.container.slots.fill(null);
    this.removeDeploy(d, false);
    G.inv.give(d.type, 1);
    G.audio.play('pickup');
  }

  nearestFire(p, r) {
    let best = null, bd = r;
    for (const d of this.deploys) if (d.type === 'campfire' && d.on) { const dist = d.pos.distanceTo(p); if (dist < bd) { bd = dist; best = d; } }
    return best ? { d: best, dist: bd } : null;
  }

  sleepingBags() { return this.deploys.filter(d => d.type === 'sleeping_bag'); }
  nearWorkbench(p, r = 4) { return this.deploys.some(d => d.type === 'workbench' && d.pos.distanceTo(p) < r); }

  // ------------------------------------------------------------ update
  processContainer(d, dt) {
    const S = d.container.slots;
    const find = (id) => S.findIndex(it => it && it.id === id);
    const addOut = (id) => {
      const st = ITEMS[id].stack;
      let i = S.findIndex(it => it && it.id === id && it.qty < st);
      if (i >= 0) { S[i].qty++; return true; }
      i = S.findIndex(it => !it);
      if (i >= 0) { S[i] = G.inv.newItem(id, 1); return true; }
      return false;
    };
    const take = (i) => { S[i].qty--; if (S[i].qty <= 0) S[i] = null; };
    d.fuelT += dt;
    const burnEvery = d.type === 'campfire' ? 5 : 3;
    if (d.fuelT >= burnEvery) {
      d.fuelT = 0;
      const w = find('wood');
      if (w < 0) { this.setFire(d, false); return; }
      take(w);
      if (Math.random() < 0.6) addOut('charcoal');
    }
    d.cookT += dt;
    if (d.type === 'campfire') {
      if (d.cookT >= 8) {
        d.cookT = 0;
        const m = find('raw_meat');
        if (m >= 0 && addOut('cooked_meat')) take(m);
      }
      d.burnT += dt;
      if (d.burnT >= 30) {
        d.burnT = 0;
        const c = find('cooked_meat');
        if (c >= 0 && find('raw_meat') < 0 && addOut('burnt_meat')) take(c);
      }
    } else {
      if (d.cookT >= 2) {
        d.cookT = 0;
        const o = find('metal_ore');
        if (o >= 0) { if (addOut('metal_frags')) take(o); }
        else { const s = find('sulfur_ore'); if (s >= 0 && addOut('sulfur')) take(s); }
      }
    }
  }

  update(dt) {
    // doors
    for (const p of this.pieces) {
      if (!PIECES[p.type].door) continue;
      if (p.open !== p.target) {
        const s = Math.sign(p.target - p.open);
        p.open = Math.max(0, Math.min(1, p.open + s * dt * 2.5));
        p.mesh.rotation.y = -(p.yaw + p.open * Math.PI / 2);
        if (p.open === p.target) { this.buildColliders(p); if (!p.target) G.audio.play('door_close', { pos: p.hinge }); }
      }
    }
    // deployables
    for (const d of this.deploys) {
      if ((d.type === 'campfire' || d.type === 'furnace') && d.on) {
        this.processContainer(d, dt);
        const fl = 0.85 + Math.sin(G.time * 13 + d.pos.x) * 0.08 + Math.sin(G.time * 23.7) * 0.07;
        d.light.intensity = (d.type === 'campfire' ? 28 : 6) * fl;
        if (d.type === 'campfire') G.fx.fire(new THREE.Vector3(d.pos.x, d.pos.y + 0.15, d.pos.z), 1, dt);
        else if (Math.random() < dt * 4) G.fx.smoke.spawn(d.pos.x, d.pos.y + 1.9, d.pos.z, (Math.random() - 0.5) * 0.2, 0.8, (Math.random() - 0.5) * 0.2, 0.2, 0.19, 0.18, 0.5, 3, -0.05, 0.2, 3);
      } else if (d.light) d.light.intensity = 0;
    }
    // decay (once per second)
    this._t += dt;
    if (this._t >= 1) {
      const step = this._t; this._t = 0;
      for (const p of [...this.pieces]) {
        if (PIECES[p.type].door) continue;
        if (this.privilegeAt(p)) continue;
        p.hp -= p.maxHp * DECAY[p.tier] * step;
        if (p.hp <= 0) { G.hud.toast(`${PIECES[p.type].name} decayed`, 'warn'); this.removePiece(p); }
      }
    }
  }
}

export { PLAN_ORDER };
