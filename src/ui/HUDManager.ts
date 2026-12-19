import * as THREE from 'three';
import { CityBuilder, ROAD_COORDS, VICE_CUSTOMS_POS } from '../world/CityBuilder';
import { TrafficAndPedestrianAI } from '../ai/TrafficAndPedestrianAI';
import { MISSION_CATALOG, MissionSystem } from '../systems/MissionSystem';
import { Vehicle } from '../entities/Vehicle';
import {
  CameraViewMode,
  MissionId,
  MobileSteerMode,
  PlayMode,
  ProtagonistId,
  QualityPreset,
  TimeOfDayPreset,
  TouchModeSetting,
  WeaponDef
} from '../types';

export interface HUDCallbacks {
  onStartGame: () => void;
  onResumeGame: () => void;
  onPauseGame: () => void;
  onOpenMissions: () => void;
  onToggleCamera: () => void;
  onToggleProtagonist: () => void;
  onCycleTimeOfDay: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onSelectMission: (id: MissionId) => void;
  onCancelMission: () => void;
  onPingViceCustoms: () => void;
  onInteract: () => void;
  onSelectWeaponSlot: (slot: number) => void;
  onCycleRadio: () => void;
  onCycleQuality: () => void;
  onToggleBloom: () => void;
  onCycleTouchMode: () => void;
  onToggleSteerMode: () => void;
  onSensitivityChange: (val: number) => void;
}

const MISSION_TAGS: Record<MissionId, string[]> = {
  ocean_heist: ['2-STAR CHASE', 'SUPERCAR'],
  neon_race: ['6 CHECKPOINTS', 'TIME TRIAL'],
  vip_repo: ['MOVING TARGET', 'HIJACK']
};

export class HUDManager {
  private callbacks: HUDCallbacks;

  private loadingScreen = document.getElementById('loading-screen')!;
  private loadingFill = document.getElementById('loading-bar-fill')!;
  private loadingStatus = document.getElementById('loading-status')!;
  private loadingPct = document.getElementById('loading-pct')!;
  private startBtn = document.getElementById('start-btn') as HTMLButtonElement;

  private hudRoot = document.getElementById('hud')!;
  private wantedFlash = document.getElementById('wanted-flash-overlay')!;
  private underwaterOverlay = document.getElementById('underwater-overlay')!;
  private damageFlash = document.getElementById('damage-flash-overlay')!;
  private wastedOverlay = document.getElementById('wasted-overlay')!;
  private wastedReason = document.getElementById('wasted-reason')!;

  private wantedStarsEl = document.getElementById('wanted-stars')!;
  private evasionStatusEl = document.getElementById('evasion-status')!;
  private evasionLabelEl = document.getElementById('evasion-label')!;
  private evasionBarFill = document.getElementById('evasion-bar-fill')!;
  private cashDisplay = document.getElementById('cash-display')!;
  private cashDeltaEl = document.getElementById('cash-delta')!;
  private fpsBadge = document.getElementById('fps-badge')!;

  // Top-left bar controls
  private pauseOpenBtn = document.getElementById('pause-open-btn')!;
  private phoneOpenBtn = document.getElementById('phone-open-btn')!;
  private phoneActiveDot = document.getElementById('phone-active-dot')!;
  private camToggleBtn = document.getElementById('cam-toggle-btn')!;
  private camModeLabel = document.getElementById('cam-mode-label')!;
  private protagToggleBtn = document.getElementById('protag-toggle-btn')!;
  private protagDot = document.getElementById('protag-dot')!;
  private protagLabel = document.getElementById('protag-label')!;
  private todToggleBtn = document.getElementById('tod-toggle-btn')!;
  private todLabel = document.getElementById('tod-label')!;
  private muteToggleBtn = document.getElementById('mute-toggle-btn')!;
  private muteIconOn = document.getElementById('mute-icon-on')!;
  private muteIconOff = document.getElementById('mute-icon-off')!;
  private fullscreenToggleBtn = document.getElementById('fullscreen-toggle-btn')!;

  // Weapon & reticle
  private weaponCard = document.getElementById('weapon-card')!;
  private weaponNameEl = document.getElementById('weapon-name')!;
  private weaponAmmoEl = document.getElementById('weapon-ammo')!;
  private weaponSlots = Array.from(document.querySelectorAll('.wslot'));

  private crosshairEl = document.getElementById('crosshair')!;
  private hitmarkerEl = document.getElementById('hitmarker')!;
  private interactionPromptEl = document.getElementById('interaction-prompt')!;
  private interactionKeyBadge = document.getElementById('interaction-key-badge')!;
  private interactionTextEl = document.getElementById('interaction-text')!;

  // Minimap & vitals
  private minimapFrame = document.getElementById('minimap-frame')!;
  private minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
  private minimapNorth = document.getElementById('minimap-north')!;
  private radarZoomLabel = document.getElementById('radar-zoom-label')!;
  private districtLabel = document.getElementById('district-label')!;
  private healthFill = document.getElementById('health-fill')!;
  private armorFill = document.getElementById('armor-fill')!;
  private staminaFill = document.getElementById('stamina-fill')!;
  private oxygenBarWrap = document.getElementById('oxygen-bar-wrap')!;
  private oxygenFill = document.getElementById('oxygen-fill')!;

  // Vehicle HUD
  private vehicleHud = document.getElementById('vehicle-hud')!;
  private radioBadge = document.getElementById('radio-badge')!;
  private radioEq = document.getElementById('radio-eq')!;
  private radioStationName = document.getElementById('radio-station-name')!;
  private speedValue = document.getElementById('speed-value')!;
  private gearValue = document.getElementById('gear-value')!;
  private rpmBarFill = document.getElementById('rpm-bar-fill')!;
  private vehNameLabel = document.getElementById('veh-name-label')!;
  private vehHpFill = document.getElementById('veh-hp-fill')!;
  private nitroFill = document.getElementById('nitro-fill')!;

  // Mission banner & toasts
  private missionBanner = document.getElementById('mission-banner')!;
  private missionTitleEl = document.getElementById('mission-title')!;
  private missionDistanceEl = document.getElementById('mission-distance')!;
  private missionTimerEl = document.getElementById('mission-timer')!;
  private missionObjectiveEl = document.getElementById('mission-objective')!;
  private toastFeed = document.getElementById('toast-feed')!;

  // Desktop controls strip
  private controlsBar = document.getElementById('controls-bar')!;
  private controlsCollapseBtn = document.getElementById('controls-collapse-btn')!;
  private controlsExpandBtn = document.getElementById('controls-expand-btn')!;

  // Modals
  private pauseModal = document.getElementById('pause-modal')!;
  private missionModal = document.getElementById('mission-modal')!;
  private phoneTodPill = document.getElementById('phone-tod-pill')!;
  private phoneCashPill = document.getElementById('phone-cash-pill')!;
  private missionList = document.getElementById('mission-list')!;
  private cancelMissionBtn = document.getElementById('cancel-mission-btn')!;

  // Pause Settings tiles
  private pauseCamTile = document.getElementById('pause-cam-btn')!;
  private pauseProtagTile = document.getElementById('pause-protag-btn')!;
  private pauseTodTile = document.getElementById('pause-tod-btn')!;
  private pauseQualityTile = document.getElementById('pause-quality-btn')!;
  private pauseBloomTile = document.getElementById('pause-bloom-btn')!;
  private pauseMuteTile = document.getElementById('pause-mute-btn')!;
  private pauseRadioTile = document.getElementById('pause-radio-btn')!;
  private pauseTouchModeTile = document.getElementById('pause-touch-mode-btn')!;
  private pauseSteerModeTile = document.getElementById('pause-steer-mode-btn')!;
  private sensSlider = document.getElementById('sens-slider') as HTMLInputElement;
  private sensValueLabel = document.getElementById('sens-value-label')!;

  // Canvas & runtime UI state
  private minimapCtx: CanvasRenderingContext2D;
  private readonly mapLogicalSize = 210;
  private mapDpr = Math.min(window.devicePixelRatio || 1, 2);
  private radarZoom: 'street' | 'island' = 'street';
  private customsPingTimer = 0;

  private hitmarkerTimer = 0;
  private damageFlashTimer = 0;
  private minimapAccum = 0;
  private lastCash = 1250;
  private lastHealth = 100;
  private lastVehHealth = 100;
  private lastVehId: number | null = null;
  private cashDeltaTimer: number | null = null;

  constructor(callbacks: HUDCallbacks) {
    this.callbacks = callbacks;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;
    this.setupHiDpiMinimap();
    this.bindEvents();
    this.renderMissionCards(new THREE.Vector3(168.5, 0, 12), null);
  }

  private setupHiDpiMinimap(): void {
    this.mapDpr = Math.min(window.devicePixelRatio || 1, 2);
    this.minimapCanvas.width = Math.round(this.mapLogicalSize * this.mapDpr);
    this.minimapCanvas.height = Math.round(this.mapLogicalSize * this.mapDpr);
  }

  private setTileValue(tile: HTMLElement, value: string): void {
    const valEl = tile.querySelector('.setting-v');
    if (valEl) valEl.textContent = value;
  }

  private bindEvents(): void {
    this.startBtn.addEventListener('click', () => this.callbacks.onStartGame());

    // Top-left bar
    this.pauseOpenBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onPauseGame();
    });
    this.phoneOpenBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onOpenMissions();
    });
    this.camToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onToggleCamera();
    });
    this.protagToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onToggleProtagonist();
    });
    this.todToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onCycleTimeOfDay();
    });
    this.muteToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onToggleMute();
    });
    this.fullscreenToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onToggleFullscreen();
    });

    // Clickable / tappable weapon slots 1..4
    for (const slotBtn of this.weaponSlots) {
      slotBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const slot = Number(slotBtn.getAttribute('data-slot'));
        if (slot >= 1 && slot <= 4) {
          this.callbacks.onSelectWeaponSlot(slot);
        }
      });
    }

    // Tappable interaction prompt & radio badge
    this.interactionPromptEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onInteract();
    });
    this.radioBadge.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onCycleRadio();
    });

    // Tap/click minimap to toggle Street vs Island Overview zoom
    this.minimapFrame.addEventListener('click', (e) => {
      e.stopPropagation();
      this.radarZoom = this.radarZoom === 'street' ? 'island' : 'street';
      this.radarZoomLabel.textContent = this.radarZoom === 'street' ? '1X' : 'MAP';
      this.showToast(
        this.radarZoom === 'island' ? 'Radar: FULL LEONIDA ISLAND VIEW' : 'Radar: STREET LEVEL ZOOM',
        'cyan'
      );
    });

    // Desktop keybinds strip collapse/expand
    this.controlsCollapseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.controlsBar.classList.add('hidden');
      this.controlsExpandBtn.classList.remove('hidden');
    });
    this.controlsExpandBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.controlsExpandBtn.classList.add('hidden');
      this.controlsBar.classList.remove('hidden');
    });

    // Pause Modal Controls & Settings
    document.getElementById('resume-btn')!.addEventListener('click', () => this.callbacks.onResumeGame());
    document.getElementById('close-pause-btn')!.addEventListener('click', () => this.callbacks.onResumeGame());
    document.getElementById('pause-missions-btn')!.addEventListener('click', () => {
      this.setPauseVisible(false);
      this.callbacks.onOpenMissions();
    });
    document.getElementById('pause-fullscreen-btn')!.addEventListener('click', () => {
      this.callbacks.onToggleFullscreen();
    });

    this.pauseCamTile.addEventListener('click', () => this.callbacks.onToggleCamera());
    this.pauseProtagTile.addEventListener('click', () => this.callbacks.onToggleProtagonist());
    this.pauseTodTile.addEventListener('click', () => this.callbacks.onCycleTimeOfDay());
    this.pauseQualityTile.addEventListener('click', () => this.callbacks.onCycleQuality());
    this.pauseBloomTile.addEventListener('click', () => this.callbacks.onToggleBloom());
    this.pauseMuteTile.addEventListener('click', () => this.callbacks.onToggleMute());
    this.pauseRadioTile.addEventListener('click', () => this.callbacks.onCycleRadio());
    this.pauseTouchModeTile.addEventListener('click', () => this.callbacks.onCycleTouchMode());
    this.pauseSteerModeTile.addEventListener('click', () => this.callbacks.onToggleSteerMode());

    this.sensSlider.addEventListener('input', () => {
      const val = Number(this.sensSlider.value);
      this.sensValueLabel.textContent = `${val.toFixed(1)}x`;
      this.callbacks.onSensitivityChange(val);
    });

    // iFruit Phone Modal
    document.getElementById('close-mission-btn')!.addEventListener('click', () => {
      this.setMissionModalVisible(false);
      this.callbacks.onResumeGame();
    });
    document.getElementById('ping-customs-btn')!.addEventListener('click', () => {
      this.customsPingTimer = 25;
      this.setMissionModalVisible(false);
      this.callbacks.onPingViceCustoms();
      this.callbacks.onResumeGame();
    });
    this.cancelMissionBtn.addEventListener('click', () => {
      this.callbacks.onCancelMission();
      this.setMissionModalVisible(false);
      this.callbacks.onResumeGame();
    });
  }

  private renderMissionCards(playerPos: THREE.Vector3, activeId: MissionId | null): void {
    this.missionList.innerHTML = '';
    for (const def of MISSION_CATALOG) {
      const isRunning = activeId === def.id;
      const dist = Math.round(playerPos.distanceTo(def.beaconPos));
      const tags = MISSION_TAGS[def.id] || [];
      const mins = Math.floor(def.timeLimit / 60);
      const secs = def.timeLimit % 60;
      const timeStr = `${mins}:${String(secs).padStart(2, '0')}`;

      const card = document.createElement('div');
      card.className = `mission-card${isRunning ? ' active-contract' : ''}`;
      card.innerHTML = `
        <div class="mission-card-top">
          <span class="mission-card-title">${def.title}</span>
          <span class="mission-card-reward">+$${def.reward.toLocaleString()}</span>
        </div>
        <div class="mission-card-desc">${def.description}</div>
        <div class="mission-card-meta">
          <div class="mission-tags">
            ${isRunning ? '<span class="mission-tag active-pill">ACTIVE</span>' : ''}
            <span class="mission-tag dist">${dist}M AWAY</span>
            <span class="mission-tag">${timeStr}</span>
            ${tags.map((t) => `<span class="mission-tag">${t}</span>`).join('')}
          </div>
          <span class="mission-launch-cta">${isRunning ? 'RESTART &rarr;' : 'LAUNCH &rarr;'}</span>
        </div>
      `;
      card.addEventListener('click', () => {
        this.callbacks.onSelectMission(def.id);
        this.setMissionModalVisible(false);
        this.callbacks.onResumeGame();
      });
      this.missionList.appendChild(card);
    }
  }

  public setLoadingProgress(pct: number, text: string): void {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    this.loadingFill.style.width = `${clamped}%`;
    this.loadingPct.textContent = `${clamped}%`;
    this.loadingStatus.textContent = text;
    if (clamped >= 100) {
      this.startBtn.disabled = false;
      this.startBtn.textContent = 'ENTER VICE LEONIDA';
    }
  }

  public hideLoadingScreen(): void {
    this.loadingScreen.classList.add('hidden');
    this.hudRoot.classList.remove('hidden');
  }

  public setPauseVisible(visible: boolean): void {
    this.pauseModal.classList.toggle('hidden', !visible);
  }

  public isPauseVisible(): boolean {
    return !this.pauseModal.classList.contains('hidden');
  }

  public setMissionModalVisible(
    visible: boolean,
    hasActiveMission = false,
    playerPos?: THREE.Vector3,
    activeId: MissionId | null = null,
    cash?: number
  ): void {
    this.missionModal.classList.toggle('hidden', !visible);
    this.cancelMissionBtn.classList.toggle('hidden', !hasActiveMission);
    if (visible) {
      if (playerPos) {
        this.renderMissionCards(playerPos, activeId);
      }
      if (cash !== undefined) {
        this.phoneCashPill.textContent = `$${cash.toLocaleString()}`;
      }
    }
  }

  public isMissionModalVisible(): boolean {
    return !this.missionModal.classList.contains('hidden');
  }

  public setMuteLabel(muted: boolean): void {
    this.setTileValue(this.pauseMuteTile, muted ? 'MUTED' : 'ON');
    this.muteToggleBtn.classList.toggle('muted-state', muted);
    this.muteIconOn.classList.toggle('hidden', muted);
    this.muteIconOff.classList.toggle('hidden', !muted);
  }

  public setQualityLabel(preset: QualityPreset): void {
    const map: Record<QualityPreset, string> = {
      turbo: 'TURBO (1.0x)',
      high: 'HIGH (ADAPTIVE)',
      ultra: 'ULTRA (1.5x)'
    };
    this.setTileValue(this.pauseQualityTile, map[preset]);
  }

  public setBloomLabel(enabled: boolean): void {
    this.setTileValue(this.pauseBloomTile, enabled ? 'ON' : 'OFF');
  }

  public setTouchModeLabel(mode: TouchModeSetting): void {
    this.setTileValue(this.pauseTouchModeTile, mode.toUpperCase());
  }

  public setSteerModeLabel(mode: MobileSteerMode): void {
    this.setTileValue(this.pauseSteerModeTile, mode === 'buttons' ? 'BUTTONS' : 'JOYSTICK');
  }

  public setFps(fps: number, drawCalls: number): void {
    this.fpsBadge.textContent = `${fps} FPS · ${drawCalls} DC`;
  }

  public setUnderwaterState(active: boolean, oxygen: number): void {
    this.underwaterOverlay.classList.toggle('active', active);
    this.oxygenBarWrap.classList.toggle('hidden', !active && oxygen >= 99);
    this.oxygenFill.style.width = `${Math.max(0, Math.min(100, oxygen))}%`;
  }

  public setWastedVisible(visible: boolean, reason = 'YOU DROWNED IN LEONIDA WATERS'): void {
    this.wastedOverlay.classList.toggle('hidden', !visible);
    if (visible) this.wastedReason.textContent = reason;
  }

  public setCameraLabel(mode: CameraViewMode, playMode: PlayMode): void {
    const isFP = mode === 'first_person';
    this.camModeLabel.textContent = isFP
      ? playMode === 'driving'
        ? '1ST COCKPIT'
        : '1ST POV'
      : '3RD POV';
    this.camToggleBtn.classList.toggle('pov-active', isFP);
    this.setTileValue(this.pauseCamTile, isFP ? '1ST PERSON' : '3RD PERSON');
  }

  public setProtagonistLabel(protag: ProtagonistId): void {
    const upper = protag.toUpperCase();
    this.protagLabel.textContent = upper;
    this.protagDot.classList.toggle('lucia', protag === 'lucia');
    this.protagDot.classList.toggle('jason', protag === 'jason');
    this.setTileValue(this.pauseProtagTile, upper);
  }

  public setTimeOfDayLabel(preset: TimeOfDayPreset): void {
    const upper = preset.toUpperCase();
    this.todLabel.textContent = upper;
    this.phoneTodPill.textContent = upper;
    this.setTileValue(this.pauseTodTile, upper);
  }

  public setRadioLabel(label: string): void {
    this.radioStationName.textContent = label;
    const isOff = label.toUpperCase().includes('OFF');
    this.radioEq.classList.toggle('off', isOff);
    this.setTileValue(this.pauseRadioTile, label.split(' // ')[0]);
  }

  public setWeaponUI(weapon: WeaponDef): void {
    this.weaponNameEl.textContent = weapon.name;
    this.weaponAmmoEl.textContent = weapon.id === 'unarmed' ? '∞' : `${weapon.ammo}`;
    this.weaponSlots.forEach((el) => {
      const slot = Number(el.getAttribute('data-slot'));
      el.classList.toggle('active', slot === weapon.slot);
    });
  }

  public showToast(msg: string, style: 'cyan' | 'pink' | 'gold' | 'danger' = 'cyan'): void {
    // Keep at most 3 visible toasts so notifications never obstruct center view
    while (this.toastFeed.children.length >= 3) {
      this.toastFeed.firstElementChild?.remove();
    }
    const el = document.createElement('div');
    el.className = `toast-item ${style}`;
    el.textContent = msg;
    this.toastFeed.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3400);
  }

  public triggerHitmarker(): void {
    this.hitmarkerTimer = 0.14;
    this.hitmarkerEl.classList.remove('hidden');
  }

  public triggerDamageFlash(): void {
    this.damageFlashTimer = 0.24;
    this.damageFlash.classList.add('active');
  }

  public setInteractionPrompt(visible: boolean, text = '', isHijack = false, isTouchUI = false): void {
    this.interactionPromptEl.classList.toggle('hidden', !visible);
    if (visible) {
      this.interactionTextEl.textContent = text;
      this.interactionKeyBadge.textContent = isTouchUI ? 'TAP' : 'F';
      this.interactionPromptEl.classList.toggle('hijack', isHijack);
    }
  }

  private triggerCashDelta(diff: number): void {
    this.cashDeltaEl.textContent = diff > 0 ? `+$${diff.toLocaleString()}` : `-$${Math.abs(diff).toLocaleString()}`;
    this.cashDeltaEl.classList.toggle('negative', diff < 0);
    this.cashDeltaEl.classList.remove('hidden');
    // Restart animation cleanly
    void this.cashDeltaEl.offsetWidth;
    this.cashDisplay.classList.add('pop');
    setTimeout(() => this.cashDisplay.classList.remove('pop'), 180);

    if (this.cashDeltaTimer !== null) {
      window.clearTimeout(this.cashDeltaTimer);
    }
    this.cashDeltaTimer = window.setTimeout(() => {
      this.cashDeltaEl.classList.add('hidden');
      this.cashDeltaTimer = null;
    }, 1350);
  }

  public update(
    dt: number,
    playMode: PlayMode,
    playerPos: THREE.Vector3,
    cameraYaw: number,
    health: number,
    armor: number,
    stamina: number,
    cash: number,
    wantedLevel: number,
    isEvading: boolean,
    evasionProgress: number,
    activeVehicle: Vehicle | null,
    weapon: WeaponDef,
    isAiming: boolean,
    city: CityBuilder,
    ai: TrafficAndPedestrianAI,
    missions: MissionSystem
  ): void {
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) this.hitmarkerEl.classList.add('hidden');
    }

    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer -= dt;
      if (this.damageFlashTimer <= 0) this.damageFlash.classList.remove('active');
    }

    if (this.customsPingTimer > 0) {
      this.customsPingTimer = Math.max(0, this.customsPingTimer - dt);
    }

    // Detect cash delta
    if (cash !== this.lastCash) {
      this.triggerCashDelta(cash - this.lastCash);
      this.lastCash = cash;
    }

    // Detect health or active vehicle damage for red edge vignette feedback
    if (health < this.lastHealth - 1.5) {
      this.triggerDamageFlash();
    }
    this.lastHealth = health;

    if (activeVehicle) {
      if (this.lastVehId === activeVehicle.id && activeVehicle.health < this.lastVehHealth - 2) {
        this.triggerDamageFlash();
      }
      this.lastVehId = activeVehicle.id;
      this.lastVehHealth = activeVehicle.health;
    } else {
      this.lastVehId = null;
    }

    this.cashDisplay.textContent = `$${cash.toLocaleString()}`;
    this.healthFill.style.width = `${Math.max(0, Math.min(100, health))}%`;
    this.armorFill.style.width = `${Math.max(0, Math.min(100, armor))}%`;
    this.staminaFill.style.width = `${Math.max(0, Math.min(100, stamina))}%`;
    this.districtLabel.textContent = city.getDistrictName(playerPos.x, playerPos.z);

    // Wanted Stars & VCPD Evasion bar
    const starEls = this.wantedStarsEl.querySelectorAll('.star');
    starEls.forEach((s, idx) => s.classList.toggle('active', idx < wantedLevel));
    this.wantedStarsEl.classList.toggle('flashing', wantedLevel > 0 && !isEvading);
    this.wantedFlash.classList.toggle('active', wantedLevel > 0 && !isEvading);

    if (wantedLevel > 0) {
      this.evasionStatusEl.classList.remove('hidden');
      this.evasionStatusEl.classList.toggle('evading', isEvading);
      this.evasionLabelEl.textContent = isEvading ? 'EVADING VCPD' : 'VCPD PURSUIT';
      this.evasionBarFill.style.width = `${Math.round(Math.max(0, Math.min(1, evasionProgress)) * 100)}%`;
    } else {
      this.evasionStatusEl.classList.add('hidden');
    }

    // Crosshair & Weapon Card (hide weapon card while driving for a clean dashboard)
    const showCrosshair = playMode === 'on_foot' && (weapon.id !== 'unarmed' || isAiming);
    this.crosshairEl.classList.toggle('hidden', !showCrosshair);
    this.crosshairEl.classList.toggle('aiming', isAiming);
    this.weaponCard.classList.toggle('hidden', playMode === 'driving');
    this.weaponAmmoEl.textContent = weapon.id === 'unarmed' ? '∞' : `${weapon.ammo}`;

    if (playMode === 'driving' && activeVehicle) {
      this.vehicleHud.classList.remove('hidden');
      const mph = Math.round(Math.abs(activeVehicle.speed) * 2.237);
      this.speedValue.textContent = String(mph);
      this.gearValue.textContent = activeVehicle.gear;
      this.rpmBarFill.style.width = `${Math.round(activeVehicle.rpm * 100)}%`;
      this.vehNameLabel.textContent = activeVehicle.stats.name;
      this.vehHpFill.style.width = `${Math.round(activeVehicle.health)}%`;
      this.nitroFill.style.width = `${Math.round(activeVehicle.nitro)}%`;
    } else {
      this.vehicleHud.classList.add('hidden');
    }

    // Mission banner & live GPS distance
    this.phoneActiveDot.classList.toggle('hidden', !missions.active);
    if (missions.active) {
      this.missionBanner.classList.remove('hidden');
      this.missionTitleEl.textContent = missions.active.def.title;
      const secs = Math.max(0, Math.ceil(missions.active.timeRemaining));
      const m = Math.floor(secs / 60);
      const s = secs % 60;
      this.missionTimerEl.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      this.missionTimerEl.classList.toggle('urgent', secs <= 15);
      const distMeters = Math.round(playerPos.distanceTo(missions.active.targetPos));
      this.missionDistanceEl.textContent = `${distMeters}M`;
      this.missionObjectiveEl.textContent = missions.active.objectiveText;
    } else {
      this.missionBanner.classList.add('hidden');
    }

    // Throttle 2D canvas minimap redraw to 30Hz (saves CPU while staying visually buttery smooth)
    this.minimapAccum += dt;
    if (this.minimapAccum >= 0.033) {
      this.minimapAccum = 0;
      this.drawMinimap(playerPos, cameraYaw, city, ai, missions);
    }
  }

  private drawMinimap(
    playerPos: THREE.Vector3,
    cameraYaw: number,
    city: CityBuilder,
    ai: TrafficAndPedestrianAI,
    missions: MissionSystem
  ): void {
    const ctx = this.minimapCtx;
    const w = this.mapLogicalSize;
    const h = this.mapLogicalSize;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const scale = this.radarZoom === 'street' ? 0.46 : 0.21;

    ctx.setTransform(this.mapDpr, 0, 0, this.mapDpr, 0, 0);

    // 360° Ocean Water background surrounding the entire island
    ctx.fillStyle = '#083657';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(cameraYaw);

    const toMapX = (wx: number) => (wx - playerPos.x) * scale;
    const toMapY = (wz: number) => (wz - playerPos.z) * scale;

    // Sandy Island Ring (all 4 coasts)
    ctx.fillStyle = '#c8aa74';
    ctx.beginPath();
    ctx.roundRect(toMapX(-316), toMapY(-316), 542 * scale, 542 * scale, 48 * scale);
    ctx.fill();

    // Urban Island Core
    ctx.fillStyle = '#182133';
    ctx.beginPath();
    ctx.roundRect(toMapX(-292), toMapY(-292), 494 * scale, 494 * scale, 32 * scale);
    ctx.fill();

    // Building footprints
    for (const b of city.buildingFootprints) {
      const mx = toMapX(b.x);
      const my = toMapY(b.z);
      if (Math.abs(mx) > w || Math.abs(my) > h) continue;
      ctx.fillStyle = b.color;
      ctx.fillRect(mx - (b.w * scale) * 0.5, my - (b.d * scale) * 0.5, b.w * scale, b.d * scale);
    }

    // Road Grid
    ctx.fillStyle = '#32394a';
    const minC = ROAD_COORDS[0] - 9;
    const span = (ROAD_COORDS[ROAD_COORDS.length - 1] - ROAD_COORDS[0] + 18) * scale;
    for (const rx of ROAD_COORDS) {
      ctx.fillRect(toMapX(rx - 9), toMapY(minC), 18 * scale, span);
    }
    for (const rz of ROAD_COORDS) {
      ctx.fillRect(toMapX(minC), toMapY(rz - 9), span, 18 * scale);
    }

    // Vice Customs Pay 'n' Spray
    const vcx = toMapX(VICE_CUSTOMS_POS.x);
    const vcy = toMapY(VICE_CUSTOMS_POS.z);
    ctx.fillStyle = '#00f0ff';
    ctx.fillRect(vcx - 4, vcy - 4, 8, 8);

    // Optional GPS Ping route to Vice Customs
    if (this.customsPingTimer > 0 && !missions.active) {
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(vcx, vcy);
      ctx.stroke();
      ctx.setLineDash([]);

      const dist = Math.hypot(vcx, vcy);
      const maxR = cx - 12;
      const px = dist > maxR ? (vcx / dist) * maxR : vcx;
      const py = dist > maxR ? (vcy / dist) * maxR : vcy;
      const pulse = 5 + Math.sin(performance.now() * 0.01) * 2.5;
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, pulse, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Missions & GPS
    if (missions.active) {
      const tx = toMapX(missions.active.targetPos.x);
      const ty = toMapY(missions.active.targetPos.z);
      ctx.strokeStyle = '#ff2e93';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);

      const dist = Math.hypot(tx, ty);
      const maxR = cx - 10;
      const drawX = dist > maxR ? (tx / dist) * maxR : tx;
      const drawY = dist > maxR ? (ty / dist) * maxR : ty;
      ctx.fillStyle = '#ffd447';
      ctx.beginPath();
      ctx.arc(drawX, drawY, 6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      for (const m of MISSION_CATALOG) {
        ctx.fillStyle = '#ff2e93';
        ctx.beginPath();
        ctx.arc(toMapX(m.beaconPos.x), toMapY(m.beaconPos.z), 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Vehicles
    const flashBlue = Math.floor(performance.now() / 220) % 2 === 0;
    for (const v of ai.vehicles) {
      if (v.driverType === 'player') continue;
      const vx = toMapX(v.position.x);
      const vy = toMapY(v.position.z);
      if (vx * vx + vy * vy > (cx + 12) * (cx + 12)) continue;
      if (v.isPolicePursuer) {
        ctx.fillStyle = flashBlue ? '#38a8ff' : '#ff2947';
        ctx.beginPath();
        ctx.arc(vx, vy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (v.missionTag) {
        ctx.fillStyle = '#ffd447';
        ctx.beginPath();
        ctx.arc(vx, vy, 4.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (v.stats.isBoat) {
        ctx.save();
        ctx.translate(vx, vy);
        ctx.rotate(-v.heading + Math.PI);
        ctx.fillStyle = v.driverType === 'npc' ? '#7ef4ff' : '#00f0ff';
        ctx.strokeStyle = '#042a40';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, -5.2);
        ctx.lineTo(3.4, 4.2);
        ctx.lineTo(-3.4, 4.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.fillStyle = v.driverType === 'npc' ? 'rgba(255,255,255,0.85)' : 'rgba(0,240,255,0.65)';
        ctx.fillRect(vx - 2.2, vy - 2.2, 4.4, 4.4);
      }
    }

    ctx.restore();

    // Player Arrow
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ff2e93';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 4);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Orbit the crisp North compass indicator along the radar rim
    const frameW = this.minimapFrame.clientWidth || 92;
    const rimR = frameW * 0.5 - 9;
    const nx = Math.sin(cameraYaw) * rimR;
    const ny = -Math.cos(cameraYaw) * rimR;
    this.minimapNorth.style.transform = `translate3d(${nx.toFixed(1)}px, ${ny.toFixed(1)}px, 0)`;
  }
}
