import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyDirectory(src, dest) {
  if (!fs.existsSync(src)) return;
  ensureDir(dest);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDirectory(srcPath, destPath);
    else fs.copyFileSync(srcPath, destPath);
  }
}

const directDownloads = [
  {
    dest: path.join(publicDir, 'models', 'ferrari.glb'),
    urls: [
      'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/ferrari.glb',
      'https://raw.githubusercontent.com/mrdoob/three.js/master/examples/models/gltf/ferrari.glb'
    ],
    minBytes: 10_000
  },
  {
    dest: path.join(publicDir, 'models', 'CarConcept.glb'),
    urls: [
      'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CarConcept/glTF-Binary/CarConcept.glb'
    ],
    minBytes: 10_000
  },
  {
    dest: path.join(publicDir, 'models', 'CesiumMilkTruck.glb'),
    urls: [
      'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CesiumMilkTruck/glTF-Binary/CesiumMilkTruck.glb'
    ],
    minBytes: 10_000
  },
  {
    dest: path.join(publicDir, 'models', 'Soldier.glb'),
    urls: [
      'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Soldier.glb',
      'https://raw.githubusercontent.com/mrdoob/three.js/master/examples/models/gltf/Soldier.glb'
    ],
    minBytes: 10_000
  },
  {
    dest: path.join(publicDir, 'models', 'Xbot.glb'),
    urls: [
      'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Xbot.glb',
      'https://raw.githubusercontent.com/mrdoob/three.js/master/examples/models/gltf/Xbot.glb'
    ],
    minBytes: 10_000
  },
  {
    dest: path.join(publicDir, 'models', 'RobotExpressive.glb'),
    urls: [
      'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/RobotExpressive/RobotExpressive.glb',
      'https://raw.githubusercontent.com/mrdoob/three.js/master/examples/models/gltf/RobotExpressive/RobotExpressive.glb'
    ],
    minBytes: 10_000
  },
  {
    dest: path.join(publicDir, 'models', 'LittlestTokyo.glb'),
    urls: [
      'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/LittlestTokyo.glb',
      'https://raw.githubusercontent.com/mrdoob/three.js/master/examples/models/gltf/LittlestTokyo.glb'
    ],
    minBytes: 10_000
  },
  {
    dest: path.join(publicDir, 'models', 'Flamingo.glb'),
    urls: [
      'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Flamingo.glb',
      'https://raw.githubusercontent.com/mrdoob/three.js/master/examples/models/gltf/Flamingo.glb'
    ],
    minBytes: 5_000
  },
  {
    dest: path.join(publicDir, 'textures', 'venice_sunset_1k.hdr'),
    urls: [
      'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/equirectangular/venice_sunset_1k.hdr',
      'https://raw.githubusercontent.com/mrdoob/three.js/master/examples/textures/equirectangular/venice_sunset_1k.hdr'
    ],
    minBytes: 10_000
  },
  {
    dest: path.join(publicDir, 'textures', 'waternormals.jpg'),
    urls: [
      'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/waternormals.jpg',
      'https://raw.githubusercontent.com/mrdoob/three.js/master/examples/textures/waternormals.jpg'
    ],
    minBytes: 10_000
  }
];

async function fetchBuffer(url, minBytes = 1000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 35000);
  try {
    const res = await fetch(url, { redirect: 'follow', signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length >= minBytes ? buf : null;
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

async function downloadFile(item) {
  ensureDir(path.dirname(item.dest));
  if (fs.existsSync(item.dest) && fs.statSync(item.dest).size >= item.minBytes) {
    console.log(`[skip] Present: ${path.relative(rootDir, item.dest)} (${(fs.statSync(item.dest).size / 1024).toFixed(1)} KB)`);
    return true;
  }
  for (const url of item.urls) {
    console.log(`[fetch] ${url}`);
    const buf = await fetchBuffer(url, item.minBytes);
    if (buf) {
      fs.writeFileSync(item.dest, buf);
      console.log(`[ok] Saved ${path.relative(rootDir, item.dest)} (${(buf.length / 1024).toFixed(1)} KB)`);
      return true;
    }
  }
  console.error(`[error] Failed ${path.relative(rootDir, item.dest)}`);
  return false;
}

async function listHfTree(repo, subpath = '', recursive = false) {
  const encodedSub = subpath ? '/' + subpath.split('/').map(encodeURIComponent).join('/') : '';
  const url = `https://huggingface.co/api/datasets/${repo}/tree/main${encodedSub}${recursive ? '?recursive=true' : ''}`;
  try {
    const res = await fetch(url, { redirect: 'follow' });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json) ? json : [];
  } catch {
    return [];
  }
}

async function downloadKitFromHf(sources, kitSlugCandidates, destSubdir, wantedFiles, fallbackCount = 6) {
  const destDir = path.join(publicDir, 'models', destSubdir);
  ensureDir(destDir);

  const existingGlbs = fs.readdirSync(destDir).filter((f) => f.endsWith('.glb'));
  const wantedPresent = wantedFiles.filter((w) => existingGlbs.includes(w));
  if (wantedPresent.length >= Math.min(4, wantedFiles.length)) {
    console.log(`[skip] ${destSubdir} already has ${wantedPresent.length}/${wantedFiles.length} wanted GLBs`);
    return true;
  }

  for (const src of sources) {
    const matchedDir =
      src.dirs.find((d) => kitSlugCandidates.some((slug) => path.posix.basename(d).toLowerCase() === slug.toLowerCase())) ||
      src.dirs.find((d) => kitSlugCandidates.some((slug) => path.posix.basename(d).toLowerCase().includes(slug.toLowerCase())));
    if (!matchedDir) continue;

    console.log(`[hf] Inspecting ${src.repo}/${matchedDir} ...`);
    const tree = await listHfTree(src.repo, matchedDir, true);
    const files = tree.filter((e) => e.type === 'file');
    const glbs = files.filter((e) => e.path.toLowerCase().endsWith('.glb'));
    const imgs = files.filter((e) => /\.(png|jpg|jpeg|webp)$/i.test(e.path));

    if (glbs.length === 0) continue;

    // Download any accompanying textures (e.g. colormap.png) into both Textures/ and root
    for (const img of imgs.slice(0, 4)) {
      const base = path.posix.basename(img.path);
      const url = `https://huggingface.co/datasets/${src.repo}/resolve/main/${encodeURI(img.path)}`;
      const buf = await fetchBuffer(url, 200);
      if (buf) {
        ensureDir(path.join(destDir, 'Textures'));
        fs.writeFileSync(path.join(destDir, 'Textures', base), buf);
        fs.writeFileSync(path.join(destDir, base), buf);
        console.log(`[hf-tex] Saved ${destSubdir}/Textures/${base} (${(buf.length / 1024).toFixed(1)} KB)`);
      }
    }

    const byLowerName = new Map(glbs.map((g) => [path.posix.basename(g.path).toLowerCase(), g]));
    const picked = [];

    for (const wanted of wantedFiles) {
      const wLow = wanted.toLowerCase();
      let entry = byLowerName.get(wLow);
      if (!entry) {
        const stem = wLow.replace(/\.glb$/, '').replace(/[-_]/g, '');
        entry = glbs.find((g) => path.posix.basename(g.path).toLowerCase().replace(/\.glb$/, '').replace(/[-_]/g, '') === stem);
      }
      if (!entry) {
        const stem = wLow.replace(/\.glb$/, '');
        entry = glbs.find((g) => path.posix.basename(g.path).toLowerCase().includes(stem));
      }
      if (entry) {
        picked.push({ saveAs: wanted, entry });
      }
    }

    // If few exact matches, also grab first N diverse GLBs in the kit
    if (picked.length < Math.min(3, fallbackCount)) {
      for (const g of glbs) {
        const base = path.posix.basename(g.path);
        if (!picked.some((p) => p.entry.path === g.path)) {
          picked.push({ saveAs: base, entry: g });
        }
        if (picked.length >= fallbackCount) break;
      }
    }

    let okCount = 0;
    for (const item of picked) {
      const destPath = path.join(destDir, item.saveAs);
      if (fs.existsSync(destPath) && fs.statSync(destPath).size > 500) {
        okCount++;
        continue;
      }
      const url = `https://huggingface.co/datasets/${src.repo}/resolve/main/${encodeURI(item.entry.path)}`;
      const buf = await fetchBuffer(url, 500);
      if (buf) {
        fs.writeFileSync(destPath, buf);
        okCount++;
      }
    }

    console.log(`[ok] Downloaded ${okCount}/${picked.length} GLBs into public/models/${destSubdir}/ from ${src.repo}/${matchedDir}`);
    if (okCount > 0) return true;
  }

  console.warn(`[warn] Could not populate ${destSubdir} from HF repos`);
  return false;
}

async function main() {
  const threeLibs = path.join(rootDir, 'node_modules', 'three', 'examples', 'jsm', 'libs');
  copyDirectory(path.join(threeLibs, 'draco', 'gltf'), path.join(publicDir, 'draco'));
  copyDirectory(path.join(threeLibs, 'basis'), path.join(publicDir, 'basis'));

  for (const item of directDownloads) {
    await downloadFile(item);
  }

  // Discover kit directories on Hugging Face CC0 datasets
  const realmTop = await listHfTree('XXIautomate/realm-cc0-library');
  const realmDirs = realmTop.filter((e) => e.type === 'directory').map((e) => e.path);
  console.log(`[hf] XXIautomate/realm-cc0-library dirs (${realmDirs.length}): ${realmDirs.slice(0, 20).join(', ')}`);

  const codepawlTop = await listHfTree('codepawl/kenney-glb');
  let codepawlDirs = codepawlTop.filter((e) => e.type === 'directory').map((e) => e.path);
  if (codepawlDirs.includes('engine')) {
    const eng = await listHfTree('codepawl/kenney-glb', 'engine');
    codepawlDirs = [...eng.filter((e) => e.type === 'directory').map((e) => e.path), ...codepawlDirs];
  } else if (codepawlDirs.includes('objects')) {
    const obj = await listHfTree('codepawl/kenney-glb', 'objects');
    codepawlDirs = [...obj.filter((e) => e.type === 'directory').map((e) => e.path), ...codepawlDirs];
  }
  console.log(`[hf] codepawl/kenney-glb dirs (${codepawlDirs.length}): ${codepawlDirs.slice(0, 20).join(', ')}`);

  const sources = [
    { repo: 'XXIautomate/realm-cc0-library', dirs: realmDirs },
    { repo: 'codepawl/kenney-glb', dirs: codepawlDirs }
  ];

  const kits = [
    {
      slugs: ['city-kit-roads'],
      destSubdir: 'roads',
      wanted: [
        'road-straight.glb',
        'road-crossroad.glb',
        'road-intersection.glb',
        'road-bend.glb',
        'light-curved.glb',
        'light-square.glb',
        'sign-highway.glb',
        'construction-barrier.glb'
      ]
    },
    {
      slugs: ['city-kit-commercial'],
      destSubdir: 'buildings',
      wanted: [
        'building-skyscraper-a.glb',
        'building-skyscraper-b.glb',
        'building-skyscraper-c.glb',
        'building-skyscraper-d.glb',
        'building-skyscraper-e.glb',
        'building-a.glb',
        'building-b.glb',
        'building-c.glb',
        'building-d.glb',
        'building-f.glb',
        'building-g.glb',
        'building-h.glb',
        'detail-parasol-a.glb'
      ]
    },
    {
      slugs: ['city-kit-suburban', 'city-kit-industrial'],
      destSubdir: 'suburban',
      wanted: [
        'building-type-a.glb',
        'building-type-b.glb',
        'building-type-c.glb',
        'building-type-d.glb',
        'tree-large.glb',
        'tree-small.glb'
      ]
    },
    {
      slugs: ['car-kit'],
      destSubdir: 'cars',
      wanted: [
        'police.glb',
        'taxi.glb',
        'suv-luxury.glb',
        'suv.glb',
        'sedan-sports.glb',
        'sedan.glb',
        'hatchback-sports.glb',
        'race.glb',
        'ambulance.glb',
        'firetruck.glb',
        'van.glb',
        'truck.glb',
        'delivery.glb'
      ]
    },
    {
      slugs: ['pirate-kit', 'nature-kit'],
      destSubdir: 'island',
      wanted: [
        'palm-detailed-bend.glb',
        'palm-detailed-straight.glb',
        'ship-large.glb',
        'boat-row-large.glb',
        'tower-watch.glb'
      ]
    }
  ];

  let okKits = 0;
  for (const k of kits) {
    const ok = await downloadKitFromHf(sources, k.slugs, k.destSubdir, k.wanted);
    if (ok) okKits++;
  }

  console.log(`Completed Hugging Face open-source GLB downloads (${okKits}/${kits.length} kits).`);
  if (okKits === 0) process.exit(1);
}

main();
