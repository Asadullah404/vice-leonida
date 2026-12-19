import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  CharacterModelId,
  FacadePbrSet,
  InstancedModelTemplate,
  MergedMeshPart,
  PbrTextureSet,
  TimeOfDayPreset,
  VehicleArchetypeId,
  VehicleRig,
  VehicleStats
} from '../types';

export interface CharacterTemplate {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  forwardRotY: number;
  baseScale: number;
  yOffset: number;
}

// driverSeatLocal = seated PELVIS/HIPS position in vehicle local space (+Z forward, +X left, +Y up)
export const VEHICLE_CATALOG: Record<VehicleArchetypeId, VehicleStats> = {
  supercar: {
    name: 'PEGASSI ROSSA GT',
    archetype: 'supercar',
    maxSpeed: 65,
    reverseSpeed: 16,
    acceleration: 29,
    brakeForce: 44,
    turnSpeed: 2.38,
    grip: 9.2,
    driftGrip: 2.6,
    mass: 1.45,
    length: 4.55,
    width: 1.98,
    height: 1.24,
    wheelRadius: 0.35,
    driverSeatLocal: new THREE.Vector3(0.35, 0.34, -0.14),
    driverEyeLocal: new THREE.Vector3(0.35, 0.98, -0.02)
  },
  spyder: {
    name: 'PEGASSI ROSSA SPYDER (OPEN-TOP)',
    archetype: 'spyder',
    maxSpeed: 63,
    reverseSpeed: 16,
    acceleration: 28,
    brakeForce: 42,
    turnSpeed: 2.42,
    grip: 9.0,
    driftGrip: 2.5,
    mass: 1.42,
    length: 4.55,
    width: 1.98,
    height: 1.18,
    wheelRadius: 0.35,
    driverSeatLocal: new THREE.Vector3(0.35, 0.38, -0.14),
    driverEyeLocal: new THREE.Vector3(0.35, 1.04, -0.02)
  },
  concept_coupe: {
    name: 'OCELOT SPECTER CONCEPT',
    archetype: 'concept_coupe',
    maxSpeed: 61,
    reverseSpeed: 15,
    acceleration: 26,
    brakeForce: 40,
    turnSpeed: 2.25,
    grip: 8.8,
    driftGrip: 2.5,
    mass: 1.55,
    length: 4.65,
    width: 2.02,
    height: 1.28,
    wheelRadius: 0.36,
    driverSeatLocal: new THREE.Vector3(0.36, 0.36, -0.1),
    driverEyeLocal: new THREE.Vector3(0.36, 1.04, 0.05)
  },
  police_interceptor: {
    name: 'VCPD CHEETAH INTERCEPTOR',
    archetype: 'police_interceptor',
    maxSpeed: 63,
    reverseSpeed: 16,
    acceleration: 28,
    brakeForce: 43,
    turnSpeed: 2.38,
    grip: 9.1,
    driftGrip: 2.7,
    mass: 1.75,
    length: 4.55,
    width: 1.98,
    height: 1.4,
    wheelRadius: 0.35,
    driverSeatLocal: new THREE.Vector3(0.35, 0.34, -0.14),
    driverEyeLocal: new THREE.Vector3(0.35, 0.98, -0.02)
  },
  police: {
    name: 'VCPD PATROL SEDAN',
    archetype: 'police',
    maxSpeed: 57,
    reverseSpeed: 15,
    acceleration: 25,
    brakeForce: 39,
    turnSpeed: 2.25,
    grip: 8.7,
    driftGrip: 2.7,
    mass: 1.8,
    length: 4.85,
    width: 1.98,
    height: 1.52,
    wheelRadius: 0.36,
    driverSeatLocal: new THREE.Vector3(0.38, 0.48, -0.05),
    driverEyeLocal: new THREE.Vector3(0.38, 1.18, 0.12)
  },
  sedan_sports: {
    name: 'BRAVADO CLASSIC MUSCLE',
    archetype: 'sedan_sports',
    maxSpeed: 56,
    reverseSpeed: 15,
    acceleration: 24,
    brakeForce: 36,
    turnSpeed: 2.28,
    grip: 8.6,
    driftGrip: 2.35,
    mass: 1.6,
    length: 4.75,
    width: 1.98,
    height: 1.42,
    wheelRadius: 0.35,
    driverSeatLocal: new THREE.Vector3(0.36, 0.44, -0.08),
    driverEyeLocal: new THREE.Vector3(0.36, 1.12, 0.08)
  },
  compact_coupe: {
    name: 'DEWBAUCHEE GT COUPE',
    archetype: 'compact_coupe',
    maxSpeed: 58,
    reverseSpeed: 15,
    acceleration: 25,
    brakeForce: 38,
    turnSpeed: 2.35,
    grip: 8.8,
    driftGrip: 2.4,
    mass: 1.48,
    length: 4.45,
    width: 1.92,
    height: 1.38,
    wheelRadius: 0.34,
    driverSeatLocal: new THREE.Vector3(0.36, 0.42, -0.05),
    driverEyeLocal: new THREE.Vector3(0.36, 1.08, 0.08)
  },
  race: {
    name: 'GROTTI GRAND TOURER',
    archetype: 'race',
    maxSpeed: 62,
    reverseSpeed: 15,
    acceleration: 27,
    brakeForce: 40,
    turnSpeed: 2.4,
    grip: 9.2,
    driftGrip: 2.5,
    mass: 1.48,
    length: 4.65,
    width: 2.02,
    height: 1.32,
    wheelRadius: 0.35,
    driverSeatLocal: new THREE.Vector3(0.35, 0.4, -0.1),
    driverEyeLocal: new THREE.Vector3(0.35, 1.05, 0.05)
  },
  suv: {
    name: 'ENUS LUXURY SEDAN',
    archetype: 'suv',
    maxSpeed: 51,
    reverseSpeed: 14,
    acceleration: 21,
    brakeForce: 34,
    turnSpeed: 2.1,
    grip: 8.2,
    driftGrip: 2.8,
    mass: 2.15,
    length: 4.85,
    width: 2.04,
    height: 1.56,
    wheelRadius: 0.38,
    driverSeatLocal: new THREE.Vector3(0.4, 0.54, 0.02),
    driverEyeLocal: new THREE.Vector3(0.4, 1.24, 0.14)
  },
  taxi: {
    name: 'KAUFMAN VICE CAB',
    archetype: 'taxi',
    maxSpeed: 50,
    reverseSpeed: 14,
    acceleration: 21,
    brakeForce: 34,
    turnSpeed: 2.16,
    grip: 8.3,
    driftGrip: 2.6,
    mass: 1.68,
    length: 4.75,
    width: 1.94,
    height: 1.54,
    wheelRadius: 0.35,
    driverSeatLocal: new THREE.Vector3(0.38, 0.48, 0.0),
    driverEyeLocal: new THREE.Vector3(0.38, 1.18, 0.1)
  },
  ambulance: {
    name: 'LEONIDA EMS AMBULANCE',
    archetype: 'ambulance',
    maxSpeed: 44,
    reverseSpeed: 12,
    acceleration: 16,
    brakeForce: 30,
    turnSpeed: 1.85,
    grip: 7.6,
    driftGrip: 3.1,
    mass: 2.8,
    length: 5.5,
    width: 2.18,
    height: 2.4,
    wheelRadius: 0.42,
    driverSeatLocal: new THREE.Vector3(0.46, 0.86, 1.15),
    driverEyeLocal: new THREE.Vector3(0.46, 1.66, 1.38)
  },
  firetruck: {
    name: 'VCFD FIRE TRUCK',
    archetype: 'firetruck',
    maxSpeed: 41,
    reverseSpeed: 11,
    acceleration: 14,
    brakeForce: 28,
    turnSpeed: 1.68,
    grip: 7.2,
    driftGrip: 3.3,
    mass: 3.8,
    length: 6.4,
    width: 2.34,
    height: 2.68,
    wheelRadius: 0.46,
    driverSeatLocal: new THREE.Vector3(0.5, 0.96, 1.6),
    driverEyeLocal: new THREE.Vector3(0.5, 1.82, 1.85)
  },
  truck: {
    name: 'BENSON UTILITY TRUCK',
    archetype: 'truck',
    maxSpeed: 40,
    reverseSpeed: 12,
    acceleration: 15,
    brakeForce: 28,
    turnSpeed: 1.78,
    grip: 7.5,
    driftGrip: 3.2,
    mass: 3.1,
    length: 5.4,
    width: 2.18,
    height: 2.35,
    wheelRadius: 0.42,
    driverSeatLocal: new THREE.Vector3(0.46, 0.88, 1.1),
    driverEyeLocal: new THREE.Vector3(0.46, 1.68, 1.35)
  },
  city_bus: {
    name: 'LEONIDA METRO TRANSIT',
    archetype: 'city_bus',
    maxSpeed: 38,
    reverseSpeed: 10,
    acceleration: 12,
    brakeForce: 26,
    turnSpeed: 1.45,
    grip: 7.4,
    driftGrip: 3.5,
    mass: 5.5,
    length: 8.6,
    width: 2.48,
    height: 2.95,
    wheelRadius: 0.48,
    driverSeatLocal: new THREE.Vector3(0.58, 1.05, 3.1),
    driverEyeLocal: new THREE.Vector3(0.58, 1.92, 3.35)
  },
  speedboat: {
    name: 'LAMPADATI TORO V12',
    archetype: 'speedboat',
    isBoat: true,
    maxSpeed: 54,
    reverseSpeed: 14,
    acceleration: 25,
    brakeForce: 28,
    turnSpeed: 2.18,
    grip: 6.2,
    driftGrip: 3.4,
    mass: 1.9,
    length: 6.4,
    width: 2.28,
    height: 1.55,
    wheelRadius: 0.22,
    driverSeatLocal: new THREE.Vector3(0.38, 0.34, -0.25),
    driverEyeLocal: new THREE.Vector3(0.38, 1.02, -0.1)
  },
  yacht: {
    name: 'PEGASSI MARQUIS YACHT',
    archetype: 'yacht',
    isBoat: true,
    maxSpeed: 42,
    reverseSpeed: 12,
    acceleration: 17,
    brakeForce: 22,
    turnSpeed: 1.58,
    grip: 5.8,
    driftGrip: 3.6,
    mass: 4.2,
    length: 9.4,
    width: 3.05,
    height: 2.85,
    wheelRadius: 0.26,
    driverSeatLocal: new THREE.Vector3(0.46, 0.72, 0.55),
    driverEyeLocal: new THREE.Vector3(0.46, 1.48, 0.7)
  }
};

export class AssetManager {
  private gltfLoader: GLTFLoader;
  private rgbeLoader: RGBELoader;
  private textureLoader: THREE.TextureLoader;
  private pmremGenerator: THREE.PMREMGenerator;
  public readonly maxAnisotropy: number;

  public envMap: THREE.Texture | null = null;
  private envMaps: Partial<Record<TimeOfDayPreset, THREE.Texture>> = {};
  public waterNormals: THREE.Texture | null = null;

  // Scanned Poly Haven & ambientCG 1K PBR Texture Sets
  public pbrRoad: PbrTextureSet = { diff: null, nor: null, rough: null };
  public pbrAsphalt: PbrTextureSet = { diff: null, nor: null, rough: null };
  public pbrPavement: PbrTextureSet = { diff: null, nor: null, rough: null };
  public pbrConcrete: PbrTextureSet = { diff: null, nor: null, rough: null };
  public pbrSand: PbrTextureSet = { diff: null, nor: null, rough: null };
  public pbrGrass: PbrTextureSet = { diff: null, nor: null, rough: null };
  public pbrGranite: PbrTextureSet = { diff: null, nor: null, rough: null };
  public pbrBrick: PbrTextureSet = { diff: null, nor: null, rough: null };

  public pbrFacades: Record<'f001' | 'f006' | 'f018' | 'f019' | 'f020', FacadePbrSet> = {
    f001: { diff: null, nor: null, rough: null, metal: null, emissive: null },
    f006: { diff: null, nor: null, rough: null, metal: null, emissive: null },
    f018: { diff: null, nor: null, rough: null, metal: null, emissive: null },
    f019: { diff: null, nor: null, rough: null, metal: null, emissive: null },
    f020: { diff: null, nor: null, rough: null, metal: null, emissive: null }
  };

  // Hero & Realistic Vehicle Templates
  private ferrariTemplate: GLTF | null = null;
  private conceptTemplate: GLTF | null = null;
  private conceptOptimizedParts: {
    geometry: THREE.BufferGeometry;
    bucket: 'paint' | 'glass' | 'brake' | 'headlight' | 'trim';
    material: THREE.Material;
  }[] = [];
  private carLodTemplate: InstancedModelTemplate | null = null;
  private strobeGlowTexture: THREE.CanvasTexture | null = null;
  private contactShadowMat: THREE.MeshBasicMaterial | null = null;
  private headlightBeamMat: THREE.MeshBasicMaterial | null = null;
  private headlightFlareMat: THREE.SpriteMaterial | null = null;
  private teakDeckTexture: THREE.CanvasTexture | null = null;
  private boatWakeTexture: THREE.CanvasTexture | null = null;
  private registeredHeadlightMats: THREE.MeshStandardMaterial[] = [];
  private currentHeadlightEmissive = 2.0;
  private currentTimeOfDay: TimeOfDayPreset = 'sunset';
  private truckTemplate: GLTF | null = null;
  private realisticCarTemplates = new Map<string, GLTF>();

  // Characters
  private characters = new Map<CharacterModelId, CharacterTemplate>();

  // Native-attribute Instanced World Models (Zero UV/Normal corruption!)
  public worldModels = new Map<string, InstancedModelTemplate>();
  public littlestTokyo: GLTF | null = null;
  public flamingoGltf: GLTF | null = null;

  constructor(renderer: THREE.WebGLRenderer) {
    this.gltfLoader = new GLTFLoader();

    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('/draco/');
    dracoLoader.setDecoderConfig({ type: 'wasm' });
    this.gltfLoader.setDRACOLoader(dracoLoader);

    const ktx2Loader = new KTX2Loader();
    ktx2Loader.setTranscoderPath('/basis/');
    ktx2Loader.detectSupport(renderer);
    this.gltfLoader.setKTX2Loader(ktx2Loader);

    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);

    this.rgbeLoader = new RGBELoader();
    this.textureLoader = new THREE.TextureLoader();
    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileEquirectangularShader();
    this.maxAnisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  }

  public getEnvMap(preset: TimeOfDayPreset): THREE.Texture | null {
    return this.envMaps[preset] || this.envMap;
  }

  public applyHeadlightTimeOfDay(preset: TimeOfDayPreset): void {
    this.currentTimeOfDay = preset;
    const beamOpacity = preset === 'night' ? 0.34 : preset === 'sunset' ? 0.17 : 0.0;
    const flareOpacity = preset === 'night' ? 0.88 : preset === 'sunset' ? 0.54 : 0.16;
    this.currentHeadlightEmissive = preset === 'night' ? 2.8 : preset === 'sunset' ? 2.0 : 0.85;

    if (this.headlightBeamMat) {
      this.headlightBeamMat.opacity = beamOpacity;
      this.headlightBeamMat.visible = beamOpacity > 0.005;
    }
    if (this.headlightFlareMat) {
      this.headlightFlareMat.opacity = flareOpacity;
    }
    for (const mat of this.registeredHeadlightMats) {
      mat.emissiveIntensity = this.currentHeadlightEmissive;
    }
  }

  public async loadAll(onProgress: (pct: number, label: string) => void): Promise<void> {
    const loadHdr = async (preset: TimeOfDayPreset, url: string) => {
      try {
        const raw = await this.rgbeLoader.loadAsync(url);
        const pmrem = this.pmremGenerator.fromEquirectangular(raw).texture;
        raw.dispose();
        this.envMaps[preset] = pmrem;
        if (preset === 'sunset') this.envMap = pmrem;
      } catch {
        // Optional HDR fallback
      }
    };

    const stages: { label: string; run: () => Promise<void> }[] = [
      {
        label: 'Loading Multi-Time-of-Day Poly Haven HDRIs & Scanned 1K PBR Road/Beach/Grass Textures...',
        run: async () => {
          await Promise.all([
            loadHdr('sunset', '/textures/venice_sunset_1k.hdr'),
            loadHdr('noon', '/textures/noon_sky_1k.hdr'),
            loadHdr('night', '/textures/night_sky_1k.hdr'),
            this.textureLoader
              .loadAsync('/textures/waternormals.jpg')
              .then((t) => {
                t.wrapS = THREE.RepeatWrapping;
                t.wrapT = THREE.RepeatWrapping;
                this.waterNormals = t;
              })
              .catch(() => {}),
            this.loadPbrSet('road', this.pbrRoad),
            this.loadPbrSet('asphalt', this.pbrAsphalt),
            this.loadPbrSet('pavement', this.pbrPavement),
            this.loadPbrSet('concrete', this.pbrConcrete),
            this.loadPbrSet('sand', this.pbrSand),
            this.loadPbrSet('grass', this.pbrGrass),
            this.loadPbrSet('granite', this.pbrGranite),
            this.loadPbrSet('brick', this.pbrBrick)
          ]);
        }
      },
      {
        label: 'Loading Photographed AmbientCG Skyscraper & Urban Building PBR Facades...',
        run: async () => {
          await Promise.all([
            this.loadFacadeSet('facade001', this.pbrFacades.f001, false),
            this.loadFacadeSet('facade006', this.pbrFacades.f006, false),
            this.loadFacadeSet('facade018', this.pbrFacades.f018, true),
            this.loadFacadeSet('facade019', this.pbrFacades.f019, true),
            this.loadFacadeSet('facade020', this.pbrFacades.f020, true)
          ]);
        }
      },
      {
        label: 'Loading Showcase Supercars & Full-Detail Objaverse Vehicle Fleet...',
        run: async () => {
          const carFiles: [string, string][] = [
            ['police', '/models/real_cars/police.glb'],
            ['taxi', '/models/real_cars/taxi.glb'],
            ['sedan_sports', '/models/real_cars/muscle.glb'],
            ['compact_coupe', '/models/real_cars/compact_coupe.glb'],
            ['suv', '/models/real_cars/fancy.glb'],
            ['race', '/models/real_cars/gt.glb'],
            ['ambulance', '/models/real_cars/ambulance.glb'],
            ['firetruck', '/models/real_cars/firetruck.glb'],
            ['mini_truck', '/models/real_cars/mini_truck.glb'],
            ['van', '/models/real_cars/van.glb'],
            ['city_bus', '/models/real_cars/city_bus.glb']
          ];
          await Promise.all([
            this.gltfLoader
              .loadAsync('/models/ferrari.glb')
              .then((g) => {
                this.ferrariTemplate = g;
              })
              .catch(() => {}),
            this.gltfLoader
              .loadAsync('/models/CarConcept.glb')
              .then((g) => {
                this.sanitizeMaterialsNoTransmission(g.scene);
                this.conceptTemplate = g;
                this.prepareOptimizedCarConcept(g);
              })
              .catch(() => {}),
            this.gltfLoader
              .loadAsync('/models/CesiumMilkTruck.glb')
              .then((g) => {
                this.truckTemplate = g;
              })
              .catch(() => {}),
            ...carFiles.map(([key, url]) =>
              this.gltfLoader
                .loadAsync(url)
                .then((g) => {
                  this.sanitizeMaterialsNoTransmission(g.scene);
                  this.realisticCarTemplates.set(key, g);
                  if (key === 'suv') {
                    this.carLodTemplate = this.extractNativeInstancedTemplate(g.scene);
                  }
                })
                .catch(() => {})
            )
          ]);
        }
      },
      {
        label: 'Loading Photorealistic Rigged Human Characters (Lucia, Jason & Civilians)...',
        run: async () => {
          await Promise.all([
            this.loadCharacter('michelle', '/models/Michelle.glb', 0),
            this.loadCharacter('soldier', '/models/Soldier.glb', Math.PI),
            this.loadCharacter('xbot', '/models/Xbot.glb', 0)
          ]);

          // Properly retarget Mixamo locomotion (idle, walk, run) from Xbot onto Michelle
          // using world-space rest-pose delta quaternions + scaled hip vertical bob!
          const michelle = this.characters.get('michelle');
          const xbot = this.characters.get('xbot');
          if (michelle && xbot && xbot.animations.length > 0) {
            const retargeted: THREE.AnimationClip[] = [];
            for (const clip of xbot.animations) {
              if (!/^(idle|walk|run)$/i.test(clip.name.trim())) continue;
              retargeted.push(this.retargetMixamoClip(xbot.scene, michelle.scene, clip, 30));
            }
            if (retargeted.length > 0) {
              michelle.animations = retargeted;
            }
          }
        }
      },
      {
        label: 'Loading Botanical 3D Palms, Park Trees & NVIDIA USDcraft Street Props...',
        run: async () => {
          await Promise.all([
            // Botanical 3D trees
            this.loadWorldModel('queen_palm', '/models/trees/queen_palm.glb'),
            this.loadWorldModel('royal_palm', '/models/trees/royal_palm.glb'),
            this.loadWorldModel('coconut_palm', '/models/trees/coconut_palm.glb'),
            this.loadWorldModel('date_palm', '/models/trees/date_palm.glb'),
            this.loadWorldModel('elm_tree', '/models/trees/elm_tree.glb'),
            this.loadWorldModel('sycamore_tree', '/models/trees/sycamore_tree.glb'),
            // USDcraft & Aether CC0 street & architectural props
            this.loadWorldModel('street_lamp', '/models/usdcraft/street-lamp.glb'),
            this.loadWorldModel('traffic_light', '/models/usdcraft/traffic-light.glb'),
            this.loadWorldModel('park_bench', '/models/usdcraft/park-bench.glb'),
            this.loadWorldModel('trash_can', '/models/usdcraft/public-trash-can.glb'),
            this.loadWorldModel('parking_meter', '/models/usdcraft/parking-meter.glb'),
            this.loadWorldModel('bus_stop', '/models/usdcraft/bus-stop-sign.glb'),
            this.loadWorldModel('street_sign', '/models/usdcraft/street-sign-post.glb'),
            this.loadWorldModel('mailbox', '/models/usdcraft/street-mailbox.glb'),
            this.loadWorldModel('atm', '/models/usdcraft/atm-machine.glb'),
            this.loadWorldModel('vending', '/models/usdcraft/vending-machine.glb'),
            this.loadWorldModel('ev_charger', '/models/usdcraft/ev-charging-station.glb'),
            this.loadWorldModel('street_hydrant', '/models/usdcraft/fire-hydrant.glb'),
            this.loadWorldModel('traffic_cone', '/models/usdcraft/traffic-cone.glb'),
            this.loadWorldModel('jersey_barrier', '/models/usdcraft/barrier-concrete.glb'),
            this.loadWorldModel('manhole', '/models/usdcraft/manhole-cover.glb'),
            this.loadWorldModel('fire_escape', '/models/usdcraft/fire-escape.glb'),
            this.loadWorldModel('aircon', '/models/usdcraft/aircon-exterior.glb')
          ]);
        }
      },
      {
        label: 'Loading Offshore Boats, Tropical Flamingos & Littlest Tokyo Landmark...',
        run: async () => {
          await Promise.all([
            this.loadWorldModel('boat_1', '/models/island/boat-1.glb'),
            this.loadWorldModel('boat_2', '/models/island/boat-2.glb'),
            this.gltfLoader
              .loadAsync('/models/LittlestTokyo.glb')
              .then((g) => {
                this.sanitizeMaterialsNoTransmission(g.scene);
                this.littlestTokyo = g;
              })
              .catch(() => {}),
            this.gltfLoader
              .loadAsync('/models/Flamingo.glb')
              .then((g) => {
                this.flamingoGltf = g;
              })
              .catch(() => {})
          ]);
        }
      }
    ];

    for (let i = 0; i < stages.length; i++) {
      onProgress(Math.round((i / stages.length) * 100), stages[i].label);
      await stages[i].run();
    }
    onProgress(100, 'GTA-grade photorealistic roads, skyline, flora & vehicles ready!');
  }

  private async loadTexture2D(url: string, isColor: boolean): Promise<THREE.Texture | null> {
    try {
      const tex = await this.textureLoader.loadAsync(url);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = this.maxAnisotropy;
      if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    } catch {
      return null;
    }
  }

  private async loadPbrSet(prefix: string, target: PbrTextureSet): Promise<void> {
    const [diff, nor, rough] = await Promise.all([
      this.loadTexture2D(`/textures/pbr/${prefix}_diff.jpg`, true),
      this.loadTexture2D(`/textures/pbr/${prefix}_nor.jpg`, false),
      this.loadTexture2D(`/textures/pbr/${prefix}_rough.jpg`, false)
    ]);
    target.diff = diff;
    target.nor = nor;
    target.rough = rough;
  }

  private async loadFacadeSet(prefix: string, target: FacadePbrSet, hasEmissive: boolean): Promise<void> {
    const [diff, nor, rough, metal, emissive] = await Promise.all([
      this.loadTexture2D(`/textures/facades/${prefix}_diff.jpg`, true),
      this.loadTexture2D(`/textures/facades/${prefix}_nor.jpg`, false),
      this.loadTexture2D(`/textures/facades/${prefix}_rough.jpg`, false),
      this.loadTexture2D(`/textures/facades/${prefix}_metal.jpg`, false),
      hasEmissive ? this.loadTexture2D(`/textures/facades/${prefix}_emissive.jpg`, true) : Promise.resolve(null)
    ]);
    target.diff = diff;
    target.nor = nor;
    target.rough = rough;
    target.metal = metal;
    target.emissive = emissive;
  }

  /**
   * Eliminates `transmission > 0` across all GLBs so Three.js NEVER runs its
   * expensive duplicate full-scene `transmissionRenderTarget` pass!
   */
  private sanitizeMaterialsNoTransmission(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const fixMat = (m: THREE.Material): THREE.Material => {
        const phys = m as THREE.MeshPhysicalMaterial;
        if (phys.isMeshPhysicalMaterial && phys.transmission > 0) {
          return new THREE.MeshStandardMaterial({
            name: phys.name,
            color: phys.color ? phys.color.clone() : new THREE.Color(0x99ccff),
            map: phys.map || null,
            metalness: 0.78,
            roughness: 0.08,
            transparent: true,
            opacity: 0.34
          });
        }
        const std = m as THREE.MeshStandardMaterial;
        if (std.isMeshStandardMaterial) {
          std.envMapIntensity = Math.max(std.envMapIntensity ?? 1, 1.25);
          if (std.transparent && std.map && !/glass|window|windshield/i.test(std.name || '')) {
            std.alphaTest = Math.max(std.alphaTest || 0, 0.35);
            std.side = THREE.DoubleSide;
          }
        }
        return m;
      };
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(fixMat);
      } else if (mesh.material) {
        mesh.material = fixMat(mesh.material);
      }
    });
  }

  /**
   * Preserves 100% NATIVE untouched BufferGeometries (including quantized Uint16 UVs,
   * normal maps, and KHR_texture_transform) and stores each mesh's exact localMatrix
   * for zero-corruption hardware InstancedMesh rendering!
   */
  private async loadWorldModel(key: string, url: string): Promise<void> {
    try {
      const gltf = await this.gltfLoader.loadAsync(url);
      this.sanitizeMaterialsNoTransmission(gltf.scene);
      const tpl = this.extractNativeInstancedTemplate(gltf.scene);
      if (tpl && tpl.parts.length > 0) {
        this.worldModels.set(key, tpl);
      }
    } catch {
      // Optional model fallback
    }
  }

  private extractNativeInstancedTemplate(sceneRoot: THREE.Object3D): InstancedModelTemplate | null {
    sceneRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(sceneRoot);
    if (box.isEmpty()) return null;

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const normMatrix = new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z);
    const parts: MergedMeshPart[] = [];

    sceneRoot.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      if (!mesh.geometry) return;
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!mat) return;

      const localMatrix = new THREE.Matrix4().multiplyMatrices(normMatrix, mesh.matrixWorld);
      parts.push({
        geometry: mesh.geometry,
        material: mat,
        localMatrix
      });
    });

    return { parts, size };
  }

  /**
   * World-space rest-pose delta Mixamo retargeter: converts an AnimationClip
   * authored on a zeroed-orientation rig (Xbot) onto a bone-aligned Mixamo rig
   * (Michelle) without corrupting Hips/UpLeg/Foot bind rotations or Armature 0.01 scale!
   */
  private retargetMixamoClip(
    srcRoot: THREE.Object3D,
    dstRoot: THREE.Object3D,
    clip: THREE.AnimationClip,
    fps = 30
  ): THREE.AnimationClip {
    srcRoot.updateMatrixWorld(true);
    dstRoot.updateMatrixWorld(true);

    const srcBones = new Map<string, THREE.Bone>();
    const srcBindWorldQ = new Map<string, THREE.Quaternion>();
    const srcBindLocalQ = new Map<string, THREE.Quaternion>();
    const srcBindLocalP = new Map<string, THREE.Vector3>();
    srcRoot.traverse((o) => {
      if ((o as THREE.Bone).isBone) {
        const b = o as THREE.Bone;
        srcBones.set(b.name, b);
        srcBindWorldQ.set(b.name, b.getWorldQuaternion(new THREE.Quaternion()));
        srcBindLocalQ.set(b.name, b.quaternion.clone());
        srcBindLocalP.set(b.name, b.position.clone());
      }
    });

    const dstBones: THREE.Bone[] = [];
    const dstBindWorldQ = new Map<string, THREE.Quaternion>();
    const dstBindLocalQ = new Map<string, THREE.Quaternion>();
    dstRoot.traverse((o) => {
      if ((o as THREE.Bone).isBone && srcBones.has(o.name)) {
        const b = o as THREE.Bone;
        dstBones.push(b);
        dstBindWorldQ.set(b.name, b.getWorldQuaternion(new THREE.Quaternion()));
        dstBindLocalQ.set(b.name, b.quaternion.clone());
      }
    });

    const srcHips = srcBones.get('mixamorigHips');
    const dstHips = dstBones.find((b) => b.name === 'mixamorigHips');
    const srcHipBindW = srcHips ? srcHips.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 1, 0);
    const dstHipBindW = dstHips ? dstHips.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 1, 0);
    const dstHipBindLocal = dstHips ? dstHips.position.clone() : new THREE.Vector3();
    const hipScale = dstHipBindW.y / Math.max(0.1, srcHipBindW.y);

    const numFrames = Math.max(2, Math.round(clip.duration * fps) + 1);
    const times = new Float32Array(numFrames);
    const quatBuffers = new Map<string, Float32Array>(
      dstBones.map((b) => [b.name, new Float32Array(numFrames * 4)])
    );
    const hipPosBuf = new Float32Array(numFrames * 3);

    const mixer = new THREE.AnimationMixer(srcRoot);
    mixer.clipAction(clip).play();

    const qSrcW = new THREE.Quaternion();
    const qSrcBindInv = new THREE.Quaternion();
    const qDeltaW = new THREE.Quaternion();
    const qDstW = new THREE.Quaternion();
    const qParentW = new THREE.Quaternion();
    const vHipW = new THREE.Vector3();

    for (let f = 0; f < numFrames; f++) {
      const t = Math.min(clip.duration, (f / (numFrames - 1)) * clip.duration);
      times[f] = t;
      mixer.setTime(t);
      srcRoot.updateMatrixWorld(true);

      for (const db of dstBones) {
        const sb = srcBones.get(db.name)!;
        sb.getWorldQuaternion(qSrcW);
        qSrcBindInv.copy(srcBindWorldQ.get(db.name)!).invert();
        qDeltaW.copy(qSrcW).multiply(qSrcBindInv);
        qDstW.copy(qDeltaW).multiply(dstBindWorldQ.get(db.name)!);
        if (db.parent) {
          db.parent.updateMatrixWorld(false);
          db.parent.getWorldQuaternion(qParentW);
          db.quaternion.copy(qParentW.invert()).multiply(qDstW);
        } else {
          db.quaternion.copy(qDstW);
        }
        db.updateMatrixWorld(false);
      }

      if (srcHips && dstHips) {
        srcHips.getWorldPosition(vHipW).sub(srcHipBindW).multiplyScalar(hipScale).add(dstHipBindW);
        if (dstHips.parent) {
          dstHips.parent.updateMatrixWorld(true);
          dstHips.parent.worldToLocal(vHipW);
        }
        hipPosBuf[f * 3] = vHipW.x;
        hipPosBuf[f * 3 + 1] = vHipW.y;
        hipPosBuf[f * 3 + 2] = vHipW.z;
      }

      for (const db of dstBones) {
        const buf = quatBuffers.get(db.name)!;
        buf[f * 4] = db.quaternion.x;
        buf[f * 4 + 1] = db.quaternion.y;
        buf[f * 4 + 2] = db.quaternion.z;
        buf[f * 4 + 3] = db.quaternion.w;
      }
    }

    // Restore both rigs cleanly to their bind T-poses
    mixer.stopAllAction();
    for (const [n, sb] of srcBones.entries()) {
      sb.quaternion.copy(srcBindLocalQ.get(n)!);
      sb.position.copy(srcBindLocalP.get(n)!);
    }
    if (dstHips) dstHips.position.copy(dstHipBindLocal);
    for (const db of dstBones) {
      db.quaternion.copy(dstBindLocalQ.get(db.name)!);
    }
    srcRoot.updateMatrixWorld(true);
    dstRoot.updateMatrixWorld(true);

    const tracks: THREE.KeyframeTrack[] = [];
    if (dstHips) {
      tracks.push(new THREE.VectorKeyframeTrack('mixamorigHips.position', times, hipPosBuf));
    }
    for (const db of dstBones) {
      tracks.push(new THREE.QuaternionKeyframeTrack(`${db.name}.quaternion`, times, quatBuffers.get(db.name)!));
    }
    return new THREE.AnimationClip(clip.name, clip.duration, tracks);
  }

  private async loadCharacter(id: CharacterModelId, url: string, forwardRotY: number): Promise<void> {
    try {
      const gltf = await this.gltfLoader.loadAsync(url);
      this.sanitizeMaterialsNoTransmission(gltf.scene);

      // Snap to pure built-in TPose clip if present (e.g. Michelle.glb) before bind measurement & retargeting
      const tpose = gltf.animations.find((a) => /^tpose$/i.test(a.name.trim()));
      if (tpose) {
        const tm = new THREE.AnimationMixer(gltf.scene);
        tm.clipAction(tpose).play();
        tm.setTime(0);
        gltf.scene.updateMatrixWorld(true);
        tm.stopAllAction();
      } else {
        gltf.scene.updateMatrixWorld(true);
      }

      const box = new THREE.Box3().setFromObject(gltf.scene, true);
      const size = new THREE.Vector3();
      box.getSize(size);
      const height = size.y > 0.5 ? size.y : 1.75;
      const targetHeight = id === 'michelle' ? 1.72 : 1.78;
      const baseScale = targetHeight / height;
      const yOffset = size.y > 0.5 ? -box.min.y * baseScale : 0;

      this.characters.set(id, {
        scene: gltf.scene,
        animations: gltf.animations,
        forwardRotY,
        baseScale,
        yOffset
      });
    } catch {
      // Fallback handled in createCharacterInstance
    }
  }

  public createCharacterInstance(
    modelId: CharacterModelId,
    primaryColorHex: number,
    accentColorHex: number
  ): {
    root: THREE.Group;
    model: THREE.Object3D;
    animations: THREE.AnimationClip[];
    rightHandBone: THREE.Object3D | null;
  } {
    const root = new THREE.Group();
    const tpl = this.characters.get(modelId) || this.characters.get('soldier') || this.characters.get('xbot');

    if (!tpl) {
      const fallback = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.24, 1.1, 6, 10),
        new THREE.MeshStandardMaterial({ color: primaryColorHex })
      );
      fallback.position.y = 0.85;
      root.add(fallback);
      return { root, model: fallback, animations: [], rightHandBone: null };
    }

    const cloned = SkeletonUtils.clone(tpl.scene);
    cloned.scale.setScalar(tpl.baseScale);
    cloned.rotation.y = tpl.forwardRotY;
    cloned.position.y = tpl.yOffset;

    let rightHandBone: THREE.Object3D | null = null;
    cloned.traverse((obj) => {
      if (/righthand|hand\.r/i.test(obj.name) && !rightHandBone) {
        rightHandBone = obj;
      }
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = false;
        if (mesh.material) {
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => this.tintCharacterMaterial(m, primaryColorHex, accentColorHex, modelId));
          } else {
            mesh.material = this.tintCharacterMaterial(mesh.material, primaryColorHex, accentColorHex, modelId);
          }
        }
      }
    });

    root.add(cloned);
    return { root, model: cloned, animations: tpl.animations, rightHandBone };
  }

  private tintCharacterMaterial(
    orig: THREE.Material,
    primaryHex: number,
    accentHex: number,
    modelId: CharacterModelId
  ): THREE.Material {
    const mat = orig.clone();
    if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
      const std = mat as THREE.MeshStandardMaterial;
      std.envMapIntensity = 1.15;
      if (modelId === 'michelle') {
        // Keep Michelle's photorealistic skin/clothing diffuse natural & matte/satin (no metallic sheen)
        if (primaryHex !== 0xffffff) {
          std.color.lerp(new THREE.Color(primaryHex), 0.22);
        }
        std.metalness = 0.04;
        std.roughness = 0.68;
        std.envMapIntensity = 0.85;
      } else if (modelId === 'soldier') {
        if (/visor/i.test(std.name)) {
          std.color.setHex(accentHex);
          std.emissive.setHex(accentHex);
          std.emissiveIntensity = 0.22;
        } else {
          std.color.lerp(new THREE.Color(primaryHex), 0.38);
        }
      } else if (modelId === 'xbot') {
        if (/joint/i.test(std.name)) std.color.setHex(accentHex);
        else std.color.setHex(primaryHex);
        std.roughness = 0.45;
        std.metalness = 0.22;
      }
    }
    return mat;
  }

  public createVehicleRig(archetype: VehicleArchetypeId, paintHex: number): VehicleRig {
    if (archetype === 'speedboat' || archetype === 'yacht') {
      return this.buildBoatVehicle(archetype, paintHex);
    }
    if ((archetype === 'supercar' || archetype === 'spyder' || archetype === 'police_interceptor') && this.ferrariTemplate) {
      return this.buildFerrariVehicle(archetype, paintHex);
    }
    if (archetype === 'concept_coupe' && this.conceptTemplate) {
      return this.buildCarConceptVehicle(paintHex);
    }

    const realMap: Partial<Record<VehicleArchetypeId, string>> = {
      police: 'police',
      taxi: 'taxi',
      sedan_sports: 'sedan_sports',
      compact_coupe: 'compact_coupe',
      suv: 'suv',
      race: 'race',
      ambulance: 'ambulance',
      firetruck: 'firetruck',
      truck: this.realisticCarTemplates.has('mini_truck') ? 'mini_truck' : 'van',
      city_bus: 'city_bus'
    };
    const rKey = realMap[archetype];
    if (rKey && this.realisticCarTemplates.has(rKey)) {
      return this.buildRealisticObjaverseVehicle(archetype, this.realisticCarTemplates.get(rKey)!, paintHex);
    }
    if (archetype === 'truck' && this.truckTemplate) {
      return this.buildMilkTruckVehicle(paintHex);
    }
    if (this.ferrariTemplate) {
      return this.buildFerrariVehicle('supercar', paintHex);
    }
    return this.buildFallbackBoxVehicle(archetype, paintHex);
  }

  private buildFerrariVehicle(
    archetype: 'supercar' | 'spyder' | 'police_interceptor',
    paintHex: number
  ): VehicleRig {
    const stats = VEHICLE_CATALOG[archetype];
    const root = new THREE.Group();
    const carScene = this.ferrariTemplate!.scene.clone(true);
    carScene.rotation.y = Math.PI;
    carScene.updateMatrixWorld(true);

    const rawBox = new THREE.Box3().setFromObject(carScene);
    const rawSize = new THREE.Vector3();
    const rawCenter = new THREE.Vector3();
    rawBox.getSize(rawSize);
    rawBox.getCenter(rawCenter);

    const scale = stats.length / Math.max(rawSize.z, 1);
    carScene.scale.setScalar(scale);
    carScene.position.set(-rawCenter.x * scale, -rawBox.min.y * scale, -rawCenter.z * scale);

    const lod = new THREE.LOD();
    const detailGroup = new THREE.Group();
    detailGroup.add(carScene);
    lod.addLevel(detailGroup, 0);
    root.add(lod);

    const bodyPaintMaterials: THREE.MeshStandardMaterial[] = [];
    const brakeLightMaterials: THREE.MeshStandardMaterial[] = [];

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: archetype === 'police_interceptor' ? 0x11131a : paintHex,
      metalness: 0.82,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.85
    });
    bodyPaintMaterials.push(bodyMat);

    // Distance LOD proxy at >= 52m (1 draw call instead of 51 Ferrari sub-meshes!)
    lod.addLevel(this.buildLightweightCarLodProxy(stats, bodyMat), 52);

    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xaad8ff,
      metalness: 0.85,
      roughness: 0.05,
      transparent: true,
      opacity: archetype === 'spyder' ? 0.16 : 0.28
    });

    const tailMat = new THREE.MeshStandardMaterial({
      color: 0xaa0015,
      emissive: 0xff0022,
      emissiveIntensity: 0.85,
      roughness: 0.2
    });
    brakeLightMaterials.push(tailMat);

    const detailsMat = new THREE.MeshStandardMaterial({
      color: archetype === 'police_interceptor' ? 0xf2f4f8 : 0xd8dce8,
      metalness: 0.85,
      roughness: 0.2
    });

    const headMat = new THREE.MeshStandardMaterial({
      color: 0xf4fbff,
      emissive: 0xd8f0ff,
      emissiveIntensity: this.currentHeadlightEmissive,
      roughness: 0.08,
      metalness: 0.15
    });
    this.registeredHeadlightMats.push(headMat);

    carScene.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      // Only cast shadow from the outer body shell (cuts ~85% of shadow-pass triangles!)
      mesh.castShadow = mesh.name === 'body';
      mesh.receiveShadow = false;
      if (mesh.name === 'body') {
        mesh.material = bodyMat;
      } else if (mesh.name === 'glass') {
        mesh.material = glassMat;
        if (archetype === 'spyder') mesh.visible = false;
      } else if (mesh.name === 'lights_red') {
        mesh.material = tailMat;
      } else if (mesh.name === 'lights' || mesh.name === 'leds') {
        mesh.material = headMat;
      } else if (mesh.name.startsWith('rim_') || mesh.name === 'trim') {
        mesh.material = detailsMat;
      }
    });

    const frontWheels: { steerPivot: THREE.Object3D; spinPivot: THREE.Object3D }[] = [];
    const rearWheels: { spinPivot: THREE.Object3D }[] = [];
    const wheelNames = [
      { name: 'wheel_fl', front: true },
      { name: 'wheel_fr', front: true },
      { name: 'wheel_rl', front: false },
      { name: 'wheel_rr', front: false }
    ];

    root.updateMatrixWorld(true);
    for (const wn of wheelNames) {
      const wheelObj = carScene.getObjectByName(wn.name);
      if (!wheelObj) continue;
      const wc = new THREE.Vector3();
      new THREE.Box3().setFromObject(wheelObj).getCenter(wc);
      const localInDetail = detailGroup.worldToLocal(wc.clone());

      const steerPivot = new THREE.Group();
      steerPivot.position.copy(localInDetail);
      const spinPivot = new THREE.Group();
      steerPivot.add(spinPivot);
      detailGroup.add(steerPivot);
      root.updateMatrixWorld(true);
      spinPivot.attach(wheelObj);

      if (wn.front) frontWheels.push({ steerPivot, spinPivot });
      else rearWheels.push({ spinPivot });
    }

    const nativeSteer = carScene.getObjectByName('steering_wheel') || null;
    if (nativeSteer) {
      nativeSteer.userData.baseQuat = nativeSteer.quaternion.clone();
    }

    const dashGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.3, 0.08),
      new THREE.MeshBasicMaterial({ color: 0x00f0ff })
    );
    dashGlow.position.set(stats.driverEyeLocal.x, 0.82, 0.56);
    dashGlow.rotation.y = Math.PI;
    dashGlow.rotation.x = -0.25;
    detailGroup.add(dashGlow);

    let policeLightbar: VehicleRig['policeLightbar'];
    if (archetype === 'police_interceptor') {
      const whiteDoor = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.4, 1.32),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 })
      );
      whiteDoor.position.set(0.95, 0.56, 0);
      root.add(whiteDoor);
      const whiteDoorR = whiteDoor.clone();
      whiteDoorR.position.x = -0.95;
      root.add(whiteDoorR);

      const bullbar = new THREE.Mesh(
        new THREE.BoxGeometry(1.42, 0.3, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x1e2028, metalness: 0.8, roughness: 0.3 })
      );
      bullbar.position.set(0, 0.44, stats.length * 0.5 + 0.05);
      root.add(bullbar);

      policeLightbar = this.attachPoliceLightbar(root, 1.24, -0.15);
    }

    const anchors = this.measureVehicleLampAnchors(carScene, stats);
    const { headlights, taillights, headlightBeams, headlightFlares, nitroFlames } = this.attachLightsAndNitro(
      root,
      stats,
      anchors,
      brakeLightMaterials,
      [headMat],
      true,
      true
    );

    return {
      root,
      stats,
      frontWheels,
      rearWheels,
      steeringWheelNode: nativeSteer,
      steeringSpinAxis: 'y',
      headlights,
      taillights,
      headlightMaterials: [headMat],
      headlightBeams,
      headlightFlares,
      brakeLightMaterials,
      policeLightbar,
      nitroFlames,
      cockpitRig: null,
      bodyPaintMaterials
    };
  }

  /**
   * Merges CarConcept.glb's 109 Float32 sub-meshes into ~5-6 draw-call buckets
   * oriented +Z forward and grounded on y = 0, preserving exact visuals!
   */
  private prepareOptimizedCarConcept(gltf: GLTF): void {
    const stats = VEHICLE_CATALOG.concept_coupe;
    const tempRoot = gltf.scene.clone(true);
    tempRoot.updateMatrixWorld(true);

    const headPos = new THREE.Vector3();
    const tailPos = new THREE.Vector3();
    let headCount = 0;
    let tailCount = 0;

    tempRoot.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const mn = ((mesh.material as THREE.Material)?.name || '').toLowerCase();
      if (/headlight/i.test(mn)) {
        const c = new THREE.Vector3();
        new THREE.Box3().setFromObject(mesh).getCenter(c);
        headPos.add(c);
        headCount++;
      } else if (/brakelight/i.test(mn)) {
        const c = new THREE.Vector3();
        new THREE.Box3().setFromObject(mesh).getCenter(c);
        tailPos.add(c);
        tailCount++;
      }
    });

    if (headCount > 0 && tailCount > 0) {
      headPos.divideScalar(headCount);
      tailPos.divideScalar(tailCount);
      const fwd = headPos.sub(tailPos);
      fwd.y = 0;
      if (fwd.lengthSq() > 0.001) {
        tempRoot.rotation.y = -Math.atan2(fwd.x, fwd.z);
      }
    }

    tempRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(tempRoot);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const scale = stats.length / Math.max(size.z, 1);
    tempRoot.scale.setScalar(scale);
    tempRoot.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    tempRoot.updateMatrixWorld(true);

    const bucketGeos: Record<'paint' | 'glass' | 'brake' | 'headlight' | 'dark' | 'chrome', THREE.BufferGeometry[]> = {
      paint: [],
      glass: [],
      brake: [],
      headlight: [],
      dark: [],
      chrome: []
    };

    const normalizeForBucket = (mesh: THREE.Mesh): THREE.BufferGeometry | null => {
      if (!mesh.geometry || !mesh.geometry.attributes.position) return null;
      const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      g.applyMatrix4(mesh.matrixWorld);
      if (!g.attributes.normal) {
        g.computeVertexNormals();
      }
      // Keep only position + normal so mergeGeometries never mismatches across sub-meshes
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal') {
          g.deleteAttribute(attrName);
        }
      }
      return g;
    };

    tempRoot.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial | undefined;
      const mn = (mat?.name || mesh.name || '').toLowerCase();
      const g = normalizeForBucket(mesh);
      if (!g) return;

      if (/paint\s*1/i.test(mn)) {
        bucketGeos.paint.push(g);
      } else if (/glass/i.test(mn)) {
        bucketGeos.glass.push(g);
      } else if (/brakelight/i.test(mn)) {
        bucketGeos.brake.push(g);
      } else if (/headlight/i.test(mn)) {
        bucketGeos.headlight.push(g);
      } else if (mat && (mat.metalness > 0.65 || /chrome|metal|rim|silver/i.test(mn))) {
        bucketGeos.chrome.push(g);
      } else {
        bucketGeos.dark.push(g);
      }
    });

    this.conceptOptimizedParts = [];
    const pushMerged = (
      geos: THREE.BufferGeometry[],
      bucket: 'paint' | 'glass' | 'brake' | 'headlight' | 'trim',
      material: THREE.Material
    ) => {
      if (geos.length === 0) return;
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (merged) {
        this.conceptOptimizedParts.push({ geometry: merged, bucket, material });
      }
    };

    pushMerged(
      bucketGeos.paint,
      'paint',
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        metalness: 0.82,
        roughness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.85
      })
    );
    pushMerged(
      bucketGeos.glass,
      'glass',
      new THREE.MeshStandardMaterial({
        color: 0xaad8ff,
        metalness: 0.85,
        roughness: 0.06,
        transparent: true,
        opacity: 0.32
      })
    );
    pushMerged(
      bucketGeos.brake,
      'brake',
      new THREE.MeshStandardMaterial({ color: 0xaa0015, emissive: 0xff0022, emissiveIntensity: 0.85 })
    );
    pushMerged(
      bucketGeos.headlight,
      'headlight',
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdff6ff, emissiveIntensity: 1.8 })
    );
    pushMerged(
      bucketGeos.chrome,
      'trim',
      new THREE.MeshStandardMaterial({ color: 0xd4dae6, metalness: 0.88, roughness: 0.18 })
    );
    pushMerged(
      bucketGeos.dark,
      'trim',
      new THREE.MeshStandardMaterial({ color: 0x1a1d26, metalness: 0.3, roughness: 0.68 })
    );
  }

  /**
   * Builds a 1-draw-call LOD proxy for high-poly hero cars (Ferrari & CarConcept)
   * swapped in seamlessly beyond 52m.
   */
  private buildLightweightCarLodProxy(stats: VehicleStats, bodyMat: THREE.MeshStandardMaterial): THREE.Group {
    const proxy = new THREE.Group();
    if (this.carLodTemplate && this.carLodTemplate.parts.length > 0) {
      const part = this.carLodTemplate.parts[0];
      const mesh = new THREE.Mesh(part.geometry, bodyMat);
      mesh.applyMatrix4(part.localMatrix);
      const sx = stats.width / Math.max(this.carLodTemplate.size.x, 0.5);
      const sy = stats.height / Math.max(this.carLodTemplate.size.y, 0.5);
      const sz = stats.length / Math.max(this.carLodTemplate.size.z, 0.5);
      const wrap = new THREE.Group();
      wrap.scale.set(sx, sy, sz);
      wrap.add(mesh);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      proxy.add(wrap);
      return proxy;
    }

    const boxMesh = new THREE.Mesh(
      new THREE.BoxGeometry(stats.width * 0.94, stats.height * 0.62, stats.length * 0.96),
      bodyMat
    );
    boxMesh.position.y = stats.height * 0.45;
    boxMesh.castShadow = false;
    proxy.add(boxMesh);
    return proxy;
  }

  private buildCarConceptVehicle(paintHex: number): VehicleRig {
    const stats = VEHICLE_CATALOG.concept_coupe;
    const root = new THREE.Group();

    const paintMat = new THREE.MeshPhysicalMaterial({
      color: paintHex,
      metalness: 0.82,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.85
    });
    const brakeMat = new THREE.MeshStandardMaterial({
      color: 0xaa0015,
      emissive: 0xff0022,
      emissiveIntensity: 0.85
    });
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xf4fbff,
      emissive: 0xd8f0ff,
      emissiveIntensity: this.currentHeadlightEmissive,
      roughness: 0.08,
      metalness: 0.15
    });
    this.registeredHeadlightMats.push(headMat);

    const lod = new THREE.LOD();
    const detailGroup = new THREE.Group();

    if (this.conceptOptimizedParts.length > 0) {
      for (const part of this.conceptOptimizedParts) {
        const mat =
          part.bucket === 'paint'
            ? paintMat
            : part.bucket === 'brake'
              ? brakeMat
              : part.bucket === 'headlight'
                ? headMat
                : part.material;
        const mesh = new THREE.Mesh(part.geometry, mat);
        // Only cast shadow from the outer painted shell!
        mesh.castShadow = part.bucket === 'paint';
        mesh.receiveShadow = false;
        detailGroup.add(mesh);
      }
    } else {
      const fallback = this.buildLightweightCarLodProxy(stats, paintMat);
      detailGroup.add(fallback);
    }

    lod.addLevel(detailGroup, 0);
    lod.addLevel(this.buildLightweightCarLodProxy(stats, paintMat), 52);
    root.add(lod);

    const { cockpitRig, steeringWheel } = this.buildCockpitInteriorRig(stats, false);
    cockpitRig.visible = false;
    root.add(cockpitRig);

    const brakeLightMaterials = [brakeMat];
    const anchors = this.measureVehicleLampAnchors(detailGroup, stats);
    const { headlights, taillights, headlightBeams, headlightFlares, nitroFlames } = this.attachLightsAndNitro(
      root,
      stats,
      anchors,
      brakeLightMaterials,
      [headMat],
      true,
      true
    );

    return {
      root,
      stats,
      frontWheels: [],
      rearWheels: [],
      steeringWheelNode: steeringWheel,
      steeringSpinAxis: 'z',
      headlights,
      taillights,
      headlightMaterials: [headMat],
      headlightBeams,
      headlightFlares,
      brakeLightMaterials,
      nitroFlames,
      cockpitRig,
      bodyPaintMaterials: [paintMat]
    };
  }

  /**
   * Builds a realistic Objaverse vehicle (from harpreetsahota/grand-theft-gpu-assets)
   * which is already oriented +Z forward with wheels resting cleanly on y = 0!
   */
  private buildRealisticObjaverseVehicle(archetype: VehicleArchetypeId, gltf: GLTF, paintHex: number): VehicleRig {
    const stats = VEHICLE_CATALOG[archetype];
    const root = new THREE.Group();
    const carScene = gltf.scene.clone(true);
    carScene.updateMatrixWorld(true);

    const rawBox = new THREE.Box3().setFromObject(carScene);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);

    // Ensure longer horizontal axis aligns with Z (+Z forward)
    if (rawSize.x > rawSize.z * 1.15) {
      carScene.rotation.y = Math.PI / 2;
      carScene.updateMatrixWorld(true);
    }

    const box = new THREE.Box3().setFromObject(carScene);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const scale = stats.length / Math.max(size.z, 0.5);
    carScene.scale.setScalar(scale);
    carScene.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    root.add(carScene);

    const bodyPaintMaterials: THREE.MeshStandardMaterial[] = [];
    const preserveLivery =
      archetype === 'police' ||
      archetype === 'taxi' ||
      archetype === 'ambulance' ||
      archetype === 'firetruck' ||
      archetype === 'city_bus';

    let largestMesh: THREE.Mesh | null = null;
    let largestVerts = -1;
    const brakeLightMaterials: THREE.MeshStandardMaterial[] = [];
    const headlightMaterials: THREE.MeshStandardMaterial[] = [];
    let hasNativeHeadMesh = false;
    let hasNativeTailMesh = false;

    carScene.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      const verts = mesh.geometry?.attributes?.position?.count || 0;
      if (verts > largestVerts) {
        largestVerts = verts;
        largestMesh = mesh;
      }
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat && mat.isMeshStandardMaterial) {
        const mn = (mat.name || mesh.name || '').toLowerCase();
        if (/glass|window|windshield/i.test(mn)) {
          mesh.material = new THREE.MeshStandardMaterial({
            color: 0x99ccff,
            metalness: 0.85,
            roughness: 0.06,
            transparent: true,
            opacity: 0.34
          });
        } else if (/redlight|taillight|brakelight/i.test(mn)) {
          const tailMat = new THREE.MeshStandardMaterial({
            color: 0xaa0015,
            emissive: 0xff162e,
            emissiveIntensity: 0.85,
            roughness: 0.2
          });
          mesh.material = tailMat;
          brakeLightMaterials.push(tailMat);
          hasNativeTailMesh = true;
        } else if (/headlight|miner_headlights|^light$/i.test(mn)) {
          const headMat = new THREE.MeshStandardMaterial({
            color: 0xf4fbff,
            emissive: 0xd8f0ff,
            emissiveIntensity: this.currentHeadlightEmissive,
            roughness: 0.1,
            metalness: 0.12
          });
          mesh.material = headMat;
          headlightMaterials.push(headMat);
          this.registeredHeadlightMats.push(headMat);
          hasNativeHeadMesh = true;
        } else if (!preserveLivery && /body|paint|car_color|chassis|chasis|material/i.test(mn)) {
          const physPaint = new THREE.MeshPhysicalMaterial({
            name: mat.name,
            color: mat.color ? mat.color.clone().lerp(new THREE.Color(paintHex), mat.map ? 0.25 : 0.65) : new THREE.Color(paintHex),
            map: mat.map || null,
            normalMap: mat.normalMap || null,
            roughnessMap: mat.roughnessMap || null,
            metalness: Math.max(0.52, mat.metalness),
            roughness: Math.min(0.24, mat.roughness),
            clearcoat: 1.0,
            clearcoatRoughness: 0.07,
            envMapIntensity: 1.7
          });
          mesh.material = physPaint;
          bodyPaintMaterials.push(physPaint);
        }
      }
    });
    if (largestMesh) {
      (largestMesh as THREE.Mesh).castShadow = true;
    }

    const { cockpitRig, steeringWheel } = this.buildCockpitInteriorRig(stats, true);
    cockpitRig.visible = false;
    root.add(cockpitRig);

    let policeLightbar: VehicleRig['policeLightbar'];
    if (archetype === 'police' || archetype === 'ambulance' || archetype === 'firetruck') {
      const scaledH = size.y * scale;
      policeLightbar = this.attachPoliceLightbar(
        root,
        scaledH + 0.04,
        archetype === 'police' ? 0.0 : stats.length * 0.22
      );
    }

    const anchors = this.measureVehicleLampAnchors(carScene, stats);
    const { headlights, taillights, headlightBeams, headlightFlares, nitroFlames } = this.attachLightsAndNitro(
      root,
      stats,
      anchors,
      brakeLightMaterials,
      headlightMaterials,
      hasNativeHeadMesh,
      hasNativeTailMesh
    );

    return {
      root,
      stats,
      frontWheels: [],
      rearWheels: [],
      steeringWheelNode: steeringWheel,
      steeringSpinAxis: 'z',
      headlights,
      taillights,
      headlightMaterials,
      headlightBeams,
      headlightFlares,
      brakeLightMaterials,
      policeLightbar,
      nitroFlames,
      cockpitRig,
      bodyPaintMaterials
    };
  }

  private buildMilkTruckVehicle(paintHex: number): VehicleRig {
    const stats = VEHICLE_CATALOG.truck;
    const root = new THREE.Group();
    const truckScene = this.truckTemplate!.scene.clone(true);
    truckScene.updateMatrixWorld(true);

    const fullBox = new THREE.Box3().setFromObject(truckScene);
    const fullCenter = new THREE.Vector3();
    fullBox.getCenter(fullCenter);

    const glassCenter = new THREE.Vector3();
    let glassCount = 0;
    const bodyPaintMaterials: THREE.MeshStandardMaterial[] = [];

    truckScene.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      const m = mesh.material as THREE.MeshStandardMaterial;
      if (m && /glass/i.test(m.name)) {
        const bc = new THREE.Vector3();
        new THREE.Box3().setFromObject(mesh).getCenter(bc);
        glassCenter.add(bc);
        glassCount++;
        mesh.material = new THREE.MeshStandardMaterial({
          color: 0x99ccff,
          transparent: true,
          opacity: 0.3,
          roughness: 0.08,
          metalness: 0.75
        });
      } else if (m && /truck/i.test(m.name)) {
        const cloned = m.clone();
        cloned.color.lerp(new THREE.Color(paintHex), 0.18);
        mesh.material = cloned;
        bodyPaintMaterials.push(cloned);
      }
    });

    if (glassCount > 0) {
      glassCenter.divideScalar(glassCount);
      const fwd = glassCenter.sub(fullCenter);
      fwd.y = 0;
      if (fwd.lengthSq() > 0.001) {
        const rawAngle = Math.atan2(fwd.x, fwd.z);
        truckScene.rotation.y = -Math.round(rawAngle / (Math.PI / 2)) * (Math.PI / 2);
      }
    }

    truckScene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(truckScene);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const scale = stats.length / Math.max(size.z, 1);
    truckScene.scale.setScalar(scale);
    truckScene.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    root.add(truckScene);

    const { cockpitRig, steeringWheel } = this.buildCockpitInteriorRig(stats, true);
    cockpitRig.visible = false;
    root.add(cockpitRig);

    const brakeLightMaterials: THREE.MeshStandardMaterial[] = [];
    const headlightMaterials: THREE.MeshStandardMaterial[] = [];
    const anchors = this.measureVehicleLampAnchors(truckScene, stats);
    const { headlights, taillights, headlightBeams, headlightFlares, nitroFlames } = this.attachLightsAndNitro(
      root,
      stats,
      anchors,
      brakeLightMaterials,
      headlightMaterials,
      false,
      false
    );

    return {
      root,
      stats,
      frontWheels: [],
      rearWheels: [],
      steeringWheelNode: steeringWheel,
      steeringSpinAxis: 'z',
      headlights,
      taillights,
      headlightMaterials,
      headlightBeams,
      headlightFlares,
      brakeLightMaterials,
      nitroFlames,
      cockpitRig,
      bodyPaintMaterials
    };
  }

  private buildFallbackBoxVehicle(archetype: VehicleArchetypeId, paintHex: number): VehicleRig {
    const stats = VEHICLE_CATALOG[archetype];
    const root = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: paintHex, metalness: 0.6, roughness: 0.25 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(stats.width, stats.height * 0.65, stats.length), mat);
    body.position.y = stats.height * 0.5;
    root.add(body);
    const { cockpitRig, steeringWheel } = this.buildCockpitInteriorRig(stats, true);
    cockpitRig.visible = false;
    root.add(cockpitRig);
    const brakeLightMaterials: THREE.MeshStandardMaterial[] = [];
    const headlightMaterials: THREE.MeshStandardMaterial[] = [];
    const anchors = this.measureVehicleLampAnchors(body, stats);
    const { headlights, taillights, headlightBeams, headlightFlares, nitroFlames } = this.attachLightsAndNitro(
      root,
      stats,
      anchors,
      brakeLightMaterials,
      headlightMaterials,
      false,
      false
    );
    return {
      root,
      stats,
      frontWheels: [],
      rearWheels: [],
      steeringWheelNode: steeringWheel,
      steeringSpinAxis: 'z',
      headlights,
      taillights,
      headlightMaterials,
      headlightBeams,
      headlightFlares,
      brakeLightMaterials,
      nitroFlames,
      cockpitRig,
      bodyPaintMaterials: [mat]
    };
  }

  private buildCockpitInteriorRig(
    stats: VehicleStats,
    includeDash: boolean
  ): { cockpitRig: THREE.Group; steeringWheel: THREE.Group } {
    const cockpitRig = new THREE.Group();
    const eye = stats.driverEyeLocal;

    const dashMat = new THREE.MeshStandardMaterial({ color: 0x151722, roughness: 0.72, metalness: 0.2 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x222531, roughness: 0.55 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x00f0ff, emissive: 0x00f0ff, emissiveIntensity: 1.4 });

    if (includeDash) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(stats.width - 0.38, 0.22, 0.38), dashMat);
      dash.position.set(0, eye.y - 0.32, eye.z + 0.52);
      cockpitRig.add(dash);

      const cluster = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.1), accentMat);
      cluster.position.set(eye.x, eye.y - 0.2, eye.z + 0.31);
      cluster.rotation.y = Math.PI;
      cluster.rotation.x = -0.22;
      cockpitRig.add(cluster);
    }

    const wheelMount = new THREE.Group();
    wheelMount.position.set(eye.x, eye.y - 0.21, eye.z + 0.34);
    wheelMount.rotation.x = 0.28;

    const steeringWheel = new THREE.Group();
    steeringWheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.02, 8, 20), leatherMat));

    const topMarker = new THREE.Mesh(
      new THREE.BoxGeometry(0.026, 0.044, 0.044),
      new THREE.MeshStandardMaterial({ color: 0xff2e93, emissive: 0xff2e93, emissiveIntensity: 0.8 })
    );
    topMarker.position.set(0, 0.16, 0);
    steeringWheel.add(topMarker);

    steeringWheel.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.02), dashMat));
    const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.15, 0.02), dashMat);
    spokeV.position.set(0, -0.075, 0);
    steeringWheel.add(spokeV);

    wheelMount.add(steeringWheel);
    cockpitRig.add(wheelMount);

    return { cockpitRig, steeringWheel };
  }

  private getStrobeGlowTexture(): THREE.CanvasTexture {
    if (this.strobeGlowTexture) return this.strobeGlowTexture;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.65)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    this.strobeGlowTexture = new THREE.CanvasTexture(canvas);
    return this.strobeGlowTexture;
  }

  private attachPoliceLightbar(
    root: THREE.Group,
    y: number,
    z: number
  ): NonNullable<VehicleRig['policeLightbar']> {
    const barBase = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 0.07, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x161820, metalness: 0.7, roughness: 0.3 })
    );
    barBase.position.set(0, y, z);
    root.add(barBase);

    const redMat = new THREE.MeshStandardMaterial({ color: 0xff1e38, emissive: 0xff1e38, emissiveIntensity: 2.5 });
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x1e88ff, emissive: 0x1e88ff, emissiveIntensity: 2.5 });

    const redMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.22), redMat);
    redMesh.position.set(0.29, y + 0.08, z);
    root.add(redMesh);

    const blueMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.22), blueMat);
    blueMesh.position.set(-0.29, y + 0.08, z);
    root.add(blueMesh);

    // Zero-PointLight additive strobe halos (eliminates dynamic light shader recompilation & fragment loops!)
    const glowTex = this.getStrobeGlowTexture();
    const redGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xff2244,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0,
        depthWrite: false
      })
    );
    redGlow.position.set(0.32, y + 0.16, z);
    redGlow.scale.set(2.4, 2.4, 1);
    redGlow.visible = false;
    root.add(redGlow);

    const blueGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0x2288ff,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0,
        depthWrite: false
      })
    );
    blueGlow.position.set(-0.32, y + 0.16, z);
    blueGlow.scale.set(2.4, 2.4, 1);
    blueGlow.visible = false;
    root.add(blueGlow);

    return { redMesh, blueMesh, redGlow, blueGlow };
  }

  private getContactShadowMaterial(): THREE.MeshBasicMaterial {
    if (this.contactShadowMat) return this.contactShadowMat;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 14, 64, 64, 60);
    grad.addColorStop(0, 'rgba(0,0,0,0.88)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.52)');
    grad.addColorStop(0.85, 'rgba(0,0,0,0.16)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });
    return this.contactShadowMat;
  }

  private getHeadlightBeamMaterial(): THREE.MeshBasicMaterial {
    if (this.headlightBeamMat) return this.headlightBeamMat;
    const w = 256;
    const h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(w, h);
    const data = img.data;

    // PlaneGeometry rotated -PI/2 around X maps canvas y=0 (UV.y=1) to -Z (front bumper)
    // and canvas y=h-1 (UV.y=0) to +Z (forward down the road).
    const lampXs = [0.33, 0.67];
    for (let py = 0; py < h; py++) {
      const fwd = py / (h - 1); // 0 = right at front bumper, 1 = 13.5m forward
      // Smooth entry right at bumper + smooth inverse-square-like falloff to zero before far border
      const nearFade = THREE.MathUtils.smoothstep(fwd, 0.0, 0.055);
      const farFade = Math.pow(Math.max(0, 1 - fwd), 1.75) * THREE.MathUtils.smoothstep(1 - fwd, 0.0, 0.14);
      const longFalloff = nearFade * farFade;
      if (longFalloff <= 0.0005) continue;

      const halfSpread = 0.065 + fwd * 0.29;
      for (let px = 0; px < w; px++) {
        const u = px / (w - 1);
        const sideEdgeFade = THREE.MathUtils.smoothstep(u, 0.0, 0.12) * THREE.MathUtils.smoothstep(1 - u, 0.0, 0.12);
        let intensity = 0;
        for (let k = 0; k < 2; k++) {
          const du = (u - lampXs[k]) / halfSpread;
          intensity += Math.exp(-du * du * 2.15);
        }
        // Subtle warm-white xenon core fading to cool ice-blue outer fringe
        const val = Math.min(1, intensity * 0.85) * longFalloff * sideEdgeFade;
        const idx = (py * w + px) * 4;
        data[idx] = Math.round(238 + 17 * Math.min(1, intensity * 0.6));
        data[idx + 1] = Math.round(244 + 10 * Math.min(1, intensity * 0.5));
        data[idx + 2] = 255;
        data[idx + 3] = Math.round(Math.min(1, val) * 255);
      }
    }
    ctx.putImageData(img, 0, 0);

    const tex = new THREE.CanvasTexture(c);
    const beamOpacity = this.currentTimeOfDay === 'night' ? 0.34 : this.currentTimeOfDay === 'sunset' ? 0.17 : 0.0;
    this.headlightBeamMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: beamOpacity,
      visible: beamOpacity > 0.005,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2
    });
    return this.headlightBeamMat;
  }

  private getHeadlightFlareMaterial(): THREE.SpriteMaterial {
    if (this.headlightFlareMat) return this.headlightFlareMat;
    const w = 128;
    const h = 64;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(w, h);
    const data = img.data;

    for (let py = 0; py < h; py++) {
      const ny = (py / (h - 1)) * 2 - 1;
      for (let px = 0; px < w; px++) {
        const nx = (px / (w - 1)) * 2 - 1;
        const rCore = Math.hypot(nx * 1.45, ny * 1.35);
        const core = Math.exp(-rCore * rCore * 6.5);
        const halo = Math.exp(-rCore * rCore * 1.9) * 0.42;
        const streak = Math.exp(-nx * nx * 2.2) * Math.exp(-ny * ny * 18.0) * 0.48;
        const edge = Math.max(0, 1 - Math.hypot(nx, ny));
        const alpha = Math.min(1, (core + halo + streak) * THREE.MathUtils.smoothstep(edge, 0, 0.25));
        const idx = (py * w + px) * 4;
        data[idx] = 242;
        data[idx + 1] = 248;
        data[idx + 2] = 255;
        data[idx + 3] = Math.round(alpha * 255);
      }
    }
    ctx.putImageData(img, 0, 0);

    const tex = new THREE.CanvasTexture(c);
    const flareOpacity = this.currentTimeOfDay === 'night' ? 0.88 : this.currentTimeOfDay === 'sunset' ? 0.54 : 0.16;
    this.headlightFlareMat = new THREE.SpriteMaterial({
      map: tex,
      color: 0xeaf6ff,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: flareOpacity,
      depthWrite: false
    });
    return this.headlightFlareMat;
  }

  private measureVehicleLampAnchors(
    modelRoot: THREE.Object3D,
    stats: VehicleStats
  ): { frontX: number; frontY: number; frontZ: number; rearX: number; rearY: number; rearZ: number } {
    modelRoot.updateMatrixWorld(true);
    const minFrontX = stats.width * 0.2;
    const maxFrontX = stats.width * 0.46;
    const minFrontY = Math.max(0.26, stats.wheelRadius * 0.72);
    const maxFrontY = Math.min(1.12, stats.height * 0.62);
    const minRearY = Math.max(0.3, stats.wheelRadius * 0.8);
    const maxRearY = Math.min(1.18, stats.height * 0.66);

    let bestFrontZ = -Infinity;
    let frontXSum = 0;
    let frontYSum = 0;
    let frontCount = 0;

    let bestRearZ = Infinity;
    let rearXSum = 0;
    let rearYSum = 0;
    let rearCount = 0;

    const v = new THREE.Vector3();
    const invParent = new THREE.Matrix4();
    if (modelRoot.parent) {
      modelRoot.parent.updateMatrixWorld(true);
      invParent.copy(modelRoot.parent.matrixWorld).invert();
    }
    const localMat = new THREE.Matrix4();

    // Pass 1: find true extreme front/rear Z in lamp band
    modelRoot.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const pos = mesh.geometry?.attributes?.position;
      if (!pos) return;
      localMat.multiplyMatrices(invParent, mesh.matrixWorld);
      const step = Math.max(1, Math.floor(pos.count / 1200));
      for (let i = 0; i < pos.count; i += step) {
        v.fromBufferAttribute(pos, i).applyMatrix4(localMat);
        const ax = Math.abs(v.x);
        if (ax < minFrontX || ax > maxFrontX) continue;
        if (v.z > stats.length * 0.22 && v.y >= minFrontY && v.y <= maxFrontY) {
          if (v.z > bestFrontZ) bestFrontZ = v.z;
        } else if (v.z < -stats.length * 0.22 && v.y >= minRearY && v.y <= maxRearY) {
          if (v.z < bestRearZ) bestRearZ = v.z;
        }
      }
    });

    // Pass 2: average (|x|, y) of frontmost / rearmost bumper contour points
    if (bestFrontZ > -Infinity || bestRearZ < Infinity) {
      modelRoot.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const mesh = obj as THREE.Mesh;
        const pos = mesh.geometry?.attributes?.position;
        if (!pos) return;
        localMat.multiplyMatrices(invParent, mesh.matrixWorld);
        const step = Math.max(1, Math.floor(pos.count / 1200));
        for (let i = 0; i < pos.count; i += step) {
          v.fromBufferAttribute(pos, i).applyMatrix4(localMat);
          const ax = Math.abs(v.x);
          if (ax < minFrontX || ax > maxFrontX) continue;
          if (bestFrontZ > -Infinity && v.z >= bestFrontZ - 0.14 && v.y >= minFrontY && v.y <= maxFrontY) {
            frontXSum += ax;
            frontYSum += v.y;
            frontCount++;
          } else if (bestRearZ < Infinity && v.z <= bestRearZ + 0.14 && v.y >= minRearY && v.y <= maxRearY) {
            rearXSum += ax;
            rearYSum += v.y;
            rearCount++;
          }
        }
      });
    }

    const fallbackFrontX = stats.width * 0.34;
    const fallbackFrontY = Math.min(0.68, stats.height * 0.42);
    const fallbackFrontZ = stats.length * 0.47;

    return {
      frontX: frontCount > 0 ? THREE.MathUtils.clamp(frontXSum / frontCount, stats.width * 0.24, stats.width * 0.42) : fallbackFrontX,
      frontY: frontCount > 0 ? THREE.MathUtils.clamp(frontYSum / frontCount, minFrontY, maxFrontY) : fallbackFrontY,
      frontZ: bestFrontZ > -Infinity ? bestFrontZ : fallbackFrontZ,
      rearX: rearCount > 0 ? THREE.MathUtils.clamp(rearXSum / rearCount, stats.width * 0.24, stats.width * 0.42) : fallbackFrontX,
      rearY: rearCount > 0 ? THREE.MathUtils.clamp(rearYSum / rearCount, minRearY, maxRearY) : fallbackFrontY + 0.05,
      rearZ: bestRearZ < Infinity ? bestRearZ : -fallbackFrontZ
    };
  }

  private attachLightsAndNitro(
    root: THREE.Group,
    stats: VehicleStats,
    anchors: { frontX: number; frontY: number; frontZ: number; rearX: number; rearY: number; rearZ: number },
    brakeLightMaterials: THREE.MeshStandardMaterial[],
    headlightMaterials: THREE.MeshStandardMaterial[],
    hasNativeHeadMesh: boolean,
    hasNativeTailMesh: boolean
  ): {
    headlights: THREE.Mesh[];
    taillights: THREE.Mesh[];
    headlightBeams: THREE.Object3D[];
    headlightFlares: THREE.Object3D[];
    nitroFlames: THREE.Mesh[];
  } {
    // 1. Under-chassis GTA-style soft Contact AO Shadow plane
    const aoW = stats.width * 1.18;
    const aoL = stats.length * 1.1;
    const aoMesh = new THREE.Mesh(new THREE.PlaneGeometry(aoW, aoL), this.getContactShadowMaterial());
    aoMesh.rotation.x = -Math.PI / 2;
    aoMesh.position.set(0, 0.022, 0);
    root.add(aoMesh);

    // 2. Correctly-oriented soft Ground-projected Xenon Headlight Road Beam (fades forward from front bumper!)
    const beamLen = 13.5;
    const beamMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(stats.width * 2.35, beamLen),
      this.getHeadlightBeamMaterial()
    );
    beamMesh.rotation.x = -Math.PI / 2;
    beamMesh.position.set(0, 0.032, anchors.frontZ + beamLen * 0.5 - 0.15);
    root.add(beamMesh);

    // 3. Flush soft Xenon Projector Lens Glow Halos at exact measured bumper lamp surface!
    const flareMat = this.getHeadlightFlareMaterial();
    const headlightFlares: THREE.Object3D[] = [];
    for (const side of [-1, 1]) {
      const sprite = new THREE.Sprite(flareMat);
      sprite.position.set(side * anchors.frontX, anchors.frontY, anchors.frontZ + 0.024);
      sprite.scale.set(0.46, 0.24, 1);
      root.add(sprite);
      headlightFlares.push(sprite);
    }

    const headlights: THREE.Mesh[] = [];
    const taillights: THREE.Mesh[] = [];

    // Only attach sleek flush contoured LED projector strips if the GLB lacks a dedicated headlight sub-mesh
    if (!hasNativeHeadMesh) {
      const headMat = new THREE.MeshStandardMaterial({
        color: 0xf4fbff,
        emissive: 0xd8f0ff,
        emissiveIntensity: this.currentHeadlightEmissive,
        roughness: 0.1,
        metalness: 0.15
      });
      this.registeredHeadlightMats.push(headMat);
      headlightMaterials.push(headMat);

      const hlL = new THREE.BoxGeometry(0.15, 0.048, 0.018);
      hlL.rotateY(-0.16);
      hlL.translate(-anchors.frontX, anchors.frontY, anchors.frontZ + 0.004);
      const hlR = new THREE.BoxGeometry(0.15, 0.048, 0.018);
      hlR.rotateY(0.16);
      hlR.translate(anchors.frontX, anchors.frontY, anchors.frontZ + 0.004);
      const hlMerged = mergeGeometries([hlL, hlR], false)!;
      hlL.dispose();
      hlR.dispose();
      const hlMesh = new THREE.Mesh(hlMerged, headMat);
      root.add(hlMesh);
      headlights.push(hlMesh);
    }

    if (!hasNativeTailMesh) {
      const tailMat = new THREE.MeshStandardMaterial({
        color: 0xaa0014,
        emissive: 0xff162e,
        emissiveIntensity: 0.85,
        roughness: 0.18
      });
      brakeLightMaterials.push(tailMat);

      const tlL = new THREE.BoxGeometry(0.18, 0.048, 0.016);
      tlL.translate(-anchors.rearX, anchors.rearY, anchors.rearZ - 0.004);
      const tlR = new THREE.BoxGeometry(0.18, 0.048, 0.016);
      tlR.translate(anchors.rearX, anchors.rearY, anchors.rearZ - 0.004);
      const tlMerged = mergeGeometries([tlL, tlR], false)!;
      tlL.dispose();
      tlR.dispose();
      const tlMesh = new THREE.Mesh(tlMerged, tailMat);
      root.add(tlMesh);
      taillights.push(tlMesh);
    }

    const nitroFlames: THREE.Mesh[] = [];
    const flameMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.85 });
    const flameGeo = new THREE.ConeGeometry(0.11, 0.92, 6);
    for (const side of [-1, 1]) {
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.rotation.x = -Math.PI / 2;
      flame.position.set(side * (anchors.rearX * 0.45), 0.34, anchors.rearZ - 0.46);
      flame.visible = false;
      root.add(flame);
      nitroFlames.push(flame);
    }

    return { headlights, taillights, headlightBeams: [beamMesh], headlightFlares, nitroFlames };
  }

  private getTeakDeckTexture(): THREE.CanvasTexture {
    if (this.teakDeckTexture) return this.teakDeckTexture;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#9c6b3b';
    ctx.fillRect(0, 0, 256, 512);

    const planks = 12;
    const pw = 256 / planks;
    for (let i = 0; i < planks; i++) {
      const shade = 142 + ((i * 17) % 24) - 12;
      ctx.fillStyle = `rgb(${shade}, ${Math.round(shade * 0.67)}, ${Math.round(shade * 0.36)})`;
      ctx.fillRect(i * pw + 2, 0, pw - 3, 512);
      // Subtle grain streaks
      ctx.fillStyle = 'rgba(72, 42, 18, 0.14)';
      for (let g = 0; g < 6; g++) {
        ctx.fillRect(i * pw + 3 + ((g * 7 + i * 3) % Math.max(4, Math.floor(pw - 5))), 0, 1.5, 512);
      }
      // Dark marine caulking seam
      ctx.fillStyle = '#241b14';
      ctx.fillRect(i * pw, 0, 2, 512);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    this.teakDeckTexture = tex;
    return tex;
  }

  private getBoatWakeTexture(): THREE.CanvasTexture {
    if (this.boatWakeTexture) return this.boatWakeTexture;
    const w = 256;
    const h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(w, h);
    const data = img.data;

    // PlaneGeometry rotated -PI/2 around X: y=0 (UV.y=1) is -Z (far behind stern),
    // y=h-1 (UV.y=0) is +Z (at stern transom).
    for (let py = 0; py < h; py++) {
      const distBack = 1 - py / (h - 1); // 0 = at stern, 1 = far behind stern
      const fadeBack = Math.pow(Math.max(0, 1 - distBack), 1.35) * THREE.MathUtils.smoothstep(distBack, 0.0, 0.06);
      if (fadeBack <= 0.001) continue;
      const armOffset = 0.09 + distBack * 0.34;
      const armWidth = 0.045 + distBack * 0.085;

      for (let px = 0; px < w; px++) {
        const u = px / (w - 1) - 0.5;
        const au = Math.abs(u);
        // Kelvin V-wake arms + churning central propeller wash
        const armD = (au - armOffset) / armWidth;
        const vArm = Math.exp(-armD * armD * 2.4);
        const propRatio = au / (0.065 + distBack * 0.14);
        const propWash = Math.exp(-propRatio * propRatio * 2.0) * Math.pow(Math.max(0, 1 - distBack), 0.7) * 0.85;
        // Frothy cellular breakup noise
        const n1 = Math.sin(px * 0.42 + py * 0.25) * Math.cos(px * 0.19 - py * 0.37) * 0.5 + 0.5;
        const n2 = Math.sin(px * 0.85 - py * 0.55) * 0.5 + 0.5;
        const foam = (vArm * 0.95 + propWash) * (0.58 + 0.42 * n1 * (0.65 + 0.35 * n2)) * fadeBack;
        const borderFade = THREE.MathUtils.smoothstep(0.5 - au, 0.0, 0.09);

        const idx = (py * w + px) * 4;
        data[idx] = 235;
        data[idx + 1] = 249;
        data[idx + 2] = 255;
        data[idx + 3] = Math.round(Math.min(1, foam * borderFade) * 255);
      }
    }
    ctx.putImageData(img, 0, 0);

    const tex = new THREE.CanvasTexture(c);
    this.boatWakeTexture = tex;
    return tex;
  }

  /**
   * Builds a smooth parametric lofted Deep-V marine hull BufferGeometry (+Z bow, -Z transom).
   */
  private createLoftedBoatHullGeometry(
    length: number,
    halfBeam: number,
    keelY: number,
    gunwaleY: number,
    bowSheerRise: number
  ): THREE.BufferGeometry {
    const stations = 18;
    const profilePts = 7; // port gunwale -> port sheer -> port chine -> keel -> stbd chine -> stbd sheer -> stbd gunwale
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= stations; i++) {
      const t = i / stations; // 0 = stern (-L/2), 1 = sharp bow (+L/2)
      const z = (t - 0.5) * length;
      // Smooth maritime planform beam curve: full aft/midship, sharp convex taper to bow
      const beamScale = t < 0.38 ? 0.88 + 0.12 * Math.sin((t / 0.38) * Math.PI * 0.5) : Math.pow(Math.max(0, 1 - (t - 0.38) / 0.62), 0.72);
      const w = Math.max(0.015, halfBeam * beamScale);
      const chineW = w * (0.84 - t * 0.12);
      const sheerY = gunwaleY + Math.pow(t, 2.1) * bowSheerRise;
      const chineY = keelY + (sheerY - keelY) * (0.34 + t * 0.36);
      const curKeelY = keelY + Math.pow(Math.max(0, t - 0.55) / 0.45, 1.9) * (sheerY - keelY - 0.08);

      const ring: [number, number][] = [
        [w, sheerY],
        [w * 1.02, chineY + (sheerY - chineY) * 0.45],
        [chineW, chineY],
        [0, curKeelY],
        [-chineW, chineY],
        [-w * 1.02, chineY + (sheerY - chineY) * 0.45],
        [-w, sheerY]
      ];

      for (let j = 0; j < profilePts; j++) {
        positions.push(ring[j][0], ring[j][1], z);
        uvs.push(t * 2, j / (profilePts - 1));
      }
    }

    for (let i = 0; i < stations; i++) {
      for (let j = 0; j < profilePts - 1; j++) {
        const a = i * profilePts + j;
        const b = (i + 1) * profilePts + j;
        const c = (i + 1) * profilePts + (j + 1);
        const d = i * profilePts + (j + 1);
        indices.push(a, d, b, b, d, c);
      }
    }

    // Close stern transom (i = 0)
    const sternCenterIdx = positions.length / 3;
    positions.push(0, (keelY + gunwaleY) * 0.52, -length * 0.5);
    uvs.push(0, 0.5);
    for (let j = 0; j < profilePts - 1; j++) {
      indices.push(sternCenterIdx, j, j + 1);
    }

    // Close foredeck + gunwale top cap from port gunwale (j=0) to starboard gunwale (j=6)
    const deckStartIdx = positions.length / 3;
    for (let i = 0; i <= stations; i++) {
      const t = i / stations;
      const z = (t - 0.5) * length;
      const beamScale = t < 0.38 ? 0.88 + 0.12 * Math.sin((t / 0.38) * Math.PI * 0.5) : Math.pow(Math.max(0, 1 - (t - 0.38) / 0.62), 0.72);
      const w = Math.max(0.015, halfBeam * beamScale);
      const sheerY = gunwaleY + Math.pow(t, 2.1) * bowSheerRise;
      const crownY = sheerY + (t > 0.45 ? 0.12 * Math.sin(((t - 0.45) / 0.55) * Math.PI) : 0.02);
      positions.push(w, sheerY, z);
      uvs.push(0, t * 2);
      positions.push(0, crownY, z);
      uvs.push(0.5, t * 2);
      positions.push(-w, sheerY, z);
      uvs.push(1, t * 2);
    }
    for (let i = 0; i < stations; i++) {
      const rowA = deckStartIdx + i * 3;
      const rowB = deckStartIdx + (i + 1) * 3;
      indices.push(rowA, rowB, rowA + 1, rowA + 1, rowB, rowB + 1);
      indices.push(rowA + 1, rowB + 1, rowA + 2, rowA + 2, rowB + 1, rowB + 2);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }

  private buildBoatVehicle(archetype: 'speedboat' | 'yacht', paintHex: number): VehicleRig {
    const stats = VEHICLE_CATALOG[archetype];
    const isYacht = archetype === 'yacht';
    const root = new THREE.Group();

    const hullMat = new THREE.MeshPhysicalMaterial({
      color: isYacht ? 0xf6f8fb : paintHex,
      metalness: isYacht ? 0.22 : 0.36,
      roughness: 0.13,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.75
    });
    const accentMat = new THREE.MeshPhysicalMaterial({
      color: isYacht ? 0x102848 : 0xf4f7fb,
      metalness: 0.45,
      roughness: 0.18,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08
    });
    const teakMat = new THREE.MeshStandardMaterial({
      map: this.getTeakDeckTexture(),
      roughness: 0.56,
      metalness: 0.06,
      envMapIntensity: 0.9
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe6ecf5,
      metalness: 0.94,
      roughness: 0.12,
      envMapIntensity: 1.8
    });
    const leatherMat = new THREE.MeshStandardMaterial({
      color: isYacht ? 0xf0e8dc : 0x202430,
      roughness: 0.58,
      metalness: 0.06
    });
    const leatherAccentMat = new THREE.MeshStandardMaterial({
      color: isYacht ? 0x1c3556 : paintHex,
      roughness: 0.52,
      metalness: 0.1
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x2a5478,
      metalness: 0.88,
      roughness: 0.05,
      transparent: true,
      opacity: 0.44
    });
    const engineMat = new THREE.MeshStandardMaterial({
      color: 0x151820,
      metalness: 0.65,
      roughness: 0.25
    });
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0xc89a4a,
      metalness: 0.88,
      roughness: 0.22
    });

    const keelY = -0.34;
    const gunwaleY = isYacht ? 0.72 : 0.52;
    const bowRise = isYacht ? 0.42 : 0.26;
    const halfBeam = stats.width * 0.5;

    // 1. Sculpted Lofted Deep-V Marine Hull
    const hullGeo = this.createLoftedBoatHullGeometry(stats.length, halfBeam, keelY, gunwaleY, bowRise);
    const hullMesh = new THREE.Mesh(hullGeo, hullMat);
    hullMesh.castShadow = true;
    hullMesh.receiveShadow = true;
    root.add(hullMesh);

    // Contrasting racing / waterline sheer stripe along both sides
    const stripeGeo = new THREE.BoxGeometry(stats.width * 0.96, isYacht ? 0.14 : 0.11, stats.length * 0.64);
    const stripeMesh = new THREE.Mesh(stripeGeo, accentMat);
    stripeMesh.position.set(0, gunwaleY - 0.16, -stats.length * 0.06);
    root.add(stripeMesh);

    // 2. Varnished Teak Cockpit Deck, Foredeck Inlay & Aft Swim Platform
    const deckY = isYacht ? 0.78 : 0.56;
    const cockpitDeck = new THREE.Mesh(
      new THREE.BoxGeometry(stats.width * 0.76, 0.08, stats.length * 0.48),
      teakMat
    );
    cockpitDeck.position.set(0, deckY - 0.02, -stats.length * 0.12);
    cockpitDeck.receiveShadow = true;
    root.add(cockpitDeck);

    const foreTeak = new THREE.Mesh(
      new THREE.BoxGeometry(stats.width * 0.42, 0.06, stats.length * 0.28),
      teakMat
    );
    foreTeak.position.set(0, gunwaleY + bowRise * 0.34, stats.length * 0.24);
    foreTeak.rotation.x = -0.09;
    root.add(foreTeak);

    const swimPlatform = new THREE.Mesh(
      new THREE.BoxGeometry(stats.width * 0.82, 0.09, 0.68),
      teakMat
    );
    swimPlatform.position.set(0, 0.22, -stats.length * 0.5 - 0.24);
    root.add(swimPlatform);

    // 3. Wrap-around Smoked Curved Windshield & Yacht Superstructure
    const seat = stats.driverSeatLocal;
    if (isYacht) {
      // Swept Sport-Yacht Saloon Cabin & Panoramic Windows
      const cabinBase = new THREE.Mesh(new THREE.BoxGeometry(stats.width * 0.74, 0.96, 3.6), hullMat);
      cabinBase.position.set(0, deckY + 0.46, 0.3);
      cabinBase.castShadow = true;
      root.add(cabinBase);

      const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(stats.width * 0.68, 0.14, 3.3), hullMat);
      cabinRoof.position.set(0, deckY + 1.0, 0.1);
      root.add(cabinRoof);

      const frontWindshield = new THREE.Mesh(new THREE.BoxGeometry(stats.width * 0.7, 0.68, 0.08), glassMat);
      frontWindshield.position.set(0, deckY + 0.62, 2.24);
      frontWindshield.rotation.x = -0.68;
      root.add(frontWindshield);

      const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(stats.width * 0.76, 0.42, 2.65), glassMat);
      sideGlass.position.set(0, deckY + 0.56, 0.25);
      root.add(sideGlass);

      // Swept Radar Arch & Mast
      for (const side of [-1, 1]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.05, 0.34), hullMat);
        pillar.position.set(side * (stats.width * 0.34), deckY + 1.38, -0.75);
        pillar.rotation.x = -0.32;
        root.add(pillar);
      }
      const archTop = new THREE.Mesh(new THREE.BoxGeometry(stats.width * 0.74, 0.14, 0.36), hullMat);
      archTop.position.set(0, deckY + 1.88, -0.92);
      root.add(archTop);

      const radarDome = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.2, 14), hullMat);
      radarDome.position.set(0, deckY + 2.04, -0.92);
      root.add(radarDome);

      // Foredeck Twin Sun-Lounger Pads
      const sunPad = new THREE.Mesh(new THREE.BoxGeometry(stats.width * 0.56, 0.12, 1.9), leatherMat);
      sunPad.position.set(0, gunwaleY + bowRise * 0.44, 2.9);
      sunPad.rotation.x = -0.07;
      root.add(sunPad);
    } else {
      // Sleek Offshore Speedboat Raked Wrap-Around Windshield
      const windshield = new THREE.Mesh(new THREE.BoxGeometry(stats.width * 0.72, 0.48, 0.06), glassMat);
      windshield.position.set(0, deckY + 0.34, seat.z + 1.05);
      windshield.rotation.x = -0.76;
      root.add(windshield);

      const topFrame = new THREE.Mesh(new THREE.BoxGeometry(stats.width * 0.74, 0.045, 0.05), chromeMat);
      topFrame.position.set(0, deckY + 0.52, seat.z + 0.88);
      root.add(topFrame);

      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.92), glassMat);
        wing.position.set(side * (stats.width * 0.36), deckY + 0.26, seat.z + 0.42);
        wing.rotation.z = side * 0.14;
        root.add(wing);
      }
    }

    // 4. Stainless Bow Rails & Cleats
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, stats.length * 0.36, 6), chromeMat);
      rail.rotation.x = Math.PI / 2 - 0.07;
      rail.rotation.z = side * 0.22;
      rail.position.set(side * (halfBeam * 0.52), gunwaleY + bowRise * 0.58 + 0.18, stats.length * 0.26);
      root.add(rail);
    }

    // 5. Helm Console, Quilted Marine Bolster Seats & Live Rotating 3D Marine Steering Wheel
    const consoleMesh = new THREE.Mesh(
      new THREE.BoxGeometry(stats.width * 0.68, 0.46, 0.56),
      new THREE.MeshStandardMaterial({ color: 0x1b202c, roughness: 0.55, metalness: 0.28 })
    );
    consoleMesh.position.set(0, seat.y + 0.18, seat.z + 0.58);
    root.add(consoleMesh);

    const gpsScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.18),
      new THREE.MeshBasicMaterial({ color: 0x00f0ff })
    );
    gpsScreen.position.set(seat.x, seat.y + 0.34, seat.z + 0.31);
    gpsScreen.rotation.y = Math.PI;
    gpsScreen.rotation.x = -0.35;
    root.add(gpsScreen);

    // Helm & Passenger Seats + Aft Sun Lounge
    for (const sx of [seat.x, -seat.x]) {
      const seatBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.54), leatherMat);
      seatBase.position.set(sx, seat.y - 0.04, seat.z);
      root.add(seatBase);

      const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.58, 0.14), leatherAccentMat);
      seatBack.position.set(sx, seat.y + 0.26, seat.z - 0.24);
      seatBack.rotation.x = -0.15;
      root.add(seatBack);
    }
    const aftLounge = new THREE.Mesh(
      new THREE.BoxGeometry(stats.width * 0.72, 0.22, isYacht ? 1.55 : 1.15),
      leatherMat
    );
    aftLounge.position.set(0, deckY + 0.14, -stats.length * 0.33);
    root.add(aftLounge);

    // Rotating Stainless 3-Spoke Marine Helm Steering Wheel
    const wheelMount = new THREE.Group();
    wheelMount.position.set(seat.x, seat.y + 0.34, seat.z + 0.33);
    wheelMount.rotation.x = 0.38;
    const steeringWheel = new THREE.Group();
    steeringWheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.022, 8, 20), chromeMat));
    steeringWheel.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.02), chromeMat));
    const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.17, 0.02), chromeMat);
    spokeV.position.set(0, -0.085, 0);
    steeringWheel.add(spokeV);
    steeringWheel.userData.baseQuat = steeringWheel.quaternion.clone();
    wheelMount.add(steeringWheel);
    root.add(wheelMount);

    // 6. Twin Outboard / Stern-Drive Motors with Spinning Bronze Propellers & Nitro Water-Jets
    const propellers: THREE.Object3D[] = [];
    const nitroFlames: THREE.Mesh[] = [];
    const flameMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.85 });
    const flameGeo = new THREE.ConeGeometry(0.14, 1.35, 6);

    for (const side of [-1, 1]) {
      const mx = side * (isYacht ? 0.58 : 0.4);
      const cowling = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.56, 0.52), engineMat);
      cowling.position.set(mx, 0.42, -stats.length * 0.5 - 0.18);
      root.add(cowling);

      const lowerUnit = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.54, 0.24), engineMat);
      lowerUnit.position.set(mx, 0.0, -stats.length * 0.5 - 0.24);
      root.add(lowerUnit);

      const propHub = new THREE.Group();
      propHub.position.set(mx, -0.22, -stats.length * 0.5 - 0.38);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.02), bronzeMat);
        blade.rotation.z = (b * Math.PI * 2) / 3;
        blade.position.set(Math.cos(blade.rotation.z) * 0.08, Math.sin(blade.rotation.z) * 0.08, 0);
        propHub.add(blade);
      }
      root.add(propHub);
      propellers.push(propHub);

      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.rotation.x = -Math.PI / 2;
      flame.position.set(mx, 0.08, -stats.length * 0.5 - 0.95);
      flame.visible = false;
      root.add(flame);
      nitroFlames.push(flame);
    }

    // 7. Marine Navigation Lights (Port Red +X, Starboard Green -X) & Bow Xenon Spotlight
    const portNav = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xff1e38, emissive: 0xff1e38, emissiveIntensity: 3.0 })
    );
    portNav.position.set(halfBeam * 0.72, gunwaleY + bowRise * 0.35 + 0.08, stats.length * 0.18);
    root.add(portNav);

    const stbdNav = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0x00ff77, emissive: 0x00ff77, emissiveIntensity: 3.0 })
    );
    stbdNav.position.set(-halfBeam * 0.72, gunwaleY + bowRise * 0.35 + 0.08, stats.length * 0.18);
    root.add(stbdNav);

    const headMat = new THREE.MeshStandardMaterial({
      color: 0xf4fbff,
      emissive: 0xd8f0ff,
      emissiveIntensity: this.currentHeadlightEmissive,
      roughness: 0.1
    });
    this.registeredHeadlightMats.push(headMat);
    const bowLight = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), headMat);
    bowLight.position.set(0, gunwaleY + bowRise + 0.08, stats.length * 0.46);
    root.add(bowLight);

    const bowFlare = new THREE.Sprite(this.getHeadlightFlareMaterial());
    bowFlare.position.set(0, gunwaleY + bowRise + 0.08, stats.length * 0.48);
    bowFlare.scale.set(0.62, 0.3, 1);
    root.add(bowFlare);

    // 8. Dynamic Foamy Kelvin V-Wake Trail Mesh on the water plane behind the stern
    const wakeLen = isYacht ? 16.5 : 13.5;
    const wakeW = isYacht ? 9.5 : 7.6;
    const wakeMat = new THREE.MeshBasicMaterial({
      map: this.getBoatWakeTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2
    });
    const boatWakeMesh = new THREE.Mesh(new THREE.PlaneGeometry(wakeW, wakeLen), wakeMat);
    boatWakeMesh.rotation.x = -Math.PI / 2;
    boatWakeMesh.position.set(0, 0.08, -stats.length * 0.44 - wakeLen * 0.5);
    root.add(boatWakeMesh);

    return {
      root,
      stats,
      frontWheels: [],
      rearWheels: [],
      steeringWheelNode: steeringWheel,
      steeringSpinAxis: 'z',
      headlights: [bowLight],
      taillights: [],
      headlightMaterials: [headMat],
      headlightFlares: [bowFlare],
      brakeLightMaterials: [],
      nitroFlames,
      cockpitRig: null,
      bodyPaintMaterials: [hullMat],
      boatWakeMesh,
      propellers
    };
  }
}
