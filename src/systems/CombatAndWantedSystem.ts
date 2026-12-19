import * as THREE from 'three';
import { AudioManager } from '../audio/AudioManager';
import { CityBuilder, VICE_CUSTOMS_POS } from '../world/CityBuilder';
import { TrafficAndPedestrianAI } from '../ai/TrafficAndPedestrianAI';
import { Vehicle } from '../entities/Vehicle';
import { WeaponDef } from '../types';

interface TracerVisual {
  line: THREE.Line;
  life: number;
}

export class CombatAndWantedSystem {
  public readonly weapons: WeaponDef[] = [
    { id: 'unarmed', name: 'UNARMED', slot: 1, fireRate: 2.2, damage: 25, range: 2.6, automatic: false, spread: 0, ammo: 999, maxAmmo: 999 },
    { id: 'pistol', name: '9MM VICE PISTOL', slot: 2, fireRate: 4.5, damage: 34, range: 95, automatic: false, spread: 0.012, ammo: 180, maxAmmo: 180 },
    { id: 'smg', name: 'LEONIDA SMG', slot: 3, fireRate: 11.5, damage: 20, range: 75, automatic: true, spread: 0.028, ammo: 320, maxAmmo: 320 },
    { id: 'carbine', name: 'TACTICAL CARBINE', slot: 4, fireRate: 7.5, damage: 42, range: 130, automatic: true, spread: 0.015, ammo: 240, maxAmmo: 240 }
  ];

  public currentWeaponIndex = 0;
  public wantedLevel = 0;
  public evasionTimer = 0;
  public isEvading = false;

  private fireCooldown = 0;
  private tracers: TracerVisual[] = [];
  private paySprayCooldown = 0;

  private scene: THREE.Scene;
  private audio: AudioManager;

  constructor(scene: THREE.Scene, audio: AudioManager) {
    this.scene = scene;
    this.audio = audio;
  }

  public getCurrentWeapon(): WeaponDef {
    return this.weapons[this.currentWeaponIndex];
  }

  public selectWeaponBySlot(slot: number): WeaponDef {
    const idx = Math.max(0, Math.min(this.weapons.length - 1, slot - 1));
    this.currentWeaponIndex = idx;
    this.audio.playChime('switch');
    return this.weapons[idx];
  }

  public cycleWeapon(delta: number): WeaponDef {
    this.currentWeaponIndex =
      (this.currentWeaponIndex + (delta > 0 ? 1 : -1) + this.weapons.length) % this.weapons.length;
    this.audio.playChime('switch');
    return this.weapons[this.currentWeaponIndex];
  }

  public addWantedStars(amount: number, onToast: (msg: string, style?: 'pink' | 'gold' | 'danger') => void): void {
    const prev = this.wantedLevel;
    this.wantedLevel = Math.min(5, this.wantedLevel + amount);
    this.evasionTimer = 0;
    this.isEvading = false;
    if (this.wantedLevel > prev) {
      this.audio.playChime('wanted');
      onToast(`VCPD DISPATCH: ${this.wantedLevel}-STAR WANTED LEVEL!`, 'danger');
    }
  }

  public clearWanted(): void {
    this.wantedLevel = 0;
    this.evasionTimer = 0;
    this.isEvading = false;
  }

  public tryFire(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    city: CityBuilder,
    ai: TrafficAndPedestrianAI,
    onHit: () => void,
    onCashGain: (amount: number, msg: string) => void,
    onToast: (msg: string, style?: 'pink' | 'gold' | 'danger') => void,
    spawnParticle: (kind: 'smoke' | 'skid' | 'spark', pos: THREE.Vector3) => void
  ): boolean {
    if (this.fireCooldown > 0) return false;
    const weapon = this.getCurrentWeapon();
    if (weapon.id !== 'unarmed' && weapon.ammo <= 0) return false;

    this.fireCooldown = 1 / weapon.fireRate;
    if (weapon.id !== 'unarmed') {
      weapon.ammo = Math.max(0, weapon.ammo - 1);
    }
    this.audio.playGunshot(weapon.id);

    // Apply slight weapon spread
    const dir = direction.clone();
    if (weapon.spread > 0) {
      dir.x += (Math.random() - 0.5) * weapon.spread;
      dir.y += (Math.random() - 0.5) * weapon.spread;
      dir.z += (Math.random() - 0.5) * weapon.spread;
      dir.normalize();
    }

    // Gunfire causes nearby traffic & pedestrians to panic
    if (weapon.id !== 'unarmed') {
      ai.triggerPanicAround(origin, 50);
    }

    let bestDist = city.raycastBuildings(origin, dir, weapon.range);
    let hitType: 'none' | 'building' | 'ped' | 'vehicle' = bestDist < weapon.range ? 'building' : 'none';
    let hitPedIdx = -1;
    let hitVeh: Vehicle | null = null;

    // Test hit against pedestrians (capsule sphere approx at y+1.0)
    for (let i = 0; i < ai.pedestrians.length; i++) {
      const ped = ai.pedestrians[i];
      if (ped.state === 'down') continue;
      const center = new THREE.Vector3(ped.position.x, ped.position.y + 1.05, ped.position.z);
      const t = raySphereIntersect(origin, dir, center, 0.72);
      if (t !== null && t < bestDist) {
        bestDist = t;
        hitType = 'ped';
        hitPedIdx = i;
        hitVeh = null;
      }
    }

    // Test hit against vehicles
    for (const v of ai.vehicles) {
      if (v.driverType === 'player') continue;
      const center = new THREE.Vector3(v.position.x, v.position.y + v.stats.height * 0.5, v.position.z);
      const t = raySphereIntersect(origin, dir, center, Math.max(v.stats.width, v.stats.length * 0.45));
      if (t !== null && t < bestDist) {
        bestDist = t;
        hitType = 'vehicle';
        hitVeh = v;
        hitPedIdx = -1;
      }
    }

    const endPos = origin.clone().addScaledVector(dir, bestDist);

    if (weapon.id !== 'unarmed') {
      const startPos = origin.clone().addScaledVector(dir, 0.7).add(new THREE.Vector3(0, -0.08, 0));
      this.spawnTracer(startPos, endPos);
    }

    if (hitType === 'building') {
      spawnParticle('spark', endPos);
    } else if (hitType === 'ped' && hitPedIdx >= 0) {
      const ped = ai.pedestrians[hitPedIdx];
      ped.health -= weapon.damage;
      ped.state = 'flee';
      ped.fleeFrom.copy(origin);
      onHit();
      if (ped.health <= 0) {
        ped.state = 'down';
        onCashGain(ped.cashDrop, `+$${ped.cashDrop} Loot Collected`);
        this.addWantedStars(1, onToast);
      }
    } else if (hitType === 'vehicle' && hitVeh) {
      hitVeh.health = Math.max(0, hitVeh.health - weapon.damage * 0.75);
      hitVeh.aiPanicTimer = 10;
      spawnParticle('spark', endPos);
      onHit();
      if (hitVeh.health <= 0 && !hitVeh.isDestroyed) {
        hitVeh.isDestroyed = true;
        this.audio.playExplosion();
        for (let k = 0; k < 10; k++) {
          spawnParticle('spark', hitVeh.position.clone().add(new THREE.Vector3(0, 1.0, 0)));
          spawnParticle('smoke', hitVeh.position.clone().add(new THREE.Vector3(0, 1.4, 0)));
        }
        onToast(`${hitVeh.stats.name} DESTROYED!`, 'pink');
        this.addWantedStars(hitVeh.isPolicePursuer ? 2 : 1, onToast);
      }
    }

    return true;
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3): void {
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const mat = new THREE.LineBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, life: 0.075 });
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    activeVehicle: Vehicle | null,
    playerCash: number,
    ai: TrafficAndPedestrianAI,
    onPaySpray: (cost: number) => void,
    onToast: (msg: string, style?: 'pink' | 'gold' | 'danger') => void
  ): void {
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.paySprayCooldown > 0) this.paySprayCooldown -= dt;

    // Fade tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      if (tr.life <= 0) {
        this.scene.remove(tr.line);
        tr.line.geometry.dispose();
        (tr.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }

    // Wanted Star evasion cooldown (out of police proximity for 20s)
    if (this.wantedLevel > 0) {
      const nearestCop = ai.getNearestPoliceDistance(playerPos);
      if (nearestCop > 105) {
        this.isEvading = true;
        this.evasionTimer += dt;
        if (this.evasionTimer >= 20) {
          this.clearWanted();
          this.audio.playChime('mission');
          onToast('VCPD PURSUIT EVADED — WANTED LEVEL CLEARED!', 'gold');
        }
      } else {
        this.isEvading = false;
        this.evasionTimer = Math.max(0, this.evasionTimer - dt * 2);
      }
    }

    // Vice Customs (Pay 'n' Spray) Drive-In Garage check!
    if (activeVehicle && this.paySprayCooldown <= 0) {
      const d = activeVehicle.position.distanceTo(VICE_CUSTOMS_POS);
      if (d < 8.5 && Math.abs(activeVehicle.speed) < 12) {
        const needsWork = this.wantedLevel > 0 || activeVehicle.health < 99;
        if (needsWork) {
          this.paySprayCooldown = 8.0;
          const cost = Math.min(playerCash, 250);
          activeVehicle.repaintAndRepair();
          this.clearWanted();
          this.audio.playChime('mission');
          onPaySpray(cost);
          onToast(`VICE CUSTOMS: REPAINTED, REPAIRED & WANTED CLEARED (-$${cost})`, 'gold');
        }
      }
    }
  }
}

function raySphereIntersect(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  center: THREE.Vector3,
  radius: number
): number | null {
  const oc = origin.clone().sub(center);
  const b = oc.dot(dir);
  const c = oc.dot(oc) - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t > 0 ? t : null;
}
