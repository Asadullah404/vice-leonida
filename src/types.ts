import * as THREE from 'three';

export type CameraViewMode = 'third_person' | 'first_person';
export type PlayMode = 'on_foot' | 'driving';
export type ProtagonistId = 'lucia' | 'jason';
export type TimeOfDayPreset = 'sunset' | 'night' | 'noon';
export type QualityPreset = 'high' | 'turbo' | 'ultra';
export type TouchModeSetting = 'auto' | 'on' | 'off';
export type MobileSteerMode = 'buttons' | 'joystick';

export type VehicleArchetypeId =
  | 'supercar'
  | 'spyder'
  | 'concept_coupe'
  | 'police'
  | 'police_interceptor'
  | 'sedan_sports'
  | 'compact_coupe'
  | 'suv'
  | 'taxi'
  | 'race'
  | 'ambulance'
  | 'firetruck'
  | 'truck'
  | 'city_bus'
  | 'speedboat'
  | 'yacht';

export type CharacterModelId = 'michelle' | 'soldier' | 'xbot';
export type ParticleKind = 'smoke' | 'skid' | 'spark' | 'splash';

export interface VehicleStats {
  name: string;
  archetype: VehicleArchetypeId;
  isBoat?: boolean;
  maxSpeed: number; // m/s
  reverseSpeed: number; // m/s
  acceleration: number; // m/s^2
  brakeForce: number; // m/s^2
  turnSpeed: number; // rad/s
  grip: number;
  driftGrip: number;
  mass: number;
  length: number;
  width: number;
  height: number;
  wheelRadius: number;
  // Position of the seated driver's PELVIS/HIPS in vehicle local space (+Z forward, +X left, +Y up)
  driverSeatLocal: THREE.Vector3;
  // Position of the 1st-person cockpit POV eye camera in vehicle local space
  driverEyeLocal: THREE.Vector3;
}

export interface WeaponDef {
  id: 'unarmed' | 'pistol' | 'smg' | 'carbine';
  name: string;
  slot: number;
  fireRate: number;
  damage: number;
  range: number;
  automatic: boolean;
  spread: number;
  ammo: number;
  maxAmmo: number;
}

export interface BuildingCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  label: string;
}

export interface RampCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  dirX: number;
  dirZ: number;
  length: number;
  maxHeight: number;
}

export interface LaneSegment {
  id: string;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  axis: 'ns' | 'ew';
  dir: 1 | -1;
  roadX: number;
  roadZ: number;
  intersectionX: number;
  intersectionZ: number;
}

export interface IntersectionLightState {
  x: number;
  z: number;
  nsPhase: 'green' | 'yellow' | 'red';
  ewPhase: 'green' | 'yellow' | 'red';
}

export type MissionId = 'ocean_heist' | 'neon_race' | 'vip_repo';

export interface MissionDef {
  id: MissionId;
  title: string;
  description: string;
  reward: number;
  timeLimit: number;
  beaconPos: THREE.Vector3;
}

export interface ActiveMissionState {
  def: MissionDef;
  stage: number;
  timeRemaining: number;
  objectiveText: string;
  targetPos: THREE.Vector3;
  targetVehicleId: number | null;
  checkpoints: THREE.Vector3[];
  checkpointIndex: number;
}

export interface PbrTextureSet {
  diff: THREE.Texture | null;
  nor: THREE.Texture | null;
  rough: THREE.Texture | null;
}

export interface FacadePbrSet extends PbrTextureSet {
  metal: THREE.Texture | null;
  emissive: THREE.Texture | null;
}

export interface MergedMeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  localMatrix: THREE.Matrix4;
}

export interface InstancedModelTemplate {
  parts: MergedMeshPart[];
  size: THREE.Vector3;
}

export interface VehicleRig {
  root: THREE.Group;
  stats: VehicleStats;
  frontWheels: { steerPivot: THREE.Object3D; spinPivot: THREE.Object3D }[];
  rearWheels: { spinPivot: THREE.Object3D }[];
  steeringWheelNode: THREE.Object3D | null;
  steeringSpinAxis: 'x' | 'y' | 'z';
  headlights: THREE.Mesh[];
  taillights: THREE.Mesh[];
  headlightMaterials?: THREE.MeshStandardMaterial[];
  headlightBeams?: THREE.Object3D[];
  headlightFlares?: THREE.Object3D[];
  brakeLightMaterials: THREE.MeshStandardMaterial[];
  policeLightbar?: {
    redMesh: THREE.Mesh;
    blueMesh: THREE.Mesh;
    redGlow: THREE.Sprite;
    blueGlow: THREE.Sprite;
  };
  nitroFlames: THREE.Mesh[];
  cockpitRig: THREE.Group | null;
  bodyPaintMaterials: THREE.MeshStandardMaterial[];
  boatWakeMesh?: THREE.Mesh;
  propellers?: THREE.Object3D[];
}
