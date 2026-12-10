import * as THREE from 'three';
import { ControlInputState } from './Controls';
import { RacerPhysicsState } from './Physics';
import { Track, TrackQueryResult } from './Track';

export interface AIConfig {
  name: string;
  baseSpeedFactor: number; // 0.86 .. 0.98
  preferredLane: number; // -5 .. +5 meters
  lookaheadDist: number;
  aggression: number;
}

const _toTarget = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _forward = new THREE.Vector3();

export class AIController {
  private readonly config: AIConfig;
  private laneOffset: number;
  private laneSwitchTimer = 0;

  constructor(config: AIConfig) {
    this.config = config;
    this.laneOffset = config.preferredLane;
  }

  public computeInput(
    state: RacerPhysicsState,
    track: Track,
    query: TrackQueryResult,
    otherRacers: RacerPhysicsState[],
    dt: number,
  ): ControlInputState {
    this.laneSwitchTimer -= dt;

    // Check if another car is directly ahead in our lane; if so, shift lane to overtake
    if (this.laneSwitchTimer <= 0) {
      let desiredLane = this.config.preferredLane;
      _forward.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));

      for (const other of otherRacers) {
        if (other === state) continue;
        const dx = other.position.x - state.position.x;
        const dz = other.position.z - state.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 14 && dist > 0.1) {
          const dotFwd = (dx * _forward.x + dz * _forward.z) / dist;
          if (dotFwd > 0.72) {
            const otherRight =
              (other.position.x - query.pointOnTrack.x) * query.right.x +
              (other.position.z - query.pointOnTrack.z) * query.right.z;
            desiredLane = otherRight > 0 ? -5.5 : 5.5;
            this.laneSwitchTimer = 1.4;
            break;
          }
        }
      }
      this.laneOffset = THREE.MathUtils.damp(this.laneOffset, desiredLane, 3.2, dt);
    }

    // Lookahead waypoint along track spline
    const lookProgress = query.progress + this.config.lookaheadDist / track.totalLength;
    const lookSample = track.getSampleAtProgress(lookProgress);

    // Far lookahead to detect upcoming sharp turns
    const farProgress = query.progress + 52 / track.totalLength;
    const farSample = track.getSampleAtProgress(farProgress);
    const cornerDot = THREE.MathUtils.clamp(query.tangent.dot(farSample.tangent), -1, 1);
    const cornerSeverity = 1 - cornerDot; // 0 = straight, >0.2 = curve

    _targetPos
      .copy(lookSample.position)
      .addScaledVector(lookSample.right, this.laneOffset);

    _toTarget.subVectors(_targetPos, state.position);
    _toTarget.y = 0;

    const targetYaw = Math.atan2(-_toTarget.x, -_toTarget.z);
    const angleDiff = Math.atan2(
      Math.sin(targetYaw - state.yaw),
      Math.cos(targetYaw - state.yaw),
    );

    const steer = THREE.MathUtils.clamp(angleDiff * 2.2, -1, 1);

    // Speed control for corners vs straightaways
    const desiredSpeedRatio =
      cornerSeverity > 0.22
        ? 0.62 * this.config.baseSpeedFactor
        : cornerSeverity > 0.08
          ? 0.84 * this.config.baseSpeedFactor
          : this.config.baseSpeedFactor;

    const targetSpeed = 72 * desiredSpeedRatio;
    let throttle = 1;
    let brake = 0;

    if (state.speed > targetSpeed + 6) {
      throttle = 0;
      brake = 0.55;
    } else if (state.speed > targetSpeed) {
      throttle = 0.35;
    }

    const useNitro =
      cornerSeverity < 0.04 &&
      Math.abs(angleDiff) < 0.14 &&
      state.nitro > 45 &&
      state.speed > 40;

    return {
      throttle,
      brake,
      steer,
      handbrake: Math.abs(angleDiff) > 0.72 && state.speed > 34,
      nitro: useNitro,
    };
  }
}
