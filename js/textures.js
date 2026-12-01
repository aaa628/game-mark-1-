// Procedurally generated, seamlessly tiling textures (canvas based)
import * as THREE from 'three';
import { TileNoise, mulberry32, hash2, clamp, smoothstep } from './noise.js';

const TEX = {};
export default TEX;

function mkCanvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// Fill canvas per pixel. fn(u,v,x,y,o) sets o.r,o.g,o.b (0..1), o.a (0..1), o.h (height)
function pixels(size, fn, wantHeight = false) {
  const c = mkCanvas(size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const hgt = wantHeight ? new Float32Array(size * size) : null;
  const o = { r: 0, g: 0, b: 0, a: 1, h: 0 };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      o.a = 1; o.h = 0;
      fn(x / size, y / size, x, y, o);
      const i = (y * size + x) * 4;
      d[i] = clamp(o.r, 0, 1) * 255;
      d[i + 1] = clamp(o.g, 0, 1) * 255;
      d[i + 2] = clamp(o.b, 0, 1) * 255;
      d[i + 3] = clamp(o.a, 0, 1) * 255;
      if (hgt) hgt[y * size + x] = o.h;
    }
  }
  ctx.putImageData(img, 0, 0);
  return { canvas: c, ctx, height: hgt, size };
}

function normalFromHeight(h, size, strength = 2) {
  const c = mkCanvas(size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const H = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let nx = -(H(x + 1, y) - H(x - 1, y)) * strength;
      let ny = (H(x, y + 1) - H(x, y - 1)) * strength;
      let nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l; ny /= l; nz /= l;
      const i = (y * size + x) * 4;
      d[i] = (nx * 0.5 + 0.5) * 255;
      d[i + 1] = (ny * 0.5 + 0.5) * 255;
      d[i + 2] = (nz * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function heightFromCanvas(canvas) {
  const s = canvas.width;
  const d = canvas.getContext('2d').getImageData(0, 0, s, s).data;
  const h = new Float32Array(s * s);
  for (let i = 0; i < s * s; i++) h[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 765;
  return h;
}

function tex(canvas, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

// draw a stroke wrapped on all 9 tiles so the texture stays seamless
function wrapDraw(size, x, y, r, fn) {
  for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
    const px = x + ox * size, py = y + oy * size;
    if (px + r < 0 || px - r > size || py + r < 0 || py - r > size) continue;
    fn(px, py);
  }
}

const mix = (a, b, t) => a + (b - a) * t;
const rgb = (r, g, b) => `rgb(${r | 0},${g | 0},${b | 0})`;

// ---------------- individual textures -----------------

function genGrass() {
  const N = new TileNoise(11), M = new TileNoise(12);
  const size = 512;
  const p = pixels(size, (u, v, x, y, o) => {
    const n1 = N.fbm(u, v, 8, 5) * 0.5 + 0.5;
    const n2 = M.fbm(u, v, 3, 3) * 0.5 + 0.5;
    const f = hash2(x, y, 3);
    const dry = smoothstep(0.55, 0.8, n2);
    o.r = mix(0.12, 0.25, n1) + dry * 0.12 + f * 0.04;
    o.g = mix(0.2, 0.36, n1) + dry * 0.05 + f * 0.05;
    o.b = mix(0.06, 0.1, n1) + f * 0.02;
  });
  const ctx = p.ctx;
  const rng = mulberry32(5);
  ctx.lineCap = 'round';
  for (let i = 0; i < 14000; i++) {
    const x = rng() * size, y = rng() * size;
    const len = 3 + rng() * 9;
    const ang = -Math.PI / 2 + (rng() - 0.5) * 1.4;
    const shade = rng();
    const dry = rng() < 0.12;
    ctx.strokeStyle = dry
      ? rgb(120 + shade * 60, 115 + shade * 40, 50)
      : rgb(35 + shade * 55, 60 + shade * 70, 18 + shade * 25);
    ctx.globalAlpha = 0.55 + rng() * 0.4;
    ctx.lineWidth = 0.8 + rng() * 1.2;
    wrapDraw(size, x, y, len, (px, py) => {
      ctx.beginPath(); ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len); ctx.stroke();
    });
  }
  ctx.globalAlpha = 1;
  return tex(p.canvas);
}

function genSand() {
  const N = new TileNoise(21);
  const p = pixels(512, (u, v, x, y, o) => {
    const n = N.fbm(u, v, 6, 4) * 0.5 + 0.5;
    const rip = Math.sin((v * 34 + N.fbm(u, v, 4, 2) * 3) * Math.PI * 2) * 0.5 + 0.5;
    const f = hash2(x, y, 9);
    const speck = f > 0.985 ? -0.25 : f > 0.97 ? 0.12 : 0;
    const t = n * 0.6 + rip * 0.12 + f * 0.12 + speck;
    o.r = mix(0.62, 0.82, t); o.g = mix(0.54, 0.72, t); o.b = mix(0.38, 0.52, t);
  });
  return tex(p.canvas);
}

function genDirt() {
  const N = new TileNoise(31), M = new TileNoise(32);
  const size = 512;
  const p = pixels(size, (u, v, x, y, o) => {
    const n = N.fbm(u, v, 8, 5) * 0.5 + 0.5;
    const m = M.fbm(u, v, 4, 3) * 0.5 + 0.5;
    const f = hash2(x, y, 4);
    o.r = mix(0.2, 0.42, n) + f * 0.05 + m * 0.05;
    o.g = mix(0.14, 0.31, n) + f * 0.04 + m * 0.03;
    o.b = mix(0.08, 0.2, n) + f * 0.03;
  });
  const ctx = p.ctx; const rng = mulberry32(8);
  for (let i = 0; i < 900; i++) {
    const x = rng() * size, y = rng() * size, r = 1 + rng() * 3.5;
    const g = 70 + rng() * 80;
    wrapDraw(size, x, y, r + 2, (px, py) => {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.ellipse(px + 1, py + 1, r, r * 0.75, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = rgb(g, g * 0.92, g * 0.82);
      ctx.beginPath(); ctx.ellipse(px, py, r, r * 0.75, rng() * 3, 0, Math.PI * 2); ctx.fill();
    });
  }
  // twigs
  ctx.lineCap = 'round';
  for (let i = 0; i < 120; i++) {
    const x = rng() * size, y = rng() * size, l = 6 + rng() * 18, a = rng() * 6.28;
    ctx.strokeStyle = rgb(60 + rng() * 30, 42, 25); ctx.lineWidth = 1 + rng() * 1.5;
    wrapDraw(size, x, y, l, (px, py) => {
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); ctx.stroke();
    });
  }
  return tex(p.canvas);
}

function rockPixels(size, seed, tint = [1, 1, 1], base = 0.38) {
  const N = new TileNoise(seed), C = new TileNoise(seed + 1), D = new TileNoise(seed + 2);
  return pixels(size, (u, v, x, y, o) => {
    const n = N.fbm(u, v, 4, 6) * 0.5 + 0.5;
    const c = Math.abs(C.fbm(u, v, 6, 4));
    const crack = (1 - smoothstep(0.0, 0.035, c)) * 0.18;
    const strata = D.fbmXY(u, v, 2, 12, 3) * 0.5 + 0.5;
    const f = hash2(x, y, seed);
    let t = base + n * 0.35 + strata * 0.12 + f * 0.06 - crack * 0.28;
    o.r = t * tint[0]; o.g = t * tint[1]; o.b = t * tint[2];
    o.h = n * 0.7 + strata * 0.2 - crack * 0.6;
  }, true);
}

function genRock() {
  const p = rockPixels(512, 41, [1.0, 0.96, 0.9]);
  return { map: tex(p.canvas), normal: tex(normalFromHeight(p.height, 512, 3), { srgb: false }) };
}

function genOre(metal) {
  const size = 256;
  const p = rockPixels(size, metal ? 51 : 61, metal ? [0.95, 0.88, 0.8] : [1.0, 0.98, 0.95], metal ? 0.3 : 0.42);
  if (metal) {
    const ctx = p.ctx; const rng = mulberry32(77);
    for (let i = 0; i < 260; i++) {
      const x = rng() * size, y = rng() * size, r = 1 + rng() * 4;
      const rust = rng() < 0.55;
      wrapDraw(size, x, y, r, (px, py) => {
        ctx.fillStyle = rust ? rgb(150 + rng() * 60, 70 + rng() * 30, 25) : rgb(190, 185, 175);
        ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
      });
    }
  }
  return { map: tex(p.canvas), normal: tex(normalFromHeight(p.height, size, 3), { srgb: false }) };
}

function genBark() {
  const N = new TileNoise(71), M = new TileNoise(72);
  const size = 256;
  const p = pixels(size, (u, v, x, y, o) => {
    const ridge = N.fbmXY(u, v, 10, 2, 4);
    const groove = 1 - smoothstep(0.0, 0.22, Math.abs(ridge));
    const m = M.fbm(u, v, 6, 4) * 0.5 + 0.5;
    const f = hash2(x, y, 2);
    const t = 0.28 + m * 0.22 + f * 0.05 - groove * 0.2;
    o.r = t * 0.95; o.g = t * 0.8; o.b = t * 0.65;
    o.h = 1 - groove + m * 0.2;
  }, true);
  return { map: tex(p.canvas), normal: tex(normalFromHeight(p.height, size, 4), { srgb: false }) };
}

function genPineNeedles() {
  const size = 256;
  const N = new TileNoise(81);
  const p = pixels(size, (u, v, x, y, o) => {
    const n = N.fbm(u, v, 4, 4) * 0.5 + 0.5;
    o.r = 0.05 + n * 0.05; o.g = 0.12 + n * 0.08; o.b = 0.07 + n * 0.04;
  });
  const ctx = p.ctx; const rng = mulberry32(9);
  ctx.lineCap = 'round';
  for (let i = 0; i < 4500; i++) {
    const x = rng() * size, y = rng() * size, l = 4 + rng() * 8;
    const a = Math.PI / 2 + (rng() - 0.5) * 1.6;
    const s = rng();
    ctx.strokeStyle = rgb(20 + s * 40, 50 + s * 60, 25 + s * 25);
    ctx.lineWidth = 0.8 + rng();
    wrapDraw(size, x, y, l, (px, py) => {
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); ctx.stroke();
    });
  }
  return tex(p.canvas);
}

function genPineFrond() {
  const W = 256, H = 128;
  const c = mkCanvas(W, H); const ctx = c.getContext('2d');
  const rng = mulberry32(57);
  ctx.lineCap = 'round';
  const twig = (x0, y0, len, ang, w, depth) => {
    const pts = [];
    const steps = 24;
    let x = x0, y = y0, a = ang;
    for (let i = 0; i <= steps; i++) { pts.push([x, y, i / steps]); a += (rng() - 0.5) * 0.06; x += Math.cos(a) * len / steps; y += Math.sin(a) * len / steps; }
    // needles
    for (const [px, py, t] of pts) {
      const nl = (1 - t * 0.6) * (depth ? 9 : 13);
      for (let k = 0; k < (depth ? 5 : 8); k++) {
        const side = k % 2 ? 1 : -1;
        const na = ang + side * (0.55 + rng() * 0.5) + 0.15;
        const s = rng();
        ctx.strokeStyle = rgb(18 + s * 30 + t * 25, 42 + s * 45 + t * 35, 18 + s * 18);
        ctx.lineWidth = 1 + rng() * 0.8;
        const l = nl * (0.6 + rng() * 0.5);
        const ox = px + (rng() - 0.5) * 3, oy = py + (rng() - 0.5) * 3;
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox + Math.cos(na) * l, oy + Math.sin(na) * l); ctx.stroke();
      }
    }
    ctx.strokeStyle = '#3a2a18'; ctx.lineWidth = w;
    ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.stroke();
    return pts;
  };
  const main = twig(2, H / 2, W - 14, 0, 3.5, 0);
  for (let i = 3; i < main.length - 3; i += 2) {
    const [px, py, t] = main[i];
    const side = (i / 2) % 2 ? 1 : -1;
    twig(px, py, (1 - t) * 70 + 15, side * (0.7 + rng() * 0.3), 1.6, 1);
  }
  return tex(c, { repeat: false });
}

function genLeafCard() {
  const size = 256;
  const c = mkCanvas(size); const ctx = c.getContext('2d');
  const rng = mulberry32(19);
  // small branches
  ctx.strokeStyle = '#3b2a1a'; ctx.lineWidth = 3;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath(); ctx.moveTo(128, 250);
    ctx.quadraticCurveTo(128 + (rng() - 0.5) * 80, 160, 40 + rng() * 176, 40 + rng() * 120); ctx.stroke();
  }
  for (let i = 0; i < 260; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 105;
    const x = 128 + Math.cos(a) * r, y = 118 + Math.sin(a) * r * 0.9;
    const s = rng();
    const len = 9 + rng() * 9;
    ctx.save(); ctx.translate(x, y); ctx.rotate(rng() * Math.PI * 2);
    const g = ctx.createLinearGradient(-len, 0, len, 0);
    g.addColorStop(0, rgb(28 + s * 25, 52 + s * 35, 18 + s * 12));
    g.addColorStop(1, rgb(62 + s * 40, 88 + s * 40, 30 + s * 18));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 0, len, len * 0.45, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(20,40,10,0.5)'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(-len, 0); ctx.lineTo(len, 0); ctx.stroke();
    ctx.restore();
  }
  const t = tex(c, { repeat: false });
  return t;
}

function genHemp() {
  const size = 256;
  const c = mkCanvas(size); const ctx = c.getContext('2d');
  const rng = mulberry32(29);
  ctx.strokeStyle = '#4a6a24'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(128, 256); ctx.lineTo(128, 20); ctx.stroke();
  const leaf = (x, y, s, rot) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    for (let k = -3; k <= 3; k++) {
      const a = k * 0.38 - Math.PI / 2;
      const l = s * (1 - Math.abs(k) * 0.18);
      ctx.save(); ctx.rotate(a + Math.PI / 2);
      const g = ctx.createLinearGradient(0, 0, 0, -l);
      g.addColorStop(0, '#355f1c'); g.addColorStop(1, '#6ea436');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(l * 0.14, -l * 0.5, 0, -l);
      ctx.quadraticCurveTo(-l * 0.14, -l * 0.5, 0, 0); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  };
  for (let i = 0; i < 9; i++) {
    const y = 230 - i * 24;
    const s = 50 - i * 3.5;
    leaf(128 - 6, y, s, -0.9 + rng() * 0.3);
    leaf(128 + 6, y - 10, s, 0.9 - rng() * 0.3);
  }
  leaf(128, 24, 34, 0);
  return tex(c, { repeat: false });
}

function genPlanks() {
  const size = 256;
  const N = new TileNoise(91);
  const rng = mulberry32(91);
  const tones = [];
  for (let i = 0; i < 4; i++) tones.push(0.8 + rng() * 0.35);
  const p = pixels(size, (u, v, x, y, o) => {
    const plank = Math.floor(v * 4);
    const pv = v * 4 - plank;
    const offset = plank * 0.37;
    const grain = N.fbmXY((u + offset) % 1, v, 2, 24, 4);
    const ring = Math.sin((grain * 6 + v * 60) * Math.PI) * 0.5 + 0.5;
    const seam = (pv < 0.04 || pv > 0.96) ? 1 : 0;
    // vertical joint per plank
    const ju = ((u + offset * 1.7) % 1);
    const joint = ju < 0.012 ? 1 : 0;
    const tone = tones[plank];
    const f = hash2(x, y, 5);
    let t = (0.36 + ring * 0.1 + grain * 0.08 + f * 0.04) * tone;
    if (seam || joint) t *= 0.35;
    // nails
    const nx = (ju - 0.05), ny = pv - 0.5;
    const nail = (Math.abs(nx) < 0.012 && Math.abs(ny) < 0.1) || (Math.abs(ju - 0.55) < 0.012 && Math.abs(ny) < 0.1);
    if (nail && Math.hypot(nx * 4, ny) < 0.12) { o.r = o.g = o.b = 0.15; o.h = 0.9; return; }
    o.r = t * 1.0; o.g = t * 0.72; o.b = t * 0.45;
    o.h = seam || joint ? 0 : 0.6 + ring * 0.15;
  }, true);
  return { map: tex(p.canvas), normal: tex(normalFromHeight(p.height, size, 3), { srgb: false }) };
}

function genWoodGrain() {
  const N = new TileNoise(93);
  const p = pixels(128, (u, v, x, y, o) => {
    const g = N.fbmXY(u, v, 2, 16, 4);
    const ring = Math.sin((g * 5 + v * 30) * Math.PI) * 0.5 + 0.5;
    const t = 0.42 + ring * 0.12 + hash2(x, y, 1) * 0.04;
    o.r = t; o.g = t * 0.74; o.b = t * 0.48;
  });
  return tex(p.canvas);
}

function genTwig() {
  const size = 256;
  const c = mkCanvas(size); const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const rng = mulberry32(101);
  ctx.lineCap = 'round';
  const stick = (x0, y0, x1, y1, w) => {
    const s = rng();
    for (const [lw, col] of [[w + 2, 'rgba(40,28,16,1)'], [w, rgb(130 + s * 40, 100 + s * 30, 60 + s * 20)], [w * 0.35, rgb(170 + s * 30, 140 + s * 30, 90)]]) {
      ctx.strokeStyle = col; ctx.lineWidth = lw;
      for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
        ctx.beginPath(); ctx.moveTo(x0 + ox, y0 + oy); ctx.lineTo(x1 + ox, y1 + oy); ctx.stroke();
      }
    }
  };
  // horizontal beams
  for (let i = 0; i < 4; i++) { const y = i * 64 + 10 + rng() * 8; stick(-10, y, size + 10, y + (rng() - 0.5) * 6, 9); }
  // vertical sticks
  for (let i = 0; i < 6; i++) { const x = i * 43 + rng() * 10; stick(x, -10, x + (rng() - 0.5) * 10, size + 10, 6); }
  // diagonals
  for (let i = 0; i < 5; i++) { const x = rng() * size; stick(x, 0, x + 120, size, 4); }
  // lashings
  ctx.fillStyle = '#7a6845';
  for (let i = 0; i < 30; i++) { const x = rng() * size, y = rng() * size; ctx.fillRect(x - 4, y - 4, 8, 8); }
  return tex(c);
}

function genStoneBlocks() {
  const size = 256;
  const N = new TileNoise(111);
  const p = pixels(size, (u, v, x, y, o) => {
    const row = Math.floor(v * 4);
    const rv = v * 4 - row;
    const shift = (row % 2) * 0.25;
    const cu = (u * 2 + shift) % 1;
    const col = Math.floor(((u * 2 + shift) % 2));
    const blockId = row * 7 + col * 3 + Math.floor(u * 2 + shift);
    const mort = (rv < 0.05 || rv > 0.95 || cu < 0.025 || cu > 0.975);
    const n = N.fbm(u, v, 8, 5) * 0.5 + 0.5;
    const tint = 0.85 + hash2(blockId, 3, 2) * 0.3;
    const f = hash2(x, y, 6);
    if (mort) {
      const t = 0.22 + f * 0.05; o.r = t; o.g = t * 0.97; o.b = t * 0.92; o.h = 0;
    } else {
      const edge = Math.min(rv, 1 - rv, cu * 2, (1 - cu) * 2);
      const bev = smoothstep(0.03, 0.12, edge);
      const t = (0.42 + n * 0.25 + f * 0.05) * tint * (0.75 + bev * 0.25);
      o.r = t; o.g = t * 0.97; o.b = t * 0.9;
      o.h = 0.4 + bev * 0.4 + n * 0.2;
    }
  }, true);
  return { map: tex(p.canvas), normal: tex(normalFromHeight(p.height, size, 3), { srgb: false }) };
}

function genSheetMetal() {
  const size = 256;
  const N = new TileNoise(121), R = new TileNoise(122);
  const p = pixels(size, (u, v, x, y, o) => {
    const corr = Math.sin(u * Math.PI * 2 * 12) * 0.5 + 0.5;
    const n = N.fbm(u, v, 6, 4) * 0.5 + 0.5;
    const r = R.fbm(u, v, 4, 5) * 0.5 + 0.5;
    const rust = smoothstep(0.5, 0.68, r + (1 - v) * 0.0);
    const streak = R.fbmXY(u, v, 24, 2, 3) * 0.5 + 0.5;
    const seam = (v % 0.5) < 0.012 ? 1 : 0;
    const rivet = ((u * 12) % 1 < 0.12 && Math.abs((v % 0.5) - 0.03) < 0.012) ? 1 : 0;
    const base = 0.42 + corr * 0.12 + n * 0.08;
    let cr = base * 0.85, cg = base * 0.88, cb = base * 0.9;
    const rr = 0.42 + n * 0.15, rg = 0.2 + n * 0.08, rb = 0.08;
    const k = clamp(rust + streak * 0.25 * smoothstep(0.4, 0.6, r), 0, 1);
    cr = mix(cr, rr, k); cg = mix(cg, rg, k); cb = mix(cb, rb, k);
    if (seam) { cr *= 0.4; cg *= 0.4; cb *= 0.4; }
    if (rivet) { cr = cg = cb = 0.6; }
    o.r = cr; o.g = cg; o.b = cb;
    o.h = corr * 0.8 + rivet * 0.5 - seam * 0.5;
  }, true);
  return { map: tex(p.canvas), normal: tex(normalFromHeight(p.height, size, 2.5), { srgb: false }) };
}

function genBarrel(paint) {
  const size = 256;
  const N = new TileNoise(131 + paint[0] * 10), R = new TileNoise(133);
  const p = pixels(size, (u, v, x, y, o) => {
    const n = N.fbm(u, v, 6, 4) * 0.5 + 0.5;
    const r = R.fbm(u, v, 4, 5) * 0.5 + 0.5;
    const rib = (Math.abs(v - 0.33) < 0.02 || Math.abs(v - 0.67) < 0.02) ? 1 : 0;
    const rim = (v < 0.03 || v > 0.97) ? 1 : 0;
    const streak = R.fbmXY(u, v, 30, 2, 3) * 0.5 + 0.5;
    const rust = smoothstep(0.52, 0.65, r + rib * 0.15 + rim * 0.2 + (v > 0.85 ? 0.1 : 0));
    let cr = paint[0] * (0.75 + n * 0.3), cg = paint[1] * (0.75 + n * 0.3), cb = paint[2] * (0.75 + n * 0.3);
    const k = clamp(rust + streak * 0.2, 0, 1);
    cr = mix(cr, 0.38 + n * 0.12, k); cg = mix(cg, 0.18 + n * 0.06, k); cb = mix(cb, 0.07, k);
    if (rib || rim) { cr *= 0.65; cg *= 0.65; cb *= 0.65; }
    o.r = cr; o.g = cg; o.b = cb; o.h = rib + rim;
  }, true);
  return { map: tex(p.canvas), normal: tex(normalFromHeight(p.height, size, 2), { srgb: false }) };
}

function genCrate() {
  const size = 256;
  const N = new TileNoise(141);
  const p = pixels(size, (u, v, x, y, o) => {
    const frame = (u < 0.1 || u > 0.9 || v < 0.1 || v > 0.9);
    const diag = Math.abs((u - v)) < 0.06 && !frame;
    const plank = Math.floor(u * 5);
    const pu = u * 5 - plank;
    const g = N.fbmXY(u, v, 16, 3, 3);
    let t = 0.5 + g * 0.08 + hash2(plank, 1, 2) * 0.1;
    if (!frame && !diag && (pu < 0.03 || pu > 0.97)) t *= 0.4;
    if (frame || diag) t *= 0.78;
    const edge = (u < 0.012 || u > 0.988 || v < 0.012 || v > 0.988 || (frame && (Math.abs(u - 0.1) < 0.008 || Math.abs(u - 0.9) < 0.008 || Math.abs(v - 0.1) < 0.008 || Math.abs(v - 0.9) < 0.008)));
    if (edge) t *= 0.4;
    o.r = t * 0.95; o.g = t * 0.75; o.b = t * 0.48;
    o.h = frame || diag ? 1 : 0.5;
  }, true);
  return { map: tex(p.canvas), normal: tex(normalFromHeight(p.height, size, 2), { srgb: false }) };
}

function genRust() {
  const N = new TileNoise(151), R = new TileNoise(152);
  const p = pixels(256, (u, v, x, y, o) => {
    const n = N.fbm(u, v, 6, 5) * 0.5 + 0.5;
    const r = R.fbm(u, v, 3, 4) * 0.5 + 0.5;
    const k = smoothstep(0.35, 0.6, r);
    o.r = mix(0.35, 0.45 + n * 0.15, k); o.g = mix(0.34, 0.2 + n * 0.07, k); o.b = mix(0.33, 0.08, k);
    o.r *= 0.8 + n * 0.4; o.g *= 0.8 + n * 0.4; o.b *= 0.8 + n * 0.4;
  });
  return tex(p.canvas);
}

function genFur(c1, c2, seed) {
  const size = 256;
  const N = new TileNoise(seed);
  const p = pixels(size, (u, v, x, y, o) => {
    const n = N.fbm(u, v, 4, 4) * 0.5 + 0.5;
    o.r = mix(c1[0], c2[0], n); o.g = mix(c1[1], c2[1], n); o.b = mix(c1[2], c2[2], n);
  });
  const ctx = p.ctx; const rng = mulberry32(seed);
  for (let i = 0; i < 5000; i++) {
    const x = rng() * size, y = rng() * size, l = 3 + rng() * 6;
    const a = Math.PI / 2 + (rng() - 0.5) * 0.6;
    const s = rng();
    const c = s > 0.5 ? c2 : c1;
    const k = 0.7 + rng() * 0.6;
    ctx.strokeStyle = rgb(c[0] * 255 * k, c[1] * 255 * k, c[2] * 255 * k);
    ctx.globalAlpha = 0.6; ctx.lineWidth = 1;
    wrapDraw(size, x, y, l, (px, py) => {
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); ctx.stroke();
    });
  }
  ctx.globalAlpha = 1;
  return tex(p.canvas);
}

function genBurlap() {
  const N = new TileNoise(161);
  const p = pixels(128, (u, v, x, y, o) => {
    const wx = Math.sin(x * Math.PI / 2) * 0.5 + 0.5;
    const wy = Math.sin(y * Math.PI / 2) * 0.5 + 0.5;
    const over = ((x >> 1) + (y >> 1)) % 2 ? wx : wy;
    const n = N.fbm(u, v, 4, 3) * 0.5 + 0.5;
    const t = 0.45 + over * 0.15 + n * 0.12 + hash2(x, y, 3) * 0.06;
    o.r = t * 0.95; o.g = t * 0.8; o.b = t * 0.55;
  });
  return tex(p.canvas);
}

function genSkin() {
  const N = new TileNoise(171);
  const p = pixels(64, (u, v, x, y, o) => {
    const n = N.fbm(u, v, 4, 3) * 0.5 + 0.5;
    o.r = 0.72 + n * 0.08; o.g = 0.53 + n * 0.06; o.b = 0.42 + n * 0.05;
  });
  return tex(p.canvas);
}

function genXMark() {
  const c = mkCanvas(128); const ctx = c.getContext('2d');
  ctx.lineCap = 'round';
  for (const [w, col] of [[30, 'rgba(40,0,0,0.9)'], [20, '#d01818']]) {
    ctx.strokeStyle = col; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(28, 28); ctx.lineTo(100, 100); ctx.moveTo(100, 28); ctx.lineTo(28, 100); ctx.stroke();
  }
  return tex(c, { repeat: false });
}

function genGlint() {
  const c = mkCanvas(128); const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 60);
  g.addColorStop(0, 'rgba(255,255,240,1)'); g.addColorStop(0.15, 'rgba(255,240,180,0.9)');
  g.addColorStop(0.4, 'rgba(255,200,120,0.3)'); g.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(255,255,230,0.9)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(64, 4); ctx.lineTo(64, 124); ctx.moveTo(4, 64); ctx.lineTo(124, 64); ctx.stroke();
  return tex(c, { repeat: false });
}

function genSoft() {
  const c = mkCanvas(64); const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return tex(c, { repeat: false });
}

function genBlueprint() {
  const c = mkCanvas(128); const ctx = c.getContext('2d');
  ctx.fillStyle = '#1d4f8f'; ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(200,225,255,0.35)'; ctx.lineWidth = 1;
  for (let i = 0; i <= 128; i += 8) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 128); ctx.moveTo(0, i); ctx.lineTo(128, i); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(240,248,255,0.9)'; ctx.lineWidth = 2;
  ctx.strokeRect(20, 30, 50, 40); ctx.strokeRect(70, 30, 30, 70);
  ctx.beginPath(); ctx.moveTo(20, 30); ctx.lineTo(45, 12); ctx.lineTo(70, 30); ctx.stroke();
  return tex(c, { repeat: false });
}

function genFlame() {
  const c = mkCanvas(64); const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 36, 0, 32, 36, 30);
  g.addColorStop(0, 'rgba(255,250,220,1)'); g.addColorStop(0.3, 'rgba(255,190,80,0.9)');
  g.addColorStop(0.7, 'rgba(230,80,20,0.35)'); g.addColorStop(1, 'rgba(200,40,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return tex(c, { repeat: false });
}

function genGrassBlades() {
  const w = 128, h = 128;
  const c = mkCanvas(w, h); const ctx = c.getContext('2d');
  const rng = mulberry32(201);
  for (let i = 0; i < 46; i++) {
    const x = 8 + rng() * 112, bend = (rng() - 0.5) * 30, top = 10 + rng() * 60;
    const s = rng();
    const g = ctx.createLinearGradient(0, h, 0, top);
    g.addColorStop(0, rgb(25 + s * 15, 45 + s * 20, 12));
    g.addColorStop(1, rgb(80 + s * 60, 110 + s * 50, 35 + s * 20));
    ctx.fillStyle = g;
    const bw = 2 + rng() * 3;
    ctx.beginPath(); ctx.moveTo(x - bw, h);
    ctx.quadraticCurveTo(x + bend * 0.3, (h + top) / 2, x + bend, top);
    ctx.quadraticCurveTo(x + bend * 0.3 + bw * 0.6, (h + top) / 2, x + bw, h);
    ctx.fill();
  }
  const t = tex(c, { repeat: false });
  t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// ---------------- public entry -----------------
export async function generateTextures(progress) {
  const steps = [
    ['grass', genGrass], ['sand', genSand], ['dirt', genDirt], ['rock', genRock],
    ['bark', genBark], ['pine', genPineNeedles], ['leaves', genLeafCard], ['hemp', genHemp],
    ['planks', genPlanks], ['woodgrain', genWoodGrain], ['twig', genTwig], ['stoneBlocks', genStoneBlocks],
    ['sheetMetal', genSheetMetal], ['barrelRed', () => genBarrel([0.55, 0.12, 0.08])],
    ['barrelBlue', () => genBarrel([0.12, 0.25, 0.5])], ['crate', genCrate], ['rust', genRust],
    ['oreStone', () => genOre(false)], ['oreMetal', () => genOre(true)],
    ['furDeer', () => genFur([0.42, 0.28, 0.16], [0.58, 0.42, 0.26], 181)],
    ['furBoar', () => genFur([0.18, 0.14, 0.11], [0.32, 0.26, 0.2], 182)],
    ['furWolf', () => genFur([0.3, 0.3, 0.3], [0.55, 0.53, 0.5], 183)],
    ['furBear', () => genFur([0.13, 0.08, 0.05], [0.28, 0.18, 0.11], 184)],
    ['burlap', genBurlap], ['skin', genSkin], ['xmark', genXMark], ['glint', genGlint],
    ['soft', genSoft], ['blueprint', genBlueprint], ['flame', genFlame], ['grassBlades', genGrassBlades], ['pineFrond', genPineFrond],
  ];
  for (let i = 0; i < steps.length; i++) {
    const [k, fn] = steps[i];
    TEX[k] = fn();
    if (progress) progress((i + 1) / steps.length, k);
    await new Promise(r => setTimeout(r, 0));
  }
  // detail normal maps for the terrain layers, derived from their albedo
  for (const [k, st] of [['grass', 2.5], ['sand', 1.6], ['dirt', 3.5]]) {
    const cv = TEX[k].image;
    TEX[k + 'N'] = tex(normalFromHeight(heightFromCanvas(cv), cv.width, st), { srgb: false });
    await new Promise(r => setTimeout(r, 0));
  }
  return TEX;
}
