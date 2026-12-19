import { MobileSteerMode, PlayMode, TouchModeSetting } from '../types';

export interface TouchControlCallbacks {
  onCameraLook: (dx: number, dy: number) => void;
  onJump: () => void;
  onInteract: () => void;
  onHornOrSiren: () => void;
  onCycleWeapon: () => void;
  onUserTouchDetected: () => void;
}

export interface TouchInputState {
  moveFwd: number;
  moveRight: number;
  sprint: boolean;
  firing: boolean;
  aiming: boolean;
  throttle: number;
  steer: number;
  handbrake: boolean;
  nitro: boolean;
  lookBack: boolean;
}

export class TouchControls {
  private callbacks: TouchControlCallbacks;

  public modeSetting: TouchModeSetting = 'auto';
  public steerMode: MobileSteerMode = 'buttons';
  public isActive = false;
  public lastTouchTimestamp = -10000;

  private touchSeen = false;
  private currentPlayMode: PlayMode = 'on_foot';

  // Root & Layer DOM elements
  private rootEl = document.getElementById('touch-controls')!;
  private lookZoneEl = document.getElementById('touch-look-zone')!;

  private joyZoneEl = document.getElementById('joystick-zone')!;
  private joyBaseEl = document.getElementById('joystick-base')!;
  private joyKnobEl = document.getElementById('joystick-knob')!;

  private steerPadEl = document.getElementById('touch-steer-pad')!;
  private steerLeftEl = document.getElementById('touch-steer-left')!;
  private steerRightEl = document.getElementById('touch-steer-right')!;

  private onFootActionsEl = document.getElementById('touch-onfoot-actions')!;
  private drivingActionsEl = document.getElementById('touch-driving-actions')!;

  // On-foot buttons
  private fireBtn = document.getElementById('touch-fire-btn')!;
  private fireLabelEl = document.getElementById('touch-fire-label')!;
  private aimBtn = document.getElementById('touch-aim-btn')!;
  private jumpBtn = document.getElementById('touch-jump-btn')!;
  private sprintBtn = document.getElementById('touch-sprint-btn')!;
  private interactBtn = document.getElementById('touch-interact-btn')!;
  private interactLabelEl = document.getElementById('touch-interact-label')!;

  // Driving buttons
  private gasBtn = document.getElementById('touch-gas-btn')!;
  private brakeBtn = document.getElementById('touch-brake-btn')!;
  private driftBtn = document.getElementById('touch-drift-btn')!;
  private nitroBtn = document.getElementById('touch-nitro-btn')!;
  private nitroFillEl = document.getElementById('touch-nitro-fill')!;
  private exitCarBtn = document.getElementById('touch-exit-car-btn')!;
  private hornBtn = document.getElementById('touch-horn-btn')!;
  private lookBackBtn = document.getElementById('touch-lookback-btn')!;

  // Pointer / Multi-touch tracking IDs (using PointerEvents with pointerId gives unified multi-touch + mouse fallback!)
  private joyPointerId: number | null = null;
  private joyCenterX = 0;
  private joyCenterY = 0;
  private joyX = 0;
  private joyY = 0;
  private joyAutoSprint = false;

  private steerPointerId: number | null = null;
  private steerPadValue = 0; // +1 = left, -1 = right

  private lookPointerId: number | null = null;
  private lookLastX = 0;
  private lookLastY = 0;

  private firePointerId: number | null = null;
  private fireLastX = 0;
  private fireLastY = 0;

  // Held button states
  private aimLocked = false;
  private sprintHeld = false;
  private gasHeld = false;
  private brakeHeld = false;
  private driftHeld = false;
  private nitroHeld = false;
  private lookBackHeld = false;

  // Reusable zero-GC state object
  private readonly state: TouchInputState = {
    moveFwd: 0,
    moveRight: 0,
    sprint: false,
    firing: false,
    aiming: false,
    throttle: 0,
    steer: 0,
    handbrake: false,
    nitro: false,
    lookBack: false
  };

  constructor(callbacks: TouchControlCallbacks) {
    this.callbacks = callbacks;
    this.detectInitialMode();
    this.bindEvents();
  }

  private detectInitialMode(): void {
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const narrowTouch = (navigator.maxTouchPoints > 0 || 'ontouchstart' in window) && window.innerWidth <= 1024;
    if (coarse || narrowTouch) {
      this.touchSeen = true;
    }
    this.recomputeActive();
  }

  private recomputeActive(): void {
    const next =
      this.modeSetting === 'on'
        ? true
        : this.modeSetting === 'off'
          ? false
          : this.touchSeen || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

    if (next !== this.isActive) {
      this.isActive = next;
      if (!this.isActive) {
        this.resetAll();
      }
    }
    document.body.classList.toggle('touch-ui', this.isActive);
    this.rootEl.classList.toggle('hidden', !this.isActive);
    this.updateLeftControlVisibility();
  }

  public cycleModeSetting(): TouchModeSetting {
    const order: TouchModeSetting[] = ['auto', 'on', 'off'];
    this.modeSetting = order[(order.indexOf(this.modeSetting) + 1) % order.length];
    this.recomputeActive();
    return this.modeSetting;
  }

  public toggleSteerMode(): MobileSteerMode {
    this.steerMode = this.steerMode === 'buttons' ? 'joystick' : 'buttons';
    this.steerPointerId = null;
    this.steerPadValue = 0;
    this.steerLeftEl.classList.remove('pressed');
    this.steerRightEl.classList.remove('pressed');
    this.updateLeftControlVisibility();
    return this.steerMode;
  }

  private updateLeftControlVisibility(): void {
    const useSteerPad = this.currentPlayMode === 'driving' && this.steerMode === 'buttons';
    this.joyZoneEl.classList.toggle('hidden', useSteerPad);
    this.steerPadEl.classList.toggle('hidden', !useSteerPad);
  }

  private markTouch(e: PointerEvent | TouchEvent): void {
    const isTouch = 'pointerType' in e ? e.pointerType === 'touch' : true;
    if (isTouch) {
      this.lastTouchTimestamp = performance.now();
      if (!this.touchSeen) {
        this.touchSeen = true;
        if (this.modeSetting === 'auto') {
          this.recomputeActive();
        }
        this.callbacks.onUserTouchDetected();
      }
    }
  }

  private haptic(ms = 10): void {
    try {
      if (navigator.vibrate) navigator.vibrate(ms);
    } catch {
      // Ignore on unsupported platforms
    }
  }

  private bindEvents(): void {
    // Detect first touch anywhere on the page to auto-activate touch UI in 'auto' mode
    window.addEventListener(
      'touchstart',
      (e) => {
        this.markTouch(e);
      },
      { passive: true }
    );

    window.addEventListener('resize', () => {
      if (this.modeSetting === 'auto') {
        this.recomputeActive();
      }
    });

    // 1. Free-Look Camera Touch Zone
    this.lookZoneEl.addEventListener('pointerdown', (e) => {
      if (!this.isActive) return;
      if (e.pointerType === 'mouse' && this.modeSetting !== 'on') return;
      this.markTouch(e);
      if (this.lookPointerId !== null) return;
      e.preventDefault();
      this.lookPointerId = e.pointerId;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      try {
        this.lookZoneEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture errors
      }
    });

    this.lookZoneEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointerId) return;
      e.preventDefault();
      const dx = e.clientX - this.lookLastX;
      const dy = e.clientY - this.lookLastY;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      this.callbacks.onCameraLook(dx * 1.65, dy * 1.65);
    });

    const endLook = (e: PointerEvent) => {
      if (e.pointerId === this.lookPointerId) {
        this.lookPointerId = null;
      }
    };
    this.lookZoneEl.addEventListener('pointerup', endLook);
    this.lookZoneEl.addEventListener('pointercancel', endLook);

    // 2. Virtual Analog Joystick (Floating / Anchored within Left Zone)
    this.joyZoneEl.addEventListener('pointerdown', (e) => {
      if (!this.isActive) return;
      this.markTouch(e);
      if (this.joyPointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();

      this.joyPointerId = e.pointerId;
      const zoneRect = this.joyZoneEl.getBoundingClientRect();
      const baseHalf = this.joyBaseEl.offsetWidth * 0.5 || 58;
      const relX = Math.max(baseHalf, Math.min(zoneRect.width - baseHalf, e.clientX - zoneRect.left));
      const relY = Math.max(baseHalf, Math.min(zoneRect.height - baseHalf, e.clientY - zoneRect.top));

      this.joyBaseEl.style.left = `${relX}px`;
      this.joyBaseEl.style.top = `${relY}px`;
      this.joyBaseEl.classList.add('active');

      this.joyCenterX = zoneRect.left + relX;
      this.joyCenterY = zoneRect.top + relY;
      this.updateJoystickVector(e.clientX, e.clientY);

      try {
        this.joyZoneEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    });

    this.joyZoneEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.preventDefault();
      this.updateJoystickVector(e.clientX, e.clientY);
    });

    const endJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.resetJoystick();
    };
    this.joyZoneEl.addEventListener('pointerup', endJoy);
    this.joyZoneEl.addEventListener('pointercancel', endJoy);

    // 3. Driving Slide-Capable Steer Pad (◀ / ▶)
    const updateSteerFromClientX = (clientX: number) => {
      const rect = this.steerPadEl.getBoundingClientRect();
      const midX = rect.left + rect.width * 0.5;
      // +1 = Steer Left (KeyA), -1 = Steer Right (KeyD)
      if (clientX < midX) {
        this.steerPadValue = 1;
        this.steerLeftEl.classList.add('pressed');
        this.steerRightEl.classList.remove('pressed');
      } else {
        this.steerPadValue = -1;
        this.steerRightEl.classList.add('pressed');
        this.steerLeftEl.classList.remove('pressed');
      }
    };

    this.steerPadEl.addEventListener('pointerdown', (e) => {
      if (!this.isActive) return;
      this.markTouch(e);
      if (this.steerPointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      this.steerPointerId = e.pointerId;
      updateSteerFromClientX(e.clientX);
      this.haptic(8);
      try {
        this.steerPadEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    });

    this.steerPadEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.steerPointerId) return;
      e.preventDefault();
      updateSteerFromClientX(e.clientX);
    });

    const endSteer = (e: PointerEvent) => {
      if (e.pointerId !== this.steerPointerId) return;
      this.steerPointerId = null;
      this.steerPadValue = 0;
      this.steerLeftEl.classList.remove('pressed');
      this.steerRightEl.classList.remove('pressed');
    };
    this.steerPadEl.addEventListener('pointerup', endSteer);
    this.steerPadEl.addEventListener('pointercancel', endSteer);

    // 4. On-Foot Primary FIRE Button (with simultaneous drag-to-aim!)
    this.fireBtn.addEventListener('pointerdown', (e) => {
      if (!this.isActive) return;
      this.markTouch(e);
      if (this.firePointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      this.firePointerId = e.pointerId;
      this.fireLastX = e.clientX;
      this.fireLastY = e.clientY;
      this.fireBtn.classList.add('pressed');
      this.haptic(12);
      try {
        this.fireBtn.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    });

    this.fireBtn.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.firePointerId) return;
      e.preventDefault();
      const dx = e.clientX - this.fireLastX;
      const dy = e.clientY - this.fireLastY;
      this.fireLastX = e.clientX;
      this.fireLastY = e.clientY;
      if (Math.abs(dx) > 0.25 || Math.abs(dy) > 0.25) {
        this.callbacks.onCameraLook(dx * 1.35, dy * 1.35);
      }
    });

    const endFire = (e: PointerEvent) => {
      if (e.pointerId !== this.firePointerId) return;
      this.firePointerId = null;
      this.fireBtn.classList.remove('pressed');
    };
    this.fireBtn.addEventListener('pointerup', endFire);
    this.fireBtn.addEventListener('pointercancel', endFire);

    // 5. On-Foot Secondary Buttons
    this.aimBtn.addEventListener('pointerdown', (e) => {
      this.markTouch(e);
      e.preventDefault();
      e.stopPropagation();
      this.aimLocked = !this.aimLocked;
      this.aimBtn.classList.toggle('active', this.aimLocked);
      this.haptic(10);
    });

    this.jumpBtn.addEventListener('pointerdown', (e) => {
      this.markTouch(e);
      e.preventDefault();
      e.stopPropagation();
      this.jumpBtn.classList.add('pressed');
      this.callbacks.onJump();
      this.haptic(10);
    });
    const endJump = () => this.jumpBtn.classList.remove('pressed');
    this.jumpBtn.addEventListener('pointerup', endJump);
    this.jumpBtn.addEventListener('pointercancel', endJump);

    this.bindHoldButton(this.sprintBtn, (held) => {
      this.sprintHeld = held;
    });

    this.interactBtn.addEventListener('pointerdown', (e) => {
      this.markTouch(e);
      e.preventDefault();
      e.stopPropagation();
      this.interactBtn.classList.add('pressed');
      this.callbacks.onInteract();
      this.haptic(15);
    });
    const endInteract = () => this.interactBtn.classList.remove('pressed');
    this.interactBtn.addEventListener('pointerup', endInteract);
    this.interactBtn.addEventListener('pointercancel', endInteract);

    // 6. Driving Pedals & Action Buttons
    this.bindHoldButton(this.gasBtn, (held) => {
      this.gasHeld = held;
    });
    this.bindHoldButton(this.brakeBtn, (held) => {
      this.brakeHeld = held;
    });
    this.bindHoldButton(this.driftBtn, (held) => {
      this.driftHeld = held;
    });
    this.bindHoldButton(this.nitroBtn, (held) => {
      this.nitroHeld = held;
    });
    this.bindHoldButton(this.lookBackBtn, (held) => {
      this.lookBackHeld = held;
    });

    this.exitCarBtn.addEventListener('pointerdown', (e) => {
      this.markTouch(e);
      e.preventDefault();
      e.stopPropagation();
      this.exitCarBtn.classList.add('pressed');
      this.callbacks.onInteract();
      this.haptic(14);
    });
    const endExit = () => this.exitCarBtn.classList.remove('pressed');
    this.exitCarBtn.addEventListener('pointerup', endExit);
    this.exitCarBtn.addEventListener('pointercancel', endExit);

    this.hornBtn.addEventListener('pointerdown', (e) => {
      this.markTouch(e);
      e.preventDefault();
      e.stopPropagation();
      this.hornBtn.classList.add('pressed');
      this.callbacks.onHornOrSiren();
      this.haptic(10);
    });
    const endHorn = () => this.hornBtn.classList.remove('pressed');
    this.hornBtn.addEventListener('pointerup', endHorn);
    this.hornBtn.addEventListener('pointercancel', endHorn);
  }

  private bindHoldButton(el: HTMLElement, onChange: (held: boolean) => void): void {
    let activeId: number | null = null;
    el.addEventListener('pointerdown', (e) => {
      if (!this.isActive) return;
      this.markTouch(e);
      if (activeId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      activeId = e.pointerId;
      el.classList.add('pressed');
      onChange(true);
      this.haptic(8);
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    });

    const release = (e: PointerEvent) => {
      if (e.pointerId !== activeId) return;
      activeId = null;
      el.classList.remove('pressed');
      onChange(false);
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
  }

  private updateJoystickVector(clientX: number, clientY: number): void {
    const maxR = Math.max(28, (this.joyBaseEl.offsetWidth || 90) * 0.38);
    const dx = clientX - this.joyCenterX;
    const dy = clientY - this.joyCenterY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;

    this.joyKnobEl.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;

    const norm = clamped / maxR;
    if (norm < 0.1) {
      this.joyX = 0;
      this.joyY = 0;
      this.joyAutoSprint = false;
      this.joyBaseEl.classList.remove('sprint-zone');
      return;
    }

    const rescaled = (norm - 0.1) / 0.9;
    this.joyX = Math.cos(angle) * rescaled;
    this.joyY = Math.sin(angle) * rescaled;
    this.joyAutoSprint = this.currentPlayMode === 'on_foot' && norm > 0.86;
    this.joyBaseEl.classList.toggle('sprint-zone', this.joyAutoSprint);
  }

  private resetJoystick(): void {
    this.joyPointerId = null;
    this.joyX = 0;
    this.joyY = 0;
    this.joyAutoSprint = false;
    this.joyKnobEl.style.transform = 'translate3d(0px, 0px, 0)';
    this.joyBaseEl.style.left = '50%';
    this.joyBaseEl.style.top = '50%';
    this.joyBaseEl.classList.remove('active', 'sprint-zone');
  }

  public syncContext(
    playMode: PlayMode,
    isArmed: boolean,
    hasInteract: boolean,
    isHijack: boolean,
    nitroPct: number,
    sirenOn: boolean
  ): void {
    if (playMode !== this.currentPlayMode) {
      this.currentPlayMode = playMode;
      this.aimLocked = false;
      this.aimBtn.classList.remove('active');
      this.gasHeld = false;
      this.brakeHeld = false;
      this.driftHeld = false;
      this.nitroHeld = false;
      this.lookBackHeld = false;
      this.firePointerId = null;
      this.fireBtn.classList.remove('pressed');
      this.gasBtn.classList.remove('pressed');
      this.brakeBtn.classList.remove('pressed');
      this.driftBtn.classList.remove('pressed');
      this.nitroBtn.classList.remove('pressed');
      this.lookBackBtn.classList.remove('pressed');
      this.onFootActionsEl.classList.toggle('hidden', playMode !== 'on_foot');
      this.drivingActionsEl.classList.toggle('hidden', playMode !== 'driving');
      this.updateLeftControlVisibility();
    }

    if (!isArmed && this.aimLocked) {
      this.aimLocked = false;
      this.aimBtn.classList.remove('active');
    }

    this.aimBtn.classList.toggle('hidden', !isArmed);
    this.fireLabelEl.textContent = isArmed ? 'FIRE' : 'PUNCH';
    this.fireBtn.classList.toggle('armed', isArmed);

    this.interactBtn.classList.toggle('hidden', !hasInteract);
    this.interactBtn.classList.toggle('hijack', isHijack);
    this.interactLabelEl.textContent = isHijack ? 'HIJACK' : 'ENTER';

    if (playMode === 'driving') {
      const clampedNitro = Math.max(0, Math.min(100, nitroPct));
      this.nitroFillEl.style.height = `${clampedNitro}%`;
      this.hornBtn.classList.toggle('active', sirenOn);
    }
  }

  public getState(): TouchInputState {
    if (!this.isActive) {
      this.state.moveFwd = 0;
      this.state.moveRight = 0;
      this.state.sprint = false;
      this.state.firing = false;
      this.state.aiming = false;
      this.state.throttle = 0;
      this.state.steer = 0;
      this.state.handbrake = false;
      this.state.nitro = false;
      this.state.lookBack = false;
      return this.state;
    }

    this.state.moveRight = this.joyX;
    this.state.moveFwd = -this.joyY;
    this.state.sprint = this.sprintHeld || this.joyAutoSprint;
    this.state.firing = this.firePointerId !== null;
    this.state.aiming = this.aimLocked;

    this.state.throttle = (this.gasHeld ? 1 : 0) - (this.brakeHeld ? 1 : 0);
    // In Game.ts: +1 = Left (KeyA), -1 = Right (KeyD)
    this.state.steer =
      this.steerMode === 'buttons' ? this.steerPadValue : -this.joyX;
    this.state.handbrake = this.driftHeld;
    this.state.nitro = this.nitroHeld;
    this.state.lookBack = this.lookBackHeld;
    return this.state;
  }

  public resetAll(): void {
    this.resetJoystick();
    this.steerPointerId = null;
    this.steerPadValue = 0;
    this.lookPointerId = null;
    this.firePointerId = null;
    this.sprintHeld = false;
    this.gasHeld = false;
    this.brakeHeld = false;
    this.driftHeld = false;
    this.nitroHeld = false;
    this.lookBackHeld = false;

    this.steerLeftEl.classList.remove('pressed');
    this.steerRightEl.classList.remove('pressed');
    this.fireBtn.classList.remove('pressed');
    this.jumpBtn.classList.remove('pressed');
    this.sprintBtn.classList.remove('pressed');
    this.interactBtn.classList.remove('pressed');
    this.gasBtn.classList.remove('pressed');
    this.brakeBtn.classList.remove('pressed');
    this.driftBtn.classList.remove('pressed');
    this.nitroBtn.classList.remove('pressed');
    this.exitCarBtn.classList.remove('pressed');
    this.hornBtn.classList.remove('pressed');
    this.lookBackBtn.classList.remove('pressed');
  }
}
