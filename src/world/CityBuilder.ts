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
export const VICE_CUSTOMS_POS = new THREE.Vector3(-45, SIDEWALK_HEIGHT, 32);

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

interface FloatingBoat {
  obj: THREE.Object3D;
  baseY: number;
  phase: number;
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
  private oceanUniforms!: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uShallowColor: { value: THREE.Color };
    uDeepColor: { value: THREE.Color };
    uSkyColor: { value: THREE.Color };
    uNormalMap: { value: THREE.Texture };
  };
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private neonMaterials: THREE.MeshStandardMaterial[] = [];
  private nightWindowMaterials: THREE.MeshStandardMaterial[] = [];

  private floatingBoats: FloatingBoat[] = [];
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
    this.buildIslandTerrainAndSinglePassOcean(assets.waterNormals);
    this.buildRealisticPbrRoadsAndCurbs(assets);
    this.buildInstancedTrafficLights();
    this.buildExtremeRealisticCitySkyline(assets);
    this.buildViceCustomsGarage(assets);
    this.buildStuntRamps();
    this.buildStreetFurniturePalmsBoatsAndWildlife(assets);
    this.applyTimeOfDay('sunset');
  }

  private setupSkyAndLighting(scene: THREE.Scene): void {
    this.sky = new Sky();
    this.sky.scale.setScalar(680);
    scene.add(this.sky);

    this.hemiLight = new THREE.HemisphereLight(0xffb899, 0x262945, 0.92);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffae70, 2.45);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 280;
    const d = 85;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0006;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);
  }

  public updateSunTarget(playerPos: THREE.Vector3): void {
    const sx = Math.round(playerPos.x * 0.5) * 2;
    const sz = Math.round(playerPos.z * 0.5) * 2;
    this.sky.position.set(sx, 0, sz);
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
      if (this.oceanUniforms) {
        this.oceanUniforms.uShallowColor.value.setHex(0x1698a6);
        this.oceanUniforms.uDeepColor.value.setHex(0x093556);
        this.oceanUniforms.uSkyColor.value.setHex(0xff926b);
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
      if (this.oceanUniforms) {
        this.oceanUniforms.uShallowColor.value.setHex(0x0a4966);
        this.oceanUniforms.uDeepColor.value.setHex(0x031122);
        this.oceanUniforms.uSkyColor.value.setHex(0x28204d);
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
      if (this.oceanUniforms) {
        this.oceanUniforms.uShallowColor.value.setHex(0x12c2cf);
        this.oceanUniforms.uDeepColor.value.setHex(0x005c8a);
        this.oceanUniforms.uSkyColor.value.setHex(0x88d4ff);
      }
    }

    const phi = THREE.MathUtils.degToRad(90 - elevation);
    const theta = THREE.MathUtils.degToRad(azimuth);
    this.sunPosition.setFromSphericalCoords(1, phi, theta);
    uniforms['sunPosition'].value.copy(this.sunPosition);

    if (this.oceanUniforms) {
      this.oceanUniforms.uSunDir.value.copy(this.sunPosition).normalize();
      this.oceanUniforms.uSunColor.value.copy(this.sunLight.color);
    }

    for (const mat of this.neonMaterials) {
      mat.emissiveIntensity = neonEmissive;
    }
    for (const mat of this.nightWindowMaterials) {
      mat.emissiveIntensity = winEmissive;
    }
  }

  public cycleTimeOfDay(): TimeOfDayPreset {
    const order: TimeOfDayPreset[] = ['sunset', 'night', 'noon'];
    const next = order[(order.indexOf(this.timeOfDay) + 1) % order.length];
    this.applyTimeOfDay(next);
    return next;
  }

  private buildIslandTerrainAndSinglePassOcean(waterNormals: THREE.Texture | null): void {
    const segs = 110;
    const terrainSize = 680;
    const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs);
    terrainGeo.rotateX(-Math.PI / 2);

    const pos = terrainGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const colUrban = new THREE.Color(0x282b33);
    const colGrass = new THREE.Color(0x3a7a4a);
    const colSand = new THREE.Color(0xe6c88d);
    const colWetSand = new THREE.Color(0x9e8256);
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
      roughness: 0.92,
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
      uShallowColor: { value: new THREE.Color(0x1698a6) },
      uDeepColor: { value: new THREE.Color(0x093556) },
      uSkyColor: { value: new THREE.Color(0xff926b) },
      uNormalMap: { value: normals }
    };

    const oceanMat = new THREE.ShaderMaterial({
      uniforms: this.oceanUniforms,
      transparent: true,
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float wave = sin(wp.x * 0.045 + uTime * 1.4) * 0.12 + cos(wp.z * 0.052 + uTime * 1.1) * 0.10;
          wp.y += wave;
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uShallowColor;
        uniform vec3 uDeepColor;
        uniform vec3 uSkyColor;
        uniform sampler2D uNormalMap;
        varying vec3 vWorldPos;

        float islandSdf(vec2 p) {
          vec2 q = abs(p - vec2(-45.0, -45.0)) - vec2(212.0, 212.0);
          return length(max(q, 0.0)) - 38.0;
        }

        void main() {
          vec2 uv1 = vWorldPos.xz * 0.018 + vec2(uTime * 0.025, uTime * 0.018);
          vec2 uv2 = vWorldPos.xz * 0.031 - vec2(uTime * 0.021, -uTime * 0.028);
          vec3 n1 = texture2D(uNormalMap, uv1).rgb * 2.0 - 1.0;
          vec3 n2 = texture2D(uNormalMap, uv2).rgb * 2.0 - 1.0;
          vec3 N = normalize(vec3((n1.x + n2.x) * 0.45, 2.2, (n1.y + n2.y) * 0.45));

          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);

          float sdf = islandSdf(vWorldPos.xz);
          float coastT = clamp((sdf - 16.0) / 55.0, 0.0, 1.0);
          vec3 waterBase = mix(uShallowColor, uDeepColor, coastT);

          float foamBand = 1.0 - smoothstep(14.0, 26.0, sdf);
          float foamRipple = sin(sdf * 0.85 - uTime * 2.8 + n1.x * 2.0) * 0.5 + 0.5;
          float foam = foamBand * smoothstep(0.45, 0.9, foamRipple) * 0.65;

          vec3 H = normalize(uSunDir + V);
          float spec = pow(max(dot(N, H), 0.0), 96.0) * 1.45;

          vec3 col = mix(waterBase, uSkyColor, clamp(fresnel * 0.68, 0.0, 0.72));
          col += uSunColor * spec;
          col = mix(col, vec3(0.95, 0.98, 1.0), foam);

          float alpha = mix(0.76, 0.96, coastT);
          gl_FragColor = vec4(col, alpha);
        }
      `
    });

    const oceanGeo = new THREE.PlaneGeometry(2400, 2400, 32, 32);
    oceanGeo.rotateX(-Math.PI / 2);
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
   * LASER-FLAT (y = 0.000m) PHOTOREALISTIC SCANNED POLY HAVEN PBR ROADS,
   * SINGLE-DRAW-CALL REFLECTIVE ROAD MARKINGS & +0.150m GRANITE-CURBED SIDEWALKS!
   */
  private buildRealisticPbrRoadsAndCurbs(assets: AssetManager): void {
    const minCoord = ROAD_COORDS[0];
    const maxCoord = ROAD_COORDS[ROAD_COORDS.length - 1];
    const totalLen = maxCoord - minCoord + ROAD_WIDTH; // 468m
    const midCoord = (minCoord + maxCoord) * 0.5; // -45m

    // 1. Scanned Poly Haven 1K PBR Asphalt Material (Merged into 1 SINGLE DRAW CALL!)
    const asphaltMat = new THREE.MeshStandardMaterial({
      color: assets.pbrAsphalt.diff ? 0x9aa0aa : 0x262930,
      map: assets.pbrAsphalt.diff,
      normalMap: assets.pbrAsphalt.nor,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: assets.pbrAsphalt.rough,
      roughness: 0.78,
      metalness: 0.08,
      envMapIntensity: 1.15
    });

    const scaleUV = (geo: THREE.BufferGeometry, repU: number, repV: number) => {
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * repU, uv.getY(i) * repV);
      }
    };

    const asphaltGeos: THREE.BufferGeometry[] = [];

    // 6 continuous North-South avenues flush at y = 0.000m
    for (const rx of ROAD_COORDS) {
      const g = new THREE.PlaneGeometry(ROAD_WIDTH, totalLen);
      g.rotateX(-Math.PI / 2);
      scaleUV(g, 3, totalLen / 6);
      g.translate(rx, 0.0, midCoord);
      asphaltGeos.push(g);
    }

    // 30 East-West road spans strictly between NS avenues (zero overlapping asphalt at intersections!)
    for (const rz of ROAD_COORDS) {
      for (let ix = 0; ix < ROAD_COORDS.length - 1; ix++) {
        const spanMidX = (ROAD_COORDS[ix] + ROAD_COORDS[ix + 1]) * 0.5;
        const g = new THREE.PlaneGeometry(72, ROAD_WIDTH);
        g.rotateX(-Math.PI / 2);
        scaleUV(g, 72 / 6, 3);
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

    // 2. Crisp Reflective Road Markings (Double-Yellow Centerlines, Dashed White Lanes,
    //    Solid Shoulder Lines, Stop Bars & Continental Zebra Crosswalks) — ONLY 2 DRAW CALLS!
    const yellowGeos: THREE.BufferGeometry[] = [];
    const whiteGeos: THREE.BufferGeometry[] = [];

    const addRect = (arr: THREE.BufferGeometry[], x: number, z: number, w: number, d: number) => {
      const g = new THREE.PlaneGeometry(w, d);
      g.rotateX(-Math.PI / 2);
      g.translate(x, 0.005, z);
      arr.push(g);
    };

    // North-South span markings + Traffic Lane Graph
    for (const rx of ROAD_COORDS) {
      for (let iz = 0; iz < ROAD_COORDS.length - 1; iz++) {
        const zA = ROAD_COORDS[iz];
        const zB = ROAD_COORDS[iz + 1];
        const spanMidZ = (zA + zB) * 0.5;
        const lineLen = 64.0; // Stops cleanly before intersections!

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

        // Stop bars across approaching right-hand lanes before crosswalks
        addRect(whiteGeos, rx - 4.4, zB - 12.6, 7.6, 0.48); // Southbound (+Z) stop bar
        addRect(whiteGeos, rx + 4.4, zA + 12.6, 7.6, 0.48); // Northbound (-Z) stop bar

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

    // East-West span markings + Traffic Lane Graph
    for (const rz of ROAD_COORDS) {
      for (let ix = 0; ix < ROAD_COORDS.length - 1; ix++) {
        const xA = ROAD_COORDS[ix];
        const xB = ROAD_COORDS[ix + 1];
        const spanMidX = (xA + xB) * 0.5;
        const lineLen = 64.0;

        addRect(yellowGeos, spanMidX, rz - 0.14, lineLen, 0.13);
        addRect(yellowGeos, spanMidX, rz + 0.14, lineLen, 0.13);

        addRect(whiteGeos, spanMidX, rz - 8.5, lineLen, 0.14);
        addRect(whiteGeos, spanMidX, rz + 8.5, lineLen, 0.14);

        for (let x = xA + 15.5; x <= xB - 15.5; x += 7.0) {
          addRect(whiteGeos, x, rz - 4.4, 3.2, 0.13);
          addRect(whiteGeos, x, rz + 4.4, 3.2, 0.13);
        }

        addRect(whiteGeos, xB - 12.6, rz + 4.4, 0.48, 7.6); // Eastbound (+X) stop bar
        addRect(whiteGeos, xA + 12.6, rz - 4.4, 0.48, 7.6); // Westbound (-X) stop bar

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

    // Continental Zebra Crosswalks at all 36 Intersections (merged into whiteGeos!)
    for (const rx of ROAD_COORDS) {
      for (const rz of ROAD_COORDS) {
        this.intersectionLights.set(`${rx},${rz}`, {
          x: rx,
          z: rz,
          nsPhase: 'green',
          ewPhase: 'red'
        });

        for (let s = -7.0; s <= 7.0; s += 1.75) {
          if (rz < maxCoord) addRect(whiteGeos, rx + s, rz + 10.6, 0.62, 2.5);
          if (rz > minCoord) addRect(whiteGeos, rx + s, rz - 10.6, 0.62, 2.5);
          if (rx < maxCoord) addRect(whiteGeos, rx + 10.6, rz + s, 2.5, 0.62);
          if (rx > minCoord) addRect(whiteGeos, rx - 10.6, rz + s, 2.5, 0.62);
        }
      }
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
          roughness: 0.48,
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
          color: 0xdce2eb,
          roughness: 0.52,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2
        })
      );
      wm.receiveShadow = true;
      this.worldGroup.add(wm);
    }

    // 3. Raised Beveled Granite Curbs + Scanned Concrete Paver Sidewalks (top Y = +0.150m EXACT!)
    const curbGeo = new THREE.BoxGeometry(72.0, SIDEWALK_HEIGHT, 72.0);
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x6b707c, roughness: 0.68, metalness: 0.08 });
    const curbInst = new THREE.InstancedMesh(curbGeo, curbMat, 25);
    curbInst.receiveShadow = true;

    const pavDiff = assets.pbrPavement.diff ? assets.pbrPavement.diff.clone() : null;
    const pavNor = assets.pbrPavement.nor ? assets.pbrPavement.nor.clone() : null;
    const pavRough = assets.pbrPavement.rough ? assets.pbrPavement.rough.clone() : null;
    for (const t of [pavDiff, pavNor, pavRough]) {
      if (t) {
        t.repeat.set(16, 16);
        t.needsUpdate = true;
      }
    }

    const paverGeo = new THREE.PlaneGeometry(71.1, 71.1);
    paverGeo.rotateX(-Math.PI / 2);
    const paverMat = new THREE.MeshStandardMaterial({
      color: pavDiff ? 0xcbd0d8 : 0x8e939e,
      map: pavDiff,
      normalMap: pavNor,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: pavRough,
      roughness: 0.82
    });
    const paverInst = new THREE.InstancedMesh(paverGeo, paverMat, 25);
    paverInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let ix = 0; ix < ROAD_COORDS.length - 1; ix++) {
      for (let iz = 0; iz < ROAD_COORDS.length - 1; iz++) {
        const bx = (ROAD_COORDS[ix] + ROAD_COORDS[ix + 1]) * 0.5;
        const bz = (ROAD_COORDS[iz] + ROAD_COORDS[iz + 1]) * 0.5;

        dummy.position.set(bx, SIDEWALK_HEIGHT * 0.5, bz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        curbInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(bx, SIDEWALK_HEIGHT + 0.002, bz);
        dummy.updateMatrix();
        paverInst.setMatrixAt(idx, dummy.matrix);
        idx++;
      }
    }
    this.worldGroup.add(curbInst, paverInst);
  }

  private buildInstancedTrafficLights(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2f343f, metalness: 0.78, roughness: 0.3 });
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x14161d, roughness: 0.6 });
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

  public updateEnvironment(dt: number, playerPos?: THREE.Vector3): void {
    if (this.oceanUniforms) this.oceanUniforms.uTime.value += dt;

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
    for (const b of this.floatingBoats) {
      b.obj.position.y = b.baseY + Math.sin(t * 1.4 + b.phase) * 0.22;
      b.obj.rotation.z = Math.sin(t * 1.1 + b.phase) * 0.04;
    }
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
   * Builds EXTREME REALISTIC City Architecture:
   * - Towering HDR-reflective Mirror-Glass Curtain-Wall Corporate Skyscrapers
   * - Miami Oceanfront Luxury Condo Towers with 3D Wraparound Glass Balconies
   * - Real NVIDIA SimReady / Open-Source PBR Buildings (`real_bld_0..10.glb`)
   * - LittlestTokyo.glb Detailed Architectural Plaza
   */
  private buildExtremeRealisticCitySkyline(assets: AssetManager): void {
    // Architectural Scanned Concrete Podium & Pilaster Material (Poly Haven concrete_layers_02!)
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
      color: 0xd8dce3,
      map: concDiff,
      normalMap: concNor,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: concRough,
      roughness: 0.75,
      metalness: 0.08
    });

    const darkGraniteMat = new THREE.MeshStandardMaterial({
      color: 0x262b35,
      normalMap: concNor,
      roughness: 0.42,
      metalness: 0.25
    });

    // 3 Distinct Photorealistic Mirror-Glass Curtain-Wall Skyscraper Materials!
    const glassStyles = [
      this.createArchitecturalCurtainWallMaps('#1b4566', '#4a5568', '#242c38', '#ffe2ad', '#bceeff'), // Sapphire Glass Tower
      this.createArchitecturalCurtainWallMaps('#234c54', '#718096', '#2d3748', '#ffd99e', '#d6f5ff'), // Emerald Teal Glass Tower
      this.createArchitecturalCurtainWallMaps('#3b3240', '#5a5560', '#2b2530', '#ffd2a6', '#e2d9ff')  // Bronze Sunset Glass Tower
    ];

    const glassTowerMats = glassStyles.map((st) => {
      const m = new THREE.MeshStandardMaterial({
        map: st.diff,
        emissiveMap: st.emissive,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.65,
        bumpMap: st.bump,
        bumpScale: 0.28,
        metalness: 0.86,
        roughness: 0.09,
        envMapIntensity: 1.85
      });
      this.nightWindowMaterials.push(m);
      return m;
    });

    const condoGlassBalconyMat = new THREE.MeshStandardMaterial({
      color: 0x66c4dc,
      metalness: 0.85,
      roughness: 0.08,
      transparent: true,
      opacity: 0.42,
      envMapIntensity: 1.7
    });

    const hvacMetalMat = new THREE.MeshStandardMaterial({ color: 0x5c6370, metalness: 0.65, roughness: 0.4 });
    const faaBeaconMat = new THREE.MeshStandardMaterial({ color: 0xff1133, emissive: 0xff1133, emissiveIntensity: 3.0 });
    this.neonMaterials.push(faaBeaconMat);

    // Collect instanced matrices for glass skyscraper tiers, rooftop HVAC, spires, balconies, and real GLB buildings!
    const realBldKeys = Array.from({ length: 11 }, (_, i) => `real_bld_${i}`).filter((k) => assets.worldModels.has(k));
    const realBldMatrices = new Map<string, THREE.Matrix4[]>();
    const glassTowerMatrices: THREE.Matrix4[][] = [[], [], []];
    const balconySlabMats: THREE.Matrix4[] = [];
    const balconyGlassMats: THREE.Matrix4[] = [];
    const hvacMats: THREE.Matrix4[] = [];
    const spireMats: THREE.Matrix4[] = [];
    const beaconMats: THREE.Matrix4[] = [];
    const podiumMats: THREE.Matrix4[] = [];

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

    const addGlassHighRise = (x: number, z: number, w: number, d: number, h: number, styleIdx: number, withBalconies: boolean) => {
      const podiumH = 6.0;
      const towerH = h - podiumH;
      const glassBucket = glassTowerMatrices[styleIdx % glassTowerMatrices.length];

      // 1. Ground-Floor Granite/Concrete Lobby Podium
      dummy.position.set(x, SIDEWALK_HEIGHT + podiumH * 0.5, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(w + 1.4, podiumH, d + 1.4);
      dummy.updateMatrix();
      podiumMats.push(dummy.matrix.clone());

      // 2. Main Reflective Curtain-Wall Tower Shaft (batched into 3 hardware InstancedMeshes!)
      dummy.position.set(x, SIDEWALK_HEIGHT + podiumH + towerH * 0.5, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(w, towerH, d);
      dummy.updateMatrix();
      glassBucket.push(dummy.matrix.clone());

      // 3. Setback Penthouse Tier (batched into the same glass InstancedMesh!)
      const crownH = 8 + rand() * 8;
      const crownW = w * 0.74;
      const crownD = d * 0.74;
      dummy.position.set(x, SIDEWALK_HEIGHT + h + crownH * 0.5, z);
      dummy.scale.set(crownW, crownH, crownD);
      dummy.updateMatrix();
      glassBucket.push(dummy.matrix.clone());

      const roofY = SIDEWALK_HEIGHT + h + crownH;

      // 4. 3D Rooftop Mechanical HVAC Box + Communications Spire + Red Aviation Beacon
      dummy.position.set(x + crownW * 0.16, roofY + 1.6, z - crownD * 0.12);
      dummy.scale.set(crownW * 0.36, 3.2, crownD * 0.36);
      dummy.updateMatrix();
      hvacMats.push(dummy.matrix.clone());

      if (h > 55) {
        const spireH = 14 + rand() * 12;
        dummy.position.set(x, roofY + spireH * 0.5, z);
        dummy.scale.set(0.32, spireH, 0.32);
        dummy.updateMatrix();
        spireMats.push(dummy.matrix.clone());

        dummy.position.set(x, roofY + spireH, z);
        dummy.scale.setScalar(0.55);
        dummy.updateMatrix();
        beaconMats.push(dummy.matrix.clone());
      }

      // 5. 3D Wraparound Miami Condo Balconies on Ocean Drive Towers!
      if (withBalconies) {
        const floorStep = 4.2;
        for (let fy = SIDEWALK_HEIGHT + podiumH + 3.2; fy < SIDEWALK_HEIGHT + h - 2; fy += floorStep) {
          dummy.position.set(x, fy, z);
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
          minX: x - (w + 1.4) * 0.5,
          maxX: x + (w + 1.4) * 0.5,
          minZ: z - (d + 1.4) * 0.5,
          maxZ: z + (d + 1.4) * 0.5,
          height: roofY,
          label: withBalconies ? 'Miami Oceanfront Tower' : 'Leonida Financial Tower'
        },
        withBalconies ? '#5a3a70' : '#2a4162'
      );
    };

    const addRealGlbBuilding = (key: string, x: number, z: number, targetFootprint: number, rotY: number) => {
      const tpl = assets.worldModels.get(key);
      if (!tpl) return;
      // Preserve natural realistic architectural aspect ratio (uniform scaling!)
      const maxHoriz = Math.max(tpl.size.x, tpl.size.z, 0.1);
      const uniformScale = targetFootprint / maxHoriz;
      const finalW = tpl.size.x * uniformScale;
      const finalH = tpl.size.y * uniformScale;
      const finalD = tpl.size.z * uniformScale;

      dummy.position.set(x, SIDEWALK_HEIGHT, z);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.setScalar(uniformScale);
      dummy.updateMatrix();

      let list = realBldMatrices.get(key);
      if (!list) {
        list = [];
        realBldMatrices.set(key, list);
      }
      list.push(dummy.matrix.clone());

      const effW = Math.abs(Math.sin(rotY)) > 0.5 ? finalD : finalW;
      const effD = Math.abs(Math.sin(rotY)) > 0.5 ? finalW : finalD;
      this.registerBuilding(
        {
          minX: x - effW * 0.5,
          maxX: x + effW * 0.5,
          minZ: z - effD * 0.5,
          maxZ: z + effD * 0.5,
          height: finalH,
          label: 'Leonida Commercial Block'
        },
        '#3f3c54'
      );
    };

    for (let ix = 0; ix < ROAD_COORDS.length - 1; ix++) {
      for (let iz = 0; iz < ROAD_COORDS.length - 1; iz++) {
        const bx = (ROAD_COORDS[ix] + ROAD_COORDS[ix + 1]) * 0.5;
        const bz = (ROAD_COORDS[iz] + ROAD_COORDS[iz + 1]) * 0.5;

        if (bx === -45 && bz === 45) continue; // Vice Customs open drive-in block
        if (bx === 45 && bz === 45) {
          // Central Palm Park
          const park = new THREE.Mesh(
            new THREE.BoxGeometry(62, 0.08, 62),
            new THREE.MeshStandardMaterial({ color: 0x2e7548, roughness: 0.92 })
          );
          park.position.set(bx, SIDEWALK_HEIGHT + 0.04, bz);
          park.receiveShadow = true;
          this.worldGroup.add(park);
          continue;
        }
        if (bx === 135 && bz === -45 && assets.littlestTokyo) {
          this.placeLittlestTokyoLandmark(assets.littlestTokyo, bx, bz);
          continue;
        }

        const isOceanDrive = bx === 135;
        const isDowntown = bx >= -135 && bx <= 45 && bz >= -135 && bz <= 135;

        if (isOceanDrive) {
          // Luxury Oceanfront Miami Glass Balcony Condo High-Rises + Neon Signage!
          const w = 26 + rand() * 8;
          const d = 34 + rand() * 10;
          const h = 36 + rand() * 26;
          addGlassHighRise(bx, bz, w, d, h, hotelIdx, true);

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
          // Towering Mirror-Glass Financial Skyscrapers + Street-Level Realistic GLB Storefronts!
          const twin = rand() > 0.45;
          if (twin) {
            addGlassHighRise(bx - 15, bz, 22, 28, 48 + rand() * 48, Math.floor(rand() * 3), false);
            addGlassHighRise(bx + 15, bz, 22, 26, 40 + rand() * 44, Math.floor(rand() * 3), false);
          } else {
            addGlassHighRise(bx, bz, 30 + rand() * 8, 30 + rand() * 8, 62 + rand() * 42, Math.floor(rand() * 3), false);
          }
        } else {
          // Outer Districts: Real Downloaded Open-Source PBR Urban Buildings (`real_bld_0..10`)
          // paired with occasional mid-rise glass office towers!
          const spots = [
            { ox: -16, oz: -16 },
            { ox: 16, oz: -16 },
            { ox: -16, oz: 16 },
            { ox: 16, oz: 16 }
          ];
          for (const sp of spots) {
            if (rand() < 0.18) continue;
            if (realBldKeys.length > 0 && rand() > 0.22) {
              const key = realBldKeys[Math.floor(rand() * realBldKeys.length)];
              const rot = Math.floor(rand() * 4) * (Math.PI / 2);
              addRealGlbBuilding(key, bx + sp.ox, bz + sp.oz, 20 + rand() * 6, rot);
            } else {
              addGlassHighRise(bx + sp.ox, bz + sp.oz, 20, 20, 24 + rand() * 20, Math.floor(rand() * 3), false);
            }
          }
        }
      }
    }

    // Emit single hardware-instanced batches for all architectural detail elements!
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

    for (let gi = 0; gi < glassTowerMatrices.length; gi++) {
      emitBoxBatch(glassTowerMatrices[gi], glassTowerMats[gi], true);
    }
    emitBoxBatch(podiumMats, darkGraniteMat, true);
    emitBoxBatch(balconySlabMats, concretePbrMat, false);
    emitBoxBatch(balconyGlassMats, condoGlassBalconyMat, false);
    emitBoxBatch(hvacMats, hvacMetalMat, false);
    emitBoxBatch(spireMats, hvacMetalMat, false);
    emitBoxBatch(beaconMats, faaBeaconMat, false);

    // Emit native-attribute instanced meshes for all downloaded real open-source PBR buildings!
    for (const [key, mats] of realBldMatrices.entries()) {
      const tpl = assets.worldModels.get(key);
      if (tpl && mats.length > 0) {
        this.addInstancedModel(tpl, mats, true, true);
      }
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

  private buildStreetFurniturePalmsBoatsAndWildlife(assets: AssetManager): void {
    const palmBend = assets.worldModels.get('palm_bend');
    const palmTall = assets.worldModels.get('palm_tall');
    const hydrant = assets.worldModels.get('street_hydrant');
    const streetLamp = assets.worldModels.get('street_lamp');

    const bendMats: THREE.Matrix4[] = [];
    const tallMats: THREE.Matrix4[] = [];
    const hydrantMats: THREE.Matrix4[] = [];
    const lampMats: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    const addPalm = (x: number, z: number, height: number, rotY: number, useBend: boolean) => {
      const tpl = useBend ? palmBend : palmTall;
      if (!tpl) return;
      const y = getUrbanSurfaceHeight(x, z);
      if (y < WATER_LEVEL + 0.08) return;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.setScalar(height / Math.max(0.01, tpl.size.y));
      dummy.updateMatrix();
      if (useBend) bendMats.push(dummy.matrix.clone());
      else tallMats.push(dummy.matrix.clone());
    };

    // 1. 360° Island Beaches Palm Ring
    for (let t = -255; t <= 175; t += 20) {
      addPalm(196 + (Math.abs(t * 7) % 12), t, 9.2, t * 0.5, t % 40 === 0);
      addPalm(-286 - (Math.abs(t * 5) % 12), t, 8.8, t * 0.7, t % 40 !== 0);
      addPalm(t, -286 - (Math.abs(t * 3) % 12), 8.6, t * 0.6, t % 40 === 0);
      addPalm(t, 196 + (Math.abs(t * 11) % 12), 9.0, t * 0.4, t % 40 !== 0);
    }

    // 2. Sidewalk Boulevard Palms, Realistic Streetlamps & Fire Hydrants
    for (const rx of [-180, -90, 0, 90, 180]) {
      for (let z = -230; z <= 145; z += 45) {
        if (Math.abs(z % 90) < 16) continue;
        if (rx >= -90) {
          addPalm(rx + 11.4, z, 8.2, rx + z, true);
          addPalm(rx - 11.4, z + 18, 8.6, rx - z, false);
        }

        // Realistic Streetlamps on sidewalks
        if (streetLamp) {
          for (const side of [-1, 1]) {
            const lx = rx + side * 10.1;
            const ly = getUrbanSurfaceHeight(lx, z + 8);
            dummy.position.set(lx, ly, z + 8);
            dummy.rotation.set(0, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
            dummy.scale.setScalar(6.5 / Math.max(0.01, streetLamp.size.y));
            dummy.updateMatrix();
            lampMats.push(dummy.matrix.clone());
          }
        }

        // Realistic Fire Hydrants near corners
        if (hydrant && z % 90 !== 0) {
          const hx = rx - 10.2;
          const hy = getUrbanSurfaceHeight(hx, z - 12);
          dummy.position.set(hx, hy, z - 12);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(0.95 / Math.max(0.01, hydrant.size.y));
          dummy.updateMatrix();
          hydrantMats.push(dummy.matrix.clone());
        }
      }
    }

    if (palmBend && bendMats.length > 0) this.addInstancedModel(palmBend, bendMats, false, false);
    if (palmTall && tallMats.length > 0) this.addInstancedModel(palmTall, tallMats, false, false);
    if (streetLamp && lampMats.length > 0) this.addInstancedModel(streetLamp, lampMats, false, false);
    if (hydrant && hydrantMats.length > 0) this.addInstancedModel(hydrant, hydrantMats, false, false);

    // 3. Bobbing Offshore Boats around all 4 coasts
    const boatTpls = [assets.worldModels.get('boat_1'), assets.worldModels.get('boat_2')].filter(
      Boolean
    ) as InstancedModelTemplate[];
    if (boatTpls.length > 0) {
      const boatPositions = [
        [275, -80, 0.3],
        [290, 45, -0.5],
        [268, 165, 1.1],
        [-45, 275, 1.6],
        [-365, -20, -1.2],
        [-355, 120, 0.8],
        [-60, -355, 2.2],
        [120, -360, -0.9]
      ];
      boatPositions.forEach(([bx, bz, rot], idx) => {
        const tpl = boatTpls[idx % boatTpls.length];
        const g = new THREE.Group();
        const scale = 9.5 / Math.max(0.01, Math.max(tpl.size.x, tpl.size.z));
        for (const p of tpl.parts) {
          const m = new THREE.Mesh(p.geometry, p.material);
          m.applyMatrix4(p.localMatrix);
          m.scale.multiplyScalar(scale);
          g.add(m);
        }
        g.position.set(bx, WATER_LEVEL - 0.15, bz);
        g.rotation.y = rot;
        this.worldGroup.add(g);
        this.floatingBoats.push({ obj: g, baseY: WATER_LEVEL - 0.15, phase: idx * 1.1 });
      });
    }

    // 4. Animated Tropical Pink Flamingo Flock circling above Ocean Beach!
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

  public isDryLand(x: number, z: number): boolean {
    return getIslandSDF(x, z) < 12;
  }

  public getDistrictName(x: number, z: number): string {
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
    const baseH = getUrbanSurfaceHeight(x, z);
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
