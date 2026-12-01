// Lightweight collision world: spatial hash of simple colliders (vertical cylinders,
// convex prisms, spheres) + ray casts against them and the terrain.
import * as THREE from 'three';
import G from './game.js';

const CS = 8; // grid cell size

export function makePoly(pts, y0, y1, extra = {}) {
  // pts: [[x,z],...] convex. Compute outward normals.
  let cx = 0, cz = 0;
  for (const p of pts) { cx += p[0]; cz += p[1]; }
  cx /= pts.length; cz /= pts.length;
  const edges = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    let nx = b[1] - a[1], nz = -(b[0] - a[0]);
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    // ensure outward
    if ((a[0] - cx) * nx + (a[1] - cz) * nz < 0) { nx = -nx; nz = -nz; }
    edges.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], nx, nz, d: a[0] * nx + a[1] * nz });
  }
  let r = 0;
  for (const p of pts) r = Math.max(r, Math.hypot(p[0] - cx, p[1] - cz));
  return Object.assign({ shape: 'poly', pts, edges, x: cx, z: cz, br: r, y0, y1, solid: true, ray: true }, extra);
}

// oriented box helper: center x,z ; half sizes hx (local x), hz (local z); yaw (radians, our convention)
export function boxPoly(x, z, hx, hz, yaw, y0, y1, extra) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const pts = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([lx, lz]) => [x + lx * c - lz * s, z + lx * s + lz * c]);
  return makePoly(pts, y0, y1, extra);
}

export class Physics {
  constructor() {
    this.grid = new Map();
    this.stamp = 1;
    this._ray = new THREE.Ray();
    this._v = new THREE.Vector3();
  }
  _key(i, j) { return (i + 2048) * 4096 + (j + 2048); }
  _bounds(c) {
    if (c.shape === 'poly') return [c.x - c.br, c.z - c.br, c.x + c.br, c.z + c.br];
    return [c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r];
  }
  add(c) {
    const [x0, z0, x1, z1] = this._bounds(c);
    c._cells = [];
    for (let i = Math.floor(x0 / CS); i <= Math.floor(x1 / CS); i++)
      for (let j = Math.floor(z0 / CS); j <= Math.floor(z1 / CS); j++) {
        const k = this._key(i, j);
        let arr = this.grid.get(k);
        if (!arr) { arr = []; this.grid.set(k, arr); }
        arr.push(c); c._cells.push(arr);
      }
    c._stamp = 0;
    return c;
  }
  remove(c) {
    if (!c || !c._cells) return;
    for (const arr of c._cells) { const i = arr.indexOf(c); if (i >= 0) arr.splice(i, 1); }
    c._cells = null;
  }
  query(x0, z0, x1, z1, out = []) {
    out.length = 0;
    const st = ++this.stamp;
    for (let i = Math.floor(x0 / CS); i <= Math.floor(x1 / CS); i++)
      for (let j = Math.floor(z0 / CS); j <= Math.floor(z1 / CS); j++) {
        const arr = this.grid.get(this._key(i, j));
        if (!arr) continue;
        for (const c of arr) { if (c._stamp !== st) { c._stamp = st; out.push(c); } }
      }
    return out;
  }

  // ---- circle vs shapes (XZ) ----
  // returns penetration push vector or null
  static circlePush(c, x, z, r) {
    if (c.shape === 'cyl' || c.shape === 'sphere') {
      const cr = c.shape === 'sphere' ? (c.cr ?? c.r) : c.r;
      const dx = x - c.x, dz = z - c.z;
      const d = Math.hypot(dx, dz), m = cr + r;
      if (d >= m) return null;
      if (d < 1e-5) return [m, 0];
      return [dx / d * (m - d), dz / d * (m - d)];
    }
    // convex polygon
    let maxD = -1e9, maxE = null;
    for (const e of c.edges) {
      const sd = x * e.nx + z * e.nz - e.d;
      if (sd > maxD) { maxD = sd; maxE = e; }
    }
    if (maxD >= r) return null;
    if (maxD <= 0) {
      // center inside: push out along minimal penetration
      return [maxE.nx * (r - maxD), maxE.nz * (r - maxD)];
    }
    // closest point on perimeter
    let best = 1e9, bx = 0, bz = 0;
    for (const e of c.edges) {
      const ex = e.bx - e.ax, ez = e.bz - e.az;
      const l2 = ex * ex + ez * ez;
      let t = ((x - e.ax) * ex + (z - e.az) * ez) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = e.ax + ex * t, pz = e.az + ez * t;
      const d = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d < best) { best = d; bx = px; bz = pz; }
    }
    const d = Math.sqrt(best);
    if (d >= r) return null;
    if (d < 1e-6) return [maxE.nx * r, maxE.nz * r];
    return [(x - bx) / d * (r - d), (z - bz) / d * (r - d)];
  }

  static overlapsXZ(c, x, z, r) {
    return Physics.circlePush(c, x, z, r) !== null;
  }

  static pointInPoly(c, x, z) {
    for (const e of c.edges) if (x * e.nx + z * e.nz - e.d > 0) return false;
    return true;
  }

  static colYTop(c) { return c.shape === 'sphere' ? c.y + c.r * 0.6 : c.y1; }
  static colYBot(c) { return c.shape === 'sphere' ? c.y - c.r : c.y0; }

  // Push circle out of solid colliders whose vertical extent overlaps [yLo, yHi]
  resolve(x, z, r, yLo, yHi, ignore) {
    const list = this.query(x - r - 1, z - r - 1, x + r + 1, z + r + 1, this._tmp || (this._tmp = []));
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const c of list) {
        if (!c.solid || c === ignore) continue;
        if (Physics.colYTop(c) <= yLo || Physics.colYBot(c) >= yHi) continue;
        const p = Physics.circlePush(c, x, z, r);
        if (p) { x += p[0]; z += p[1]; moved = true; }
      }
      if (!moved) break;
    }
    return [x, z];
  }

  // Highest walkable surface under a circle at or below maxY
  ground(x, z, r, maxY) {
    let y = G.terrain.heightAt(x, z), col = null;
    const list = this.query(x - r - 1, z - r - 1, x + r + 1, z + r + 1, this._tmp2 || (this._tmp2 = []));
    for (const c of list) {
      if (!c.solid || c.noStand) continue;
      const top = Physics.colYTop(c);
      if (top > maxY || top <= y) continue;
      let on = false;
      if (c.shape === 'poly') {
        on = Physics.pointInPoly(c, x, z) || Physics.circlePush(c, x, z, r * 0.55) !== null;
      } else {
        const cr = c.shape === 'sphere' ? (c.cr ?? c.r) : c.r;
        on = Math.hypot(x - c.x, z - c.z) < cr * 0.85 + r * 0.3;
      }
      if (on) { y = top; col = c; }
    }
    return { y, col };
  }

  // Lowest ceiling above y (for head bumps)
  ceiling(x, z, r, fromY, toY) {
    let y = Infinity;
    const list = this.query(x - r - 1, z - r - 1, x + r + 1, z + r + 1, this._tmp3 || (this._tmp3 = []));
    for (const c of list) {
      if (!c.solid) continue;
      const bot = Physics.colYBot(c);
      if (bot < fromY || bot > toY) continue;
      if (Physics.circlePush(c, x, z, r * 0.8)) y = Math.min(y, bot);
    }
    return y;
  }

  // ---- ray casting ----
  static rayCyl(c, o, d, maxT) {
    const ox = o.x - c.x, oz = o.z - c.z;
    const a = d.x * d.x + d.z * d.z;
    let best = null;
    if (a > 1e-8) {
      const b = 2 * (ox * d.x + oz * d.z);
      const cc = ox * ox + oz * oz - c.r * c.r;
      const disc = b * b - 4 * a * cc;
      if (disc >= 0) {
        const sq = Math.sqrt(disc);
        for (const t of [(-b - sq) / (2 * a), (-b + sq) / (2 * a)]) {
          if (t < 0 || t > maxT) continue;
          const y = o.y + d.y * t;
          if (y >= c.y0 && y <= c.y1) {
            const px = o.x + d.x * t, pz = o.z + d.z * t;
            best = { t, nx: (px - c.x) / c.r, ny: 0, nz: (pz - c.z) / c.r };
            break;
          }
        }
      }
    }
    // top cap
    if (Math.abs(d.y) > 1e-6) {
      const t = (c.y1 - o.y) / d.y;
      if (t >= 0 && t <= maxT && (!best || t < best.t)) {
        const px = o.x + d.x * t - c.x, pz = o.z + d.z * t - c.z;
        if (px * px + pz * pz <= c.r * c.r) best = { t, nx: 0, ny: 1, nz: 0 };
      }
    }
    return best;
  }

  static raySphere(c, o, d, maxT) {
    const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
    const b = ox * d.x + oy * d.y + oz * d.z;
    const cc = ox * ox + oy * oy + oz * oz - c.r * c.r;
    const disc = b * b - cc;
    if (disc < 0) return null;
    const sq = Math.sqrt(disc);
    let t = -b - sq;
    if (t < 0) t = -b + sq;
    if (t < 0 || t > maxT) return null;
    const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t;
    return { t, nx: (px - c.x) / c.r, ny: (py - c.y) / c.r, nz: (pz - c.z) / c.r };
  }

  static rayPoly(c, o, d, maxT) {
    let tE = 0, tX = maxT, nE = null;
    // y slabs
    if (Math.abs(d.y) < 1e-8) {
      if (o.y < c.y0 || o.y > c.y1) return null;
    } else {
      let t0 = (c.y0 - o.y) / d.y, t1 = (c.y1 - o.y) / d.y;
      let n0 = [0, -1, 0], n1 = [0, 1, 0];
      if (t0 > t1) { [t0, t1] = [t1, t0]; [n0, n1] = [n1, n0]; }
      if (t0 > tE) { tE = t0; nE = n0; }
      if (t1 < tX) tX = t1;
      if (tE > tX) return null;
    }
    for (const e of c.edges) {
      const denom = d.x * e.nx + d.z * e.nz;
      const dist = o.x * e.nx + o.z * e.nz - e.d;
      if (Math.abs(denom) < 1e-8) { if (dist > 0) return null; continue; }
      const t = -dist / denom;
      if (denom < 0) { if (t > tE) { tE = t; nE = [e.nx, 0, e.nz]; } }
      else { if (t < tX) tX = t; }
      if (tE > tX) return null;
    }
    if (!nE) return null; // origin inside
    return { t: tE, nx: nE[0], ny: nE[1], nz: nE[2] };
  }

  terrainRay(o, d, maxT) {
    const T = G.terrain;
    let prevT = 0, prevDiff = o.y - T.heightAt(o.x, o.z);
    if (prevDiff < 0) return null;
    const step = 0.35;
    for (let t = step; t <= maxT + step; t += step) {
      const tt = Math.min(t, maxT);
      const x = o.x + d.x * tt, y = o.y + d.y * tt, z = o.z + d.z * tt;
      const diff = y - T.heightAt(x, z);
      if (diff < 0) {
        // refine
        let a = prevT, b = tt;
        for (let k = 0; k < 8; k++) {
          const m = (a + b) / 2;
          const dm = o.y + d.y * m - T.heightAt(o.x + d.x * m, o.z + d.z * m);
          if (dm < 0) b = m; else a = m;
        }
        const n = T.normalAt(o.x + d.x * b, o.z + d.z * b);
        return { t: b, nx: n.x, ny: n.y, nz: n.z };
      }
      prevT = tt; prevDiff = diff;
      if (tt >= maxT) break;
    }
    return null;
  }

  // Ray cast vs colliders (+terrain). filter(c) -> bool. Returns {t, point, normal, col, terrain}
  raycast(o, d, maxT, opts = {}) {
    const ex = o.x + d.x * maxT, ez = o.z + d.z * maxT;
    const list = this.query(Math.min(o.x, ex) - 1, Math.min(o.z, ez) - 1, Math.max(o.x, ex) + 1, Math.max(o.z, ez) + 1, this._tmp4 || (this._tmp4 = []));
    let best = null, bestC = null;
    for (const c of list) {
      if (!c.ray) continue;
      if (opts.filter && !opts.filter(c)) continue;
      let h;
      if (c.shape === 'cyl') h = Physics.rayCyl(c, o, d, maxT);
      else if (c.shape === 'sphere') h = Physics.raySphere(c, o, d, maxT);
      else h = Physics.rayPoly(c, o, d, maxT);
      if (h && c.refine) h = c.refine(c, o, d, maxT, h);
      if (h && (!best || h.t < best.t)) { best = h; bestC = c; }
    }
    if (opts.extra) {
      for (const c of opts.extra) {
        const h = c.shape === 'sphere' ? Physics.raySphere(c, o, d, maxT) : c.shape === 'cyl' ? Physics.rayCyl(c, o, d, maxT) : Physics.rayPoly(c, o, d, maxT);
        if (h && (!best || h.t < best.t)) { best = h; bestC = c; }
      }
    }
    let terrain = false;
    if (!opts.noTerrain) {
      const th = this.terrainRay(o, d, best ? best.t : maxT);
      if (th && (!best || th.t < best.t)) { best = th; bestC = null; terrain = true; }
    }
    if (!best) return null;
    return {
      t: best.t,
      point: new THREE.Vector3(o.x + d.x * best.t, o.y + d.y * best.t, o.z + d.z * best.t),
      normal: new THREE.Vector3(best.nx, best.ny, best.nz),
      col: bestC, terrain,
    };
  }
}
