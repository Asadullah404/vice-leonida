import * as THREE from 'three';
import { AudioManager } from '../audio/AudioManager';
import { TrafficAndPedestrianAI } from '../ai/TrafficAndPedestrianAI';
import { CombatAndWantedSystem } from './CombatAndWantedSystem';
import { Vehicle } from '../entities/Vehicle';
import { VICE_CUSTOMS_POS } from '../world/CityBuilder';
import { ActiveMissionState, MissionDef, MissionId } from '../types';

export const MISSION_CATALOG: MissionDef[] = [
  {
    id: 'ocean_heist',
    title: 'OCEAN DRIVE SUPERCAR BOOST',
    description:
      'Steal the Vice Pink Pegassi Rossa GT parked on Ocean Drive and deliver it to Vice Marina Dock while evading a 2-Star VCPD chase.',
    reward: 2500,
    timeLimit: 95,
    beaconPos: new THREE.Vector3(174, 0, -35)
  },
  {
    id: 'neon_race',
    title: 'NEON BOULEVARD TIME TRIAL',
    description:
      'Blast through 6 glowing Vice Cyan street checkpoints across Ocean Drive and Downtown in any car before the clock hits zero.',
    reward: 1800,
    timeLimit: 80,
    beaconPos: new THREE.Vector3(180, 0, 72)
  },
  {
    id: 'vip_repo',
    title: 'VIP REPO HIJACK',
    description:
      'Track down the cruising Gold Ocelot Specter GT bot in city traffic, hijack it from its driver ([F]), and park it inside Vice Customs.',
    reward: 2200,
    timeLimit: 110,
    beaconPos: new THREE.Vector3(-45, 0, 14)
  }
];

export class MissionSystem {
  public active: ActiveMissionState | null = null;
  private beaconMeshes: { def: MissionDef; ring: THREE.Mesh; beam: THREE.Mesh }[] = [];
  private activeTargetRing: THREE.Mesh;
  private activeTargetBeam: THREE.Mesh;
  private pulseTime = 0;

  private scene: THREE.Scene;
  private audio: AudioManager;

  constructor(scene: THREE.Scene, audio: AudioManager) {
    this.scene = scene;
    this.audio = audio;

    // World mission starter beacons (glowing Vice Pink neon rings)
    for (const def of MISSION_CATALOG) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(2.3, 0.12, 10, 32),
        new THREE.MeshBasicMaterial({ color: 0xff2e93 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(def.beaconPos.x, 0.35, def.beaconPos.z);
      scene.add(ring);

      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(1.7, 2.2, 14, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xff2e93,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide
        })
      );
      beam.position.set(def.beaconPos.x, 7, def.beaconPos.z);
      scene.add(beam);

      this.beaconMeshes.push({ def, ring, beam });
    }

    // Active objective waypoint ring (Vice Cyan / Gold)
    this.activeTargetRing = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.2, 10, 36),
      new THREE.MeshBasicMaterial({ color: 0x00f0ff })
    );
    this.activeTargetRing.rotation.x = Math.PI / 2;
    this.activeTargetRing.visible = false;
    scene.add(this.activeTargetRing);

    this.activeTargetBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(3.4, 4.0, 26, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide
      })
    );
    this.activeTargetBeam.visible = false;
    scene.add(this.activeTargetBeam);
  }

  public startMission(
    id: MissionId,
    ai: TrafficAndPedestrianAI,
    combat: CombatAndWantedSystem,
    onToast: (msg: string, style?: 'pink' | 'gold' | 'danger') => void
  ): void {
    const def = MISSION_CATALOG.find((m) => m.id === id);
    if (!def) return;

    // Clear previous mission tags
    for (const v of ai.vehicles) {
      if (v.missionTag) v.missionTag = null;
    }

    if (id === 'ocean_heist') {
      const hotCar = ai.spawnMissionVehicle('supercar', 0xff2e93, 171.8, -68, Math.PI, false, 'ocean_heist');
      this.active = {
        def,
        stage: 0,
        timeRemaining: def.timeLimit,
        objectiveText: 'Get inside the Vice Pink Pegassi Rossa GT on Ocean Drive!',
        targetPos: hotCar.position.clone(),
        targetVehicleId: hotCar.id,
        checkpoints: [],
        checkpointIndex: 0
      };
    } else if (id === 'neon_race') {
      const cps = [
        new THREE.Vector3(180, 0, -90),
        new THREE.Vector3(90, 0, -90),
        new THREE.Vector3(0, 0, -90),
        new THREE.Vector3(0, 0, 90),
        new THREE.Vector3(90, 0, 90),
        new THREE.Vector3(180, 0, 90)
      ];
      this.active = {
        def,
        stage: 0,
        timeRemaining: def.timeLimit,
        objectiveText: `Hit Checkpoint 1 / ${cps.length} down Ocean Drive!`,
        targetPos: cps[0].clone(),
        targetVehicleId: null,
        checkpoints: cps,
        checkpointIndex: 0
      };
    } else if (id === 'vip_repo') {
      const vipCar = ai.spawnMissionVehicle('concept_coupe', 0xffd447, 90, -10, 0, true, 'vip_repo');
      this.active = {
        def,
        stage: 0,
        timeRemaining: def.timeLimit,
        objectiveText: 'Track & Hijack the moving Gold Ocelot Specter GT bot ([F])!',
        targetPos: vipCar.position.clone(),
        targetVehicleId: vipCar.id,
        checkpoints: [],
        checkpointIndex: 0
      };
    }

    this.setStarterBeaconsVisible(false);
    this.activeTargetRing.visible = true;
    this.activeTargetBeam.visible = true;
    this.audio.playChime('mission');
    onToast(`CONTRACT STARTED: ${def.title}`, 'pink');
  }

  public cancelMission(onToast: (msg: string, style?: 'pink' | 'gold' | 'danger') => void): void {
    if (!this.active) return;
    this.active = null;
    this.activeTargetRing.visible = false;
    this.activeTargetBeam.visible = false;
    this.setStarterBeaconsVisible(true);
    onToast('Contract abandoned.', 'danger');
  }

  private setStarterBeaconsVisible(vis: boolean): void {
    for (const b of this.beaconMeshes) {
      b.ring.visible = vis;
      b.beam.visible = vis;
    }
  }

  public findNearbyBeacon(playerPos: THREE.Vector3): MissionDef | null {
    if (this.active) return null;
    for (const b of this.beaconMeshes) {
      if (playerPos.distanceTo(b.def.beaconPos) < 4.5) {
        return b.def;
      }
    }
    return null;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    activeVehicle: Vehicle | null,
    ai: TrafficAndPedestrianAI,
    combat: CombatAndWantedSystem,
    onComplete: (reward: number, title: string) => void,
    onToast: (msg: string, style?: 'pink' | 'gold' | 'danger') => void
  ): void {
    this.pulseTime += dt;
    const scalePulse = 1 + Math.sin(this.pulseTime * 4) * 0.08;

    for (const b of this.beaconMeshes) {
      b.ring.scale.setScalar(scalePulse);
    }

    if (!this.active) return;

    this.active.timeRemaining -= dt;
    if (this.active.timeRemaining <= 0) {
      const title = this.active.def.title;
      this.active = null;
      this.activeTargetRing.visible = false;
      this.activeTargetBeam.visible = false;
      this.setStarterBeaconsVisible(true);
      onToast(`CONTRACT FAILED (TIME EXPIRED): ${title}`, 'danger');
      return;
    }

    const m = this.active;
    if (m.def.id === 'ocean_heist') {
      const targetVeh = ai.vehicles.find((v) => v.id === m.targetVehicleId);
      if (!targetVeh || targetVeh.isDestroyed) {
        this.cancelMission(onToast);
        onToast('Heist vehicle destroyed!', 'danger');
        return;
      }
      if (m.stage === 0) {
        m.targetPos.copy(targetVeh.position);
        if (activeVehicle && activeVehicle.id === targetVeh.id) {
          m.stage = 1;
          m.targetPos.set(-180, 0, 180);
          m.objectiveText = 'Deliver the Rossa GT to Vice Marina Dock & shake VCPD!';
          combat.addWantedStars(2, onToast);
          this.audio.playChime('cash');
        }
      } else if (m.stage === 1) {
        if (activeVehicle && activeVehicle.id === targetVeh.id && activeVehicle.position.distanceTo(m.targetPos) < 11) {
          this.finishMission(onComplete);
          return;
        }
      }
    } else if (m.def.id === 'neon_race') {
      const cp = m.checkpoints[m.checkpointIndex];
      m.targetPos.copy(cp);
      const pos = activeVehicle ? activeVehicle.position : playerPos;
      if (pos.distanceTo(cp) < 11.5) {
        this.audio.playChime('cash');
        m.checkpointIndex++;
        if (m.checkpointIndex >= m.checkpoints.length) {
          this.finishMission(onComplete);
          return;
        }
        m.objectiveText = `Hit Checkpoint ${m.checkpointIndex + 1} / ${m.checkpoints.length}!`;
      }
    } else if (m.def.id === 'vip_repo') {
      const vipVeh = ai.vehicles.find((v) => v.id === m.targetVehicleId);
      if (!vipVeh || vipVeh.isDestroyed) {
        this.cancelMission(onToast);
        onToast('VIP target car destroyed!', 'danger');
        return;
      }
      if (m.stage === 0) {
        m.targetPos.copy(vipVeh.position);
        if (activeVehicle && activeVehicle.id === vipVeh.id) {
          m.stage = 1;
          m.targetPos.copy(VICE_CUSTOMS_POS);
          m.objectiveText = 'Drive the hijacked Gold Specter GT into Vice Customs!';
          this.audio.playChime('cash');
          onToast('VIP CAR HIJACKED! Deliver it to Vice Customs!', 'gold');
        }
      } else if (m.stage === 1) {
        if (activeVehicle && activeVehicle.id === vipVeh.id && activeVehicle.position.distanceTo(VICE_CUSTOMS_POS) < 10) {
          this.finishMission(onComplete);
          return;
        }
      }
    }

    this.activeTargetRing.position.set(m.targetPos.x, 0.5, m.targetPos.z);
    this.activeTargetRing.scale.setScalar(scalePulse);
    this.activeTargetBeam.position.set(m.targetPos.x, 13, m.targetPos.z);
  }

  private finishMission(onComplete: (reward: number, title: string) => void): void {
    if (!this.active) return;
    const { reward, title } = this.active.def;
    this.active = null;
    this.activeTargetRing.visible = false;
    this.activeTargetBeam.visible = false;
    this.setStarterBeaconsVisible(true);
    this.audio.playChime('mission');
    onComplete(reward, title);
  }
}
