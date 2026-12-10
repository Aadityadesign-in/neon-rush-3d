import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AIController } from './AIController';
import { AudioEngine } from './AudioEngine';
import { CameraController, CameraMode } from './CameraController';
import { resolveTrackBoundaryCollision, resolveVehiclePairCollision } from './Collision';
import { Controls, TouchInputFlags } from './Controls';
import {
  createPhysicsState,
  DEFAULT_PHYSICS_TUNING,
  RacerPhysicsState,
  stepVehiclePhysics,
} from './Physics';
import { RaceManager, RaceStandingsRow } from './RaceManager';
import { Track } from './Track';
import { Vehicle } from './Vehicle';
import { GraphicsQuality, SaveData, SaveManager } from '../storage/SaveManager';

export type GameScreenState = 'menu' | 'countdown' | 'racing' | 'paused' | 'finished';

export interface MiniMapDot {
  id: string;
  x: number;
  z: number;
  isPlayer: boolean;
  color: string;
}

export interface HudSnapshot {
  screen: GameScreenState;
  cameraMode: CameraMode;
  speedKmh: number;
  gear: number;
  nitro: number;
  isNitroActive: boolean;
  isDrifting: boolean;
  position: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  checkpointsPassed: number;
  checkpointCount: number;
  raceTimeMs: number;
  currentLapTimeMs: number;
  bestLapMs: number | null;
  countdownValue: number; // 3, 2, 1, 0 (GO)
  showGoBanner: boolean;
  wrongWay: boolean;
  standings: RaceStandingsRow[];
  coinsEarned: number;
  isNewBestLap: boolean;
  isNewBestRace: boolean;
  miniMapDots: MiniMapDot[];
  trackOutline: Array<{ x: number; z: number }>;
  contextLost: boolean;
}

interface RacerActor {
  id: string;
  name: string;
  isPlayer: boolean;
  accentHex: string;
  vehicle: Vehicle;
  physics: RacerPhysicsState;
  ai: AIController | null;
}

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class Game {
  public readonly saveManager = new SaveManager();
  public readonly controls = new Controls();
  public readonly audio: AudioEngine;

  private readonly container: HTMLElement;
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;
  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly cameraController: CameraController;
  private readonly clock = new THREE.Clock();
  private readonly raceManager = new RaceManager(3, 4);

  private track: Track;
  private racers: RacerActor[] = [];
  private screen: GameScreenState = 'menu';
  private frameId = 0;
  private disposed = false;
  private hitstopTimer = 0;
  private goBannerTimer = 0;
  private lastHudPush = 0;
  private contextLost = false;
  private lastCoinsEarned = 0;
  private lastNewBestLap = false;
  private lastNewBestRace = false;

  // Pooled spark particle system
  private readonly maxSparks = 140;
  private readonly sparks: SparkParticle[] = [];
  private readonly sparkPositions = new Float32Array(140 * 3);
  private readonly sparkPoints: THREE.Points;
  private readonly sparkGeo: THREE.BufferGeometry;
  private readonly sparkMat: THREE.PointsMaterial;

  // Lights
  private keyLight!: THREE.DirectionalLight;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private trackOutlineNormalized: Array<{ x: number; z: number }> = [];
  private mapBounds = { minX: 0, maxX: 1, minZ: 0, maxZ: 1 };

  private readonly onResizeBound: () => void;
  private readonly onContextLostBound: (e: Event) => void;
  private readonly onContextRestoredBound: () => void;

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    const save = this.saveManager.getData();
    this.audio = new AudioEngine(save.settings.volume, save.settings.muted);
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.applyQualityPixelRatio(save.settings.graphics);
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && save.settings.graphics !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060918);
    this.scene.fog = new THREE.FogExp2(0x060918, 0.0021);

    // Studio environment reflections via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envTarget.texture;
    pmrem.dispose();

    this.cameraController = new CameraController(width / height);
    this.setupLighting();

    const maxAniso = this.isSoftwareGl
      ? 1
      : Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.track = new Track(maxAniso, save.settings.graphics);
    this.scene.add(this.track.group);
    this.computeTrackOutline();

    // Pooled spark particles
    for (let i = 0; i < this.maxSparks; i++) {
      this.sparks.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.35,
      });
      this.sparkPositions[i * 3 + 1] = -100;
    }
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3));
    this.sparkMat = new THREE.PointsMaterial({
      color: 0x38bdf8,
      size: 0.45,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.9,
    });
    this.sparkPoints = new THREE.Points(this.sparkGeo, this.sparkMat);
    this.sparkPoints.frustumCulled = false;
    this.scene.add(this.sparkPoints);

    this.spawnRacers();
    this.resetGridPositions();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.cameraController.camera);
    }

    this.onResizeBound = () => this.handleResize();
    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      this.pushHudSnapshot(true);
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
      this.pushHudSnapshot(true);
    };

    window.addEventListener('resize', this.onResizeBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.pushHudSnapshot(true);
    this.startLoop();
  }

  private setupLighting(): void {
    // Cool sky / deep asphalt ground hemisphere fill
    const hemi = new THREE.HemisphereLight(0x60a5fa, 0x0f172a, 0.85);
    this.scene.add(hemi);

    // Warm key directional light
    this.keyLight = new THREE.DirectionalLight(0xffe4c4, 1.85);
    this.keyLight.position.set(-80, 120, 60);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 10;
    this.keyLight.shadow.camera.far = 360;
    const d = 140;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    // Cool neon rim light
    const rimLight = new THREE.DirectionalLight(0x22d3ee, 0.95);
    rimLight.position.set(140, 70, -140);
    this.scene.add(rimLight);
  }

  private computeTrackOutline(): void {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (const s of this.track.samples) {
      if (s.position.x < minX) minX = s.position.x;
      if (s.position.x > maxX) maxX = s.position.x;
      if (s.position.z < minZ) minZ = s.position.z;
      if (s.position.z > maxZ) maxZ = s.position.z;
    }

    const pad = 25;
    this.mapBounds = {
      minX: minX - pad,
      maxX: maxX + pad,
      minZ: minZ - pad,
      maxZ: maxZ + pad,
    };

    const spanX = this.mapBounds.maxX - this.mapBounds.minX;
    const spanZ = this.mapBounds.maxZ - this.mapBounds.minZ;
    const span = Math.max(spanX, spanZ);

    this.trackOutlineNormalized = [];
    for (let i = 0; i < this.track.samples.length; i += 10) {
      const p = this.track.samples[i].position;
      this.trackOutlineNormalized.push({
        x: (p.x - this.mapBounds.minX) / span,
        z: (p.z - this.mapBounds.minZ) / span,
      });
    }
  }

  private normalizeMapCoord(x: number, z: number): { x: number; z: number } {
    const span = Math.max(
      this.mapBounds.maxX - this.mapBounds.minX,
      this.mapBounds.maxZ - this.mapBounds.minZ,
    );
    return {
      x: (x - this.mapBounds.minX) / span,
      z: (z - this.mapBounds.minZ) / span,
    };
  }

  private spawnRacers(): void {
    const configs = [
      {
        id: 'player',
        name: 'YOU · CYBER-X1',
        isPlayer: true,
        primaryColor: 0x0ea5e9,
        accentColor: 0x22d3ee,
        accentHex: '#22d3ee',
        ai: null,
      },
      {
        id: 'ai-1',
        name: 'VORTEX-02',
        isPlayer: false,
        primaryColor: 0xec4899,
        accentColor: 0xf472b6,
        accentHex: '#f472b6',
        ai: new AIController({
          name: 'VORTEX-02',
          baseSpeedFactor: 0.94,
          preferredLane: -4.2,
          lookaheadDist: 22,
          aggression: 0.7,
        }),
      },
      {
        id: 'ai-2',
        name: 'APEX-07',
        isPlayer: false,
        primaryColor: 0xf59e0b,
        accentColor: 0xfbbf24,
        accentHex: '#fbbf24',
        ai: new AIController({
          name: 'APEX-07',
          baseSpeedFactor: 0.89,
          preferredLane: 4.2,
          lookaheadDist: 24,
          aggression: 0.5,
        }),
      },
      {
        id: 'ai-3',
        name: 'KINETIC-9',
        isPlayer: false,
        primaryColor: 0x8b5cf6,
        accentColor: 0xa78bfa,
        accentHex: '#a78bfa',
        ai: new AIController({
          name: 'KINETIC-9',
          baseSpeedFactor: 0.85,
          preferredLane: 0.0,
          lookaheadDist: 26,
          aggression: 0.4,
        }),
      },
    ];

    for (const cfg of configs) {
      const vehicle = new Vehicle({
        primaryColor: cfg.primaryColor,
        accentColor: cfg.accentColor,
        label: cfg.name,
      });
      this.scene.add(vehicle.group);

      this.racers.push({
        id: cfg.id,
        name: cfg.name,
        isPlayer: cfg.isPlayer,
        accentHex: cfg.accentHex,
        vehicle,
        physics: createPhysicsState(),
        ai: cfg.ai,
      });
    }
  }

  private resetGridPositions(): void {
    // Place 4 cars staggered just behind the Start/Finish line (progress ~0.985..0.994)
    const gridSlots = [
      { backMeters: 16, lateral: -3.8 }, // Player starts P4 on left rear row for thrilling overtakes!
      { backMeters: 12, lateral: 3.8 },
      { backMeters: 8, lateral: -3.8 },
      { backMeters: 4, lateral: 3.8 },
    ];

    const startSpecs: Array<{
      id: string;
      name: string;
      isPlayer: boolean;
      accentHex: string;
      startProgress: number;
    }> = [];

    this.racers.forEach((racer, idx) => {
      const slot = gridSlots[idx];
      const prog = 1 - slot.backMeters / this.track.totalLength;
      const sample = this.track.getSampleAtProgress(prog);
      const pos = sample.position.clone().addScaledVector(sample.right, slot.lateral);
      const yaw = Math.atan2(-sample.tangent.x, -sample.tangent.z);

      racer.physics = createPhysicsState(pos.x, pos.z, yaw);
      racer.vehicle.group.position.copy(racer.physics.position);
      racer.vehicle.group.rotation.y = yaw;
      racer.vehicle.setCockpitMode(false);

      startSpecs.push({
        id: racer.id,
        name: racer.name,
        isPlayer: racer.isPlayer,
        accentHex: racer.accentHex,
        startProgress: prog,
      });
    });

    this.raceManager.initRacers(startSpecs);
  }

  public startRace(): void {
    this.audio.unlock();
    this.audio.playMenuClick();
    this.controls.clearAll();
    this.resetGridPositions();
    this.cameraController.setMode('chase', this.getPlayer().vehicle);
    this.cameraController.snapToCar(this.getPlayer().physics);
    this.screen = 'countdown';
    this.goBannerTimer = 0;
    this.lastCoinsEarned = 0;
    this.lastNewBestLap = false;
    this.lastNewBestRace = false;
    this.pushHudSnapshot(true);
  }

  public returnToMenu(): void {
    this.audio.playMenuClick();
    this.audio.updateVehicleAudio({
      active: false,
      speedKmh: 0,
      isDrifting: false,
      isBraking: false,
      isNitro: false,
    });
    this.controls.clearAll();
    this.resetGridPositions();
    this.screen = 'menu';
    this.pushHudSnapshot(true);
  }

  public pauseRace(): void {
    if (this.screen !== 'racing' && this.screen !== 'countdown') return;
    this.screen = 'paused';
    this.controls.clearAll();
    this.audio.updateVehicleAudio({
      active: false,
      speedKmh: 0,
      isDrifting: false,
      isBraking: false,
      isNitro: false,
    });
    this.pushHudSnapshot(true);
  }

  public resumeRace(): void {
    if (this.screen !== 'paused') return;
    this.audio.playMenuClick();
    this.screen = this.raceManager.phase === 'countdown' ? 'countdown' : 'racing';
    this.clock.getDelta(); // Flush accumulated paused delta
    this.pushHudSnapshot(true);
  }

  public toggleCamera(): void {
    const player = this.getPlayer();
    this.cameraController.toggleMode(player.vehicle);
    this.audio.playMenuClick();
    this.pushHudSnapshot(true);
  }

  public setTouchFlag(key: keyof TouchInputFlags, active: boolean): void {
    this.audio.unlock();
    this.controls.setTouchFlag(key, active);
  }

  public updateSettings(partial: Partial<SaveData['settings']>): SaveData {
    const updated = this.saveManager.updateSettings(partial);
    this.audio.setVolume(updated.settings.volume);
    this.audio.setMuted(updated.settings.muted);
    this.applyQualityPixelRatio(updated.settings.graphics);
    this.renderer.shadowMap.enabled =
      !this.isSoftwareGl && updated.settings.graphics !== 'low';
    this.pushHudSnapshot(true);
    return updated;
  }

  private applyQualityPixelRatio(quality: GraphicsQuality): void {
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    if (quality === 'low') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.0));
    } else if (quality === 'medium') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.25));
    } else {
      // High quality remains enabled, but avoid rendering 4x as many pixels
      // on common 2x-DPR phones and laptops with high-density displays.
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
    }
  }

  private getPlayer(): RacerActor {
    return this.racers[0];
  }

  private emitSparks(point: THREE.Vector3, count: number): void {
    let spawned = 0;
    for (let i = 0; i < this.maxSparks && spawned < count; i++) {
      const sp = this.sparks[i];
      if (!sp.active) {
        sp.active = true;
        sp.x = point.x;
        sp.y = Math.max(0.25, point.y + 0.35);
        sp.z = point.z;
        sp.vx = (Math.random() - 0.5) * 14;
        sp.vy = 2 + Math.random() * 6;
        sp.vz = (Math.random() - 0.5) * 14;
        sp.life = 0;
        sp.maxLife = 0.25 + Math.random() * 0.25;
        spawned++;
      }
    }
  }

  private updateSparks(dt: number): void {
    let dirty = false;
    for (let i = 0; i < this.maxSparks; i++) {
      const sp = this.sparks[i];
      if (!sp.active) continue;
      dirty = true;
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        sp.active = false;
        this.sparkPositions[i * 3 + 1] = -100;
        continue;
      }
      sp.vy -= 18 * dt;
      sp.x += sp.vx * dt;
      sp.y = Math.max(0.05, sp.y + sp.vy * dt);
      sp.z += sp.vz * dt;
      this.sparkPositions[i * 3] = sp.x;
      this.sparkPositions[i * 3 + 1] = sp.y;
      this.sparkPositions[i * 3 + 2] = sp.z;
    }
    if (dirty) {
      this.sparkGeo.attributes.position.needsUpdate = true;
    }
  }

  private handleResize(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.cameraController.setAspect(width / height);
    this.renderer.setSize(width, height);
  }

  private startLoop(): void {
    this.clock.start();
    const tick = () => {
      if (this.disposed) return;
      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);

      this.stepSimulation(dt);
      this.renderer.render(this.scene, this.cameraController.camera);

      if (this.isSoftwareGl) {
        // Software renderers cannot sustain 60 FPS reliably. Keep a steady
        // 30 FPS without waiting on GPU fences or inserting an 80 ms stall.
        this.frameId = window.setTimeout(tick, 33);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 0);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private stepSimulation(dt: number): void {
    const player = this.getPlayer();

    // Edge-triggered actions
    if (this.controls.consumeEnter() && this.screen === 'menu') {
      this.startRace();
      return;
    }
    if (this.controls.consumePauseToggle()) {
      if (this.screen === 'racing' || this.screen === 'countdown') {
        this.pauseRace();
        return;
      } else if (this.screen === 'paused') {
        this.resumeRace();
        return;
      }
    }
    if (
      this.controls.consumeCameraToggle() &&
      (this.screen === 'racing' || this.screen === 'countdown')
    ) {
      this.toggleCamera();
    }

    if (this.screen === 'menu') {
      this.cameraController.updateAttract(player.physics.position, dt);
      return;
    }

    if (this.screen === 'paused') {
      return;
    }

    // Hitstop timer on heavy collision
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateSparks(dt);
      this.cameraController.updateGameplay(player.physics, player.vehicle, dt);
      return;
    }

    if (this.goBannerTimer > 0) {
      this.goBannerTimer = Math.max(0, this.goBannerTimer - dt);
    }

    // Countdown handling
    if (this.screen === 'countdown') {
      const cd = this.raceManager.updateCountdown(dt);
      if (cd.beep === 'countdown') {
        this.audio.playBeep(false);
      } else if (cd.beep === 'go') {
        this.audio.playBeep(true);
        this.screen = 'racing';
        this.goBannerTimer = 1.1;
      }
    }

    const canMove = this.screen === 'racing' || this.screen === 'finished';
    if (this.screen === 'racing') {
      this.raceManager.stepClock(dt);
    }

    const playerInput = this.controls.sample(dt);
    const allPhysics = this.racers.map((r) => r.physics);
    const checkpointProgs = this.track.checkpoints.map((c) => c.progress);

    for (const racer of this.racers) {
      const query = this.track.getClosestTrackPoint(
        racer.physics.position.x,
        racer.physics.position.z,
      );

      let input = playerInput;
      if (!racer.isPlayer) {
        // AI drives smoothly after race finishes too
        input = racer.ai!.computeInput(racer.physics, this.track, query, allPhysics, dt);
      } else if (this.screen === 'finished') {
        // Auto-coast player car cleanly after crossing finish line
        input = racer.ai
          ? playerInput
          : { throttle: 0.2, brake: 0, steer: 0, handbrake: false, nitro: false };
      }

      stepVehiclePhysics(racer.physics, input, dt, DEFAULT_PHYSICS_TUNING, canMove);

      // Boost pad check
      if (canMove) {
        for (const pad of this.track.boostPads) {
          const dx = racer.physics.position.x - pad.position.x;
          const dz = racer.physics.position.z - pad.position.z;
          if (dx * dx + dz * dz < pad.radius * pad.radius) {
            if (racer.physics.boostPadTimer <= 0.1) {
              racer.physics.boostPadTimer = 1.15;
              racer.physics.nitro = Math.min(100, racer.physics.nitro + 25);
              if (racer.isPlayer) this.audio.playCheckpoint();
            }
          }
        }
      }

      // Track wall containment
      const postQuery = this.track.getClosestTrackPoint(
        racer.physics.position.x,
        racer.physics.position.z,
      );
      const wallHit = resolveTrackBoundaryCollision(racer.physics, this.track, postQuery);
      if (wallHit) {
        this.emitSparks(wallHit.point, 12);
        if (racer.isPlayer) {
          this.cameraController.addShake(wallHit.intensity);
          this.audio.playCollision(wallHit.intensity);
        }
      }

      // Update race progression
      if (this.screen === 'racing') {
        const fwdX = -Math.sin(racer.physics.yaw);
        const fwdZ = -Math.cos(racer.physics.yaw);
        const progRes = this.raceManager.updateRacerProgress(
          racer.id,
          postQuery,
          fwdX,
          fwdZ,
          checkpointProgs,
          dt,
        );
        if (racer.isPlayer) {
          if (progRes.checkpointReached || progRes.lapCompleted) {
            this.audio.playCheckpoint();
          }
          if (progRes.playerFinished) {
            this.handlePlayerFinish();
          }
        }
      }
    }

    // Car-to-car collisions
    for (let i = 0; i < this.racers.length; i++) {
      for (let j = i + 1; j < this.racers.length; j++) {
        const hit = resolveVehiclePairCollision(
          this.racers[i].physics,
          this.racers[j].physics,
        );
        if (hit) {
          this.emitSparks(hit.point, 16);
          if (this.racers[i].isPlayer || this.racers[j].isPlayer) {
            this.cameraController.addShake(hit.intensity * 1.1);
            this.audio.playCollision(hit.intensity);
            if (hit.intensity > 0.55) {
              this.hitstopTimer = 0.035;
            }
          }
        }
      }
    }

    // Sync Three.js transforms & vehicle animations
    for (const racer of this.racers) {
      racer.vehicle.group.position.copy(racer.physics.position);
      racer.vehicle.group.rotation.y = racer.physics.yaw;
      racer.vehicle.updateVisuals({
        dt,
        forwardSpeed: racer.physics.speed,
        steerAngle: racer.physics.steerAngle,
        isBraking: racer.physics.isBraking,
        isNitro: racer.physics.isNitroActive,
        lateralAccel: racer.physics.lateralAccel,
        longAccel: racer.physics.longAccel,
      });

      if (racer.physics.isDrifting && Math.random() < 0.45) {
        this.emitSparks(racer.physics.position, 2);
      }
    }

    // Keep shadow frustum centered near player car
    this.keyLight.position.set(
      player.physics.position.x - 65,
      110,
      player.physics.position.z + 55,
    );
    this.keyLight.target.position.copy(player.physics.position);

    this.updateSparks(dt);
    this.cameraController.updateGameplay(player.physics, player.vehicle, dt);

    this.audio.updateVehicleAudio({
      active: this.screen === 'racing' || this.screen === 'countdown',
      speedKmh: player.physics.speedKmh,
      isDrifting: player.physics.isDrifting,
      isBraking: player.physics.isBraking,
      isNitro: player.physics.isNitroActive,
    });

    // Push HUD snapshot at ~30fps
    const now = performance.now();
    if (now - this.lastHudPush > 32) {
      this.pushHudSnapshot(false);
    }
  }

  private handlePlayerFinish(): void {
    this.screen = 'finished';
    const standings = this.raceManager.getSortedStandings();
    const playerRow = standings.find((s) => s.isPlayer);
    const pos = playerRow?.position ?? 4;
    const coins = this.raceManager.calculateCoinsReward(pos);
    const playerEntry = this.raceManager.getPlayerEntry();

    const saveResult = this.saveManager.recordRaceResult({
      position: pos,
      totalTimeMs: playerRow?.finishTimeMs ?? this.raceManager.raceElapsedMs,
      bestLapMs: playerEntry?.bestLapMs ?? null,
      coinsEarned: coins,
    });

    this.lastCoinsEarned = coins;
    this.lastNewBestLap = saveResult.isNewBestLap;
    this.lastNewBestRace = saveResult.isNewBestRace;

    this.audio.playFinishFanfare(pos === 1);
    this.pushHudSnapshot(true);
  }

  private pushHudSnapshot(force: boolean): void {
    if (force) {
      this.lastHudPush = performance.now();
    } else {
      this.lastHudPush = performance.now();
    }

    const player = this.getPlayer();
    const playerEntry = this.raceManager.getPlayerEntry();
    const standings = this.raceManager.getSortedStandings();
    const playerRow = standings.find((s) => s.isPlayer);
    const spd = player.physics.speedKmh;
    const gear = spd < 35 ? 1 : spd < 85 ? 2 : spd < 140 ? 3 : spd < 195 ? 4 : spd < 250 ? 5 : 6;

    const miniMapDots: MiniMapDot[] = this.racers.map((r) => {
      const norm = this.normalizeMapCoord(r.physics.position.x, r.physics.position.z);
      return {
        id: r.id,
        x: norm.x,
        z: norm.z,
        isPlayer: r.isPlayer,
        color: r.accentHex,
      };
    });

    this.onHudUpdate({
      screen: this.screen,
      cameraMode: this.cameraController.mode,
      speedKmh: spd,
      gear,
      nitro: player.physics.nitro,
      isNitroActive: player.physics.isNitroActive,
      isDrifting: player.physics.isDrifting,
      position: playerRow?.position ?? 1,
      totalRacers: this.racers.length,
      lap: Math.min(playerEntry?.lap ?? 1, this.raceManager.totalLaps),
      totalLaps: this.raceManager.totalLaps,
      checkpointsPassed: playerEntry?.checkpointsPassedInLap ?? 0,
      checkpointCount: this.raceManager.checkpointCount,
      raceTimeMs: this.raceManager.raceElapsedMs,
      currentLapTimeMs: Math.max(
        0,
        this.raceManager.raceElapsedMs - (playerEntry?.lapStartTimeMs ?? 0),
      ),
      bestLapMs: playerEntry?.bestLapMs ?? null,
      countdownValue: Math.max(0, Math.ceil(this.raceManager.countdownSeconds)),
      showGoBanner: this.goBannerTimer > 0,
      wrongWay: playerEntry?.wrongWay ?? false,
      standings,
      coinsEarned: this.lastCoinsEarned,
      isNewBestLap: this.lastNewBestLap,
      isNewBestRace: this.lastNewBestRace,
      miniMapDots,
      trackOutline: this.trackOutlineNormalized,
      contextLost: this.contextLost,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResizeBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.onContextRestoredBound,
    );

    this.controls.dispose();
    this.audio.dispose();
    this.track.dispose();
    for (const r of this.racers) {
      r.vehicle.dispose();
    }
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.envTarget?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
