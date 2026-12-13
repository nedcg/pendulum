import { describe, expect, it } from 'vitest';
import {
  CANNON_COOLDOWN_MS,
  CANNON_FULL_CHARGE_MS,
  CANNON_OVERLOAD_DAMAGE,
  CANNON_OVERLOAD_MS,
  ENEMY_PROJECTILE_DAMAGE,
  ENEMY_PROJECTILE_SPEED,
  FIXED_DT_MS,
  HEAL_BREAKABLE,
  HEAL_HEAVY_BREAKABLE,
  HOOK_MAX_CHAIN_LENGTH,
  MAX_ASTEROID_DENSITY,
  MAX_ENEMY_DENSITY,
  MAX_HOOK_REEL_SPEED,
  MAX_ROBOT_SPEED,
  MIN_ENEMY_DENSITY,
  MIN_PROJECTILE_SPEED_SCALE,
  MIN_SCROLL_SPEED_SCALE,
  PROJECTILE_SPEED,
  PROPULSION_DURATION_MS,
  ROBOT_MAX_HP,
  SCORE_BREAKABLE,
  SCORE_ENEMY,
  SCORE_HEAVY_BREAKABLE,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
} from '../src/game/config';
import { distance } from '../src/game/math';
import { STAGES } from '../src/game/stages';
import {
  createAsteroidId,
  createEnemyId,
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
    finishLineX: 2800,
    asteroids: [],
    enemies: [],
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

    const blockedEvents = world.step({
      aimWorld: { x: 900, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    expect(blockedEvents.some((e) => e.kind === 'cannonFired')).toBe(false);
    expect(world.getSnapshot().projectiles).toHaveLength(1);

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

    const launchEvents = world.step({
      aimWorld: { x: 520, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    expect(launchEvents.some((e) => e.kind === 'hookLaunched' && e.hand === 'left')).toBe(true);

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
    const leftWorld = new GameWorld([
      makeSandboxStage({ scrollSpeed: 200, robotSpawn: { x: 100, y: 360 } }),
    ]);
    leftWorld.start();
    let diedEvent: WorldEvent | undefined;
    for (let i = 0; i < 400; i++) {
      const evs = leftWorld.step(idleInput());
      diedEvent = evs.find((e) => e.kind === 'robotDied');
      if (diedEvent) break;
    }
    expect(diedEvent).toBeDefined();
    expect(leftWorld.getSnapshot().phase).toEqual({
      kind: 'dead',
      reason: { kind: 'signalLost', boundary: 'left' },
    });

    const topWorld = new GameWorld([
      makeSandboxStage({ scrollSpeed: 1, robotSpawn: { x: 400, y: 80 } }),
    ]);
    topWorld.step({
      aimWorld: { x: 400, y: 600 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    for (let i = 0; i < 400; i++) {
      topWorld.step(idleInput({ x: 400, y: 600 }));
      if (topWorld.getSnapshot().phase.kind === 'dead') break;
    }
    expect(topWorld.getSnapshot().phase).toEqual({
      kind: 'dead',
      reason: { kind: 'signalLost', boundary: 'top' },
    });

    const botWorld = new GameWorld([
      makeSandboxStage({ scrollSpeed: 1, robotSpawn: { x: 400, y: VIEWPORT_HEIGHT - 80 } }),
    ]);
    botWorld.step({
      aimWorld: { x: 400, y: 0 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    for (let i = 0; i < 400; i++) {
      botWorld.step(idleInput({ x: 400, y: 0 }));
      if (botWorld.getSnapshot().phase.kind === 'dead') break;
    }
    expect(botWorld.getSnapshot().phase).toEqual({
      kind: 'dead',
      reason: { kind: 'signalLost', boundary: 'bottom' },
    });

    const rightWorld = new GameWorld([
      makeSandboxStage({ scrollSpeed: 1, robotSpawn: { x: VIEWPORT_WIDTH - 40, y: 360 } }),
    ]);
    rightWorld.step({
      aimWorld: { x: 0, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    for (let i = 0; i < 400; i++) {
      rightWorld.step(idleInput({ x: 0, y: 360 }));
      if (rightWorld.getSnapshot().phase.kind === 'dead') break;
    }
    expect(rightWorld.getSnapshot().phase).toEqual({
      kind: 'dead',
      reason: { kind: 'signalLost', boundary: 'right' },
    });
  });

  it('clears the stage after crossing the finish line propulsion sequence and supports reset()', () => {
    const stage = makeSandboxStage({
      length: 1400,
      scrollSpeed: 1,
      robotSpawn: { x: 900, y: 360 },
      finishLineX: 1120,
    });
    const world = new GameWorld([stage, makeSandboxStage({ id: 'stage-2', name: 'Second' })]);

    world.step({
      aimWorld: { x: 0, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    let propulsionEvent: WorldEvent | undefined;
    let clearedEvent: WorldEvent | undefined;
    for (let i = 0; i < 320; i++) {
      const evs = world.step(idleInput({ x: 0, y: 360 }));
      if (!propulsionEvent) {
        propulsionEvent = evs.find((e) => e.kind === 'propulsionStarted');
      }
      clearedEvent = evs.find((e) => e.kind === 'stageCleared');
      if (clearedEvent) break;
    }

    expect(propulsionEvent).toBeDefined();
    expect(clearedEvent).toBeDefined();
    expect(world.getSnapshot().phase).toEqual({ kind: 'cleared' });

    world.reset();
    const afterReset = world.getSnapshot();
    expect(afterReset.phase).toEqual({ kind: 'ready' });
    expect(afterReset.cameraX).toBe(0);
    expect(afterReset.robot.position).toEqual(stage.robotSpawn);

    world.reset(1);
    expect(world.getSnapshot().stageIndex).toBe(1);
    expect(world.getSnapshot().stageName).toBe('Second');
  });

  it('enters propelling on finishLineX, stows hooks, rotates cannon backward, thrusts rightward, and ignores OOB/enemy damage', () => {
    const stage = makeSandboxStage({
      length: 1400,
      scrollSpeed: 1,
      robotSpawn: { x: 920, y: 360 },
      finishLineX: 1080,
      asteroids: [
        { id: createAsteroidId('pull-anchor'), kind: 'anchor', x: 1120, y: 220, radius: 34 },
      ],
      enemies: [
        { id: createEnemyId('exit-turret'), x: 1120, y: 500, radius: 18, hp: 2, fireIntervalMs: 120 },
      ],
    });
    const world = new GameWorld([stage]);

    world.step({
      aimWorld: { x: 1120, y: 220 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      world.step(idleInput({ x: 1120, y: 220 }));
      if (world.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    expect(world.getSnapshot().robot.hooks.left.kind).toBe('anchored');

    let propulsionEvent: WorldEvent | undefined;
    for (let i = 0; i < 80; i++) {
      const evs = world.step({
        aimWorld: { x: 1500, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdLeftHook: true,
      });
      propulsionEvent = evs.find((e) => e.kind === 'propulsionStarted');
      if (propulsionEvent) break;
    }

    expect(propulsionEvent).toBeDefined();
    const startSnap = world.getSnapshot();
    expect(startSnap.phase).toEqual({
      kind: 'propelling',
      elapsedMs: 0,
      durationMs: PROPULSION_DURATION_MS,
    });
    expect(startSnap.robot.hooks.left).toEqual({ kind: 'stowed' });
    expect(startSnap.robot.hooks.right).toEqual({ kind: 'stowed' });
    expect(Math.abs(startSnap.robot.aimAngle)).toBeLessThan(0.5);

    const lockedElapsedMs = startSnap.elapsedMs;
    const hpAtPropulsionStart = startSnap.robot.hp;
    expect(world.togglePause()).toBe(false);
    expect(world.getSnapshot().phase.kind).toBe('propelling');

    const normalMaxCameraX = stage.length - VIEWPORT_WIDTH;
    const propulsionSteps = Math.ceil(PROPULSION_DURATION_MS / FIXED_DT_MS);
    const halfSteps = Math.floor(propulsionSteps / 2);
    for (let i = 0; i < halfSteps; i++) {
      const evs = world.step(idleInput({ x: 1500, y: 360 }));
      expect(evs.some((e) => e.kind === 'robotDamaged')).toBe(false);
      expect(evs.some((e) => e.kind === 'robotDied')).toBe(false);
      expect(evs.some((e) => e.kind === 'stageCleared')).toBe(false);
    }

    const midSnap = world.getSnapshot();
    expect(midSnap.phase.kind).toBe('propelling');
    expect(midSnap.elapsedMs).toBe(lockedElapsedMs);
    expect(Math.abs(Math.abs(midSnap.robot.aimAngle) - Math.PI)).toBeLessThan(0.05);
    expect(midSnap.robot.velocity.x).toBeGreaterThan(startSnap.robot.velocity.x + 200);
    expect(midSnap.robot.hp).toBe(hpAtPropulsionStart);
    expect(midSnap.signal.strength).toBe(1);
    expect(midSnap.signal.drainingBoundary).toBeNull();
    expect(midSnap.cameraX).toBeGreaterThan(normalMaxCameraX);
    const midScreenX = midSnap.robot.position.x - midSnap.cameraX;
    expect(midScreenX).toBeGreaterThan(VIEWPORT_WIDTH * 0.35);
    expect(midScreenX).toBeLessThan(VIEWPORT_WIDTH * 0.85);

    let clearedEvent: WorldEvent | undefined;
    for (let i = 0; i < propulsionSteps; i++) {
      const evs = world.step(idleInput({ x: 1500, y: 360 }));
      const snap = world.getSnapshot();
      const screenX = snap.robot.position.x - snap.cameraX;
      expect(screenX).toBeGreaterThan(VIEWPORT_WIDTH * 0.35);
      expect(screenX).toBeLessThan(VIEWPORT_WIDTH * 0.88);
      clearedEvent = evs.find((e) => e.kind === 'stageCleared');
      if (clearedEvent) break;
    }

    expect(clearedEvent).toBeDefined();
    const finalSnap = world.getSnapshot();
    expect(finalSnap.phase).toEqual({ kind: 'cleared' });
    expect(finalSnap.elapsedMs).toBe(lockedElapsedMs);
    expect(finalSnap.robot.velocity.x).toBeGreaterThan(MAX_ROBOT_SPEED);
    expect(finalSnap.robot.hp).toBe(hpAtPropulsionStart);
    expect(finalSnap.cameraX).toBeGreaterThan(normalMaxCameraX + 1000);
    const finalScreenX = finalSnap.robot.position.x - finalSnap.cameraX;
    expect(finalScreenX).toBeGreaterThan(VIEWPORT_WIDTH * 0.45);
    expect(finalScreenX).toBeLessThan(VIEWPORT_WIDTH * 0.88);
  });

  it('applies devParams for scrollSpeedScale, asteroidDensity, enemyDensity, hookReelSpeed, and projectileSpeedScale', () => {
    const liveWorld = new GameWorld(STAGES, 0);
    liveWorld.start();
    for (let i = 0; i < 30; i++) {
      liveWorld.step(idleInput());
    }
    const camBefore = liveWorld.getSnapshot().cameraX;
    const elapsedBefore = liveWorld.getSnapshot().elapsedMs;

    liveWorld.setDevParams({ scrollSpeedScale: 2 });
    expect(liveWorld.getSnapshot().elapsedMs).toBe(elapsedBefore);
    expect(liveWorld.getSnapshot().effectiveScrollSpeed).toBeCloseTo(
      STAGES[0]!.scrollSpeed * 2,
      4,
    );

    liveWorld.step(idleInput());
    const deltaCam = liveWorld.getSnapshot().cameraX - camBefore;
    expect(deltaCam).toBeCloseTo((STAGES[0]!.scrollSpeed * 2) / 60, 3);

    const baseAsteroidCount = liveWorld.getSnapshot().asteroids.length;
    liveWorld.setDevParams({ asteroidDensity: 2.0 });
    const denseSnap = liveWorld.getSnapshot();
    expect(denseSnap.phase).toEqual({ kind: 'ready' });
    expect(denseSnap.asteroids.length).toBeGreaterThan(baseAsteroidCount);

    const baseEnemyCount = STAGES[0]!.enemies.length;
    liveWorld.setDevParams({ enemyDensity: 0 });
    expect(liveWorld.getSnapshot().phase).toEqual({ kind: 'ready' });
    expect(liveWorld.getSnapshot().enemies).toHaveLength(0);

    liveWorld.setDevParams({ enemyDensity: 2 });
    expect(liveWorld.getSnapshot().enemies.length).toBeGreaterThan(baseEnemyCount);

    // hookReelSpeed scales reel rate
    const reelStage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 300, y: 360 },
      asteroids: [
        { id: createAsteroidId('reel-dev-anchor'), kind: 'anchor', x: 560, y: 360, radius: 40 },
      ],
    });
    const slowReelWorld = new GameWorld([reelStage], 0, { hookReelSpeed: 80 });
    const fastReelWorld = new GameWorld([reelStage], 0, { hookReelSpeed: 280 });
    for (const w of [slowReelWorld, fastReelWorld]) {
      w.step({
        aimWorld: { x: 560, y: 360 },
        toggleLeftHook: true,
        toggleRightHook: false,
        fireCannon: false,
      });
      for (let i = 0; i < 20; i++) {
        w.step(idleInput({ x: 560, y: 360 }));
        if (w.getSnapshot().robot.hooks.left.kind === 'anchored') break;
      }
      for (let i = 0; i < 25; i++) {
        w.step({
          aimWorld: { x: 560, y: 360 },
          toggleLeftHook: false,
          toggleRightHook: false,
          fireCannon: false,
          holdLeftHook: true,
        });
      }
    }
    const slowHook = slowReelWorld.getSnapshot().robot.hooks.left;
    const fastHook = fastReelWorld.getSnapshot().robot.hooks.left;
    expect(slowHook.kind).toBe('anchored');
    expect(fastHook.kind).toBe('anchored');
    if (slowHook.kind === 'anchored' && fastHook.kind === 'anchored') {
      expect(fastHook.chainLength).toBeLessThan(slowHook.chainLength - 40);
    }

    // projectileSpeedScale scales both player and enemy projectile speeds
    const projStage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 300, y: 360 },
      enemies: [{ id: createEnemyId('speed-e'), x: 600, y: 360, radius: 18, hp: 2, fireIntervalMs: 100 }],
    });
    const projWorld = new GameWorld([projStage], 0, { projectileSpeedScale: 1.5 });
    projWorld.step({
      aimWorld: { x: 300, y: 100 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    const playerProj = projWorld.getSnapshot().projectiles.find((p) => p.owner === 'player');
    expect(playerProj).toBeDefined();
    expect(Math.hypot(playerProj!.velocity.x, playerProj!.velocity.y)).toBeCloseTo(
      PROJECTILE_SPEED * 1.5,
      1,
    );

    let enemyProjSpeed: number | undefined;
    for (let i = 0; i < 20; i++) {
      projWorld.step(idleInput({ x: 300, y: 100 }));
      const ep = projWorld.getSnapshot().projectiles.find((p) => p.owner === 'enemy');
      if (ep) {
        enemyProjSpeed = Math.hypot(ep.velocity.x, ep.velocity.y);
        break;
      }
    }
    expect(enemyProjSpeed).toBeCloseTo(ENEMY_PROJECTILE_SPEED * 1.5, 1);

    // Clamping bounds
    liveWorld.setDevParams({
      asteroidDensity: 99,
      enemyDensity: -5,
      hookReelSpeed: 999,
      projectileSpeedScale: 0.01,
      scrollSpeedScale: 0.01,
    });
    expect(liveWorld.getDevParams().asteroidDensity).toBe(MAX_ASTEROID_DENSITY);
    expect(liveWorld.getDevParams().enemyDensity).toBe(MIN_ENEMY_DENSITY);
    expect(liveWorld.getDevParams().hookReelSpeed).toBe(MAX_HOOK_REEL_SPEED);
    expect(liveWorld.getDevParams().projectileSpeedScale).toBe(MIN_PROJECTILE_SPEED_SCALE);
    expect(liveWorld.getDevParams().scrollSpeedScale).toBe(MIN_SCROLL_SPEED_SCALE);

    liveWorld.setDevParams({ enemyDensity: 99 });
    expect(liveWorld.getDevParams().enemyDensity).toBe(MAX_ENEMY_DENSITY);
  });

  it('reels the robot toward an anchored asteroid and shortens chainLength while hook is held', () => {
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 300, y: 360 },
      asteroids: [
        { id: createAsteroidId('reel-anchor'), kind: 'anchor', x: 560, y: 360, radius: 40 },
      ],
    });
    const world = new GameWorld([stage]);

    world.step({
      aimWorld: { x: 560, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      world.step(idleInput({ x: 560, y: 360 }));
      if (world.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }

    const initialHook = world.getSnapshot().robot.hooks.left;
    expect(initialHook.kind).toBe('anchored');
    if (initialHook.kind !== 'anchored') return;
    const initialChain = initialHook.chainLength;
    const initialDist = distance(world.getSnapshot().robot.position, initialHook.worldAnchor);

    for (let i = 0; i < 25; i++) {
      world.step({
        aimWorld: { x: 560, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdLeftHook: true,
      });
    }

    const afterReel = world.getSnapshot();
    expect(afterReel.robot.hooks.left.kind).toBe('anchored');
    if (afterReel.robot.hooks.left.kind !== 'anchored') return;

    expect(afterReel.robot.hooks.left.reeling).toBe(true);
    expect(afterReel.robot.hooks.left.chainLength).toBeLessThan(initialChain - 50);
    const afterDist = distance(afterReel.robot.position, afterReel.robot.hooks.left.worldAnchor);
    expect(afterDist).toBeLessThan(initialDist - 20);
  });

  it('charges cannon on hold for stronger recoil and damage, and reaches overload with both hooks anchored', () => {
    const targetId = createAsteroidId('heavy-rock');
    const makeChargeStage = (): StageDefinition =>
      makeSandboxStage({
        scrollSpeed: 1,
        robotSpawn: { x: 450, y: 360 },
        asteroids: [
          { id: createAsteroidId('top-a'), kind: 'anchor', x: 450, y: 170, radius: 40 },
          { id: createAsteroidId('bot-a'), kind: 'anchor', x: 450, y: 550, radius: 40 },
          { id: targetId, kind: 'breakable', x: 760, y: 360, radius: 36, hp: 10 },
        ],
      });

    const baseWorld = new GameWorld([makeChargeStage()]);
    baseWorld.step({
      aimWorld: { x: 760, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    const baseRecoil = Math.abs(baseWorld.getSnapshot().robot.velocity.x);
    for (let i = 0; i < 30; i++) {
      baseWorld.step(idleInput({ x: 760, y: 360 }));
    }
    const baseHpAfter = baseWorld
      .getSnapshot()
      .asteroids.find((a) => a.id === targetId)?.hp;
    expect(baseHpAfter).toBe(9);

    const chargedWorld = new GameWorld([makeChargeStage()]);
    const chargeSteps = Math.ceil(CANNON_FULL_CHARGE_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < chargeSteps; i++) {
      chargedWorld.step({
        aimWorld: { x: 760, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdCannon: true,
      });
    }
    const preFireSnap = chargedWorld.getSnapshot();
    expect(preFireSnap.phase).toEqual({ kind: 'playing' });
    expect(preFireSnap.robot.cannonCharge.tier).toBe('charged');
    expect(preFireSnap.robot.cannonCharge.canOverload).toBe(false);

    const chargedFireEvents = chargedWorld.step(idleInput({ x: 760, y: 360 }));
    expect(
      chargedFireEvents.some((e) => e.kind === 'cannonFired' && e.chargeTier === 'charged'),
    ).toBe(true);
    const chargedRecoil = Math.abs(chargedWorld.getSnapshot().robot.velocity.x);
    expect(chargedRecoil).toBeGreaterThan(baseRecoil * 1.5);

    for (let i = 0; i < 30; i++) {
      chargedWorld.step(idleInput({ x: 760, y: 360 }));
    }
    const chargedHpAfter = chargedWorld
      .getSnapshot()
      .asteroids.find((a) => a.id === targetId)?.hp;
    expect(chargedHpAfter).toBe(7);

    const overloadWorld = new GameWorld([makeChargeStage()]);
    overloadWorld.step({
      aimWorld: { x: 450, y: 170 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      overloadWorld.step(idleInput({ x: 450, y: 170 }));
      if (overloadWorld.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    overloadWorld.step({
      aimWorld: { x: 450, y: 550 },
      toggleLeftHook: false,
      toggleRightHook: true,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      overloadWorld.step(idleInput({ x: 450, y: 550 }));
      if (overloadWorld.getSnapshot().robot.hooks.right.kind === 'anchored') break;
    }

    const overloadSteps = Math.ceil(CANNON_OVERLOAD_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < overloadSteps; i++) {
      overloadWorld.step({
        aimWorld: { x: 760, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdCannon: true,
      });
    }
    expect(overloadWorld.getSnapshot().robot.cannonCharge.tier).toBe('overload');
    expect(overloadWorld.getSnapshot().robot.cannonCharge.canOverload).toBe(true);

    const overloadEvents = overloadWorld.step(idleInput({ x: 760, y: 360 }));
    expect(
      overloadEvents.some((e) => e.kind === 'cannonFired' && e.chargeTier === 'overload'),
    ).toBe(true);
    for (let i = 0; i < 30; i++) {
      overloadWorld.step(idleInput({ x: 760, y: 360 }));
    }
    const overloadHpAfter = overloadWorld
      .getSnapshot()
      .asteroids.find((a) => a.id === targetId)?.hp;
    expect(overloadHpAfter).toBe(10 - CANNON_OVERLOAD_DAMAGE);

    // Detaching one hook while at overload clamps charge back to 'charged'
    const detachWorld = new GameWorld([makeChargeStage()]);
    detachWorld.step({
      aimWorld: { x: 450, y: 170 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      detachWorld.step(idleInput({ x: 450, y: 170 }));
      if (detachWorld.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    detachWorld.step({
      aimWorld: { x: 450, y: 550 },
      toggleLeftHook: false,
      toggleRightHook: true,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      detachWorld.step(idleInput({ x: 450, y: 550 }));
      if (detachWorld.getSnapshot().robot.hooks.right.kind === 'anchored') break;
    }
    for (let i = 0; i < overloadSteps; i++) {
      detachWorld.step({
        aimWorld: { x: 760, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdCannon: true,
      });
    }
    expect(detachWorld.getSnapshot().robot.cannonCharge.tier).toBe('overload');

    detachWorld.step({
      aimWorld: { x: 760, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
      holdCannon: true,
    });
    const clampedCharge = detachWorld.getSnapshot().robot.cannonCharge;
    expect(clampedCharge.canOverload).toBe(false);
    expect(clampedCharge.tier).toBe('charged');
    expect(clampedCharge.overloadRatio).toBe(0);
  });

  it('nudges static anchor asteroids on hit and moves both anchor and breakable asteroids further on overload', () => {
    const anchorTargetId = createAsteroidId('target-anchor');
    const makeAnchorHitStage = (): StageDefinition =>
      makeSandboxStage({
        scrollSpeed: 1,
        robotSpawn: { x: 450, y: 360 },
        asteroids: [
          { id: createAsteroidId('brace-top'), kind: 'anchor', x: 450, y: 170, radius: 40 },
          { id: createAsteroidId('brace-bot'), kind: 'anchor', x: 450, y: 550, radius: 40 },
          { id: anchorTargetId, kind: 'anchor', x: 700, y: 360, radius: 42 },
        ],
      });

    const baseAnchorWorld = new GameWorld([makeAnchorHitStage()]);
    baseAnchorWorld.step({
      aimWorld: { x: 700, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    for (let i = 0; i < 45; i++) {
      baseAnchorWorld.step(idleInput({ x: 700, y: 360 }));
    }
    const baseAnchorX = baseAnchorWorld
      .getSnapshot()
      .asteroids.find((a) => a.id === anchorTargetId)!.position.x;
    const baseNudge = baseAnchorX - 700;
    expect(baseNudge).toBeGreaterThan(2);
    expect(baseNudge).toBeLessThan(15);

    const overloadAnchorWorld = new GameWorld([makeAnchorHitStage()]);
    overloadAnchorWorld.step({
      aimWorld: { x: 450, y: 170 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      overloadAnchorWorld.step(idleInput({ x: 450, y: 170 }));
      if (overloadAnchorWorld.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    overloadAnchorWorld.step({
      aimWorld: { x: 450, y: 550 },
      toggleLeftHook: false,
      toggleRightHook: true,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      overloadAnchorWorld.step(idleInput({ x: 450, y: 550 }));
      if (overloadAnchorWorld.getSnapshot().robot.hooks.right.kind === 'anchored') break;
    }

    const overloadSteps = Math.ceil(CANNON_OVERLOAD_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < overloadSteps; i++) {
      overloadAnchorWorld.step({
        aimWorld: { x: 700, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdCannon: true,
      });
    }
    overloadAnchorWorld.step(idleInput({ x: 700, y: 360 }));
    for (let i = 0; i < 45; i++) {
      overloadAnchorWorld.step(idleInput({ x: 700, y: 360 }));
    }
    const overloadAnchorX = overloadAnchorWorld
      .getSnapshot()
      .asteroids.find((a) => a.id === anchorTargetId)!.position.x;
    const overloadNudge = overloadAnchorX - 700;
    expect(overloadNudge).toBeGreaterThan(baseNudge * 1.8);

    // Breakable asteroid also moves further on overload than on a normal shot
    const breakId = createAsteroidId('heavy-breakable');
    const makeBreakStage = (): StageDefinition =>
      makeSandboxStage({
        scrollSpeed: 1,
        robotSpawn: { x: 450, y: 360 },
        asteroids: [
          { id: createAsteroidId('b-top'), kind: 'anchor', x: 450, y: 170, radius: 40 },
          { id: createAsteroidId('b-bot'), kind: 'anchor', x: 450, y: 550, radius: 40 },
          { id: breakId, kind: 'breakable', x: 700, y: 360, radius: 36, hp: 12 },
        ],
      });

    const baseBreakWorld = new GameWorld([makeBreakStage()]);
    baseBreakWorld.step({
      aimWorld: { x: 700, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    for (let i = 0; i < 45; i++) {
      baseBreakWorld.step(idleInput({ x: 700, y: 360 }));
    }
    const baseBreakDx =
      baseBreakWorld.getSnapshot().asteroids.find((a) => a.id === breakId)!.position.x - 700;

    const overloadBreakWorld = new GameWorld([makeBreakStage()]);
    overloadBreakWorld.step({
      aimWorld: { x: 450, y: 170 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      overloadBreakWorld.step(idleInput({ x: 450, y: 170 }));
      if (overloadBreakWorld.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    overloadBreakWorld.step({
      aimWorld: { x: 450, y: 550 },
      toggleLeftHook: false,
      toggleRightHook: true,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      overloadBreakWorld.step(idleInput({ x: 450, y: 550 }));
      if (overloadBreakWorld.getSnapshot().robot.hooks.right.kind === 'anchored') break;
    }
    for (let i = 0; i < overloadSteps; i++) {
      overloadBreakWorld.step({
        aimWorld: { x: 700, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdCannon: true,
      });
    }
    overloadBreakWorld.step(idleInput({ x: 700, y: 360 }));
    for (let i = 0; i < 45; i++) {
      overloadBreakWorld.step(idleInput({ x: 700, y: 360 }));
    }
    const overloadBreakDx =
      overloadBreakWorld.getSnapshot().asteroids.find((a) => a.id === breakId)!.position.x - 700;

    expect(baseBreakDx).toBeGreaterThan(5);
    expect(overloadBreakDx).toBeGreaterThan(baseBreakDx * 1.8);
  });

  it('does not pull the robot toward the remaining hook when releasing one of two tensioned hooks', () => {
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 450, y: 360 },
      asteroids: [
        { id: createAsteroidId('left-a'), kind: 'anchor', x: 250, y: 360, radius: 40 },
        { id: createAsteroidId('right-a'), kind: 'anchor', x: 650, y: 360, radius: 40 },
      ],
    });
    const world = new GameWorld([stage]);

    world.step({
      aimWorld: { x: 250, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      world.step(idleInput({ x: 250, y: 360 }));
      if (world.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }

    world.step({
      aimWorld: { x: 650, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: true,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      world.step(idleInput({ x: 650, y: 360 }));
      if (world.getSnapshot().robot.hooks.right.kind === 'anchored') break;
    }
    expect(world.getSnapshot().robot.hooks.left.kind).toBe('anchored');
    expect(world.getSnapshot().robot.hooks.right.kind).toBe('anchored');

    for (let i = 0; i < 30; i++) {
      world.step({
        aimWorld: { x: 650, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdLeftHook: true,
        holdRightHook: true,
      });
    }

    // Stop reeling for one frame so sibling hook is settled, then release left hook
    world.step(idleInput({ x: 650, y: 360 }));
    const posBeforeRelease = world.getSnapshot().robot.position;
    const rightHookBefore = world.getSnapshot().robot.hooks.right;
    expect(rightHookBefore.kind).toBe('anchored');
    if (rightHookBefore.kind !== 'anchored') return;
    const distToRightBefore = distance(posBeforeRelease, rightHookBefore.worldAnchor);

    world.step({
      aimWorld: { x: 650, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });

    for (let i = 0; i < 20; i++) {
      world.step(idleInput({ x: 650, y: 360 }));
    }

    const posAfterRelease = world.getSnapshot().robot.position;
    const rightHookAfter = world.getSnapshot().robot.hooks.right;
    expect(rightHookAfter.kind).toBe('anchored');
    if (rightHookAfter.kind !== 'anchored') return;
    const distToRightAfter = distance(posAfterRelease, rightHookAfter.worldAnchor);

    expect(Math.abs(distToRightAfter - distToRightBefore)).toBeLessThan(6);
  });

  it('drains signal grace on brief viewport exit without instant death and recovers on return', () => {
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 400, y: 30 },
    });
    const world = new GameWorld([stage]);

    // Fire downward to recoil upward out of the top edge
    world.step({
      aimWorld: { x: 400, y: 600 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    let sawDrain = false;
    for (let i = 0; i < 30; i++) {
      world.step(idleInput({ x: 400, y: 600 }));
      const snap = world.getSnapshot();
      if (snap.signal.drainingBoundary === 'top') {
        sawDrain = true;
        break;
      }
    }

    expect(sawDrain).toBe(true);
    const drainingSnap = world.getSnapshot();
    expect(drainingSnap.phase).toEqual({ kind: 'playing' });
    expect(drainingSnap.signal.strength).toBeLessThan(1);
    expect(drainingSnap.signal.strength).toBeGreaterThan(0);

    // Wait for cannon cooldown, then fire upward to recoil back into viewport
    const cooldownSteps = Math.ceil(CANNON_COOLDOWN_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < cooldownSteps; i++) {
      world.step(idleInput({ x: 400, y: -600 }));
    }
    world.step({
      aimWorld: { x: 400, y: -600 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    for (let i = 0; i < cooldownSteps; i++) {
      world.step(idleInput({ x: 400, y: -600 }));
    }
    world.step({
      aimWorld: { x: 400, y: -600 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    for (let i = 0; i < 90; i++) {
      world.step(idleInput({ x: 400, y: 360 }));
    }

    const recoveredSnap = world.getSnapshot();
    expect(recoveredSnap.phase).toEqual({ kind: 'playing' });
    expect(recoveredSnap.signal.drainingBoundary).toBeNull();
    expect(recoveredSnap.signal.strength).toBe(1);
  });

  it('drains signal faster on the left boundary than on right, top, or bottom boundaries', () => {
    const leftWorld = new GameWorld([
      makeSandboxStage({ scrollSpeed: 600, robotSpawn: { x: 10, y: 360 } }),
    ]);
    const rightWorld = new GameWorld([
      makeSandboxStage({ scrollSpeed: 1, robotSpawn: { x: VIEWPORT_WIDTH - 10, y: 360 } }),
    ]);

    leftWorld.start();
    rightWorld.step({
      aimWorld: { x: 0, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    // Advance each until its signal begins draining
    for (let i = 0; i < 30; i++) {
      if (leftWorld.getSnapshot().signal.drainingBoundary === 'left') break;
      leftWorld.step(idleInput());
    }
    for (let i = 0; i < 30; i++) {
      if (rightWorld.getSnapshot().signal.drainingBoundary === 'right') break;
      rightWorld.step(idleInput({ x: 0, y: 360 }));
    }

    const leftStart = leftWorld.getSnapshot().signal.strength;
    const rightStart = rightWorld.getSnapshot().signal.strength;
    expect(leftWorld.getSnapshot().signal.drainingBoundary).toBe('left');
    expect(rightWorld.getSnapshot().signal.drainingBoundary).toBe('right');

    for (let i = 0; i < 30; i++) {
      leftWorld.step(idleInput());
      rightWorld.step(idleInput({ x: 0, y: 360 }));
    }

    const leftDrop = leftStart - leftWorld.getSnapshot().signal.strength;
    const rightDrop = rightStart - rightWorld.getSnapshot().signal.strength;
    expect(leftDrop).toBeGreaterThan(rightDrop * 1.8);
  });

  it('pauses and resumes cleanly without advancing time, camera, or robot position', () => {
    const world = new GameWorld([makeSandboxStage({ scrollSpeed: 60 })]);
    expect(world.togglePause()).toBe(false);
    expect(world.getSnapshot().phase).toEqual({ kind: 'ready' });

    world.step({
      aimWorld: { x: 0, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    for (let i = 0; i < 10; i++) {
      world.step(idleInput({ x: 0, y: 360 }));
    }

    expect(world.togglePause()).toBe(true);
    const pausedSnap = world.getSnapshot();
    expect(pausedSnap.phase).toEqual({ kind: 'paused' });

    for (let i = 0; i < 30; i++) {
      const evs = world.step({
        aimWorld: { x: 900, y: 100 },
        toggleLeftHook: true,
        toggleRightHook: true,
        fireCannon: true,
      });
      expect(evs).toEqual([]);
    }

    const stillPaused = world.getSnapshot();
    expect(stillPaused.phase).toEqual({ kind: 'paused' });
    expect(stillPaused.elapsedMs).toBe(pausedSnap.elapsedMs);
    expect(stillPaused.cameraX).toBe(pausedSnap.cameraX);
    expect(stillPaused.robot.position).toEqual(pausedSnap.robot.position);

    expect(world.togglePause()).toBe(false);
    expect(world.getSnapshot().phase).toEqual({ kind: 'playing' });

    world.step(idleInput({ x: 0, y: 360 }));
    const resumed = world.getSnapshot();
    expect(resumed.elapsedMs).toBeGreaterThan(pausedSnap.elapsedMs);
    expect(resumed.cameraX).toBeGreaterThan(pausedSnap.cameraX);
    expect(resumed.robot.position.x).toBeGreaterThan(pausedSnap.robot.position.x);
  });

  it('deflects normal and charged shots on heavyBreakable asteroids and shatters them on overload', () => {
    const heavyId = createAsteroidId('heavy-1');
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 420, y: 360 },
      asteroids: [
        { id: createAsteroidId('anchor-top'), kind: 'anchor', x: 420, y: 200, radius: 36 },
        { id: createAsteroidId('anchor-bot'), kind: 'anchor', x: 420, y: 520, radius: 36 },
        { id: heavyId, kind: 'heavyBreakable', x: 640, y: 360, radius: 50, hp: 6 },
      ],
    });
    const world = new GameWorld([stage]);

    // 1. Normal tap shot deflects with 0 damage
    world.step({
      aimWorld: { x: 640, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    let deflectedNormal = false;
    for (let i = 0; i < 30; i++) {
      const evs = world.step(idleInput({ x: 640, y: 360 }));
      if (evs.some((e) => e.kind === 'asteroidHit' && e.asteroidId === heavyId && e.deflected)) {
        deflectedNormal = true;
        break;
      }
    }
    expect(deflectedNormal).toBe(true);
    expect(world.getSnapshot().asteroids.find((a) => a.id === heavyId)?.hp).toBe(6);

    // 2. Full normal charged shot (no dual hooks) also deflects with 0 damage
    world.reset();
    const chargeSteps = Math.ceil(CANNON_FULL_CHARGE_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < chargeSteps; i++) {
      world.step({
        aimWorld: { x: 640, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdCannon: true,
      });
    }
    world.step(idleInput({ x: 640, y: 360 }));
    let deflectedCharged = false;
    for (let i = 0; i < 35; i++) {
      const evs = world.step(idleInput({ x: 640, y: 360 }));
      if (evs.some((e) => e.kind === 'asteroidHit' && e.asteroidId === heavyId && e.deflected)) {
        deflectedCharged = true;
        break;
      }
    }
    expect(deflectedCharged).toBe(true);
    expect(world.getSnapshot().asteroids.find((a) => a.id === heavyId)?.hp).toBe(6);

    // 3. Anchor both hooks, charge to overload, and shatter heavyBreakable in one shot
    world.reset();
    world.step({
      aimWorld: { x: 420, y: 200 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    world.step({
      aimWorld: { x: 420, y: 520 },
      toggleLeftHook: false,
      toggleRightHook: true,
      fireCannon: false,
    });
    for (let i = 0; i < 35; i++) {
      world.step(idleInput({ x: 640, y: 360 }));
      const h = world.getSnapshot().robot.hooks;
      if (h.left.kind === 'anchored' && h.right.kind === 'anchored') break;
    }
    expect(world.getSnapshot().robot.cannonCharge.canOverload).toBe(true);

    const overloadSteps = Math.ceil(CANNON_OVERLOAD_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < overloadSteps; i++) {
      const targetPos = world.getSnapshot().asteroids.find((a) => a.id === heavyId)?.position ?? {
        x: 640,
        y: 360,
      };
      world.step({
        aimWorld: targetPos,
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdCannon: true,
      });
    }
    expect(world.getSnapshot().robot.cannonCharge.tier).toBe('overload');

    const heavyPos = world.getSnapshot().asteroids.find((a) => a.id === heavyId)?.position ?? {
      x: 640,
      y: 360,
    };
    world.step(idleInput(heavyPos));

    let shatteredEvent: Extract<WorldEvent, { kind: 'asteroidShattered' }> | undefined;
    for (let i = 0; i < 40; i++) {
      const evs = world.step(idleInput(heavyPos));
      const found = evs.find(
        (e): e is Extract<WorldEvent, { kind: 'asteroidShattered' }> =>
          e.kind === 'asteroidShattered' && e.asteroidId === heavyId,
      );
      if (found) {
        shatteredEvent = found;
        break;
      }
    }
    expect(shatteredEvent).toBeDefined();
    expect(shatteredEvent?.asteroidKind).toBe('heavyBreakable');
    expect(shatteredEvent?.scoreAwarded).toBe(SCORE_HEAVY_BREAKABLE);
    expect(world.getSnapshot().score).toBe(SCORE_HEAVY_BREAKABLE);
    expect(world.getSnapshot().asteroids.find((a) => a.id === heavyId)).toBeUndefined();
  });

  it('awards score and heals damaged robot (capped at max HP) when shattering breakable and heavyBreakable asteroids', () => {
    const breakId = createAsteroidId('b-heal');
    const heavyId = createAsteroidId('h-heal');
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 400, y: 360 },
      asteroids: [
        { id: createAsteroidId('a-top'), kind: 'anchor', x: 400, y: 190, radius: 36 },
        { id: createAsteroidId('a-bot'), kind: 'anchor', x: 400, y: 530, radius: 36 },
        { id: breakId, kind: 'breakable', x: 250, y: 360, radius: 28, hp: 1 },
        { id: heavyId, kind: 'heavyBreakable', x: 640, y: 360, radius: 48, hp: 6 },
      ],
      enemies: [
        { id: createEnemyId('e-dmg'), x: 540, y: 240, radius: 18, hp: 2, fireIntervalMs: 450 },
      ],
    });
    const world = new GameWorld([stage]);

    // Anchor both hooks to stay in place while taking two enemy hits
    world.step({
      aimWorld: { x: 400, y: 190 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    world.step({
      aimWorld: { x: 400, y: 530 },
      toggleLeftHook: false,
      toggleRightHook: true,
      fireCannon: false,
    });

    let hitsTaken = 0;
    for (let i = 0; i < 120; i++) {
      const evs = world.step(idleInput({ x: 250, y: 360 }));
      for (const e of evs) {
        if (e.kind === 'robotDamaged') {
          hitsTaken++;
        }
      }
      if (hitsTaken >= 2) break;
    }
    expect(hitsTaken).toBeGreaterThanOrEqual(2);
    const hpAfterDamage = world.getSnapshot().robot.hp;
    expect(hpAfterDamage).toBe(ROBOT_MAX_HP - hitsTaken * ENEMY_PROJECTILE_DAMAGE);

    // Destroy the enemy first so it stops interfering
    for (let shot = 0; shot < 8; shot++) {
      const eSnap = world.getSnapshot().enemies[0];
      if (!eSnap) break;
      world.step({
        aimWorld: eSnap.position,
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: true,
      });
      for (let i = 0; i < 20; i++) {
        world.step(idleInput(eSnap.position));
      }
    }
    expect(world.getSnapshot().enemies).toHaveLength(0);
    expect(world.getSnapshot().score).toBe(SCORE_ENEMY);
    for (
      let i = 0;
      i < 60 && world.getSnapshot().projectiles.some((p) => p.owner === 'enemy');
      i++
    ) {
      world.step(idleInput({ x: 250, y: 360 }));
    }
    const hpBeforeBreakable = world.getSnapshot().robot.hp;

    // Shatter breakable asteroid -> +SCORE_BREAKABLE and +HEAL_BREAKABLE
    const bPos = world.getSnapshot().asteroids.find((a) => a.id === breakId)?.position ?? {
      x: 250,
      y: 360,
    };
    world.step({
      aimWorld: bPos,
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    let healedEvent: Extract<WorldEvent, { kind: 'robotHealed' }> | undefined;
    for (let i = 0; i < 30; i++) {
      const evs = world.step(idleInput(bPos));
      const found = evs.find(
        (e): e is Extract<WorldEvent, { kind: 'robotHealed' }> => e.kind === 'robotHealed',
      );
      if (found) {
        healedEvent = found;
        break;
      }
    }
    expect(healedEvent).toBeDefined();
    expect(healedEvent?.amount).toBe(HEAL_BREAKABLE);
    expect(world.getSnapshot().robot.hp).toBe(
      Math.min(ROBOT_MAX_HP, hpBeforeBreakable + HEAL_BREAKABLE),
    );
    expect(world.getSnapshot().score).toBe(SCORE_ENEMY + SCORE_BREAKABLE);

    // Wait cooldown then shatter heavyBreakable with overload -> capped at ROBOT_MAX_HP
    for (let i = 0; i < 20; i++) {
      world.step(idleInput({ x: 640, y: 360 }));
    }
    const overloadSteps = Math.ceil(CANNON_OVERLOAD_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < overloadSteps; i++) {
      const hPos = world.getSnapshot().asteroids.find((a) => a.id === heavyId)?.position ?? {
        x: 640,
        y: 360,
      };
      world.step({
        aimWorld: hPos,
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdCannon: true,
      });
    }
    const hPos = world.getSnapshot().asteroids.find((a) => a.id === heavyId)?.position ?? {
      x: 640,
      y: 360,
    };
    const hpBeforeHeavy = world.getSnapshot().robot.hp;
    world.step(idleInput(hPos));
    for (let i = 0; i < 35; i++) {
      world.step(idleInput(hPos));
      if (!world.getSnapshot().asteroids.some((a) => a.id === heavyId)) break;
    }
    expect(world.getSnapshot().robot.hp).toBe(
      Math.min(ROBOT_MAX_HP, hpBeforeHeavy + HEAL_HEAVY_BREAKABLE),
    );
    expect(world.getSnapshot().robot.hp).toBeLessThanOrEqual(ROBOT_MAX_HP);
    expect(world.getSnapshot().score).toBe(SCORE_ENEMY + SCORE_BREAKABLE + SCORE_HEAVY_BREAKABLE);
  });

  it('spawns enemy fire in range, reduces robot HP to hullDestroyed death, and lets player destroy enemies for score', () => {
    const enemyId = createEnemyId('turret-1');
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 360, y: 360 },
      enemies: [{ id: enemyId, x: 560, y: 360, radius: 18, hp: 2, fireIntervalMs: 250 }],
    });

    // 1. Enemy fires and eventually destroys robot hull
    const deathWorld = new GameWorld([stage]);
    deathWorld.start();

    let firedCount = 0;
    let damagedCount = 0;
    let diedEvent: Extract<WorldEvent, { kind: 'robotDied' }> | undefined;

    for (let i = 0; i < 400; i++) {
      const evs = deathWorld.step(idleInput());
      for (const e of evs) {
        if (e.kind === 'enemyFired' && e.enemyId === enemyId) firedCount++;
        if (e.kind === 'robotDamaged') damagedCount++;
        if (e.kind === 'robotDied') diedEvent = e;
      }
      if (diedEvent) break;
    }

    expect(firedCount).toBeGreaterThanOrEqual(Math.ceil(ROBOT_MAX_HP / ENEMY_PROJECTILE_DAMAGE));
    expect(damagedCount).toBe(Math.ceil(ROBOT_MAX_HP / ENEMY_PROJECTILE_DAMAGE));
    expect(deathWorld.getSnapshot().robot.hp).toBe(0);
    expect(deathWorld.getSnapshot().phase).toEqual({
      kind: 'dead',
      reason: { kind: 'hullDestroyed' },
    });
    expect(diedEvent?.reason).toEqual({ kind: 'hullDestroyed' });

    // 2. Player shoots enemy to destroy it and earn SCORE_ENEMY
    const killStage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 360, y: 360 },
      enemies: [{ id: enemyId, x: 560, y: 360, radius: 18, hp: 2, fireIntervalMs: 1200 }],
    });
    const killWorld = new GameWorld([killStage]);
    let enemyHitCount = 0;
    let destroyedEvent: Extract<WorldEvent, { kind: 'enemyDestroyed' }> | undefined;

    for (let shot = 0; shot < 8; shot++) {
      const eSnap = killWorld.getSnapshot().enemies[0];
      if (!eSnap) break;
      killWorld.step({
        aimWorld: eSnap.position,
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: true,
      });
      for (let i = 0; i < 20; i++) {
        const evs = killWorld.step(idleInput(eSnap.position));
        for (const e of evs) {
          if (e.kind === 'enemyHit' && e.enemyId === enemyId) enemyHitCount++;
          if (e.kind === 'enemyDestroyed' && e.enemyId === enemyId) destroyedEvent = e;
        }
        if (destroyedEvent) break;
      }
      if (destroyedEvent) break;
    }

    expect(enemyHitCount).toBe(2);
    expect(destroyedEvent).toBeDefined();
    expect(destroyedEvent?.scoreAwarded).toBe(SCORE_ENEMY);
    expect(killWorld.getSnapshot().enemies).toHaveLength(0);
    expect(killWorld.getSnapshot().score).toBe(SCORE_ENEMY);
  });

  it('gently centers the robot and equalizes chain lengths when anchored to a close and far asteroid', () => {
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 380, y: 360 },
      asteroids: [
        { id: createAsteroidId('close-a'), kind: 'anchor', x: 260, y: 360, radius: 40 },
        { id: createAsteroidId('far-a'), kind: 'anchor', x: 760, y: 360, radius: 40 },
      ],
    });
    const world = new GameWorld([stage]);

    world.step({
      aimWorld: { x: 260, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      world.step(idleInput({ x: 260, y: 360 }));
      if (world.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }

    world.step({
      aimWorld: { x: 760, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: true,
      fireCannon: false,
    });
    for (let i = 0; i < 30; i++) {
      world.step(idleInput({ x: 760, y: 360 }));
      if (world.getSnapshot().robot.hooks.right.kind === 'anchored') break;
    }

    const before = world.getSnapshot();
    const leftBefore = before.robot.hooks.left;
    const rightBefore = before.robot.hooks.right;
    expect(leftBefore.kind).toBe('anchored');
    expect(rightBefore.kind).toBe('anchored');
    if (leftBefore.kind !== 'anchored' || rightBefore.kind !== 'anchored') return;

    const mid = {
      x: (leftBefore.worldAnchor.x + rightBefore.worldAnchor.x) * 0.5,
      y: (leftBefore.worldAnchor.y + rightBefore.worldAnchor.y) * 0.5,
    };
    const initialChainDiff = Math.abs(leftBefore.chainLength - rightBefore.chainLength);
    const initialDistToMid = distance(before.robot.position, mid);
    expect(initialChainDiff).toBeGreaterThan(150);

    for (let i = 0; i < 90; i++) {
      world.step(idleInput({ x: 760, y: 360 }));
    }

    const after = world.getSnapshot();
    const leftAfter = after.robot.hooks.left;
    const rightAfter = after.robot.hooks.right;
    expect(leftAfter.kind).toBe('anchored');
    expect(rightAfter.kind).toBe('anchored');
    if (leftAfter.kind !== 'anchored' || rightAfter.kind !== 'anchored') return;

    const afterChainDiff = Math.abs(leftAfter.chainLength - rightAfter.chainLength);
    const afterDistToMid = distance(after.robot.position, mid);

    expect(afterChainDiff).toBeLessThan(initialChainDiff * 0.25);
    expect(afterDistToMid).toBeLessThan(initialDistToMid - 25);
    expect(after.robot.position.x).toBeGreaterThan(before.robot.position.x + 25);
  });

  it('pierces breakable, heavyBreakable, and enemy in a line on overload and stops at a solid anchor behind them', () => {
    const breakId = createAsteroidId('pierce-b');
    const heavyId = createAsteroidId('pierce-h');
    const enemyId = createEnemyId('pierce-e');
    const anchorId = createAsteroidId('pierce-stop');
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 300, y: 360 },
      asteroids: [
        { id: createAsteroidId('a-top'), kind: 'anchor', x: 300, y: 180, radius: 36 },
        { id: createAsteroidId('a-bot'), kind: 'anchor', x: 300, y: 540, radius: 36 },
        { id: breakId, kind: 'breakable', x: 460, y: 360, radius: 26, hp: 2 },
        { id: heavyId, kind: 'heavyBreakable', x: 580, y: 360, radius: 36, hp: CANNON_OVERLOAD_DAMAGE },
        { id: anchorId, kind: 'anchor', x: 820, y: 360, radius: 44 },
      ],
      enemies: [{ id: enemyId, x: 700, y: 360, radius: 18, hp: 2, fireIntervalMs: 5000 }],
    });
    const world = new GameWorld([stage]);

    world.step({
      aimWorld: { x: 300, y: 180 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    world.step({
      aimWorld: { x: 300, y: 540 },
      toggleLeftHook: false,
      toggleRightHook: true,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      world.step(idleInput({ x: 820, y: 360 }));
      const hooks = world.getSnapshot().robot.hooks;
      if (hooks.left.kind === 'anchored' && hooks.right.kind === 'anchored') break;
    }

    const overloadSteps = Math.ceil(CANNON_OVERLOAD_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < overloadSteps; i++) {
      world.step({
        aimWorld: { x: 820, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdCannon: true,
      });
    }

    const anchorStartX =
      world.getSnapshot().asteroids.find((a) => a.id === anchorId)?.position.x ?? 820;

    const collectedEvents: WorldEvent[] = [];
    collectedEvents.push(...world.step(idleInput({ x: 820, y: 360 })));
    for (let i = 0; i < 45; i++) {
      collectedEvents.push(...world.step(idleInput({ x: 820, y: 360 })));
      if (world.getSnapshot().projectiles.length === 0) break;
    }
    world.step(idleInput({ x: 820, y: 360 }));

    const snap = world.getSnapshot();
    expect(snap.asteroids.some((a) => a.id === breakId)).toBe(false);
    expect(snap.asteroids.some((a) => a.id === heavyId)).toBe(false);
    expect(snap.enemies.some((e) => e.id === enemyId)).toBe(false);
    expect(snap.asteroids.some((a) => a.id === anchorId)).toBe(true);
    expect(snap.projectiles).toHaveLength(0);

    const anchorEndX = snap.asteroids.find((a) => a.id === anchorId)?.position.x ?? 820;
    expect(anchorEndX).toBeGreaterThan(anchorStartX);
    expect(
      collectedEvents.some((e) => e.kind === 'asteroidHit' && e.asteroidId === anchorId),
    ).toBe(true);
  });

  it('cancels opposing player and enemy projectiles mid-air and emits projectilesCancelled', () => {
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 300, y: 360 },
      enemies: [{ id: createEnemyId('duel-e'), x: 660, y: 360, radius: 18, hp: 3, fireIntervalMs: 500 }],
    });
    const world = new GameWorld([stage]);
    world.start();

    let enemyFired = false;
    for (let i = 0; i < 60; i++) {
      const evs = world.step(idleInput({ x: 660, y: 360 }));
      if (evs.some((e) => e.kind === 'enemyFired')) {
        enemyFired = true;
        break;
      }
    }
    expect(enemyFired).toBe(true);
    expect(world.getSnapshot().projectiles.some((p) => p.owner === 'enemy')).toBe(true);

    const allEvents: WorldEvent[] = [];
    allEvents.push(
      ...world.step({
        aimWorld: { x: 660, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: true,
      }),
    );

    let cancelEvent: Extract<WorldEvent, { kind: 'projectilesCancelled' }> | undefined;
    for (let i = 0; i < 20; i++) {
      const evs = world.step(idleInput({ x: 660, y: 360 }));
      allEvents.push(...evs);
      const found = evs.find(
        (e): e is Extract<WorldEvent, { kind: 'projectilesCancelled' }> =>
          e.kind === 'projectilesCancelled',
      );
      if (found) {
        cancelEvent = found;
        break;
      }
    }

    expect(cancelEvent).toBeDefined();
    expect(cancelEvent?.position.x).toBeGreaterThan(300);
    expect(cancelEvent?.position.x).toBeLessThan(660);
    expect(allEvents.some((e) => e.kind === 'robotDamaged')).toBe(false);
    expect(allEvents.some((e) => e.kind === 'enemyHit')).toBe(false);
    expect(world.getSnapshot().projectiles).toHaveLength(0);
  });

  it('allows enemy shots to sever hook chains while player shots never sever hook chains', () => {
    const enemyStage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 360, y: 360 },
      asteroids: [{ id: createAsteroidId('ur-anchor'), kind: 'anchor', x: 520, y: 200, radius: 36 }],
      enemies: [{ id: createEnemyId('cutter'), x: 360, y: 150, radius: 18, hp: 2, fireIntervalMs: 500 }],
    });
    const enemyWorld = new GameWorld([enemyStage]);
    enemyWorld.step({
      aimWorld: { x: 520, y: 200 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      enemyWorld.step(idleInput({ x: 520, y: 200 }));
      if (enemyWorld.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    expect(enemyWorld.getSnapshot().robot.hooks.left.kind).toBe('anchored');

    // Wait for enemy at (360, 150) to fire downward along x=360, then recoil robot left-down along the pendulum arc
    let enemyFired = false;
    for (let i = 0; i < 60; i++) {
      const evs = enemyWorld.step(idleInput({ x: 520, y: 200 }));
      if (evs.some((e) => e.kind === 'enemyFired')) {
        enemyFired = true;
        break;
      }
    }
    expect(enemyFired).toBe(true);

    enemyWorld.step({
      aimWorld: { x: 560, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    let severedEvent: Extract<WorldEvent, { kind: 'hookSevered' }> | undefined;
    let damagedRobot = false;
    for (let i = 0; i < 60; i++) {
      const evs = enemyWorld.step(idleInput({ x: 560, y: 360 }));
      for (const e of evs) {
        if (e.kind === 'hookSevered' && e.hand === 'left') severedEvent = e;
        if (e.kind === 'robotDamaged') damagedRobot = true;
      }
      if (severedEvent) break;
    }
    expect(severedEvent).toBeDefined();
    expect(damagedRobot).toBe(false);
    expect(enemyWorld.getSnapshot().robot.hooks.left.kind).toBe('retracting');
    expect(enemyWorld.getSnapshot().projectiles.filter((p) => p.owner === 'enemy')).toHaveLength(0);

    const playerStage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 360, y: 420 },
      asteroids: [{ id: createAsteroidId('top-a'), kind: 'anchor', x: 360, y: 200, radius: 36 }],
    });
    const playerWorld = new GameWorld([playerStage]);
    playerWorld.step({
      aimWorld: { x: 360, y: 200 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      playerWorld.step(idleInput({ x: 360, y: 200 }));
      if (playerWorld.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    expect(playerWorld.getSnapshot().robot.hooks.left.kind).toBe('anchored');

    const playerEvents: WorldEvent[] = [];
    playerEvents.push(
      ...playerWorld.step({
        aimWorld: { x: 360, y: 200 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: true,
      }),
    );
    for (let i = 0; i < 20; i++) {
      playerEvents.push(...playerWorld.step(idleInput({ x: 360, y: 200 })));
    }
    expect(playerEvents.some((e) => e.kind === 'hookSevered')).toBe(false);
    expect(playerWorld.getSnapshot().robot.hooks.left.kind).toBe('anchored');
  });

  it('disturbs a habited asteroid once on player hit, spawns a defender enemy, and never destroys the asteroid', () => {
    const habId = createAsteroidId('hive-1');
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 300, y: 360 },
      asteroids: [
        {
          id: habId,
          kind: 'habited',
          x: 560,
          y: 360,
          radius: 44,
          defenderHp: 2,
          defenderFireIntervalMs: 2000,
        },
      ],
    });
    const world = new GameWorld([stage]);

    const initialHab = world.getSnapshot().asteroids.find((a) => a.id === habId);
    expect(initialHab?.kind).toBe('habited');
    expect(initialHab?.disturbed).toBe(false);
    expect(world.getSnapshot().enemies).toHaveLength(0);

    world.step({
      aimWorld: { x: 560, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    let disturbedEvent: Extract<WorldEvent, { kind: 'asteroidDisturbed' }> | undefined;
    for (let i = 0; i < 30; i++) {
      const evs = world.step(idleInput({ x: 560, y: 360 }));
      const found = evs.find(
        (e): e is Extract<WorldEvent, { kind: 'asteroidDisturbed' }> =>
          e.kind === 'asteroidDisturbed',
      );
      if (found) {
        disturbedEvent = found;
        break;
      }
    }

    expect(disturbedEvent).toBeDefined();
    expect(disturbedEvent?.asteroidId).toBe(habId);
    expect(disturbedEvent?.enemyId).toBe(createEnemyId(`${habId}-defender`));

    const afterFirst = world.getSnapshot();
    const habAfterFirst = afterFirst.asteroids.find((a) => a.id === habId);
    expect(habAfterFirst).toBeDefined();
    expect(habAfterFirst?.disturbed).toBe(true);
    expect(afterFirst.enemies).toHaveLength(1);
    expect(afterFirst.enemies[0]?.id).toBe(createEnemyId(`${habId}-defender`));

    const cooldownSteps = Math.ceil(CANNON_COOLDOWN_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < cooldownSteps; i++) {
      world.step(idleInput({ x: 560, y: 325 }));
    }

    let secondDisturbCount = 0;
    let secondHitHab = false;
    world.step({
      aimWorld: { x: 560, y: 325 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    for (let i = 0; i < 30; i++) {
      const evs = world.step(idleInput({ x: 560, y: 325 }));
      for (const e of evs) {
        if (e.kind === 'asteroidDisturbed') secondDisturbCount++;
        if (e.kind === 'asteroidHit' && e.asteroidId === habId) secondHitHab = true;
      }
    }

    expect(secondHitHab).toBe(true);
    expect(secondDisturbCount).toBe(0);
    expect(world.getSnapshot().asteroids.some((a) => a.id === habId)).toBe(true);
    expect(world.getSnapshot().enemies.length).toBeLessThanOrEqual(1);
  });
});
