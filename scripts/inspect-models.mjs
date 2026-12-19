import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const modelsDir = path.resolve(__dirname, '..', 'public', 'models');

function inspectGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  const magic = buf.toString('utf8', 0, 4);
  if (magic !== 'glTF') {
    throw new Error(`Invalid GLB magic in ${filePath}: ${magic}`);
  }
  const jsonChunkLen = buf.readUInt32LE(12);
  const jsonStr = buf.toString('utf8', 20, 20 + jsonChunkLen);
  const gltf = JSON.parse(jsonStr);

  const nodes = (gltf.nodes || []).map((n) => n.name || '(unnamed)');
  const anims = (gltf.animations || []).map((a) => a.name || '(unnamed)');
  const images = (gltf.images || []).map((im) => im.uri || `(embedded:${im.mimeType || 'bin'})`);
  const posAcc = (gltf.accessors || []).filter((a) => a.type === 'VEC3' && a.min && a.max);

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const a of posAcc) {
    if (a.min[0] < minX) minX = a.min[0];
    if (a.min[1] < minY) minY = a.min[1];
    if (a.min[2] < minZ) minZ = a.min[2];
    if (a.max[0] > maxX) maxX = a.max[0];
    if (a.max[1] > maxY) maxY = a.max[1];
    if (a.max[2] > maxZ) maxZ = a.max[2];
  }

  console.log(
    `${path.relative(modelsDir, filePath)} | ${(buf.length / 1024).toFixed(1)}KB | ` +
    `nodes=[${nodes.slice(0, 12).join(',')}] | anims=[${anims.join(',')}] | ` +
    `imgs=[${images.join(',')}] | rawSize=(${(maxX - minX).toFixed(2)}, ${(maxY - minY).toFixed(2)}, ${(maxZ - minZ).toFixed(2)})`
  );
}

const samplePaths = [
  'LittlestTokyo.glb',
  'Flamingo.glb',
  'roads/road-straight.glb',
  'roads/road-crossroad.glb',
  'roads/light-curved.glb',
  'buildings/building-skyscraper-a.glb',
  'buildings/building-a.glb',
  'suburban/building-type-a.glb',
  'cars/police.glb',
  'cars/sedan-sports.glb',
  'cars/suv-luxury.glb',
  'cars/taxi.glb',
  'cars/ambulance.glb',
  'island/palm-detailed-bend.glb',
  'island/ship-large.glb'
];

for (const rel of samplePaths) {
  const full = path.join(modelsDir, rel);
  if (fs.existsSync(full)) {
    inspectGlb(full);
  } else {
    console.warn(`[MISSING] ${rel}`);
  }
}
