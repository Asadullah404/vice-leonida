import * as THREE from 'three';
import { AssetManager } from '../assets/AssetManager';
import { CharacterModelId, ProtagonistId, WeaponDef } from '../types';

interface SkeletonBoneRefs {
  hips?: THREE.Object3D;
  spine?: THREE.Object3D;
  spine1?: THREE.Object3D;
  leftUpLeg?: THREE.Object3D;
  leftLeg?: THREE.Object3D;
  leftFoot?: THREE.Object3D;
  rightUpLeg?: THREE.Object3D;
  rightLeg?: THREE.Object3D;
  rightFoot?: THREE.Object3D;
  leftArm?: THREE.Object3D;
  leftForeArm?: THREE.Object3D;
  leftHand?: THREE.Object3D;
  rightArm?: THREE.Object3D;
  rightForeArm?: THREE.Object3D;
  rightHand?: THREE.Object3D;
}

// Reusable scratch math objects (zero GC overhead per frame)
const _vBone = new THREE.Vector3();
const _vChild = new THREE.Vector3();
const _vCur = new THREE.Vector3();
const _vTarget = new THREE.Vector3();
const _qRoot = new THREE.Quaternion();
const _qRootInv = new THREE.Quaternion();
const _qParent = new THREE.Quaternion();
const _qParentInRoot = new THREE.Quaternion();
const _qDeltaRoot = new THREE.Quaternion();
const _qDeltaLocal = new THREE.Quaternion();

export class AnimatedHuman {
  public readonly root: THREE.Group;
  public readonly model: THREE.Object3D;
  public readonly mixer: THREE.AnimationMixer | null = null;
  private actions: {
    idle?: THREE.AnimationAction;
    walk?: THREE.AnimationAction;
    run?: THREE.AnimationAction;
    sit?: THREE.AnimationAction;
  } = {};
  private currentAction: THREE.AnimationAction | null = null;
  public rightHandBone: THREE.Object3D | null = null;
  private heldWeaponMesh: THREE.Group | null = null;

  public isSeated = false;
  private baseModelY = 0;
  private bones: SkeletonBoneRefs = {};
  private idleQuats = new Map<THREE.Object3D, THREE.Quaternion>();
  private hasCachedIdleQuats = false;
  private lastSteerPose = 999;
  private meshes: THREE.Mesh[] = [];
  private shadowEnabled = true;

  constructor(
    assets: AssetManager,
    modelId: CharacterModelId,
    primaryHex: number,
    accentHex: number
  ) {
    const inst = assets.createCharacterInstance(modelId, primaryHex, accentHex);
    this.root = inst.root;
    this.model = inst.model;
    this.baseModelY = inst.model.position.y;
    this.rightHandBone = inst.rightHandBone;

    // Discover Mixamo/humanoid bones & cache meshes once for exact seated pose + fast shadow LOD
    this.model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        this.meshes.push(obj as THREE.Mesh);
      }
      const clean = obj.name.replace(/mixamorig[:_]?/i, '').toLowerCase();
      if (clean === 'hips' && !this.bones.hips) this.bones.hips = obj;
      else if (clean === 'spine' && !this.bones.spine) this.bones.spine = obj;
      else if ((clean === 'spine1' || clean === 'spine2') && !this.bones.spine1) this.bones.spine1 = obj;
      else if (clean === 'leftupleg' && !this.bones.leftUpLeg) this.bones.leftUpLeg = obj;
      else if (clean === 'leftleg' && !this.bones.leftLeg) this.bones.leftLeg = obj;
      else if (clean === 'leftfoot' && !this.bones.leftFoot) this.bones.leftFoot = obj;
      else if (clean === 'rightupleg' && !this.bones.rightUpLeg) this.bones.rightUpLeg = obj;
      else if (clean === 'rightleg' && !this.bones.rightLeg) this.bones.rightLeg = obj;
      else if (clean === 'rightfoot' && !this.bones.rightFoot) this.bones.rightFoot = obj;
      else if (clean === 'leftarm' && !this.bones.leftArm) this.bones.leftArm = obj;
      else if (clean === 'leftforearm' && !this.bones.leftForeArm) this.bones.leftForeArm = obj;
      else if (clean === 'lefthand' && !this.bones.leftHand) this.bones.leftHand = obj;
      else if (clean === 'rightarm' && !this.bones.rightArm) this.bones.rightArm = obj;
      else if (clean === 'rightforearm' && !this.bones.rightForeArm) this.bones.rightForeArm = obj;
      else if (clean === 'righthand' && !this.bones.rightHand) this.bones.rightHand = obj;
    });

    if (inst.animations.length > 0) {
      this.mixer = new THREE.AnimationMixer(inst.model);
      for (const clip of inst.animations) {
        const lower = clip.name.toLowerCase();
        if (lower.includes('idle') && !this.actions.idle) {
          this.actions.idle = this.mixer.clipAction(clip);
        } else if (lower.includes('walk') && !lower.includes('jump') && !this.actions.walk) {
          this.actions.walk = this.mixer.clipAction(clip);
        } else if (lower.includes('run') && !this.actions.run) {
          this.actions.run = this.mixer.clipAction(clip);
        } else if (lower.includes('sit') && !this.actions.sit) {
          this.actions.sit = this.mixer.clipAction(clip);
        }
      }
      const initial = this.actions.idle || this.actions.walk || this.mixer.clipAction(inst.animations[0]);
      if (initial) {
        initial.play();
        this.currentAction = initial;
      }
    }
  }

  public setMotionState(state: 'idle' | 'walk' | 'run' | 'sit'): void {
    if (state === 'sit') {
      if (this.isSeated) return;
      this.isSeated = true;
      this.lastSteerPose = 999;

      if (this.actions.sit) {
        // Native sitting clip (RobotExpressive.glb)
        this.actions.sit.reset().setLoop(THREE.LoopOnce, 1);
        this.actions.sit.clampWhenFinished = true;
        this.actions.sit.fadeIn(0.12).play();
        if (this.currentAction && this.currentAction !== this.actions.sit) {
          this.currentAction.fadeOut(0.12);
        }
        this.currentAction = this.actions.sit;
        this.model.position.y = this.baseModelY - 0.42;
      } else {
        // Procedural exact Mixamo seated driving pose for Soldier.glb & Xbot.glb!
        if (this.mixer && this.actions.idle) {
          this.mixer.stopAllAction();
          this.actions.idle.reset().play();
          this.mixer.update(0.001);
        }
        this.cacheIdleQuatsOnce();
        this.applySeatedDrivingPose(0);
      }
      return;
    }

    // Returning from seated to standing/walking/running
    if (this.isSeated) {
      this.isSeated = false;
      this.model.position.y = this.baseModelY;
      this.restoreIdleQuats();
    }

    let target = this.actions[state];
    if (!target) {
      if (state === 'run') target = this.actions.walk || this.actions.idle;
      else target = this.actions.idle;
    }
    if (!target || target === this.currentAction) return;
    target.reset().fadeIn(0.18).play();
    if (this.currentAction) {
      this.currentAction.fadeOut(0.18);
    }
    this.currentAction = target;
  }

  private cacheIdleQuatsOnce(): void {
    if (this.hasCachedIdleQuats) return;
    const allBones = Object.values(this.bones);
    for (const b of allBones) {
      if (b) this.idleQuats.set(b, b.quaternion.clone());
    }
    this.hasCachedIdleQuats = true;
  }

  private restoreIdleQuats(): void {
    for (const [b, q] of this.idleQuats.entries()) {
      b.quaternion.copy(q);
    }
  }

  /**
   * Aligns any humanoid Mixamo skeleton (Soldier.glb or Xbot.glb) into a true
   * seated car-driving posture: hips on seat cushion, thighs horizontal forward,
   * knees bent down into footwell, torso slightly reclined, and hands gripping
   * & turning with the steering wheel!
   */
  public applySeatedDrivingPose(steerAngle: number): void {
    if (!this.isSeated || this.actions.sit) return;
    if (Math.abs(steerAngle - this.lastSteerPose) < 0.015) return;
    this.lastSteerPose = steerAngle;

    this.restoreIdleQuats();
    this.model.position.y = this.baseModelY;
    this.root.updateMatrixWorld(true);

    // 1. Recline torso slightly back into the bucket seat
    if (this.bones.spine && this.bones.spine1) {
      this.aimBoneSegment(this.bones.spine, this.bones.spine1, 0, 0.96, -0.26);
    }

    // 2. Thighs pitched ~85 deg forward along the seat cushion (+Z forward)
    if (this.bones.leftUpLeg && this.bones.leftLeg) {
      this.aimBoneSegment(this.bones.leftUpLeg, this.bones.leftLeg, 0.14, 0.14, 0.98);
    }
    if (this.bones.rightUpLeg && this.bones.rightLeg) {
      this.aimBoneSegment(this.bones.rightUpLeg, this.bones.rightLeg, -0.14, 0.14, 0.98);
    }

    // 3. Knees/shins bent downward into the footwell toward pedals
    if (this.bones.leftLeg && this.bones.leftFoot) {
      this.aimBoneSegment(this.bones.leftLeg, this.bones.leftFoot, 0.05, -0.78, 0.62);
    }
    if (this.bones.rightLeg && this.bones.rightFoot) {
      this.aimBoneSegment(this.bones.rightLeg, this.bones.rightFoot, -0.05, -0.78, 0.62);
    }

    // 4. Upper arms & forearms reaching forward onto the steering wheel rim
    if (this.bones.leftArm && this.bones.leftForeArm) {
      this.aimBoneSegment(this.bones.leftArm, this.bones.leftForeArm, -0.14, -0.34, 0.93);
    }
    if (this.bones.rightArm && this.bones.rightForeArm) {
      this.aimBoneSegment(this.bones.rightArm, this.bones.rightForeArm, 0.14, -0.34, 0.93);
    }
    if (this.bones.leftForeArm && this.bones.leftHand) {
      this.aimBoneSegment(
        this.bones.leftForeArm,
        this.bones.leftHand,
        -0.18,
        0.18 - steerAngle * 0.45,
        0.96
      );
    }
    if (this.bones.rightForeArm && this.bones.rightHand) {
      this.aimBoneSegment(
        this.bones.rightForeArm,
        this.bones.rightHand,
        0.18,
        0.18 + steerAngle * 0.45,
        0.96
      );
    }

    // 5. Auto-align Hips directly to human.root origin (0, 0, 0) so driverSeatLocal
    // places the character's pelvis RIGHT on the car seat cushion!
    if (this.bones.hips) {
      this.root.updateMatrixWorld(true);
      this.bones.hips.getWorldPosition(_vBone);
      this.root.worldToLocal(_vBone);
      this.model.position.y = this.baseModelY - _vBone.y + 0.06;
    } else {
      this.model.position.y = this.baseModelY - 0.85;
    }
  }

  private aimBoneSegment(
    bone: THREE.Object3D,
    child: THREE.Object3D,
    tx: number,
    ty: number,
    tz: number
  ): void {
    if (!bone.parent) return;
    this.root.updateMatrixWorld(true);

    bone.getWorldPosition(_vBone);
    child.getWorldPosition(_vChild);
    this.root.worldToLocal(_vBone);
    this.root.worldToLocal(_vChild);

    _vCur.copy(_vChild).sub(_vBone);
    if (_vCur.lengthSq() < 1e-8) return;
    _vCur.normalize();

    _vTarget.set(tx, ty, tz).normalize();
    _qDeltaRoot.setFromUnitVectors(_vCur, _vTarget);

    this.root.getWorldQuaternion(_qRoot);
    _qRootInv.copy(_qRoot).invert();
    bone.parent.getWorldQuaternion(_qParent);
    _qParentInRoot.copy(_qRootInv).multiply(_qParent);

    // Exact parent-space rotation identity: Q_local_delta = Q_parent^-1 * Q_delta_root * Q_parent
    _qDeltaLocal.copy(_qParentInRoot).invert().multiply(_qDeltaRoot).multiply(_qParentInRoot);
    bone.quaternion.premultiply(_qDeltaLocal);
    bone.updateMatrixWorld(true);
  }

  public setCastShadow(enabled: boolean): void {
    if (this.shadowEnabled === enabled) return;
    this.shadowEnabled = enabled;
    for (let i = 0; i < this.meshes.length; i++) {
      this.meshes[i].castShadow = enabled;
    }
  }

  public update(dt: number): void {
    // CRITICAL: Do NOT run standing Idle animation mixer while seated on Mixamo rigs!
    if (this.isSeated && !this.actions.sit) return;
    if (this.mixer) {
      this.mixer.update(dt);
    }
  }

  public setHeldWeapon(weaponId: WeaponDef['id']): void {
    if (this.heldWeaponMesh && this.heldWeaponMesh.parent) {
      this.heldWeaponMesh.parent.remove(this.heldWeaponMesh);
      this.heldWeaponMesh = null;
    }
    if (weaponId === 'unarmed' || !this.rightHandBone) return;

    const gun = buildWeaponMesh(weaponId);
    this.root.updateMatrixWorld(true);
    const boneScale = new THREE.Vector3();
    this.rightHandBone.getWorldScale(boneScale);
    const inv = boneScale.x > 0.001 ? 1 / boneScale.x : 1;
    gun.scale.setScalar(inv);
    gun.rotation.set(Math.PI / 2, 0, 0);
    this.rightHandBone.add(gun);
    this.heldWeaponMesh = gun;
  }
}

export function buildWeaponMesh(weaponId: WeaponDef['id']): THREE.Group {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x242834, metalness: 0.85, roughness: 0.25 });
  const accent = new THREE.MeshStandardMaterial({ color: 0x454b5e, metalness: 0.65, roughness: 0.35 });
  const grip = new THREE.MeshStandardMaterial({ color: 0x14151a, roughness: 0.85 });

  if (weaponId === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, 0.24), metal);
    slide.position.set(0, 0.04, 0.06);
    g.add(slide);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.12, 0.06), grip);
    handle.position.set(0, -0.03, -0.02);
    handle.rotation.x = 0.22;
    g.add(handle);
  } else if (weaponId === 'smg') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.36), metal);
    body.position.set(0, 0.05, 0.08);
    g.add(body);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.045), accent);
    mag.position.set(0, -0.07, 0.14);
    mag.rotation.x = 0.18;
    g.add(mag);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 8), accent);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.055, 0.32);
    g.add(barrel);
  } else if (weaponId === 'carbine') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.1, 0.56), metal);
    receiver.position.set(0, 0.05, 0.16);
    g.add(receiver);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.32, 8), accent);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.06, 0.54);
    g.add(barrel);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.06), grip);
    mag.position.set(0, -0.07, 0.22);
    mag.rotation.x = 0.22;
    g.add(mag);
    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.045, 0.12), accent);
    optic.position.set(0, 0.12, 0.12);
    g.add(optic);
  }
  return g;
}

export class FirstPersonViewModel {
  public readonly root = new THREE.Group();
  private weaponAnchor = new THREE.Group();
  private leftArm: THREE.Mesh;
  private rightArm: THREE.Mesh;
  private muzzleFlash: THREE.Mesh;

  private recoilOffset = 0;
  private bobTimer = 0;
  private muzzleTimer = 0;
  private currentWeaponId: WeaponDef['id'] = 'unarmed';
  private sleeveMat: THREE.MeshStandardMaterial;

  constructor() {
    this.sleeveMat = new THREE.MeshStandardMaterial({ color: 0xff2e93, roughness: 0.65 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xdca583, roughness: 0.6 });

    const armGeo = new THREE.CylinderGeometry(0.042, 0.052, 0.42, 10);
    this.rightArm = new THREE.Mesh(armGeo, this.sleeveMat);
    this.rightArm.rotation.x = Math.PI / 2 - 0.18;
    this.rightArm.position.set(0.24, -0.26, -0.34);
    this.root.add(this.rightArm);

    const rightHand = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.1), skinMat);
    rightHand.position.set(0, -0.21, 0);
    this.rightArm.add(rightHand);

    this.leftArm = new THREE.Mesh(armGeo, this.sleeveMat);
    this.leftArm.rotation.x = Math.PI / 2 - 0.16;
    this.leftArm.position.set(-0.26, -0.28, -0.34);
    this.root.add(this.leftArm);

    const leftHand = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.1), skinMat);
    leftHand.position.set(0, -0.21, 0);
    this.leftArm.add(leftHand);

    this.weaponAnchor.position.set(0.22, -0.2, -0.45);
    this.weaponAnchor.rotation.y = Math.PI;
    this.root.add(this.weaponAnchor);

    this.muzzleFlash = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.08, 0),
      new THREE.MeshBasicMaterial({ color: 0xffe066, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.92 })
    );
    this.muzzleFlash.position.set(0.22, -0.14, -0.95);
    this.muzzleFlash.visible = false;
    this.root.add(this.muzzleFlash);

    this.root.visible = false;
  }

  public setProtagonistStyle(protagonist: ProtagonistId): void {
    this.sleeveMat.color.setHex(protagonist === 'lucia' ? 0xff2e93 : 0x26b5a9);
  }

  public setWeapon(weaponId: WeaponDef['id']): void {
    this.currentWeaponId = weaponId;
    while (this.weaponAnchor.children.length > 0) {
      this.weaponAnchor.remove(this.weaponAnchor.children[0]);
    }
    if (weaponId !== 'unarmed') {
      const mesh = buildWeaponMesh(weaponId);
      mesh.scale.setScalar(1.25);
      this.weaponAnchor.add(mesh);
      this.leftArm.visible = weaponId !== 'pistol';
    } else {
      this.leftArm.visible = true;
    }
  }

  public triggerRecoil(): void {
    this.recoilOffset = this.currentWeaponId === 'carbine' ? 0.095 : 0.065;
    if (this.currentWeaponId !== 'unarmed') {
      this.muzzleTimer = 0.055;
      this.muzzleFlash.visible = true;
      this.muzzleFlash.rotation.z = Math.random() * Math.PI;
      this.muzzleFlash.scale.setScalar(0.9 + Math.random() * 0.45);
    }
  }

  public update(dt: number, moveSpeed: number, isAiming: boolean): void {
    if (moveSpeed > 0.4) {
      this.bobTimer += dt * (moveSpeed > 6 ? 12 : 8);
    } else {
      this.bobTimer += dt * 1.5;
    }
    const bobAmp = moveSpeed > 0.4 ? (isAiming ? 0.005 : 0.018) : 0.004;
    const bobX = Math.cos(this.bobTimer * 0.5) * bobAmp;
    const bobY = Math.abs(Math.sin(this.bobTimer)) * bobAmp;

    this.recoilOffset = THREE.MathUtils.lerp(this.recoilOffset, 0, Math.min(1, dt * 16));

    const targetX = isAiming && this.currentWeaponId !== 'unarmed' ? 0.0 : 0.22;
    const targetY = isAiming && this.currentWeaponId !== 'unarmed' ? -0.155 : -0.21;
    const targetZ = isAiming && this.currentWeaponId !== 'unarmed' ? -0.38 : -0.46;

    this.weaponAnchor.position.x = THREE.MathUtils.lerp(this.weaponAnchor.position.x, targetX + bobX, Math.min(1, dt * 14));
    this.weaponAnchor.position.y = THREE.MathUtils.lerp(this.weaponAnchor.position.y, targetY - bobY, Math.min(1, dt * 14));
    this.weaponAnchor.position.z = THREE.MathUtils.lerp(
      this.weaponAnchor.position.z,
      targetZ + this.recoilOffset,
      Math.min(1, dt * 18)
    );
    this.weaponAnchor.rotation.x = this.recoilOffset * 2.2;

    this.rightArm.position.set(
      this.weaponAnchor.position.x + 0.03,
      this.weaponAnchor.position.y - 0.06,
      this.weaponAnchor.position.z + 0.12
    );

    if (this.currentWeaponId === 'unarmed') {
      this.leftArm.position.set(-0.24 - bobX, -0.24 - bobY, -0.34);
    } else {
      this.leftArm.position.set(
        this.weaponAnchor.position.x - 0.14,
        this.weaponAnchor.position.y - 0.07,
        this.weaponAnchor.position.z - 0.05
      );
    }

    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) {
        this.muzzleFlash.visible = false;
      }
    }
  }
}

export class PlayerController {
  public readonly root = new THREE.Group();
  public position = new THREE.Vector3(168.5, 0.15, 12);
  public velocity = new THREE.Vector3();
  public heading = Math.PI;
  public onGround = true;

  public health = 100;
  public armor = 100;
  public stamina = 100;
  public oxygen = 100;
  public cash = 1250;
  public protagonist: ProtagonistId = 'lucia';

  private luciaAvatar: AnimatedHuman;
  private jasonAvatar: AnimatedHuman;
  private activeAvatar: AnimatedHuman;

  public readonly fpViewModel: FirstPersonViewModel;
  public currentWeaponId: WeaponDef['id'] = 'unarmed';
  public headBobPhase = 0;

  constructor(assets: AssetManager, scene: THREE.Scene) {
    this.luciaAvatar = new AnimatedHuman(assets, 'michelle', 0xffffff, 0xff2e93);
    this.jasonAvatar = new AnimatedHuman(assets, 'soldier', 0x3b4d61, 0xd4a373);
    this.jasonAvatar.root.visible = false;

    this.activeAvatar = this.luciaAvatar;
    this.root.add(this.luciaAvatar.root);
    this.root.add(this.jasonAvatar.root);
    this.root.position.copy(this.position);
    scene.add(this.root);

    this.fpViewModel = new FirstPersonViewModel();
    this.fpViewModel.setProtagonistStyle('lucia');
  }

  public switchProtagonist(): ProtagonistId {
    this.protagonist = this.protagonist === 'lucia' ? 'jason' : 'lucia';
    this.luciaAvatar.root.visible = this.protagonist === 'lucia';
    this.jasonAvatar.root.visible = this.protagonist === 'jason';
    this.activeAvatar = this.protagonist === 'lucia' ? this.luciaAvatar : this.jasonAvatar;
    this.activeAvatar.setHeldWeapon(this.currentWeaponId);
    this.fpViewModel.setProtagonistStyle(this.protagonist);
    return this.protagonist;
  }

  public setWeapon(weaponId: WeaponDef['id']): void {
    this.currentWeaponId = weaponId;
    this.luciaAvatar.setHeldWeapon(weaponId);
    this.jasonAvatar.setHeldWeapon(weaponId);
    this.fpViewModel.setWeapon(weaponId);
  }

  public setBodyVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public getHorizontalSpeed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  public updateOnFoot(
    dt: number,
    moveForward: number,
    moveRight: number,
    sprint: boolean,
    jumpPressed: boolean,
    isAiming: boolean,
    cameraYaw: number,
    waterLevel: number,
    resolveCollision: (x: number, z: number, r: number) => { x: number; z: number },
    getGroundHeight: (x: number, z: number) => number
  ): { submergedDepth: number } {
    const inputLen = Math.hypot(moveForward, moveRight);
    const currentDepth = Math.max(0, waterLevel - this.position.y);
    const inDeepWater = currentDepth >= 0.98;
    const inShallowWater = currentDepth > 0.08 && !inDeepWater;

    const wantsSprint = sprint && inputLen > 0.1 && this.stamina > 5 && !isAiming && !inDeepWater;

    if (wantsSprint) {
      this.stamina = Math.max(0, this.stamina - dt * 22);
    } else {
      this.stamina = Math.min(100, this.stamina + dt * 16);
    }

    let maxSpeed = isAiming ? 3.4 : wantsSprint ? 9.2 : 5.1;
    if (inDeepWater) maxSpeed = 2.0;
    else if (inShallowWater) maxSpeed *= 0.68;

    const fwdX = -Math.sin(cameraYaw);
    const fwdZ = -Math.cos(cameraYaw);
    const rightX = Math.cos(cameraYaw);
    const rightZ = -Math.sin(cameraYaw);

    let wishX = fwdX * moveForward + rightX * moveRight;
    let wishZ = fwdZ * moveForward + rightZ * moveRight;
    const wishMag = Math.hypot(wishX, wishZ);
    if (wishMag > 0.001) {
      wishX /= wishMag;
      wishZ /= wishMag;
    }

    const analogScale = Math.min(1, inputLen);
    const targetVX = wishX * maxSpeed * analogScale;
    const targetVZ = wishZ * maxSpeed * analogScale;
    const accel = inDeepWater ? 3.2 : this.onGround ? 14 : 4;
    this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetVX, Math.min(1, dt * accel));
    this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetVZ, Math.min(1, dt * accel));

    if (jumpPressed && this.onGround && !inDeepWater) {
      this.velocity.y = 8.4;
      this.onGround = false;
    }

    if (inDeepWater) {
      // Struggling / slowly sinking in deep ocean water!
      const targetSinkY = waterLevel - 1.38 + Math.sin(performance.now() * 0.008) * 0.12;
      this.velocity.y = THREE.MathUtils.lerp(this.velocity.y, (targetSinkY - this.position.y) * 2.2, Math.min(1, dt * 4));
    } else {
      this.velocity.y -= 22.0 * dt;
    }

    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    this.position.y += this.velocity.y * dt;

    const col = resolveCollision(this.position.x, this.position.z, 0.48);
    this.position.x = col.x;
    this.position.z = col.z;

    const groundY = getGroundHeight(this.position.x, this.position.z);
    if (this.position.y <= groundY) {
      this.position.y = groundY;
      this.velocity.y = 0;
      this.onGround = true;
    }

    const hSpeed = this.getHorizontalSpeed();
    if (isAiming) {
      const aimHeading = Math.atan2(fwdX, fwdZ);
      this.heading = lerpAngle(this.heading, aimHeading, Math.min(1, dt * 16));
    } else if (wishMag > 0.1) {
      const moveHeading = Math.atan2(wishX, wishZ);
      this.heading = lerpAngle(this.heading, moveHeading, Math.min(1, dt * 12));
    }

    this.root.position.copy(this.position);
    this.root.rotation.y = this.heading;

    if (inDeepWater) {
      this.activeAvatar.setMotionState('run'); // Flailing arms/legs while drowning
    } else if (hSpeed > 6.2) {
      this.activeAvatar.setMotionState('run');
      this.headBobPhase += dt * 13;
    } else if (hSpeed > 0.45) {
      this.activeAvatar.setMotionState('walk');
      this.headBobPhase += dt * 8.5;
    } else {
      this.activeAvatar.setMotionState('idle');
    }

    this.activeAvatar.update(dt);
    this.fpViewModel.update(dt, hSpeed, isAiming);

    return { submergedDepth: Math.max(0, waterLevel - this.position.y) };
  }
}

export function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}
