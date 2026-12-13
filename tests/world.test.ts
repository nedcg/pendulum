import { describe, expect, it } from 'vitest';
import {
  CANNON_COOLDOWN_MS,
  FIXED_DT_MS,
  HOOK_MAX_CHAIN_LENGTH,
  MAX_ROBOT_SPEED,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
} from '../src/game/config';
import { distance } from '../src/game/math';
import {
  createAsteroidId,
  type InputFrame,
  type StageDefinition,
  type WorldEvent,
} from '../src/game/types';
import { GameWorld } from '../src/game/world';

function idleInput(aimWorld = { x: 500, y: 360 }): InputFrame {
  return {
    aimWorld,
    toggleLeftHook: false,
    toggleRightHook: false,
    fireCannon: false,
  };
}

function makeSandboxStage(overrides: Partial<StageDefinition> = {}): StageDefinition {
  return {
    id: 'test-stage',
    name: 'Test Stage',
    length: 3000,
    scrollSpeed: 60,
    robotSpawn: { x: 300, y: 360 },
    finishPortal: { x: 2800, y: 360, radius: 60 },
    asteroids: [],
    ...overrides,
  };
}

describe('GameWorld', () => {
  it('stays in ready phase until an action or start() is triggered', () => {
    const world = new GameWorld([makeSandboxStage()]);
    expect(world.getSnapshot().phase).toEqual({ kind: 'ready' });

    world.step(idleInput());
    expect(world.getSnapshot().phase).toEqual({ kind: 'ready' });
    expect(world.getSnapshot().cameraX).toBe(0);

    world.start();
    world.step(idleInput());
    expect(world.getSnapshot().phase).toEqual({ kind: 'playing' });
    expect(world.getSnapshot().cameraX).toBeGreaterThan(0);
  });

  it('maintains zero-gravity drift with no downward acceleration', () => {
    const world = new GameWorld([makeSandboxStage({ scrollSpeed: 10 })]);

    // Aim left so recoil propels the robot straight right
    world.step({
      aimWorld: { x: 0, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    const startY = world.getSnapshot().robot.position.y;
    for (let i = 0; i < 60; i++) {
      world.step(idleInput({ x: 0, y: 360 }));
    }

    const snap = world.getSnapshot();
    expect(snap.robot.position.x).toBeGreaterThan(450);
    expect(snap.robot.position.y).toBeCloseTo(startY, 4);
    expect(Math.abs(snap.robot.velocity.y)).toBeLessThan(1e-3);
  });

  it('applies cannon recoil, spawns projectile, enforces cooldown, and clamps max speed', () => {
    const world = new GameWorld([makeSandboxStage({ scrollSpeed: 1 })]);

    const firstEvents = world.step({
      aimWorld: { x: 900, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    expect(firstEvents.some((e) => e.kind === 'cannonFired')).toBe(true);
    const snap1 = world.getSnapshot();
    expect(snap1.robot.velocity.x).toBeLessThan(-200);
    expect(snap1.projectiles).toHaveLength(1);
    expect(snap1.projectiles[0]?.velocity.x).toBeGreaterThan(900);

    // Immediate second fire should be blocked by cooldown
    const blockedEvents = world.step({
      aimWorld: { x: 900, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    expect(blockedEvents.some((e) => e.kind === 'cannonFired')).toBe(false);
    expect(world.getSnapshot().projectiles).toHaveLength(1);

    // Wait out cooldown and fire multiple times to test max speed clamp
    const stepsForCooldown = Math.ceil(CANNON_COOLDOWN_MS / FIXED_DT_MS) + 1;
    for (let volley = 0; volley < 5; volley++) {
      for (let i = 0; i < stepsForCooldown; i++) {
        world.step(idleInput({ x: 900, y: 360 }));
      }
      world.step({
        aimWorld: { x: 900, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: true,
      });
    }

    const vel = world.getSnapshot().robot.velocity;
    expect(Math.hypot(vel.x, vel.y)).toBeLessThanOrEqual(MAX_ROBOT_SPEED + 1);
  });

  it('launches, anchors, toggles to retract, stows, and auto-retracts at max chain length', () => {
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      asteroids: [
        { id: createAsteroidId('rock-1'), kind: 'anchor', x: 520, y: 360, radius: 40 },
      ],
    });
    const world = new GameWorld([stage]);

    // Launch left hook toward rock-1
    const launchEvents = world.step({
      aimWorld: { x: 520, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    expect(launchEvents.some((e) => e.kind === 'hookLaunched' && e.hand === 'left')).toBe(true);

    // Step until anchored
    let anchored = false;
    for (let i = 0; i < 30; i++) {
      const evs = world.step(idleInput({ x: 520, y: 360 }));
      if (evs.some((e) => e.kind === 'hookAnchored' && e.hand === 'left')) {
        anchored = true;
        break;
      }
    }
    expect(anchored).toBe(true);
    expect(world.getSnapshot().robot.hooks.left.kind).toBe('anchored');

    // Toggle left hook again to release -> retracting -> stowed
    const releaseEvents = world.step({
      aimWorld: { x: 520, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    expect(releaseEvents.some((e) => e.kind === 'hookReleased' && e.hand === 'left')).toBe(true);
    expect(world.getSnapshot().robot.hooks.left.kind).toBe('retracting');

    for (let i = 0; i < 30; i++) {
      world.step(idleInput({ x: 520, y: 360 }));
    }
    expect(world.getSnapshot().robot.hooks.left.kind).toBe('stowed');

    // Launch right hook into empty space (straight up) -> auto-retract at max chain length
    world.step({
      aimWorld: { x: 300, y: -500 },
      toggleLeftHook: false,
      toggleRightHook: true,
      fireCannon: false,
    });

    let retracted = false;
    for (let i = 0; i < 40; i++) {
      world.step(idleInput({ x: 300, y: -500 }));
      const hook = world.getSnapshot().robot.hooks.right;
      if (hook.kind === 'retracting') {
        retracted = true;
        break;
      }
    }
    expect(retracted).toBe(true);

    for (let i = 0; i < 40; i++) {
      world.step(idleInput({ x: 300, y: -500 }));
    }
    expect(world.getSnapshot().robot.hooks.right.kind).toBe('stowed');
  });

  it('swings the robot along a pendulum arc around an anchored asteroid without exceeding chain length', () => {
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 400, y: 400 },
      asteroids: [
        { id: createAsteroidId('pivot'), kind: 'anchor', x: 400, y: 200, radius: 40 },
      ],
    });
    const world = new GameWorld([stage]);

    // Anchor left hook straight up onto pivot
    world.step({
      aimWorld: { x: 400, y: 200 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      world.step(idleInput({ x: 400, y: 200 }));
      if (world.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    const anchoredHook = world.getSnapshot().robot.hooks.left;
    expect(anchoredHook.kind).toBe('anchored');
    if (anchoredHook.kind !== 'anchored') return;

    const chainLength = anchoredHook.chainLength;
    expect(chainLength).toBeLessThanOrEqual(HOOK_MAX_CHAIN_LENGTH);

    // Fire cannon to the left so recoil propels the robot tangentially to the right
    world.step({
      aimWorld: { x: 0, y: 400 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    let maxDist = 0;
    let minY = 400;
    let maxX = 400;
    for (let i = 0; i < 60; i++) {
      world.step(idleInput({ x: 0, y: 400 }));
      const snap = world.getSnapshot();
      const hook = snap.robot.hooks.left;
      expect(hook.kind).toBe('anchored');
      if (hook.kind === 'anchored') {
        const d = distance(snap.robot.position, hook.worldAnchor);
        maxDist = Math.max(maxDist, d);
      }
      minY = Math.min(minY, snap.robot.position.y);
      maxX = Math.max(maxX, snap.robot.position.x);
    }

    // Robot swung right and upward along the circular arc, staying bounded by chainLength
    expect(maxX).toBeGreaterThan(480);
    expect(minY).toBeLessThan(350);
    expect(maxDist).toBeLessThan(chainLength + 12);
  });

  it('braces against cannon recoil when both hooks are anchored on opposite sides', () => {
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 450, y: 360 },
      asteroids: [
        { id: createAsteroidId('top-anchor'), kind: 'anchor', x: 450, y: 170, radius: 40 },
        { id: createAsteroidId('bot-anchor'), kind: 'anchor', x: 450, y: 550, radius: 40 },
      ],
    });

    const bracedWorld = new GameWorld([stage]);
    // Anchor left hook to top-anchor
    bracedWorld.step({
      aimWorld: { x: 450, y: 170 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      bracedWorld.step(idleInput({ x: 450, y: 170 }));
      if (bracedWorld.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    // Anchor right hook to bot-anchor
    bracedWorld.step({
      aimWorld: { x: 450, y: 550 },
      toggleLeftHook: false,
      toggleRightHook: true,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      bracedWorld.step(idleInput({ x: 450, y: 550 }));
      if (bracedWorld.getSnapshot().robot.hooks.right.kind === 'anchored') break;
    }
    expect(bracedWorld.getSnapshot().robot.hooks.left.kind).toBe('anchored');
    expect(bracedWorld.getSnapshot().robot.hooks.right.kind).toBe('anchored');

    const freeWorld = new GameWorld([stage]);

    // Fire cannon straight right on both worlds
    const fireRight: InputFrame = {
      aimWorld: { x: 900, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    };
    bracedWorld.step(fireRight);
    freeWorld.step(fireRight);

    for (let i = 0; i < 30; i++) {
      bracedWorld.step(idleInput({ x: 900, y: 360 }));
      freeWorld.step(idleInput({ x: 900, y: 360 }));
    }

    const bracedDisplacement = Math.abs(bracedWorld.getSnapshot().robot.position.x - 450);
    const freeDisplacement = Math.abs(freeWorld.getSnapshot().robot.position.x - 450);
    expect(bracedDisplacement).toBeLessThan(freeDisplacement * 0.5);
  });

  it('pushes, damages, and shatters breakable asteroids and auto-detaches anchored hooks', () => {
    const breakId = createAsteroidId('crumble-1');
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 300, y: 360 },
      asteroids: [{ id: breakId, kind: 'breakable', x: 520, y: 360, radius: 34, hp: 2 }],
    });
    const world = new GameWorld([stage]);

    // Anchor left hook to breakable asteroid
    world.step({
      aimWorld: { x: 520, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      world.step(idleInput({ x: 520, y: 360 }));
      if (world.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    expect(world.getSnapshot().robot.hooks.left.kind).toBe('anchored');

    // First cannon shot hits breakable asteroid -> hp drops from 2 to 1 and asteroid moves right
    const initialAstX = world.getSnapshot().asteroids[0]!.position.x;
    world.step({
      aimWorld: { x: 520, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    const collectedEvents: WorldEvent[] = [];
    for (let i = 0; i < 25; i++) {
      collectedEvents.push(...world.step(idleInput({ x: 520, y: 360 })));
    }

    expect(
      collectedEvents.some(
        (e) => e.kind === 'asteroidHit' && e.asteroidId === breakId && e.remainingHp === 1,
      ),
    ).toBe(true);
    const afterFirstHit = world.getSnapshot().asteroids[0];
    expect(afterFirstHit).toBeDefined();
    expect(afterFirstHit?.hp).toBe(1);
    expect(afterFirstHit!.position.x).toBeGreaterThan(initialAstX);

    // Wait out cooldown and fire second shot toward the asteroid's current position
    const targetPos = afterFirstHit!.position;
    world.step({
      aimWorld: targetPos,
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    const shatterEvents: WorldEvent[] = [];
    for (let i = 0; i < 40; i++) {
      const ast = world.getSnapshot().asteroids[0];
      shatterEvents.push(...world.step(idleInput(ast ? ast.position : targetPos)));
    }

    expect(
      shatterEvents.some((e) => e.kind === 'asteroidShattered' && e.asteroidId === breakId),
    ).toBe(true);
    expect(
      shatterEvents.some((e) => e.kind === 'hookReleased' && e.hand === 'left'),
    ).toBe(true);
    expect(world.getSnapshot().asteroids).toHaveLength(0);
    expect(world.getSnapshot().robot.hooks.left.kind).not.toBe('anchored');
  });

  it('kills the robot with exact boundary when drifting out of left, right, top, or bottom bounds', () => {
    // Left boundary via auto-scroll
    const leftWorld = new GameWorld([
      makeSandboxStage({ scrollSpeed: 200, robotSpawn: { x: 100, y: 360 } }),
    ]);
    leftWorld.start();
    let diedEvent: WorldEvent | undefined;
    for (let i = 0; i < 120; i++) {
      const evs = leftWorld.step(idleInput());
      diedEvent = evs.find((e) => e.kind === 'robotDied');
      if (diedEvent) break;
    }
    expect(diedEvent).toBeDefined();
    expect(leftWorld.getSnapshot().phase).toEqual({ kind: 'dead', boundary: 'left' });

    // Top boundary via downward cannon recoil
    const topWorld = new GameWorld([
      makeSandboxStage({ scrollSpeed: 1, robotSpawn: { x: 400, y: 80 } }),
    ]);
    topWorld.step({
      aimWorld: { x: 400, y: 600 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    for (let i = 0; i < 120; i++) {
      topWorld.step(idleInput({ x: 400, y: 600 }));
      if (topWorld.getSnapshot().phase.kind === 'dead') break;
    }
    expect(topWorld.getSnapshot().phase).toEqual({ kind: 'dead', boundary: 'top' });

    // Bottom boundary via upward cannon recoil
    const botWorld = new GameWorld([
      makeSandboxStage({ scrollSpeed: 1, robotSpawn: { x: 400, y: VIEWPORT_HEIGHT - 80 } }),
    ]);
    botWorld.step({
      aimWorld: { x: 400, y: 0 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    for (let i = 0; i < 120; i++) {
      botWorld.step(idleInput({ x: 400, y: 0 }));
      if (botWorld.getSnapshot().phase.kind === 'dead') break;
    }
    expect(botWorld.getSnapshot().phase).toEqual({ kind: 'dead', boundary: 'bottom' });

    // Right boundary via leftward cannon recoil
    const rightWorld = new GameWorld([
      makeSandboxStage({ scrollSpeed: 1, robotSpawn: { x: VIEWPORT_WIDTH - 40, y: 360 } }),
    ]);
    rightWorld.step({
      aimWorld: { x: 0, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    for (let i = 0; i < 120; i++) {
      rightWorld.step(idleInput({ x: 0, y: 360 }));
      if (rightWorld.getSnapshot().phase.kind === 'dead') break;
    }
    expect(rightWorld.getSnapshot().phase).toEqual({ kind: 'dead', boundary: 'right' });
  });

  it('clears the stage when the robot overlaps the Finish Portal and supports reset()', () => {
    const stage = makeSandboxStage({
      length: 1400,
      scrollSpeed: 1,
      robotSpawn: { x: 900, y: 360 },
      finishPortal: { x: 1120, y: 360, radius: 60 },
    });
    const world = new GameWorld([stage, makeSandboxStage({ id: 'stage-2', name: 'Second' })]);

    // Aim left to recoil right into the portal
    world.step({
      aimWorld: { x: 0, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    let clearedEvent: WorldEvent | undefined;
    for (let i = 0; i < 90; i++) {
      const evs = world.step(idleInput({ x: 0, y: 360 }));
      clearedEvent = evs.find((e) => e.kind === 'stageCleared');
      if (clearedEvent) break;
    }

    expect(clearedEvent).toBeDefined();
    expect(world.getSnapshot().phase).toEqual({ kind: 'cleared' });

    // Reset current stage
    world.reset();
    const afterReset = world.getSnapshot();
    expect(afterReset.phase).toEqual({ kind: 'ready' });
    expect(afterReset.cameraX).toBe(0);
    expect(afterReset.robot.position).toEqual(stage.robotSpawn);

    // Switch to stage index 1
    world.reset(1);
    expect(world.getSnapshot().stageIndex).toBe(1);
    expect(world.getSnapshot().stageName).toBe('Second');
  });
});
