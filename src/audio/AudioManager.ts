export type RadioStationId = 'flash' | 'caliente' | 'bassline' | 'off';

export interface RadioStationInfo {
  id: RadioStationId;
  label: string;
  bpm: number;
}

export const RADIO_STATIONS: RadioStationInfo[] = [
  { id: 'flash', label: 'FLASH FM 104.7 // SYNTHWAVE', bpm: 118 },
  { id: 'caliente', label: 'CALIENTE 98.3 // LEONIDA LATIN', bpm: 98 },
  { id: 'bassline', label: 'BASSLINE 101.1 // MIAMI 808', bpm: 132 },
  { id: 'off', label: 'RADIO OFF', bpm: 0 }
];

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private radioGain: GainNode | null = null;

  // Continuous engine synth nodes
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Continuous drift screech nodes
  private driftFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;

  // Police siren nodes
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenPhase = 0;

  // Noise buffer reused for gunshots, crashes, drift
  private noiseBuffer: AudioBuffer | null = null;

  // Radio sequencer state
  private stationIndex = 0;
  private radioActive = false;
  private radioStep = 0;
  private radioTimer = 0;

  public muted = false;
  private initialized = false;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.72;
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.85;
      this.sfxGain.connect(this.masterGain);

      this.radioGain = this.ctx.createGain();
      this.radioGain.gain.value = 0.28;
      this.radioGain.connect(this.masterGain);

      // Shared white-noise buffer (2 seconds)
      const sr = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sr * 2, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;

      // Engine continuous oscillator pair
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 280;
      this.engineFilter.Q.value = 3.2;

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 58;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 116;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.sfxGain);

      this.engineOsc1.start();
      this.engineOsc2.start();

      // Drift tire screech
      const driftSrc = this.ctx.createBufferSource();
      driftSrc.buffer = this.noiseBuffer;
      driftSrc.loop = true;
      this.driftFilter = this.ctx.createBiquadFilter();
      this.driftFilter.type = 'bandpass';
      this.driftFilter.frequency.value = 1850;
      this.driftFilter.Q.value = 9.0;
      this.driftGain = this.ctx.createGain();
      this.driftGain.gain.value = 0;

      driftSrc.connect(this.driftFilter);
      this.driftFilter.connect(this.driftGain);
      this.driftGain.connect(this.sfxGain);
      driftSrc.start();

      // Police siren oscillator
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenOsc.type = 'triangle';
      this.sirenOsc.frequency.value = 680;
      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.value = 0;
      this.sirenOsc.connect(this.sirenGain);
      this.sirenGain.connect(this.sfxGain);
      this.sirenOsc.start();

      this.initialized = true;
    } catch {
      // AudioContext unavailable in restricted browser environments
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.72, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  public getCurrentStation(): RadioStationInfo {
    return RADIO_STATIONS[this.stationIndex];
  }

  public cycleRadioStation(): RadioStationInfo {
    this.stationIndex = (this.stationIndex + 1) % RADIO_STATIONS.length;
    this.radioStep = 0;
    this.playChime('switch');
    return RADIO_STATIONS[this.stationIndex];
  }

  public setInVehicle(inCar: boolean): void {
    this.radioActive = inCar;
    if (!inCar && this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
    }
    if (!inCar && this.driftGain && this.ctx) {
      this.driftGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
  }

  public update(
    dt: number,
    inCar: boolean,
    rpmNorm: number,
    throttle: number,
    driftAmount: number,
    nitroActive: boolean,
    sirenActive: boolean,
    nearestPoliceDist: number
  ): void {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // 1. Engine sound
    if (this.engineGain && this.engineOsc1 && this.engineOsc2 && this.engineFilter) {
      if (inCar) {
        const baseFreq = 48 + rpmNorm * 145 + (nitroActive ? 38 : 0);
        this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
        this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.5, now, 0.05);
        this.engineFilter.frequency.setTargetAtTime(220 + rpmNorm * 950 + throttle * 350, now, 0.06);
        const targetVol = 0.06 + throttle * 0.08 + rpmNorm * 0.05 + (nitroActive ? 0.05 : 0);
        this.engineGain.gain.setTargetAtTime(targetVol, now, 0.06);
      } else {
        this.engineGain.gain.setTargetAtTime(0, now, 0.1);
      }
    }

    // 2. Tire drift screech
    if (this.driftGain && this.driftFilter) {
      const screech = inCar ? Math.min(1, Math.max(0, driftAmount)) * 0.14 : 0;
      this.driftGain.gain.setTargetAtTime(screech, now, 0.04);
      this.driftFilter.frequency.setTargetAtTime(1600 + driftAmount * 650, now, 0.05);
    }

    // 3. Police siren (player police car OR pursuing VCPD)
    if (this.sirenOsc && this.sirenGain) {
      this.sirenPhase += dt * 4.2;
      const distFactor = sirenActive ? 1.0 : Math.max(0, 1 - nearestPoliceDist / 130);
      if (distFactor > 0.02) {
        const freq = 660 + Math.sin(this.sirenPhase) * 260;
        this.sirenOsc.frequency.setTargetAtTime(freq, now, 0.03);
        this.sirenGain.gain.setTargetAtTime(distFactor * 0.095, now, 0.08);
      } else {
        this.sirenGain.gain.setTargetAtTime(0, now, 0.1);
      }
    }

    // 4. Procedural Vice Radio step sequencer
    const station = RADIO_STATIONS[this.stationIndex];
    if (this.radioActive && station.id !== 'off' && !this.muted) {
      const stepDuration = 60 / station.bpm / 4; // 16th note
      this.radioTimer += dt;
      if (this.radioTimer >= stepDuration) {
        this.radioTimer -= stepDuration;
        this.triggerRadioStep(station.id, this.radioStep);
        this.radioStep = (this.radioStep + 1) % 16;
      }
    }
  }

  private triggerRadioStep(station: RadioStationId, step: number): void {
    if (!this.ctx || !this.radioGain) return;
    const now = this.ctx.currentTime;

    if (station === 'flash') {
      // 80s Vice Synthwave: 4-on-the-floor kick, snare on 4 & 12, pulsing arpeggio bass
      if (step % 4 === 0) this.playSynthKick(now, 130, 0.22);
      if (step === 4 || step === 12) this.playSynthSnare(now, 0.14);
      const bassNotes = [110, 110, 130.8, 110, 146.8, 146.8, 130.8, 98];
      const freq = bassNotes[Math.floor(step / 2) % bassNotes.length];
      this.playSynthTone(now, freq, 'sawtooth', 0.11, 0.14, 900);
      if (step % 2 === 0) {
        const arp = [440, 523.25, 659.25, 587.33, 523.25, 659.25, 783.99, 659.25];
        this.playSynthTone(now, arp[(step / 2) % arp.length], 'triangle', 0.07, 0.13, 2400);
      }
    } else if (station === 'caliente') {
      // Leonida Latin / DemBow rhythm
      if (step === 0 || step === 4 || step === 8 || step === 12) this.playSynthKick(now, 115, 0.24);
      if (step === 3 || step === 6 || step === 11 || step === 14) this.playSynthSnare(now, 0.13);
      if (step === 0 || step === 6 || step === 8 || step === 14) {
        const notes = [146.83, 174.61, 130.81, 164.81];
        this.playSynthTone(now, notes[Math.floor(step / 4) % 4], 'triangle', 0.14, 0.2, 1100);
      }
      if (step % 4 === 2) {
        const pluck = [587.33, 698.46, 523.25, 659.25];
        this.playSynthTone(now, pluck[Math.floor(step / 4) % 4], 'sine', 0.08, 0.16, 2600);
      }
    } else if (station === 'bassline') {
      // Miami Trap / 808s
      if (step === 0 || step === 7 || step === 10) this.playSynthKick(now, 92, 0.34);
      if (step === 4 || step === 12) this.playSynthSnare(now, 0.16);
      if (step % 2 === 1 || step === 14) this.playHiHat(now, 0.05);
      if (step === 0 || step === 10) {
        const sub = step === 0 ? 55 : 65.41;
        this.playSynthTone(now, sub, 'sine', 0.2, 0.38, 300);
      }
      if (step === 2 || step === 8 || step === 13) {
        const lead = [329.63, 392.0, 293.66];
        this.playSynthTone(now, lead[step % 3], 'square', 0.045, 0.12, 1500);
      }
    }
  }

  private playSynthKick(time: number, startFreq: number, dur: number): void {
    if (!this.ctx || !this.radioGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + dur);
    g.gain.setValueAtTime(0.38, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(g);
    g.connect(this.radioGain);
    osc.start(time);
    osc.stop(time + dur + 0.01);
  }

  private playSynthSnare(time: number, dur: number): void {
    if (!this.ctx || !this.radioGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.radioGain);
    src.start(time);
    src.stop(time + dur);
  }

  private playHiHat(time: number, dur: number): void {
    if (!this.ctx || !this.radioGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.11, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.radioGain);
    src.start(time);
    src.stop(time + dur);
  }

  private playSynthTone(
    time: number,
    freq: number,
    type: OscillatorType,
    vol: number,
    dur: number,
    cutoff: number
  ): void {
    if (!this.ctx || !this.radioGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.radioGain);
    osc.start(time);
    osc.stop(time + dur + 0.01);
  }

  public playHorn(pitchOffset = 0): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = [340 + pitchOffset, 428 + pitchOffset];
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 850;
      g.gain.setValueAtTime(0.11, now);
      g.gain.setValueAtTime(0.11, now + 0.24);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(filt);
      filt.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.35);
    }
  }

  public playCrash(intensity = 0.6): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const clamped = Math.min(1, Math.max(0.15, intensity));

    // Low metallic thud
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.22);
    og.gain.setValueAtTime(clamped * 0.4, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(og);
    og.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.25);

    // Crunch burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 900;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(clamped * 0.32, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(filt);
    filt.connect(ng);
    ng.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.29);
  }

  public playGunshot(weaponId: 'unarmed' | 'pistol' | 'smg' | 'carbine'): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    if (weaponId === 'unarmed') {
      this.playChime('switch');
      return;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = weaponId === 'carbine' ? 1100 : weaponId === 'smg' ? 1650 : 1350;
    filt.Q.value = 0.8;

    const g = this.ctx.createGain();
    const dur = weaponId === 'carbine' ? 0.22 : weaponId === 'smg' ? 0.11 : 0.16;
    const vol = weaponId === 'carbine' ? 0.34 : weaponId === 'smg' ? 0.22 : 0.28;
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + dur + 0.01);

    // Punchy low transient
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(weaponId === 'carbine' ? 190 : 150, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.08);
    og.gain.setValueAtTime(vol * 0.7, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(og);
    og.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playExplosion(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(600, now);
    filt.frequency.exponentialRampToValueAtTime(85, now + 0.9);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.6, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 1.05);
  }

  public playChime(kind: 'cash' | 'mission' | 'wanted' | 'hijack' | 'switch'): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const seq: Record<typeof kind, number[]> = {
      cash: [880, 1174.66],
      mission: [523.25, 659.25, 783.99, 1046.5],
      wanted: [440, 349.23],
      hijack: [260, 390],
      switch: [620]
    };
    const notes = seq[kind];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * 0.075;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = kind === 'wanted' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }
}
