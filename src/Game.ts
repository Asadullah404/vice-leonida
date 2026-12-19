import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { AssetManager } from './assets/AssetManager';
import { AudioManager } from './audio/AudioManager';
import { CityBuilder, WATER_LEVEL } from './world/CityBuilder';
import { PlayerController } from './entities/CharacterController';
import { Vehicle } from './entities/Vehicle';
import { TrafficAndPedestrianAI } from './ai/TrafficAndPedestrianAI';
import { CameraController } from './systems/CameraController';
import { CombatAndWantedSystem } from './systems/CombatAndWantedSystem';
import { MissionSystem } from './systems/MissionSystem';
import { HUDManager } from './ui/HUDManager';
import { TouchControls } from './ui/TouchControls';
import { ParticleKind, PlayMode, QualityPreset, TimeOfDayPreset } from './types';

interface PooledParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  kind: ParticleKind;
  active: boolean;
}

export class Game {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomEnabled = false; // Fast direct MSAA rendering by default; [B] toggles Bloom Post-FX!
  private qualityPreset: QualityPreset = 'high';
  private isCoarsePointer = false;
  private currentPixelRatio = 1.25;
  private lowFpsWindows = 0;
  private highFpsWindows = 0;

  private assets: AssetManager;
  private audio: AudioManager;
  private city: CityBuilder;
  private player!: PlayerController;
  private ai!: TrafficAndPedestrianAI;
  private cameraCtrl: CameraController;
  private combat: CombatAndWantedSystem;
  private missions!: MissionSystem;
  private hud: HUDManager;
  private touchControls!: TouchControls;

  private playMode: PlayMode = 'on_foot';
  private activeVehicle: Vehicle | null = null;
  private started = false;
  private paused = false;

  // Drowning / WASTED state
  private isWasted = false;
  private wastedTimer = 0;
  private waterSplashTimer = 0;

  // Input states
  private keys = new Set<string>();
  private jumpQueued = false;
  private mouseDownLeft = false;
  private mouseDownRight = false;
  private fireSemiLocked = false;
  private isDraggingCamera = false;

  // Fixed ring-buffer particle pool (zero runtime allocations/disposals!)
  private particlePool: PooledParticle[] = [];
  private poolCursor = 0;
  private smokeGeo = new THREE.SphereGeometry(0.28, 5, 5);
  private sparkGeo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
  private skidGeo = new THREE.PlaneGeometry(0.32, 0.72);
  private splashGeo = new THREE.SphereGeometry(0.24, 5, 5);

  private matSmoke = new THREE.MeshBasicMaterial({ color: 0xd8dce6, transparent: true, opacity: 0.42 });
  private matSpark = new THREE.MeshBasicMaterial({ color: 0xffd166 });
  private matSkid = new THREE.MeshBasicMaterial({ color: 0x111116, transparent: true, opacity: 0.45, depthWrite: false });
  private matSplash = new THREE.MeshBasicMaterial({ color: 0xdff8ff, transparent: true, opacity: 0.65 });

  // Live FPS tracker & zero-allocation per-frame scratch math
  private fpsFrames = 0;
  private fpsAccum = 0;
  private clock = new THREE.Clock();
  private tmpCamDir = new THREE.Vector3();
  private frustum = new THREE.Frustum();
  private projScreenMatrix = new THREE.Matrix4();
  private introSunTarget = new THREE.Vector3(140, 0, 0);
  private splashPosScratch = new THREE.Vector3();
  private playerHeadlightSpot: THREE.SpotLight;
  private headlightPosScratch = new THREE.Vector3();
  private headlightTargetScratch = new THREE.Vector3();
  private headlightFwdScratch = new THREE.Vector3();

  constructor(container: HTMLElement) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    // Default 1.25x DPR cap (1.15x on coarse-pointer phones) + Adaptive FPS Governor keeps screens sharp & locked at high FPS!
    this.isCoarsePointer = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    this.bloomEnabled = !this.isCoarsePointer;
    this.currentPixelRatio = Math.min(window.devicePixelRatio || 1, this.isCoarsePointer ? 1.15 : 1.25);
    this.renderer.setPixelRatio(this.currentPixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x382440, 0.0013);

    this.camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.15, 1800);
    this.scene.add(this.camera);

    // Pre-allocated real 3D Xenon Headlight SpotLight for the player's active vehicle (zero runtime shader recompile!)
    this.playerHeadlightSpot = new THREE.SpotLight(0xeef6ff, 0, 54, 0.56, 0.72, 0.65);
    this.playerHeadlightSpot.castShadow = false;
    this.scene.add(this.playerHeadlightSpot);
    this.scene.add(this.playerHeadlightSpot.target);

    // Physically-calibrated HDR Bloom composer (toggled with [B] or Pause Menu)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(window.innerWidth * 0.5), Math.floor(window.innerHeight * 0.5)),
      0.22,
      0.32,
      0.88
    );
    this.composer.addPass(bloomPass);
    this.composer.addPass(new OutputPass());

    this.assets = new AssetManager(this.renderer);
    this.audio = new AudioManager();
    this.city = new CityBuilder();
    this.cameraCtrl = new CameraController(this.camera);
    this.combat = new CombatAndWantedSystem(this.scene, this.audio);

    this.initParticlePool();

    this.hud = new HUDManager({
      onStartGame: () => this.startGame(),
      onResumeGame: () => this.resumeGame(),
      onPauseGame: () => this.pauseGame(),
      onOpenMissions: () => this.openMissionsModal(),
      onToggleCamera: () => this.toggleCameraMode(),
      onToggleProtagonist: () => this.toggleProtagonist(),
      onCycleTimeOfDay: () => this.cycleTimeOfDay(),
      onToggleMute: () => {
        const muted = this.audio.toggleMute();
        this.hud.setMuteLabel(muted);
        this.hud.showToast(muted ? 'Audio Muted' : 'Audio Unmuted', 'cyan');
      },
      onToggleFullscreen: () => this.toggleFullscreen(),
      onSelectMission: (id) => {
        this.missions.startMission(id, this.ai, this.combat, (m, s) => this.hud.showToast(m, s));
      },
      onCancelMission: () => {
        this.missions.cancelMission((m, s) => this.hud.showToast(m, s));
      },
      onPingViceCustoms: () => {
        this.audio.playChime('switch');
        this.hud.showToast('GPS Route Set: Vice Customs Pay \'n\' Spray (Cyan Blip)', 'cyan');
      },
      onInteract: () => {
        if (this.started && !this.paused && !this.isWasted) {
          this.handleInteractKey();
        }
      },
      onSelectWeaponSlot: (slot) => {
        if (!this.started || this.paused || this.isWasted) return;
        const w = this.combat.selectWeaponBySlot(slot);
        this.player.setWeapon(w.id);
        this.hud.setWeaponUI(w);
      },
      onCycleRadio: () => {
        const st = this.audio.cycleRadioStation();
        this.hud.setRadioLabel(st.label);
        this.hud.showToast(`RADIO: ${st.label}`, 'pink');
      },
      onCycleQuality: () => this.cycleQualityPreset(),
      onToggleBloom: () => this.toggleBloomFx(),
      onCycleTouchMode: () => {
        const mode = this.touchControls.cycleModeSetting();
        this.hud.setTouchModeLabel(mode);
        this.hud.showToast(`Touch Controls: ${mode.toUpperCase()}`, 'cyan');
      },
      onToggleSteerMode: () => {
        const steerMode = this.touchControls.toggleSteerMode();
        this.hud.setSteerModeLabel(steerMode);
        this.hud.showToast(
          steerMode === 'buttons' ? 'Phone Steering: TOUCH BUTTONS (◀ ▶)' : 'Phone Steering: ANALOG JOYSTICK',
          'cyan'
        );
      },
      onSensitivityChange: (val) => {
        this.cameraCtrl.lookSensitivity = val;
      }
    });

    this.touchControls = new TouchControls({
      onCameraLook: (dx, dy) => {
        if (!this.started || this.paused || this.isWasted) return;
        this.cameraCtrl.onMouseMove(dx, dy, this.playMode);
      },
      onJump: () => {
        if (!this.started || this.paused || this.isWasted) return;
        this.jumpQueued = true;
      },
      onInteract: () => {
        if (!this.started || this.paused || this.isWasted) return;
        this.handleInteractKey();
      },
      onHornOrSiren: () => {
        if (!this.started || this.paused || this.isWasted) return;
        this.handleHornOrSiren();
      },
      onCycleWeapon: () => {
        if (!this.started || this.paused || this.isWasted || this.playMode !== 'on_foot') return;
        const w = this.combat.cycleWeapon(1);
        this.player.setWeapon(w.id);
        this.hud.setWeaponUI(w);
      },
      onUserTouchDetected: () => {
        this.audio.unlock();
      }
    });

    this.hud.setQualityLabel(this.qualityPreset);
    this.hud.setBloomLabel(this.bloomEnabled);
    this.hud.setTouchModeLabel(this.touchControls.modeSetting);
    this.hud.setSteerModeLabel(this.touchControls.steerMode);
    this.hud.setMuteLabel(this.audio.muted);

    this.bindEvents();
  }

  private initParticlePool(): void {
    const count = 90;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.smokeGeo, this.matSmoke);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particlePool.push({
        mesh,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        kind: 'smoke',
        active: false
      });
    }
  }

  public async init(): Promise<void> {
    await this.assets.loadAll((pct, label) => {
      this.hud.setLoadingProgress(pct, label);
    });

    this.city.build(this.scene, this.assets);
    this.applyAtmosphereEnvironment(this.city.timeOfDay);

    this.player = new PlayerController(this.assets, this.scene);
    this.camera.add(this.player.fpViewModel.root);

    this.ai = new TrafficAndPedestrianAI(this.scene, this.assets, this.city, this.audio);
    this.ai.initCityPopulation();

    this.missions = new MissionSystem(this.scene, this.audio);

    this.cameraCtrl.applyVisibility(this.player, null, 'on_foot');
    this.hud.setCameraLabel(this.cameraCtrl.viewMode, this.playMode);
    this.hud.setProtagonistLabel(this.player.protagonist);
    this.hud.setTimeOfDayLabel(this.city.timeOfDay);
    this.hud.setWeaponUI(this.combat.getCurrentWeapon());
    this.hud.setRadioLabel(this.audio.getCurrentStation().label);

    // Pre-compile all WebGL shaders during load to eliminate first-turn compilation stutters!
    this.camera.position.set(175, 28, 10);
    this.camera.lookAt(130, 8, -10);
    this.camera.updateMatrixWorld();
    this.renderer.compile(this.scene, this.camera);

    this.animate();
  }

  private startGame(): void {
    this.audio.unlock();
    this.started = true;
    this.paused = false;
    this.hud.hideLoadingScreen();
    this.requestPointerLockSafe();
    this.hud.showToast(
      this.touchControls.isActive
        ? 'Welcome to LEONIDA ISLAND! Use the thumb stick & swipe to look, tap HIJACK by the Pink Spyder, or tap 3RD/1ST POV!'
        : 'Welcome to LEONIDA ISLAND! Jump into the Pink Open-Top Spyder ([F]) to see seated driving, or press [V] for 1st-Person POV!',
      'pink'
    );
  }

  private resumeGame(): void {
    this.paused = false;
    this.hud.setPauseVisible(false);
    this.hud.setMissionModalVisible(false);
    this.requestPointerLockSafe();
  }

  private pauseGame(): void {
    if (!this.started) return;
    this.paused = true;
    this.clearAllInputs();
    if (document.pointerLockElement) document.exitPointerLock();
    this.hud.setMissionModalVisible(false);
    this.hud.setPauseVisible(true);
  }

  private openMissionsModal(): void {
    if (!this.started || this.isWasted) return;
    this.paused = true;
    this.clearAllInputs();
    if (document.pointerLockElement) document.exitPointerLock();
    this.hud.setPauseVisible(false);
    this.hud.setMissionModalVisible(
      true,
      Boolean(this.missions.active),
      this.player.position,
      this.missions.active ? this.missions.active.def.id : null,
      this.player.cash
    );
  }

  private clearAllInputs(): void {
    this.keys.clear();
    this.jumpQueued = false;
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.isDraggingCamera = false;
    this.touchControls.resetAll();
  }

  private requestPointerLockSafe(): void {
    if (this.touchControls.isActive) return;
    try {
      const canvas = this.renderer.domElement;
      if (canvas.requestPointerLock && document.pointerLockElement !== canvas) {
        canvas.requestPointerLock();
      }
    } catch {
      // Ignore in restricted environments
    }
  }

  private toggleFullscreen(): void {
    const doc = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => Promise<void> };
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
    const currentFs = doc.fullscreenElement || doc.webkitFullscreenElement;
    if (currentFs) {
      const exitFn = doc.exitFullscreen || doc.webkitExitFullscreen;
      if (exitFn) {
        void Promise.resolve(exitFn.call(doc)).catch(() => {});
      }
      return;
    }
    const reqFn = el.requestFullscreen || el.webkitRequestFullscreen;
    if (reqFn) {
      void Promise.resolve(reqFn.call(el))
        .then(() => {
          this.hud.showToast('Fullscreen Mode Active', 'cyan');
        })
        .catch(() => {
          this.hud.showToast('Tip: Add to Home Screen for full-screen mobile play!', 'gold');
        });
    } else {
      this.hud.showToast('Tip: Use Safari "Add to Home Screen" for full-screen iOS play!', 'gold');
    }
  }

  private toggleBloomFx(): void {
    this.bloomEnabled = !this.bloomEnabled;
    this.hud.setBloomLabel(this.bloomEnabled);
    this.hud.showToast(
      this.bloomEnabled ? 'Bloom Post-FX: ON' : 'Bloom Post-FX: OFF (Max FPS MSAA Mode)',
      'cyan'
    );
  }

  private handleHornOrSiren(): void {
    if (this.playMode !== 'driving' || !this.activeVehicle) return;
    const isEmergency =
      this.activeVehicle.stats.archetype === 'police' ||
      this.activeVehicle.stats.archetype === 'police_interceptor' ||
      this.activeVehicle.stats.archetype === 'ambulance' ||
      this.activeVehicle.stats.archetype === 'firetruck';
    if (isEmergency) {
      this.activeVehicle.sirenEnabled = !this.activeVehicle.sirenEnabled;
      this.hud.showToast(
        this.activeVehicle.sirenEnabled ? 'EMERGENCY SIREN ACTIVATED' : 'EMERGENCY SIREN OFF',
        'cyan'
      );
    } else {
      this.audio.playHorn();
    }
  }

  private toggleCameraMode(): void {
    const mode = this.cameraCtrl.toggleViewMode(this.player, this.activeVehicle, this.playMode);
    this.hud.setCameraLabel(mode, this.playMode);
    this.audio.playChime('switch');
    this.hud.showToast(
      mode === 'first_person'
        ? this.playMode === 'driving'
          ? 'Camera: 1ST-PERSON COCKPIT POV'
          : 'Camera: 1ST-PERSON POV'
        : 'Camera: 3RD-PERSON VIEW',
      'cyan'
    );
  }

  private toggleProtagonist(): void {
    const p = this.player.switchProtagonist();
    if (this.activeVehicle) {
      this.activeVehicle.removePlayerDriver();
      this.activeVehicle.setPlayerSeated(this.assets, p, this.cameraCtrl.viewMode);
    }
    this.hud.setProtagonistLabel(p);
    this.audio.playChime('switch');
    this.hud.showToast(`Switched protagonist to ${p.toUpperCase()}`, 'pink');
  }

  private applyAtmosphereEnvironment(preset: TimeOfDayPreset): void {
    const env = this.assets.getEnvMap(preset);
    if (env) {
      this.scene.environment = env;
    }
    this.assets.applyHeadlightTimeOfDay(preset);
    if (preset === 'night') {
      this.scene.environmentIntensity = 0.85;
      this.renderer.toneMappingExposure = 1.16;
      this.scene.fog = new THREE.FogExp2(0x080c1a, 0.0014);
    } else if (preset === 'noon') {
      this.scene.environmentIntensity = 1.15;
      this.renderer.toneMappingExposure = 1.02;
      this.scene.fog = new THREE.FogExp2(0x9ad0ee, 0.00088);
    } else {
      this.scene.environmentIntensity = 1.2;
      this.renderer.toneMappingExposure = 1.08;
      this.scene.fog = new THREE.FogExp2(0x382440, 0.0013);
    }
  }

  private cycleTimeOfDay(): void {
    const next = this.city.cycleTimeOfDay();
    this.applyAtmosphereEnvironment(next);
    this.hud.setTimeOfDayLabel(next);
    this.audio.playChime('switch');
    this.hud.showToast(`Atmosphere: ${next.toUpperCase()}`, 'gold');
  }

  private cycleQualityPreset(): void {
    const order: ('high' | 'turbo' | 'ultra')[] = ['high', 'turbo', 'ultra'];
    const next = order[(order.indexOf(this.qualityPreset) + 1) % order.length];
    this.qualityPreset = next;
    this.lowFpsWindows = 0;
    this.highFpsWindows = 0;

    const dpr = window.devicePixelRatio || 1;
    if (next === 'turbo') {
      this.currentPixelRatio = 1.0;
      this.bloomEnabled = false;
      this.hud.showToast('Graphics: TURBO (1.0x Max FPS Mode)', 'cyan');
    } else if (next === 'ultra') {
      this.currentPixelRatio = Math.min(dpr, 1.5);
      this.bloomEnabled = true;
      this.hud.showToast('Graphics: ULTRA (1.5x + Bloom Post-FX)', 'pink');
    } else {
      this.currentPixelRatio = Math.min(dpr, this.isCoarsePointer ? 1.15 : 1.25);
      this.bloomEnabled = false;
      this.hud.showToast('Graphics: HIGH (Adaptive MSAA)', 'gold');
    }
    this.hud.setQualityLabel(next);
    this.hud.setBloomLabel(this.bloomEnabled);
    this.renderer.setPixelRatio(this.currentPixelRatio);
    this.composer.setPixelRatio(this.currentPixelRatio);
    this.audio.playChime('switch');
  }

  private handleInteractKey(): void {
    if (this.isWasted) return;
    if (this.playMode === 'driving' && this.activeVehicle) {
      this.exitCurrentVehicle();
      return;
    }

    const nearestCar = this.ai.findNearestEnterableVehicle(this.player.position, 4.9);
    if (nearestCar) {
      this.enterOrHijackVehicle(nearestCar);
      return;
    }

    const beacon = this.missions.findNearbyBeacon(this.player.position);
    if (beacon) {
      this.missions.startMission(beacon.id, this.ai, this.combat, (m, s) => this.hud.showToast(m, s));
    }
  }

  private enterOrHijackVehicle(vehicle: Vehicle): void {
    const wasNpc = vehicle.driverType === 'npc';
    const wasCop =
      vehicle.isPolicePursuer ||
      vehicle.stats.archetype === 'police' ||
      vehicle.stats.archetype === 'police_interceptor';

    if (wasNpc) {
      this.ai.ejectNpcDriverForHijack(vehicle, this.player.position);
      this.audio.playChime('hijack');
      const lines = [
        `"Hey! Get out of my ${vehicle.stats.name}!!"`,
        '"My ride!! Somebody call VCPD!"',
        '"Whoa, take it — don\'t shoot!!"'
      ];
      this.hud.showToast(lines[vehicle.id % lines.length], 'pink');
      this.ai.triggerPanicAround(vehicle.position, 28);
      if (wasCop || Math.random() < 0.72) {
        this.combat.addWantedStars(wasCop ? 2 : 1, (m, s) => this.hud.showToast(m, s));
      }
    } else {
      this.audio.playChime('switch');
      this.hud.showToast(`Entered ${vehicle.stats.name}`, 'cyan');
    }

    vehicle.isPolicePursuer = false;
    vehicle.setPlayerSeated(this.assets, this.player.protagonist, this.cameraCtrl.viewMode);

    this.activeVehicle = vehicle;
    this.playMode = 'driving';
    this.audio.setInVehicle(true);
    this.cameraCtrl.snapToVehicle(vehicle);
    this.cameraCtrl.applyVisibility(this.player, vehicle, 'driving');
    this.hud.setCameraLabel(this.cameraCtrl.viewMode, 'driving');
  }

  private exitCurrentVehicle(): void {
    if (!this.activeVehicle) return;
    const car = this.activeVehicle;
    const left = car.getLeftVector();
    const fwd = car.getForwardVector();

    const candidates = car.stats.isBoat
      ? [
          car.position.clone().addScaledVector(left, car.stats.width * 0.5 + 2.4),
          car.position.clone().addScaledVector(left, -(car.stats.width * 0.5 + 2.4)),
          car.position.clone().addScaledVector(left, car.stats.width * 0.5 + 4.2),
          car.position.clone().addScaledVector(left, -(car.stats.width * 0.5 + 4.2)),
          car.position.clone().addScaledVector(fwd, car.stats.length * 0.5 + 2.2),
          car.position.clone().addScaledVector(fwd, -(car.stats.length * 0.5 + 2.2))
        ]
      : [
          car.position.clone().addScaledVector(left, car.stats.width * 0.5 + 1.15),
          car.position.clone().addScaledVector(left, -(car.stats.width * 0.5 + 1.15)),
          car.position.clone().addScaledVector(fwd, -(car.stats.length * 0.5 + 1.4))
        ];

    let exitPos = candidates[0];
    if (car.stats.isBoat) {
      // Prefer stepping directly onto a dry Marina Pier deck or dry sandy beach when docked!
      const pierSpot = candidates.find((c) => this.city.isOnPier(c.x, c.z));
      const landSpot = candidates.find((c) => this.city.isDryLand(c.x, c.z));
      if (pierSpot) {
        exitPos = pierSpot;
      } else if (landSpot) {
        exitPos = landSpot;
      }
    } else {
      for (const c of candidates) {
        const check = this.city.resolveCircleCollision(c.x, c.z, 0.55);
        if (!check.collided) {
          exitPos = c;
          break;
        }
      }
    }

    car.removePlayerDriver();
    this.activeVehicle = null;
    this.playMode = 'on_foot';
    this.audio.setInVehicle(false);

    const exitGroundY = this.city.getGroundAndRampHeight(exitPos.x, exitPos.z).height;
    const spawnY = car.stats.isBoat ? Math.max(car.position.y + 0.25, exitGroundY) : car.position.y;
    this.player.position.set(exitPos.x, spawnY, exitPos.z);
    this.player.heading = car.heading;
    this.player.velocity.set(fwd.x * car.speed * 0.35, 0, fwd.z * car.speed * 0.35);
    this.cameraCtrl.yaw = car.heading + Math.PI;
    this.cameraCtrl.pitch = -0.1;

    this.cameraCtrl.applyVisibility(this.player, null, 'on_foot');
    this.hud.setCameraLabel(this.cameraCtrl.viewMode, 'on_foot');
    this.audio.playChime('switch');
  }

  private triggerDrownedWasted(reason: string): void {
    if (this.isWasted) return;
    this.isWasted = true;
    this.clearAllInputs();
    this.wastedTimer = 2.6;
    this.player.health = 0;
    this.player.oxygen = 0;
    this.audio.playChime('wanted');
    this.hud.setWastedVisible(true, reason);
    this.hud.setUnderwaterState(true, 0);

    if (this.missions.active) {
      this.missions.cancelMission((m, s) => this.hud.showToast(m, s));
    }
    this.combat.clearWanted();

    if (this.playMode === 'driving' && this.activeVehicle) {
      this.activeVehicle.removePlayerDriver();
      this.activeVehicle = null;
      this.playMode = 'on_foot';
      this.audio.setInVehicle(false);
    }
  }

  private respawnAtHospital(): void {
    this.isWasted = false;
    this.wastedTimer = 0;
    const fee = Math.min(this.player.cash, 100);
    this.player.cash -= fee;
    this.player.health = 100;
    this.player.armor = 100;
    this.player.oxygen = 100;
    this.player.velocity.set(0, 0, 0);
    this.player.position.set(168.5, 0.15, 6);
    this.player.heading = Math.PI;
    this.cameraCtrl.yaw = 0;
    this.cameraCtrl.pitch = -0.12;
    this.cameraCtrl.applyVisibility(this.player, null, 'on_foot');
    this.hud.setCameraLabel(this.cameraCtrl.viewMode, 'on_foot');
    this.hud.setWastedVisible(false);
    this.hud.setUnderwaterState(false, 100);
    this.hud.showToast(
      fee > 0
        ? `Discharged from Ocean View Medical (-$${fee}). Stay out of deep water!`
        : 'Discharged from Ocean View Medical. Stay out of deep water!',
      'cyan'
    );
  }

  private spawnParticle = (kind: ParticleKind, pos: THREE.Vector3): void => {
    const p = this.particlePool[this.poolCursor];
    this.poolCursor = (this.poolCursor + 1) % this.particlePool.length;

    p.active = true;
    p.kind = kind;
    p.mesh.visible = true;
    p.mesh.scale.setScalar(1);
    p.mesh.rotation.set(0, 0, 0);
    p.mesh.position.copy(pos);

    if (kind === 'skid') {
      p.mesh.geometry = this.skidGeo;
      p.mesh.material = this.matSkid;
      p.mesh.rotation.x = -Math.PI / 2;
      if (this.activeVehicle) p.mesh.rotation.z = -this.activeVehicle.heading;
      p.mesh.position.y = pos.y + 0.02;
      p.vel.set(0, 0, 0);
      p.maxLife = 3.5;
    } else if (kind === 'smoke') {
      p.mesh.geometry = this.smokeGeo;
      p.mesh.material = this.matSmoke;
      p.vel.set((Math.random() - 0.5) * 1.5, 1.4 + Math.random() * 1.2, (Math.random() - 0.5) * 1.5);
      p.maxLife = 0.75;
    } else if (kind === 'splash') {
      p.mesh.geometry = this.splashGeo;
      p.mesh.material = this.matSplash;
      p.vel.set((Math.random() - 0.5) * 4.5, 2.2 + Math.random() * 3.0, (Math.random() - 0.5) * 4.5);
      p.maxLife = 0.65;
    } else {
      p.mesh.geometry = this.sparkGeo;
      p.mesh.material = this.matSpark;
      p.vel.set((Math.random() - 0.5) * 8.5, 2.4 + Math.random() * 5.0, (Math.random() - 0.5) * 8.5);
      p.maxLife = 0.32;
    }
    p.life = p.maxLife;
  };

  private updateParticles(dt: number): void {
    for (let i = 0; i < this.particlePool.length; i++) {
      const p = this.particlePool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      if (p.kind === 'smoke') {
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.scale.addScalar(dt * 1.7);
      } else if (p.kind === 'spark' || p.kind === 'splash') {
        p.vel.y -= (p.kind === 'splash' ? 11 : 16) * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.scale.setScalar(Math.max(0.2, p.life / p.maxLife));
      }
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
    });

    window.addEventListener('blur', () => {
      this.clearAllInputs();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.clearAllInputs();
      }
    });

    window.addEventListener('keydown', (e) => {
      if (!this.started) return;

      if (e.code === 'Escape') {
        if (this.hud.isMissionModalVisible()) {
          this.hud.setMissionModalVisible(false);
          this.resumeGame();
        } else if (this.paused) {
          this.resumeGame();
        } else {
          this.pauseGame();
        }
        return;
      }

      if (e.code === 'KeyM') {
        if (this.hud.isMissionModalVisible()) {
          this.hud.setMissionModalVisible(false);
          this.resumeGame();
        } else {
          this.openMissionsModal();
        }
        return;
      }

      if (this.paused || this.isWasted) return;

      if (e.code === 'Tab') {
        e.preventDefault();
        this.toggleProtagonist();
        return;
      }
      if (e.code === 'KeyV') {
        this.toggleCameraMode();
        return;
      }
      if (e.code === 'KeyF' || e.code === 'KeyE') {
        this.handleInteractKey();
        return;
      }
      if (e.code === 'KeyT') {
        this.cycleTimeOfDay();
        return;
      }
      if (e.code === 'KeyB') {
        this.toggleBloomFx();
        return;
      }
      if (e.code === 'KeyG') {
        this.cycleQualityPreset();
        return;
      }
      if (e.code === 'KeyN') {
        const muted = this.audio.toggleMute();
        this.hud.setMuteLabel(muted);
        this.hud.showToast(muted ? 'Audio Muted' : 'Audio Unmuted', 'cyan');
        return;
      }
      if (e.code === 'KeyR' && this.playMode === 'driving') {
        const st = this.audio.cycleRadioStation();
        this.hud.setRadioLabel(st.label);
        this.hud.showToast(`RADIO: ${st.label}`, 'pink');
        return;
      }
      if (e.code === 'KeyH' && this.playMode === 'driving' && this.activeVehicle) {
        this.handleHornOrSiren();
        return;
      }

      if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4') {
        const slot = Number(e.code.replace('Digit', ''));
        const w = this.combat.selectWeaponBySlot(slot);
        this.player.setWeapon(w.id);
        this.hud.setWeaponUI(w);
        return;
      }

      if (e.code === 'Space') this.jumpQueued = true;
      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('wheel', (e) => {
      if (!this.started || this.paused || this.isWasted || this.playMode !== 'on_foot') return;
      const w = this.combat.cycleWeapon(e.deltaY);
      this.player.setWeapon(w.id);
      this.hud.setWeaponUI(w);
    });

    const canvas = this.renderer.domElement;
    canvas.addEventListener('mousedown', (e) => {
      if (!this.started || this.paused || this.isWasted) return;
      // Ignore synthetic mouse events fired right after touch input
      if (performance.now() - this.touchControls.lastTouchTimestamp < 600) return;
      this.audio.unlock();
      if (document.pointerLockElement !== canvas) {
        this.requestPointerLockSafe();
        this.isDraggingCamera = true;
      }
      if (e.button === 0) {
        this.mouseDownLeft = true;
        this.fireSemiLocked = false;
      } else if (e.button === 2) {
        this.mouseDownRight = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      this.isDraggingCamera = false;
      if (e.button === 0) {
        this.mouseDownLeft = false;
        this.fireSemiLocked = false;
      } else if (e.button === 2) {
        this.mouseDownRight = false;
      }
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousemove', (e) => {
      if (!this.started || this.paused || this.isWasted) return;
      if (performance.now() - this.touchControls.lastTouchTimestamp < 600) return;
      if (document.pointerLockElement === canvas || this.isDraggingCamera) {
        this.cameraCtrl.onMouseMove(e.movementX, e.movementY, this.playMode);
      }
    });
  }

  private renderFrame(): void {
    if (this.bloomEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private animate = (): void => {
    requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());

    // Live FPS, Draw Call Counter & Adaptive FPS Governor (in HIGH mode)
    this.fpsFrames++;
    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.5) {
      const fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.hud.setFps(fps, this.renderer.info.render.calls);
      this.fpsFrames = 0;
      this.fpsAccum = 0;

      if (this.started && !this.paused && this.qualityPreset === 'high') {
        const maxHighDpr = Math.min(window.devicePixelRatio || 1, this.isCoarsePointer ? 1.15 : 1.25);
        if (fps < 48) {
          this.lowFpsWindows++;
          this.highFpsWindows = 0;
          if (this.lowFpsWindows >= 3 && this.currentPixelRatio > 1.0) {
            this.currentPixelRatio = Math.max(1.0, Number((this.currentPixelRatio - 0.125).toFixed(3)));
            this.renderer.setPixelRatio(this.currentPixelRatio);
            this.lowFpsWindows = 0;
          }
        } else if (fps >= 57) {
          this.highFpsWindows++;
          this.lowFpsWindows = 0;
          if (this.highFpsWindows >= 8 && this.currentPixelRatio < maxHighDpr) {
            this.currentPixelRatio = Math.min(maxHighDpr, Number((this.currentPixelRatio + 0.125).toFixed(3)));
            this.renderer.setPixelRatio(this.currentPixelRatio);
            this.highFpsWindows = 0;
          }
        } else {
          this.lowFpsWindows = 0;
          this.highFpsWindows = 0;
        }
      }
    }

    const activePosForEnv = !this.started
      ? this.introSunTarget
      : this.playMode === 'driving' && this.activeVehicle
        ? this.activeVehicle.position
        : this.player.position;
    this.city.updateEnvironment(dt, activePosForEnv);
    this.city.updateTrafficLights(dt);

    if (!this.started) {
      const t = performance.now() * 0.00018;
      this.camera.position.set(175 + Math.cos(t) * 65, 28 + Math.sin(t * 2) * 5, 10 + Math.sin(t) * 65);
      this.camera.lookAt(130, 8, -10);
      this.city.updateSunTarget(this.introSunTarget);
      this.renderFrame();
      return;
    }

    if (this.paused) {
      this.renderFrame();
      return;
    }

    // Handle WASTED / Drowned dramatic slow-mo recovery timer
    if (this.isWasted) {
      this.wastedTimer -= dt;
      this.camera.position.y += dt * 1.4;
      this.camera.lookAt(this.player.position);
      this.updateParticles(dt);
      this.renderFrame();
      if (this.wastedTimer <= 0) {
        this.respawnAtHospital();
      }
      return;
    }

    const activePos =
      this.playMode === 'driving' && this.activeVehicle ? this.activeVehicle.position : this.player.position;
    this.city.updateSunTarget(activePos);

    const touch = this.touchControls.getState();
    const curWeapon = this.combat.getCurrentWeapon();
    const isAiming = this.mouseDownRight || (touch.aiming && curWeapon.id !== 'unarmed');

    let throttleInput = 0;
    let nitroActive = false;
    let inDeepWater = false;
    let hasInteractTarget = false;
    let interactIsHijack = false;

    if (this.playMode === 'on_foot') {
      const kbFwd =
        (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
        (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
      const kbRight =
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
      const moveFwd = Math.abs(touch.moveFwd) > 0.01 ? touch.moveFwd : kbFwd;
      const moveRight = Math.abs(touch.moveRight) > 0.01 ? touch.moveRight : kbRight;
      const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || touch.sprint;

      const { submergedDepth } = this.player.updateOnFoot(
        dt,
        moveFwd,
        moveRight,
        sprint,
        this.jumpQueued,
        isAiming,
        this.cameraCtrl.yaw,
        WATER_LEVEL,
        (x, z, r) => this.city.resolveCircleCollision(x, z, r),
        (x, z) => this.city.getGroundAndRampHeight(x, z).height
      );
      this.jumpQueued = false;

      // Water Splashes & Drowning Mechanic!
      if (submergedDepth > 0.12) {
        this.waterSplashTimer += dt;
        if (this.waterSplashTimer > 0.16 && (submergedDepth >= 0.95 || this.player.getHorizontalSpeed() > 0.6)) {
          this.waterSplashTimer = 0;
          this.splashPosScratch.set(this.player.position.x, WATER_LEVEL + 0.08, this.player.position.z);
          this.spawnParticle('splash', this.splashPosScratch);
        }
      }

      if (submergedDepth >= 0.98) {
        inDeepWater = true;
        this.player.oxygen = Math.max(0, this.player.oxygen - dt * 44);
        if (this.player.oxygen <= 0 || submergedDepth > 2.8) {
          this.triggerDrownedWasted('YOU DROWNED IN LEONIDA WATERS');
          return;
        }
      } else {
        this.player.oxygen = Math.min(100, this.player.oxygen + dt * 35);
      }

      const wantFire =
        (this.mouseDownLeft && (curWeapon.automatic || !this.fireSemiLocked)) || touch.firing;
      if (wantFire && !inDeepWater) {
        const ray = this.cameraCtrl.getAimWorldRay();
        const fired = this.combat.tryFire(
          ray.origin,
          ray.direction,
          this.city,
          this.ai,
          () => this.hud.triggerHitmarker(),
          (amt, msg) => {
            this.player.cash += amt;
            this.audio.playChime('cash');
            this.hud.showToast(msg, 'gold');
          },
          (m, s) => this.hud.showToast(m, s),
          this.spawnParticle
        );
        if (fired) {
          this.player.fpViewModel.triggerRecoil();
          if (this.mouseDownLeft && !curWeapon.automatic) this.fireSemiLocked = true;
        }
      }

      const nearCar = this.ai.findNearestEnterableVehicle(this.player.position, 4.9);
      if (nearCar) {
        hasInteractTarget = true;
        interactIsHijack = nearCar.driverType === 'npc';
        const actionVerb = interactIsHijack ? 'HIJACK' : nearCar.stats.isBoat ? 'BOARD' : 'ENTER';
        const label = `${actionVerb} ${nearCar.stats.name}`;
        this.hud.setInteractionPrompt(true, label, interactIsHijack, this.touchControls.isActive);
      } else {
        const nearBeacon = this.missions.findNearbyBeacon(this.player.position);
        if (nearBeacon) {
          hasInteractTarget = true;
          interactIsHijack = false;
          this.hud.setInteractionPrompt(
            true,
            `START CONTRACT: ${nearBeacon.title}`,
            false,
            this.touchControls.isActive
          );
        } else {
          this.hud.setInteractionPrompt(false);
        }
      }
    } else if (this.activeVehicle) {
      this.hud.setInteractionPrompt(false);

      const kbThrottle =
        (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
        (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
      const kbSteer =
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) -
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0);

      throttleInput = Math.abs(touch.throttle) > 0.01 ? touch.throttle : kbThrottle;
      const steerInput = Math.abs(touch.steer) > 0.01 ? touch.steer : kbSteer;
      const handbrake = this.keys.has('Space') || touch.handbrake;
      nitroActive = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || touch.nitro;
      if (touch.nitro && touch.throttle >= 0) {
        throttleInput = Math.max(throttleInput, 1);
      }

      this.activeVehicle.updatePhysics(
        dt,
        { throttle: throttleInput, steer: steerInput, handbrake, nitro: nitroActive },
        this.city,
        (impact) => this.audio.playCrash(Math.min(1, impact / 26)),
        (airSecs) => {
          const bonus = Math.round(airSecs * 250);
          this.player.cash += bonus;
          this.audio.playChime('cash');
          this.hud.showToast(`INSANE STUNT BONUS! AIRTIME ${airSecs.toFixed(1)}s (+$${bonus})`, 'gold');
        },
        () => {
          this.audio.playCrash(0.5);
          this.hud.showToast(
            this.touchControls.isActive
              ? 'VEHICLE FLOODED IN OCEAN! TAP [EXIT] TO BAIL OUT BEFORE DROWNING!'
              : 'VEHICLE FLOODED IN OCEAN! PRESS [F] TO BAIL OUT BEFORE DROWNING!',
            'danger'
          );
        },
        this.spawnParticle
      );

      this.player.position.copy(this.activeVehicle.position);

      // Submerged vehicle drowning check!
      if (this.activeVehicle.submergedDepth >= 0.85) {
        inDeepWater = true;
        this.player.oxygen = Math.max(0, this.player.oxygen - dt * 40);
        if (this.player.oxygen <= 0) {
          this.triggerDrownedWasted('YOU DROWNED INSIDE A SUNKEN VEHICLE');
          return;
        }
      } else {
        this.player.oxygen = Math.min(100, this.player.oxygen + dt * 35);
      }

      if (this.activeVehicle.health <= 0 && !this.activeVehicle.isDestroyed) {
        this.activeVehicle.isDestroyed = true;
        this.audio.playExplosion();
        this.hud.showToast('VEHICLE ENGINE BLOWN — BAILING OUT!', 'danger');
        this.exitCurrentVehicle();
      }
    }

    // Real-time 3D Xenon Headlight SpotLight illuminating road, buildings & waves ahead of player vehicle
    if (this.playMode === 'driving' && this.activeVehicle && !this.activeVehicle.isDestroyed && !this.activeVehicle.isFlooded) {
      const spotPower = this.city.timeOfDay === 'night' ? 11.5 : this.city.timeOfDay === 'sunset' ? 5.2 : 0.0;
      this.playerHeadlightSpot.intensity = spotPower;
      if (spotPower > 0.01) {
        const v = this.activeVehicle;
        v.getForwardVector(this.headlightFwdScratch);
        const lightY = v.stats.isBoat ? v.stats.height * 0.62 : Math.min(0.85, v.stats.height * 0.48);
        this.headlightPosScratch
          .copy(v.position)
          .addScaledVector(this.headlightFwdScratch, v.stats.length * 0.5 + 0.35);
        this.headlightPosScratch.y += lightY;

        this.headlightTargetScratch
          .copy(this.headlightPosScratch)
          .addScaledVector(this.headlightFwdScratch, 24.0);
        this.headlightTargetScratch.y -= 1.25 + Math.sin(v.pitch) * 14.0;

        this.playerHeadlightSpot.position.copy(this.headlightPosScratch);
        this.playerHeadlightSpot.target.position.copy(this.headlightTargetScratch);
        this.playerHeadlightSpot.target.updateMatrixWorld();
      }
    } else {
      this.playerHeadlightSpot.intensity = 0;
    }

    this.touchControls.syncContext(
      this.playMode,
      curWeapon.id !== 'unarmed',
      hasInteractTarget,
      interactIsHijack,
      this.activeVehicle ? this.activeVehicle.nitro : 100,
      Boolean(this.activeVehicle && this.activeVehicle.sirenEnabled)
    );

    this.hud.setUnderwaterState(inDeepWater, this.player.oxygen);

    this.camera.updateMatrixWorld();
    this.projScreenMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreenMatrix);

    this.ai.update(
      dt,
      this.player.position,
      this.activeVehicle,
      this.combat.wantedLevel,
      this.spawnParticle,
      (ped) => {
        this.player.cash += ped.cashDrop;
        this.audio.playCrash(0.4);
        this.combat.addWantedStars(1, (m, s) => this.hud.showToast(m, s));
      },
      this.frustum
    );

    this.combat.update(
      dt,
      this.player.position,
      this.activeVehicle,
      this.player.cash,
      this.ai,
      (cost) => {
        this.player.cash = Math.max(0, this.player.cash - cost);
      },
      (m, s) => this.hud.showToast(m, s)
    );

    this.missions.update(
      dt,
      this.player.position,
      this.activeVehicle,
      this.ai,
      this.combat,
      (reward, title) => {
        this.player.cash += reward;
        this.hud.showToast(`MISSION PASSED: ${title} (+$${reward.toLocaleString()})`, 'gold');
      },
      (m, s) => this.hud.showToast(m, s)
    );

    const lookBack = this.keys.has('KeyC') || touch.lookBack;
    this.cameraCtrl.update(
      dt,
      this.playMode,
      this.player,
      this.activeVehicle,
      isAiming,
      lookBack,
      this.city
    );

    const nearestCopDist = this.ai.getNearestPoliceDistance(this.player.position);
    const playerSirenOn = Boolean(this.activeVehicle && this.activeVehicle.sirenEnabled);
    this.audio.update(
      dt,
      this.playMode === 'driving',
      this.activeVehicle ? this.activeVehicle.rpm : 0,
      Math.abs(throttleInput),
      this.activeVehicle ? this.activeVehicle.lastDriftIntensity : 0,
      nitroActive && Boolean(this.activeVehicle && this.activeVehicle.nitro > 2),
      playerSirenOn,
      this.combat.wantedLevel > 0 ? nearestCopDist : 9999
    );

    this.updateParticles(dt);

    this.camera.getWorldDirection(this.tmpCamDir);
    const radarYaw = Math.atan2(this.tmpCamDir.x, -this.tmpCamDir.z);
    const evasionProgress = this.combat.wantedLevel > 0 && this.combat.isEvading ? this.combat.evasionTimer / 20 : 0;

    this.hud.update(
      dt,
      this.playMode,
      this.player.position,
      radarYaw,
      this.player.health,
      this.player.armor,
      this.player.stamina,
      this.player.cash,
      this.combat.wantedLevel,
      this.combat.isEvading,
      evasionProgress,
      this.activeVehicle,
      curWeapon,
      isAiming,
      this.city,
      this.ai,
      this.missions
    );

    this.renderFrame();
  };
}
