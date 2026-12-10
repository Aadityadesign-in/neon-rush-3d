import * as THREE from 'three';
import { RacerPhysicsState } from './Physics';
import { Vehicle } from './Vehicle';

export type CameraMode = 'chase' | 'cockpit';

const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _cockpitWorldPos = new THREE.Vector3();

export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  public mode: CameraMode = 'chase';

  private readonly smoothPos = new THREE.Vector3(0, 5, 16);
  private readonly smoothTarget = new THREE.Vector3(0, 1.2, 0);
  private shakeAmount = 0;
  private attractAngle = 0.45;
  private initialized = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(64, aspect, 0.2, 1100);
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public toggleMode(playerVehicle: Vehicle): CameraMode {
    this.mode = this.mode === 'chase' ? 'cockpit' : 'chase';
    playerVehicle.setCockpitMode(this.mode === 'cockpit');
    return this.mode;
  }

  public setMode(mode: CameraMode, playerVehicle: Vehicle): void {
    this.mode = mode;
    playerVehicle.setCockpitMode(mode === 'cockpit');
  }

  public addShake(intensity: number): void {
    this.shakeAmount = Math.min(0.65, this.shakeAmount + intensity * 0.45);
  }

  public snapToCar(state: RacerPhysicsState): void {
    _forward.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
    this.smoothPos
      .copy(state.position)
      .addScaledVector(_forward, -8.2)
      .add(new THREE.Vector3(0, 3.4, 0));
    this.smoothTarget
      .copy(state.position)
      .addScaledVector(_forward, 10)
      .add(new THREE.Vector3(0, 1.1, 0));
    this.camera.position.copy(this.smoothPos);
    this.camera.lookAt(this.smoothTarget);
    this.initialized = true;
  }

  public updateAttract(targetPos: THREE.Vector3, dt: number): void {
    this.attractAngle += dt * 0.22;
    const radius = 9.2;
    _desiredPos.set(
      targetPos.x + Math.sin(this.attractAngle) * radius,
      targetPos.y + 3.1 + Math.sin(this.attractAngle * 1.7) * 0.35,
      targetPos.z + Math.cos(this.attractAngle) * radius,
    );
    _desiredTarget.set(targetPos.x, targetPos.y + 0.85, targetPos.z);

    if (!this.initialized) {
      this.smoothPos.copy(_desiredPos);
      this.smoothTarget.copy(_desiredTarget);
      this.initialized = true;
    } else {
      this.smoothPos.lerp(_desiredPos, 1 - Math.exp(-4 * dt));
      this.smoothTarget.lerp(_desiredTarget, 1 - Math.exp(-5 * dt));
    }

    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 6, dt);
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.smoothPos);
    this.camera.lookAt(this.smoothTarget);
  }

  public updateGameplay(
    state: RacerPhysicsState,
    vehicle: Vehicle,
    dt: number,
  ): void {
    const safeDt = Math.min(dt, 0.05);
    _forward.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
    _right.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));

    // Decay camera shake
    this.shakeAmount = THREE.MathUtils.damp(this.shakeAmount, 0, 10, safeDt);
    const sx = (Math.random() - 0.5) * this.shakeAmount;
    const sy = (Math.random() - 0.5) * this.shakeAmount * 0.7;

    if (this.mode === 'cockpit') {
      vehicle.group.updateMatrixWorld(true);
      vehicle.cockpitAnchor.getWorldPosition(_cockpitWorldPos);

      this.camera.position.copy(_cockpitWorldPos);
      this.camera.position.x += sx * 0.35;
      this.camera.position.y += sy * 0.35;

      _desiredTarget
        .copy(_cockpitWorldPos)
        .addScaledVector(_forward, 24)
        .addScaledVector(_right, state.steerAngle * 1.8);
      _desiredTarget.y -= 0.65;

      this.camera.lookAt(_desiredTarget);

      const targetFov = 72 + (state.isNitroActive ? 10 : 0) + Math.min(8, state.speedKmh * 0.025);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, safeDt);
      this.camera.updateProjectionMatrix();
      return;
    }

    // Third-person chase view
    const speedRatio = THREE.MathUtils.clamp(Math.abs(state.speed) / 85, 0, 1);
    const chaseDist = 7.6 + (state.isNitroActive ? 1.0 : 0) - speedRatio * 0.6;
    const chaseHeight = 3.15 + speedRatio * 0.25;

    _desiredPos
      .copy(state.position)
      .addScaledVector(_forward, -chaseDist)
      .addScaledVector(_right, -state.steerAngle * 1.4);
    _desiredPos.y += chaseHeight;

    _desiredTarget.copy(state.position).addScaledVector(_forward, 11);
    _desiredTarget.y += 1.05;

    const posDamp = 1 - Math.exp(-10.5 * safeDt);
    const lookDamp = 1 - Math.exp(-14.0 * safeDt);
    this.smoothPos.lerp(_desiredPos, posDamp);
    this.smoothTarget.lerp(_desiredTarget, lookDamp);

    this.camera.position.copy(this.smoothPos);
    this.camera.position.x += sx;
    this.camera.position.y += sy;
    this.camera.lookAt(this.smoothTarget);

    const targetFov = 62 + speedRatio * 14 + (state.isNitroActive ? 8 : 0);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, safeDt);
    this.camera.updateProjectionMatrix();
  }
}
