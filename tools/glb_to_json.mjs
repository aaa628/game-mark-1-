// Convert assets/models/*.glb to self-contained glTF JSON (data URIs) for hosts that can't serve .glb
// usage: node tools/glb_to_json.mjs <out_dir>
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = process.argv[2];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(path.join(ROOT, 'assets', 'models')).filter(f => f.endsWith('.glb'))) {
  const doc = await io.read(path.join(ROOT, 'assets', 'models', f));
  const { json, resources } = await io.writeJSON(doc);
  const mime = (u) => u.endsWith('.png') ? 'image/png' : u.endsWith('.jpg') || u.endsWith('.jpeg') ? 'image/jpeg' : 'application/octet-stream';
  for (const b of json.buffers || []) b.uri = `data:application/octet-stream;base64,${Buffer.from(resources[b.uri]).toString('base64')}`;
  for (const im of json.images || []) if (im.uri && resources[im.uri]) im.uri = `data:${im.mimeType || mime(im.uri)};base64,${Buffer.from(resources[im.uri]).toString('base64')}`;
  fs.writeFileSync(path.join(out, f.replace('.glb', '.json')), JSON.stringify(json));
}
console.log('done');
