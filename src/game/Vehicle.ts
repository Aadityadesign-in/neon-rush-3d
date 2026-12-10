import * as THREE from 'three';

export interface VehicleAppearance {
  primaryColor: number;
  accentColor: number;
  label: string;
}

export class Vehicle {
  public readonly group = new THREE.Group();
  public readonly bodyGroup = new THREE.Group();
  public readonly cockpitAnchor = new THREE.Object3D();

  private readonly frontLeftKnuckle = new THREE.Group();
  private readonly frontRightKnuckle = new THREE.Group();
  private readonly wheels: THREE.Group[] = [];
  private readonly brakeLights: THREE.MeshStandardMaterial;
  private readonly nitroFlames: THREE.Mesh[] = [];
  private readonly nitroMat: THREE.MeshBasicMaterial;
  private readonly steeringYoke = new THREE.Group();
  private readonly canopyMesh: THREE.Mesh;
  private readonly shadowPlane: THREE.Mesh;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private wheelSpin = 0;

  constructor(appearance: VehicleAppearance) {
    // 1. Soft radial contact shadow grounded at y = 0.03
    const shadowTex = this.createRadialShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(3.4, 5.8);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });
    this.shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowPlane.position.y = 0.035;
    this.group.add(this.shadowPlane);
    this.disposables.push(shadowTex, shadowGeo, shadowMat);

    // Body group floats slightly above wheel axle for pitch/roll suspension feedback
    this.bodyGroup.position.y = 0.34;
    this.group.add(this.bodyGroup);

    // Materials (with >=0.25 roughness contrast between clearcoat body and matte carbon aero)
    const bodyPaint = new THREE.MeshPhysicalMaterial({
      color: appearance.primaryColor,
      metalness: 0.82,
      roughness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const carbonMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.25,
      roughness: 0.78,
    });
    const neonTrimMat = new THREE.MeshStandardMaterial({
      color: appearance.accentColor,
      emissive: appearance.accentColor,
      emissiveIntensity: 2.0,
      roughness: 0.2,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x091326,
      metalness: 0.1,
      roughness: 0.06,
      transparent: true,
      opacity: 0.68,
      clearcoat: 1.0,
    });
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 3.0,
    });
    this.brakeLights = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xe11d48,
      emissiveIntensity: 1.4,
    });
    this.nitroMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.0,
    });

    this.disposables.push(
      bodyPaint,
      carbonMat,
      neonTrimMat,
      glassMat,
      headlightMat,
      this.brakeLights,
      this.nitroMat,
    );

    // 2. Primary Silhouette: Sculpted Beveled Side-Profile Extrude Hull (facing -Z)
    const sideProfile = new THREE.Shape();
    sideProfile.moveTo(-2.35, 0.02); // front nose bottom
    sideProfile.lineTo(-2.35, 0.24); // front splitter lip
    sideProfile.lineTo(-1.45, 0.48); // sleek nose hood
    sideProfile.lineTo(-0.55, 0.62); // cowl
    sideProfile.lineTo(0.15, 0.92); // roofline peak
    sideProfile.lineTo(1.25, 0.86); // fastback
    sideProfile.lineTo(2.15, 0.64); // rear deck
    sideProfile.lineTo(2.28, 0.14); // rear diffuser tail
    sideProfile.lineTo(1.9, 0.02);
    sideProfile.closePath();

    const hullGeo = new THREE.ExtrudeGeometry(sideProfile, {
      depth: 1.62,
      bevelEnabled: true,
      bevelThickness: 0.1,
      bevelSize: 0.08,
      bevelSegments: 3,
    });
    // Extrude is in XY plane extruded along +Z; rotate so X becomes -Z (forward) and Z becomes X (width)
    hullGeo.translate(0, 0, -0.81);
    hullGeo.rotateY(-Math.PI / 2);
    const hullMesh = new THREE.Mesh(hullGeo, bodyPaint);
    hullMesh.castShadow = true;
    hullMesh.receiveShadow = true;
    this.bodyGroup.add(hullMesh);
    this.disposables.push(hullGeo);

    // 3. Lower Aero Splitter, Side Skirts & Rear Diffuser (Matte Carbon)
    const splitterGeo = new THREE.BoxGeometry(2.02, 0.1, 4.78);
    const splitter = new THREE.Mesh(splitterGeo, carbonMat);
    splitter.position.set(0, 0.04, 0.02);
    splitter.castShadow = true;
    this.bodyGroup.add(splitter);

    const diffuserGeo = new THREE.BoxGeometry(1.75, 0.24, 0.55);
    const diffuser = new THREE.Mesh(diffuserGeo, carbonMat);
    diffuser.position.set(0, 0.14, 2.15);
    this.bodyGroup.add(diffuser);

    // 4. Sculpted Glazed Canopy / Windshield (hidden in 1st-person cockpit mode)
    const canopyGeo = new THREE.BoxGeometry(1.36, 0.44, 1.92);
    this.canopyMesh = new THREE.Mesh(canopyGeo, glassMat);
    this.canopyMesh.position.set(0, 0.77, 0.18);
    this.bodyGroup.add(this.canopyMesh);

    // 5. Rear GT Wing + Struts
    const wingGeo = new THREE.BoxGeometry(2.06, 0.07, 0.42);
    const wing = new THREE.Mesh(wingGeo, carbonMat);
    wing.position.set(0, 1.06, 2.08);
    wing.rotation.x = 0.08;
    wing.castShadow = true;
    this.bodyGroup.add(wing);

    const endplateGeo = new THREE.BoxGeometry(0.06, 0.26, 0.52);
    const endL = new THREE.Mesh(endplateGeo, neonTrimMat);
    endL.position.set(-1.03, 1.03, 2.08);
    const endR = new THREE.Mesh(endplateGeo, neonTrimMat);
    endR.position.set(1.03, 1.03, 2.08);

    const strutGeo = new THREE.BoxGeometry(0.08, 0.42, 0.22);
    const strutL = new THREE.Mesh(strutGeo, carbonMat);
    strutL.position.set(-0.56, 0.84, 2.05);
    const strutR = new THREE.Mesh(strutGeo, carbonMat);
    strutR.position.set(0.56, 0.84, 2.05);
    this.bodyGroup.add(endL, endR, strutL, strutR);

    // 6. Neon Side Skirt Trim Strips & Hood Accent Vent
    const trimGeo = new THREE.BoxGeometry(0.06, 0.06, 3.6);
    const trimL = new THREE.Mesh(trimGeo, neonTrimMat);
    trimL.position.set(-1.02, 0.09, 0.02);
    const trimR = new THREE.Mesh(trimGeo, neonTrimMat);
    trimR.position.set(1.02, 0.09, 0.02);

    const hoodStripGeo = new THREE.BoxGeometry(0.76, 0.03, 1.25);
    const hoodVent = new THREE.Mesh(hoodStripGeo, carbonMat);
    hoodVent.position.set(0, 0.54, -1.25);
    this.bodyGroup.add(trimL, trimR, hoodVent);

    // 7. LED Headlight Blades & Rear Tail Light Bar
    const hlGeo = new THREE.BoxGeometry(0.46, 0.08, 0.14);
    const hlL = new THREE.Mesh(hlGeo, headlightMat);
    hlL.position.set(-0.66, 0.34, -2.35);
    const hlR = new THREE.Mesh(hlGeo, headlightMat);
    hlR.position.set(0.66, 0.34, -2.35);

    const tailGeo = new THREE.BoxGeometry(1.66, 0.09, 0.1);
    const tailBar = new THREE.Mesh(tailGeo, this.brakeLights);
    tailBar.position.set(0, 0.52, 2.31);
    this.bodyGroup.add(hlL, hlR, tailBar);

    // 8. Twin Exhaust Thrusters & Animated Nitro Cones
    const exhaustGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.22, 12);
    exhaustGeo.rotateX(Math.PI / 2);
    const flameGeo = new THREE.ConeGeometry(0.14, 1.25, 12);
    flameGeo.rotateX(Math.PI / 2);
    flameGeo.translate(0, 0, 0.65);

    for (const xOff of [-0.36, 0.36]) {
      const nozzle = new THREE.Mesh(exhaustGeo, carbonMat);
      nozzle.position.set(xOff, 0.23, 2.34);
      const flame = new THREE.Mesh(flameGeo, this.nitroMat);
      flame.position.set(xOff, 0.23, 2.38);
      flame.visible = false;
      this.nitroFlames.push(flame);
      this.bodyGroup.add(nozzle, flame);
    }

    // 9. Interior Cockpit Steering Yoke & Anchor (visible in 1st-person view)
    this.cockpitAnchor.position.set(0, 0.84, -0.15);
    this.bodyGroup.add(this.cockpitAnchor);

    const dashGeo = new THREE.BoxGeometry(0.95, 0.12, 0.25);
    const dash = new THREE.Mesh(dashGeo, carbonMat);
    dash.position.set(0, 0.62, -0.58);
    this.bodyGroup.add(dash);

    const yokeBarGeo = new THREE.BoxGeometry(0.36, 0.05, 0.05);
    const yokeBar = new THREE.Mesh(yokeBarGeo, carbonMat);
    const yokeLedGeo = new THREE.BoxGeometry(0.18, 0.025, 0.06);
    const yokeLed = new THREE.Mesh(yokeLedGeo, neonTrimMat);
    yokeLed.position.y = 0.03;
    this.steeringYoke.add(yokeBar, yokeLed);
    this.steeringYoke.position.set(0, 0.68, -0.45);
    this.steeringYoke.rotation.x = -0.35;
    this.bodyGroup.add(this.steeringYoke);

    this.disposables.push(
      splitterGeo,
      diffuserGeo,
      canopyGeo,
      wingGeo,
      endplateGeo,
      strutGeo,
      trimGeo,
      hoodStripGeo,
      hlGeo,
      tailGeo,
      exhaustGeo,
      flameGeo,
      dashGeo,
      yokeBarGeo,
      yokeLedGeo,
    );

    // 10. Four Wheel Assemblies (front two inside steering knuckles)
    this.buildWheels(carbonMat, neonTrimMat);
  }

  private buildWheels(tireMat: THREE.Material, rimAccentMat: THREE.Material): void {
    const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 20);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.31, 12);
    rimGeo.rotateZ(Math.PI / 2);
    const hubRingGeo = new THREE.TorusGeometry(0.21, 0.02, 8, 18);
    hubRingGeo.rotateY(Math.PI / 2);

    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.9,
      roughness: 0.2,
    });
    this.disposables.push(tireGeo, rimGeo, hubRingGeo, rimMat);

    const wheelSpecs = [
      { x: -0.98, z: -1.42, front: true, knuckle: this.frontLeftKnuckle },
      { x: 0.98, z: -1.42, front: true, knuckle: this.frontRightKnuckle },
      { x: -1.0, z: 1.44, front: false, knuckle: null },
      { x: 1.0, z: 1.44, front: false, knuckle: null },
    ];

    for (const spec of wheelSpecs) {
      const wheelSpinGroup = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.castShadow = true;
      const rim = new THREE.Mesh(rimGeo, rimMat);
      const ringOut = new THREE.Mesh(hubRingGeo, rimAccentMat);
      ringOut.position.x = spec.x < 0 ? -0.15 : 0.15;

      wheelSpinGroup.add(tire, rim, ringOut);
      this.wheels.push(wheelSpinGroup);

      if (spec.knuckle) {
        spec.knuckle.position.set(spec.x, 0.36, spec.z);
        spec.knuckle.add(wheelSpinGroup);
        this.group.add(spec.knuckle);
      } else {
        wheelSpinGroup.position.set(spec.x, 0.36, spec.z);
        this.group.add(wheelSpinGroup);
      }
    }
  }

  private createRadialShadowTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 62);
    grad.addColorStop(0, 'rgba(2, 6, 23, 0.92)');
    grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.55)');
    grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public setCockpitMode(isCockpit: boolean): void {
    this.canopyMesh.visible = !isCockpit;
  }

  public updateVisuals(params: {
    dt: number;
    forwardSpeed: number;
    steerAngle: number;
    isBraking: boolean;
    isNitro: boolean;
    lateralAccel: number;
    longAccel: number;
  }): void {
    const { dt, forwardSpeed, steerAngle, isBraking, isNitro, lateralAccel, longAccel } = params;

    // Wheel rotation
    this.wheelSpin -= (forwardSpeed * dt) / 0.36;
    for (const w of this.wheels) {
      w.rotation.x = this.wheelSpin;
    }

    // Front wheel steering knuckle + cockpit steering yoke
    const visualSteer = THREE.MathUtils.clamp(steerAngle, -0.55, 0.55);
    this.frontLeftKnuckle.rotation.y = visualSteer;
    this.frontRightKnuckle.rotation.y = visualSteer;
    this.steeringYoke.rotation.z = visualSteer * 1.4;

    // Suspension pitch & roll damping
    const targetPitch = THREE.MathUtils.clamp(-longAccel * 0.0022, -0.045, 0.045);
    const targetRoll = THREE.MathUtils.clamp(lateralAccel * 0.0028, -0.06, 0.06);
    this.bodyGroup.rotation.x = THREE.MathUtils.damp(this.bodyGroup.rotation.x, targetPitch, 10, dt);
    this.bodyGroup.rotation.z = THREE.MathUtils.damp(this.bodyGroup.rotation.z, targetRoll, 10, dt);

    // Brake light intensity
    this.brakeLights.emissiveIntensity = isBraking ? 4.2 : 1.3;

    // Nitro exhaust flames
    this.nitroMat.opacity = isNitro ? 0.78 + Math.random() * 0.22 : 0;
    for (const flame of this.nitroFlames) {
      flame.visible = isNitro;
      if (isNitro) {
        const len = 0.85 + Math.random() * 0.65;
        flame.scale.set(1, 1, len);
      }
    }
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}
