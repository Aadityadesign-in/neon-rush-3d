import * as THREE from 'three';
import { RacerPhysicsState } from './Physics';
import { Track, TrackQueryResult } from './Track';

export interface CollisionEvent {
  type: 'wall' | 'car';
  point: THREE.Vector3;
  intensity: number; // 0..1
}

const _normal = new THREE.Vector3();
const _delta = new THREE.Vector3();

export function resolveTrackBoundaryCollision(
  state: RacerPhysicsState,
  track: Track,
  query: TrackQueryResult,
): CollisionEvent | null {
  const maxOffset = track.halfWidth - 1.35; // Car half-width ~1.05m + margin
  if (Math.abs(query.signedOffset) <= maxOffset) {
    return null;
  }

  const side = Math.sign(query.signedOffset);
  const clampedOffset = side * maxOffset;

  // Snap position cleanly inside barrier
  state.position.copy(query.pointOnTrack).addScaledVector(query.right, clampedOffset);
  state.position.y = 0;

  // Barrier inward normal points toward track center
  _normal.copy(query.right).multiplyScalar(-side);

  const vn = state.velocity.dot(_normal);
  let intensity = 0;
  if (vn < 0) {
    // Reflect outward component with heavy damping so car slides along the wall
    intensity = THREE.MathUtils.clamp(-vn / 35, 0.1, 1);
    state.velocity.addScaledVector(_normal, -1.25 * vn);
    state.velocity.multiplyScalar(0.88);
    state.speed = state.velocity.length() * (state.speed >= 0 ? 1 : -1);

    // Gently steer nose back toward track tangent to prevent sticking
    const tangentYaw = Math.atan2(-query.tangent.x, -query.tangent.z);
    const angleDiff = Math.atan2(
      Math.sin(tangentYaw - state.yaw),
      Math.cos(tangentYaw - state.yaw),
    );
    state.yaw += angleDiff * 0.28;
  }

  if (intensity > 0.14) {
    return {
      type: 'wall',
      point: state.position.clone().addScaledVector(query.right, side * 1.1),
      intensity,
    };
  }
  return null;
}

export function resolveVehiclePairCollision(
  a: RacerPhysicsState,
  b: RacerPhysicsState,
  radius = 1.9,
): CollisionEvent | null {
  _delta.subVectors(a.position, b.position);
  _delta.y = 0;
  const distSq = _delta.lengthSq();
  const minDist = radius * 2;

  if (distSq >= minDist * minDist || distSq < 0.0001) {
    return null;
  }

  const dist = Math.sqrt(distSq);
  _normal.copy(_delta).divideScalar(dist);
  const overlap = minDist - dist;

  // Positional separation
  a.position.addScaledVector(_normal, overlap * 0.5);
  b.position.addScaledVector(_normal, -overlap * 0.5);

  // Relative velocity along collision normal
  const relVx = a.velocity.x - b.velocity.x;
  const relVz = a.velocity.z - b.velocity.z;
  const relVn = relVx * _normal.x + relVz * _normal.z;

  if (relVn < 0) {
    const restitution = 0.45;
    const j = -(1 + restitution) * relVn * 0.5;
    a.velocity.addScaledVector(_normal, j);
    b.velocity.addScaledVector(_normal, -j);

    const intensity = THREE.MathUtils.clamp(-relVn / 32, 0.15, 1);
    if (intensity > 0.18) {
      return {
        type: 'car',
        point: a.position.clone().lerp(b.position, 0.5),
        intensity,
      };
    }
  }
  return null;
}
