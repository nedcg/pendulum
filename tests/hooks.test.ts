import Matter from 'matter-js';
import { describe, expect, it } from 'vitest';
import { FIXED_DT_SEC, SHOULDER_OFFSET } from '../src/game/config';
import {
  applyHookReelPull,
  computeLocalOffset,
  computeShoulderWorldPosition,
  computeWorldAnchor,
  resolveTautConstraint,
} from '../src/game/hooks';

describe('hooks kinematics', () => {
  it('computes left and right shoulder mounts perpendicular to aim angle', () => {
    const left = computeShoulderWorldPosition({ x: 100, y: 200 }, 0, 'left');
    const right = computeShoulderWorldPosition({ x: 100, y: 200 }, 0, 'right');

    expect(left.x).toBeCloseTo(100, 5);
    expect(left.y).toBeCloseTo(200 - SHOULDER_OFFSET, 5);
    expect(right.x).toBeCloseTo(100, 5);
    expect(right.y).toBeCloseTo(200 + SHOULDER_OFFSET, 5);
  });

  it('round-trips local offset and world anchor across asteroid rotation', () => {
    const asteroidPos = { x: 300, y: 200 };
    const angle = 0.85;
    const worldPoint = { x: 332, y: 184 };

    const local = computeLocalOffset(asteroidPos, angle, worldPoint);
    const reconstructed = computeWorldAnchor(asteroidPos, angle, local);

    expect(reconstructed.x).toBeCloseTo(worldPoint.x, 5);
    expect(reconstructed.y).toBeCloseTo(worldPoint.y, 5);
  });
});

describe('resolveTautConstraint', () => {
  it('exerts zero impulse and returns false when chain is slack', () => {
    const robot = Matter.Bodies.circle(150, 200, 20);
    const anchor = Matter.Bodies.circle(100, 200, 40, { isStatic: true });
    Matter.Body.setVelocity(robot, { x: 6, y: 3 });

    const taut = resolveTautConstraint(robot, anchor, { x: 100, y: 200 }, 100, FIXED_DT_SEC);

    expect(taut).toBe(false);
    expect(robot.velocity.x).toBeCloseTo(6, 5);
    expect(robot.velocity.y).toBeCloseTo(3, 5);
    expect(robot.position.x).toBeCloseTo(150, 5);
  });

  it('cancels outward radial velocity while preserving tangential swing velocity on static anchor', () => {
    const robot = Matter.Bodies.circle(210, 200, 20);
    const anchor = Matter.Bodies.circle(100, 200, 40, { isStatic: true });
    Matter.Body.setVelocity(robot, { x: 8, y: 5 });

    const taut = resolveTautConstraint(robot, anchor, { x: 100, y: 200 }, 100, FIXED_DT_SEC);

    expect(taut).toBe(true);
    expect(robot.velocity.x).toBeCloseTo(0, 5);
    expect(robot.velocity.y).toBeCloseTo(5, 5);
    expect(robot.position.x).toBeLessThan(210);
    expect(anchor.position.x).toBeCloseTo(100, 5);
    expect(anchor.velocity.x).toBeCloseTo(0, 5);
  });

  it('pulls dynamic bodies inversely proportional to mass and conserves linear momentum', () => {
    const robot = Matter.Bodies.circle(220, 200, 20, { density: 0.001 });
    const rock = Matter.Bodies.circle(100, 200, 40, { density: 0.001 });
    Matter.Body.setVelocity(robot, { x: 10, y: 0 });
    Matter.Body.setVelocity(rock, { x: 0, y: 0 });

    const momentumBefore = robot.mass * robot.velocity.x + rock.mass * rock.velocity.x;
    const taut = resolveTautConstraint(robot, rock, { x: 100, y: 200 }, 100, FIXED_DT_SEC);
    const momentumAfter = robot.mass * robot.velocity.x + rock.mass * rock.velocity.x;

    expect(taut).toBe(true);
    expect(rock.velocity.x).toBeGreaterThan(0);
    expect(robot.velocity.x).toBeLessThan(10);
    expect(momentumAfter).toBeCloseTo(momentumBefore, 4);
    expect(robot.position.x).toBeLessThan(220);
    expect(rock.position.x).toBeGreaterThan(100);
    const robotDelta = 220 - robot.position.x;
    const rockDelta = rock.position.x - 100;
    expect(robotDelta / rockDelta).toBeCloseTo(rock.mass / robot.mass, 3);
  });
});

describe('applyHookReelPull', () => {
  it('pulls the robot toward a static anchor without moving the anchor', () => {
    const robot = Matter.Bodies.circle(260, 200, 20);
    const anchor = Matter.Bodies.circle(100, 200, 40, { isStatic: true });
    Matter.Body.setVelocity(robot, { x: 0, y: 0 });

    applyHookReelPull(robot, anchor, { x: 100, y: 200 }, FIXED_DT_SEC);

    expect(robot.velocity.x).toBeLessThan(0);
    expect(robot.velocity.y).toBeCloseTo(0, 6);
    expect(anchor.velocity.x).toBeCloseTo(0, 6);
  });

  it('pulls robot and dynamic asteroid toward each other while conserving momentum', () => {
    const robot = Matter.Bodies.circle(260, 200, 20, { density: 0.001 });
    const rock = Matter.Bodies.circle(100, 200, 40, { density: 0.001 });
    Matter.Body.setVelocity(robot, { x: 0, y: 0 });
    Matter.Body.setVelocity(rock, { x: 0, y: 0 });

    applyHookReelPull(robot, rock, { x: 100, y: 200 }, FIXED_DT_SEC);

    expect(robot.velocity.x).toBeLessThan(0);
    expect(rock.velocity.x).toBeGreaterThan(0);
    const totalMomentum = robot.mass * robot.velocity.x + rock.mass * rock.velocity.x;
    expect(totalMomentum).toBeCloseTo(0, 5);
  });
});
