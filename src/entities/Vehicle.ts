import * as THREE from 'three';
import { AssetManager } from '../assets/AssetManager';
import { CityBuilder, getIslandTerrainHeight, WATER_LEVEL } from '../world/CityBuilder';
import {
  CameraViewMode,
  CharacterModelId,
  LaneSegment,
  ParticleKind,
  VehicleArchetypeId,
  VehicleRig,
  VehicleStats
} from '../types';
import { AnimatedHuman } from './CharacterController';

let NEXT_VEHICLE_ID = 1;

const _spinAxisY = new THREE.Vector3(0, 1, 0);
const _spinAxisX = new THREE.Vector3(1, 0, 0);
const _spinAxisZ = new THREE.Vector3(0, 0, 1);
const _qWheelSpin = new THREE.Quaternion();
const _vScratch = new THREE.Vector3();
const _vWaveNorm = new THREE.Vector3();

export interface VehicleControlInput {
  throttle: number;
  steer: number;
  handbrake: boolean;
  nitro: boolean;
}

export class Vehicle {
  public readonly id: number;
  public readonly rig: VehicleRig;
  public readonly stats: VehicleStats;
  public readonly root: THREE.Group;

  public position = new THREE.Vector3();
  public heading = 0;
  public pitch = 0;
  public roll = 0;
  public speed = 0;
  public lateralSpeed = 0;
  public verticalVelocity = 0;
  public onGround = true;
  public airTime = 0;

  public steerAngle = 0;
  public rpm = 0.15;
  public gear: string = 'N';
  public health = 100;
  public nitro = 100;
  public isDestroyed = false;
  public isFlooded = false;
  public submergedDepth = 0;

  public driverType: 'none' | 'npc' | 'player' = 'none';
  public isPolicePursuer = false;
  public sirenEnabled = false;
  public missionTag: string | null = null;
  public paintHex: number;

  public npcDriver: AnimatedHuman | null = null;
  public npcDriverStyle: { modelId: CharacterModelId; primary: number; accent: number } | null = null;
  private playerSeatAvatar: AnimatedHuman | null = null;

  public currentSegment: LaneSegment | null = null;
  public boatWaypointIdx = 0;
  public aiTargetSpeed = 14;
  public aiPanicTimer = 0;
  public aiHonkCooldown = 0;
  public isParkedAmbient = false;

  private sirenBlinkTimer = 0;
  private smokeTimer = 0;
  private skidTimer = 0;
  private splashTimer = 0;
  public lastDriftIntensity = 0;

  private tmpForward = new THREE.Vector3();
  private tmpLeft = new THREE.Vector3();

  constructor(
    assets: AssetManager,
    archetype: VehicleArchetypeId,
    paintHex: number,
    scene: THREE.Scene
  ) {
    this.id = NEXT_VEHICLE_ID++;
    this.paintHex = paintHex;
    this.rig = assets.createVehicleRig(archetype, paintHex);
    this.stats = this.rig.stats;
    this.root = this.rig.root;
    this.root.userData.vehicleId = this.id;
    scene.add(this.root);
  }

  public setPose(x: number, y: number, z: number, heading: number): void {
    this.position.set(x, y, z);
    this.heading = heading;
    this.root.position.copy(this.position);
    this.root.rotation.set(0, this.heading, 0, 'YXZ');
  }

  public getForwardVector(target = new THREE.Vector3()): THREE.Vector3 {
    return target.set(Math.sin(this.heading), 0, Math.cos(this.heading));
  }

  public getLeftVector(target = new THREE.Vector3()): THREE.Vector3 {
    return target.set(Math.cos(this.heading), 0, -Math.sin(this.heading));
  }

  public attachNpcDriver(assets: AssetManager, isCop = false): void {
    if (this.npcDriver) return;
    const modelId: CharacterModelId = isCop ? 'soldier' : Math.random() > 0.5 ? 'michelle' : 'soldier';
    const civilianColors = [0xffffff, 0xd8dee9, 0x8d99ae, 0xbc6c25, 0x457b9d, 0x6d597a, 0x588157, 0x3d5a80];
    const primary = isCop ? 0x1a2d5a : civilianColors[Math.floor(Math.random() * civilianColors.length)];
    const accent = isCop ? 0x00b4ff : 0x222638;

    this.npcDriverStyle = { modelId, primary, accent };
    const driver = new AnimatedHuman(assets, modelId, primary, accent);
    driver.setCastShadow(false); // Inside car cabin — no shadow pass needed!
    driver.root.scale.setScalar(0.84);
    driver.root.position.copy(this.stats.driverSeatLocal);
    this.root.add(driver.root);
    driver.setMotionState('sit');
    this.npcDriver = driver;
    this.driverType = 'npc';
  }

  public detachNpcDriver(): {
    exitWorldPos: THREE.Vector3;
    style: { modelId: CharacterModelId; primary: number; accent: number };
  } | null {
    if (!this.npcDriver) return null;
    this.root.remove(this.npcDriver.root);
    const style = this.npcDriverStyle ?? { modelId: 'michelle', primary: 0xffffff, accent: 0x222638 };
    this.npcDriver = null;
    this.npcDriverStyle = null;
    this.driverType = 'none';

    const left = this.getLeftVector();
    const exitWorldPos = this.position.clone().addScaledVector(left, this.stats.width * 0.5 + 1.1);
    exitWorldPos.y = Math.max(0, this.position.y);
    return { exitWorldPos, style };
  }

  public setPlayerSeated(assets: AssetManager, protagonist: 'lucia' | 'jason', camMode: CameraViewMode): void {
    this.driverType = 'player';
    this.isParkedAmbient = false;
    if (!this.playerSeatAvatar) {
      const modelId: CharacterModelId = protagonist === 'lucia' ? 'michelle' : 'soldier';
      const primary = protagonist === 'lucia' ? 0xffffff : 0x3b4d61;
      const accent = protagonist === 'lucia' ? 0xff2e93 : 0xd4a373;
      this.playerSeatAvatar = new AnimatedHuman(assets, modelId, primary, accent);
      this.playerSeatAvatar.root.scale.setScalar(0.84);
      this.playerSeatAvatar.root.position.copy(this.stats.driverSeatLocal);
      this.root.add(this.playerSeatAvatar.root);
      // Apply exact seated driving pose AFTER attaching to car root so world-to-root transforms resolve!
      this.playerSeatAvatar.setMotionState('sit');
    }
    this.updateSeatVisibilityForCamera(camMode);
  }

  public removePlayerDriver(): void {
    if (this.playerSeatAvatar) {
      this.root.remove(this.playerSeatAvatar.root);
      this.playerSeatAvatar = null;
    }
    this.driverType = 'none';
    if (this.rig.cockpitRig) {
      this.rig.cockpitRig.visible = false;
    }
  }

  public updateSeatVisibilityForCamera(camMode: CameraViewMode): void {
    if (this.playerSeatAvatar) {
      this.playerSeatAvatar.root.visible = camMode === 'third_person';
    }
    // Only render interior cockpitRig when player is actively driving in 1st-Person POV!
    if (this.rig.cockpitRig) {
      this.rig.cockpitRig.visible = this.driverType === 'player' && camMode === 'first_person';
    }
  }

  public repaintAndRepair(newHex?: number): void {
    const palette = [0xff2e93, 0x00f0ff, 0xff4500, 0xffd447, 0xf8f9fa, 0x8a2be2, 0x10e88a];
    const color = newHex ?? palette[Math.floor(Math.random() * palette.length)];
    this.paintHex = color;
    this.health = 100;
    this.isDestroyed = false;
    this.isFlooded = false;
    this.nitro = 100;
    for (const mat of this.rig.bodyPaintMaterials) {
      mat.color.setHex(color);
    }
  }

  public updatePhysics(
    dt: number,
    input: VehicleControlInput,
    city: CityBuilder,
    onCrash: (impactSpeed: number) => void,
    onStuntLand: (airDuration: number) => void,
    onWaterFlood: () => void,
    spawnParticle: (kind: ParticleKind, pos: THREE.Vector3) => void
  ): void {
    if (this.stats.isBoat) {
      this.updateBoatPhysics(dt, input, city, onCrash, spawnParticle);
      return;
    }

    const disabled = this.isDestroyed || this.isFlooded;
    const effectiveMaxSpeed = disabled
      ? 0
      : this.stats.maxSpeed * (input.nitro && this.nitro > 2 ? 1.32 : 1.0);

    const nitroOn = !disabled && input.nitro && input.throttle > 0.2 && this.nitro > 2;
    if (nitroOn) {
      this.nitro = Math.max(0, this.nitro - dt * 28);
    } else {
      this.nitro = Math.min(100, this.nitro + dt * 11);
    }
    for (const flame of this.rig.nitroFlames) {
      flame.visible = nitroOn;
      if (nitroOn) flame.scale.set(1, 0.8 + Math.random() * 0.65, 1);
    }

    if (disabled) {
      this.speed = THREE.MathUtils.lerp(this.speed, 0, Math.min(1, dt * 3));
    } else if (input.throttle > 0.05) {
      if (this.speed < -0.5) {
        this.speed += this.stats.brakeForce * dt;
      } else {
        const accel = this.stats.acceleration * (nitroOn ? 1.65 : 1.0);
        this.speed += accel * input.throttle * dt;
      }
    } else if (input.throttle < -0.05) {
      if (this.speed > 0.8) {
        this.speed -= this.stats.brakeForce * Math.abs(input.throttle) * dt;
      } else {
        this.speed += this.stats.acceleration * 0.55 * input.throttle * dt;
      }
    } else {
      const drag = Math.sign(this.speed) * Math.min(Math.abs(this.speed), 5.5 * dt);
      this.speed -= drag;
    }

    if (input.handbrake) {
      const hb = Math.sign(this.speed) * Math.min(Math.abs(this.speed), 14.0 * dt);
      this.speed -= hb;
    }

    // Hydrodynamic water drag & flooding in ocean water
    this.submergedDepth = Math.max(0, WATER_LEVEL - this.position.y);
    if (this.submergedDepth > 0.18) {
      this.speed *= Math.max(0, 1 - dt * (1.8 + this.submergedDepth * 2.2));
      this.lateralSpeed *= Math.max(0, 1 - dt * 3.0);
      this.splashTimer += dt;
      if (this.splashTimer > 0.09 && Math.abs(this.speed) > 1.2) {
        this.splashTimer = 0;
        _vScratch.set(this.position.x, WATER_LEVEL + 0.1, this.position.z);
        spawnParticle('splash', _vScratch);
      }
      if (this.submergedDepth >= 0.85 && !this.isFlooded) {
        this.isFlooded = true;
        this.isDestroyed = true;
        onWaterFlood();
      }
    }

    this.speed = THREE.MathUtils.clamp(this.speed, -this.stats.reverseSpeed, effectiveMaxSpeed);

    const speedNorm = Math.min(1, Math.abs(this.speed) / Math.max(1, this.stats.maxSpeed));
    const maxSteer = THREE.MathUtils.lerp(0.56, 0.24, speedNorm * 0.85);
    const targetSteer = input.steer * maxSteer;
    this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, targetSteer, Math.min(1, dt * 10));

    if (this.onGround && Math.abs(this.speed) > 0.25) {
      const dirSign = this.speed >= 0 ? 1 : -1;
      const turnFactor = Math.min(1, Math.abs(this.speed) / 7.5);
      const driftBoost = input.handbrake ? 1.38 : 1.0;
      const yawDelta = this.steerAngle * this.stats.turnSpeed * turnFactor * driftBoost * dirSign * dt;
      this.heading += yawDelta;

      const slipInput = yawDelta * this.speed * (input.handbrake ? 2.4 : 0.42);
      this.lateralSpeed += slipInput;
    }

    const activeGrip = input.handbrake ? this.stats.driftGrip : this.stats.grip;
    this.lateralSpeed = THREE.MathUtils.lerp(this.lateralSpeed, 0, Math.min(1, dt * activeGrip));

    this.getForwardVector(this.tmpForward);
    this.getLeftVector(this.tmpLeft);

    const vx = this.tmpForward.x * this.speed + this.tmpLeft.x * this.lateralSpeed;
    const vz = this.tmpForward.z * this.speed + this.tmpLeft.z * this.lateralSpeed;

    this.position.x += vx * dt;
    this.position.z += vz * dt;

    // Building collisions (no invisible coastline wall — vehicles can plunge into the ocean!)
    const colRadius = this.stats.width * 0.56;
    const col = city.resolveCircleCollision(this.position.x, this.position.z, colRadius);
    if (col.collided) {
      this.position.x = col.x;
      this.position.z = col.z;
      const impact = Math.abs(this.speed);
      if (impact > 4.5) {
        onCrash(impact);
        if (this.driverType === 'player') {
          this.health = Math.max(0, this.health - Math.min(22, impact * 0.45));
        }
        _vScratch.set(this.position.x, this.position.y + 0.7, this.position.z);
        spawnParticle('spark', _vScratch);
      }
      this.speed *= -0.25;
      this.lateralSpeed *= 0.3;
    }

    // Island Terrain Height, Beaches, Seabed & Stunt Ramps
    const groundInfo = city.getGroundAndRampHeight(this.position.x, this.position.z);
    if (this.onGround && groundInfo.onRamp) {
      const align = this.tmpForward.x * groundInfo.rampDirX + this.tmpForward.z * groundInfo.rampDirZ;
      const targetPitch = -groundInfo.slope * align;
      this.pitch = THREE.MathUtils.lerp(this.pitch, targetPitch, Math.min(1, dt * 14));
      this.position.y = groundInfo.height;
      if (align > 0.5 && this.speed > 16) {
        this.verticalVelocity = Math.sin(groundInfo.slope) * this.speed * 1.15;
      }
    } else {
      const gravity = this.submergedDepth > 0.3 ? 4.5 : 21.5; // Slower realistic sinking underwater
      this.verticalVelocity -= gravity * dt;
      this.position.y += this.verticalVelocity * dt;
      if (this.position.y <= groundInfo.height) {
        if (!this.onGround && this.airTime > 0.65 && this.submergedDepth < 0.2) {
          onStuntLand(this.airTime);
        }
        this.position.y = groundInfo.height;
        this.verticalVelocity = 0;
        this.onGround = true;
        this.airTime = 0;
        this.pitch = THREE.MathUtils.lerp(this.pitch, 0, Math.min(1, dt * 10));
      } else {
        this.onGround = false;
        this.airTime += dt;
        const airPitch = THREE.MathUtils.clamp(-this.verticalVelocity * 0.032, -0.35, 0.35);
        this.pitch = THREE.MathUtils.lerp(this.pitch, airPitch, Math.min(1, dt * 6));
      }
    }

    this.root.position.copy(this.position);
    this.root.rotation.set(this.pitch, this.heading, 0, 'YXZ');

    // Wheels spin & steer
    const spinStep = (this.speed * dt) / Math.max(0.2, this.stats.wheelRadius);
    for (const fw of this.rig.frontWheels) {
      fw.steerPivot.rotation.y = this.steerAngle;
      fw.spinPivot.rotation.x += spinStep;
    }
    for (const rw of this.rig.rearWheels) {
      rw.spinPivot.rotation.x += spinStep;
    }

    // Live 3D Steering Wheel rotation (1st-person cockpit POV & open-top Spyder!)
    if (this.rig.steeringWheelNode) {
      const wheelRot = this.steerAngle * 3.1;
      const baseQuat = this.rig.steeringWheelNode.userData.baseQuat as THREE.Quaternion | undefined;
      if (baseQuat) {
        const axis =
          this.rig.steeringSpinAxis === 'y'
            ? _spinAxisY
            : this.rig.steeringSpinAxis === 'x'
              ? _spinAxisX
              : _spinAxisZ;
        _qWheelSpin.setFromAxisAngle(axis, -wheelRot);
        this.rig.steeringWheelNode.quaternion.copy(baseQuat).multiply(_qWheelSpin);
      } else {
        this.rig.steeringWheelNode.rotation.z = -wheelRot;
      }
    }

    // Live seated driver arm steering pose (only when player is visible in 3rd-person!)
    if (this.playerSeatAvatar && this.playerSeatAvatar.root.visible) {
      this.playerSeatAvatar.applySeatedDrivingPose(this.steerAngle);
    }

    // Brake lights
    const braking = input.throttle < -0.1 || input.handbrake;
    for (const bm of this.rig.brakeLightMaterials) {
      bm.emissiveIntensity = braking ? 3.2 : 0.75;
    }

    // Drift skidmarks & tire smoke (only on dry land)
    const driftRatio =
      this.onGround && this.submergedDepth < 0.05
        ? Math.min(1, Math.abs(this.lateralSpeed) / 7.5 + (input.handbrake && Math.abs(this.speed) > 8 ? 0.45 : 0))
        : 0;
    this.lastDriftIntensity = driftRatio;
    if (driftRatio > 0.38) {
      this.skidTimer += dt;
      if (this.skidTimer > 0.055) {
        this.skidTimer = 0;
        const rx = this.position.x - this.tmpForward.x * this.stats.length * 0.34;
        const rz = this.position.z - this.tmpForward.z * this.stats.length * 0.34;
        const off = this.stats.width * 0.42;
        _vScratch.set(rx + this.tmpLeft.x * off, this.position.y + 0.04, rz + this.tmpLeft.z * off);
        spawnParticle('skid', _vScratch);
        spawnParticle('smoke', _vScratch);
        _vScratch.set(rx - this.tmpLeft.x * off, this.position.y + 0.04, rz - this.tmpLeft.z * off);
        spawnParticle('skid', _vScratch);
        spawnParticle('smoke', _vScratch);
      }
    }

    // Engine smoke when damaged (above water)
    if (this.health < 40 && this.submergedDepth < 0.3) {
      this.smokeTimer += dt;
      if (this.smokeTimer > 0.14) {
        this.smokeTimer = 0;
        _vScratch.set(
          this.position.x + this.tmpForward.x * this.stats.length * 0.34,
          this.position.y + this.stats.height * 0.65,
          this.position.z + this.tmpForward.z * this.stats.length * 0.34
        );
        spawnParticle('smoke', _vScratch);
      }
    }

    // Police lightbar flashing (zero PointLights — fast additive strobe sprites!)
    if (this.rig.policeLightbar) {
      const lb = this.rig.policeLightbar;
      if (this.sirenEnabled || this.isPolicePursuer) {
        this.sirenBlinkTimer += dt * 11;
        const redOn = Math.sin(this.sirenBlinkTimer) > 0;
        (lb.redMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = redOn ? 4.5 : 0.2;
        (lb.blueMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = redOn ? 0.2 : 4.5;
        lb.redGlow.visible = redOn;
        lb.blueGlow.visible = !redOn;
      } else {
        (lb.redMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.25;
        (lb.blueMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.25;
        lb.redGlow.visible = false;
        lb.blueGlow.visible = false;
      }
    }

    // Gear & RPM
    const absMph = Math.abs(this.speed) * 2.237;
    if (this.speed < -0.6) {
      this.gear = 'R';
      this.rpm = Math.min(1, 0.25 + (absMph / 35) * 0.75);
    } else if (absMph < 1.5) {
      this.gear = 'N';
      this.rpm = 0.14 + Math.max(0, input.throttle) * 0.25;
    } else {
      const gearNum = Math.min(6, Math.max(1, Math.ceil(absMph / 26)));
      this.gear = String(gearNum);
      const low = (gearNum - 1) * 26;
      const gearFrac = THREE.MathUtils.clamp((absMph - low) / 26, 0, 1);
      this.rpm = 0.26 + gearFrac * 0.72;
    }
  }

  private updateBoatPhysics(
    dt: number,
    input: VehicleControlInput,
    city: CityBuilder,
    onCrash: (impactSpeed: number) => void,
    spawnParticle: (kind: ParticleKind, pos: THREE.Vector3) => void
  ): void {
    this.isFlooded = false;
    this.submergedDepth = 0;
    this.onGround = true;

    const disabled = this.isDestroyed;
    const nitroOn = !disabled && input.nitro && input.throttle > 0.15 && this.nitro > 2;
    if (nitroOn) {
      this.nitro = Math.max(0, this.nitro - dt * 26);
    } else {
      this.nitro = Math.min(100, this.nitro + dt * 12);
    }
    for (const flame of this.rig.nitroFlames) {
      flame.visible = nitroOn;
      if (nitroOn) flame.scale.set(1, 0.8 + Math.random() * 0.7, 1);
    }

    const effectiveMaxSpeed = disabled ? 0 : this.stats.maxSpeed * (nitroOn ? 1.32 : 1.0);
    if (disabled) {
      this.speed = THREE.MathUtils.lerp(this.speed, 0, Math.min(1, dt * 2.5));
    } else if (input.throttle > 0.05) {
      const accel = this.stats.acceleration * (nitroOn ? 1.55 : 1.0);
      this.speed += accel * input.throttle * dt;
    } else if (input.throttle < -0.05) {
      if (this.speed > 1.2) {
        this.speed -= this.stats.brakeForce * Math.abs(input.throttle) * dt;
      } else {
        this.speed += this.stats.acceleration * 0.55 * input.throttle * dt;
      }
    } else {
      // Natural hydrodynamic hull drag
      this.speed *= Math.max(0, 1 - dt * 1.35);
      if (Math.abs(this.speed) < 0.04) this.speed = 0;
    }

    if (input.handbrake) {
      this.speed *= Math.max(0, 1 - dt * 3.8);
    }

    this.speed = THREE.MathUtils.clamp(this.speed, -this.stats.reverseSpeed, effectiveMaxSpeed);

    const speedNorm = Math.min(1, Math.abs(this.speed) / Math.max(1, this.stats.maxSpeed));
    const maxSteer = THREE.MathUtils.lerp(0.62, 0.34, speedNorm * 0.75);
    this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, input.steer * maxSteer, Math.min(1, dt * 7.5));

    if (!disabled && (Math.abs(this.speed) > 0.25 || Math.abs(input.throttle) > 0.05)) {
      const dirSign = this.speed >= -0.15 ? 1 : -1;
      const turnFactor = Math.max(0.3, Math.min(1, Math.abs(this.speed) / 6.0));
      const yawDelta = this.steerAngle * this.stats.turnSpeed * turnFactor * dirSign * dt;
      this.heading += yawDelta;
      this.lateralSpeed += yawDelta * this.speed * 0.52;
    }

    this.lateralSpeed = THREE.MathUtils.lerp(this.lateralSpeed, 0, Math.min(1, dt * this.stats.grip));

    this.getForwardVector(this.tmpForward);
    this.getLeftVector(this.tmpLeft);

    const nextX = this.position.x + (this.tmpForward.x * this.speed + this.tmpLeft.x * this.lateralSpeed) * dt;
    const nextZ = this.position.z + (this.tmpForward.z * this.speed + this.tmpLeft.z * this.lateralSpeed) * dt;

    // Prevent boats from driving far up onto dry island land while allowing gentle beaching/un-beaching
    const nextSeabed = getIslandTerrainHeight(nextX, nextZ);
    const curSeabed = getIslandTerrainHeight(this.position.x, this.position.z);
    if (nextSeabed > WATER_LEVEL + 0.12 && nextSeabed > curSeabed) {
      // Shallow sandbar stop — bounce softly and let reverse back out!
      this.speed *= -0.18;
      this.lateralSpeed *= 0.25;
    } else {
      this.position.x = nextX;
      this.position.z = nextZ;
    }

    // Collisions against Marina Piers, seawalls & island buildings
    const col = city.resolveBoatCollision(this.position.x, this.position.z, this.stats.width * 0.54);
    if (col.collided) {
      this.position.x = col.x;
      this.position.z = col.z;
      const impact = Math.abs(this.speed);
      if (impact > 5.5) {
        onCrash(impact);
        if (this.driverType === 'player') {
          this.health = Math.max(0, this.health - Math.min(16, impact * 0.3));
        }
      }
      this.speed *= -0.22;
      this.lateralSpeed *= 0.3;
    }

    // Live 3D Ocean Wave Buoyancy, Hydroplaning Lift, Bow Pitch & Inward Turn Bank Roll
    const waveY = city.getOceanWaveHeight(this.position.x, this.position.z);
    const seabedY = getIslandTerrainHeight(this.position.x, this.position.z);
    const isBeached = seabedY > waveY - 0.16;
    if (isBeached) {
      this.speed *= Math.max(0, 1 - dt * 5.2);
    }

    const waveNorm = city.getOceanWaveNormal(this.position.x, this.position.z, _vWaveNorm);
    const fwdWaveSlope = waveNorm.x * this.tmpForward.x + waveNorm.z * this.tmpForward.z;
    const leftWaveSlope = waveNorm.x * this.tmpLeft.x + waveNorm.z * this.tmpLeft.z;

    const targetY = Math.max(seabedY, waveY - 0.08 + speedNorm * 0.11);
    this.position.y = THREE.MathUtils.lerp(this.position.y, targetY, Math.min(1, dt * 10));

    // Negative pitch raises bow (+Z); negative roll banks inward toward +X on left turn (steerAngle > 0)
    const targetPitch = isBeached ? 0 : -speedNorm * 0.11 + fwdWaveSlope * 0.65;
    const targetRoll = isBeached ? 0 : -this.steerAngle * speedNorm * 0.44 - leftWaveSlope * 0.65;
    this.pitch = THREE.MathUtils.lerp(this.pitch, targetPitch, Math.min(1, dt * 6.5));
    this.roll = THREE.MathUtils.lerp(this.roll, targetRoll, Math.min(1, dt * 6.5));

    this.root.position.copy(this.position);
    this.root.rotation.set(this.pitch, this.heading, this.roll, 'YXZ');

    // Spin twin outboard bronze propellers
    if (this.rig.propellers) {
      const propSpin = (2.5 + Math.abs(this.speed) * 1.45 + Math.abs(input.throttle) * 14) * dt;
      for (const prop of this.rig.propellers) {
        prop.rotation.z += propSpin;
      }
    }

    // Live 3D Marine Helm Steering Wheel & seated driver hands
    if (this.rig.steeringWheelNode) {
      const wheelRot = this.steerAngle * 2.8;
      const baseQuat = this.rig.steeringWheelNode.userData.baseQuat as THREE.Quaternion | undefined;
      if (baseQuat) {
        _qWheelSpin.setFromAxisAngle(_spinAxisZ, -wheelRot);
        this.rig.steeringWheelNode.quaternion.copy(baseQuat).multiply(_qWheelSpin);
      } else {
        this.rig.steeringWheelNode.rotation.z = -wheelRot;
      }
    }
    if (this.playerSeatAvatar && this.playerSeatAvatar.root.visible) {
      this.playerSeatAvatar.applySeatedDrivingPose(this.steerAngle);
    }

    // Dynamic Foamy Kelvin V-Wake opacity & length scaling
    if (this.rig.boatWakeMesh) {
      const mat = this.rig.boatWakeMesh.material as THREE.MeshBasicMaterial;
      const wakeStrength = isBeached ? 0 : THREE.MathUtils.clamp((Math.abs(this.speed) - 1.2) / 14.0, 0, 1);
      mat.opacity = wakeStrength * 0.78;
      this.rig.boatWakeMesh.visible = wakeStrength > 0.02;
      this.rig.boatWakeMesh.scale.set(0.85 + wakeStrength * 0.35, 0.55 + wakeStrength * 0.65, 1);
    }

    // Churning stern wake & bow spray splash particles
    this.lastDriftIntensity = 0;
    if (!isBeached && Math.abs(this.speed) > 2.2) {
      this.splashTimer += dt;
      const interval = Math.max(0.045, 0.16 - speedNorm * 0.1);
      if (this.splashTimer >= interval) {
        this.splashTimer = 0;
        const sternDist = this.stats.length * 0.48;
        const sideOff = this.stats.width * 0.26;
        _vScratch.set(
          this.position.x - this.tmpForward.x * sternDist + this.tmpLeft.x * sideOff,
          waveY + 0.1,
          this.position.z - this.tmpForward.z * sternDist + this.tmpLeft.z * sideOff
        );
        spawnParticle('splash', _vScratch);
        _vScratch.set(
          this.position.x - this.tmpForward.x * sternDist - this.tmpLeft.x * sideOff,
          waveY + 0.1,
          this.position.z - this.tmpForward.z * sternDist - this.tmpLeft.z * sideOff
        );
        spawnParticle('splash', _vScratch);
      }
    }

    // Marine throttle gear & RPM readout
    const absMph = Math.abs(this.speed) * 2.237;
    if (this.speed < -0.5) {
      this.gear = 'R';
      this.rpm = Math.min(1, 0.28 + (absMph / 25) * 0.65);
    } else if (absMph < 1.2) {
      this.gear = 'N';
      this.rpm = 0.16 + Math.max(0, input.throttle) * 0.25;
    } else {
      this.gear = 'F';
      this.rpm = THREE.MathUtils.clamp(0.24 + speedNorm * 0.74, 0.2, 1.0);
    }
  }
}
