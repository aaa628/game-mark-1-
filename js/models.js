// Shared geometry builders + materials
import * as THREE from 'three';
import TEX from './textures.js';
import { hash2, mulberry32 } from './noise.js';
import { A } from './assets.js';

export const windUniform = { value: 0 };
export const weatherUniforms = { uWet: { value: 0 } };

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
  const trunk = new THREE.CylinderGeometry(0.06, 0.33, 12, 10, 8);
  const tp = trunk.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const y = tp.getY(i) + 6;
    const flare = 1 + Math.max(0, 0.8 - y) * 0.55; // root flare
    const wob = 1 + Math.sin(y * 1.7) * 0.03;
    tp.setXYZ(i, tp.getX(i) * flare * wob, tp.getY(i), tp.getZ(i) * flare * wob);
  }
  trunk.computeVertexNormals();
  trunk.translate(0, 6, 0);
  const uvT = trunk.attributes.uv; for (let i = 0; i < uvT.count; i++) uvT.setXY(i, uvT.getX(i) * 2, uvT.getY(i) * 5);
  const rng = mulberry32(77);
  const cards = [];
  const N = 11;
  for (let k = 0; k < N; k++) {
    const h = 2.1 + k * 0.92 + (rng() - 0.5) * 0.25;
    const hn = (h - 2) / 10.5;
    const L = 0.55 + 2.7 * Math.pow(1 - hn, 1.15);
    const count = 6 + (k % 2);
    for (let b = 0; b < count; b++) {
      const ang = b / count * Math.PI * 2 + k * 0.73 + (rng() - 0.5) * 0.5;
      const droop = 0.18 + 0.32 * (1 - hn) + (rng() - 0.5) * 0.1;
      for (const tilt of [-0.45, 0.6]) {
        const p = new THREE.PlaneGeometry(L, L * 0.5 + 0.35);
        const half = rng() < 0.5 ? 0.5 : 0;   // two photographed twigs share the atlas
        const puv = p.attributes.uv; for (let q = 0; q < puv.count; q++) puv.setY(q, half + puv.getY(q) * 0.5);
        p.translate(L / 2 - 0.05, 0, 0);
        p.rotateX(tilt + Math.PI / 2 * 0.0 + (rng() - 0.5) * 0.3);
        p.rotateX(Math.PI / 2);
        p.rotateZ(-droop);
        p.rotateY(ang);
        p.translate(0, h, 0);
        cards.push(p);
      }
    }
  }
  // crown
  for (let i = 0; i < 3; i++) {
    const p = new THREE.PlaneGeometry(1.5, 0.7);
    const puv = p.attributes.uv; for (let q = 0; q < puv.count; q++) puv.setY(q, 0.5 + puv.getY(q) * 0.5);
    p.translate(0.75, 0, 0); p.rotateZ(Math.PI / 2); p.rotateY(i / 3 * Math.PI);
    p.translate(0, 11.2, 0);
    cards.push(p);
  }
  const fol = mergeGeos(cards);
  const pp = fol.attributes.position, nn = fol.attributes.normal;
  for (let i = 0; i < pp.count; i++) {
    const x = pp.getX(i), z = pp.getZ(i);
    const l = Math.hypot(x, z) || 1;
    const v = new THREE.Vector3(x / l * 0.8, 0.6, z / l * 0.8).normalize();
    nn.setXYZ(i, v.x, v.y, v.z);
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

export function crossedPlanes(w, h, count = 3, y0 = 0, atlasCols = 0) {
  const ps = [];
  for (let i = 0; i < count; i++) {
    const p = new THREE.PlaneGeometry(w, h);
    if (atlasCols) { const uv = p.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, ((i % atlasCols) + uv.getX(k)) / atlasCols); }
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

// Sun direction/colour shared with foliage + rock shaders (updated by the sky each frame)
export const sunUniforms = { uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) } };

// Foliage: wind sway, two-sided lighting with authored normals, sun translucency, optional
// darkening toward the base (cheap ambient occlusion for grass and bushes).
export function addWind(mat, amp, base = 0, opts = {}) {
  const trans = opts.trans ?? 0.45, ao = opts.ao ?? 0;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = windUniform;
    sh.uniforms.uSunDir = sunUniforms.uSunDir;
    sh.uniforms.uSunCol = sunUniforms.uSunCol;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;\nvarying float vHgt;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ipw = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #else
        vec3 ipw = vec3(modelMatrix[3][0], modelMatrix[3][1], modelMatrix[3][2]);
      #endif
      vHgt = position.y;
      float swa = max(position.y - ${base.toFixed(2)}, 0.0) * ${amp.toFixed(4)};
      float gust = 0.7 + 0.3 * sin(uWind * 0.37 + ipw.x * 0.05);
      transformed.x += (sin(uWind * 1.6 + ipw.x * 0.35 + ipw.z * 0.21 + position.y * 0.3) + 0.35 * sin(uWind * 4.1 + position.x * 2.0)) * swa * gust;
      transformed.z += cos(uWind * 1.25 + ipw.z * 0.31 + ipw.x * 0.1) * swa * 0.7 * gust;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSunDir; uniform vec3 uSunCol; varying float vHgt;')
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      normal = normalize(vNormal);`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      ${ao > 0 ? `diffuseColor.rgb *= mix(${(1 - ao).toFixed(2)}, 1.08, clamp(vMapUv.y * 1.3, 0.0, 1.0));` : ''}`)
      .replace('#include <opaque_fragment>', `
      vec3 sunV = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
      float tr = pow(max(dot(normalize(-vViewPosition), sunV), 0.0), 5.0);
      outgoingLight += diffuseColor.rgb * uSunCol * tr * ${trans.toFixed(2)};
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `fol${amp}_${base}_${trans}_${ao}`;
  return mat;
}

// Rocks: tri-planar texturing (no stretching on any instance scale) + moss on upward faces
export function rockify(mat, scale = 0.35, moss = 1) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRW; varying vec3 vRN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 rw = vec4(transformed, 1.0); vec3 rn = objectNormal;
      #ifdef USE_INSTANCING
        rw = instanceMatrix * rw; rn = mat3(instanceMatrix) * rn;
      #endif
      vRW = (modelMatrix * rw).xyz; vRN = normalize(mat3(modelMatrix) * rn);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRW; varying vec3 vRN;')
      .replace('#include <map_fragment>', `
      vec3 bw = pow(abs(vRN), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
      float sc = ${scale.toFixed(3)};
      vec3 tc = texture2D(map, vRW.zy * sc).rgb * bw.x + texture2D(map, vRW.xz * sc).rgb * bw.y + texture2D(map, vRW.xy * sc).rgb * bw.z;
      float nz = texture2D(map, vRW.xz * 0.07 + 0.3).g * 0.6 + texture2D(map, vRW.xz * 0.9).g * 0.4;
      float moss = smoothstep(0.55, 0.95, vRN.y + (nz - 0.4) * 1.4) * ${moss.toFixed(2)};
      vec3 mossC = mix(vec3(0.05, 0.065, 0.025), vec3(0.15, 0.18, 0.07), nz);
      tc = mix(tc, mossC, moss);
      tc *= mix(0.72, 1.0, smoothstep(-0.6, 0.3, vRN.y)); // darker undersides
      diffuseColor.rgb *= tc;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 1.0, moss);`);
  };
  mat.customProgramCacheKey = () => `rock${scale}_${moss}`;
  return mat;
}

// Metal ore: rusty mineral veins + metallic glints painted onto a scanned rock material
export function oreify(base, kind = 'metal') {
  const vc = kind === 'sulfur' ? 'vec3(0.85, 0.72, 0.12)' : 'vec3(0.55, 0.27, 0.1)';
  const vs = kind === 'sulfur' ? '0.62, 0.7' : '0.58, 0.68';
  const mat = base.clone();
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOreP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vOreP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vOreP;
        float oh(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float on(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(oh(i), oh(i + vec3(1,0,0)), f.x), mix(oh(i + vec3(0,1,0)), oh(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(oh(i + vec3(0,0,1)), oh(i + vec3(1,0,1)), f.x), mix(oh(i + vec3(0,1,1)), oh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float vein = on(vOreP * 6.0) * 0.6 + on(vOreP * 15.0) * 0.4;
        float oreMask = smoothstep(${vs}, vein);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${vc} * (0.7 + on(vOreP * 40.0) * 0.6), oreMask);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.85, oreMask * step(0.6, on(vOreP * 30.0)));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.35, oreMask * 0.6);`);
  };
  mat.customProgramCacheKey = () => 'ore' + kind;
  return mat;
}

export const MAT = {};
export function buildMaterials() {
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.9, metalness: 0 }, o));
  // photoscanned PBR set: albedo + normal + packed AO/roughness/metal
  const pbr = (name, o = {}) => {
    const t = A.tex[name];
    return std(Object.assign({ map: t.map, normalMap: t.normal, roughnessMap: t.arm, aoMap: t.arm, aoMapIntensity: 0.8, roughness: 1, metalness: 0 }, o));
  };
  MAT.bark = pbr('bark_pine');
  MAT.barkOak = pbr('bark_broadleaf');
  MAT.pine = addWind(std({ map: A.tex.pine_frond, normalMap: A.tex.pine_frond_nor, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 }), 0.012, 3, { trans: 0.55 });
  MAT.leaves = addWind(std({ map: A.tex.leaf_cluster, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.7 }), 0.014, 3, { trans: 0.65 });
  MAT.bush = addWind(std({ map: A.tex.bush_cluster, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.7 }), 0.06, 0, { trans: 0.55, ao: 0.45 });
  {
    const img = A.tex.bush_cluster.image;
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const data = x.getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < 420; i++) {
      const px = Math.random() * c.width, py = Math.random() * c.height;
      if (data[((py | 0) * c.width + (px | 0)) * 4 + 3] < 200) continue;
      const r = 5 + Math.random() * 5;
      const g = x.createRadialGradient(px - r * 0.3, py - r * 0.3, 1, px, py, r);
      g.addColorStop(0, '#ff9aa8'); g.addColorStop(0.35, '#c8182c'); g.addColorStop(1, '#5a0010');
      x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    MAT.berryBush = addWind(std({ map: t, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.6 }), 0.05, 0, { trans: 0.5, ao: 0.45 });
  }
  MAT.hemp = addWind(std({ map: TEX.hemp, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 }), 0.06, 0, { trans: 0.5, ao: 0.4 });
  MAT.grass = addWind(new THREE.MeshStandardMaterial({ map: A.tex.grass_atlas, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.9 }), 0.16, 0, { trans: 0.4, ao: 0.5 });
  MAT.rock = rockify(std({ color: 0x8c8780, map: TEX.rock.map, normalMap: TEX.rock.normal, roughness: 0.92 }), 0.22, 1);
  MAT.rockPlain = std({ map: TEX.rock.map, normalMap: TEX.rock.normal, roughness: 0.92 });
  MAT.stoneNode = rockify(std({ color: 0xa09a92, map: TEX.oreStone.map, normalMap: TEX.oreStone.normal, roughness: 0.9 }), 0.45, 0.7);
  MAT.metalNode = rockify(std({ map: TEX.oreMetal.map, normalMap: TEX.oreMetal.normal, roughness: 0.6, metalness: 0.25 }), 0.45, 0.35);
  MAT.barrelRed = std({ map: TEX.barrelRed.map, normalMap: TEX.barrelRed.normal, roughness: 0.6, metalness: 0.4 });
  MAT.barrelBlue = std({ map: TEX.barrelBlue.map, normalMap: TEX.barrelBlue.normal, roughness: 0.6, metalness: 0.4 });
  MAT.crate = std({ map: TEX.crate.map, normalMap: TEX.crate.normal, roughness: 0.85 });
  MAT.rust = pbr('rust', { metalnessMap: A.tex.rust.arm, metalness: 1 });
  MAT.sheet = pbr('build_metal', { metalnessMap: A.tex.build_metal.arm, metalness: 1 });
  MAT.rubber = std({ color: 0x1a1a1a, roughness: 0.95 });
  MAT.planks = pbr('build_wood');
  MAT.door = pbr('build_door', { metalnessMap: A.tex.build_door.arm, metalness: 1 });
  MAT.woodgrain = pbr('build_twig');
  MAT.twig = std({ map: TEX.twig, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95 });
  MAT.stoneBlocks = pbr('build_stone');
  MAT.concrete = pbr('concrete');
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
