import * as THREE from 'three';
import { AssetManager } from '../assets/AssetManager';
import { AudioManager } from '../audio/AudioManager';
import { CityBuilder, ROAD_COORDS, WATER_LEVEL } from '../world/CityBuilder';
import { AnimatedHuman, lerpAngle } from '../entities/CharacterController';
import { Vehicle } from '../entities/Vehicle';
import { CharacterModelId, LaneSegment, ParticleKind, VehicleArchetypeId } from '../types';

export interface PedestrianBot {
  id: number;
  human: AnimatedHuman;
  position: THREE.Vector3;
  heading: number;
  speed: number;
  state: 'walk' | 'flee' | 'down';
  health: number;
  wanderTimer: number;
  fleeFrom: THREE.Vector3;
  downTimer: number;
  cashDrop: number;
  animAccum: number;
}

const CAR_PAINTS = [
  0xe6192e,
  0xff2e93,
  0x00d9ff,
  0xffb703,
  0xf8f9fa,
  0x1d2330,
  0x7209b7,
  0x2ec4b6,
  0xff6b35,
  0x3a86ff
];

// Realistic Objaverse city traffic roster (full-detail PBR meshes + clearcoat paint!)
const TRAFFIC_ARCHETYPES: VehicleArchetypeId[] = [
  'race',
  'sedan_sports',
  'compact_coupe',
  'suv',
  'taxi',
  'compact_coupe',
  'sedan_sports',
  'suv',
  'race',
  'police',
  'city_bus',
  'ambulance',
  'firetruck',
  'truck'
];

const NOOP = (): void => {};
const _crashMidScratch = new THREE.Vector3();
const _pedCullSphere = new THREE.Sphere(new THREE.Vector3(), 1.8);

// 12-waypoint 360° offshore coastal loop circling Vice Leonida Island cleanly outside both Marina Piers
const OFFSHORE_BOAT_LOOP: [number, number][] = [
  [288, -120],
  [288, 22],
  [288, 170],
  [230, 278],
  [75, 286],
  [-45, 286],
  [-210, 282],
  [-368, 190],
  [-374, 20],
  [-372, -195],
  [-215, -368],
  [115, -366]
];

let NEXT_PED_ID = 1;

export class TrafficAndPedestrianAI {
  public readonly vehicles: Vehicle[] = [];
  public readonly pedestrians: PedestrianBot[] = [];
  public readonly policeVehicles: Vehicle[] = [];

  private scene: THREE.Scene;
  private assets: AssetManager;
  private city: CityBuilder;
  private audio: AudioManager;

  constructor(scene: THREE.Scene, assets: AssetManager, city: CityBuilder, audio: AudioManager) {
    this.scene = scene;
    this.assets = assets;
    this.city = city;
    this.audio = audio;
  }

  public initCityPopulation(): void {
    // 1. Showcase Curb-Parked Vehicles right near Ocean Drive spawn!
    // Open-top Pegassi Rossa Spyder is right in front so you immediately see the seated driver animation!
    const parkedSpecs: {
      archetype: VehicleArchetypeId;
      x: number;
      z: number;
      heading: number;
      paint: number;
    }[] = [
      { archetype: 'spyder', x: 171.8, z: 5.0, heading: Math.PI, paint: 0xff2e93 },
      { archetype: 'supercar', x: 171.8, z: -12.0, heading: Math.PI, paint: 0xe6192e },
      { archetype: 'concept_coupe', x: 171.8, z: -28.0, heading: Math.PI, paint: 0x00d9ff },
      { archetype: 'sedan_sports', x: 171.8, z: 24.0, heading: 0, paint: 0xffb703 },
      { archetype: 'compact_coupe', x: 171.8, z: 42.0, heading: Math.PI, paint: 0x3a86ff },
      { archetype: 'suv', x: 171.8, z: -48.0, heading: Math.PI, paint: 0xf8f9fa },
      { archetype: 'taxi', x: 96.5, z: -18.0, heading: 0, paint: 0xffc800 },
      { archetype: 'city_bus', x: 96.5, z: -64.0, heading: 0, paint: 0x2ec4b6 },
      { archetype: 'police', x: -8.5, z: -32.0, heading: 0, paint: 0x11131a },
      { archetype: 'firetruck', x: -8.5, z: 45.0, heading: 0, paint: 0xd90429 },
      { archetype: 'ambulance', x: 96.5, z: 42.0, heading: Math.PI, paint: 0xffffff },
      { archetype: 'truck', x: -172.0, z: 120.0, heading: Math.PI / 2, paint: 0xf5f5f5 }
    ];

    for (const sp of parkedSpecs) {
      const v = new Vehicle(this.assets, sp.archetype, sp.paint, this.scene);
      v.setPose(sp.x, 0, sp.z, sp.heading);
      v.isParkedAmbient = true;
      this.vehicles.push(v);
    }

    // 1b. Moored Driveable Boats right alongside both Vice Marina Boat Piers!
    const dockedBoats: {
      archetype: 'speedboat' | 'yacht';
      x: number;
      z: number;
      heading: number;
      paint: number;
    }[] = [
      { archetype: 'speedboat', x: 256.8, z: 31.5, heading: 0, paint: 0xff2e93 },
      { archetype: 'speedboat', x: 256.8, z: 12.5, heading: Math.PI, paint: 0x00d9ff },
      { archetype: 'yacht', x: 249.5, z: -1.6, heading: -Math.PI / 2, paint: 0xf8f9fa },
      { archetype: 'speedboat', x: -35.5, z: 256.8, heading: Math.PI / 2, paint: 0xff6b35 }
    ];
    for (const db of dockedBoats) {
      const b = new Vehicle(this.assets, db.archetype, db.paint, this.scene);
      b.setPose(db.x, WATER_LEVEL - 0.06, db.z, db.heading);
      b.isParkedAmbient = true;
      this.vehicles.push(b);
    }

    // 1c. 6 Live AI-Piloted Offshore Speedboats & Yachts cruising around the 360° island coast!
    const cruiserColors = [0x00d9ff, 0xf8f9fa, 0xff2e93, 0xffb703, 0x3a86ff, 0xf8f9fa];
    for (let i = 0; i < 6; i++) {
      const wpIdx = (i * 2) % OFFSHORE_BOAT_LOOP.length;
      const nextWpIdx = (wpIdx + 1) % OFFSHORE_BOAT_LOOP.length;
      const [wx, wz] = OFFSHORE_BOAT_LOOP[wpIdx];
      const [nx, nz] = OFFSHORE_BOAT_LOOP[nextWpIdx];
      const arch: 'speedboat' | 'yacht' = i % 2 === 0 ? 'speedboat' : 'yacht';
      const boat = new Vehicle(this.assets, arch, cruiserColors[i % cruiserColors.length], this.scene);
      const heading = Math.atan2(nx - wx, nz - wz);
      boat.setPose(wx, WATER_LEVEL - 0.06, wz, heading);
      boat.boatWaypointIdx = nextWpIdx;
      boat.aiTargetSpeed = arch === 'yacht' ? 11.5 : 17.5;
      boat.attachNpcDriver(this.assets, false);
      this.vehicles.push(boat);
    }

    // 2. 16 Active AI Bot-Driven Traffic Cars cruising every boulevard (fast realistic Objaverse rigs)
    const segments = this.city.laneSegments;
    const count = 16;
    for (let i = 0; i < count; i++) {
      const seg = segments[(i * 7 + 3) % segments.length];
      const archetype = TRAFFIC_ARCHETYPES[i % TRAFFIC_ARCHETYPES.length];
      const paint = CAR_PAINTS[(i * 3) % CAR_PAINTS.length];
      const v = new Vehicle(this.assets, archetype, paint, this.scene);
      const t = 0.2 + ((i * 0.37) % 0.6);
      const x = THREE.MathUtils.lerp(seg.fromX, seg.toX, t);
      const z = THREE.MathUtils.lerp(seg.fromZ, seg.toZ, t);
      const heading = Math.atan2(seg.toX - seg.fromX, seg.toZ - seg.fromZ);
      v.setPose(x, 0, z, heading);
      v.currentSegment = seg;
      v.aiTargetSpeed =
        archetype === 'city_bus'
          ? 10.5
          : archetype === 'truck' || archetype === 'firetruck'
            ? 11.5
            : 13.5 + (i % 4) * 1.4;
      v.attachNpcDriver(this.assets, false);
      this.vehicles.push(v);
    }

    // 3. 16 Pooled Realistic Rigged Human Sidewalk Pedestrians (Michelle & Soldier — zero cartoon robots!)
    const pedModels: CharacterModelId[] = ['michelle', 'soldier', 'michelle', 'soldier'];
    const outfits = [
      [0xffffff, 0x222638],
      [0x3d5a80, 0x1b263b],
      [0xffffff, 0x3a0ca3],
      [0x588157, 0x073b4c],
      [0xbc6c25, 0x2b2d42],
      [0xd8dee9, 0x4cc9f0],
      [0x6d597a, 0x240046]
    ];

    for (let i = 0; i < 16; i++) {
      const rx = ROAD_COORDS[(i * 2 + 3) % ROAD_COORDS.length];
      const rz = ROAD_COORDS[(i * 3 + 1) % ROAD_COORDS.length];
      const sideX = i % 2 === 0 ? 11.5 : -11.5;
      const offsetZ = ((i * 19) % 60) - 30;
      const spawnX = THREE.MathUtils.clamp(rx + sideX, -260, 190);
      const spawnZ = THREE.MathUtils.clamp(rz + offsetZ, -260, 190);
      const modelId = pedModels[i % pedModels.length];
      const [c1, c2] = outfits[i % outfits.length];
      this.spawnPedestrianAt(new THREE.Vector3(spawnX, 0, spawnZ), modelId, c1, c2, 'walk');
    }
  }

  public spawnPedestrianAt(
    pos: THREE.Vector3,
    modelId: CharacterModelId,
    primaryHex: number,
    accentHex: number,
    initialState: 'walk' | 'flee' = 'walk',
    fleeOrigin?: THREE.Vector3
  ): PedestrianBot {
    const human = new AnimatedHuman(this.assets, modelId, primaryHex, accentHex);
    human.root.position.copy(pos);
    this.scene.add(human.root);

    const bot: PedestrianBot = {
      id: NEXT_PED_ID++,
      human,
      position: pos.clone(),
      heading: Math.random() * Math.PI * 2,
      speed: initialState === 'flee' ? 6.4 : 1.7 + Math.random() * 0.7,
      state: initialState,
      health: 100,
      wanderTimer: 2 + Math.random() * 5,
      fleeFrom: fleeOrigin ? fleeOrigin.clone() : pos.clone(),
      downTimer: 0,
      cashDrop: 30 + Math.floor(Math.random() * 95),
      animAccum: 0
    };
    this.pedestrians.push(bot);
    return bot;
  }

  public spawnMissionVehicle(
    archetype: VehicleArchetypeId,
    paintHex: number,
    x: number,
    z: number,
    heading: number,
    withNpcDriver: boolean,
    missionTag: string
  ): Vehicle {
    const v = new Vehicle(this.assets, archetype, paintHex, this.scene);
    v.setPose(x, 0, z, heading);
    v.missionTag = missionTag;
    if (withNpcDriver) {
      const seg = this.findNearestSegment(x, z);
      v.currentSegment = seg;
      v.setPose(seg.fromX, 0, seg.fromZ, Math.atan2(seg.toX - seg.fromX, seg.toZ - seg.fromZ));
      v.aiTargetSpeed = 16;
      v.attachNpcDriver(this.assets, false);
    }
    this.vehicles.push(v);
    return v;
  }

  public findNearestEnterableVehicle(playerPos: THREE.Vector3, maxDist = 4.9): Vehicle | null {
    let best: Vehicle | null = null;
    let bestDistSq = Infinity;
    for (const v of this.vehicles) {
      if (v.isDestroyed || v.isFlooded || v.driverType === 'player') continue;
      if (Math.abs(v.speed) > 19.5) continue;
      const limit = v.stats.isBoat ? 6.4 : maxDist;
      const dx = v.position.x - playerPos.x;
      const dz = v.position.z - playerPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < limit * limit && dSq < bestDistSq) {
        bestDistSq = dSq;
        best = v;
      }
    }
    return best;
  }

  public ejectNpcDriverForHijack(vehicle: Vehicle, playerPos: THREE.Vector3): boolean {
    if (vehicle.driverType !== 'npc') return false;
    vehicle.speed *= 0.2;
    const ejected = vehicle.detachNpcDriver();
    if (!ejected) return false;

    if (vehicle.stats.isBoat && !this.city.isDryLand(ejected.exitWorldPos.x, ejected.exitWorldPos.z)) {
      return true;
    }

    const col = this.city.resolveCircleCollision(ejected.exitWorldPos.x, ejected.exitWorldPos.z, 0.5);
    ejected.exitWorldPos.x = col.x;
    ejected.exitWorldPos.z = col.z;
    this.spawnPedestrianAt(
      ejected.exitWorldPos,
      ejected.style.modelId,
      ejected.style.primary,
      ejected.style.accent,
      'flee',
      playerPos
    );
    return true;
  }

  public triggerPanicAround(origin: THREE.Vector3, radius: number): void {
    const rSq = radius * radius;
    for (const ped of this.pedestrians) {
      if (ped.state === 'down') continue;
      if (ped.position.distanceToSquared(origin) < rSq) {
        ped.state = 'flee';
        ped.fleeFrom.copy(origin);
        ped.speed = 6.2 + Math.random() * 1.4;
      }
    }
    for (const v of this.vehicles) {
      if (v.driverType === 'npc' && !v.isPolicePursuer && v.position.distanceToSquared(origin) < rSq) {
        v.aiPanicTimer = 9.0;
      }
    }
  }

  public syncPoliceForce(wantedLevel: number, playerPos: THREE.Vector3): void {
    const desired = wantedLevel <= 0 ? 0 : Math.min(4, wantedLevel);

    while (this.policeVehicles.length > desired) {
      const cop = this.policeVehicles.pop()!;
      if (cop.driverType === 'player') {
        cop.isPolicePursuer = false;
        continue;
      }
      cop.isPolicePursuer = false;
      cop.sirenEnabled = false;
      this.scene.remove(cop.root);
      const idx = this.vehicles.indexOf(cop);
      if (idx >= 0) this.vehicles.splice(idx, 1);
    }

    while (this.policeVehicles.length < desired) {
      const seg = this.findSpawnSegmentNear(playerPos, 75, 165);
      // 1-2 stars: VCPD Patrol Cruiser (Kenney police.glb); 3+ stars: VCPD Cheetah Interceptor (ferrari.glb)!
      const arch: VehicleArchetypeId = wantedLevel >= 3 ? 'police_interceptor' : 'police';
      const cop = new Vehicle(this.assets, arch, 0x11131a, this.scene);
      const heading = Math.atan2(seg.toX - seg.fromX, seg.toZ - seg.fromZ);
      cop.setPose(seg.fromX, 0, seg.fromZ, heading);
      cop.isPolicePursuer = true;
      cop.sirenEnabled = true;
      cop.attachNpcDriver(this.assets, true);
      this.vehicles.push(cop);
      this.policeVehicles.push(cop);
    }
  }

  public getNearestPoliceDistance(playerPos: THREE.Vector3): number {
    let best = 9999;
    for (const cop of this.policeVehicles) {
      if (cop.driverType === 'player' || cop.isDestroyed) continue;
      const d = cop.position.distanceTo(playerPos);
      if (d < best) best = d;
    }
    return best;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    activePlayerVehicle: Vehicle | null,
    wantedLevel: number,
    spawnParticle: (kind: ParticleKind, pos: THREE.Vector3) => void,
    onPedestrianHitByPlayer: (ped: PedestrianBot) => void,
    frustum?: THREE.Frustum
  ): void {
    this.syncPoliceForce(wantedLevel, playerPos);

    // 1. Update AI & Empty Vehicles (tight distance culling + live boat wave bobbing & offshore patrol)
    for (const v of this.vehicles) {
      if (v.driverType === 'player') continue;

      const distSq = v.position.distanceToSquared(playerPos);
      const maxVis = v.stats.isBoat ? 420 : 195;
      v.root.visible = distSq < maxVis * maxVis;

      // Hide seated skinned NPC driver beyond 40m (invisible through tinted glass anyway!)
      if (v.npcDriver) {
        v.npcDriver.root.visible = distSq < 48 * 48;
      }

      if (v.driverType === 'none' || v.isDestroyed || v.isFlooded) {
        if (v.stats.isBoat) {
          if (v.root.visible || Math.abs(v.speed) > 0.05) {
            v.updatePhysics(
              dt,
              { throttle: 0, steer: 0, handbrake: false, nitro: false },
              this.city,
              NOOP,
              NOOP,
              NOOP,
              spawnParticle
            );
          }
        } else if (Math.abs(v.speed) > 0.05 || !v.onGround) {
          v.updatePhysics(
            dt,
            { throttle: 0, steer: 0, handbrake: true, nitro: false },
            this.city,
            NOOP,
            NOOP,
            NOOP,
            spawnParticle
          );
        }
        continue;
      }

      if (v.stats.isBoat) {
        this.updateMaritimeBoatAI(dt, v, spawnParticle);
      } else if (v.isPolicePursuer && wantedLevel > 0) {
        this.updatePolicePursuitCar(dt, v, playerPos, spawnParticle);
      } else {
        this.updateCivilianTrafficCar(dt, v, playerPos, spawnParticle);
      }
    }

    // 2. Vehicle-to-Vehicle Collisions (zero per-frame heap allocations)
    for (let i = 0; i < this.vehicles.length; i++) {
      const a = this.vehicles[i];
      for (let j = i + 1; j < this.vehicles.length; j++) {
        const b = this.vehicles[j];
        const minDist = (a.stats.width + b.stats.width) * 0.62;
        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDist * minDist && distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = minDist - dist;

          const totalMass = a.stats.mass + b.stats.mass;
          const ratioA = b.stats.mass / totalMass;
          const ratioB = a.stats.mass / totalMass;

          a.position.x -= nx * overlap * ratioA;
          a.position.z -= nz * overlap * ratioA;
          b.position.x += nx * overlap * ratioB;
          b.position.z += nz * overlap * ratioB;

          const relSpeed = Math.abs(a.speed - b.speed);
          if (relSpeed > 4.5 && (a.driverType === 'player' || b.driverType === 'player')) {
            this.audio.playCrash(Math.min(1, relSpeed / 26));
            _crashMidScratch.copy(a.position).lerp(b.position, 0.5);
            _crashMidScratch.y += 0.7;
            spawnParticle('spark', _crashMidScratch);
            if (a.driverType === 'npc' && !a.isPolicePursuer) a.aiPanicTimer = 8;
            if (b.driverType === 'npc' && !b.isPolicePursuer) b.aiPanicTimer = 8;
            if (a.driverType === 'player') a.health = Math.max(0, a.health - Math.min(14, relSpeed * 0.35));
            if (b.driverType === 'player') b.health = Math.max(0, b.health - Math.min(14, relSpeed * 0.35));
          }

          const avg = (a.speed * a.stats.mass + b.speed * b.stats.mass) / totalMass;
          a.speed = THREE.MathUtils.lerp(a.speed, avg * 0.65, 0.55);
          b.speed = THREE.MathUtils.lerp(b.speed, avg * 0.65, 0.55);
        }
      }
    }

    // 3. Pooled, Distance-Culled, Frustum-Culled Sidewalk Pedestrians
    for (const ped of this.pedestrians) {
      const distSq = ped.position.distanceToSquared(playerPos);

      if (ped.state === 'down') {
        ped.downTimer += dt;
        ped.human.root.rotation.x = THREE.MathUtils.lerp(ped.human.root.rotation.x, -Math.PI / 2, Math.min(1, dt * 8));
        if (ped.downTimer > 12) {
          ped.state = 'walk';
          ped.health = 100;
          ped.downTimer = 0;
          ped.human.root.rotation.x = 0;
          const seg = this.findSpawnSegmentNear(playerPos, 35, 78);
          ped.position.set(seg.fromX + 7.5, 0, seg.fromZ);
        }
        continue;
      }

      // Recycle distant pedestrians smoothly into the 32m..78m neighborhood around the player
      if (distSq > 95 * 95) {
        const seg = this.findSpawnSegmentNear(playerPos, 32, 78);
        const sideOffset = (ped.id % 2 === 0 ? 1 : -1) * 9.5;
        const rx = seg.axis === 'ns' ? seg.fromX + sideOffset : THREE.MathUtils.lerp(seg.fromX, seg.toX, 0.5);
        const rz = seg.axis === 'ew' ? seg.fromZ + sideOffset : THREE.MathUtils.lerp(seg.fromZ, seg.toZ, 0.5);
        if (this.city.isDryLand(rx, rz)) {
          ped.position.set(rx, this.city.getGroundAndRampHeight(rx, rz).height, rz);
          ped.human.root.position.copy(ped.position);
          ped.state = 'walk';
          ped.speed = 1.7 + (ped.id % 5) * 0.14;
        }
      }

      // Hide & skip skinning beyond 85m
      if (distSq > 85 * 85) {
        ped.human.root.visible = false;
        continue;
      }
      ped.human.root.visible = true;
      ped.human.setCastShadow(distSq < 32 * 32);

      if (ped.state === 'flee') {
        const awayX = ped.position.x - ped.fleeFrom.x;
        const awayZ = ped.position.z - ped.fleeFrom.z;
        const d = Math.hypot(awayX, awayZ);
        if (d > 65) {
          ped.state = 'walk';
          ped.speed = 1.9;
        } else if (d > 0.05) {
          ped.heading = lerpAngle(ped.heading, Math.atan2(awayX, awayZ), Math.min(1, dt * 7));
        }
      } else {
        ped.wanderTimer -= dt;
        if (ped.wanderTimer <= 0) {
          ped.wanderTimer = 3.5 + Math.random() * 5;
          ped.heading += (Math.random() - 0.5) * Math.PI * 0.9;
        }
      }

      const nextX = ped.position.x + Math.sin(ped.heading) * ped.speed * dt;
      const nextZ = ped.position.z + Math.cos(ped.heading) * ped.speed * dt;

      // Keep wandering pedestrians on dry island land (turn back from ocean shoreline!)
      if (!this.city.isDryLand(nextX, nextZ)) {
        ped.heading += Math.PI * 0.85;
      } else {
        ped.position.x = nextX;
        ped.position.z = nextZ;
      }

      const col = this.city.resolveCircleCollision(ped.position.x, ped.position.z, 0.5);
      if (col.collided) {
        ped.position.x = col.x;
        ped.position.z = col.z;
        ped.heading += Math.PI * 0.65;
      }
      ped.position.y = Math.max(WATER_LEVEL + 0.05, this.city.getGroundAndRampHeight(ped.position.x, ped.position.z).height);

      if (activePlayerVehicle && Math.abs(activePlayerVehicle.speed) > 5.5) {
        const dx = ped.position.x - activePlayerVehicle.position.x;
        const dz = ped.position.z - activePlayerVehicle.position.z;
        if (dx * dx + dz * dz < 2.2 * 2.2) {
          ped.state = 'down';
          ped.health = 0;
          onPedestrianHitByPlayer(ped);
        }
      }

      ped.human.root.position.copy(ped.position);
      ped.human.root.rotation.y = ped.heading;
      ped.human.setMotionState(ped.state === 'flee' ? 'run' : 'walk');

      // Frustum cull AnimationMixer updates completely when behind the camera!
      let inView = true;
      if (frustum) {
        _pedCullSphere.center.set(ped.position.x, ped.position.y + 0.9, ped.position.z);
        inView = frustum.intersectsSphere(_pedCullSphere);
      }
      if (!inView) continue;

      // Throttle AnimationMixer to ~15Hz for mid-distance pedestrians (45..85m)
      if (distSq > 45 * 45) {
        ped.animAccum += dt;
        if (ped.animAccum >= 0.066) {
          ped.human.update(ped.animAccum);
          ped.animAccum = 0;
        }
      } else {
        ped.human.update(dt);
      }
    }
  }

  private updateMaritimeBoatAI(
    dt: number,
    boat: Vehicle,
    spawnParticle: (kind: ParticleKind, pos: THREE.Vector3) => void
  ): void {
    const [tx, tz] = OFFSHORE_BOAT_LOOP[boat.boatWaypointIdx % OFFSHORE_BOAT_LOOP.length];
    const dx = tx - boat.position.x;
    const dz = tz - boat.position.z;
    if (dx * dx + dz * dz < 26 * 26) {
      boat.boatWaypointIdx = (boat.boatWaypointIdx + 1) % OFFSHORE_BOAT_LOOP.length;
    }

    const [wx, wz] = OFFSHORE_BOAT_LOOP[boat.boatWaypointIdx];
    const targetHeading = Math.atan2(wx - boat.position.x, wz - boat.position.z);
    let angleDiff = ((targetHeading - boat.heading + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
    const steer = THREE.MathUtils.clamp(angleDiff * 1.4, -1, 1);

    let desiredSpeed = boat.aiTargetSpeed;
    if (Math.abs(angleDiff) > 0.45) desiredSpeed *= 0.65;
    const throttle = boat.speed < desiredSpeed - 0.8 ? 0.55 : boat.speed > desiredSpeed + 1.5 ? -0.35 : 0.12;

    boat.updatePhysics(
      dt,
      { throttle, steer, handbrake: false, nitro: false },
      this.city,
      NOOP,
      NOOP,
      NOOP,
      spawnParticle
    );
  }

  private updateCivilianTrafficCar(
    dt: number,
    v: Vehicle,
    playerPos: THREE.Vector3,
    spawnParticle: (kind: ParticleKind, pos: THREE.Vector3) => void
  ): void {
    if (!v.missionTag && v.position.distanceToSquared(playerPos) > 300 * 300) {
      const seg = this.findSpawnSegmentNear(playerPos, 110, 210);
      v.currentSegment = seg;
      v.setPose(seg.fromX, 0, seg.fromZ, Math.atan2(seg.toX - seg.fromX, seg.toZ - seg.fromZ));
      v.speed = 8;
      return;
    }

    if (!v.currentSegment) {
      v.currentSegment = this.findNearestSegment(v.position.x, v.position.z);
    }

    if (v.aiPanicTimer > 0) v.aiPanicTimer -= dt;
    if (v.aiHonkCooldown > 0) v.aiHonkCooldown -= dt;

    const seg = v.currentSegment;
    const distToIntersection = Math.hypot(seg.toX - v.position.x, seg.toZ - v.position.z);
    if (distToIntersection < 8.5) {
      v.currentSegment = this.pickNextSegment(seg);
    }

    const activeSeg = v.currentSegment;
    const segDirX = Math.sign(activeSeg.toX - activeSeg.fromX);
    const segDirZ = Math.sign(activeSeg.toZ - activeSeg.fromZ);
    const lookX =
      activeSeg.axis === 'ns'
        ? activeSeg.toX
        : THREE.MathUtils.clamp(v.position.x + segDirX * 14, Math.min(activeSeg.fromX, activeSeg.toX), Math.max(activeSeg.fromX, activeSeg.toX));
    const lookZ =
      activeSeg.axis === 'ew'
        ? activeSeg.toZ
        : THREE.MathUtils.clamp(v.position.z + segDirZ * 14, Math.min(activeSeg.fromZ, activeSeg.toZ), Math.max(activeSeg.fromZ, activeSeg.toZ));

    const targetHeading = Math.atan2(lookX - v.position.x, lookZ - v.position.z);
    let angleDiff = ((targetHeading - v.heading + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
    const steer = THREE.MathUtils.clamp(angleDiff * 1.9, -1, 1);

    let desiredSpeed = v.aiPanicTimer > 0 ? v.aiTargetSpeed * 1.65 : v.aiTargetSpeed;

    if (v.aiPanicTimer <= 0 && distToIntersection > 9.5 && distToIntersection < 22) {
      const light = this.city.getTrafficLightState(seg.intersectionX, seg.intersectionZ);
      if (light) {
        const phase = seg.axis === 'ns' ? light.nsPhase : light.ewPhase;
        if (phase === 'red' || phase === 'yellow') desiredSpeed = 0;
      }
    }

    const fwdX = Math.sin(v.heading);
    const fwdZ = Math.cos(v.heading);
    for (const other of this.vehicles) {
      if (other.id === v.id) continue;
      const ox = other.position.x - v.position.x;
      const oz = other.position.z - v.position.z;
      const dSq = ox * ox + oz * oz;
      if (dSq > 18 * 18) continue;
      const forwardDot = ox * fwdX + oz * fwdZ;
      const lateralDot = Math.abs(ox * -fwdZ + oz * fwdX);
      if (forwardDot > 2.2 && forwardDot < 15.5 && lateralDot < 2.6) {
        desiredSpeed = Math.min(desiredSpeed, Math.max(0, other.speed * 0.75));
        if (forwardDot < 7.8) desiredSpeed = 0;
      }
    }

    const px = playerPos.x - v.position.x;
    const pz = playerPos.z - v.position.z;
    const pForward = px * fwdX + pz * fwdZ;
    const pLateral = Math.abs(px * -fwdZ + pz * fwdX);
    if (pForward > 1.0 && pForward < 12.0 && pLateral < 2.8 && v.aiPanicTimer <= 0) {
      desiredSpeed = 0;
      if (v.aiHonkCooldown <= 0 && pForward < 9.5) {
        v.aiHonkCooldown = 4.0 + Math.random() * 2;
        this.audio.playHorn((v.id % 5) * 18 - 30);
      }
    }

    if (Math.abs(angleDiff) > 0.35) {
      desiredSpeed = Math.min(desiredSpeed, 8.5);
    }

    const throttle = v.speed < desiredSpeed - 0.6 ? 0.65 : v.speed > desiredSpeed + 0.8 ? -0.85 : 0;

    v.updatePhysics(
      dt,
      { throttle, steer, handbrake: desiredSpeed === 0 && v.speed < 2.5, nitro: false },
      this.city,
      NOOP,
      NOOP,
      NOOP,
      spawnParticle
    );
  }

  private updatePolicePursuitCar(
    dt: number,
    cop: Vehicle,
    playerPos: THREE.Vector3,
    spawnParticle: (kind: ParticleKind, pos: THREE.Vector3) => void
  ): void {
    const dx = playerPos.x - cop.position.x;
    const dz = playerPos.z - cop.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 230 || !this.city.isDryLand(cop.position.x, cop.position.z)) {
      const seg = this.findSpawnSegmentNear(playerPos, 70, 130);
      cop.setPose(seg.fromX, 0, seg.fromZ, Math.atan2(playerPos.x - seg.fromX, playerPos.z - seg.fromZ));
      cop.isFlooded = false;
      cop.isDestroyed = false;
      return;
    }

    const desiredHeading = Math.atan2(dx, dz);
    let diff = ((desiredHeading - cop.heading + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    const steer = THREE.MathUtils.clamp(diff * 2.1, -1, 1);

    const throttle = dist < 9.5 ? (cop.speed > 6 ? -0.6 : 0.35) : 0.88;
    cop.updatePhysics(
      dt,
      { throttle, steer, handbrake: Math.abs(diff) > 1.2 && cop.speed > 14, nitro: dist > 45 && Math.abs(diff) < 0.25 },
      this.city,
      NOOP,
      NOOP,
      NOOP,
      spawnParticle
    );
  }

  private findNearestSegment(x: number, z: number): LaneSegment {
    let best = this.city.laneSegments[0];
    let bestD = Infinity;
    for (const s of this.city.laneSegments) {
      const mx = (s.fromX + s.toX) * 0.5;
      const mz = (s.fromZ + s.toZ) * 0.5;
      const d = (mx - x) * (mx - x) + (mz - z) * (mz - z);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  private findSpawnSegmentNear(center: THREE.Vector3, minDist: number, maxDist: number): LaneSegment {
    const candidates = this.city.laneSegments.filter((s) => {
      const d = Math.hypot(s.fromX - center.x, s.fromZ - center.z);
      return d >= minDist && d <= maxDist;
    });
    if (candidates.length > 0) {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }
    return this.city.laneSegments[Math.floor(Math.random() * this.city.laneSegments.length)];
  }

  private pickNextSegment(current: LaneSegment): LaneSegment {
    const ix = current.intersectionX;
    const iz = current.intersectionZ;
    const outgoing = this.city.laneSegments.filter((s) => {
      const startMatch =
        s.axis === 'ns'
          ? Math.abs(s.roadX - ix) < 1 && Math.abs(s.fromZ - iz) < 1
          : Math.abs(s.roadZ - iz) < 1 && Math.abs(s.fromX - ix) < 1;
      if (!startMatch) return false;
      return !(s.axis === current.axis && s.dir === -current.dir);
    });

    if (outgoing.length > 0) {
      return outgoing[Math.floor(Math.random() * outgoing.length)];
    }
    const fallback = this.city.laneSegments.filter((s) =>
      s.axis === 'ns'
        ? Math.abs(s.roadX - ix) < 1 && Math.abs(s.fromZ - iz) < 1
        : Math.abs(s.roadZ - iz) < 1 && Math.abs(s.fromX - ix) < 1
    );
    return fallback[0] || this.city.laneSegments[0];
  }
}
