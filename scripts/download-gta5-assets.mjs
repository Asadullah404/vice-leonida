import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');

const HF_GT = 'https://huggingface.co/datasets/harpreetsahota/grand-theft-gpu-assets/resolve/main';
const HF_AE = 'https://huggingface.co/datasets/StarAtNyte1/aether-assets/resolve/main';
const PH_DL = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k';

const manifest = [
  // 1. Photorealistic Rigged Human Character (Three.js official Mixamo Michelle)
  {
    dest: 'models/Michelle.glb',
    url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Michelle.glb',
    minBytes: 2_000_000
  },

  // 2. Curated 3D Botanical Palm & Park Trees
  {
    dest: 'models/trees/queen_palm.glb',
    url: `${HF_GT}/trees-google-poly/objects/queen-palm-tree-ficlbijglik/queen-palm-tree-ficlbijglik.glb`,
    minBytes: 50_000
  },
  {
    dest: 'models/trees/royal_palm.glb',
    url: `${HF_GT}/trees-google-poly/objects/royal-palm-tree-7b7jn9ax3qs/royal-palm-tree-7b7jn9ax3qs.glb`,
    minBytes: 50_000
  },
  {
    dest: 'models/trees/coconut_palm.glb',
    url: `${HF_GT}/trees-google-poly/objects/palm-tree-0wynxxlgrpx/palm-tree-0wynxxlgrpx.glb`,
    minBytes: 50_000
  },
  {
    dest: 'models/trees/date_palm.glb',
    url: `${HF_GT}/trees-google-poly/objects/date-palm-tree-f9hq8fjxn-o/date-palm-tree-f9hq8fjxn-o.glb`,
    minBytes: 50_000
  },
  {
    dest: 'models/trees/elm_tree.glb',
    url: `${HF_GT}/trees-google-poly/objects/elm-tree-68ool4zl6co/elm-tree-68ool4zl6co.glb`,
    minBytes: 50_000
  },
  {
    dest: 'models/trees/sycamore_tree.glb',
    url: `${HF_GT}/trees-google-poly/objects/sycamore-tree-2s3-h6xexyc/sycamore-tree-2s3-h6xexyc.glb`,
    minBytes: 50_000
  },

  // 3. Full-Detail Objaverse Vehicles (overwriting previous low-poly/untextured ones)
  {
    dest: 'models/real_cars/muscle.glb',
    url: `${HF_GT}/vehicles-objaverse/objects/muscle-low-poly-011ebf82/muscle-low-poly-011ebf82.glb`,
    minBytes: 150_000,
    overwrite: true
  },
  {
    dest: 'models/real_cars/compact_coupe.glb',
    url: `${HF_GT}/vehicles-objaverse/objects/british-compact-car-low-poly-model-e9dd83b4/british-compact-car-low-poly-model-e9dd83b4.glb`,
    minBytes: 100_000
  },
  {
    dest: 'models/real_cars/compact_sedan.glb',
    url: `${HF_GT}/vehicles-objaverse/objects/british-compact-car-low-poly-model-f1e9c43c/british-compact-car-low-poly-model-f1e9c43c.glb`,
    minBytes: 80_000
  },
  {
    dest: 'models/real_cars/mini_truck.glb',
    url: `${HF_GT}/vehicles-objaverse/objects/japanese-mini-truck-d5d93879/japanese-mini-truck-d5d93879.glb`,
    minBytes: 150_000
  },
  {
    dest: 'models/real_cars/city_bus.glb',
    url: `${HF_GT}/vehicles-objaverse/objects/city-bus-050e8acd/city-bus-050e8acd.glb`,
    minBytes: 40_000
  },
  {
    dest: 'models/real_cars/ambulance.glb',
    url: `${HF_GT}/vehicles-objaverse/objects/ambulance-van-f3daf79e/ambulance-van-f3daf79e.glb`,
    minBytes: 80_000,
    overwrite: true
  },
  {
    dest: 'models/real_cars/van.glb',
    url: `${HF_GT}/vehicles-objaverse/objects/french-delivery-van-a350a422/french-delivery-van-a350a422.glb`,
    minBytes: 200_000,
    overwrite: true
  },
  {
    dest: 'models/real_cars/fancy.glb',
    url: `${HF_GT}/vehicles-objaverse/objects/fancy-car-780c75b7/fancy-car-780c75b7.glb`,
    minBytes: 120_000,
    overwrite: true
  },

  // 4. NVIDIA USDcraft & Aether CC0 Photorealistic Urban Street & Building Props
  ...[
    'street-lamp.glb',
    'traffic-light.glb',
    'park-bench.glb',
    'public-trash-can.glb',
    'parking-meter.glb',
    'bus-stop-sign.glb',
    'street-sign-post.glb',
    'street-mailbox.glb',
    'atm-machine.glb',
    'vending-machine.glb',
    'ev-charging-station.glb',
    'fire-hydrant.glb',
    'traffic-cone.glb',
    'traffic-barrier.glb'
  ].map((name) => ({
    dest: `models/usdcraft/${name}`,
    url: `${HF_GT}/usdcraft-props/${name}`,
    minBytes: 5_000
  })),
  {
    dest: 'models/usdcraft/manhole-cover.glb',
    url: `${HF_AE}/models/manhole-cover/manhole-cover.lite.glb`,
    minBytes: 20_000
  },
  {
    dest: 'models/usdcraft/fire-escape.glb',
    url: `${HF_AE}/models/fire-escape/fire-escape.lite.glb`,
    minBytes: 50_000
  },
  {
    dest: 'models/usdcraft/barrier-concrete.glb',
    url: `${HF_AE}/models/barrier-concrete/barrier-concrete.lite.glb`,
    minBytes: 20_000
  },
  {
    dest: 'models/usdcraft/aircon-exterior.glb',
    url: `${HF_AE}/models/aircon-exterior/aircon-exterior.lite.glb`,
    minBytes: 50_000
  },

  // 5. Multi-Time-of-Day Poly Haven 1K Sky HDRIs
  {
    dest: 'textures/noon_sky_1k.hdr',
    url: `${HF_GT}/polyhaven-hdris/kloofendal_48d_partly_cloudy_puresky/kloofendal_48d_partly_cloudy_puresky_1k.hdr`,
    minBytes: 300_000
  },
  {
    dest: 'textures/night_sky_1k.hdr',
    url: `${HF_GT}/polyhaven-hdris/qwantani_dusk_2_puresky/qwantani_dusk_2_puresky_1k.hdr`,
    minBytes: 300_000
  },

  // 6. Scanned 1K PBR Road, Beach Sand, Grass, Granite & Brick Textures
  { dest: 'textures/pbr/road_diff.jpg', url: `${HF_GT}/ambientcg-textures/Road007/Road007_1K-JPG_Color.jpg`, minBytes: 50_000 },
  { dest: 'textures/pbr/road_nor.jpg', url: `${HF_GT}/ambientcg-textures/Road007/Road007_1K-JPG_NormalGL.jpg`, minBytes: 50_000 },
  { dest: 'textures/pbr/road_rough.jpg', url: `${HF_GT}/ambientcg-textures/Road007/Road007_1K-JPG_Roughness.jpg`, minBytes: 50_000 },

  { dest: 'textures/pbr/sand_diff.jpg', url: `${PH_DL}/coast_sand_01/coast_sand_01_diff_1k.jpg`, minBytes: 30_000 },
  { dest: 'textures/pbr/sand_nor.jpg', url: `${PH_DL}/coast_sand_01/coast_sand_01_nor_gl_1k.jpg`, minBytes: 30_000 },
  { dest: 'textures/pbr/sand_rough.jpg', url: `${PH_DL}/coast_sand_01/coast_sand_01_rough_1k.jpg`, minBytes: 20_000 },

  { dest: 'textures/pbr/grass_diff.jpg', url: `${HF_GT}/polyhaven-textures/leafy_grass/leafy_grass_color_1k.jpg`, minBytes: 30_000 },
  { dest: 'textures/pbr/grass_nor.jpg', url: `${HF_GT}/polyhaven-textures/leafy_grass/leafy_grass_normal_gl_1k.jpg`, minBytes: 30_000 },
  { dest: 'textures/pbr/grass_rough.jpg', url: `${HF_GT}/polyhaven-textures/leafy_grass/leafy_grass_roughness_1k.jpg`, minBytes: 20_000 },

  { dest: 'textures/pbr/granite_diff.jpg', url: `${HF_GT}/polyhaven-textures/granite_tile/granite_tile_color_1k.jpg`, minBytes: 30_000 },
  { dest: 'textures/pbr/granite_nor.jpg', url: `${HF_GT}/polyhaven-textures/granite_tile/granite_tile_normal_gl_1k.jpg`, minBytes: 30_000 },
  { dest: 'textures/pbr/granite_rough.jpg', url: `${HF_GT}/polyhaven-textures/granite_tile/granite_tile_roughness_1k.jpg`, minBytes: 20_000 },

  { dest: 'textures/pbr/brick_diff.jpg', url: `${HF_GT}/polyhaven-textures/red_brick_03/red_brick_03_color_1k.jpg`, minBytes: 30_000 },
  { dest: 'textures/pbr/brick_nor.jpg', url: `${HF_GT}/polyhaven-textures/red_brick_03/red_brick_03_normal_gl_1k.jpg`, minBytes: 30_000 },
  { dest: 'textures/pbr/brick_rough.jpg', url: `${HF_GT}/polyhaven-textures/red_brick_03/red_brick_03_roughness_1k.jpg`, minBytes: 20_000 },

  // 7. Real Photographed AmbientCG Skyscraper & Commercial Building PBR Facades
  { dest: 'textures/facades/facade001_diff.jpg', url: `${HF_GT}/ambientcg-textures/Facade001/Facade001_1K-JPG_Color.jpg`, minBytes: 30_000 },
  { dest: 'textures/facades/facade001_nor.jpg', url: `${HF_GT}/ambientcg-textures/Facade001/Facade001_1K-JPG_NormalGL.jpg`, minBytes: 30_000 },
  { dest: 'textures/facades/facade001_rough.jpg', url: `${HF_GT}/ambientcg-textures/Facade001/Facade001_1K-JPG_Roughness.jpg`, minBytes: 20_000 },
  { dest: 'textures/facades/facade001_metal.jpg', url: `${HF_GT}/ambientcg-textures/Facade001/Facade001_1K-JPG_Metalness.jpg`, minBytes: 10_000 },

  { dest: 'textures/facades/facade006_diff.jpg', url: `${HF_GT}/ambientcg-textures/Facade006/Facade006_1K-JPG_Color.jpg`, minBytes: 30_000 },
  { dest: 'textures/facades/facade006_nor.jpg', url: `${HF_GT}/ambientcg-textures/Facade006/Facade006_1K-JPG_NormalGL.jpg`, minBytes: 30_000 },
  { dest: 'textures/facades/facade006_rough.jpg', url: `${HF_GT}/ambientcg-textures/Facade006/Facade006_1K-JPG_Roughness.jpg`, minBytes: 20_000 },
  { dest: 'textures/facades/facade006_metal.jpg', url: `${HF_GT}/ambientcg-textures/Facade006/Facade006_1K-JPG_Metalness.jpg`, minBytes: 10_000 },

  { dest: 'textures/facades/facade018_diff.jpg', url: `${HF_GT}/ambientcg-textures/Facade018A/Facade018A_1K-JPG_Color.jpg`, minBytes: 30_000 },
  { dest: 'textures/facades/facade018_nor.jpg', url: `${HF_GT}/ambientcg-textures/Facade018A/Facade018A_1K-JPG_NormalGL.jpg`, minBytes: 30_000 },
  { dest: 'textures/facades/facade018_rough.jpg', url: `${HF_GT}/ambientcg-textures/Facade018A/Facade018A_1K-JPG_Roughness.jpg`, minBytes: 20_000 },
  { dest: 'textures/facades/facade018_metal.jpg', url: `${HF_GT}/ambientcg-textures/Facade018A/Facade018A_1K-JPG_Metalness.jpg`, minBytes: 10_000 },
  { dest: 'textures/facades/facade018_emissive.jpg', url: `${HF_GT}/ambientcg-textures/Facade018A/Facade018A_1K-JPG_Emission.jpg`, minBytes: 1_000 },

  { dest: 'textures/facades/facade019_diff.jpg', url: `${HF_GT}/ambientcg-textures/Facade019A/Facade019A_1K-JPG_Color.jpg`, minBytes: 30_000 },
  { dest: 'textures/facades/facade019_nor.jpg', url: `${HF_GT}/ambientcg-textures/Facade019A/Facade019A_1K-JPG_NormalGL.jpg`, minBytes: 30_000 },
  { dest: 'textures/facades/facade019_rough.jpg', url: `${HF_GT}/ambientcg-textures/Facade019A/Facade019A_1K-JPG_Roughness.jpg`, minBytes: 20_000 },
  { dest: 'textures/facades/facade019_metal.jpg', url: `${HF_GT}/ambientcg-textures/Facade019A/Facade019A_1K-JPG_Metalness.jpg`, minBytes: 10_000 },
  { dest: 'textures/facades/facade019_emissive.jpg', url: `${HF_GT}/ambientcg-textures/Facade019A/Facade019A_1K-JPG_Emission.jpg`, minBytes: 1_000 },

  { dest: 'textures/facades/facade020_diff.jpg', url: `${HF_GT}/ambientcg-textures/Facade020A/Facade020A_1K-JPG_Color.jpg`, minBytes: 30_000 },
  { dest: 'textures/facades/facade020_nor.jpg', url: `${HF_GT}/ambientcg-textures/Facade020A/Facade020A_1K-JPG_NormalGL.jpg`, minBytes: 30_000 },
  { dest: 'textures/facades/facade020_rough.jpg', url: `${HF_GT}/ambientcg-textures/Facade020A/Facade020A_1K-JPG_Roughness.jpg`, minBytes: 20_000 },
  { dest: 'textures/facades/facade020_metal.jpg', url: `${HF_GT}/ambientcg-textures/Facade020A/Facade020A_1K-JPG_Metalness.jpg`, minBytes: 10_000 },
  { dest: 'textures/facades/facade020_emissive.jpg', url: `${HF_GT}/ambientcg-textures/Facade020A/Facade020A_1K-JPG_Emission.jpg`, minBytes: 1_000 }
];

async function fetchWithRetry(url, minBytes) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    try {
      const res = await fetch(url, {
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'User-Agent': 'ViceLeonida-GTA5-Upgrade/1.0' }
      });
      clearTimeout(timer);
      if (!res.ok) {
        if (attempt === 3) return { ok: false, status: res.status };
        continue;
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length >= minBytes) {
        return { ok: true, buf };
      }
      if (attempt === 3) return { ok: false, status: `too-small:${buf.length}` };
    } catch (err) {
      clearTimeout(timer);
      if (attempt === 3) return { ok: false, status: String(err.message || err) };
    }
  }
  return { ok: false, status: 'unknown' };
}

async function main() {
  const queue = [...manifest];
  let okCount = 0;
  let skippedCount = 0;
  const failures = [];

  async function worker() {
    while (queue.length > 0) {
      const item = queue.shift();
      const destPath = path.join(publicDir, item.dest);
      fs.mkdirSync(path.dirname(destPath), { recursive: true });

      if (!item.overwrite && fs.existsSync(destPath) && fs.statSync(destPath).size >= item.minBytes) {
        skippedCount++;
        continue;
      }

      const res = await fetchWithRetry(item.url, item.minBytes);
      if (res.ok) {
        fs.writeFileSync(destPath, res.buf);
        okCount++;
        console.log(`[ok] ${item.dest} (${(res.buf.length / 1024).toFixed(0)} KB)`);
      } else {
        failures.push({ dest: item.dest, status: res.status, url: item.url });
        console.error(`[FAIL] ${item.dest} (${res.status})`);
      }
    }
  }

  const concurrency = 6;
  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  console.log(`\nDone! Downloaded=${okCount}, Skipped=${skippedCount}, Failed=${failures.length}, Total=${manifest.length}`);
  if (failures.length > 0) {
    console.error('Failures:', JSON.stringify(failures, null, 2));
    process.exit(1);
  }
}

main();
