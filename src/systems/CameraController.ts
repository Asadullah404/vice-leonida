import * as THREE from 'three';
import { CityBuilder } from '../world/CityBuilder';
import { PlayerController } from '../entities/CharacterController';
import { Vehicle } from '../entities/Vehicle';
import { CameraViewMode, PlayMode } from '../types';

export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  public viewMode: CameraViewMode = 'third_person';
  public lookSensitivity = 1.0;

  // On-foot look angles
  public yaw = 0;
  public pitch = -0.14;

  // Driving orbit / cockpit head-look offsets
  private driveOrbitYaw = 0;
  private driveOrbitPitch = 0.08;
  private cockpitLookYaw = 0;
  private cockpitLookPitch = 0;
  private mouseIdleTimer = 0;

  // Smooth chase state
  private smoothCamPos = new THREE.Vector3(176, 4, 18);
  private smoothLookAt = new THREE.Vector3(176, 1.5, 12);
  private initialized = false;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  public toggleViewMode(player: PlayerController, activeVehicle: Vehicle | null, playMode: PlayMode): CameraViewMode {
    this.viewMode = this.viewMode === 'third_person' ? 'first_person' : 'third_person';
    this.cockpitLookYaw = 0;
    this.cockpitLookPitch = 0;
    this.applyVisibility(player, activeVehicle, playMode);
    return this.viewMode;
  }

  public applyVisibility(player: PlayerController, activeVehicle: Vehicle | null, playMode: PlayMode): void {
    if (playMode === 'on_foot') {
      const isFP = this.viewMode === 'first_person';
      player.setBodyVisible(!isFP);
      player.fpViewModel.root.visible = isFP;
      this.camera.near = isFP ? 0.06 : 0.15;
      this.camera.updateProjectionMatrix();
    } else {
      player.setBodyVisible(false);
      player.fpViewModel.root.visible = false;
      if (activeVehicle) {
        activeVehicle.updateSeatVisibilityForCamera(this.viewMode);
      }
      // Razor-sharp close near plane in 1st-person cockpit POV so steering wheel never clips!
      this.camera.near = this.viewMode === 'first_person' ? 0.07 : 0.18;
      this.camera.updateProjectionMatrix();
    }
  }

  public onMouseMove(dx: number, dy: number, playMode: PlayMode, extraScale = 1): void {
    const sens = 0.0024 * this.lookSensitivity * extraScale;
    this.mouseIdleTimer = 0;

    if (playMode === 'on_foot') {
      this.yaw -= dx * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens, -1.25, 1.15);
    } else if (this.viewMode === 'third_person') {
      this.driveOrbitYaw -= dx * sens;
      this.driveOrbitPitch = THREE.MathUtils.clamp(this.driveOrbitPitch + dy * sens, -0.18, 0.72);
    } else {
      // Cockpit 1st-person head-look (±82° side windows, ±32° up/down)
      this.cockpitLookYaw = THREE.MathUtils.clamp(this.cockpitLookYaw - dx * sens, -1.42, 1.42);
      this.cockpitLookPitch = THREE.MathUtils.clamp(this.cockpitLookPitch - dy * sens, -0.52, 0.52);
    }
  }

  public snapToVehicle(vehicle: Vehicle): void {
    this.driveOrbitYaw = 0;
    this.driveOrbitPitch = 0.12;
    this.cockpitLookYaw = 0;
    this.cockpitLookPitch = 0;
    const fwd = vehicle.getForwardVector();
    this.smoothCamPos
      .copy(vehicle.position)
      .addScaledVector(fwd, -(vehicle.stats.length * 1.45 + 1.5))
      .add(new THREE.Vector3(0, vehicle.stats.height * 1.35 + 0.9, 0));
    this.smoothLookAt.copy(vehicle.position).add(new THREE.Vector3(0, 1.0, 0));
  }

  public update(
    dt: number,
    playMode: PlayMode,
    player: PlayerController,
    activeVehicle: Vehicle | null,
    isAiming: boolean,
    lookBack: boolean,
    city: CityBuilder
  ): void {
    this.mouseIdleTimer += dt;

    if (playMode === 'on_foot' || !activeVehicle) {
      if (this.viewMode === 'first_person') {
        this.updateOnFootFirstPerson(dt, player, isAiming);
      } else {
        this.updateOnFootThirdPerson(dt, player, isAiming, city);
      }
    } else {
      if (this.viewMode === 'first_person') {
        this.updateDrivingCockpitPOV(dt, activeVehicle, lookBack);
      } else {
        this.updateDrivingThirdPerson(dt, activeVehicle, lookBack, city);
      }
    }
  }

  private getPortraitFovBoost(): number {
    return this.camera.aspect < 1 ? Math.min(18, (1 - this.camera.aspect) * 28) : 0;
  }

  private updateOnFootFirstPerson(dt: number, player: PlayerController, isAiming: boolean): void {
    const targetFov = (isAiming ? 56 : 75) + this.getPortraitFovBoost();
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 12));
      this.camera.updateProjectionMatrix();
    }

    const hSpeed = player.getHorizontalSpeed();
    const bobAmp = hSpeed > 0.4 ? (isAiming ? 0.015 : 0.05) : 0.008;
    const bobY = Math.sin(player.headBobPhase) * bobAmp;

    this.camera.position.set(player.position.x, player.position.y + 1.65 + bobY, player.position.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }

  private updateOnFootThirdPerson(
    dt: number,
    player: PlayerController,
    isAiming: boolean,
    city: CityBuilder
  ): void {
    const targetFov = (isAiming ? 54 : 65) + this.getPortraitFovBoost();
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 12));
      this.camera.updateProjectionMatrix();
    }

    const dist = isAiming ? 1.85 : 3.7;
    const shoulder = isAiming ? 0.56 : 0.44;
    const pivot = new THREE.Vector3(player.position.x, player.position.y + 1.5, player.position.z);

    // Direction camera looks along: (-sin(yaw)*cos(pitch), sin(pitch), -cos(yaw)*cos(pitch))
    const cosP = Math.cos(this.pitch);
    const lookDir = new THREE.Vector3(
      -Math.sin(this.yaw) * cosP,
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * cosP
    ).normalize();
    const rightDir = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const idealPos = pivot
      .clone()
      .addScaledVector(rightDir, shoulder)
      .addScaledVector(lookDir, -dist);

    if (idealPos.y < 0.35) idealPos.y = 0.35;

    // Prevent camera from clipping inside buildings
    const toCam = idealPos.clone().sub(pivot);
    const fullDist = toCam.length();
    if (fullDist > 0.05) {
      const rayDir = toCam.clone().divideScalar(fullDist);
      const hitDist = city.raycastBuildings(pivot, rayDir, fullDist);
      if (hitDist < fullDist) {
        idealPos.copy(pivot).addScaledVector(rayDir, Math.max(0.55, hitDist - 0.25));
      }
    }

    if (!this.initialized) {
      this.smoothCamPos.copy(idealPos);
      this.initialized = true;
    } else {
      this.smoothCamPos.lerp(idealPos, Math.min(1, dt * 18));
    }

    this.camera.position.copy(this.smoothCamPos);
    const lookTarget = pivot.clone().addScaledVector(rightDir, shoulder * 0.5).addScaledVector(lookDir, 18);
    this.camera.lookAt(lookTarget);
  }

  private updateDrivingThirdPerson(
    dt: number,
    vehicle: Vehicle,
    lookBack: boolean,
    city: CityBuilder
  ): void {
    const speedRatio = Math.min(1, Math.abs(vehicle.speed) / Math.max(1, vehicle.stats.maxSpeed));
    const targetFov = 62 + speedRatio * 15 + this.getPortraitFovBoost();
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 8));
      this.camera.updateProjectionMatrix();
    }

    // Gently auto-recenter mouse orbit when driving forward
    if (this.mouseIdleTimer > 1.35 && Math.abs(vehicle.speed) > 2.5) {
      this.driveOrbitYaw = THREE.MathUtils.lerp(this.driveOrbitYaw, 0, Math.min(1, dt * 3.5));
      this.driveOrbitPitch = THREE.MathUtils.lerp(this.driveOrbitPitch, 0.14, Math.min(1, dt * 2.5));
    }

    const totalYaw = vehicle.heading + this.driveOrbitYaw + (lookBack ? Math.PI : 0);
    const dist = vehicle.stats.length * 1.38 + 1.15 + speedRatio * 1.1;
    const height = vehicle.stats.height * 1.32 + 0.85 + Math.sin(this.driveOrbitPitch) * dist * 0.6;

    const behindX = -Math.sin(totalYaw) * dist;
    const behindZ = -Math.cos(totalYaw) * dist;

    const pivot = vehicle.position.clone().add(new THREE.Vector3(0, vehicle.stats.height * 0.72, 0));
    const idealPos = new THREE.Vector3(
      vehicle.position.x + behindX,
      Math.max(0.6, vehicle.position.y + height),
      vehicle.position.z + behindZ
    );

    // Building occlusion check
    const toCam = idealPos.clone().sub(pivot);
    const fullDist = toCam.length();
    if (fullDist > 0.1) {
      const rayDir = toCam.clone().divideScalar(fullDist);
      const hitDist = city.raycastBuildings(pivot, rayDir, fullDist);
      if (hitDist < fullDist) {
        idealPos.copy(pivot).addScaledVector(rayDir, Math.max(1.2, hitDist - 0.35));
      }
    }

    this.smoothCamPos.lerp(idealPos, Math.min(1, dt * 10));
    const fwd = vehicle.getForwardVector();
    const lookTarget = vehicle.position
      .clone()
      .addScaledVector(fwd, lookBack ? -5.0 : 4.2)
      .add(new THREE.Vector3(0, vehicle.stats.height * 0.62, 0));
    this.smoothLookAt.lerp(lookTarget, Math.min(1, dt * 14));

    this.camera.position.copy(this.smoothCamPos);
    this.camera.lookAt(this.smoothLookAt);
  }

  private updateDrivingCockpitPOV(dt: number, vehicle: Vehicle, lookBack: boolean): void {
    const speedRatio = Math.min(1, Math.abs(vehicle.speed) / Math.max(1, vehicle.stats.maxSpeed));
    const targetFov = 72 + speedRatio * 10 + this.getPortraitFovBoost();
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 8));
      this.camera.updateProjectionMatrix();
    }

    // Gently recenter cockpit head-look when accelerating
    if (this.mouseIdleTimer > 1.6 && Math.abs(vehicle.speed) > 4.0) {
      this.cockpitLookYaw = THREE.MathUtils.lerp(this.cockpitLookYaw, 0, Math.min(1, dt * 3.0));
      this.cockpitLookPitch = THREE.MathUtils.lerp(this.cockpitLookPitch, 0, Math.min(1, dt * 3.0));
    }

    vehicle.root.updateMatrixWorld(true);
    const eyeWorld = vehicle.stats.driverEyeLocal.clone().applyMatrix4(vehicle.root.matrixWorld);
    this.camera.position.copy(eyeWorld);

    // Orient camera forward (+Z of vehicle) with cockpit head-look offset
    const vehicleQuat = vehicle.root.quaternion.clone();
    // Vehicle faces +Z, Three.js camera looks down -Z -> rotate 180 deg around Y first
    const baseFlip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    const headLook = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        this.cockpitLookPitch - 0.04,
        this.cockpitLookYaw + (lookBack ? Math.PI : 0),
        0,
        'YXZ'
      )
    );
    this.camera.quaternion.copy(vehicleQuat).multiply(baseFlip).multiply(headLook);
  }

  public getAimWorldRay(): { origin: THREE.Vector3; direction: THREE.Vector3 } {
    const origin = this.camera.position.clone();
    const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    return { origin, direction };
  }
}
