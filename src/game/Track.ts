import * as THREE from 'three';
import { GraphicsQuality } from '../storage/SaveManager';

export interface TrackSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  s: number; // Cumulative distance along track (meters)
  progress: number; // Normalized 0..1
}

export interface TrackQueryResult {
  sampleIndex: number;
  pointOnTrack: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  signedOffset: number; // + = right of center, - = left of center
  distanceFromCenter: number;
  progress: number; // 0..1
  s: number;
}

export interface BoostPad {
  progress: number;
  lateralOffset: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  radius: number;
}

export interface CheckpointGate {
  index: number;
  progress: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
}

export class Track {
  public readonly group = new THREE.Group();
  public readonly curve: THREE.CatmullRomCurve3;
  public readonly samples: TrackSample[] = [];
  public readonly totalLength: number;
  public readonly roadWidth = 22;
  public readonly halfWidth = 11;
  public readonly checkpoints: CheckpointGate[] = [];
  public readonly boostPads: BoostPad[] = [];

  private readonly sampleCount = 720;
  private startFinishIndex = 0;
  private skyBuildingsMesh: THREE.InstancedMesh | null = null;
  private lightPylonsMesh: THREE.InstancedMesh | null = null;
  private lightBulbsMesh: THREE.InstancedMesh | null = null;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(maxAnisotropy: number, quality: GraphicsQuality = 'high') {
    // Control points ordered clockwise; start/finish is near (0, 0, 0) heading -Z
    const controlPoints = [
      new THREE.Vector3(0, 0, 130),
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -150),
      new THREE.Vector3(55, 0, -270),
      new THREE.Vector3(165, 0, -315),
      new THREE.Vector3(270, 0, -255),
      new THREE.Vector3(295, 0, -135),
      new THREE.Vector3(235, 0, -25),
      new THREE.Vector3(310, 0, 90),
      new THREE.Vector3(260, 0, 210),
      new THREE.Vector3(140, 0, 255),
      new THREE.Vector3(35, 0, 260),
      new THREE.Vector3(-15, 0, 215),
    ];

    this.curve = new THREE.CatmullRomCurve3(controlPoints, true, 'catmullrom', 0.45);
    this.totalLength = this.curve.getLength();

    this.buildSamples();
    this.buildGroundCityGrid(maxAnisotropy);
    this.buildRoadSurface(maxAnisotropy);
    this.buildCurbsAndBarriers();
    this.buildStartFinishGantry();
    this.buildCheckpoints();
    this.buildBoostPads();
    this.buildStreetLights();
    this.buildSkyline(maxAnisotropy, quality);
  }

  private buildSamples(): void {
    const up = new THREE.Vector3(0, 1, 0);
    let bestStartIdx = 0;
    let bestStartDist = Infinity;

    for (let i = 0; i < this.sampleCount; i++) {
      const t = i / this.sampleCount;
      const position = this.curve.getPointAt(t);
      position.y = 0;
      const tangent = this.curve.getTangentAt(t);
      tangent.y = 0;
      tangent.normalize();
      const right = new THREE.Vector3().crossVectors(tangent, up).normalize();

      const distToOrigin = position.x * position.x + position.z * position.z;
      if (distToOrigin < bestStartDist) {
        bestStartDist = distToOrigin;
        bestStartIdx = i;
      }

      this.samples.push({
        position,
        tangent,
        right,
        s: t * this.totalLength,
        progress: t,
      });
    }

    // Rotate samples array so index 0 is exact Start/Finish line near (0,0,0)
    this.startFinishIndex = bestStartIdx;
    if (bestStartIdx !== 0) {
      const rotated = [
        ...this.samples.slice(bestStartIdx),
        ...this.samples.slice(0, bestStartIdx),
      ];
      for (let i = 0; i < rotated.length; i++) {
        rotated[i].progress = i / rotated.length;
        rotated[i].s = rotated[i].progress * this.totalLength;
      }
      this.samples.length = 0;
      this.samples.push(...rotated);
      this.startFinishIndex = 0;
    }
  }

  private createAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    // Dark wet asphalt base
    ctx.fillStyle = '#121624';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle aggregate grain
    for (let i = 0; i < 6500; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const v = 18 + Math.floor(Math.random() * 24);
      ctx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 14})`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Outer neon cyan track edge lines
    ctx.fillStyle = '#06b6d4';
    ctx.fillRect(14, 0, 8, 512);
    ctx.fillRect(490, 0, 8, 512);

    // Subtle inner shoulder lines
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.fillRect(32, 0, 3, 512);
    ctx.fillRect(477, 0, 3, 512);

    // Center dashed racing lane line
    ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
    for (let y = 16; y < 512; y += 96) {
      ctx.fillRect(253, y, 6, 48);
    }

    // Subtle tire groove shading
    const gradL = ctx.createLinearGradient(110, 0, 190, 0);
    gradL.addColorStop(0, 'rgba(0,0,0,0)');
    gradL.addColorStop(0.5, 'rgba(5,8,16,0.35)');
    gradL.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradL;
    ctx.fillRect(110, 0, 80, 512);

    const gradR = ctx.createLinearGradient(322, 0, 402, 0);
    gradR.addColorStop(0, 'rgba(0,0,0,0)');
    gradR.addColorStop(0.5, 'rgba(5,8,16,0.35)');
    gradR.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradR;
    ctx.fillRect(322, 0, 80, 512);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1, this.totalLength / 14);
    texture.anisotropy = maxAnisotropy;
    this.disposables.push(texture);
    return texture;
  }

  private createGridFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#070a15';
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = 'rgba(30, 58, 138, 0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 256; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(6, 182, 212, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 254, 254);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(80, 80);
    texture.anisotropy = maxAnisotropy;
    this.disposables.push(texture);
    return texture;
  }

  private createBuildingTexture(maxAnisotropy: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#0b1022';
    ctx.fillRect(0, 0, 256, 512);

    const cols = 8;
    const rows = 28;
    const cellW = 256 / cols;
    const cellH = 512 / rows;

    for (let r = 1; r < rows - 1; r++) {
      const litFloor = Math.random() > 0.25;
      for (let c = 1; c < cols - 1; c++) {
        if (!litFloor || Math.random() < 0.38) continue;
        const palette = ['#22d3ee', '#38bdf8', '#818cf8', '#a855f7', '#e0f2fe'];
        ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
        ctx.globalAlpha = 0.45 + Math.random() * 0.55;
        ctx.fillRect(c * cellW + 4, r * cellH + 4, cellW - 8, cellH - 8);
      }
    }
    ctx.globalAlpha = 1;

    // Vertical neon trim strip
    ctx.fillStyle = '#06b6d4';
    ctx.fillRect(0, 0, 4, 512);
    ctx.fillStyle = '#a855f7';
    ctx.fillRect(252, 0, 4, 512);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = maxAnisotropy;
    this.disposables.push(texture);
    return texture;
  }

  private buildGroundCityGrid(maxAnisotropy: number): void {
    const geo = new THREE.PlaneGeometry(2400, 2400);
    geo.rotateX(-Math.PI / 2);
    const tex = this.createGridFloorTexture(maxAnisotropy);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.72,
      metalness: 0.25,
    });
    const ground = new THREE.Mesh(geo, mat);
    ground.position.set(120, -0.08, -30);
    ground.receiveShadow = true;
    this.group.add(ground);
    this.disposables.push(geo, mat);
  }

  private buildRoadSurface(maxAnisotropy: number): void {
    const N = this.samples.length;
    const positions = new Float32Array((N + 1) * 2 * 3);
    const normals = new Float32Array((N + 1) * 2 * 3);
    const uvs = new Float32Array((N + 1) * 2 * 2);
    const indices: number[] = [];

    for (let i = 0; i <= N; i++) {
      const sample = this.samples[i % N];
      const leftPos = sample.position.clone().addScaledVector(sample.right, -this.halfWidth);
      const rightPos = sample.position.clone().addScaledVector(sample.right, this.halfWidth);

      const vIdx = i * 2;
      positions[vIdx * 3] = leftPos.x;
      positions[vIdx * 3 + 1] = 0.02;
      positions[vIdx * 3 + 2] = leftPos.z;

      positions[(vIdx + 1) * 3] = rightPos.x;
      positions[(vIdx + 1) * 3 + 1] = 0.02;
      positions[(vIdx + 1) * 3 + 2] = rightPos.z;

      normals[vIdx * 3] = 0;
      normals[vIdx * 3 + 1] = 1;
      normals[vIdx * 3 + 2] = 0;
      normals[(vIdx + 1) * 3] = 0;
      normals[(vIdx + 1) * 3 + 1] = 1;
      normals[(vIdx + 1) * 3 + 2] = 0;

      const vCoord = i / N;
      uvs[vIdx * 2] = 0;
      uvs[vIdx * 2 + 1] = vCoord;
      uvs[(vIdx + 1) * 2] = 1;
      uvs[(vIdx + 1) * 2 + 1] = vCoord;

      if (i < N) {
        const a = vIdx;
        const b = vIdx + 1;
        const c = vIdx + 2;
        const d = vIdx + 3;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    const asphaltTex = this.createAsphaltTexture(maxAnisotropy);
    const mat = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.45,
      metalness: 0.15,
    });

    const roadMesh = new THREE.Mesh(geo, mat);
    roadMesh.receiveShadow = true;
    this.group.add(roadMesh);
    this.disposables.push(geo, mat);
  }

  private buildCurbsAndBarriers(): void {
    const N = this.samples.length;

    const buildWallRibbon = (
      sideSign: number,
      innerDist: number,
      outerDist: number,
      height: number,
      baseY: number,
      mat: THREE.Material,
    ) => {
      const positions = new Float32Array((N + 1) * 4 * 3);
      const indices: number[] = [];

      for (let i = 0; i <= N; i++) {
        const s = this.samples[i % N];
        const pInBot = s.position.clone().addScaledVector(s.right, sideSign * innerDist);
        const pInTop = pInBot.clone();
        const pOutTop = s.position.clone().addScaledVector(s.right, sideSign * outerDist);
        const pOutBot = pOutTop.clone();

        pInBot.y = baseY;
        pInTop.y = baseY + height;
        pOutTop.y = baseY + height;
        pOutBot.y = baseY;

        const base = i * 4;
        const pts = [pInBot, pInTop, pOutTop, pOutBot];
        for (let k = 0; k < 4; k++) {
          positions[(base + k) * 3] = pts[k].x;
          positions[(base + k) * 3 + 1] = pts[k].y;
          positions[(base + k) * 3 + 2] = pts[k].z;
        }

        if (i < N) {
          const next = (i + 1) * 4;
          for (let face = 0; face < 3; face++) {
            const a = base + face;
            const b = base + face + 1;
            const c = next + face;
            const d = next + face + 1;
            if (sideSign > 0) {
              indices.push(a, b, c, b, d, c);
            } else {
              indices.push(a, c, b, b, c, d);
            }
          }
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.disposables.push(geo);
    };

    const barrierMat = new THREE.MeshStandardMaterial({
      color: 0x161d33,
      roughness: 0.65,
      metalness: 0.55,
    });
    const neonRailCyanMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.5,
      roughness: 0.25,
      metalness: 0.2,
    });
    const neonRailPurpleMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0x9333ea,
      emissiveIntensity: 1.4,
      roughness: 0.25,
      metalness: 0.2,
    });
    this.disposables.push(barrierMat, neonRailCyanMat, neonRailPurpleMat);

    // Left and right solid guard walls
    buildWallRibbon(-1, this.halfWidth + 0.3, this.halfWidth + 1.3, 1.05, 0.0, barrierMat);
    buildWallRibbon(1, this.halfWidth + 0.3, this.halfWidth + 1.3, 1.05, 0.0, barrierMat);

    // Glowing neon light rails mounted atop barriers
    buildWallRibbon(-1, this.halfWidth + 0.25, this.halfWidth + 0.48, 0.18, 0.72, neonRailCyanMat);
    buildWallRibbon(1, this.halfWidth + 0.25, this.halfWidth + 0.48, 0.18, 0.72, neonRailPurpleMat);
  }

  private buildStartFinishGantry(): void {
    const startSample = this.samples[0];
    const gantry = new THREE.Group();
    gantry.position.copy(startSample.position);
    const angle = Math.atan2(-startSample.tangent.x, -startSample.tangent.z);
    gantry.rotation.y = angle;

    // Checkered finish strip on road
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const sq = 32;
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#f8fafc' : '#06b6d4';
        ctx.fillRect(x * sq, y * sq, sq, sq);
      }
    }
    const checkTex = new THREE.CanvasTexture(canvas);
    checkTex.colorSpace = THREE.SRGBColorSpace;
    const lineGeo = new THREE.PlaneGeometry(this.roadWidth - 0.6, 2.4);
    lineGeo.rotateX(-Math.PI / 2);
    const lineMat = new THREE.MeshStandardMaterial({
      map: checkTex,
      emissive: 0x0e7490,
      emissiveIntensity: 0.4,
      roughness: 0.4,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const lineMesh = new THREE.Mesh(lineGeo, lineMat);
    lineMesh.position.y = 0.04;
    gantry.add(lineMesh);

    // Twin overhead pylons + arch beam
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.35,
      metalness: 0.8,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });

    const pillarGeo = new THREE.BoxGeometry(1.2, 9.5, 1.4);
    const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
    leftPillar.position.set(-this.halfWidth - 1.1, 4.75, 0);
    leftPillar.castShadow = true;
    const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
    rightPillar.position.set(this.halfWidth + 1.1, 4.75, 0);
    rightPillar.castShadow = true;

    const beamGeo = new THREE.BoxGeometry(this.roadWidth + 4.2, 1.6, 1.6);
    const topBeam = new THREE.Mesh(beamGeo, pillarMat);
    topBeam.position.set(0, 9.2, 0);

    const signGeo = new THREE.BoxGeometry(this.roadWidth + 1.2, 0.9, 1.72);
    const signBar = new THREE.Mesh(signGeo, glowMat);
    signBar.position.set(0, 9.2, 0);

    // Racing start light pods (5 red/green signal lights)
    const podGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.4, 16);
    podGeo.rotateX(Math.PI / 2);
    const podMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.8,
    });
    for (let i = -2; i <= 2; i++) {
      const pod = new THREE.Mesh(podGeo, podMat);
      pod.position.set(i * 2.1, 7.9, 0);
      gantry.add(pod);
    }

    gantry.add(leftPillar, rightPillar, topBeam, signBar);
    this.group.add(gantry);
    this.disposables.push(checkTex, lineGeo, lineMat, pillarMat, glowMat, pillarGeo, beamGeo, signGeo, podGeo, podMat);
  }

  private buildCheckpoints(): void {
    // 4 checkpoints spaced around the loop (at 20%, 42%, 65%, 85%)
    const fractions = [0.2, 0.42, 0.65, 0.85];
    const archMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.4,
      metalness: 0.75,
    });
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x3b82f6,
      emissiveIntensity: 1.8,
      roughness: 0.25,
    });
    const pillarGeo = new THREE.BoxGeometry(0.65, 7.2, 0.75);
    const topGeo = new THREE.BoxGeometry(this.roadWidth + 2.6, 0.55, 0.65);

    this.disposables.push(archMat, ringMat, pillarGeo, topGeo);

    fractions.forEach((frac, idx) => {
      const sIdx = Math.floor(frac * this.samples.length) % this.samples.length;
      const sample = this.samples[sIdx];

      this.checkpoints.push({
        index: idx,
        progress: frac,
        position: sample.position.clone(),
        tangent: sample.tangent.clone(),
      });

      const gate = new THREE.Group();
      gate.position.copy(sample.position);
      gate.rotation.y = Math.atan2(-sample.tangent.x, -sample.tangent.z);

      const pL = new THREE.Mesh(pillarGeo, archMat);
      pL.position.set(-this.halfWidth - 0.8, 3.6, 0);
      const pR = new THREE.Mesh(pillarGeo, archMat);
      pR.position.set(this.halfWidth + 0.8, 3.6, 0);
      const top = new THREE.Mesh(topGeo, ringMat);
      top.position.set(0, 7.1, 0);

      gate.add(pL, pR, top);
      this.group.add(gate);
    });
  }

  private buildBoostPads(): void {
    // 3 glowing nitro boost pads along straights/exits
    const padConfigs = [
      { progress: 0.08, lateralOffset: -3.2 },
      { progress: 0.49, lateralOffset: 2.5 },
      { progress: 0.76, lateralOffset: -2.0 },
    ];

    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#082f49';
    ctx.fillRect(0, 0, 128, 256);
    ctx.fillStyle = '#22d3ee';
    for (let y = 30; y < 230; y += 64) {
      ctx.beginPath();
      ctx.moveTo(64, y);
      ctx.lineTo(116, y + 34);
      ctx.lineTo(96, y + 48);
      ctx.lineTo(64, y + 24);
      ctx.lineTo(32, y + 48);
      ctx.lineTo(12, y + 34);
      ctx.closePath();
      ctx.fill();
    }
    const padTex = new THREE.CanvasTexture(canvas);
    padTex.colorSpace = THREE.SRGBColorSpace;
    const padGeo = new THREE.PlaneGeometry(3.8, 8.5);
    padGeo.rotateX(-Math.PI / 2);
    const padMat = new THREE.MeshStandardMaterial({
      map: padTex,
      emissive: 0x06b6d4,
      emissiveMap: padTex,
      emissiveIntensity: 2.2,
      roughness: 0.2,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.disposables.push(padTex, padGeo, padMat);

    for (const cfg of padConfigs) {
      const sIdx = Math.floor(cfg.progress * this.samples.length) % this.samples.length;
      const sample = this.samples[sIdx];
      const pos = sample.position.clone().addScaledVector(sample.right, cfg.lateralOffset);
      pos.y = 0.05;

      const mesh = new THREE.Mesh(padGeo, padMat);
      mesh.position.copy(pos);
      mesh.rotation.y = Math.atan2(-sample.tangent.x, -sample.tangent.z);
      this.group.add(mesh);

      this.boostPads.push({
        progress: cfg.progress,
        lateralOffset: cfg.lateralOffset,
        position: pos,
        tangent: sample.tangent.clone(),
        radius: 4.5,
      });
    }
  }

  private buildStreetLights(): void {
    const step = 12;
    const count = Math.floor(this.samples.length / step) * 2;
    const poleGeo = new THREE.CylinderGeometry(0.14, 0.2, 6.2, 8);
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.8,
    });
    const bulbGeo = new THREE.BoxGeometry(1.6, 0.22, 0.45);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.0,
    });

    this.lightPylonsMesh = new THREE.InstancedMesh(poleGeo, poleMat, count);
    this.lightBulbsMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, count);

    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let i = 0; i < this.samples.length; i += step) {
      const s = this.samples[i];
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);

      for (const side of [-1, 1]) {
        if (idx >= count) break;
        const basePos = s.position.clone().addScaledVector(s.right, side * (this.halfWidth + 2.0));
        dummy.position.set(basePos.x, 3.1, basePos.z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        this.lightPylonsMesh.setMatrixAt(idx, dummy.matrix);

        const bulbPos = s.position.clone().addScaledVector(s.right, side * (this.halfWidth + 1.2));
        dummy.position.set(bulbPos.x, 6.2, bulbPos.z);
        dummy.updateMatrix();
        this.lightBulbsMesh.setMatrixAt(idx, dummy.matrix);
        idx++;
      }
    }

    this.lightPylonsMesh.instanceMatrix.needsUpdate = true;
    this.lightBulbsMesh.instanceMatrix.needsUpdate = true;
    this.lightPylonsMesh.computeBoundingSphere();
    this.lightBulbsMesh.computeBoundingSphere();
    this.group.add(this.lightPylonsMesh, this.lightBulbsMesh);
    this.disposables.push(poleGeo, poleMat, bulbGeo, bulbMat);
  }

  private buildSkyline(maxAnisotropy: number, quality: GraphicsQuality): void {
    const buildingCount = quality === 'low' ? 75 : quality === 'medium' ? 120 : 165;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const tex = this.createBuildingTexture(maxAnisotropy);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: 0xffffff,
      emissiveIntensity: 0.75,
      roughness: 0.55,
      metalness: 0.4,
    });

    const mesh = new THREE.InstancedMesh(geo, mat, buildingCount);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    // Deterministic seeded PRNG so skyline never shifts awkwardly
    let seed = 133742;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    let placed = 0;
    let attempts = 0;
    while (placed < buildingCount && attempts < 1200) {
      attempts++;
      const x = -280 + rand() * 760;
      const z = -480 + rand() * 900;

      // Ensure building stays safely outside the track + barrier buffer
      const query = this.getClosestTrackPoint(x, z);
      if (query.distanceFromCenter < this.halfWidth + 20) continue;

      const w = 14 + rand() * 24;
      const d = 14 + rand() * 24;
      const h = 28 + Math.pow(rand(), 1.3) * 115;

      dummy.position.set(x, h * 0.5, z);
      dummy.rotation.set(0, rand() * Math.PI * 0.5, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      mesh.setMatrixAt(placed, dummy.matrix);

      // Subtle tint variation across cyan / electric blue / violet towers
      const hue = 0.54 + rand() * 0.22;
      color.setHSL(hue, 0.55, 0.72);
      mesh.setColorAt(placed, color);
      placed++;
    }

    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();

    this.skyBuildingsMesh = mesh;
    this.group.add(mesh);
    this.disposables.push(geo, mat);
  }

  public getClosestTrackPoint(x: number, z: number): TrackQueryResult {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    for (let i = 0; i < this.samples.length; i++) {
      const p = this.samples[i].position;
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }

    const s = this.samples[bestIdx];
    const dx = x - s.position.x;
    const dz = z - s.position.z;
    const signedOffset = dx * s.right.x + dz * s.right.z;

    return {
      sampleIndex: bestIdx,
      pointOnTrack: s.position,
      tangent: s.tangent,
      right: s.right,
      signedOffset,
      distanceFromCenter: Math.sqrt(bestDistSq),
      progress: s.progress,
      s: s.s,
    };
  }

  public getSampleAtProgress(progress: number): TrackSample {
    const wrapped = ((progress % 1) + 1) % 1;
    const idx = Math.floor(wrapped * this.samples.length) % this.samples.length;
    return this.samples[idx];
  }

  public dispose(): void {
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables = [];
  }
}
