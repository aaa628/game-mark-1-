// Island terrain: heightfield generation, splat-blended textured mesh, queries
import * as THREE from 'three';
import G from './game.js';
import TEX from './textures.js';
import { A } from './assets.js';
import { weatherUniforms } from './models.js';
import { Simplex2, mulberry32, clamp, lerp, smoothstep } from './noise.js';

export const SIZE = 800;
export const HALF = SIZE / 2;
export const RES = 320;            // quads per side
export const CELL = SIZE / RES;    // 2.5m
export const SEA = 0;

const S1 = new Simplex2(1337), S2 = new Simplex2(4242), S3 = new Simplex2(777), S4 = new Simplex2(99), S5 = new Simplex2(2024);

export function coastRadius(ang) {
  return 285 + S1.fbm(Math.cos(ang) * 1.4 + 5, Math.sin(ang) * 1.4 + 5, 3) * 70;
}
export function roadRadius(ang) {
  return coastRadius(ang) * 0.6 + S3.noise(Math.cos(ang) * 2 + 9, Math.sin(ang) * 2 + 9) * 12;
}
export function roadDist(x, z) {
  const a = Math.atan2(z, x);
  return Math.abs(Math.hypot(x, z) - roadRadius(a));
}
export function forestAt(x, z) {
  return smoothstep(-0.05, 0.35, S4.fbm(x * 0.006 + 3, z * 0.006 - 7, 3));
}
export function boulderFieldAt(x, z) {
  return smoothstep(0.35, 0.6, S5.fbm(x * 0.008 - 11, z * 0.008 + 4, 2));
}

function rawHeight(x, z) {
  const ang = Math.atan2(z, x);
  const r = Math.hypot(x, z);
  const d = r / coastRadius(ang);
  const mask = 1 - smoothstep(0.8, 1.12, d);
  const h0 = S2.fbm(x * 0.0042, z * 0.0042, 5) * 0.5 + 0.5;
  const hills = h0 * h0 * 46;
  const rn = 1 - Math.abs(S3.noise(x * 0.009, z * 0.009));
  const ridges = rn * rn * 14 * smoothstep(0.45, 0.75, S1.noise(x * 0.0025 + 40, z * 0.0025) * 0.5 + 0.5);
  const detail = S1.fbm(x * 0.035, z * 0.035, 3) * 1.1;
  let land = 3 + hills + ridges + detail;
  // inland bias: higher toward the middle
  land += (1 - smoothstep(0.0, 0.7, d)) * 8;
  const beach = smoothstep(0.66, 0.88, d);
  land = lerp(land, 1.3 + detail * 0.25, beach * 0.9);
  // road: soften slopes along the road bed
  const rd = roadDist(x, z);
  if (rd < 6) land = lerp(land, land * 0.97 + 0.2, 1 - rd / 6);
  return lerp(-16 + detail * 2, land, mask);
}

export const ponds = []; // {x,z,r,level}

function choosePonds() {
  const rng = mulberry32(555);
  let tries = 0;
  while (ponds.length < 3 && tries++ < 3000) {
    const a = rng() * Math.PI * 2;
    const r = rng() * 150 + 30;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = rawHeight(x, z);
    if (h < 6 || h > 30) continue;
    if (roadDist(x, z) < 22) continue;
    let ok = true, mx = -1e9, mn = 1e9;
    for (let k = 0; k < 12; k++) {
      const aa = k / 12 * Math.PI * 2;
      for (const rr of [6, 12, 16]) {
        const hh = rawHeight(x + Math.cos(aa) * rr, z + Math.sin(aa) * rr);
        mx = Math.max(mx, hh); mn = Math.min(mn, hh);
      }
    }
    if (mx - mn > 1.6) ok = false;
    for (const p of ponds) if (Math.hypot(p.x - x, p.z - z) < 90) ok = false;
    if (!ok) continue;
    ponds.push({ x, z, r: 15, level: mn - 0.45 });
  }
}

function finalHeight(x, z) {
  let h = rawHeight(x, z);
  for (const p of ponds) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r + 6) {
      const t = clamp(d / (p.r + 6), 0, 1);
      const bowlFloor = p.level - 2.6 * (1 - t * t);
      const k = 1 - smoothstep(0.55, 1, t);
      h = lerp(h, Math.min(h, bowlFloor + (t > 0.75 ? (t - 0.75) * 6 : 0)), k);
    }
  }
  return h;
}

export class Terrain {
  constructor() {
    choosePonds();
    const n = RES + 1;
    this.n = n;
    this.h = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      this.h[j * n + i] = finalHeight(-HALF + i * CELL, -HALF + j * CELL);
    }
    this.splat = new Float32Array(n * n * 4);
    this.buildMesh();
  }

  hAt(i, j) {
    i = clamp(i, 0, RES); j = clamp(j, 0, RES);
    return this.h[j * this.n + i];
  }

  heightAt(x, z) {
    const gx = (x + HALF) / CELL, gz = (z + HALF) / CELL;
    if (gx < 0 || gz < 0 || gx >= RES || gz >= RES) return -16;
    const i = Math.floor(gx), j = Math.floor(gz);
    const fx = gx - i, fz = gz - j;
    const n = this.n, h = this.h;
    const h00 = h[j * n + i], h10 = h[j * n + i + 1], h01 = h[(j + 1) * n + i], h11 = h[(j + 1) * n + i + 1];
    if (fx + fz <= 1) return h00 + (h10 - h00) * fx + (h01 - h00) * fz;
    return h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  }

  normalAt(x, z, out = new THREE.Vector3()) {
    const e = 0.8;
    const hl = this.heightAt(x - e, z), hr = this.heightAt(x + e, z);
    const hd = this.heightAt(x, z - e), hu = this.heightAt(x, z + e);
    return out.set(hl - hr, 2 * e, hd - hu).normalize();
  }

  // dominant surface type for footsteps etc
  surfaceAt(x, z) {
    const i = clamp(Math.round((x + HALF) / CELL), 0, RES), j = clamp(Math.round((z + HALF) / CELL), 0, RES);
    const k = (j * this.n + i) * 4;
    const s = this.splat;
    let best = 0, bi = 0;
    for (let c = 0; c < 4; c++) if (s[k + c] > best) { best = s[k + c]; bi = c; }
    return ['grass', 'sand', 'dirt', 'rock'][bi];
  }
  grassAt(x, z) {
    const i = clamp(Math.round((x + HALF) / CELL), 0, RES), j = clamp(Math.round((z + HALF) / CELL), 0, RES);
    return this.splat[(j * this.n + i) * 4];
  }

  shoreFactor(x, z) {
    const a = Math.atan2(z, x);
    const d = coastRadius(a) * 0.9 - Math.hypot(x, z);
    return 1 - clamp(d / 80, 0, 1);
  }

  inWaterPond(x, z) {
    for (const p of ponds) if (Math.hypot(x - p.x, z - p.z) < p.r * 0.95) return p;
    return null;
  }

  // a sandy beach spawn point
  findBeachSpawn(rng = Math.random) {
    for (let tries = 0; tries < 200; tries++) {
      const a = rng() * Math.PI * 2;
      const R = coastRadius(a);
      for (let r = R * 0.5; r < R * 1.1; r += 1) {
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        const h = this.heightAt(x, z);
        if (h < 1.0) {
          const rr = r - 6;
          const sx = Math.cos(a) * rr, sz = Math.sin(a) * rr;
          const sh = this.heightAt(sx, sz);
          if (sh > 0.4 && sh < 3.5 && this.surfaceAt(sx, sz) === 'sand') {
            return { x: sx, z: sz, yaw: a + Math.PI }; // face inland
          }
          break;
        }
      }
    }
    return { x: 0, z: 0, yaw: 0 };
  }

  buildMesh() {
    const n = this.n;
    const pos = new Float32Array(n * n * 3);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      pos[k * 3] = -HALF + i * CELL; pos[k * 3 + 1] = this.h[k]; pos[k * 3 + 2] = -HALF + j * CELL;
    }
    const idx = new Uint32Array(RES * RES * 6);
    let p = 0;
    for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
      const a = j * n + i, b = (j + 1) * n + i, c = (j + 1) * n + i + 1, d = j * n + i + 1;
      idx[p++] = a; idx[p++] = b; idx[p++] = d;
      idx[p++] = d; idx[p++] = b; idx[p++] = c;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal.array;
    // splat weights
    const s = this.splat;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const x = pos[k * 3], h = pos[k * 3 + 1], z = pos[k * 3 + 2];
      const slope = 1 - nrm[k * 3 + 1];
      const nn = S1.noise(x * 0.05, z * 0.05);
      let sand = 1 - smoothstep(1.4, 3.0, h + nn * 0.9);
      let rock = smoothstep(0.16, 0.3, slope + nn * 0.03);
      rock = Math.max(rock, smoothstep(46, 56, h + nn * 4) * 0.8);
      const rd = roadDist(x, z);
      let dirt = (1 - smoothstep(1.6, 3.2, rd + nn * 0.6));
      const forest = forestAt(x, z);
      dirt = Math.max(dirt, forest * smoothstep(0.1, 0.6, S2.noise(x * 0.04, z * 0.04) * 0.5 + 0.5) * 0.8);
      for (const pd of ponds) {
        const dd = Math.hypot(x - pd.x, z - pd.z);
        if (dd < pd.r + 5) dirt = Math.max(dirt, 1 - smoothstep(pd.r, pd.r + 5, dd));
      }
      if (h < -0.5) sand = 1;
      sand *= 1 - rock;
      dirt *= (1 - rock) * (1 - sand);
      const grass = Math.max(0, 1 - sand - rock - dirt);
      const tot = grass + sand + dirt + rock + 1e-5;
      s[k * 4] = grass / tot; s[k * 4 + 1] = sand / tot; s[k * 4 + 2] = dirt / tot; s[k * 4 + 3] = rock / tot;
    }
    geo.setAttribute('splat', new THREE.BufferAttribute(s, 4));

    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0 });
    mat.onBeforeCompile = (sh) => {
      const T = A.tex;
      sh.uniforms.uWet = weatherUniforms.uWet;
      sh.uniforms.tGrass = { value: T.ground_grass.map };
      sh.uniforms.tSand = { value: T.ground_sand.map };
      sh.uniforms.tDirt = { value: T.ground_dirt.map };
      sh.uniforms.tRock = { value: T.ground_rock.map };
      sh.uniforms.tGrassN = { value: T.ground_grass.normal };
      sh.uniforms.tSandN = { value: T.ground_sand.normal };
      sh.uniforms.tDirtN = { value: T.ground_dirt.normal };
      sh.uniforms.tRockN = { value: T.ground_rock.normal };
      sh.uniforms.tGrassA = { value: T.ground_grass.arm };
      sh.uniforms.tSandA = { value: T.ground_sand.arm };
      sh.uniforms.tDirtA = { value: T.ground_dirt.arm };
      sh.uniforms.tRockA = { value: T.ground_rock.arm };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 splat; varying vec4 vSplat; varying vec3 vWPos; varying vec3 vWNrm;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vSplat = splat; vWPos = (modelMatrix * vec4(transformed,1.0)).xyz; vWNrm = normalize(mat3(modelMatrix) * objectNormal);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D tGrass; uniform sampler2D tSand; uniform sampler2D tDirt; uniform sampler2D tRock;
          uniform sampler2D tGrassN; uniform sampler2D tSandN; uniform sampler2D tDirtN; uniform sampler2D tRockN;
          uniform float uWet;
          uniform sampler2D tGrassA; uniform sampler2D tSandA; uniform sampler2D tDirtA; uniform sampler2D tRockA;
          varying vec4 vSplat; varying vec3 vWPos; varying vec3 vWNrm;
          vec3 dual(sampler2D t, vec2 uv){ return mix(texture2D(t, uv).rgb, texture2D(t, uv*0.21 + vec2(0.37,0.11)).rgb, 0.38); }`)
        .replace('#include <map_fragment>', `
          vec2 tuv = vWPos.xz * 0.33;
          vec3 cg = dual(tGrass, tuv);
          vec3 cs = dual(tSand, tuv * 0.8);
          vec3 cd = dual(tDirt, tuv);
          vec3 bw = pow(abs(vWNrm), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
          vec3 cr = texture2D(tRock, vWPos.zy * 0.11).rgb * bw.x + texture2D(tRock, vWPos.xz * 0.11).rgb * bw.y + texture2D(tRock, vWPos.xy * 0.11).rgb * bw.z;
          vec4 sw = vSplat; sw /= (sw.x + sw.y + sw.z + sw.w + 1e-4);
          vec3 tcol = cg * sw.x + cs * sw.y + cd * sw.z + cr * sw.w;
          float macro = texture2D(tGrass, vWPos.xz * 0.0045).g;
          tcol *= 0.85 + macro * 0.45;
          // packed AO / roughness from the photoscans
          vec3 armT = texture2D(tGrassA, tuv).rgb * sw.x + texture2D(tSandA, tuv * 0.8).rgb * sw.y + texture2D(tDirtA, tuv).rgb * sw.z + texture2D(tRockA, vWPos.xz * 0.11).rgb * sw.w;
          tcol *= mix(1.0, armT.r, 0.85);
          tcol *= 1.0 - uWet * 0.28;
          float wet = 1.0 - smoothstep(0.1, 0.9, vWPos.y);
          tcol *= 1.0 - wet * 0.35 * sw.y;
          diffuseColor.rgb *= tcol;
        `)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = clamp(armT.g * (1.0 - wet * sw.y * 0.5) * (1.0 - uWet * 0.6), 0.05, 1.0);`)
        .replace('#include <normal_fragment_maps>', `
          vec3 tnA = texture2D(tGrassN, tuv).xyz * sw.x + texture2D(tSandN, tuv * 0.8).xyz * sw.y + texture2D(tDirtN, tuv).xyz * sw.z
            + (texture2D(tRockN, vWPos.zy * 0.11).xyz * bw.x + texture2D(tRockN, vWPos.xz * 0.11).xyz * bw.y + texture2D(tRockN, vWPos.xy * 0.11).xyz * bw.z) * sw.w;
          vec3 tnv = tnA * 2.0 - 1.0;
          float distF = 1.0 - smoothstep(25.0, 90.0, length(vWPos - cameraPosition));
          vec3 wn = normalize(vWNrm);
          vec3 Tw = normalize(vec3(1.0, 0.0, 0.0) - wn * wn.x);
          vec3 Bw = normalize(cross(Tw, wn));
          vec3 pw = normalize(wn + (Tw * tnv.x + Bw * tnv.y) * 0.9 * distF);
          normal = normalize((viewMatrix * vec4(pw, 0.0)).xyz);
          // micro shadowing in crevices of the detail texture
          diffuseColor.rgb *= mix(1.0, 0.82 + 0.18 * tnv.z, distF);
        `);
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    this.mesh = mesh;
    G.scene.add(mesh);

    // height texture for the water shader (shore foam / depth tint)
    const tn = 256;
    // encoded: R = clamp((h + 6) / 12) so the shallow band has good precision
    const hd = new Uint8Array(tn * tn * 4);
    for (let j = 0; j < tn; j++) for (let i = 0; i < tn; i++) {
      const h = this.heightAt(-HALF + (i + 0.5) / tn * SIZE, -HALF + (j + 0.5) / tn * SIZE);
      const k = (j * tn + i) * 4;
      hd[k] = clamp((h + 6) / 12, 0, 1) * 255; hd[k + 1] = hd[k + 2] = 0; hd[k + 3] = 255;
    }
    const ht = new THREE.DataTexture(hd, tn, tn, THREE.RGBAFormat, THREE.UnsignedByteType);
    ht.magFilter = THREE.LinearFilter; ht.minFilter = THREE.LinearFilter;
    ht.needsUpdate = true;
    this.heightTex = ht;
  }
}
