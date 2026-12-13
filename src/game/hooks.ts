import Matter from 'matter-js';
import {
  FIXED_DT_SEC,
  HOOK_BAUMGARTE,
  HOOK_REEL_PULL_ACCEL,
  SHOULDER_OFFSET,
} from './config';
import { add, clamp, rotate, sub } from './math';
import type { HookHand, Vec2 } from './types';

export function computeShoulderWorldPosition(
  robotPos: Vec2,
  aimAngle: number,
  hand: HookHand,
): Vec2 {
  const sideAngle = hand === 'left' ? aimAngle - Math.PI / 2 : aimAngle + Math.PI / 2;
  return {
    x: robotPos.x + Math.cos(sideAngle) * SHOULDER_OFFSET,
    y: robotPos.y + Math.sin(sideAngle) * SHOULDER_OFFSET,
  };
}

export function computeWorldAnchor(
  asteroidPos: Vec2,
  asteroidAngle: number,
  localOffset: Vec2,
): Vec2 {
  return add(asteroidPos, rotate(localOffset, asteroidAngle));
}

export function computeLocalOffset(
  asteroidPos: Vec2,
  asteroidAngle: number,
  worldPoint: Vec2,
): Vec2 {
  return rotate(sub(worldPoint, asteroidPos), -asteroidAngle);
}

export function resolveTautConstraint(
  bodyA: Matter.Body,
  bodyB: Matter.Body,
  anchorWorld: Vec2,
  chainLength: number,
  dtSec: number,
): boolean {
  const dx = bodyA.position.x - anchorWorld.x;
  const dy = bodyA.position.y - anchorWorld.y;
  const dist = Math.hypot(dx, dy);

  if (dist <= chainLength || dist <= 1e-9) {
    return false;
  }

  const nx = dx / dist;
  const ny = dy / dist;

  const invMassA = bodyA.isStatic ? 0 : bodyA.inverseMass;
  const invMassB = bodyB.isStatic ? 0 : bodyB.inverseMass;
  const invMassSum = invMassA + invMassB;

  if (invMassSum <= 0) {
    return true;
  }

  const rvx = bodyA.velocity.x - bodyB.velocity.x;
  const rvy = bodyA.velocity.y - bodyB.velocity.y;
  const radialVel = rvx * nx + rvy * ny;

  if (radialVel > 0) {
    const impulse = radialVel / invMassSum;
    if (invMassA > 0) {
      Matter.Body.setVelocity(bodyA, {
        x: bodyA.velocity.x - nx * impulse * invMassA,
        y: bodyA.velocity.y - ny * impulse * invMassA,
      });
    }
    if (invMassB > 0) {
      Matter.Body.setVelocity(bodyB, {
        x: bodyB.velocity.x + nx * impulse * invMassB,
        y: bodyB.velocity.y + ny * impulse * invMassB,
      });
    }
  }

  const stretch = dist - chainLength;
  const baumgarte = clamp(HOOK_BAUMGARTE * (dtSec / FIXED_DT_SEC), 0, 1);
  const correction = stretch * baumgarte;

  if (invMassA > 0) {
    const moveA = correction * (invMassA / invMassSum);
    Matter.Body.setPosition(bodyA, {
      x: bodyA.position.x - nx * moveA,
      y: bodyA.position.y - ny * moveA,
    });
  }

  if (invMassB > 0) {
    const moveB = correction * (invMassB / invMassSum);
    Matter.Body.setPosition(bodyB, {
      x: bodyB.position.x + nx * moveB,
      y: bodyB.position.y + ny * moveB,
    });
  }

  return true;
}

export function applyHookReelPull(
  bodyA: Matter.Body,
  bodyB: Matter.Body,
  anchorWorld: Vec2,
  dtSec: number,
  pullAccel: number = HOOK_REEL_PULL_ACCEL,
): void {
  const dx = anchorWorld.x - bodyA.position.x;
  const dy = anchorWorld.y - bodyA.position.y;
  const dist = Math.hypot(dx, dy);

  if (dist <= 1e-6) {
    return;
  }

  const invMassA = bodyA.isStatic ? 0 : bodyA.inverseMass;
  const invMassB = bodyB.isStatic ? 0 : bodyB.inverseMass;
  const invMassSum = invMassA + invMassB;

  if (invMassSum <= 0) {
    return;
  }

  const nx = dx / dist;
  const ny = dy / dist;
  const deltaV = pullAccel * dtSec * FIXED_DT_SEC;

  if (invMassA > 0) {
    const shareA = invMassA / invMassSum;
    Matter.Body.setVelocity(bodyA, {
      x: bodyA.velocity.x + nx * deltaV * shareA,
      y: bodyA.velocity.y + ny * deltaV * shareA,
    });
  }

  if (invMassB > 0) {
    const shareB = invMassB / invMassSum;
    Matter.Body.setVelocity(bodyB, {
      x: bodyB.velocity.x - nx * deltaV * shareB,
      y: bodyB.velocity.y - ny * deltaV * shareB,
    });
  }
}
