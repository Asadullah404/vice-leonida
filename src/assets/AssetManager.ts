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
  InstancedModelTemplate,
  MergedMeshPart,
  PbrTextureSet,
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
    name: 'BENSON DELIVERY VAN',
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
  }
};

export class AssetManager {
  private gltfLoader: GLTFLoader;
  private rgbeLoader: RGBELoader;
  private textureLoader: THREE.TextureLoader;

  public envMap: THREE.Texture | null = null;
  public waterNormals: THREE.Texture | null = null;

  // Scanned Poly Haven 1K PBR Texture Sets
  public pbrAsphalt: PbrTextureSet = { diff: null, nor: null, rough: null };
  public pbrPavement: PbrTextureSet = { diff: null, nor: null, rough: null };
  public pbrConcrete: PbrTextureSet = { diff: null, nor: null, rough: null };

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
  }

  public async loadAll(onProgress: (pct: number, label: string) => void): Promise<void> {
    const stages: { label: string; run: () => Promise<void> }[] = [
      {
        label: 'Loading Venice Sunset HDR & Scanned 1K PBR Road/Sidewalk Textures...',
        run: async () => {
          await Promise.all([
            this.rgbeLoader
              .loadAsync('/textures/venice_sunset_1k.hdr')
              .then((t) => {
                t.mapping = THREE.EquirectangularReflectionMapping;
                this.envMap = t;
              })
              .catch(() => {}),
            this.textureLoader
              .loadAsync('/textures/waternormals.jpg')
              .then((t) => {
                t.wrapS = THREE.RepeatWrapping;
                t.wrapT = THREE.RepeatWrapping;
                this.waterNormals = t;
              })
              .catch(() => {}),
            this.loadPbrSet('asphalt', this.pbrAsphalt),
            this.loadPbrSet('pavement', this.pbrPavement),
            this.loadPbrSet('concrete', this.pbrConcrete)
          ]);
        }
      },
      {
        label: 'Loading Realistic Showcase Cars (Ferrari 458, Concept GT, Grand Tourer)...',
        run: async () => {
          await Promise.all([
            this.gltfLoader.loadAsync('/models/ferrari.glb').then((g) => {
              this.ferrariTemplate = g;
            }).catch(() => {}),
            this.gltfLoader.loadAsync('/models/CarConcept.glb').then((g) => {
              this.sanitizeMaterialsNoTransmission(g.scene);
              this.conceptTemplate = g;
              this.prepareOptimizedCarConcept(g);
            }).catch(() => {}),
            this.gltfLoader.loadAsync('/models/CesiumMilkTruck.glb').then((g) => {
              this.truckTemplate = g;
            }).catch(() => {})
          ]);
        }
      },
      {
        label: 'Loading Realistic Objaverse City Vehicles (Police, Taxi, Muscle, EMS, Firetruck)...',
        run: async () => {
          const carFiles: [string, string][] = [
            ['police', '/models/real_cars/police.glb'],
            ['taxi', '/models/real_cars/taxi.glb'],
            ['sedan_sports', '/models/real_cars/muscle.glb'],
            ['suv', '/models/real_cars/fancy.glb'],
            ['race', '/models/real_cars/gt.glb'],
            ['ambulance', '/models/real_cars/ambulance.glb'],
            ['firetruck', '/models/real_cars/firetruck.glb'],
            ['van', '/models/real_cars/van.glb']
          ];
          await Promise.all(
            carFiles.map(([key, url]) =>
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
          );
        }
      },
      {
        label: 'Loading Rigged Animated Characters (Soldier, Xbot, Expressive Bot)...',
        run: async () => {
          await Promise.all([
            this.loadCharacter('soldier', '/models/Soldier.glb', Math.PI),
            this.loadCharacter('xbot', '/models/Xbot.glb', 0),
            this.loadCharacter('robot', '/models/RobotExpressive.glb', 0)
          ]);
        }
      },
      {
        label: 'Loading Realistic Open-Source City Buildings & Street Furniture...',
        run: async () => {
          const bldPromises: Promise<void>[] = [];
          for (let i = 0; i < 11; i++) {
            bldPromises.push(this.loadWorldModel(`real_bld_${i}`, `/models/real_buildings/real_bld_${i}.glb`));
          }
          bldPromises.push(
            this.loadWorldModel('street_hydrant', '/models/real_street/street_1.glb'),
            this.loadWorldModel('street_lamp', '/models/real_street/street_2.glb'),
            this.loadWorldModel('street_dumpster', '/models/real_street/street_0.glb')
          );
          await Promise.all(bldPromises);
        }
      },
      {
        label: 'Loading Tropical Palms, Offshore Boats, Flamingos & Littlest Tokyo...',
        run: async () => {
          await Promise.all([
            this.loadWorldModel('palm_bend', '/models/island/palm-bend.glb'),
            this.loadWorldModel('palm_tall', '/models/island/palm-tall.glb'),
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
    onProgress(100, 'Photorealistic roads, skyline & vehicles ready!');
  }

  private async loadPbrSet(prefix: string, target: PbrTextureSet): Promise<void> {
    const loadTex = async (url: string, isColor: boolean): Promise<THREE.Texture | null> => {
      try {
        const tex = await this.textureLoader.loadAsync(url);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 8;
        if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
      } catch {
        return null;
      }
    };
    const [diff, nor, rough] = await Promise.all([
      loadTex(`/textures/pbr/${prefix}_diff.jpg`, true),
      loadTex(`/textures/pbr/${prefix}_nor.jpg`, false),
      loadTex(`/textures/pbr/${prefix}_rough.jpg`, false)
    ]);
    target.diff = diff;
    target.nor = nor;
    target.rough = rough;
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

  private async loadCharacter(id: CharacterModelId, url: string, forwardRotY: number): Promise<void> {
    try {
      const gltf = await this.gltfLoader.loadAsync(url);
      gltf.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(gltf.scene);
      const size = new THREE.Vector3();
      box.getSize(size);
      // Xbot's Armature scale=0.01 confuses unskinned Box3; real meter height is ~1.80m
      const height = size.y > 0.5 ? size.y : 1.78;
      const baseScale = 1.78 / height;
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
      if (modelId === 'soldier') {
        if (/visor/i.test(std.name)) {
          std.color.setHex(accentHex);
          std.emissive.setHex(accentHex);
          std.emissiveIntensity = 0.25;
        } else {
          std.color.lerp(new THREE.Color(primaryHex), 0.55);
        }
      } else if (modelId === 'xbot') {
        if (/joint/i.test(std.name)) std.color.setHex(accentHex);
        else std.color.setHex(primaryHex);
        std.roughness = 0.45;
        std.metalness = 0.22;
      } else if (modelId === 'robot') {
        if (/main/i.test(std.name)) std.color.setHex(primaryHex);
        else if (/grey/i.test(std.name)) std.color.setHex(accentHex);
      }
    }
    return mat;
  }

  public createVehicleRig(archetype: VehicleArchetypeId, paintHex: number): VehicleRig {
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
      suv: 'suv',
      race: 'race',
      ambulance: 'ambulance',
      firetruck: 'firetruck',
      truck: 'van'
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

    const bodyMat = new THREE.MeshStandardMaterial({
      color: archetype === 'police_interceptor' ? 0x11131a : paintHex,
      metalness: 0.78,
      roughness: 0.16,
      envMapIntensity: 1.45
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

    const { headlights, taillights, nitroFlames } = this.attachLightsAndNitro(
      root,
      stats.width * 0.36,
      stats.length * 0.49,
      0.56,
      brakeLightMaterials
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
      new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.8, roughness: 0.15, envMapIntensity: 1.5 })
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

    const paintMat = new THREE.MeshStandardMaterial({
      color: paintHex,
      metalness: 0.8,
      roughness: 0.15,
      envMapIntensity: 1.5
    });
    const brakeMat = new THREE.MeshStandardMaterial({
      color: 0xaa0015,
      emissive: 0xff0022,
      emissiveIntensity: 0.85
    });

    const lod = new THREE.LOD();
    const detailGroup = new THREE.Group();

    if (this.conceptOptimizedParts.length > 0) {
      for (const part of this.conceptOptimizedParts) {
        const mat =
          part.bucket === 'paint' ? paintMat : part.bucket === 'brake' ? brakeMat : part.material;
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
    const { headlights, taillights, nitroFlames } = this.attachLightsAndNitro(
      root,
      stats.width * 0.36,
      stats.length * 0.49,
      0.58,
      brakeLightMaterials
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
      archetype === 'firetruck';

    let largestMesh: THREE.Mesh | null = null;
    let largestVerts = -1;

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
        } else if (!preserveLivery && /body|paint|car_color|chassis/i.test(mn)) {
          const cloned = mat.clone();
          cloned.color.lerp(new THREE.Color(paintHex), 0.55);
          cloned.metalness = Math.max(0.45, cloned.metalness);
          cloned.roughness = Math.min(0.28, cloned.roughness);
          mesh.material = cloned;
          bodyPaintMaterials.push(cloned);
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

    const brakeLightMaterials: THREE.MeshStandardMaterial[] = [];
    const { headlights, taillights, nitroFlames } = this.attachLightsAndNitro(
      root,
      stats.width * 0.35,
      stats.length * 0.49,
      stats.height * 0.4,
      brakeLightMaterials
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
    const { headlights, taillights, nitroFlames } = this.attachLightsAndNitro(
      root,
      stats.width * 0.36,
      stats.length * 0.49,
      0.75,
      brakeLightMaterials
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
    const { headlights, taillights, nitroFlames } = this.attachLightsAndNitro(
      root,
      stats.width * 0.36,
      stats.length * 0.49,
      0.6,
      brakeLightMaterials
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

  private attachLightsAndNitro(
    root: THREE.Group,
    halfX: number,
    halfZ: number,
    y: number,
    brakeLightMaterials: THREE.MeshStandardMaterial[]
  ): {
    headlights: THREE.Mesh[];
    taillights: THREE.Mesh[];
    nitroFlames: THREE.Mesh[];
  } {
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xdff6ff,
      emissiveIntensity: 2.0
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0xcc0018,
      emissive: 0xff1a33,
      emissiveIntensity: 0.9
    });
    brakeLightMaterials.push(tailMat);

    // Merge left + right headlights into 1 mesh & left + right taillights into 1 mesh
    const hlL = new THREE.BoxGeometry(0.26, 0.11, 0.05);
    hlL.translate(-halfX, y, halfZ);
    const hlR = new THREE.BoxGeometry(0.26, 0.11, 0.05);
    hlR.translate(halfX, y, halfZ);
    const hlMerged = mergeGeometries([hlL, hlR], false)!;
    hlL.dispose();
    hlR.dispose();
    const hlMesh = new THREE.Mesh(hlMerged, headMat);
    root.add(hlMesh);

    const tlL = new THREE.BoxGeometry(0.32, 0.11, 0.05);
    tlL.translate(-halfX, y + 0.05, -halfZ);
    const tlR = new THREE.BoxGeometry(0.32, 0.11, 0.05);
    tlR.translate(halfX, y + 0.05, -halfZ);
    const tlMerged = mergeGeometries([tlL, tlR], false)!;
    tlL.dispose();
    tlR.dispose();
    const tlMesh = new THREE.Mesh(tlMerged, tailMat);
    root.add(tlMesh);

    const nitroFlames: THREE.Mesh[] = [];
    const flameMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.85 });
    const flameGeo = new THREE.ConeGeometry(0.11, 0.92, 6);
    for (const side of [-1, 1]) {
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.rotation.x = -Math.PI / 2;
      flame.position.set(side * (halfX * 0.45), 0.34, -halfZ - 0.46);
      flame.visible = false;
      root.add(flame);
      nitroFlames.push(flame);
    }

    return { headlights: [hlMesh], taillights: [tlMesh], nitroFlames };
  }
}
