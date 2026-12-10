import * as THREE from 'three';
import { ControlInputState } from './Controls';

export interface RacerPhysicsState {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number; // Radians; 0 faces -Z
  angularVelocity: number;
  speed: number; // Signed forward speed (m/s)
  speedKmh: number;
  nitro: number; // 0..100
  isNitroActive: boolean;
  isDrifting: boolean;
  isBraking: boolean;
  steerAngle: number;
  lateralAccel: number;
  longAccel: number;
  boostPadTimer: number;
}

export interface PhysicsTuning {
  maxSpeed: number; // m/s (e.g. 72 m/s ~ 259 km/h)
  nitroMaxSpeed: number; // m/s (e.g. 92 m/s ~ 331 km/h)
  accelForce: number;
  brakeForce: number;
  reverseMaxSpeed: number;
  turnRate: number;
}

export const DEFAULT_PHYSICS_TUNING: PhysicsTuning = {
  maxSpeed: 72,
  nitroMaxSpeed: 92,
  accelForce: 40,
  brakeForce: 62,
  reverseMaxSpeed: 22,
  turnRate: 2.35,
};

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();

export function createPhysicsState(x = 0, z = 0, yaw = 0): RacerPhysicsState {
  return {
    position: new THREE.Vector3(x, 0, z),
    velocity: new THREE.Vector3(0, 0, 0),
    yaw,
    angularVelocity: 0,
    speed: 0,
    speedKmh: 0,
    nitro: 100,
    isNitroActive: false,
    isDrifting: false,
    isBraking: false,
    steerAngle: 0,
    lateralAccel: 0,
    longAccel: 0,
    boostPadTimer: 0,
  };
}

export function stepVehiclePhysics(
  state: RacerPhysicsState,
  input: ControlInputState,
  dt: number,
  tuning: PhysicsTuning = DEFAULT_PHYSICS_TUNING,
  canMove = true,
): void {
  const safeDt = Math.min(dt, 0.05);
  if (safeDt <= 0) return;

  if (state.boostPadTimer > 0) {
    state.boostPadTimer = Math.max(0, state.boostPadTimer - safeDt);
  }

  // Compute local basis from yaw (0 faces -Z)
  _forward.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
  _right.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));

  let forwardVel = state.velocity.dot(_forward);
  let lateralVel = state.velocity.dot(_right);

  const prevForwardVel = forwardVel;

  if (!canMove) {
    state.velocity.set(0, 0, 0);
    state.speed = 0;
    state.speedKmh = 0;
    state.isNitroActive = false;
    state.isDrifting = false;
    state.isBraking = input.brake > 0.1;
    state.steerAngle = input.steer * 0.4;
    state.longAccel = 0;
    state.lateralAccel = 0;
    return;
  }

  // Nitro activation & recharge
  const wantsNitro = input.nitro && state.nitro > 1.5 && input.brake < 0.2;
  const padBoosting = state.boostPadTimer > 0;
  state.isNitroActive = wantsNitro || padBoosting;

  if (wantsNitro) {
    state.nitro = Math.max(0, state.nitro - 28 * safeDt);
  } else {
    // Passive recharge + bonus drift recharge
    const recharge = state.isDrifting ? 15 : 5.5;
    state.nitro = Math.min(100, state.nitro + recharge * safeDt);
  }

  const effectiveMaxSpeed = state.isNitroActive
    ? tuning.nitroMaxSpeed
    : tuning.maxSpeed;
  const effectiveAccel = state.isNitroActive
    ? tuning.accelForce * 1.58
    : tuning.accelForce;

  // Longitudinal acceleration / braking / reverse
  state.isBraking = false;
  if (input.throttle > 0.05) {
    const speedRatio = Math.max(0, forwardVel / effectiveMaxSpeed);
    const torqueCurve = Math.max(0.22, 1.0 - speedRatio * 0.78);
    forwardVel += input.throttle * effectiveAccel * torqueCurve * safeDt;
    if (forwardVel > effectiveMaxSpeed) {
      forwardVel = THREE.MathUtils.damp(forwardVel, effectiveMaxSpeed, 4, safeDt);
    }
  } else if (state.isNitroActive) {
    // Boost pad or nitro surges forward even without throttle
    forwardVel += effectiveAccel * 0.8 * safeDt;
    forwardVel = Math.min(forwardVel, effectiveMaxSpeed);
  }

  if (input.brake > 0.05) {
    if (forwardVel > 1.5) {
      forwardVel -= input.brake * tuning.brakeForce * safeDt;
      state.isBraking = true;
    } else {
      forwardVel -= input.brake * (tuning.accelForce * 0.65) * safeDt;
      forwardVel = Math.max(forwardVel, -tuning.reverseMaxSpeed);
      state.isBraking = true;
    }
  }

  if (input.handbrake && forwardVel > 8) {
    forwardVel -= 14 * safeDt;
    state.isBraking = true;
  }

  // Aerodynamic & rolling resistance when coasting
  if (input.throttle <= 0.05 && input.brake <= 0.05 && !state.isNitroActive) {
    const drag = Math.abs(forwardVel) > 2 ? 0.55 : 3.0;
    forwardVel *= Math.exp(-drag * safeDt);
  }

  // Steering & drift yaw dynamics
  const speedMag = Math.abs(forwardVel);
  const steerDir = forwardVel >= -0.5 ? 1 : -1;
  const speedFactor = THREE.MathUtils.clamp(speedMag / 16, 0, 1);
  // Subtle high-speed turn attenuation for smooth control
  const highSpeedDamp = 1.0 - THREE.MathUtils.clamp((speedMag - 40) / 80, 0, 0.28);

  const isDrifting =
    (input.handbrake || (Math.abs(lateralVel) > 6.5 && speedMag > 26)) &&
    speedMag > 16 &&
    Math.abs(input.steer) > 0.12;
  state.isDrifting = isDrifting;

  const turnMultiplier = isDrifting ? 1.38 : 1.0;
  const targetYawRate =
    input.steer * steerDir * tuning.turnRate * speedFactor * highSpeedDamp * turnMultiplier;

  state.angularVelocity = THREE.MathUtils.damp(state.angularVelocity, targetYawRate, 14, safeDt);
  state.yaw += state.angularVelocity * safeDt;

  // Lateral tire grip (lower grip during handbrake drift so tail slides cleanly)
  const lateralGrip = isDrifting ? 2.6 : 9.2;
  lateralVel *= Math.exp(-lateralGrip * safeDt);

  // Recompute basis after yaw update and reconstruct world velocity
  _forward.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
  _right.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));

  state.velocity
    .copy(_forward)
    .multiplyScalar(forwardVel)
    .addScaledVector(_right, lateralVel);

  state.position.addScaledVector(state.velocity, safeDt);
  state.position.y = 0;

  state.speed = forwardVel;
  state.speedKmh = Math.round(Math.abs(forwardVel) * 3.6);
  state.steerAngle = input.steer * 0.45;
  state.longAccel = (forwardVel - prevForwardVel) / safeDt;
  state.lateralAccel = state.angularVelocity * forwardVel;
}
