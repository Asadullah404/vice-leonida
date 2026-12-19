import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AssetManager } from '../assets/AssetManager';
import {
  BuildingCollider,
  InstancedModelTemplate,
  IntersectionLightState,
  LaneSegment,
  RampCollider,
  TimeOfDayPreset
} from '../types';

export const ROAD_COORDS = [-270, -180, -90, 0, 90, 180] as const;
export const ROAD_WIDTH = 18;
export const HALF_ROAD = ROAD_WIDTH * 0.5; // 9.0m
export const SIDEWALK_HEIGHT = 0.15;
export const LANE_OFFSET = 3.8;
export const WATER_LEVEL = -0.45;
export const PIER_DECK_Y = 0.48;
export const VICE_CUSTOMS_POS = new THREE.Vector3(-45, SIDEWALK_HEIGHT, 32);

interface PierBoatBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const PIER_BOAT_COLLIDERS: PierBoatBox[] = [
  // East Ocean Beach Marina Pier (walkway + T-head)
  { minX: 204, maxX: 254.2, minZ: 17.8, maxZ: 26.2 },
  { minX: 245.8, maxX: 254.2, minZ: 3.8, maxZ: 40.2 },
  // South Vice Marina Port Pier (walkway + T-head)
  { minX: -49.2, maxX: -40.8, minZ: 204, maxZ: 254.2 },
  { minX: -63.2, maxX: -26.8, minZ: 245.8, maxZ: 254.2 }
];

export function getPierDeckHeight(x: number, z: number): number | null {
  // 1. East Ocean Beach Marina Pier (z = 22, x = 200..254)
  if (z >= 18 && z <= 26 && x >= 200 && x <= 254) {
    if (x < 208) return ((x - 200) / 8) * PIER_DECK_Y;
    return PIER_DECK_Y;
  }
  if (x >= 246 && x <= 254 && z >= 4 && z <= 40) {
    return PIER_DECK_Y;
  }
  // 2. South Vice Marina Port Pier (x = -45, z = 200..254)
  if (x >= -49 && x <= -41 && z >= 200 && z <= 254) {
    if (z < 208) return ((z - 200) / 8) * PIER_DECK_Y;
    return PIER_DECK_Y;
  }
  if (z >= 246 && z <= 254 && x >= -63 && x <= -27) {
    return PIER_DECK_Y;
  }
  return null;
}

function smoothstepJS(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function evaluateOceanWaveOffset(x: number, z: number, time: number): number {
  const sdf = getIslandSDF(x, z);
  const damp = 0.14 + 0.86 * smoothstepJS(8, 34, sdf);
  const w1 = Math.sin(x * 0.055 + z * 0.025 + time * 1.35) * 0.19;
  const w2 = Math.sin(-x * 0.038 + z * 0.068 + time * 1.08) * 0.14;
  const w3 = Math.cos(x * 0.11 - z * 0.085 + time * 1.95) * 0.075;
  const w4 = Math.sin(x * 0.165 + z * 0.145 - time * 2.35) * 0.042;
  return (w1 + w2 + w3 + w4) * damp;
}

// 360-Degree Rounded-Rectangle Island geometry centered on the 6x6 road grid (-45, -45)
const ISLAND_CENTER_X = -45;
const ISLAND_CENTER_Z = -45;
const ISLAND_INNER_HALF = 212;
const ISLAND_CORNER_R = 38;

export function getIslandSDF(x: number, z: number): number {
  const dx = Math.max(Math.abs(x - ISLAND_CENTER_X) - ISLAND_INNER_HALF, 0);
  const dz = Math.max(Math.abs(z - ISLAND_CENTER_Z) - ISLAND_INNER_HALF, 0);
  return Math.hypot(dx, dz) - ISLAND_CORNER_R;
}

export function getIslandTerrainHeight(x: number, z: number): number {
  const sdf = getIslandSDF(x, z);
  if (sdf <= 0) return 0;
  if (sdf <= 22) {
    const t = sdf / 22;
    return WATER_LEVEL * (t * t * (3 - 2 * t));
  }
  const seaT = Math.min(1, (sdf - 22) / 36);
  return WATER_LEVEL - seaT * 5.55;
}

/**
 * Exact elevation of the city surface:
 * - On ALL asphalt roads & intersections: EXACTLY 0.000m (zero sinking!)
 * - Across the 0.35m granite curb bevel: smooth 0.000m -> +0.150m transition
 * - On ALL city block concrete paver sidewalks: EXACTLY +0.150m
 * - Outside the urban grid: smooth 360° golden sandy beaches sloping down into the ocean!
 */
export function getUrbanSurfaceHeight(x: number, z: number): number {
  const baseH = getIslandTerrainHeight(x, z);
  if (baseH < 0) return baseH;

  // Inside the 5x5 grid of 72m x 72m city blocks (-261..171 in X and Z)
  if (x > -261 && x < 171 && z > -261 && z < 171) {
    let minDx = 999;
    let minDz = 999;
    for (let i = 0; i < ROAD_COORDS.length; i++) {
      const dx = Math.abs(x - ROAD_COORDS[i]);
      const dz = Math.abs(z - ROAD_COORDS[i]);
      if (dx < minDx) minDx = dx;
      if (dz < minDz) minDz = dz;
    }
    const edgeDist = Math.min(minDx, minDz);
    if (edgeDist <= HALF_ROAD) return 0; // On road asphalt = EXACT 0.000m!
    if (edgeDist < HALF_ROAD + 0.35) {
      return ((edgeDist - HALF_ROAD) / 0.35) * SIDEWALK_HEIGHT;
    }
    return SIDEWALK_HEIGHT; // On concrete sidewalk = EXACT +0.150m!
  }
  return 0;
}

interface TrafficLightBulbMats {
  nsRed: THREE.MeshStandardMaterial;
  nsYellow: THREE.MeshStandardMaterial;
  nsGreen: THREE.MeshStandardMaterial;
  ewRed: THREE.MeshStandardMaterial;
  ewYellow: THREE.MeshStandardMaterial;
  ewGreen: THREE.MeshStandardMaterial;
}

interface CloudPuffData {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  speedX: number;
  speedZ: number;
}

interface FlyingFlamingo {
  obj: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  angle: number;
  radius: number;
  height: number;
  speed: number;
}

export class CityBuilder {
  public readonly worldGroup = new THREE.Group();
  public readonly buildings: BuildingCollider[] = [];
  public readonly ramps: RampCollider[] = [];
  public readonly laneSegments: LaneSegment[] = [];
  public readonly intersectionLights = new Map<string, IntersectionLightState>();

  private lightBulbMats!: TrafficLightBulbMats;
  private lightCycleTimer = 0;

  private sky!: Sky;
  private cloudTexture!: THREE.DataTexture;
  private cloudDomeMesh!: THREE.Mesh;
  private cloudDomeUniforms!: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uLitColor: { value: THREE.Color };
    uShadowColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uCloudTex: { value: THREE.DataTexture };
    uCoverage: { value: number };
  };
  private cloudPuffInst: THREE.InstancedMesh | null = null;
  private cloudPuffData: CloudPuffData[] = [];
  private cloudPuffUniforms!: {
    uAtlas: { value: THREE.DataTexture };
    uLitColor: { value: THREE.Color };
    uShadowColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uOpacity: { value: number };
  };
  private cloudPuffDummy = new THREE.Object3D();

  private oceanTime = 0;
  private oceanUniforms!: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uShallowColor: { value: THREE.Color };
    uDeepColor: { value: THREE.Color };
    uSkyHorizonColor: { value: THREE.Color };
    uSkyZenithColor: { value: THREE.Color };
    uCloudLitColor: { value: THREE.Color };
    uCloudShadowColor: { value: THREE.Color };
    uCityGlowColor: { value: THREE.Color };
    uCityGlowStrength: { value: number };
    uNormalMap: { value: THREE.Texture };
    uCloudTex: { value: THREE.DataTexture };
  };
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private neonMaterials: THREE.MeshStandardMaterial[] = [];
  private nightWindowMaterials: THREE.MeshStandardMaterial[] = [];
  private streetLightPoolMat: THREE.MeshBasicMaterial | null = null;

  private flamingos: FlyingFlamingo[] = [];
  private tokyoMixer: THREE.AnimationMixer | null = null;
  private littlestTokyoModel: THREE.Group | null = null;
  private littlestTokyoPos = new THREE.Vector3(135, 0, -45);
  private collisionChecked = new Set<BuildingCollider>();
  private raycastChecked = new Set<BuildingCollider>();

  public timeOfDay: TimeOfDayPreset = 'sunset';
  private sunPosition = new THREE.Vector3();

  private spatialGrid = new Map<string, BuildingCollider[]>();
  private readonly cellSize = 45;

  public readonly buildingFootprints: {
    x: number;
    z: number;
    w: number;
    d: number;
    color: string;
  }[] = [];

  public build(scene: THREE.Scene, assets: AssetManager): void {
    scene.add(this.worldGroup);
    this.setupSkyAndLighting(scene);
    this.buildIslandTerrainAndSinglePassOcean(assets);
    this.buildRealisticPbrRoadsAndCurbs(assets);
    this.buildInstancedTrafficLights(assets);
    this.buildExtremeRealisticCitySkyline(assets);
    this.buildViceCustomsGarage(assets);
    this.buildStuntRamps();
    this.buildMarinaPiers(assets);
    this.buildStreetFurniturePalmsBoatsAndWildlife(assets);
    this.applyTimeOfDay('sunset');
  }

  private setupSkyAndLighting(scene: THREE.Scene): void {
    this.sky = new Sky();
    this.sky.scale.setScalar(2600);
    scene.add(this.sky);

    // 2-Tier Photorealistic Textured Cloudscape (Atmospheric Cloud Dome + 3D Parallax Cumulus Deck)
    this.cloudTexture = this.createSeamlessCloudTexture(512);
    this.setupTexturedClouds(scene);

    this.hemiLight = new THREE.HemisphereLight(0xffb899, 0x262945, 0.92);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffae70, 2.55);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    const d = 70;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.02;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);
  }

  private tileHash(ix: number, iy: number, period: number, seed: number): number {
    const wx = ((ix % period) + period) % period;
    const wy = ((iy % period) + period) % period;
    const h = Math.sin(wx * 127.1 + wy * 311.7 + seed * 74.7) * 43758.5453123;
    return h - Math.floor(h);
  }

  private tileValueNoise(u: number, v: number, freq: number, seed: number): number {
    const x = u * freq;
    const y = v * freq;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const n00 = this.tileHash(ix, iy, freq, seed);
    const n10 = this.tileHash(ix + 1, iy, freq, seed);
    const n01 = this.tileHash(ix, iy + 1, freq, seed);
    const n11 = this.tileHash(ix + 1, iy + 1, freq, seed);
    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  }

  private tileFbm(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    let freq = baseFreq;
    for (let o = 0; o < octaves; o++) {
      sum += this.tileValueNoise(u, v, freq, seed + o * 19) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  }

  private tileInvertedWorley(u: number, v: number, freq: number, seed: number): number {
    const x = u * freq;
    const y = v * freq;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let minD = 9.0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = ix + dx;
        const cy = iy + dy;
        const px = cx + this.tileHash(cx, cy, freq, seed);
        const py = cy + this.tileHash(cx, cy, freq, seed + 53);
        const d = (px - x) * (px - x) + (py - y) * (py - y);
        if (d < minD) minD = d;
      }
    }
    return Math.max(0, 1 - Math.sqrt(minD));
  }

  /**
   * Generates a 512x512 seamless multi-channel volumetric cloud texture:
   * R = Billowy Perlin-Worley Cumulus, G = Mid-altitude Stratocumulus,
   * B = Stretched High Cirrus Wisps, A = Fine Edge Erosion Detail.
   */
  private createSeamlessCloudTexture(size: number): THREE.DataTexture {
    const data = new Uint8Array(size * size * 4);
    for (let py = 0; py < size; py++) {
      const v = py / size;
      for (let px = 0; px < size; px++) {
        const u = px / size;
        // Domain warp for organic billowing cumulus silhouettes
        const wu = u + (this.tileFbm(u, v, 4, 2, 11) - 0.5) * 0.14;
        const wv = v + (this.tileFbm(u, v, 4, 2, 29) - 0.5) * 0.14;

        const perlinMacro = this.tileFbm(wu, wv, 4, 4, 3);
        const worleyBillow = this.tileInvertedWorley(wu, wv, 6, 41) * 0.65 + this.tileInvertedWorley(u, v, 12, 71) * 0.35;
        const cumulus = THREE.MathUtils.clamp(perlinMacro * 0.68 + worleyBillow * 0.42 - 0.06, 0, 1);

        const strato = this.tileFbm(u + 0.31, v + 0.17, 6, 4, 97);
        const cirrus = this.tileFbm(u * 1.0, (v * 3.0) % 1.0, 4, 4, 131);
        const detail = this.tileFbm(u, v, 16, 3, 173);

        const idx = (py * size + px) * 4;
        data[idx] = Math.round(cumulus * 255);
        data[idx + 1] = Math.round(strato * 255);
        data[idx + 2] = Math.round(cirrus * 255);
        data[idx + 3] = Math.round(detail * 255);
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * Generates a 512x512 2x2 atlas of 4 richly textured billowy 3D cumulus cloud sprites
   * (RGB = volumetric top-lit shading relief, A = feathery Worley-FBM alpha).
   */
  private createCumulusPuffAtlas(size: number): THREE.DataTexture {
    const data = new Uint8Array(size * size * 4);
    const half = size / 2;
    const lobeConfigs: [number, number, number, number][][] = [
      [[-0.36, -0.08, 0.34, 0.24], [-0.08, 0.12, 0.42, 0.34], [0.24, 0.04, 0.36, 0.28], [0.42, -0.1, 0.26, 0.2], [0.04, -0.14, 0.48, 0.22]],
      [[-0.4, -0.06, 0.32, 0.22], [-0.14, 0.1, 0.36, 0.32], [0.16, 0.16, 0.4, 0.34], [0.42, -0.04, 0.3, 0.22], [0.0, -0.14, 0.52, 0.22]],
      [[-0.3, 0.0, 0.38, 0.28], [0.02, 0.16, 0.44, 0.36], [0.34, -0.02, 0.34, 0.26], [-0.02, -0.12, 0.5, 0.22]],
      [[-0.42, -0.08, 0.28, 0.22], [-0.18, 0.06, 0.38, 0.3], [0.1, 0.08, 0.4, 0.32], [0.36, 0.0, 0.32, 0.25], [0.02, -0.14, 0.5, 0.2]]
    ];

    for (let tileY = 0; tileY < 2; tileY++) {
      for (let tileX = 0; tileX < 2; tileX++) {
        const tileIdx = tileY * 2 + tileX;
        const lobes = lobeConfigs[tileIdx];
        const seed = 211 + tileIdx * 37;
        for (let ly = 0; ly < half; ly++) {
          const ny = 1 - (ly / (half - 1)) * 2; // +1 top, -1 bottom
          for (let lx = 0; lx < half; lx++) {
            const nx = (lx / (half - 1)) * 2 - 1;
            let shape = 0;
            for (const [cx, cy, rx, ry] of lobes) {
              const dx = (nx - cx) / rx;
              const dy = (ny - cy) / ry;
              const d = Math.hypot(dx, dy);
              shape = Math.max(shape, Math.max(0, 1 - d));
            }
            // Flatten cumulus cloud base slightly & erode edges with multi-octave FBM
            const flatBase = smoothstepJS(-0.42, -0.1, ny);
            const n = this.tileFbm((lx / half) * 0.95, (ly / half) * 0.95, 5, 4, seed);
            const w = this.tileInvertedWorley((lx / half) * 0.95, (ly / half) * 0.95, 7, seed + 13);
            const density = shape * flatBase * (0.62 + 0.58 * n + 0.25 * w) - 0.16;
            const alpha = smoothstepJS(0.02, 0.42, density);

            // Top-lit volumetric shading relief + crisp cauliflower puff highlights
            const heightLight = smoothstepJS(-0.35, 0.52, ny);
            const relief = THREE.MathUtils.clamp(0.32 + heightLight * 0.52 + (w - 0.35) * 0.28 + (n - 0.45) * 0.22, 0.15, 1.0);
            const px = tileX * half + lx;
            const py = tileY * half + ly;
            const idx = (py * size + px) * 4;
            const shadeByte = Math.round(relief * 255);
            data[idx] = shadeByte;
            data[idx + 1] = shadeByte;
            data[idx + 2] = shadeByte;
            data[idx + 3] = Math.round(alpha * 255);
          }
        }
      }
    }

    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  }

  private setupTexturedClouds(scene: THREE.Scene): void {
    // Tier 1: Atmospheric Curved Textured Cloud Dome (1 draw call)
    this.cloudDomeUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.4, 0.2, -0.8).normalize() },
      uSunColor: { value: new THREE.Color(0xffa05c) },
      uLitColor: { value: new THREE.Color(0xffb584) },
      uShadowColor: { value: new THREE.Color(0x3a2654) },
      uHorizonColor: { value: new THREE.Color(0xff7d68) },
      uCloudTex: { value: this.cloudTexture },
      uCoverage: { value: 0.5 }
    };

    const domeGeo = new THREE.SphereGeometry(1220, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const domeMat = new THREE.ShaderMaterial({
      uniforms: this.cloudDomeUniforms,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vLocalDir;
        void main() {
          vLocalDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uLitColor;
        uniform vec3 uShadowColor;
        uniform vec3 uHorizonColor;
        uniform sampler2D uCloudTex;
        uniform float uCoverage;
        varying vec3 vLocalDir;

        float sampleCloudField(vec2 p) {
          vec2 wind1 = vec2(uTime * 0.0022, uTime * 0.0011);
          vec2 wind2 = vec2(-uTime * 0.0014, uTime * 0.0018);
          vec4 c1 = texture2D(uCloudTex, p * 0.22 + wind1);
          vec4 c2 = texture2D(uCloudTex, p * 0.56 + wind2);
          float base = c1.r * 0.72 + c2.g * 0.38;
          float erosion = (c2.a - 0.45) * 0.32;
          return clamp(base + erosion - (1.0 - uCoverage) * 0.68, 0.0, 1.0);
        }

        void main() {
          vec3 dir = normalize(vLocalDir);
          if (dir.y < 0.01) discard;

          // Curved atmospheric cloud projection so clouds layer naturally toward the horizon
          vec2 skyUv = dir.xz / (dir.y + 0.145);

          float d = sampleCloudField(skyUv);
          float cumulusAlpha = smoothstep(0.04, 0.42, d);

          // High-altitude wispy cirrus streaks
          vec2 cirrusUv = skyUv * 0.15 + vec2(uTime * 0.0032, -uTime * 0.0008);
          float cirrusTex = texture2D(uCloudTex, cirrusUv).b;
          float cirrusAlpha = smoothstep(0.56, 0.88, cirrusTex) * 0.34 * smoothstep(0.08, 0.32, dir.y);

          float totalAlpha = clamp(cumulusAlpha + cirrusAlpha * (1.0 - cumulusAlpha), 0.0, 1.0);
          if (totalAlpha < 0.005) discard;

          // Directional texture-space sun self-shadowing (2 taps toward sun)
          vec2 sunStep = normalize(uSunDir.xz + vec2(0.0001)) * 0.09;
          float dSun1 = sampleCloudField(skyUv + sunStep);
          float dSun2 = sampleCloudField(skyUv + sunStep * 2.2);
          float selfShadow = clamp(1.0 - (dSun1 * 0.7 + dSun2 * 0.55) * 1.15, 0.08, 1.0);

          // Brighter cloud tops, deeper volumetric bellies
          float thickness = smoothstep(0.05, 0.65, d);
          float litFactor = clamp(selfShadow * 0.78 + (1.0 - thickness) * 0.32, 0.0, 1.0);
          vec3 cloudCol = mix(uShadowColor, uLitColor, litFactor);

          // Henyey-Greenstein / Mie silver lining along thin edges near the sun
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float silverLining = pow(sunDot, 7.5) * (1.0 - thickness * 0.68) * 1.15;
          float warmRim = pow(sunDot, 2.5) * 0.28;
          cloudCol += uSunColor * (silverLining + warmRim);

          // Cirrus tint slightly brighter and cleaner
          cloudCol = mix(cloudCol, mix(uLitColor, uSunColor, 0.28), cirrusAlpha * (1.0 - cumulusAlpha));

          // Atmospheric perspective blending seamlessly into the horizon
          float horizonFade = smoothstep(0.015, 0.20, dir.y);
          cloudCol = mix(uHorizonColor, cloudCol, smoothstep(0.02, 0.26, dir.y));
          gl_FragColor = vec4(cloudCol, totalAlpha * horizonFade * 0.94);
        }
      `
    });
    this.cloudDomeMesh = new THREE.Mesh(domeGeo, domeMat);
    this.cloudDomeMesh.renderOrder = -1;
    this.cloudDomeMesh.frustumCulled = false;
    scene.add(this.cloudDomeMesh);

    // Tier 2: 3D Parallax Drifting Textured Cumulus Cloud Puffs (1 single InstancedMesh draw call!)
    const puffAtlas = this.createCumulusPuffAtlas(512);
    this.cloudPuffUniforms = {
      uAtlas: { value: puffAtlas },
      uLitColor: { value: new THREE.Color(0xffb584) },
      uShadowColor: { value: new THREE.Color(0x3a2654) },
      uSunColor: { value: new THREE.Color(0xffa05c) },
      uOpacity: { value: 0.78 }
    };

    const count = 36;
    const planeGeo = new THREE.PlaneGeometry(1, 1);
    const tileOffsets = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      tileOffsets[i * 2] = (i % 2) * 0.5;
      tileOffsets[i * 2 + 1] = Math.floor((i % 4) / 2) * 0.5;
    }
    planeGeo.setAttribute('aTile', new THREE.InstancedBufferAttribute(tileOffsets, 2));

    const puffMat = new THREE.ShaderMaterial({
      uniforms: this.cloudPuffUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec2 aTile;
        varying vec2 vUv;
        varying float vDistFade;
        void main() {
          vUv = uv * 0.5 + aTile;
          vec3 centerWorld = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float scaleX = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));
          float scaleY = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2]));

          vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 worldPos = centerWorld + camRight * position.x * scaleX + camUp * position.y * scaleY;

          float dist = length(cameraPosition - centerWorld);
          vDistFade = smoothstep(95.0, 210.0, dist) * (1.0 - smoothstep(680.0, 1080.0, dist));
          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uAtlas;
        uniform vec3 uLitColor;
        uniform vec3 uShadowColor;
        uniform vec3 uSunColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying float vDistFade;
        void main() {
          vec4 tex = texture2D(uAtlas, vUv);
          float alpha = tex.a * uOpacity * vDistFade;
          if (alpha < 0.01) discard;
          vec3 col = mix(uShadowColor, uLitColor, tex.r);
          col += uSunColor * smoothstep(0.68, 1.0, tex.r) * 0.22;
          gl_FragColor = vec4(col, alpha);
        }
      `
    });

    const inst = new THREE.InstancedMesh(planeGeo, puffMat, count);
    inst.frustumCulled = false;
    inst.renderOrder = 0;

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + ((i * 1.7) % 0.6);
      const radius = 190 + ((i * 73) % 480);
      const x = ISLAND_CENTER_X + Math.cos(angle) * radius;
      const z = ISLAND_CENTER_Z + Math.sin(angle) * radius;
      const y = 148 + ((i * 29) % 86);
      const w = 120 + ((i * 41) % 105);
      const h = w * (0.42 + ((i * 13) % 18) * 0.01);
      const speedX = 2.4 + (i % 5) * 0.45;
      const speedZ = 1.1 + (i % 4) * 0.3;
      this.cloudPuffData.push({ x, y, z, w, h, speedX, speedZ });
      this.cloudPuffDummy.position.set(x, y, z);
      this.cloudPuffDummy.rotation.set(0, 0, 0);
      this.cloudPuffDummy.scale.set(w, h, 1);
      this.cloudPuffDummy.updateMatrix();
      inst.setMatrixAt(i, this.cloudPuffDummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.cloudPuffInst = inst;
    scene.add(inst);
  }

  public updateSunTarget(playerPos: THREE.Vector3): void {
    const sx = Math.round(playerPos.x * 0.5) * 2;
    const sz = Math.round(playerPos.z * 0.5) * 2;
    this.sky.position.set(sx, 0, sz);
    if (this.cloudDomeMesh) {
      this.cloudDomeMesh.position.set(sx, -35, sz);
    }
    this.sunLight.target.position.set(sx, 0, sz);
    this.sunLight.position.set(
      sx + this.sunPosition.x * 130,
      this.sunPosition.y * 130,
      sz + this.sunPosition.z * 130
    );
  }

  public applyTimeOfDay(preset: TimeOfDayPreset): void {
    this.timeOfDay = preset;
    const uniforms = this.sky.material.uniforms;

    let elevation = 7.5;
    let azimuth = -108;
    let neonEmissive = 1.65;
    let winEmissive = 0.62;

    if (preset === 'sunset') {
      elevation = 7.5;
      azimuth = -108;
      uniforms['turbidity'].value = 9.0;
      uniforms['rayleigh'].value = 3.0;
      uniforms['mieCoefficient'].value = 0.006;
      uniforms['mieDirectionalG'].value = 0.85;
      this.sunLight.color.setHex(0xffa05c);
      this.sunLight.intensity = 2.45;
      this.hemiLight.color.setHex(0xff89ba);
      this.hemiLight.groundColor.setHex(0x28213e);
      this.hemiLight.intensity = 0.95;
      neonEmissive = 1.7;
      winEmissive = 0.65;
      if (this.cloudDomeUniforms) {
        this.cloudDomeUniforms.uLitColor.value.setHex(0xffb584);
        this.cloudDomeUniforms.uShadowColor.value.setHex(0x3e2758);
        this.cloudDomeUniforms.uHorizonColor.value.setHex(0xff7d68);
        this.cloudDomeUniforms.uCoverage.value = 0.52;
      }
      if (this.cloudPuffUniforms) {
        this.cloudPuffUniforms.uLitColor.value.setHex(0xffbc8c);
        this.cloudPuffUniforms.uShadowColor.value.setHex(0x452b61);
        this.cloudPuffUniforms.uOpacity.value = 0.74;
      }
      if (this.oceanUniforms) {
        this.oceanUniforms.uShallowColor.value.setHex(0x16a8b2);
        this.oceanUniforms.uDeepColor.value.setHex(0x072947);
        this.oceanUniforms.uSkyHorizonColor.value.setHex(0xff8a65);
        this.oceanUniforms.uSkyZenithColor.value.setHex(0x3a2d66);
        this.oceanUniforms.uCloudLitColor.value.setHex(0xffb584);
        this.oceanUniforms.uCloudShadowColor.value.setHex(0x3e2758);
        this.oceanUniforms.uCityGlowColor.value.setHex(0xff4da6);
        this.oceanUniforms.uCityGlowStrength.value = 0.24;
      }
    } else if (preset === 'night') {
      elevation = -3.0;
      azimuth = -120;
      uniforms['turbidity'].value = 3.0;
      uniforms['rayleigh'].value = 0.45;
      uniforms['mieCoefficient'].value = 0.002;
      uniforms['mieDirectionalG'].value = 0.7;
      this.sunLight.color.setHex(0x6e8eff);
      this.sunLight.intensity = 0.75;
      this.hemiLight.color.setHex(0x3a2a6b);
      this.hemiLight.groundColor.setHex(0x101324);
      this.hemiLight.intensity = 0.65;
      neonEmissive = 2.6;
      winEmissive = 1.35;
      if (this.cloudDomeUniforms) {
        this.cloudDomeUniforms.uLitColor.value.setHex(0x5269a6);
        this.cloudDomeUniforms.uShadowColor.value.setHex(0x0b1022);
        this.cloudDomeUniforms.uHorizonColor.value.setHex(0x191b3b);
        this.cloudDomeUniforms.uCoverage.value = 0.46;
      }
      if (this.cloudPuffUniforms) {
        this.cloudPuffUniforms.uLitColor.value.setHex(0x4c629c);
        this.cloudPuffUniforms.uShadowColor.value.setHex(0x0c1124);
        this.cloudPuffUniforms.uOpacity.value = 0.62;
      }
      if (this.oceanUniforms) {
        this.oceanUniforms.uShallowColor.value.setHex(0x0a4966);
        this.oceanUniforms.uDeepColor.value.setHex(0x020c1a);
        this.oceanUniforms.uSkyHorizonColor.value.setHex(0x201d45);
        this.oceanUniforms.uSkyZenithColor.value.setHex(0x070a18);
        this.oceanUniforms.uCloudLitColor.value.setHex(0x495f99);
        this.oceanUniforms.uCloudShadowColor.value.setHex(0x0a0f20);
        this.oceanUniforms.uCityGlowColor.value.setHex(0xff2e93);
        this.oceanUniforms.uCityGlowStrength.value = 0.48;
      }
    } else {
      elevation = 48;
      azimuth = -72;
      uniforms['turbidity'].value = 4.0;
      uniforms['rayleigh'].value = 1.35;
      uniforms['mieCoefficient'].value = 0.004;
      uniforms['mieDirectionalG'].value = 0.8;
      this.sunLight.color.setHex(0xfff5e2);
      this.sunLight.intensity = 2.65;
      this.hemiLight.color.setHex(0x9be2ff);
      this.hemiLight.groundColor.setHex(0x495163);
      this.hemiLight.intensity = 1.08;
      neonEmissive = 0.5;
      winEmissive = 0.1;
      if (this.cloudDomeUniforms) {
        this.cloudDomeUniforms.uLitColor.value.setHex(0xffffff);
        this.cloudDomeUniforms.uShadowColor.value.setHex(0x829ec2);
        this.cloudDomeUniforms.uHorizonColor.value.setHex(0xbbe5ff);
        this.cloudDomeUniforms.uCoverage.value = 0.48;
      }
      if (this.cloudPuffUniforms) {
        this.cloudPuffUniforms.uLitColor.value.setHex(0xffffff);
        this.cloudPuffUniforms.uShadowColor.value.setHex(0x8ca6c7);
        this.cloudPuffUniforms.uOpacity.value = 0.82;
      }
      if (this.oceanUniforms) {
        this.oceanUniforms.uShallowColor.value.setHex(0x14d4d8);
        this.oceanUniforms.uDeepColor.value.setHex(0x004675);
        this.oceanUniforms.uSkyHorizonColor.value.setHex(0xa8e0ff);
        this.oceanUniforms.uSkyZenithColor.value.setHex(0x2878c8);
        this.oceanUniforms.uCloudLitColor.value.setHex(0xffffff);
        this.oceanUniforms.uCloudShadowColor.value.setHex(0x84a0c4);
        this.oceanUniforms.uCityGlowColor.value.setHex(0xffffff);
        this.oceanUniforms.uCityGlowStrength.value = 0.0;
      }
    }

    const phi = THREE.MathUtils.degToRad(90 - elevation);
    const theta = THREE.MathUtils.degToRad(azimuth);
    this.sunPosition.setFromSphericalCoords(1, phi, theta);
    uniforms['sunPosition'].value.copy(this.sunPosition);

    const sunDirNorm = this.sunPosition.clone().normalize();
    if (this.cloudDomeUniforms) {
      this.cloudDomeUniforms.uSunDir.value.copy(sunDirNorm);
      this.cloudDomeUniforms.uSunColor.value.copy(this.sunLight.color);
    }
    if (this.cloudPuffUniforms) {
      this.cloudPuffUniforms.uSunColor.value.copy(this.sunLight.color);
    }
    if (this.oceanUniforms) {
      this.oceanUniforms.uSunDir.value.copy(sunDirNorm);
      this.oceanUniforms.uSunColor.value.copy(this.sunLight.color);
    }

    for (const mat of this.neonMaterials) {
      mat.emissiveIntensity = neonEmissive;
    }
    for (const mat of this.nightWindowMaterials) {
      mat.emissiveIntensity = winEmissive;
    }
    if (this.streetLightPoolMat) {
      this.streetLightPoolMat.opacity = preset === 'night' ? 0.44 : preset === 'sunset' ? 0.26 : 0.0;
    }
  }

  public cycleTimeOfDay(): TimeOfDayPreset {
    const order: TimeOfDayPreset[] = ['sunset', 'night', 'noon'];
    const next = order[(order.indexOf(this.timeOfDay) + 1) % order.length];
    this.applyTimeOfDay(next);
    return next;
  }

  private buildIslandTerrainAndSinglePassOcean(assets: AssetManager): void {
    const waterNormals = assets.waterNormals;
    const segs = 110;
    const terrainSize = 680;
    const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs);
    terrainGeo.rotateX(-Math.PI / 2);

    const uvAttr = terrainGeo.attributes.uv;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setXY(i, uvAttr.getX(i) * 96, uvAttr.getY(i) * 96);
    }

    const pos = terrainGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const colUrban = new THREE.Color(0x282b33);
    const colGrass = new THREE.Color(0x4a7d52);
    // Keep dry sand near-white so Poly Haven coast_sand_01 scanned texture color shines naturally
    const colSand = assets.pbrSand.diff ? new THREE.Color(0xfff5e2) : new THREE.Color(0xe6c88d);
    const colWetSand = assets.pbrSand.diff ? new THREE.Color(0x8c775c) : new THREE.Color(0x9e8256);
    const tmpC = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + ISLAND_CENTER_X;
      const wz = pos.getZ(i) + ISLAND_CENTER_Z;
      const h = getIslandTerrainHeight(wx, wz);
      const sdf = getIslandSDF(wx, wz);

      // Depress terrain slightly under city road grid (-0.08m) so terrain NEVER Z-fights with y=0.000m asphalt!
      pos.setY(i, sdf <= -1.5 ? -0.08 : h - 0.015);

      if (sdf <= -4) {
        tmpC.copy(colUrban);
      } else if (sdf <= 1.5) {
        tmpC.copy(colGrass).lerp(colSand, THREE.MathUtils.clamp((sdf + 4) / 5.5, 0, 1));
      } else if (sdf <= 20) {
        tmpC.copy(colSand);
      } else {
        tmpC.copy(colSand).lerp(colWetSand, THREE.MathUtils.clamp((sdf - 20) / 14, 0, 1));
      }
      colors[i * 3] = tmpC.r;
      colors[i * 3 + 1] = tmpC.g;
      colors[i * 3 + 2] = tmpC.b;
    }

    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: assets.pbrSand.diff,
      normalMap: assets.pbrSand.nor,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: assets.pbrSand.rough,
      roughness: 0.88,
      metalness: 0.02
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.position.set(ISLAND_CENTER_X, 0, ISLAND_CENTER_Z);
    terrainMesh.receiveShadow = true;
    this.worldGroup.add(terrainMesh);

    const normals = waterNormals ?? this.createFallbackNormalTex();
    normals.wrapS = THREE.RepeatWrapping;
    normals.wrapT = THREE.RepeatWrapping;

    this.oceanUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.4, 0.25, -0.8).normalize() },
      uSunColor: { value: new THREE.Color(0xffa05c) },
      uShallowColor: { value: new THREE.Color(0x16a8b2) },
      uDeepColor: { value: new THREE.Color(0x072947) },
      uSkyHorizonColor: { value: new THREE.Color(0xff8a65) },
      uSkyZenithColor: { value: new THREE.Color(0x3a2d66) },
      uCloudLitColor: { value: new THREE.Color(0xffb584) },
      uCloudShadowColor: { value: new THREE.Color(0x3e2758) },
      uCityGlowColor: { value: new THREE.Color(0xff4da6) },
      uCityGlowStrength: { value: 0.24 },
      uNormalMap: { value: normals },
      uCloudTex: { value: this.cloudTexture }
    };

    const oceanMat = new THREE.ShaderMaterial({
      uniforms: this.oceanUniforms,
      transparent: true,
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying float vWaveHeight;
        varying float vSdf;

        float islandSdf(vec2 p) {
          vec2 q = abs(p - vec2(-45.0, -45.0)) - vec2(212.0, 212.0);
          return length(max(q, 0.0)) - 38.0;
        }

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float sdf = islandSdf(wp.xz);
          float damp = 0.14 + 0.86 * smoothstep(8.0, 34.0, sdf);

          float p1 = wp.x * 0.055 + wp.z * 0.025 + uTime * 1.35;
          float p2 = -wp.x * 0.038 + wp.z * 0.068 + uTime * 1.08;
          float p3 = wp.x * 0.11 - wp.z * 0.085 + uTime * 1.95;
          float p4 = wp.x * 0.165 + wp.z * 0.145 - uTime * 2.35;

          float waveY = (sin(p1) * 0.19 + sin(p2) * 0.14 + cos(p3) * 0.075 + sin(p4) * 0.042) * damp;
          // Subtle Gerstner horizontal crest sharpening
          wp.x += (cos(p1) * 0.12 - cos(p2) * 0.08) * damp;
          wp.z += (cos(p2) * 0.10 + sin(p3) * 0.06) * damp;
          wp.y += waveY;

          vWorldPos = wp.xyz;
          vWaveHeight = waveY;
          vSdf = sdf;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uShallowColor;
        uniform vec3 uDeepColor;
        uniform vec3 uSkyHorizonColor;
        uniform vec3 uSkyZenithColor;
        uniform vec3 uCloudLitColor;
        uniform vec3 uCloudShadowColor;
        uniform vec3 uCityGlowColor;
        uniform float uCityGlowStrength;
        uniform sampler2D uNormalMap;
        uniform sampler2D uCloudTex;
        varying vec3 vWorldPos;
        varying float vWaveHeight;
        varying float vSdf;

        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          float camDist = length(cameraPosition - vWorldPos);

          // 4-Octave Counter-Scrolling Scanned Ocean Normal Map (macro swell + medium chop + micro capillary ripples)
          vec2 p = vWorldPos.xz;
          vec2 uv0 = p * 0.011 + vec2(uTime * 0.018, uTime * 0.012);
          vec2 uv1 = p * 0.023 + vec2(-uTime * 0.016, uTime * 0.021);
          vec2 uv2 = p * 0.052 + vec2(uTime * 0.028, -uTime * 0.024);
          vec2 uv3 = p * 0.115 + vec2(-uTime * 0.036, -uTime * 0.029);

          vec3 n0 = texture2D(uNormalMap, uv0).rgb * 2.0 - 1.0;
          vec3 n1 = texture2D(uNormalMap, uv1).rgb * 2.0 - 1.0;
          vec3 n2 = texture2D(uNormalMap, uv2).rgb * 2.0 - 1.0;
          vec3 n3 = texture2D(uNormalMap, uv3).rgb * 2.0 - 1.0;

          float microFade = 1.0 - smoothstep(45.0, 260.0, camDist);
          float distFlatten = 1.0 - smoothstep(140.0, 900.0, camDist) * 0.55;
          vec2 nSlope = (n0.xy * 0.42 + n1.xy * 0.36 + (n2.xy * 0.28 + n3.xy * 0.18) * microFade) * distFlatten;

          // Analytic Gerstner swell slope combined with scanned normal map ripples
          float damp = 0.14 + 0.86 * smoothstep(8.0, 34.0, vSdf);
          float p1 = p.x * 0.055 + p.y * 0.025 + uTime * 1.35;
          float p2 = -p.x * 0.038 + p.y * 0.068 + uTime * 1.08;
          nSlope.x += (cos(p1) * 0.055 * 0.19 - cos(p2) * 0.038 * 0.14) * damp * 4.5;
          nSlope.y += (cos(p1) * 0.025 * 0.19 + cos(p2) * 0.068 * 0.14) * damp * 4.5;

          vec3 N = normalize(vec3(nSlope.x, 1.08, nSlope.y));

          // Physical Schlick Fresnel (F0 = 0.02 for ocean water)
          float NdotV = max(dot(N, V), 0.0);
          float fresnel = 0.03 + 0.97 * pow(1.0 - NdotV, 4.4);

          // Live Sky + Drifting Textured Cloud Reflection along R = reflect(-V, N)
          vec3 R = reflect(-V, N);
          R.y = max(abs(R.y), 0.02);
          R = normalize(R);

          vec3 reflSky = mix(uSkyHorizonColor, uSkyZenithColor, pow(clamp(R.y, 0.0, 1.0), 0.58));
          vec2 reflCloudUv = R.xz / (R.y + 0.16);
          float rc1 = texture2D(uCloudTex, reflCloudUv * 0.22 + vec2(uTime * 0.0022, uTime * 0.0011)).r;
          float rc2 = texture2D(uCloudTex, reflCloudUv * 0.56 + vec2(-uTime * 0.0014, uTime * 0.0018)).g;
          float reflCloudMask = smoothstep(0.36, 0.72, rc1 * 0.72 + rc2 * 0.36) * smoothstep(0.03, 0.24, R.y);
          vec3 reflCloudCol = mix(uCloudShadowColor, uCloudLitColor, smoothstep(0.35, 0.75, rc1));
          vec3 skyReflection = mix(reflSky, reflCloudCol, reflCloudMask * 0.72);

          // Subtle Neon Vice skyline shimmer reflected on near-shore waves at sunset/night
          float coastGlow = (1.0 - smoothstep(14.0, 140.0, vSdf)) * uCityGlowStrength;
          skyReflection += uCityGlowColor * coastGlow * (0.45 + 0.55 * max(0.0, n1.x + n2.y));

          // 3-Zone Tropical Bathymetry Absorption (Turquoise Sandbar -> Emerald Shelf -> Deep Atlantic Navy)
          float coastT = clamp((vSdf - 11.0) / 56.0, 0.0, 1.0);
          vec3 midShelf = mix(uShallowColor, uDeepColor, 0.45);
          vec3 waterBody = mix(uShallowColor, midShelf, smoothstep(0.0, 0.38, coastT));
          waterBody = mix(waterBody, uDeepColor, smoothstep(0.28, 1.0, coastT));

          // Subsurface Wave-Crest Scattering (emerald-turquoise glow through backlit wave crests)
          vec3 sunDir = normalize(uSunDir);
          float crestMask = smoothstep(-0.04, 0.26, vWaveHeight);
          float backLit = pow(max(dot(V, -sunDir + N * 0.45), 0.0), 3.0);
          vec3 sss = vec3(0.05, 0.62, 0.62) * crestMask * (0.18 + 0.55 * backLit) * (0.35 + 0.65 * clamp(sunDir.y * 2.5 + 0.25, 0.0, 1.0));

          // Dual-Lobe Specular: Sparkling Ocean Sun-Glitter Diamonds + Broad Golden Sun-Path Sheen
          vec3 H = normalize(sunDir + V);
          float NdotH = max(dot(N, H), 0.0);
          float sunVis = smoothstep(-0.08, 0.08, sunDir.y);
          float glitterSpec = pow(NdotH, 460.0) * 4.2 * sunVis;
          float broadSpec = pow(NdotH, 42.0) * 0.46 * sunVis;

          // Textured Cellular Breaking Shoreline Surf Foam + Offshore Whitecap Hints
          float foamTex = texture2D(uCloudTex, p * 0.045 + vec2(uTime * 0.012, -uTime * 0.01)).a;
          float foamBand = 1.0 - smoothstep(9.0, 28.0, vSdf);
          float surfWave1 = sin(vSdf * 0.72 - uTime * 2.5 + n0.x * 2.8) * 0.5 + 0.5;
          float surfWave2 = sin(vSdf * 1.15 - uTime * 3.1 + n1.y * 2.2) * 0.5 + 0.5;
          float shoreEdgeFoam = (1.0 - smoothstep(9.5, 14.5, vSdf)) * (0.55 + 0.45 * foamTex);
          float surfLace = foamBand * smoothstep(0.46, 0.86, max(surfWave1, surfWave2 * 0.85) * (0.55 + 0.7 * foamTex)) * 0.78;
          float whitecap = smoothstep(0.24, 0.42, vWaveHeight + n2.x * 0.09) * smoothstep(0.55, 0.82, foamTex) * 0.22;
          float totalFoam = clamp(max(shoreEdgeFoam, surfLace) + whitecap, 0.0, 0.92);

          vec3 col = mix(waterBody + sss, skyReflection, clamp(fresnel * 0.84, 0.04, 0.86));
          col += uSunColor * (glitterSpec + broadSpec);
          vec3 foamColor = mix(vec3(0.84, 0.93, 0.98), vec3(1.0, 0.97, 0.94), clamp(sunDir.y + 0.3, 0.0, 1.0));
          col = mix(col, foamColor, totalFoam);

          // Atmospheric horizon fog blend so distant ocean melts into sky seamlessly
          float fogT = smoothstep(420.0, 1380.0, camDist);
          col = mix(col, uSkyHorizonColor, fogT * 0.82);

          // Soft wet-sand alpha feathering right along the beach edge
          float shoreAlpha = smoothstep(8.2, 14.2, vSdf);
          float alpha = mix(0.68, 0.98, coastT) * shoreAlpha;
          alpha = max(alpha, totalFoam * shoreAlpha);
          gl_FragColor = vec4(col, alpha);
        }
      `
    });

    // Graded 150x150 Ocean Grid: dense ~3.2m vertices along beaches, piers & boat lanes, stretching cleanly to ±1400m horizon!
    const oceanGeo = new THREE.PlaneGeometry(2800, 2800, 150, 150);
    const oPos = oceanGeo.attributes.position;
    for (let i = 0; i < oPos.count; i++) {
      const nx = oPos.getX(i) / 1400;
      const ny = oPos.getY(i) / 1400;
      const rx = Math.sign(nx) * (0.28 * Math.abs(nx) + 0.72 * Math.pow(Math.abs(nx), 2.55)) * 1400;
      const ry = Math.sign(ny) * (0.28 * Math.abs(ny) + 0.72 * Math.pow(Math.abs(ny), 2.55)) * 1400;
      oPos.setXY(i, rx, ry);
    }
    oceanGeo.rotateX(-Math.PI / 2);
    oceanGeo.computeBoundingSphere();

    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    oceanMesh.position.set(ISLAND_CENTER_X, WATER_LEVEL, ISLAND_CENTER_Z);
    this.worldGroup.add(oceanMesh);
  }

  private createFallbackNormalTex(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = 'rgb(128,128,255)';
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  /**
   * LASER-FLAT (y = 0.000m) GTA 5 SCANNED PBR ROADS, TIRE-WEAR TRACKS,
   * WEATHERED NORMAL-MAPPED LANE MARKINGS & ARROWS, FLUSH CAST-IRON MANHOLES,
   * STORM-DRAIN GUTTERS & GRANITE-CURBED SIDEWALKS!
   */
  private buildRealisticPbrRoadsAndCurbs(assets: AssetManager): void {
    const minCoord = ROAD_COORDS[0];
    const maxCoord = ROAD_COORDS[ROAD_COORDS.length - 1];
    const totalLen = maxCoord - minCoord + ROAD_WIDTH; // 468m
    const midCoord = (minCoord + maxCoord) * 0.5; // -45m

    const roadDiff = assets.pbrRoad.diff || assets.pbrAsphalt.diff;
    const roadNor = assets.pbrRoad.nor || assets.pbrAsphalt.nor;
    const roadRough = assets.pbrRoad.rough || assets.pbrAsphalt.rough;

    // 1. Scanned 16x-Anisotropic Clearcoat-Microsheen PBR Asphalt Material (1 SINGLE DRAW CALL!)
    const asphaltMat = new THREE.MeshPhysicalMaterial({
      color: roadDiff ? 0x8c929c : 0x242830,
      map: roadDiff,
      normalMap: roadNor,
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: roadRough,
      roughness: 0.76,
      metalness: 0.08,
      clearcoat: 0.16,
      clearcoatRoughness: 0.54,
      envMapIntensity: 1.32
    });

    const scaleUV = (geo: THREE.BufferGeometry, repU: number, repV: number) => {
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * repU, uv.getY(i) * repV);
      }
    };

    const asphaltGeos: THREE.BufferGeometry[] = [];
    const tileMeters = 4.5;

    // 6 continuous North-South avenues flush at y = 0.000m
    for (const rx of ROAD_COORDS) {
      const g = new THREE.PlaneGeometry(ROAD_WIDTH, totalLen);
      g.rotateX(-Math.PI / 2);
      scaleUV(g, ROAD_WIDTH / tileMeters, totalLen / tileMeters);
      g.translate(rx, 0.0, midCoord);
      asphaltGeos.push(g);
    }

    // 30 East-West road spans strictly between NS avenues (zero overlapping asphalt at intersections!)
    for (const rz of ROAD_COORDS) {
      for (let ix = 0; ix < ROAD_COORDS.length - 1; ix++) {
        const spanMidX = (ROAD_COORDS[ix] + ROAD_COORDS[ix + 1]) * 0.5;
        const g = new THREE.PlaneGeometry(72, ROAD_WIDTH);
        g.rotateX(-Math.PI / 2);
        scaleUV(g, 72 / tileMeters, ROAD_WIDTH / tileMeters);
        g.translate(spanMidX, 0.0, rz);
        asphaltGeos.push(g);
      }
    }

    const mergedAsphalt = mergeGeometries(asphaltGeos, false);
    asphaltGeos.forEach((g) => g.dispose());
    if (mergedAsphalt) {
      const roadMesh = new THREE.Mesh(mergedAsphalt, asphaltMat);
      roadMesh.receiveShadow = true;
      roadMesh.castShadow = false;
      this.worldGroup.add(roadMesh);
    }

    // 2. Subtle Tire-Track Wheel Ruts & Intersection Oil/Rubber Wear (1 Single Draw Call!)
    const wearGeos: THREE.BufferGeometry[] = [];
    const addWear = (x: number, z: number, w: number, d: number) => {
      const g = new THREE.PlaneGeometry(w, d);
      g.rotateX(-Math.PI / 2);
      g.translate(x, 0.003, z);
      wearGeos.push(g);
    };

    // 3. Weathered Normal-Mapped Road Markings (Double-Yellow, Dashed White, Shoulder, Stop Bars,
    //    Approach Arrows & Continental Zebra Crosswalks) — ONLY 2 DRAW CALLS!
    const yellowGeos: THREE.BufferGeometry[] = [];
    const whiteGeos: THREE.BufferGeometry[] = [];

    const addRect = (arr: THREE.BufferGeometry[], x: number, z: number, w: number, d: number) => {
      const g = new THREE.PlaneGeometry(w, d);
      g.rotateX(-Math.PI / 2);
      scaleUV(g, Math.max(0.25, w / 4.5), Math.max(0.25, d / 4.5));
      g.translate(x, 0.005, z);
      arr.push(g);
    };

    const addApproachArrow = (x: number, z: number, axis: 'ns' | 'ew', dir: 1 | -1) => {
      // Shaft + crossbar chevron approximation using merged planes (matching indexed PlaneGeometry format!)
      if (axis === 'ns') {
        addRect(whiteGeos, x, z, 0.24, 2.3);
        addRect(whiteGeos, x, z + dir * 1.15, 0.92, 0.34);
        addRect(whiteGeos, x, z + dir * 1.48, 0.56, 0.32);
        addRect(whiteGeos, x, z + dir * 1.76, 0.24, 0.26);
      } else {
        addRect(whiteGeos, x, z, 2.3, 0.24);
        addRect(whiteGeos, x + dir * 1.15, z, 0.34, 0.92);
        addRect(whiteGeos, x + dir * 1.48, z, 0.32, 0.56);
        addRect(whiteGeos, x + dir * 1.76, z, 0.26, 0.24);
      }
    };

    const manholeMats: THREE.Matrix4[] = [];
    const mhDummy = new THREE.Object3D();

    // North-South span markings + tire wear + manholes + Traffic Lane Graph
    for (const rx of ROAD_COORDS) {
      for (let iz = 0; iz < ROAD_COORDS.length - 1; iz++) {
        const zA = ROAD_COORDS[iz];
        const zB = ROAD_COORDS[iz + 1];
        const spanMidZ = (zA + zB) * 0.5;
        const lineLen = 64.0;

        // Tire wear ruts down both driving lanes
        for (const laneX of [rx - LANE_OFFSET, rx + LANE_OFFSET]) {
          addWear(laneX - 0.72, spanMidZ, 0.65, lineLen);
          addWear(laneX + 0.72, spanMidZ, 0.65, lineLen);
        }

        // Double yellow centerline
        addRect(yellowGeos, rx - 0.14, spanMidZ, 0.13, lineLen);
        addRect(yellowGeos, rx + 0.14, spanMidZ, 0.13, lineLen);

        // White shoulder edge lines
        addRect(whiteGeos, rx - 8.5, spanMidZ, 0.14, lineLen);
        addRect(whiteGeos, rx + 8.5, spanMidZ, 0.14, lineLen);

        // Dashed white lane dividers (±4.4m)
        for (let z = zA + 15.5; z <= zB - 15.5; z += 7.0) {
          addRect(whiteGeos, rx - 4.4, z, 0.13, 3.2);
          addRect(whiteGeos, rx + 4.4, z, 0.13, 3.2);
        }

        // Stop bars & lane approach arrows
        addRect(whiteGeos, rx - 4.4, zB - 12.6, 7.6, 0.48);
        addRect(whiteGeos, rx + 4.4, zA + 12.6, 7.6, 0.48);
        addApproachArrow(rx - LANE_OFFSET, zB - 18.5, 'ns', 1);
        addApproachArrow(rx + LANE_OFFSET, zA + 18.5, 'ns', -1);

        // Mid-block flush cast-iron manhole cover
        mhDummy.position.set(rx + 2.1, 0.008, spanMidZ);
        mhDummy.rotation.set(0, 0, 0);
        mhDummy.scale.setScalar(1);
        mhDummy.updateMatrix();
        manholeMats.push(mhDummy.matrix.clone());

        // Lane Graph Segments
        this.laneSegments.push({
          id: `ns_pos_${rx}_${zA}_${zB}`,
          fromX: rx - LANE_OFFSET,
          fromZ: zA,
          toX: rx - LANE_OFFSET,
          toZ: zB,
          axis: 'ns',
          dir: 1,
          roadX: rx,
          roadZ: zB,
          intersectionX: rx,
          intersectionZ: zB
        });
        this.laneSegments.push({
          id: `ns_neg_${rx}_${zB}_${zA}`,
          fromX: rx + LANE_OFFSET,
          fromZ: zB,
          toX: rx + LANE_OFFSET,
          toZ: zA,
          axis: 'ns',
          dir: -1,
          roadX: rx,
          roadZ: zA,
          intersectionX: rx,
          intersectionZ: zA
        });
      }
    }

    // East-West span markings + tire wear + Traffic Lane Graph
    for (const rz of ROAD_COORDS) {
      for (let ix = 0; ix < ROAD_COORDS.length - 1; ix++) {
        const xA = ROAD_COORDS[ix];
        const xB = ROAD_COORDS[ix + 1];
        const spanMidX = (xA + xB) * 0.5;
        const lineLen = 64.0;

        for (const laneZ of [rz - LANE_OFFSET, rz + LANE_OFFSET]) {
          addWear(spanMidX, laneZ - 0.72, lineLen, 0.65);
          addWear(spanMidX, laneZ + 0.72, lineLen, 0.65);
        }

        addRect(yellowGeos, spanMidX, rz - 0.14, lineLen, 0.13);
        addRect(yellowGeos, spanMidX, rz + 0.14, lineLen, 0.13);

        addRect(whiteGeos, spanMidX, rz - 8.5, lineLen, 0.14);
        addRect(whiteGeos, spanMidX, rz + 8.5, lineLen, 0.14);

        for (let x = xA + 15.5; x <= xB - 15.5; x += 7.0) {
          addRect(whiteGeos, x, rz - 4.4, 3.2, 0.13);
          addRect(whiteGeos, x, rz + 4.4, 3.2, 0.13);
        }

        addRect(whiteGeos, xB - 12.6, rz + 4.4, 0.48, 7.6);
        addRect(whiteGeos, xA + 12.6, rz - 4.4, 0.48, 7.6);
        addApproachArrow(xB - 18.5, rz + LANE_OFFSET, 'ew', 1);
        addApproachArrow(xA + 18.5, rz - LANE_OFFSET, 'ew', -1);

        this.laneSegments.push({
          id: `ew_pos_${rz}_${xA}_${xB}`,
          fromX: xA,
          fromZ: rz + LANE_OFFSET,
          toX: xB,
          toZ: rz + LANE_OFFSET,
          axis: 'ew',
          dir: 1,
          roadX: xB,
          roadZ: rz,
          intersectionX: xB,
          intersectionZ: rz
        });
        this.laneSegments.push({
          id: `ew_neg_${rz}_${xB}_${xA}`,
          fromX: xB,
          fromZ: rz - LANE_OFFSET,
          toX: xA,
          toZ: rz - LANE_OFFSET,
          axis: 'ew',
          dir: -1,
          roadX: xA,
          roadZ: rz,
          intersectionX: xA,
          intersectionZ: rz
        });
      }
    }

    // Continental Zebra Crosswalks & Intersection Wear Patches at all 36 Intersections
    for (const rx of ROAD_COORDS) {
      for (const rz of ROAD_COORDS) {
        this.intersectionLights.set(`${rx},${rz}`, {
          x: rx,
          z: rz,
          nsPhase: 'green',
          ewPhase: 'red'
        });

        addWear(rx, rz, 14.5, 14.5);

        mhDummy.position.set(rx - 2.4, 0.008, rz + 2.4);
        mhDummy.rotation.set(0, 0.5, 0);
        mhDummy.scale.setScalar(1);
        mhDummy.updateMatrix();
        manholeMats.push(mhDummy.matrix.clone());

        for (let s = -7.0; s <= 7.0; s += 1.75) {
          if (rz < maxCoord) addRect(whiteGeos, rx + s, rz + 10.6, 0.62, 2.5);
          if (rz > minCoord) addRect(whiteGeos, rx + s, rz - 10.6, 0.62, 2.5);
          if (rx < maxCoord) addRect(whiteGeos, rx + 10.6, rz + s, 2.5, 0.62);
          if (rx > minCoord) addRect(whiteGeos, rx - 10.6, rz + s, 2.5, 0.62);
        }
      }
    }

    const wearMerged = mergeGeometries(wearGeos, false);
    wearGeos.forEach((g) => g.dispose());
    if (wearMerged) {
      const wearMesh = new THREE.Mesh(
        wearMerged,
        new THREE.MeshStandardMaterial({
          color: 0x0e1015,
          transparent: true,
          opacity: 0.24,
          roughness: 0.5,
          metalness: 0.08,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1
        })
      );
      wearMesh.receiveShadow = true;
      this.worldGroup.add(wearMesh);
    }

    const yellowMerged = mergeGeometries(yellowGeos, false);
    const whiteMerged = mergeGeometries(whiteGeos, false);
    yellowGeos.forEach((g) => g.dispose());
    whiteGeos.forEach((g) => g.dispose());

    if (yellowMerged) {
      const ym = new THREE.Mesh(
        yellowMerged,
        new THREE.MeshStandardMaterial({
          color: 0xe6ad14,
          normalMap: roadNor,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: roadRough,
          roughness: 0.52,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2
        })
      );
      ym.receiveShadow = true;
      this.worldGroup.add(ym);
    }
    if (whiteMerged) {
      const wm = new THREE.Mesh(
        whiteMerged,
        new THREE.MeshStandardMaterial({
          color: 0xd8dfe8,
          normalMap: roadNor,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: roadRough,
          roughness: 0.56,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2
        })
      );
      wm.receiveShadow = true;
      this.worldGroup.add(wm);
    }

    // Flush Cast-Iron Scanned PBR Manhole Covers across the road grid!
    const manholeTpl = assets.worldModels.get('manhole');
    if (manholeTpl && manholeMats.length > 0) {
      const horiz = Math.max(manholeTpl.size.x, manholeTpl.size.z, 0.1);
      const s = 0.96 / horiz;
      const scaledMats = manholeMats.map((m) =>
        m.clone().multiply(new THREE.Matrix4().makeScale(s, Math.min(s, 0.03 / Math.max(0.01, manholeTpl.size.y)), s))
      );
      this.addInstancedModel(manholeTpl, scaledMats, false, true);
    }

    // 4. 3-Tier Concrete Storm-Drain Gutter Apron + Scanned Granite Curbs + High-Res Paver Sidewalks!
    const gutterGeo = new THREE.PlaneGeometry(72.9, 72.9);
    gutterGeo.rotateX(-Math.PI / 2);
    const gutterMat = new THREE.MeshStandardMaterial({
      color: 0x353942,
      normalMap: assets.pbrConcrete.nor,
      roughness: 0.72,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });
    const gutterInst = new THREE.InstancedMesh(gutterGeo, gutterMat, 25);
    gutterInst.receiveShadow = true;

    const curbDiff = assets.pbrGranite.diff ? assets.pbrGranite.diff.clone() : null;
    const curbNor = assets.pbrGranite.nor ? assets.pbrGranite.nor.clone() : null;
    const curbRough = assets.pbrGranite.rough ? assets.pbrGranite.rough.clone() : null;
    for (const t of [curbDiff, curbNor, curbRough]) {
      if (t) {
        t.repeat.set(18, 1);
        t.needsUpdate = true;
      }
    }
    const curbGeo = new THREE.BoxGeometry(72.0, SIDEWALK_HEIGHT, 72.0);
    const curbMat = new THREE.MeshStandardMaterial({
      color: curbDiff ? 0x9aa0aa : 0x6b707c,
      map: curbDiff,
      normalMap: curbNor,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: curbRough,
      roughness: 0.68,
      metalness: 0.08
    });
    const curbInst = new THREE.InstancedMesh(curbGeo, curbMat, 25);
    curbInst.receiveShadow = true;

    const pavDiff = assets.pbrPavement.diff ? assets.pbrPavement.diff.clone() : null;
    const pavNor = assets.pbrPavement.nor ? assets.pbrPavement.nor.clone() : null;
    const pavRough = assets.pbrPavement.rough ? assets.pbrPavement.rough.clone() : null;
    for (const t of [pavDiff, pavNor, pavRough]) {
      if (t) {
        t.repeat.set(22, 22);
        t.needsUpdate = true;
      }
    }

    const paverGeo = new THREE.PlaneGeometry(71.0, 71.0);
    paverGeo.rotateX(-Math.PI / 2);
    const paverMat = new THREE.MeshStandardMaterial({
      color: pavDiff ? 0xcbd0d8 : 0x8e939e,
      map: pavDiff,
      normalMap: pavNor,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: pavRough,
      roughness: 0.8
    });
    const paverInst = new THREE.InstancedMesh(paverGeo, paverMat, 25);
    paverInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let ix = 0; ix < ROAD_COORDS.length - 1; ix++) {
      for (let iz = 0; iz < ROAD_COORDS.length - 1; iz++) {
        const bx = (ROAD_COORDS[ix] + ROAD_COORDS[ix + 1]) * 0.5;
        const bz = (ROAD_COORDS[iz] + ROAD_COORDS[iz + 1]) * 0.5;

        dummy.position.set(bx, 0.004, bz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        gutterInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(bx, SIDEWALK_HEIGHT * 0.5, bz);
        dummy.updateMatrix();
        curbInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(bx, SIDEWALK_HEIGHT + 0.002, bz);
        dummy.updateMatrix();
        paverInst.setMatrixAt(idx, dummy.matrix);
        idx++;
      }
    }
    this.worldGroup.add(gutterInst, curbInst, paverInst);
  }

  private buildInstancedTrafficLights(assets: AssetManager): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x262b35, metalness: 0.82, roughness: 0.28 });
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x12141a, roughness: 0.55 });
    const nsRed = new THREE.MeshStandardMaterial({ color: 0x440000, emissive: 0xff1e38, emissiveIntensity: 0.1 });
    const nsYellow = new THREE.MeshStandardMaterial({ color: 0x443300, emissive: 0xffcc00, emissiveIntensity: 0.1 });
    const nsGreen = new THREE.MeshStandardMaterial({ color: 0x004411, emissive: 0x00ff66, emissiveIntensity: 2.2 });
    const ewRed = new THREE.MeshStandardMaterial({ color: 0x440000, emissive: 0xff1e38, emissiveIntensity: 2.2 });
    const ewYellow = new THREE.MeshStandardMaterial({ color: 0x443300, emissive: 0xffcc00, emissiveIntensity: 0.1 });
    const ewGreen = new THREE.MeshStandardMaterial({ color: 0x004411, emissive: 0x00ff66, emissiveIntensity: 0.1 });
    this.lightBulbMats = { nsRed, nsYellow, nsGreen, ewRed, ewYellow, ewGreen };

    const pts: { x: number; z: number; isNS: boolean }[] = [];
    for (const rx of ROAD_COORDS) {
      for (const rz of ROAD_COORDS) {
        if (Math.abs(rx) === 270 || Math.abs(rz) === 270) continue;
        pts.push({ x: rx + 10.2, z: rz + 10.2, isNS: true });
        pts.push({ x: rx - 10.2, z: rz - 10.2, isNS: false });
      }
    }

    // Place real USDcraft 3D Traffic Signal assemblies at secondary corners for authentic street detail
    const usdSignal = assets.worldModels.get('traffic_light');
    if (usdSignal) {
      const sigMats: THREE.Matrix4[] = [];
      const sd = new THREE.Object3D();
      const scale = 6.2 / Math.max(0.1, usdSignal.size.y);
      for (const rx of ROAD_COORDS) {
        for (const rz of ROAD_COORDS) {
          if (Math.abs(rx) === 270 || Math.abs(rz) === 270) continue;
          sd.position.set(rx + 10.3, SIDEWALK_HEIGHT, rz - 10.3);
          sd.rotation.set(0, Math.PI, 0);
          sd.scale.setScalar(scale);
          sd.updateMatrix();
          sigMats.push(sd.matrix.clone());
        }
      }
      if (sigMats.length > 0) this.addInstancedModel(usdSignal, sigMats, false, false);
    }

    const poleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.16, 6.4, 8), poleMat, pts.length);
    const armInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.09, 4.6, 6), poleMat, pts.length);
    const boxInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 1.35, 0.36), housingMat, pts.length);
    const bulbGeo = new THREE.SphereGeometry(0.15, 6, 6);

    const nsCount = pts.filter((p) => p.isNS).length;
    const ewCount = pts.length - nsCount;
    const nsR = new THREE.InstancedMesh(bulbGeo, nsRed, nsCount);
    const nsY = new THREE.InstancedMesh(bulbGeo, nsYellow, nsCount);
    const nsG = new THREE.InstancedMesh(bulbGeo, nsGreen, nsCount);
    const ewR = new THREE.InstancedMesh(bulbGeo, ewRed, ewCount);
    const ewY = new THREE.InstancedMesh(bulbGeo, ewYellow, ewCount);
    const ewG = new THREE.InstancedMesh(bulbGeo, ewGreen, ewCount);

    const d = new THREE.Object3D();
    let ni = 0;
    let ei = 0;
    pts.forEach((p, idx) => {
      d.position.set(p.x, 3.2 + SIDEWALK_HEIGHT, p.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      poleInst.setMatrixAt(idx, d.matrix);

      const dirSign = p.isNS ? -1 : 1;
      d.position.set(p.x + dirSign * 2.2, 6.2 + SIDEWALK_HEIGHT, p.z);
      d.rotation.set(0, 0, Math.PI / 2);
      d.updateMatrix();
      armInst.setMatrixAt(idx, d.matrix);

      const bx = p.x + dirSign * 3.5;
      d.position.set(bx, 5.65 + SIDEWALK_HEIGHT, p.z);
      d.rotation.set(0, p.isNS ? 0 : Math.PI / 2, 0);
      d.updateMatrix();
      boxInst.setMatrixAt(idx, d.matrix);

      const setBulbs = (r: THREE.InstancedMesh, y: THREE.InstancedMesh, g: THREE.InstancedMesh, k: number) => {
        d.rotation.set(0, 0, 0);
        d.position.set(bx, 6.08 + SIDEWALK_HEIGHT, p.z);
        d.updateMatrix();
        r.setMatrixAt(k, d.matrix);
        d.position.set(bx, 5.65 + SIDEWALK_HEIGHT, p.z);
        d.updateMatrix();
        y.setMatrixAt(k, d.matrix);
        d.position.set(bx, 5.22 + SIDEWALK_HEIGHT, p.z);
        d.updateMatrix();
        g.setMatrixAt(k, d.matrix);
      };
      if (p.isNS) setBulbs(nsR, nsY, nsG, ni++);
      else setBulbs(ewR, ewY, ewG, ei++);
    });

    this.worldGroup.add(poleInst, armInst, boxInst, nsR, nsY, nsG, ewR, ewY, ewG);
  }

  public updateTrafficLights(dt: number): void {
    this.lightCycleTimer = (this.lightCycleTimer + dt) % 28;
    let nsPhase: 'green' | 'yellow' | 'red' = 'green';
    let ewPhase: 'green' | 'yellow' | 'red' = 'red';

    if (this.lightCycleTimer < 11) {
      nsPhase = 'green';
      ewPhase = 'red';
    } else if (this.lightCycleTimer < 14) {
      nsPhase = 'yellow';
      ewPhase = 'red';
    } else if (this.lightCycleTimer < 25) {
      nsPhase = 'red';
      ewPhase = 'green';
    } else {
      nsPhase = 'red';
      ewPhase = 'yellow';
    }

    for (const state of this.intersectionLights.values()) {
      state.nsPhase = nsPhase;
      state.ewPhase = ewPhase;
    }

    if (this.lightBulbMats) {
      this.lightBulbMats.nsRed.emissiveIntensity = nsPhase === 'red' ? 2.6 : 0.08;
      this.lightBulbMats.nsYellow.emissiveIntensity = nsPhase === 'yellow' ? 2.6 : 0.08;
      this.lightBulbMats.nsGreen.emissiveIntensity = nsPhase === 'green' ? 2.6 : 0.08;
      this.lightBulbMats.ewRed.emissiveIntensity = ewPhase === 'red' ? 2.6 : 0.08;
      this.lightBulbMats.ewYellow.emissiveIntensity = ewPhase === 'yellow' ? 2.6 : 0.08;
      this.lightBulbMats.ewGreen.emissiveIntensity = ewPhase === 'green' ? 2.6 : 0.08;
    }
  }

  public getOceanWaveHeight(x: number, z: number): number {
    return WATER_LEVEL + evaluateOceanWaveOffset(x, z, this.oceanTime);
  }

  public getOceanWaveNormal(x: number, z: number, target = new THREE.Vector3()): THREE.Vector3 {
    const eps = 0.85;
    const hL = evaluateOceanWaveOffset(x - eps, z, this.oceanTime);
    const hR = evaluateOceanWaveOffset(x + eps, z, this.oceanTime);
    const hD = evaluateOceanWaveOffset(x, z - eps, this.oceanTime);
    const hU = evaluateOceanWaveOffset(x, z + eps, this.oceanTime);
    return target.set(hL - hR, 2 * eps, hD - hU).normalize();
  }

  public updateEnvironment(dt: number, playerPos?: THREE.Vector3): void {
    this.oceanTime += dt;
    if (this.oceanUniforms) this.oceanUniforms.uTime.value = this.oceanTime;
    if (this.cloudDomeUniforms) this.cloudDomeUniforms.uTime.value = this.oceanTime;

    // Drift 3D parallax cumulus puffs gently across the island sky
    if (this.cloudPuffInst && this.cloudPuffData.length > 0) {
      for (let i = 0; i < this.cloudPuffData.length; i++) {
        const c = this.cloudPuffData[i];
        c.x += c.speedX * dt;
        c.z += c.speedZ * dt;
        if (c.x > ISLAND_CENTER_X + 760) c.x -= 1520;
        if (c.z > ISLAND_CENTER_Z + 760) c.z -= 1520;
        this.cloudPuffDummy.position.set(c.x, c.y, c.z);
        this.cloudPuffDummy.rotation.set(0, 0, 0);
        this.cloudPuffDummy.scale.set(c.w, c.h, 1);
        this.cloudPuffDummy.updateMatrix();
        this.cloudPuffInst.setMatrixAt(i, this.cloudPuffDummy.matrix);
      }
      this.cloudPuffInst.instanceMatrix.needsUpdate = true;
    }

    // Distance-cull LittlestTokyo (141K tris / 71 prims) and pause animation when away!
    if (this.littlestTokyoModel) {
      if (playerPos) {
        const dSq = this.littlestTokyoPos.distanceToSquared(playerPos);
        this.littlestTokyoModel.visible = dSq < 240 * 240;
        if (this.tokyoMixer && dSq < 115 * 115) {
          this.tokyoMixer.update(dt);
        }
      } else if (this.tokyoMixer) {
        this.tokyoMixer.update(dt);
      }
    }

    const t = performance.now() * 0.001;
    for (const f of this.flamingos) {
      f.angle += f.speed * dt;
      const x = 195 + Math.cos(f.angle) * f.radius;
      const z = -20 + Math.sin(f.angle) * f.radius * 1.4;
      f.obj.position.set(x, f.height + Math.sin(t * 2 + f.angle) * 1.2, z);
      f.obj.rotation.y = -f.angle;
      if (f.mixer) f.mixer.update(dt);
    }
  }

  /**
   * Generates photorealistic 1024x1024 architectural glass curtain-wall & structural
   * mullion Diffuse + Emissive + Roughness + Bump textures!
   */
  private createArchitecturalCurtainWallMaps(
    glassTint: string,
    mullionHex: string,
    spandrelHex: string,
    litColorWarm: string,
    litColorCool: string
  ): { diff: THREE.CanvasTexture; emissive: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
    const w = 512;
    const h = 1024;

    const cDiff = document.createElement('canvas');
    cDiff.width = w;
    cDiff.height = h;
    const dCtx = cDiff.getContext('2d')!;

    const cEm = document.createElement('canvas');
    cEm.width = w;
    cEm.height = h;
    const eCtx = cEm.getContext('2d')!;

    const cBump = document.createElement('canvas');
    cBump.width = w;
    cBump.height = h;
    const bCtx = cBump.getContext('2d')!;

    dCtx.fillStyle = mullionHex;
    dCtx.fillRect(0, 0, w, h);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, w, h);
    bCtx.fillStyle = '#ffffff'; // Raised mullions/spandrels
    bCtx.fillRect(0, 0, w, h);

    const cols = 8;
    const rows = 20;
    const cw = w / cols;
    const ch = h / rows;

    for (let r = 0; r < rows; r++) {
      // Concrete/aluminum floor-slab spandrel band
      dCtx.fillStyle = spandrelHex;
      dCtx.fillRect(0, r * ch, w, ch * 0.24);
      bCtx.fillStyle = '#e0e0e0';
      bCtx.fillRect(0, r * ch, w, ch * 0.24);

      for (let col = 0; col < cols; col++) {
        const px = col * cw + 4;
        const py = r * ch + ch * 0.25;
        const pw = cw - 8;
        const ph = ch * 0.72;

        // Recessed glass pane with interior gradient depth & venetian blinds
        const grad = dCtx.createLinearGradient(px, py, px, py + ph);
        grad.addColorStop(0, '#0a1420');
        grad.addColorStop(0.55, glassTint);
        grad.addColorStop(1, '#122236');
        dCtx.fillStyle = grad;
        dCtx.fillRect(px, py, pw, ph);

        // Recessed depth in bump map
        bCtx.fillStyle = '#383838';
        bCtx.fillRect(px, py, pw, ph);

        // Subtle interior ceiling lights / blinds
        const seed = Math.sin(r * 19.3 + col * 7.7) * 43758.5453;
        const frac = seed - Math.floor(seed);
        if (frac > 0.54) {
          const warm = frac > 0.76;
          const litHex = warm ? litColorWarm : litColorCool;
          dCtx.fillStyle = litHex;
          dCtx.globalAlpha = 0.35;
          dCtx.fillRect(px + 2, py + 3, pw - 4, ph * 0.65);
          dCtx.globalAlpha = 1;

          eCtx.fillStyle = litHex;
          eCtx.fillRect(px + 3, py + 4, pw - 6, ph * 0.55);
          // Interior floor ceiling light strips
          eCtx.fillStyle = '#ffffff';
          eCtx.fillRect(px + 6, py + 5, pw - 12, 4);
        }
      }
    }

    const mk = (c: HTMLCanvasElement, isColor: boolean) => {
      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      if (isColor) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    return { diff: mk(cDiff, true), emissive: mk(cEm, true), bump: mk(cBump, false) };
  }

  /**
   * Builds a BoxGeometry translated to (x, y, z) whose side face UVs are scaled
   * in exact world meters (tileW x tileH) so skyscraper windows & brick courses
   * NEVER stretch regardless of building height or width!
   */
  private createWorldUvBox(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    tileW: number,
    tileH: number
  ): THREE.BufferGeometry {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    // BoxGeometry face order (4 verts per face): +X, -X, +Y, -Y, +Z, -Z
    const scales: [number, number][] = [
      [d / tileW, h / tileH], // +X
      [d / tileW, h / tileH], // -X
      [w / tileW, d / tileW], // +Y (roof)
      [w / tileW, d / tileW], // -Y
      [w / tileW, h / tileH], // +Z
      [w / tileW, h / tileH]  // -Z
    ];
    for (let f = 0; f < 6; f++) {
      const [su, sv] = scales[f];
      const base = f * 4;
      for (let v = 0; v < 4; v++) {
        uv.setXY(base + v, uv.getX(base + v) * su, uv.getY(base + v) * sv);
      }
    }
    g.translate(x, y, z);
    return g;
  }

  /**
   * Builds GTA 5 PHOTOREALISTIC City Architecture (Zero Kenney cartoon blocks!):
   * - Real Photographed AmbientCG PBR Curtain-Wall Skyscrapers (`facade001`, `facade006`, `facade018`)
   * - Ocean Drive Luxury Miami Glass-Balcony Condo Resorts (`facade019`, `facade006`)
   * - Little Havana & Urban Mid-Rise Brick & Limestone Blocks (`facade020`, `red_brick_03`)
   *   dressed with 3D Iron Fire Escapes (`fire_escape`) & Outdoor AC Units (`aircon`)
   * - World-Meter Tiled UVs merged into ~7 single static draw-call meshes!
   * - Lush Scanned-Grass Central Park with Elm & Sycamore Trees + Granite Walkways
   */
  private buildExtremeRealisticCitySkyline(assets: AssetManager): void {
    const concDiff = assets.pbrConcrete.diff ? assets.pbrConcrete.diff.clone() : null;
    const concNor = assets.pbrConcrete.nor ? assets.pbrConcrete.nor.clone() : null;
    const concRough = assets.pbrConcrete.rough ? assets.pbrConcrete.rough.clone() : null;
    for (const t of [concDiff, concNor, concRough]) {
      if (t) {
        t.repeat.set(3, 3);
        t.needsUpdate = true;
      }
    }
    const concretePbrMat = new THREE.MeshStandardMaterial({
      color: 0xd6dae2,
      map: concDiff,
      normalMap: concNor,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: concRough,
      roughness: 0.74,
      metalness: 0.08
    });

    const granitePodiumMat = new THREE.MeshStandardMaterial({
      color: assets.pbrGranite.diff ? 0xadb4bf : 0x282d38,
      map: assets.pbrGranite.diff,
      normalMap: assets.pbrGranite.nor,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: assets.pbrGranite.rough,
      roughness: 0.42,
      metalness: 0.24,
      envMapIntensity: 1.35
    });

    const brickMat = new THREE.MeshStandardMaterial({
      color: assets.pbrBrick.diff ? 0xd2c4ba : 0x8a483a,
      map: assets.pbrBrick.diff,
      normalMap: assets.pbrBrick.nor,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: assets.pbrBrick.rough,
      roughness: 0.84,
      metalness: 0.04
    });

    const makeFacadeMat = (
      key: 'f001' | 'f006' | 'f018' | 'f019' | 'f020',
      tintHex: number,
      metalness: number,
      roughness: number,
      fallbackTint: string
    ): THREE.MeshStandardMaterial => {
      const f = assets.pbrFacades[key];
      const fallback = !f.diff
        ? this.createArchitecturalCurtainWallMaps(fallbackTint, '#4a5568', '#242c38', '#ffe2ad', '#bceeff')
        : null;
      const mat = new THREE.MeshStandardMaterial({
        color: f.diff ? tintHex : 0xffffff,
        map: f.diff || fallback?.diff || null,
        normalMap: f.nor || null,
        normalScale: new THREE.Vector2(1.2, 1.2),
        bumpMap: !f.nor && fallback ? fallback.bump : null,
        bumpScale: 0.25,
        roughnessMap: f.rough || null,
        metalnessMap: f.metal || null,
        metalness: f.metal ? Math.max(0.75, metalness) : metalness,
        roughness,
        envMapIntensity: 1.75,
        emissiveMap: f.emissive || fallback?.emissive || null,
        emissive: f.emissive || fallback?.emissive ? new THREE.Color(0xffe6b8) : new THREE.Color(0x000000),
        emissiveIntensity: f.emissive || fallback?.emissive ? 0.85 : 0
      });
      if (f.emissive || fallback?.emissive) {
        this.nightWindowMaterials.push(mat);
      }
      return mat;
    };

    const facadeMats = [
      makeFacadeMat('f001', 0xc9dff0, 0.88, 0.22, '#1b4566'), // 0: Corporate Blue Curtain Wall
      makeFacadeMat('f006', 0xe2ece8, 0.82, 0.24, '#234c54'), // 1: Glass & Travertine High-Rise
      makeFacadeMat('f018', 0xd8e0ec, 0.85, 0.2, '#2a364d'),  // 2: Illuminated Night Metro Tower
      makeFacadeMat('f019', 0xf2e8df, 0.72, 0.28, '#3b3240'), // 3: Oceanfront Luxury Condo Tower
      makeFacadeMat('f020', 0xe8ded2, 0.48, 0.42, '#473c35')  // 4: Urban Commercial / Art-Deco Mid-Rise
    ];

    const condoGlassBalconyMat = new THREE.MeshStandardMaterial({
      color: 0x6ac8e2,
      metalness: 0.88,
      roughness: 0.07,
      transparent: true,
      opacity: 0.42,
      envMapIntensity: 1.8
    });

    const hvacMetalMat = new THREE.MeshStandardMaterial({ color: 0x5c6370, metalness: 0.68, roughness: 0.38 });
    const faaBeaconMat = new THREE.MeshStandardMaterial({ color: 0xff1133, emissive: 0xff1133, emissiveIntensity: 3.2 });
    this.neonMaterials.push(faaBeaconMat);

    // Merged static world-UV geometry buckets (1 draw call per architectural material!)
    const facadeGeoBuckets: THREE.BufferGeometry[][] = [[], [], [], [], []];
    const brickGeos: THREE.BufferGeometry[] = [];
    const podiumGeos: THREE.BufferGeometry[] = [];

    const balconySlabMats: THREE.Matrix4[] = [];
    const balconyGlassMats: THREE.Matrix4[] = [];
    const hvacMats: THREE.Matrix4[] = [];
    const spireMats: THREE.Matrix4[] = [];
    const beaconMats: THREE.Matrix4[] = [];
    const fireEscapeMats: THREE.Matrix4[] = [];
    const airconMats: THREE.Matrix4[] = [];

    const hotelSigns = [
      { name: 'OCEAN VIEW RESIDENCES', neon: '#ff2e93' },
      { name: 'VICE PALMS TOWER', neon: '#00f0ff' },
      { name: 'LEONIDA BAY PLAZA', neon: '#ff8c37' },
      { name: 'STARLIGHT SUITES', neon: '#c77dff' }
    ];
    let hotelIdx = 0;

    let seed = 777;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    const dummy = new THREE.Object3D();

    const addGlassHighRise = (
      x: number,
      z: number,
      w: number,
      d: number,
      h: number,
      styleIdx: number,
      withBalconies: boolean
    ) => {
      const podiumH = 6.2;
      const towerH = h - podiumH;
      const bucket = facadeGeoBuckets[styleIdx % facadeGeoBuckets.length];
      const tileW = styleIdx === 4 ? 10 : 14;
      const tileH = styleIdx === 4 ? 10 : 14;

      // 1. Polished Granite Ground-Floor Lobby Podium
      podiumGeos.push(
        this.createWorldUvBox(w + 1.6, podiumH, d + 1.6, x, SIDEWALK_HEIGHT + podiumH * 0.5, z, 4.5, 4.5)
      );

      // 2. Main Photographed PBR Curtain-Wall Shaft (World-Scale Unstretched UVs!)
      bucket.push(
        this.createWorldUvBox(w, towerH, d, x, SIDEWALK_HEIGHT + podiumH + towerH * 0.5, z, tileW, tileH)
      );

      // 3. Architectural Setback Penthouse Tier
      const crownH = 8 + rand() * 8;
      const crownW = w * 0.74;
      const crownD = d * 0.74;
      bucket.push(
        this.createWorldUvBox(crownW, crownH, crownD, x, SIDEWALK_HEIGHT + h + crownH * 0.5, z, tileW, tileH)
      );

      const roofY = SIDEWALK_HEIGHT + h + crownH;

      // 4. Rooftop Mechanical Penthouse + Real 3D AC Units + Spire & FAA Beacon
      dummy.position.set(x + crownW * 0.16, roofY + 1.6, z - crownD * 0.12);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(crownW * 0.34, 3.2, crownD * 0.34);
      dummy.updateMatrix();
      hvacMats.push(dummy.matrix.clone());

      // Real scanned 3D outdoor AC condensers on roof
      dummy.position.set(x - crownW * 0.22, roofY, z + crownD * 0.18);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      airconMats.push(dummy.matrix.clone());

      if (h > 55) {
        const spireH = 14 + rand() * 12;
        dummy.position.set(x, roofY + spireH * 0.5, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.32, spireH, 0.32);
        dummy.updateMatrix();
        spireMats.push(dummy.matrix.clone());

        dummy.position.set(x, roofY + spireH, z);
        dummy.scale.setScalar(0.55);
        dummy.updateMatrix();
        beaconMats.push(dummy.matrix.clone());
      }

      // 5. 3D Wraparound Miami Condo Balconies on Ocean Drive Towers
      if (withBalconies) {
        const floorStep = 4.2;
        for (let fy = SIDEWALK_HEIGHT + podiumH + 3.2; fy < SIDEWALK_HEIGHT + h - 2; fy += floorStep) {
          dummy.position.set(x, fy, z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(w + 2.4, 0.32, d + 2.4);
          dummy.updateMatrix();
          balconySlabMats.push(dummy.matrix.clone());

          dummy.position.set(x, fy + 0.65, z);
          dummy.scale.set(w + 2.35, 1.0, d + 2.35);
          dummy.updateMatrix();
          balconyGlassMats.push(dummy.matrix.clone());
        }
      }

      this.registerBuilding(
        {
          minX: x - (w + 1.6) * 0.5,
          maxX: x + (w + 1.6) * 0.5,
          minZ: z - (d + 1.6) * 0.5,
          maxZ: z + (d + 1.6) * 0.5,
          height: roofY,
          label: withBalconies ? 'Miami Oceanfront Tower' : 'Leonida Financial Tower'
        },
        withBalconies ? '#5a3a70' : '#2a4162'
      );
    };

    const addUrbanMidRise = (x: number, z: number, w: number, d: number, h: number, useBrick: boolean) => {
      const podiumH = 4.5;
      const bodyH = h - podiumH;

      // Ground-floor granite commercial storefront podium
      podiumGeos.push(
        this.createWorldUvBox(w + 0.8, podiumH, d + 0.8, x, SIDEWALK_HEIGHT + podiumH * 0.5, z, 4.0, 4.0)
      );

      // Main brick or Art-Deco limestone commercial shaft
      if (useBrick) {
        brickGeos.push(
          this.createWorldUvBox(w, bodyH, d, x, SIDEWALK_HEIGHT + podiumH + bodyH * 0.5, z, 3.6, 3.6)
        );
      } else {
        facadeGeoBuckets[4].push(
          this.createWorldUvBox(w, bodyH, d, x, SIDEWALK_HEIGHT + podiumH + bodyH * 0.5, z, 11.0, 11.0)
        );
      }

      // Roof concrete parapet lip
      podiumGeos.push(
        this.createWorldUvBox(w + 0.7, 0.9, d + 0.7, x, SIDEWALK_HEIGHT + h + 0.45, z, 4.0, 4.0)
      );

      // Attach real 3D Iron Fire Escape on brick/commercial side walls!
      if (useBrick && h >= 14 && rand() > 0.35) {
        dummy.position.set(x + w * 0.5 + 0.05, SIDEWALK_HEIGHT + 4.8, z);
        dummy.rotation.set(0, Math.PI / 2, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        fireEscapeMats.push(dummy.matrix.clone());
      }

      // Rooftop AC condenser
      dummy.position.set(x + w * 0.2, SIDEWALK_HEIGHT + h + 0.9, z - d * 0.15);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      airconMats.push(dummy.matrix.clone());

      this.registerBuilding(
        {
          minX: x - (w + 0.8) * 0.5,
          maxX: x + (w + 0.8) * 0.5,
          minZ: z - (d + 0.8) * 0.5,
          maxZ: z + (d + 0.8) * 0.5,
          height: SIDEWALK_HEIGHT + h + 0.9,
          label: useBrick ? 'Little Havana Brick Block' : 'Leonida Commercial Mid-Rise'
        },
        useBrick ? '#5c3c3a' : '#3f455c'
      );
    };

    for (let ix = 0; ix < ROAD_COORDS.length - 1; ix++) {
      for (let iz = 0; iz < ROAD_COORDS.length - 1; iz++) {
        const bx = (ROAD_COORDS[ix] + ROAD_COORDS[ix + 1]) * 0.5;
        const bz = (ROAD_COORDS[iz] + ROAD_COORDS[iz + 1]) * 0.5;

        if (bx === -45 && bz === 45) continue; // Vice Customs open drive-in block
        if (bx === 45 && bz === 45) {
          // Lush Scanned-Grass Central Palm & Shade Park with Granite Cross-Walkways!
          const gDiff = assets.pbrGrass.diff ? assets.pbrGrass.diff.clone() : null;
          const gNor = assets.pbrGrass.nor ? assets.pbrGrass.nor.clone() : null;
          const gRough = assets.pbrGrass.rough ? assets.pbrGrass.rough.clone() : null;
          for (const t of [gDiff, gNor, gRough]) {
            if (t) {
              t.repeat.set(16, 16);
              t.needsUpdate = true;
            }
          }
          const park = new THREE.Mesh(
            new THREE.BoxGeometry(62, 0.08, 62),
            new THREE.MeshStandardMaterial({
              color: gDiff ? 0x9ab892 : 0x2e7548,
              map: gDiff,
              normalMap: gNor,
              normalScale: new THREE.Vector2(1.1, 1.1),
              roughnessMap: gRough,
              roughness: 0.9
            })
          );
          park.position.set(bx, SIDEWALK_HEIGHT + 0.04, bz);
          park.receiveShadow = true;
          this.worldGroup.add(park);

          // Granite cross walkways inside park
          const pathNS = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.1, 62.2), granitePodiumMat);
          pathNS.position.set(bx, SIDEWALK_HEIGHT + 0.05, bz);
          pathNS.receiveShadow = true;
          const pathEW = new THREE.Mesh(new THREE.BoxGeometry(62.2, 0.1, 5.2), granitePodiumMat);
          pathEW.position.set(bx, SIDEWALK_HEIGHT + 0.05, bz);
          pathEW.receiveShadow = true;
          this.worldGroup.add(pathNS, pathEW);
          continue;
        }
        if (bx === 135 && bz === -45 && assets.littlestTokyo) {
          this.placeLittlestTokyoLandmark(assets.littlestTokyo, bx, bz);
          continue;
        }

        const isOceanDrive = bx === 135;
        const isDowntown = bx >= -135 && bx <= 45 && bz >= -135 && bz <= 135;

        if (isOceanDrive) {
          const w = 26 + rand() * 8;
          const d = 34 + rand() * 10;
          const h = 38 + rand() * 26;
          addGlassHighRise(bx, bz, w, d, h, hotelIdx % 2 === 0 ? 3 : 1, true);

          const hs = hotelSigns[hotelIdx % hotelSigns.length];
          hotelIdx++;
          const signTex = this.createNeonSignTexture(hs.name, hs.neon);
          const signMat = new THREE.MeshStandardMaterial({
            map: signTex,
            emissiveMap: signTex,
            emissive: 0xffffff,
            emissiveIntensity: 1.65
          });
          this.neonMaterials.push(signMat);
          const sign = new THREE.Mesh(new THREE.BoxGeometry(0.55, 3.6, 17), signMat);
          sign.position.set(bx + w * 0.5 + 1.5, SIDEWALK_HEIGHT + 8.5, bz);
          this.worldGroup.add(sign);
        } else if (isDowntown) {
          const twin = rand() > 0.45;
          if (twin) {
            addGlassHighRise(bx - 15, bz, 22, 28, 50 + rand() * 50, Math.floor(rand() * 3), false);
            addGlassHighRise(bx + 15, bz, 22, 26, 42 + rand() * 44, Math.floor(rand() * 3), false);
          } else {
            addGlassHighRise(bx, bz, 30 + rand() * 8, 30 + rand() * 8, 66 + rand() * 42, Math.floor(rand() * 3), false);
          }
        } else {
          // Outer Districts (Little Havana, Port, Uptown): Realistic Brick & Limestone Mid-Rises
          // + occasional modern glass towers (100% photographed PBR, ZERO cartoon blocks!)
          const spots = [
            { ox: -16.5, oz: -16.5 },
            { ox: 16.5, oz: -16.5 },
            { ox: -16.5, oz: 16.5 },
            { ox: 16.5, oz: 16.5 }
          ];
          for (const sp of spots) {
            if (rand() < 0.16) continue;
            const r = rand();
            if (r < 0.48) {
              addUrbanMidRise(bx + sp.ox, bz + sp.oz, 19 + rand() * 5, 19 + rand() * 5, 14 + rand() * 14, true);
            } else if (r < 0.82) {
              addUrbanMidRise(bx + sp.ox, bz + sp.oz, 20 + rand() * 5, 20 + rand() * 5, 18 + rand() * 16, false);
            } else {
              addGlassHighRise(bx + sp.ox, bz + sp.oz, 21, 21, 28 + rand() * 18, 2 + Math.floor(rand() * 2), false);
            }
          }
        }
      }
    }

    // Merge static world-UV architectural buckets into ~7 draw calls total!
    const emitMerged = (geos: THREE.BufferGeometry[], mat: THREE.Material, castShadow: boolean) => {
      if (geos.length === 0) return;
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) return;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      this.worldGroup.add(mesh);
    };

    for (let i = 0; i < facadeGeoBuckets.length; i++) {
      emitMerged(facadeGeoBuckets[i], facadeMats[i], true);
    }
    emitMerged(brickGeos, brickMat, true);
    emitMerged(podiumGeos, granitePodiumMat, true);

    const emitBoxBatch = (mats: THREE.Matrix4[], mat: THREE.Material, castShadow = false) => {
      if (mats.length === 0) return;
      const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, mats.length);
      inst.castShadow = castShadow;
      inst.receiveShadow = true;
      for (let i = 0; i < mats.length; i++) inst.setMatrixAt(i, mats[i]);
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.worldGroup.add(inst);
    };

    emitBoxBatch(balconySlabMats, concretePbrMat, false);
    emitBoxBatch(balconyGlassMats, condoGlassBalconyMat, false);
    emitBoxBatch(hvacMats, hvacMetalMat, false);
    emitBoxBatch(spireMats, hvacMetalMat, false);
    emitBoxBatch(beaconMats, faaBeaconMat, false);

    // Emit real 3D Iron Fire Escapes & Outdoor HVAC Condensers!
    const feTpl = assets.worldModels.get('fire_escape');
    if (feTpl && fireEscapeMats.length > 0) {
      const s = 9.0 / Math.max(0.1, feTpl.size.y);
      const scaled = fireEscapeMats.map((m) => m.clone().multiply(new THREE.Matrix4().makeScale(s, s, s)));
      this.addInstancedModel(feTpl, scaled, false, false);
    }

    const acTpl = assets.worldModels.get('aircon');
    if (acTpl && airconMats.length > 0) {
      const s = 1.4 / Math.max(0.1, acTpl.size.x);
      const scaled = airconMats.map((m) => m.clone().multiply(new THREE.Matrix4().makeScale(s, s, s)));
      this.addInstancedModel(acTpl, scaled, false, false);
    }
  }

  private placeLittlestTokyoLandmark(
    gltf: { scene: THREE.Group; animations: THREE.AnimationClip[] },
    bx: number,
    bz: number
  ): void {
    const model = gltf.scene;
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const scale = 36 / Math.max(size.x, size.z, 1);
    model.scale.setScalar(scale);
    model.position.set(bx - center.x * scale, SIDEWALK_HEIGHT - box.min.y * scale, bz - center.z * scale);
    // Disable shadow casting on LittlestTokyo's 71 sub-meshes (saves 141K shadow tris/frame!)
    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
    });
    this.littlestTokyoModel = model;
    this.littlestTokyoPos.set(bx, SIDEWALK_HEIGHT, bz);
    this.worldGroup.add(model);

    if (gltf.animations && gltf.animations.length > 0) {
      this.tokyoMixer = new THREE.AnimationMixer(model);
      this.tokyoMixer.clipAction(gltf.animations[0]).play();
    }

    this.registerBuilding(
      {
        minX: bx - 18,
        maxX: bx + 18,
        minZ: bz - 18,
        maxZ: bz + 18,
        height: size.y * scale,
        label: 'Little Tokyo Boardwalk Plaza'
      },
      '#ff4791'
    );
  }

  private buildViceCustomsGarage(assets: AssetManager): void {
    VICE_CUSTOMS_POS.set(-45, SIDEWALK_HEIGHT, 32);

    const g = new THREE.Group();
    g.position.set(-45, SIDEWALK_HEIGHT, 38);

    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x2a2e3c,
      normalMap: assets.pbrConcrete.nor,
      roughness: 0.6,
      metalness: 0.35
    });

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(2, 8, 22), wallMat);
    leftWall.position.set(-10, 4, 0);
    g.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(2, 8, 22), wallMat);
    rightWall.position.set(10, 4, 0);
    g.add(rightWall);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(22, 8, 2), wallMat);
    backWall.position.set(0, 4, 10);
    g.add(backWall);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(22, 1.4, 22), wallMat);
    roof.position.set(0, 8.5, 0);
    g.add(roof);

    const signTex = this.createNeonSignTexture("VICE CUSTOMS // PAY 'N' SPRAY", '#00f0ff');
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: 0xffffff,
      emissiveIntensity: 1.8
    });
    this.neonMaterials.push(signMat);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(19, 3.2, 0.6), signMat);
    sign.position.set(0, 10.6, -10.8);
    g.add(sign);

    const pad = new THREE.Mesh(
      new THREE.RingGeometry(3.2, 4.2, 24),
      new THREE.MeshBasicMaterial({ color: 0x00f0ff, side: THREE.DoubleSide })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(0, 0.06, -4);
    g.add(pad);

    this.worldGroup.add(g);

    this.registerBuilding({ minX: -56, maxX: -54, minZ: 27, maxZ: 49, height: 8, label: 'Vice Customs' }, '#00a8b5');
    this.registerBuilding({ minX: -36, maxX: -34, minZ: 27, maxZ: 49, height: 8, label: 'Vice Customs' }, '#00a8b5');
    this.registerBuilding({ minX: -56, maxX: -34, minZ: 47, maxZ: 49, height: 8, label: 'Vice Customs' }, '#00a8b5');
  }

  private buildStuntRamps(): void {
    const rampConfigs = [
      { x: 206, z: -20, w: 9, l: 16, h: 3.8, dirX: 0, dirZ: -1 },
      { x: 206, z: 95, w: 9, l: 16, h: 3.8, dirX: 1, dirZ: 0 },
      { x: 45, z: 45, w: 10, l: 16, h: 3.6, dirX: 1, dirZ: 0 },
      { x: -180, z: 196, w: 9, l: 16, h: 3.6, dirX: 0, dirZ: 1 }
    ];

    const rampMat = new THREE.MeshStandardMaterial({ color: 0x2c3040, roughness: 0.55, metalness: 0.3 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xff2e93, emissive: 0xff2e93, emissiveIntensity: 1.7 });
    this.neonMaterials.push(stripeMat);

    for (const rc of rampConfigs) {
      const shape = new THREE.Shape();
      shape.moveTo(-rc.l / 2, 0);
      shape.lineTo(rc.l / 2, 0);
      shape.lineTo(rc.l / 2, rc.h);
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, { depth: rc.w, bevelEnabled: false });
      geo.translate(0, 0, -rc.w / 2);
      geo.rotateY(-Math.PI / 2);

      const baseY = getUrbanSurfaceHeight(rc.x, rc.z);
      const mesh = new THREE.Mesh(geo, rampMat);
      mesh.position.set(rc.x, baseY, rc.z);
      const yaw = Math.atan2(rc.dirX, rc.dirZ);
      mesh.rotation.y = yaw;
      mesh.receiveShadow = true;
      this.worldGroup.add(mesh);

      const lip = new THREE.Mesh(new THREE.BoxGeometry(rc.w + 0.2, 0.25, 0.35), stripeMat);
      lip.position.set(rc.x + rc.dirX * (rc.l * 0.5), baseY + rc.h, rc.z + rc.dirZ * (rc.l * 0.5));
      lip.rotation.y = yaw;
      this.worldGroup.add(lip);

      const halfX = Math.abs(rc.dirX) > 0.5 ? rc.l * 0.5 : rc.w * 0.5;
      const halfZ = Math.abs(rc.dirZ) > 0.5 ? rc.l * 0.5 : rc.w * 0.5;
      this.ramps.push({
        minX: rc.x - halfX,
        maxX: rc.x + halfX,
        minZ: rc.z - halfZ,
        maxZ: rc.z + halfZ,
        dirX: rc.dirX,
        dirZ: rc.dirZ,
        length: rc.l,
        maxHeight: rc.h
      });
    }
  }

  private createPierWoodTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#7e5c3e';
    ctx.fillRect(0, 0, 256, 256);
    const planks = 10;
    const ph = 256 / planks;
    for (let i = 0; i < planks; i++) {
      const shade = 115 + ((i * 19) % 28) - 14;
      ctx.fillStyle = `rgb(${shade + 18}, ${shade - 4}, ${shade - 26})`;
      ctx.fillRect(0, i * ph + 2, 256, ph - 3);
      ctx.fillStyle = 'rgba(42, 26, 12, 0.22)';
      ctx.fillRect(0, i * ph, 256, 2);
      ctx.fillStyle = 'rgba(55, 36, 18, 0.16)';
      ctx.fillRect(((i * 73) % 190) + 20, i * ph + 2, 2, ph - 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(6, 16);
    return tex;
  }

  /**
   * Builds two walkable wooden & concrete Vice Marina Boat Piers with mooring docks,
   * seabed pilings, bollards, warm dock lanterns & glowing neon Boat Club archways!
   */
  private buildMarinaPiers(assets: AssetManager): void {
    const deckMat = new THREE.MeshStandardMaterial({
      map: this.createPierWoodTexture(),
      normalMap: assets.pbrConcrete.nor,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.78,
      metalness: 0.06
    });
    const pilingMat = new THREE.MeshStandardMaterial({
      color: 0x3b2c1e,
      normalMap: assets.pbrConcrete.nor,
      roughness: 0.9,
      metalness: 0.04
    });
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x262c38,
      metalness: 0.75,
      roughness: 0.3
    });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xfff0cc,
      emissive: 0xffc66e,
      emissiveIntensity: 2.2
    });
    this.neonMaterials.push(lanternMat);

    const signTex = this.createNeonSignTexture('VICE MARINA // BOAT DOCK', '#00f0ff');
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: 0xffffff,
      emissiveIntensity: 1.85
    });
    this.neonMaterials.push(signMat);

    const buildOnePier = (orientation: 'east' | 'south') => {
      const g = new THREE.Group();
      if (orientation === 'east') {
        // Local +X runs east from x=200..254, centered on z=22
        g.position.set(200, 0, 22);
      } else {
        // Rotate so local +X runs south (+Z) from z=200..254, centered on x=-45
        g.position.set(-45, 0, 200);
        g.rotation.y = -Math.PI / 2;
      }

      // Beach approach ramp (local x: 0..8, y: 0 -> PIER_DECK_Y)
      const rampLen = Math.hypot(8, PIER_DECK_Y);
      const rampSlope = Math.atan2(PIER_DECK_Y, 8);
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(rampLen, 0.22, 8.0), deckMat);
      ramp.position.set(4.0, PIER_DECK_Y * 0.5 - 0.11, 0);
      ramp.rotation.z = rampSlope;
      ramp.receiveShadow = true;
      g.add(ramp);

      // Main boardwalk deck (local x: 8..46, width 8m)
      const walkway = new THREE.Mesh(new THREE.BoxGeometry(38.0, 0.26, 8.0), deckMat);
      walkway.position.set(27.0, PIER_DECK_Y - 0.13, 0);
      walkway.receiveShadow = true;
      walkway.castShadow = true;
      g.add(walkway);

      // T-head mooring dock (local x: 46..54, local z: -18..+18)
      const tHead = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.28, 36.0), deckMat);
      tHead.position.set(50.0, PIER_DECK_Y - 0.14, 0);
      tHead.receiveShadow = true;
      tHead.castShadow = true;
      g.add(tHead);

      // Heavy timber seabed pilings under walkway & T-dock
      const pilingGeo = new THREE.CylinderGeometry(0.24, 0.28, 6.8, 8);
      for (let lx = 10; lx <= 44; lx += 6.5) {
        for (const lz of [-3.6, 3.6]) {
          const p = new THREE.Mesh(pilingGeo, pilingMat);
          p.position.set(lx, PIER_DECK_Y - 3.0, lz);
          g.add(p);
        }
      }
      for (let lz = -16.5; lz <= 16.5; lz += 6.6) {
        for (const lx of [46.5, 53.5]) {
          const p = new THREE.Mesh(pilingGeo, pilingMat);
          p.position.set(lx, PIER_DECK_Y - 3.0, lz);
          g.add(p);
        }
      }

      // Mooring bollards & warm marina lamp posts along walkway & T-head corners
      const bollardGeo = new THREE.CylinderGeometry(0.14, 0.17, 0.55, 8);
      const postGeo = new THREE.CylinderGeometry(0.08, 0.1, 3.1, 6);
      const lampGeo = new THREE.SphereGeometry(0.18, 8, 8);
      for (const lx of [16, 30, 44]) {
        for (const lz of [-3.65, 3.65]) {
          const post = new THREE.Mesh(postGeo, metalMat);
          post.position.set(lx, PIER_DECK_Y + 1.55, lz);
          g.add(post);
          const bulb = new THREE.Mesh(lampGeo, lanternMat);
          bulb.position.set(lx, PIER_DECK_Y + 3.15, lz);
          g.add(bulb);
        }
      }
      for (const lz of [-15, -6, 6, 15]) {
        const bol = new THREE.Mesh(bollardGeo, metalMat);
        bol.position.set(53.4, PIER_DECK_Y + 0.27, lz);
        g.add(bol);
      }

      // Entrance Neon Archway ("VICE MARINA // BOAT DOCK")
      for (const lz of [-3.9, 3.9]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.4, 0.45), metalMat);
        col.position.set(9.0, PIER_DECK_Y + 2.7, lz);
        g.add(col);
      }
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.55, 8.5), signMat);
      sign.position.set(9.0, PIER_DECK_Y + 5.0, 0);
      g.add(sign);

      this.worldGroup.add(g);
    };

    buildOnePier('east');
    buildOnePier('south');

    // Add both Marina Piers to minimap footprints so players spot the boat docks immediately!
    this.buildingFootprints.push(
      { x: 227, z: 22, w: 54, d: 8, color: '#a8845c' },
      { x: 250, z: 22, w: 8, d: 36, color: '#b8946c' },
      { x: -45, z: 227, w: 8, d: 54, color: '#a8845c' },
      { x: -45, z: 250, w: 36, d: 8, color: '#b8946c' }
    );
  }

  private createStreetLightPoolTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255, 214, 145, 0.92)');
    grad.addColorStop(0.42, 'rgba(255, 180, 96, 0.36)');
    grad.addColorStop(1, 'rgba(255, 150, 60, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  private buildStreetFurniturePalmsBoatsAndWildlife(assets: AssetManager): void {
    const palmKeys = ['royal_palm', 'queen_palm', 'coconut_palm', 'date_palm'].filter((k) =>
      assets.worldModels.has(k)
    );
    const palmBatches = new Map<string, THREE.Matrix4[]>();
    for (const k of palmKeys) palmBatches.set(k, []);

    const parkTreeKeys = ['elm_tree', 'sycamore_tree'].filter((k) => assets.worldModels.has(k));
    const parkTreeBatches = new Map<string, THREE.Matrix4[]>();
    for (const k of parkTreeKeys) parkTreeBatches.set(k, []);

    const propBatches = new Map<string, THREE.Matrix4[]>();
    const addProp = (key: string, x: number, z: number, targetH: number, rotY: number) => {
      const tpl = assets.worldModels.get(key);
      if (!tpl) return;
      const y = getUrbanSurfaceHeight(x, z);
      if (y < WATER_LEVEL + 0.08) return;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.setScalar(targetH / Math.max(0.05, tpl.size.y));
      dummy.updateMatrix();
      let list = propBatches.get(key);
      if (!list) {
        list = [];
        propBatches.set(key, list);
      }
      list.push(dummy.matrix.clone());
    };

    const lightPoolMats: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    const addPalm = (x: number, z: number, height: number, rotY: number, speciesIdx: number) => {
      if (palmKeys.length === 0) return;
      const key = palmKeys[Math.abs(speciesIdx) % palmKeys.length];
      const tpl = assets.worldModels.get(key)!;
      const y = getUrbanSurfaceHeight(x, z);
      if (y < WATER_LEVEL + 0.08) return;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.setScalar(height / Math.max(0.05, tpl.size.y));
      dummy.updateMatrix();
      palmBatches.get(key)!.push(dummy.matrix.clone());
    };

    // 1. 360° Island Beaches Real Botanical Palm Ring (4 species — keeping Marina Pier corridors open!)
    for (let t = -255; t <= 175; t += 18) {
      if (Math.abs(t - 22) >= 11) {
        addPalm(196 + (Math.abs(t * 7) % 14), t, 10.2 + (Math.abs(t) % 3), t * 0.5, t);
      }
      addPalm(-286 - (Math.abs(t * 5) % 14), t, 9.8 + (Math.abs(t) % 3), t * 0.7, t + 1);
      addPalm(t, -286 - (Math.abs(t * 3) % 14), 9.4 + (Math.abs(t) % 3), t * 0.6, t + 2);
      if (Math.abs(t - -45) >= 11) {
        addPalm(t, 196 + (Math.abs(t * 11) % 14), 10.0 + (Math.abs(t) % 3), t * 0.4, t + 3);
      }
    }

    // 2. Central Park Lush Elm & Sycamore Shade Canopy + Park Benches & Trash Cans
    if (parkTreeKeys.length > 0) {
      const parkOffsets = [
        [-20, -20],
        [-20, -8],
        [-8, -20],
        [20, -20],
        [20, -8],
        [8, -20],
        [-20, 20],
        [-20, 8],
        [-8, 20],
        [20, 20],
        [20, 8],
        [8, 20]
      ];
      parkOffsets.forEach(([ox, oz], idx) => {
        const key = parkTreeKeys[idx % parkTreeKeys.length];
        const tpl = assets.worldModels.get(key)!;
        dummy.position.set(45 + ox, SIDEWALK_HEIGHT + 0.08, 45 + oz);
        dummy.rotation.set(0, idx * 1.1, 0);
        dummy.scale.setScalar((10.5 + (idx % 3) * 1.4) / Math.max(0.1, tpl.size.y));
        dummy.updateMatrix();
        parkTreeBatches.get(key)!.push(dummy.matrix.clone());
      });
    }
    for (const side of [-1, 1]) {
      addProp('park_bench', 45 + side * 4.5, 45 - 12, 0.95, side > 0 ? -Math.PI / 2 : Math.PI / 2);
      addProp('park_bench', 45 + side * 4.5, 45 + 12, 0.95, side > 0 ? -Math.PI / 2 : Math.PI / 2);
      addProp('trash_can', 45 + side * 4.2, 45 - 16, 1.05, 0);
      addProp('trash_can', 45 + side * 4.2, 45 + 16, 1.05, 0);
    }

    // 3. Boulevard Palms, Real USDcraft Streetlamps (+ Warm Ground Light Pools!) & Dense GTA Sidewalk Props
    let streetCounter = 0;
    for (const rx of [-180, -90, 0, 90, 180]) {
      for (let z = -230; z <= 145; z += 30) {
        if (Math.abs(z % 90) < 15) continue;
        streetCounter++;

        // Boulevard palms on Ocean Drive & Downtown avenues
        if (rx >= -90 && streetCounter % 2 === 0) {
          addPalm(rx + 11.4, z, 9.2 + (streetCounter % 3), rx + z, streetCounter);
          addPalm(rx - 11.4, z + 14, 9.6 + ((streetCounter + 1) % 3), rx - z, streetCounter + 2);
        }

        // USDcraft Streetlamps + Warm Sunset/Night Ground Light Pools on both curbs
        for (const side of [-1, 1]) {
          const lx = rx + side * 10.1;
          const lz = z + 6;
          addProp('street_lamp', lx, lz, 7.2, side > 0 ? -Math.PI / 2 : Math.PI / 2);

          dummy.position.set(rx + side * 8.2, 0.025, lz);
          dummy.rotation.set(-Math.PI / 2, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          lightPoolMats.push(dummy.matrix.clone());
        }

        // Authentic GTA 5 Sidewalk Furniture Mix (Hydrants, Meters, Benches, Trash Cans, Bus Stops, Mailboxes, ATMs, Vending, EV)
        const mod = streetCounter % 6;
        if (mod === 0) {
          addProp('street_hydrant', rx - 10.2, z - 8, 0.95, 0);
          addProp('parking_meter', rx + 9.9, z - 4, 1.35, -Math.PI / 2);
        } else if (mod === 1) {
          addProp('park_bench', rx + 11.2, z, 0.92, -Math.PI / 2);
          addProp('trash_can', rx + 10.6, z + 2.5, 1.05, 0);
        } else if (mod === 2) {
          addProp('bus_stop', rx - 10.6, z + 4, 2.8, Math.PI / 2);
          addProp('mailbox', rx + 10.6, z - 6, 1.3, -Math.PI / 2);
        } else if (mod === 3) {
          addProp('street_sign', rx + 10.2, z + 10, 3.1, 0);
          addProp('parking_meter', rx - 9.9, z - 6, 1.35, Math.PI / 2);
        } else if (mod === 4) {
          addProp('atm', rx - 12.2, z, 2.0, Math.PI / 2);
          addProp('trash_can', rx - 10.4, z - 3, 1.05, 0);
        } else {
          addProp('vending', rx + 12.2, z - 4, 2.1, -Math.PI / 2);
          addProp('ev_charger', rx - 10.3, z + 2, 2.0, Math.PI / 2);
        }
      }
    }

    // Concrete Jersey Barriers & Traffic Cones near Stunt Ramps & Vice Marina Port
    const barrierSpots: [number, number, number][] = [
      [200, -28, 0],
      [212, -28, 0],
      [200, 88, Math.PI / 2],
      [-186, 188, 0],
      [-174, 188, 0],
      [-54, 24, 0],
      [-36, 24, 0]
    ];
    for (const [bx, bz, rot] of barrierSpots) {
      addProp('jersey_barrier', bx, bz, 1.05, rot);
      addProp('traffic_cone', bx + 2.2, bz + 1.1, 0.78, 0);
    }

    // Emit instanced botanical trees (palms cast subtle shadows on beaches & roads!)
    for (const [key, mats] of palmBatches.entries()) {
      const tpl = assets.worldModels.get(key);
      if (tpl && mats.length > 0) this.addInstancedModel(tpl, mats, true, false);
    }
    for (const [key, mats] of parkTreeBatches.entries()) {
      const tpl = assets.worldModels.get(key);
      if (tpl && mats.length > 0) this.addInstancedModel(tpl, mats, true, false);
    }

    // Emit all USDcraft street furniture batches
    for (const [key, mats] of propBatches.entries()) {
      const tpl = assets.worldModels.get(key);
      if (tpl && mats.length > 0) this.addInstancedModel(tpl, mats, false, false);
    }

    // Emit 1 single-draw-call InstancedMesh of warm golden streetlamp ground light pools!
    if (lightPoolMats.length > 0) {
      this.streetLightPoolMat = new THREE.MeshBasicMaterial({
        map: this.createStreetLightPoolTexture(),
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
      });
      const poolInst = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(11.5, 11.5),
        this.streetLightPoolMat,
        lightPoolMats.length
      );
      for (let i = 0; i < lightPoolMats.length; i++) {
        poolInst.setMatrixAt(i, lightPoolMats[i]);
      }
      poolInst.instanceMatrix.needsUpdate = true;
      poolInst.computeBoundingSphere();
      this.worldGroup.add(poolInst);
    }

    // 3. Animated Tropical Pink Flamingo Flock circling above Ocean Beach!
    if (assets.flamingoGltf) {
      for (let i = 0; i < 5; i++) {
        const bird = assets.flamingoGltf.scene.clone(true);
        bird.scale.setScalar(0.022);
        this.worldGroup.add(bird);
        let mixer: THREE.AnimationMixer | null = null;
        if (assets.flamingoGltf.animations.length > 0) {
          mixer = new THREE.AnimationMixer(bird);
          const act = mixer.clipAction(assets.flamingoGltf.animations[0]);
          act.time = i * 0.35;
          act.play();
        }
        this.flamingos.push({
          obj: bird,
          mixer,
          angle: (i / 5) * Math.PI * 2,
          radius: 46 + i * 8,
          height: 22 + i * 3.5,
          speed: 0.24 + i * 0.02
        });
      }
    }
  }

  /**
   * Hardware-instances native untouched GLB meshes using `placementMatrix * part.localMatrix`
   * so quantized UVs, normal maps, and sub-node transforms remain 100% intact!
   */
  private addInstancedModel(
    tpl: InstancedModelTemplate,
    placementMatrices: THREE.Matrix4[],
    castShadow: boolean,
    receiveShadow: boolean
  ): void {
    const combined = new THREE.Matrix4();
    for (const part of tpl.parts) {
      const inst = new THREE.InstancedMesh(part.geometry, part.material, placementMatrices.length);
      inst.castShadow = castShadow;
      inst.receiveShadow = receiveShadow;
      for (let i = 0; i < placementMatrices.length; i++) {
        combined.multiplyMatrices(placementMatrices[i], part.localMatrix);
        inst.setMatrixAt(i, combined);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.worldGroup.add(inst);
    }
  }

  private createNeonSignTexture(text: string, color: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#0d091a';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 112);

    ctx.font = 'bold 42px Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, 256, 68);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private registerBuilding(b: BuildingCollider, minimapColor: string): void {
    this.buildings.push(b);
    this.buildingFootprints.push({
      x: (b.minX + b.maxX) * 0.5,
      z: (b.minZ + b.maxZ) * 0.5,
      w: b.maxX - b.minX,
      d: b.maxZ - b.minZ,
      color: minimapColor
    });

    const minCX = Math.floor(b.minX / this.cellSize);
    const maxCX = Math.floor(b.maxX / this.cellSize);
    const minCZ = Math.floor(b.minZ / this.cellSize);
    const maxCZ = Math.floor(b.maxZ / this.cellSize);
    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cz = minCZ; cz <= maxCZ; cz++) {
        const key = `${cx},${cz}`;
        let list = this.spatialGrid.get(key);
        if (!list) {
          list = [];
          this.spatialGrid.set(key, list);
        }
        list.push(b);
      }
    }
  }

  public isOnPier(x: number, z: number, margin = 0): boolean {
    if (margin === 0) return getPierDeckHeight(x, z) !== null;
    return (
      (z >= 18 - margin && z <= 26 + margin && x >= 200 - margin && x <= 254 + margin) ||
      (x >= 246 - margin && x <= 254 + margin && z >= 4 - margin && z <= 40 + margin) ||
      (x >= -49 - margin && x <= -41 + margin && z >= 200 - margin && z <= 254 + margin) ||
      (z >= 246 - margin && z <= 254 + margin && x >= -63 - margin && x <= -27 + margin)
    );
  }

  public isDryLand(x: number, z: number): boolean {
    return getIslandSDF(x, z) < 12 || getPierDeckHeight(x, z) !== null;
  }

  public resolveBoatCollision(
    x: number,
    z: number,
    radius: number
  ): { x: number; z: number; collided: boolean; normalX: number; normalZ: number } {
    const res = this.resolveCircleCollision(x, z, radius);
    let outX = res.x;
    let outZ = res.z;
    let collided = res.collided;
    let normalX = res.normalX;
    let normalZ = res.normalZ;

    for (const b of PIER_BOAT_COLLIDERS) {
      const closestX = Math.max(b.minX, Math.min(outX, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(outZ, b.maxZ));
      const distX = outX - closestX;
      const distZ = outZ - closestZ;
      const distSq = distX * distX + distZ * distZ;
      if (distSq < radius * radius) {
        collided = true;
        if (distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const nx = distX / dist;
          const nz = distZ / dist;
          const push = radius - dist;
          outX += nx * push;
          outZ += nz * push;
          normalX = nx;
          normalZ = nz;
        } else {
          const dl = Math.abs(outX - b.minX);
          const dr = Math.abs(b.maxX - outX);
          const dt = Math.abs(outZ - b.minZ);
          const db = Math.abs(b.maxZ - outZ);
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) {
            outX = b.minX - radius;
            normalX = -1;
          } else if (m === dr) {
            outX = b.maxX + radius;
            normalX = 1;
          } else if (m === dt) {
            outZ = b.minZ - radius;
            normalZ = -1;
          } else {
            outZ = b.maxZ + radius;
            normalZ = 1;
          }
        }
      }
    }

    return { x: outX, z: outZ, collided, normalX, normalZ };
  }

  public getDistrictName(x: number, z: number): string {
    if (getPierDeckHeight(x, z) !== null) return 'VICE MARINA PIER';
    const sdf = getIslandSDF(x, z);
    if (sdf > 22) return 'ATLANTIC OCEAN';
    if (sdf > 2) return 'LEONIDA BEACHES';
    if (x > 110) return 'OCEAN DRIVE';
    if (z > 150) return 'VICE MARINA & PORT';
    if (x < -140) return 'LITTLE HAVANA';
    if (x >= -65 && x <= -25 && z >= 15 && z <= 55) return 'VICE CUSTOMS';
    return 'DOWNTOWN LEONIDA';
  }

  public getGroundAndRampHeight(
    x: number,
    z: number
  ): { height: number; onRamp: boolean; rampDirX: number; rampDirZ: number; slope: number } {
    const pierH = getPierDeckHeight(x, z);
    const baseH = pierH !== null ? Math.max(getUrbanSurfaceHeight(x, z), pierH) : getUrbanSurfaceHeight(x, z);
    for (const r of this.ramps) {
      if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
        const cx = (r.minX + r.maxX) * 0.5;
        const cz = (r.minZ + r.maxZ) * 0.5;
        const proj = (x - cx) * r.dirX + (z - cz) * r.dirZ;
        const t = THREE.MathUtils.clamp((proj + r.length * 0.5) / r.length, 0, 1);
        return {
          height: baseH + t * r.maxHeight,
          onRamp: true,
          rampDirX: r.dirX,
          rampDirZ: r.dirZ,
          slope: Math.atan2(r.maxHeight, r.length)
        };
      }
    }
    return { height: baseH, onRamp: false, rampDirX: 0, rampDirZ: 0, slope: 0 };
  }

  public resolveCircleCollision(
    x: number,
    z: number,
    radius: number
  ): { x: number; z: number; collided: boolean; normalX: number; normalZ: number } {
    let outX = x;
    let outZ = z;
    let collided = false;
    let normalX = 0;
    let normalZ = 0;

    const maxBound = 900;
    if (outX > maxBound) {
      outX = maxBound;
      collided = true;
      normalX = -1;
    } else if (outX < -maxBound) {
      outX = -maxBound;
      collided = true;
      normalX = 1;
    }
    if (outZ > maxBound) {
      outZ = maxBound;
      collided = true;
      normalZ = -1;
    } else if (outZ < -maxBound) {
      outZ = -maxBound;
      collided = true;
      normalZ = 1;
    }

    const cx = Math.floor(outX / this.cellSize);
    const cz = Math.floor(outZ / this.cellSize);
    const checked = this.collisionChecked;
    checked.clear();

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = this.spatialGrid.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const b of list) {
          if (checked.has(b)) continue;
          checked.add(b);

          const closestX = Math.max(b.minX, Math.min(outX, b.maxX));
          const closestZ = Math.max(b.minZ, Math.min(outZ, b.maxZ));
          const distX = outX - closestX;
          const distZ = outZ - closestZ;
          const distSq = distX * distX + distZ * distZ;

          if (distSq < radius * radius) {
            collided = true;
            if (distSq > 0.00001) {
              const dist = Math.sqrt(distSq);
              const nx = distX / dist;
              const nz = distZ / dist;
              const push = radius - dist;
              outX += nx * push;
              outZ += nz * push;
              normalX = nx;
              normalZ = nz;
            } else {
              const dl = Math.abs(outX - b.minX);
              const dr = Math.abs(b.maxX - outX);
              const dt = Math.abs(outZ - b.minZ);
              const db = Math.abs(b.maxZ - outZ);
              const m = Math.min(dl, dr, dt, db);
              if (m === dl) {
                outX = b.minX - radius;
                normalX = -1;
              } else if (m === dr) {
                outX = b.maxX + radius;
                normalX = 1;
              } else if (m === dt) {
                outZ = b.minZ - radius;
                normalZ = -1;
              } else {
                outZ = b.maxZ + radius;
                normalZ = 1;
              }
            }
          }
        }
      }
    }

    return { x: outX, z: outZ, collided, normalX, normalZ };
  }

  public raycastBuildings(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): number {
    let closest = maxDist;
    const invX = Math.abs(dir.x) > 1e-6 ? 1 / dir.x : 1e9;
    const invY = Math.abs(dir.y) > 1e-6 ? 1 / dir.y : 1e9;
    const invZ = Math.abs(dir.z) > 1e-6 ? 1 / dir.z : 1e9;

    const steps = Math.max(2, Math.ceil(maxDist / this.cellSize) + 1);
    const checked = this.raycastChecked;
    checked.clear();

    for (let s = 0; s <= steps; s++) {
      const dist = (s / steps) * maxDist;
      const sx = origin.x + dir.x * dist;
      const sz = origin.z + dir.z * dist;
      const cx = Math.floor(sx / this.cellSize);
      const cz = Math.floor(sz / this.cellSize);
      const list = this.spatialGrid.get(`${cx},${cz}`);
      if (!list) continue;
      for (const b of list) {
        if (checked.has(b)) continue;
        checked.add(b);

        const t1 = (b.minX - origin.x) * invX;
        const t2 = (b.maxX - origin.x) * invX;
        const t3 = (0 - origin.y) * invY;
        const t4 = (b.height - origin.y) * invY;
        const t5 = (b.minZ - origin.z) * invZ;
        const t6 = (b.maxZ - origin.z) * invZ;

        const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4), Math.min(t5, t6));
        const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4), Math.max(t5, t6));
        if (tmax >= 0 && tmin <= tmax && tmin > 0 && tmin < closest) {
          closest = tmin;
        }
      }
    }
    return closest;
  }

  public getTrafficLightState(rx: number, rz: number): IntersectionLightState | undefined {
    return this.intersectionLights.get(`${rx},${rz}`);
  }
}
