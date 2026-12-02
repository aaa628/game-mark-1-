// Loads the photoscanned asset pack (assets/) produced by tools/fetch_assets.py +
// tools/process_models.mjs: tiling PBR texture sets, foliage atlases and glTF models.
import * as THREE from 'three';
import { GLTFLoader } from '../lib/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from '../lib/addons/utils/BufferGeometryUtils.js';

export const A = { tex: {}, models: {} };

const PBR = ['ground_grass', 'ground_sand', 'ground_dirt', 'ground_rock', 'bark_pine', 'bark_broadleaf',
  'build_wood', 'build_stone', 'build_metal', 'build_door', 'build_twig', 'rust', 'concrete'];
const ATLAS = { pine_frond: 'png', pine_frond_nor: 'jpg', leaf_cluster: 'png', bush_cluster: 'png', grass_atlas: 'png' };
const MODELS = ['rock_07', 'stone_01', 'rock_moss_set_01', 'rock_moss_set_02', 'fern_02', 'barrel_03',
  'wooden_crate_01', 'old_military_crate', 'old_tyre', 'metal_jerrycan', 'stone_fire_pit', 'tree_stump_01',
  'dead_tree_trunk', 'hatchet', 'wooden_axe', 'wooden_hammer_01'];

function prepTex(t, srgb, repeat = true) {
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  else t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  return t;
}

// Bake node transforms, then split into parts (one per material) normalised so the model's
// footprint is centred on the origin and it stands on y = 0.
function processScene(scene, asSet) {
  scene.updateMatrixWorld(true);
  const meshes = [];
  scene.traverse(o => { if (o.isMesh) meshes.push(o); });
  const toParts = (list) => {
    const byMat = new Map();
    for (const m of list) {
      const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
      if (!g.attributes.normal) g.computeVertexNormals();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'tangent'].includes(k)) g.deleteAttribute(k);
      const arr = byMat.get(m.material) || []; arr.push(g); byMat.set(m.material, arr);
    }
    const parts = [];
    for (const [mat, gs] of byMat) parts.push({ geometry: gs.length > 1 ? mergeGeometries(gs) : gs[0], material: mat });
    const box = new THREE.Box3();
    for (const p of parts) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox); }
    const c = box.getCenter(new THREE.Vector3());
    for (const p of parts) { p.geometry.translate(-c.x, -box.min.y, -c.z); p.geometry.computeBoundingBox(); p.geometry.computeBoundingSphere(); }
    const size = box.getSize(new THREE.Vector3());
    return { parts, size };
  };
  for (const m of meshes) {
    const mat = m.material;
    mat.side = THREE.FrontSide;
    if (mat.map) mat.map.anisotropy = 8;
    if (mat.alphaTest > 0 || mat.transparent) { mat.side = THREE.DoubleSide; mat.transparent = false; mat.alphaTest = mat.alphaTest || 0.5; }
  }
  if (asSet) return { variants: meshes.map(m => toParts([m])) };
  return toParts(meshes);
}

export async function loadAssets(progress) {
  const tl = new THREE.TextureLoader();
  const gl = new GLTFLoader();
  const jobs = [];
  for (const n of PBR) {
    jobs.push(['tex', n, async () => {
      const [d, nm, arm] = await Promise.all([
        tl.loadAsync(`assets/textures/${n}_diff.jpg`), tl.loadAsync(`assets/textures/${n}_nor.jpg`), tl.loadAsync(`assets/textures/${n}_arm.jpg`)]);
      A.tex[n] = { map: prepTex(d, true), normal: prepTex(nm, false), arm: prepTex(arm, false) };
    }]);
  }
  for (const [n, ext] of Object.entries(ATLAS)) {
    jobs.push(['atlas', n, async () => {
      const t = await tl.loadAsync(`assets/textures/${n}.${ext}`);
      A.tex[n] = prepTex(t, !n.endsWith('_nor'), n === 'grass_atlas' ? false : false);
    }]);
  }
  for (const n of MODELS) {
    jobs.push(['model', n, async () => {
      // .glb normally; self-contained .json glTF for static hosts that can't serve .glb
      const g = await gl.loadAsync(`assets/models/${n}.glb`).catch(() => gl.loadAsync(`assets/models/${n}.json`));
      A.models[n] = processScene(g.scene, n.startsWith('rock_moss_set'));
    }]);
  }
  let done = 0;
  await Promise.all(jobs.map(([kind, n, fn]) => fn().then(() => { done++; progress && progress(done / jobs.length, n); })));
  return A;
}
