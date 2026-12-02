// Reduce Poly Haven scans to game-ready meshes and write assets/models/*.glb
// usage: node tools/process_models.mjs <cache_dir>
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, weld, simplify, prune, textureCompress } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CACHE = process.argv[2] || path.join(ROOT, '.asset-cache');
const OUT = path.join(ROOT, 'assets', 'models');
// target triangle counts (0 = keep as is); `set` models keep their separate rocks as variants
const MODELS = {
  rock_07: { tris: 1400, tex: 1024 },
  stone_01: { tris: 1500, tex: 1024 },
  rock_moss_set_01: { tris: 7000, tex: 1024, set: true },
  rock_moss_set_02: { tris: 7000, tex: 1024, set: true },
  fern_02: { tris: 1500, tex: 1024, alpha: true },
  barrel_03: { tris: 0, tex: 1024 },
  wooden_crate_01: { tris: 0, tex: 1024 },
  old_military_crate: { tris: 4000, tex: 1024 },
  old_tyre: { tris: 0, tex: 512 },
  metal_jerrycan: { tris: 4000, tex: 512 },
  stone_fire_pit: { tris: 0, tex: 1024 },
  tree_stump_01: { tris: 2000, tex: 1024 },
  dead_tree_trunk: { tris: 2500, tex: 1024 },
  hatchet: { tris: 0, tex: 1024 },
  wooden_axe: { tris: 0, tex: 1024 },
  wooden_hammer_01: { tris: 0, tex: 1024 },
};

function triCount(doc) {
  let n = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const idx = p.getIndices();
    n += idx ? idx.getCount() / 3 : p.getAttribute('POSITION').getCount() / 3;
  }
  return n;
}

await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
fs.mkdirSync(OUT, { recursive: true });
for (const [name, cfg] of Object.entries(MODELS)) {
  const dir = path.join(CACHE, 'models', name);
  const gltf = fs.readdirSync(dir).find(f => f.endsWith('.gltf'));
  const doc = await io.read(path.join(dir, gltf));
  const before = triCount(doc);
  const steps = [dedup(), flatten()];
  if (!cfg.set) steps.push(join());
  steps.push(weld({ tolerance: cfg.error ? 0.001 : 0.0001 }));
  if (cfg.tris && before > cfg.tris) {
    steps.push(simplify({ simplifier: MeshoptSimplifier, ratio: cfg.tris / before, error: cfg.error || 0.01, lockBorder: false }));
  }
  steps.push(prune());
  await doc.transform(...steps);
  if (cfg.alpha) {
    // swap in the RGBA base colour so alpha-masked leaves keep their cut-outs
    const png = fs.readFileSync(path.join(dir, 'diff_rgba.png'));
    for (const mat of doc.getRoot().listMaterials()) {
      const t = mat.getBaseColorTexture();
      if (t) { t.setImage(png).setMimeType('image/png').setURI(name + '_diff.png'); }
      mat.setAlphaMode('MASK').setAlphaCutoff(0.5);
    }
  }
  await doc.transform(textureCompress({ encoder: sharp, resize: [cfg.tex, cfg.tex], quality: 85 }));
  const after = triCount(doc);
  const out = path.join(OUT, name + '.glb');
  fs.writeFileSync(out, await io.writeBinary(doc));
  console.log(`${name.padEnd(20)} ${String(before).padStart(8)} -> ${String(Math.round(after)).padStart(6)} tris  ${(fs.statSync(out).size / 1e6).toFixed(2)} MB`);
}
