import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

async function fetchBuffer(url, minBytes = 1000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 35000);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'ViceLeonida-WebGame/1.0' }
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length >= minBytes ? buf : null;
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'ViceLeonida-WebGame/1.0' }
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

async function downloadPolyHavenPbr(candidates, prefix) {
  const destDir = path.join(publicDir, 'textures', 'pbr');
  ensureDir(destDir);
  const diffDest = path.join(destDir, `${prefix}_diff.jpg`);
  const norDest = path.join(destDir, `${prefix}_nor.jpg`);
  const roughDest = path.join(destDir, `${prefix}_rough.jpg`);

  if (fs.existsSync(diffDest) && fs.existsSync(norDest) && fs.existsSync(roughDest)) {
    console.log(`[skip] PolyHaven PBR ${prefix} already present`);
    return true;
  }

  for (const slug of candidates) {
    console.log(`[polyhaven] Checking ${slug}...`);
    const meta = await fetchJson(`https://api.polyhaven.com/files/${slug}`);
    const diffUrl =
      meta?.Diffuse?.['1k']?.jpg?.url ||
      `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${slug}/${slug}_diff_1k.jpg`;
    const norUrl =
      meta?.nor_gl?.['1k']?.jpg?.url ||
      `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${slug}/${slug}_nor_gl_1k.jpg`;
    const roughUrl =
      meta?.Rough?.['1k']?.jpg?.url ||
      `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${slug}/${slug}_rough_1k.jpg`;

    const [dBuf, nBuf, rBuf] = await Promise.all([
      fetchBuffer(diffUrl, 8000),
      fetchBuffer(norUrl, 8000),
      fetchBuffer(roughUrl, 5000)
    ]);

    if (dBuf && nBuf) {
      fs.writeFileSync(diffDest, dBuf);
      fs.writeFileSync(norDest, nBuf);
      if (rBuf) fs.writeFileSync(roughDest, rBuf);
      console.log(
        `[ok] PolyHaven ${prefix} (${slug}): diff=${(dBuf.length / 1024).toFixed(0)}KB, nor=${(nBuf.length / 1024).toFixed(0)}KB, rough=${rBuf ? (rBuf.length / 1024).toFixed(0) + 'KB' : 'none'}`
      );
      return true;
    }
  }
  console.warn(`[warn] Could not download PolyHaven PBR for ${prefix}`);
  return false;
}

async function downloadAetherRealisticAssets() {
  const bldDir = path.join(publicDir, 'models', 'real_buildings');
  const streetDir = path.join(publicDir, 'models', 'real_street');
  ensureDir(bldDir);
  ensureDir(streetDir);

  if (
    fs.readdirSync(bldDir).filter((f) => f.endsWith('.glb')).length >= 6 &&
    fs.readdirSync(streetDir).filter((f) => f.endsWith('.glb')).length >= 3
  ) {
    console.log('[skip] StarAtNyte1/aether-assets buildings & street props already present');
    return true;
  }

  console.log('[hf] Fetching StarAtNyte1/aether-assets index...');
  const index =
    (await fetchJson('https://huggingface.co/datasets/StarAtNyte1/aether-assets/resolve/main/index.json')) ||
    (await fetchJson('https://huggingface.co/datasets/StarAtNyte1/aether-assets/resolve/main/index.min.json'));

  if (!index) {
    console.warn('[warn] Could not fetch aether-assets index');
    return false;
  }

  const rows = Array.isArray(index) ? index : Array.isArray(index.rows) ? index.rows : Array.isArray(index.assets) ? index.assets : [];
  console.log(`[hf] aether-assets rows=${rows.length}, sample keys=${rows[0] ? Object.keys(rows[0]).join(',') : 'none'}`);

  const getPathAndSize = (row) => {
    const f = row.files || {};
    const pick = f.lite || f.main || f.lod1 || f.glb || null;
    if (pick && typeof pick === 'object' && pick.path) {
      return { relPath: pick.path, bytes: pick.bytes || pick.size || 0 };
    }
    const str = row.path || row.glb || row.file || (typeof pick === 'string' ? pick : null);
    return str ? { relPath: str, bytes: row.bytes || row.size || 0 } : null;
  };

  // Pick 8 diverse realistic urban buildings (< 1.8 MB)
  const bldRows = rows.filter((r) => {
    const cat = String(r.category || r.cat || '').toLowerCase();
    const txt = `${r.id || ''} ${r.name || ''} ${(r.tags || []).join(' ')}`.toLowerCase();
    if (cat !== 'building') return false;
    // Skip tiny sheds/fences/props; favor actual multi-story buildings, offices, shops, apartments
    if (/fence|wall|door|window|bench|sign|lamp|post|cone|trash|bin|hydrant|mailbox/i.test(txt)) return false;
    const info = getPathAndSize(r);
    return info && info.relPath.endsWith('.glb') && (info.bytes === 0 || info.bytes <= 2_200_000);
  });

  console.log(`[hf] Filtered realistic building candidates: ${bldRows.length}`);
  let bSaved = 0;
  for (let i = 0; i < bldRows.length && bSaved < 8; i++) {
    const info = getPathAndSize(bldRows[i]);
    if (!info) continue;
    const url = `https://huggingface.co/datasets/StarAtNyte1/aether-assets/resolve/main/${encodeURI(info.relPath)}`;
    const buf = await fetchBuffer(url, 3000);
    if (buf) {
      const dest = path.join(bldDir, `real_bld_${bSaved}.glb`);
      fs.writeFileSync(dest, buf);
      console.log(`[ok] real_bld_${bSaved}.glb <- ${info.relPath} (${(buf.length / 1024).toFixed(0)} KB)`);
      bSaved++;
    }
  }

  // Pick 5 realistic street furniture models (streetlamp, bus shelter, hydrant, bench, barrier/traffic)
  const streetRows = rows.filter((r) => {
    const cat = String(r.category || r.cat || '').toLowerCase();
    const txt = `${r.id || ''} ${r.name || ''} ${(r.tags || []).join(' ')}`.toLowerCase();
    if (cat !== 'street') return false;
    const info = getPathAndSize(r);
    return (
      info &&
      info.relPath.endsWith('.glb') &&
      (info.bytes === 0 || info.bytes <= 1_200_000) &&
      /lamp|light|signal|traffic|hydrant|bench|bus|shelter|trash|sign|bollard|mailbox/i.test(txt)
    );
  });

  console.log(`[hf] Filtered realistic street prop candidates: ${streetRows.length}`);
  const pickedStreetNames = new Set();
  let sSaved = 0;
  for (let i = 0; i < streetRows.length && sSaved < 6; i++) {
    const row = streetRows[i];
    const info = getPathAndSize(row);
    if (!info) continue;
    const tagKey = (row.name || row.id || info.relPath).toLowerCase().split(/[_-]/)[0];
    if (pickedStreetNames.has(tagKey) && streetRows.length > 10) continue;
    const url = `https://huggingface.co/datasets/StarAtNyte1/aether-assets/resolve/main/${encodeURI(info.relPath)}`;
    const buf = await fetchBuffer(url, 2000);
    if (buf) {
      const dest = path.join(streetDir, `street_${sSaved}.glb`);
      fs.writeFileSync(dest, buf);
      pickedStreetNames.add(tagKey);
      console.log(`[ok] street_${sSaved}.glb <- ${info.relPath} (${(buf.length / 1024).toFixed(0)} KB)`);
      sSaved++;
    }
  }

  return bSaved > 0;
}

async function downloadRealisticObjaverseCars() {
  const destDir = path.join(publicDir, 'models', 'real_cars');
  ensureDir(destDir);
  if (fs.readdirSync(destDir).filter((f) => f.endsWith('.glb')).length >= 5) {
    console.log('[skip] Realistic Objaverse cars already present');
    return true;
  }

  console.log('[hf] Listing harpreetsahota/grand-theft-gpu-assets/vehicles-objaverse...');
  const tree = await fetchJson(
    'https://huggingface.co/api/datasets/harpreetsahota/grand-theft-gpu-assets/tree/main/vehicles-objaverse?recursive=true'
  );
  if (!Array.isArray(tree)) {
    console.warn('[warn] Could not list vehicles-objaverse');
    return false;
  }

  const glbs = tree.filter((e) => e.type === 'file' && e.path.toLowerCase().endsWith('.glb') && (e.size || 0) <= 3_500_000);
  console.log(`[hf] Found ${glbs.length} realistic vehicles: ${glbs.map((g) => path.posix.basename(g.path)).join(', ')}`);

  let saved = 0;
  for (const g of glbs.slice(0, 10)) {
    const base = path.posix.basename(g.path);
    const dest = path.join(destDir, base);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 2000) {
      saved++;
      continue;
    }
    const url = `https://huggingface.co/datasets/harpreetsahota/grand-theft-gpu-assets/resolve/main/${encodeURI(g.path)}`;
    const buf = await fetchBuffer(url, 3000);
    if (buf) {
      fs.writeFileSync(dest, buf);
      console.log(`[ok] real_cars/${base} (${(buf.length / 1024).toFixed(0)} KB)`);
      saved++;
    }
  }
  return saved > 0;
}

async function main() {
  await downloadPolyHavenPbr(['asphalt_02', 'asphalt_04', 'worn_road_surface'], 'asphalt');
  await downloadPolyHavenPbr(['pavement_02', 'concrete_pavers', 'concrete_floor_worn_001'], 'pavement');
  await downloadPolyHavenPbr(['concrete_layers_02', 'plaster_grey_04', 'concrete_wall_008'], 'concrete');

  await downloadAetherRealisticAssets();
  await downloadRealisticObjaverseCars();

  console.log('Realistic PBR texture & model downloads finished!');
}

main();
