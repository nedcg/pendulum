import { describe, expect, it } from 'vitest';
import {
  BOSS_DEATH_EXPLOSION_MS,
  BRAKE_COOLDOWN_MS,
  CAMERA_FOLLOW_LEAD_RATIO,
  CANNON_COOLDOWN_MS,
  CANNON_FULL_CHARGE_MS,
  CANNON_OVERLOAD_DAMAGE,
  CANNON_OVERLOAD_MS,
  DEFAULT_CHAIN_DISABLE_MS,
  DEFAULT_HOOK_REPAIR_TIME_MS,
  DEFAULT_OVERLOAD_EXPLOSION_RATIO,
  ENEMY_PROJECTILE_DAMAGE,
  ENEMY_PROJECTILE_SPEED,
  ENEMY_TIER_SPECS,
  FIXED_DT_MS,
  HEAL_BREAKABLE,
  HEAL_HEAVY_BREAKABLE,
  HOOK_MAX_CHAIN_LENGTH,
  HOOK_SEVERED_MIN_STUB_LENGTH,
  MAX_ASTEROID_DENSITY,
  MAX_CHAIN_DISABLE_MS,
  MAX_ENEMY_DENSITY,
  MAX_HOOK_MAX_CHAIN_LENGTH,
  MAX_HOOK_REEL_SPEED,
  MAX_HOOK_REPAIR_TIME_MS,
  MAX_OVERLOAD_EXPLOSION_RATIO,
  MAX_ROBOT_SPEED,
  MIN_CHAIN_DISABLE_MS,
  MIN_ENEMY_DENSITY,
  MIN_HOOK_MAX_CHAIN_LENGTH,
  MIN_HOOK_REPAIR_TIME_MS,
  MIN_OVERLOAD_EXPLOSION_RATIO,
  MIN_PROJECTILE_SPEED_SCALE,
  MIN_SCROLL_SPEED_SCALE,
  OVERLOAD_EXPLOSION_BASE_RADIUS,
  PROJECTILE_SPEED,
  PROPULSION_CONVERT_MS,
  PROPULSION_DURATION_MS,
  PROPULSION_IGNITE_MS,
  ROBOT_DEATH_EXPLOSION_MS,
  ROBOT_MAX_HP,
  ROBOT_RADIUS,
  SCORE_BOSS,
  SCORE_BREAKABLE,
  SCORE_ENEMY,
  SCORE_HEAVY_BREAKABLE,
  SCORE_OVERLOAD_KILL_BONUS_RATIO,
  SHIELD_BLOCK_ENERGY_COST,
  SHIELD_MAX_ENERGY,
  SHIELD_MIN_ACTIVATE_ENERGY,
  SHIELD_RECHARGE_DELAY_MS,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
} from '../src/game/config';
import { computeShoulderWorldPosition } from '../src/game/hooks';
import { distance } from '../src/game/math';
import { STAGES } from '../src/game/stages';
import {
  clearSaveRun,
  DEFAULT_GAME_OPTIONS,
  loadOptions,
  loadSaveRun,
  saveOptions,
  saveRunProgress,
} from '../src/game/storage';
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
      makeSandboxStage({
        length: VIEWPORT_WIDTH,
        scrollSpeed: 1,
        robotSpawn: { x: VIEWPORT_WIDTH - 40, y: 360 },
      }),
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

  it('enters navigation-mode propelling on finishLineX, turns cannon backward to Math.PI, ignites, cruises rightward, and ignores OOB/enemy damage', () => {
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
      stage: 'converting',
      cannonMorph: 0,
      thrustRatio: 0,
    });
    expect(startSnap.robot.hooks.left).toEqual({ kind: 'stowed' });
    expect(startSnap.robot.hooks.right).toEqual({ kind: 'stowed' });
    expect(Math.abs(startSnap.robot.aimAngle)).toBeLessThan(0.5);

    const lockedElapsedMs = startSnap.elapsedMs;
    const hpAtPropulsionStart = startSnap.robot.hp;
    const convertCameraX = startSnap.cameraX;
    const convertCameraY = startSnap.cameraY;
    expect(world.togglePause()).toBe(false);
    expect(world.getSnapshot().phase.kind).toBe('propelling');

    const normalMaxCameraX = stage.length - VIEWPORT_WIDTH;
    const convertMidSteps = Math.floor(PROPULSION_CONVERT_MS / 2 / FIXED_DT_MS);
    for (let i = 0; i < convertMidSteps; i++) {
      const evs = world.step(idleInput({ x: 1500, y: 360 }));
      expect(evs.some((e) => e.kind === 'robotDamaged')).toBe(false);
      expect(evs.some((e) => e.kind === 'robotDied')).toBe(false);
      expect(evs.some((e) => e.kind === 'stageCleared')).toBe(false);
    }

    const convertSnap = world.getSnapshot();
    expect(convertSnap.phase.kind).toBe('propelling');
    if (convertSnap.phase.kind === 'propelling') {
      expect(convertSnap.phase.stage).toBe('converting');
      expect(convertSnap.phase.cannonMorph).toBeGreaterThan(0.2);
      expect(convertSnap.phase.cannonMorph).toBeLessThan(0.8);
      expect(convertSnap.phase.thrustRatio).toBe(0);
    }
    expect(convertSnap.cameraX).toBeGreaterThanOrEqual(convertCameraX);
    expect(Math.abs(convertSnap.cameraY - convertCameraY)).toBeLessThan(1);
    expect(Math.abs(Math.abs(convertSnap.robot.aimAngle) - Math.PI)).toBeLessThan(0.05);

    let ignitedEvent: WorldEvent | undefined;
    let sawIgniting = false;
    let sawCruising = false;
    let clearedEvent: WorldEvent | undefined;
    const maxRemainingSteps = Math.ceil(PROPULSION_DURATION_MS / FIXED_DT_MS) + 5;
    for (let i = 0; i < maxRemainingSteps; i++) {
      const evs = world.step(idleInput({ x: 1500, y: 360 }));
      expect(evs.some((e) => e.kind === 'robotDamaged')).toBe(false);
      expect(evs.some((e) => e.kind === 'robotDied')).toBe(false);
      if (!ignitedEvent) {
        const foundIgnite = evs.find((e) => e.kind === 'propulsionIgnited');
        if (foundIgnite) {
          ignitedEvent = foundIgnite;
          const expectedCenterX = stage.finishLineX;
          const expectedCenterY = VIEWPORT_HEIGHT * 0.5;
          expect(Math.abs(foundIgnite.position.x - expectedCenterX)).toBeLessThan(5);
          expect(Math.abs(foundIgnite.position.y - expectedCenterY)).toBeLessThan(5);
        }
      }
      const snap = world.getSnapshot();
      if (snap.phase.kind === 'propelling') {
        if (snap.phase.stage === 'igniting') {
          sawIgniting = true;
          expect(snap.phase.cannonMorph).toBe(1);
          expect(snap.phase.thrustRatio).toBeGreaterThanOrEqual(0);
          expect(snap.phase.thrustRatio).toBeLessThanOrEqual(1);
        } else if (snap.phase.stage === 'cruising') {
          sawCruising = true;
          expect(snap.phase.cannonMorph).toBe(1);
          expect(snap.phase.thrustRatio).toBe(1);
        }
      }
      clearedEvent = evs.find((e) => e.kind === 'stageCleared');
      if (clearedEvent) break;
    }

    expect(ignitedEvent).toBeDefined();
    expect(sawIgniting).toBe(true);
    expect(sawCruising).toBe(true);
    expect(clearedEvent).toBeDefined();

    const finalSnap = world.getSnapshot();
    expect(finalSnap.phase).toEqual({ kind: 'cleared' });
    expect(finalSnap.elapsedMs).toBe(lockedElapsedMs);
    expect(Math.abs(Math.abs(finalSnap.robot.aimAngle) - Math.PI)).toBeLessThan(0.05);
    expect(finalSnap.robot.velocity.x).toBeGreaterThan(MAX_ROBOT_SPEED);
    expect(finalSnap.robot.hp).toBe(hpAtPropulsionStart);
    expect(finalSnap.signal.strength).toBe(1);
    expect(finalSnap.signal.drainingBoundary).toBeNull();
    expect(finalSnap.cameraX).toBeGreaterThan(normalMaxCameraX + 900);
    expect(finalSnap.scoreBreakdown.timeBonus).toBeGreaterThan(0);
    expect(finalSnap.score).toBe(finalSnap.scoreBreakdown.totalScore);
    expect(PROPULSION_CONVERT_MS + PROPULSION_IGNITE_MS).toBeLessThan(PROPULSION_DURATION_MS);
  });

  it('applies devParams for scrollSpeedScale, asteroidDensity, enemyDensity, hookReelSpeed, and projectileSpeedScale', () => {
    const liveWorld = new GameWorld(STAGES, 0);
    liveWorld.start();
    for (let i = 0; i < 30; i++) {
      liveWorld.step(idleInput());
    }
    const camBefore = liveWorld.getSnapshot().cameraX;
    const elapsedBefore = liveWorld.getSnapshot().elapsedMs;

    liveWorld.setDevParams({ scrollSpeedScale: 2, hookRepairTimeMs: 4500 });
    expect(liveWorld.getSnapshot().elapsedMs).toBe(elapsedBefore);
    expect(liveWorld.getDevParams().hookRepairTimeMs).toBe(4500);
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
      hookRepairTimeMs: 99999,
      projectileSpeedScale: 0.01,
      scrollSpeedScale: 0.01,
    });
    expect(liveWorld.getDevParams().asteroidDensity).toBe(MAX_ASTEROID_DENSITY);
    expect(liveWorld.getDevParams().enemyDensity).toBe(MIN_ENEMY_DENSITY);
    expect(liveWorld.getDevParams().hookReelSpeed).toBe(MAX_HOOK_REEL_SPEED);
    expect(liveWorld.getDevParams().hookRepairTimeMs).toBe(MAX_HOOK_REPAIR_TIME_MS);
    expect(liveWorld.getDevParams().projectileSpeedScale).toBe(MIN_PROJECTILE_SPEED_SCALE);
    expect(liveWorld.getDevParams().scrollSpeedScale).toBe(MIN_SCROLL_SPEED_SCALE);

    liveWorld.setDevParams({ enemyDensity: 99, hookRepairTimeMs: -500 });
    expect(liveWorld.getDevParams().enemyDensity).toBe(MAX_ENEMY_DENSITY);
    expect(liveWorld.getDevParams().hookRepairTimeMs).toBe(MIN_HOOK_REPAIR_TIME_MS);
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
      makeSandboxStage({
        length: VIEWPORT_WIDTH,
        scrollSpeed: 1,
        robotSpawn: { x: VIEWPORT_WIDTH - 10, y: 360 },
      }),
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
    const dyingSnap = deathWorld.getSnapshot();
    expect(dyingSnap.phase.kind).toBe('dying');
    if (dyingSnap.phase.kind === 'dying') {
      expect(dyingSnap.phase.reason).toEqual({ kind: 'hullDestroyed' });
      expect(dyingSnap.phase.durationMs).toBe(ROBOT_DEATH_EXPLOSION_MS);
    }
    expect(diedEvent?.reason).toEqual({ kind: 'hullDestroyed' });

    const dyingSteps = Math.ceil(ROBOT_DEATH_EXPLOSION_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < dyingSteps; i++) {
      deathWorld.step(idleInput());
      if (deathWorld.getSnapshot().phase.kind === 'dead') break;
    }
    expect(deathWorld.getSnapshot().phase).toEqual({
      kind: 'dead',
      reason: { kind: 'hullDestroyed' },
    });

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
    const damagedSnap = enemyWorld.getSnapshot();
    const damagedHook = damagedSnap.robot.hooks.left;
    expect(damagedHook.kind).toBe('damaged');
    if (damagedHook.kind !== 'damaged') {
      throw new Error('Expected left hook to be damaged');
    }
    expect(damagedHook.remainingMs).toBe(DEFAULT_HOOK_REPAIR_TIME_MS);
    expect(damagedHook.totalMs).toBe(DEFAULT_HOOK_REPAIR_TIME_MS);
    const initialShoulder = computeShoulderWorldPosition(
      damagedSnap.robot.position,
      damagedSnap.robot.aimAngle,
      'left',
    );
    const initialTipDist = distance(initialShoulder, damagedHook.position);
    expect(initialTipDist).toBeGreaterThanOrEqual(HOOK_SEVERED_MIN_STUB_LENGTH - 1e-3);
    expect(enemyWorld.getSnapshot().projectiles.filter((p) => p.owner === 'enemy')).toHaveLength(0);

    const ignoredEvents = enemyWorld.step({
      aimWorld: { x: 520, y: 200 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    expect(ignoredEvents.some((e) => e.kind === 'hookLaunched' && e.hand === 'left')).toBe(false);
    const stillSnap = enemyWorld.getSnapshot();
    const stillDamaged = stillSnap.robot.hooks.left;
    expect(stillDamaged.kind).toBe('damaged');
    if (stillDamaged.kind === 'damaged') {
      expect(stillDamaged.remainingMs).toBeLessThan(DEFAULT_HOOK_REPAIR_TIME_MS);
      const nextShoulder = computeShoulderWorldPosition(
        stillSnap.robot.position,
        stillSnap.robot.aimAngle,
        'left',
      );
      expect(distance(nextShoulder, stillDamaged.position)).toBeLessThan(initialTipDist);
    }

    let repairedEvent: Extract<WorldEvent, { kind: 'hookRepaired' }> | undefined;
    let prevDist = initialTipDist;
    const repairSteps = Math.ceil(DEFAULT_HOOK_REPAIR_TIME_MS / FIXED_DT_MS) + 5;
    for (let i = 0; i < repairSteps; i++) {
      const evs = enemyWorld.step(idleInput({ x: 520, y: 200 }));
      const stepSnap = enemyWorld.getSnapshot();
      const stepHook = stepSnap.robot.hooks.left;
      if (stepHook.kind === 'damaged') {
        const stepShoulder = computeShoulderWorldPosition(
          stepSnap.robot.position,
          stepSnap.robot.aimAngle,
          'left',
        );
        const stepDist = distance(stepShoulder, stepHook.position);
        expect(stepDist).toBeLessThanOrEqual(prevDist + 1e-6);
        prevDist = stepDist;
      }
      const found = evs.find(
        (e): e is Extract<WorldEvent, { kind: 'hookRepaired' }> =>
          e.kind === 'hookRepaired' && e.hand === 'left',
      );
      if (found) {
        repairedEvent = found;
        break;
      }
    }
    expect(repairedEvent).toBeDefined();
    expect(enemyWorld.getSnapshot().robot.hooks.left).toEqual({ kind: 'stowed' });

    const instantWorld = new GameWorld([enemyStage], 0, { hookRepairTimeMs: 0 });
    instantWorld.step({
      aimWorld: { x: 520, y: 200 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      instantWorld.step(idleInput({ x: 520, y: 200 }));
      if (instantWorld.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    for (let i = 0; i < 60; i++) {
      const evs = instantWorld.step(idleInput({ x: 520, y: 200 }));
      if (evs.some((e) => e.kind === 'enemyFired')) break;
    }
    instantWorld.step({
      aimWorld: { x: 560, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    let instantSevered = false;
    for (let i = 0; i < 60; i++) {
      const evs = instantWorld.step(idleInput({ x: 560, y: 360 }));
      if (evs.some((e) => e.kind === 'hookSevered' && e.hand === 'left')) {
        instantSevered = true;
        break;
      }
    }
    expect(instantSevered).toBe(true);
    expect(instantWorld.getSnapshot().robot.hooks.left.kind).toBe('retracting');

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

  it('disturbs a habited asteroid once on player hit, spawns two defender enemies, and never destroys the asteroid', () => {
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
    const expectedIds = [
      createEnemyId(`${habId}-defender-1`),
      createEnemyId(`${habId}-defender-2`),
    ];
    expect(disturbedEvent?.enemyIds).toEqual(expectedIds);

    const afterFirst = world.getSnapshot();
    const habAfterFirst = afterFirst.asteroids.find((a) => a.id === habId);
    expect(habAfterFirst).toBeDefined();
    expect(habAfterFirst?.disturbed).toBe(true);
    expect(afterFirst.enemies).toHaveLength(2);
    expect(afterFirst.enemies.map((e) => e.id)).toEqual(expectedIds);

    const cooldownSteps = Math.ceil(CANNON_COOLDOWN_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < cooldownSteps; i++) {
      world.step(idleInput({ x: 560, y: 360 }));
    }

    let secondDisturbCount = 0;
    let secondHitHab = false;
    world.step({
      aimWorld: { x: 560, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    for (let i = 0; i < 30; i++) {
      const evs = world.step(idleInput({ x: 560, y: 360 }));
      for (const e of evs) {
        if (e.kind === 'asteroidDisturbed') secondDisturbCount++;
        if (e.kind === 'asteroidHit' && e.asteroidId === habId) secondHitHab = true;
      }
    }

    expect(secondHitHab).toBe(true);
    expect(secondDisturbCount).toBe(0);
    expect(world.getSnapshot().asteroids.some((a) => a.id === habId)).toBe(true);
    expect(world.getSnapshot().enemies.length).toBeLessThanOrEqual(2);
  });

  it('follows forward robot movement past the lead threshold without moving backward or exceeding maxCameraX', () => {
    const stageLength = 2200;
    const maxCameraX = stageLength - VIEWPORT_WIDTH;
    const scrollSpeed = 20;
    const leadX = VIEWPORT_WIDTH * CAMERA_FOLLOW_LEAD_RATIO;

    const world = new GameWorld([
      makeSandboxStage({
        length: stageLength,
        scrollSpeed,
        robotSpawn: { x: leadX + 180, y: 360 },
        finishLineX: stageLength - 100,
      }),
    ]);

    world.step({
      aimWorld: { x: 0, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    const baseScrollAfter60 = (scrollSpeed * 60 * FIXED_DT_MS) / 1000;
    for (let i = 0; i < 60; i++) {
      world.step(idleInput({ x: 0, y: 360 }));
    }
    const camAfterAdvance = world.getSnapshot().cameraX;
    expect(camAfterAdvance).toBeGreaterThan(baseScrollAfter60 + 150);

    world.step({
      aimWorld: { x: stageLength + 500, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    let prevCamX = camAfterAdvance;
    for (let i = 0; i < 30; i++) {
      world.step(idleInput({ x: stageLength + 500, y: 360 }));
      const nextCamX = world.getSnapshot().cameraX;
      expect(nextCamX).toBeGreaterThanOrEqual(prevCamX);
      prevCamX = nextCamX;
    }

    const clampWorld = new GameWorld([
      makeSandboxStage({
        length: stageLength,
        scrollSpeed: 10,
        robotSpawn: { x: stageLength - 220, y: 360 },
        finishLineX: stageLength - 40,
      }),
    ]);
    clampWorld.start();
    for (let i = 0; i < 90; i++) {
      clampWorld.step(idleInput());
      expect(clampWorld.getSnapshot().cameraX).toBeLessThanOrEqual(maxCameraX);
    }
    expect(clampWorld.getSnapshot().cameraX).toBeCloseTo(maxCameraX, 1);
  });

  it('activates W shield, blocks enemy projectiles without hull damage, drains/depletes energy, and recharges past threshold', () => {
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 300, y: 360 },
      enemies: [
        {
          id: createEnemyId('shield-shooter'),
          x: 560,
          y: 360,
          radius: 18,
          hp: 2,
          fireIntervalMs: 120,
          tier: 'small',
          archetype: 'spaceship',
        },
      ],
    });
    const world = new GameWorld([stage]);

    const activateEvents = world.step({
      aimWorld: { x: 560, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: false,
      holdShield: true,
    });
    expect(world.getSnapshot().phase).toEqual({ kind: 'playing' });
    expect(activateEvents.some((e) => e.kind === 'shieldActivated')).toBe(true);
    expect(world.getSnapshot().robot.shield.active).toBe(true);
    expect(world.getSnapshot().robot.shield.status).toBe('active');
    expect(world.getSnapshot().robot.shield.energy).toBeLessThan(SHIELD_MAX_ENERGY);

    let blockedEvent: Extract<WorldEvent, { kind: 'shieldBlocked' }> | undefined;
    let damagedCount = 0;
    for (let i = 0; i < 60; i++) {
      const evs = world.step({
        aimWorld: { x: 560, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdShield: true,
      });
      for (const e of evs) {
        if (e.kind === 'shieldBlocked' && !blockedEvent) {
          blockedEvent = e;
        }
        if (e.kind === 'robotDamaged') {
          damagedCount++;
        }
      }
      if (blockedEvent) break;
    }

    expect(blockedEvent).toBeDefined();
    expect(damagedCount).toBe(0);
    expect(world.getSnapshot().robot.hp).toBe(ROBOT_MAX_HP);
    expect(blockedEvent!.remainingEnergy).toBeLessThan(
      SHIELD_MAX_ENERGY - SHIELD_BLOCK_ENERGY_COST + 1,
    );

    let brokenEvent: WorldEvent | undefined;
    for (let i = 0; i < 180; i++) {
      const evs = world.step({
        aimWorld: { x: 560, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdShield: true,
      });
      brokenEvent = evs.find((e) => e.kind === 'shieldBroken');
      if (brokenEvent) break;
    }

    expect(brokenEvent).toBeDefined();
    expect(world.getSnapshot().robot.shield.status).toBe('depleted');
    expect(world.getSnapshot().robot.shield.active).toBe(false);
    expect(world.getSnapshot().robot.shield.energy).toBe(0);

    // Holding shield while depleted does not reactivate until recharged past threshold
    const delaySteps = Math.ceil(SHIELD_RECHARGE_DELAY_MS / FIXED_DT_MS);
    for (let i = 0; i < delaySteps + 5; i++) {
      const evs = world.step({
        aimWorld: { x: 560, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdShield: true,
      });
      expect(evs.some((e) => e.kind === 'shieldActivated')).toBe(false);
    }

    // Release and allow recharge past SHIELD_MIN_ACTIVATE_ENERGY
    const rechargeWorld = new GameWorld([makeSandboxStage({ scrollSpeed: 1 })]);
    for (let i = 0; i < 200; i++) {
      rechargeWorld.step({
        aimWorld: { x: 500, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdShield: true,
      });
      if (rechargeWorld.getSnapshot().robot.shield.status === 'depleted') break;
    }
    expect(rechargeWorld.getSnapshot().robot.shield.status).toBe('depleted');

    for (let i = 0; i < 120; i++) {
      rechargeWorld.step(idleInput());
      if (rechargeWorld.getSnapshot().robot.shield.status === 'ready') break;
    }
    const rechargedSnap = rechargeWorld.getSnapshot().robot.shield;
    expect(rechargedSnap.status).toBe('ready');
    expect(rechargedSnap.energy).toBeGreaterThanOrEqual(SHIELD_MIN_ACTIVATE_ENERGY);
  });

  it('enforces enemy tiers and archetypes: big enemies deflect non-overload shots and die to overload, while habited defenders spawn as crawlers', () => {
    const bigId = createEnemyId('big-ship');
    const medId = createEnemyId('med-ship');
    const habId = createAsteroidId('hab-nest');

    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 450, y: 360 },
      asteroids: [
        { id: createAsteroidId('a-top'), kind: 'anchor', x: 450, y: 170, radius: 40 },
        { id: createAsteroidId('a-bot'), kind: 'anchor', x: 450, y: 550, radius: 40 },
        {
          id: habId,
          kind: 'habited',
          x: 260,
          y: 360,
          radius: 42,
          defenderHp: 2,
          defenderFireIntervalMs: 2200,
        },
      ],
      enemies: [
        {
          id: bigId,
          x: 720,
          y: 360,
          radius: ENEMY_TIER_SPECS.big.radius,
          hp: ENEMY_TIER_SPECS.big.hp,
          fireIntervalMs: 99999,
          tier: 'big',
          archetype: 'spaceship',
        },
        {
          id: medId,
          x: 920,
          y: 360,
          radius: ENEMY_TIER_SPECS.medium.radius,
          hp: ENEMY_TIER_SPECS.medium.hp,
          fireIntervalMs: 99999,
          tier: 'medium',
          archetype: 'spaceship',
        },
      ],
    });
    const world = new GameWorld([stage]);

    const initialBig = world.getSnapshot().enemies.find((e) => e.id === bigId);
    const initialMed = world.getSnapshot().enemies.find((e) => e.id === medId);
    expect(initialBig?.archetype).toBe('spaceship');
    expect(initialBig?.tier).toBe('big');
    expect(initialMed?.archetype).toBe('spaceship');
    expect(initialMed?.tier).toBe('medium');

    // Anchor both hooks so robot stays braced and can overload later
    world.step({
      aimWorld: { x: 450, y: 170 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      world.step(idleInput({ x: 450, y: 170 }));
      if (world.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    world.step({
      aimWorld: { x: 450, y: 550 },
      toggleLeftHook: false,
      toggleRightHook: true,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      world.step(idleInput({ x: 450, y: 550 }));
      if (world.getSnapshot().robot.hooks.right.kind === 'anchored') break;
    }

    // Fire normal shot at big enemy -> deflected, HP unchanged
    const bigPos1 = world.getSnapshot().enemies.find((e) => e.id === bigId)!.position;
    world.step({
      aimWorld: bigPos1,
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    let deflectedHit: Extract<WorldEvent, { kind: 'enemyHit' }> | undefined;
    for (let i = 0; i < 30; i++) {
      const evs = world.step(idleInput(bigPos1));
      const found = evs.find(
        (e): e is Extract<WorldEvent, { kind: 'enemyHit' }> =>
          e.kind === 'enemyHit' && e.enemyId === bigId,
      );
      if (found) {
        deflectedHit = found;
        break;
      }
    }
    expect(deflectedHit?.deflected).toBe(true);
    expect(deflectedHit?.remainingHp).toBe(ENEMY_TIER_SPECS.big.hp);
    expect(world.getSnapshot().enemies.find((e) => e.id === bigId)?.hp).toBe(
      ENEMY_TIER_SPECS.big.hp,
    );

    // Wait for cooldown, then charge overload and fire at big enemy
    const cooldownSteps = Math.ceil(CANNON_COOLDOWN_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < cooldownSteps; i++) {
      world.step(idleInput(bigPos1));
    }
    const overloadSteps = Math.ceil(CANNON_OVERLOAD_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < overloadSteps; i++) {
      const target = world.getSnapshot().enemies.find((e) => e.id === bigId)!.position;
      world.step({
        aimWorld: target,
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdCannon: true,
      });
    }
    const bigPos2 = world.getSnapshot().enemies.find((e) => e.id === bigId)!.position;
    world.step(idleInput(bigPos2));

    let destroyedBig: Extract<WorldEvent, { kind: 'enemyDestroyed' }> | undefined;
    for (let i = 0; i < 40; i++) {
      const evs = world.step(idleInput(bigPos2));
      const found = evs.find(
        (e): e is Extract<WorldEvent, { kind: 'enemyDestroyed' }> =>
          e.kind === 'enemyDestroyed' && e.enemyId === bigId,
      );
      if (found) {
        destroyedBig = found;
        break;
      }
    }

    expect(destroyedBig).toBeDefined();
    expect(destroyedBig?.tier).toBe('big');
    expect(destroyedBig?.archetype).toBe('spaceship');
    expect(destroyedBig?.overloadKill).toBe(true);
    const expectedBonus = Math.round(
      ENEMY_TIER_SPECS.big.score * SCORE_OVERLOAD_KILL_BONUS_RATIO,
    );
    expect(destroyedBig?.overloadBonusAwarded).toBe(expectedBonus);
    expect(destroyedBig?.scoreAwarded).toBe(ENEMY_TIER_SPECS.big.score + expectedBonus);

    // Disturb habited asteroid -> defenders spawn as crawlers
    for (let i = 0; i < cooldownSteps; i++) {
      world.step(idleInput({ x: 260, y: 360 }));
    }
    world.step({
      aimWorld: { x: 260, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    for (let i = 0; i < 30; i++) {
      const evs = world.step(idleInput({ x: 260, y: 360 }));
      if (evs.some((e) => e.kind === 'asteroidDisturbed')) break;
    }
    const crawlers = world
      .getSnapshot()
      .enemies.filter((e) => e.id.startsWith(`${habId}-defender-`));
    expect(crawlers).toHaveLength(2);
    for (const c of crawlers) {
      expect(c.archetype).toBe('crawler');
      expect(c.tier).toBe('small');
    }
  });

  it('computes final score from breakables, heavy breakables, enemies, overload kills, and completion time', () => {
    // 1. Compare overload kill vs normal kill on a small enemy
    const makeEnemyStage = (): StageDefinition =>
      makeSandboxStage({
        scrollSpeed: 1,
        robotSpawn: { x: 450, y: 360 },
        asteroids: [
          { id: createAsteroidId('s-top'), kind: 'anchor', x: 450, y: 170, radius: 40 },
          { id: createAsteroidId('s-bot'), kind: 'anchor', x: 450, y: 550, radius: 40 },
        ],
        enemies: [
          {
            id: createEnemyId('score-e'),
            x: 680,
            y: 360,
            radius: 18,
            hp: 2,
            fireIntervalMs: 5000,
            tier: 'small',
            archetype: 'spaceship',
          },
        ],
      });

    const normalWorld = new GameWorld([makeEnemyStage()]);
    for (let shot = 0; shot < 2; shot++) {
      const target = normalWorld.getSnapshot().enemies[0]!.position;
      normalWorld.step({
        aimWorld: target,
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: true,
      });
      const cooldownSteps = Math.ceil(CANNON_COOLDOWN_MS / FIXED_DT_MS) + 10;
      for (let i = 0; i < cooldownSteps; i++) {
        normalWorld.step(idleInput(target));
        if (normalWorld.getSnapshot().enemies.length === 0) break;
      }
    }

    const overloadWorld = new GameWorld([makeEnemyStage()]);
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
      const target = overloadWorld.getSnapshot().enemies[0]!.position;
      overloadWorld.step({
        aimWorld: target,
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdCannon: true,
      });
    }
    const targetPos = overloadWorld.getSnapshot().enemies[0]!.position;
    overloadWorld.step(idleInput(targetPos));
    for (let i = 0; i < 30; i++) {
      overloadWorld.step(idleInput(targetPos));
      if (overloadWorld.getSnapshot().enemies.length === 0) break;
    }

    const normalSnap = normalWorld.getSnapshot();
    const overloadSnap = overloadWorld.getSnapshot();
    expect(normalSnap.scoreBreakdown.enemiesDestroyed).toBe(1);
    expect(normalSnap.scoreBreakdown.overloadKills).toBe(0);
    expect(normalSnap.scoreBreakdown.overloadBonusPoints).toBe(0);
    expect(normalSnap.score).toBe(SCORE_ENEMY);

    expect(overloadSnap.scoreBreakdown.enemiesDestroyed).toBe(1);
    expect(overloadSnap.scoreBreakdown.overloadKills).toBe(1);
    expect(overloadSnap.scoreBreakdown.overloadBonusPoints).toBe(
      Math.round(SCORE_ENEMY * SCORE_OVERLOAD_KILL_BONUS_RATIO),
    );
    expect(overloadSnap.score).toBeGreaterThan(normalSnap.score);

    // 2. Compare fast vs slow clear time bonus and verify asteroid points
    const makeClearStage = (): StageDefinition =>
      makeSandboxStage({
        length: 1400,
        scrollSpeed: 10,
        robotSpawn: { x: 860, y: 360 },
        finishLineX: 1120,
        asteroids: [
          { id: createAsteroidId('b-score'), kind: 'breakable', x: 640, y: 360, radius: 30, hp: 1 },
        ],
      });

    const runToClear = (waitStepsBeforeLaunch: number) => {
      const w = new GameWorld([makeClearStage()]);
      w.start();
      for (let i = 0; i < waitStepsBeforeLaunch; i++) {
        w.step(idleInput({ x: 640, y: 360 }));
      }
      // Shoot breakable to the left -> shatters breakable AND recoils robot rightward toward finishLineX
      w.step({
        aimWorld: { x: 640, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: true,
      });
      for (let i = 0; i < 400; i++) {
        w.step(idleInput({ x: 640, y: 360 }));
        if (w.getSnapshot().phase.kind === 'cleared') break;
      }
      return w.getSnapshot();
    };

    const fastSnap = runToClear(0);
    const slowSnap = runToClear(180);

    expect(fastSnap.phase).toEqual({ kind: 'cleared' });
    expect(slowSnap.phase).toEqual({ kind: 'cleared' });
    expect(fastSnap.scoreBreakdown.breakablesDestroyed).toBe(1);
    expect(fastSnap.scoreBreakdown.asteroidPoints).toBe(SCORE_BREAKABLE);
    expect(fastSnap.scoreBreakdown.timeBonus).toBeGreaterThan(
      slowSnap.scoreBreakdown.timeBonus,
    );
    expect(fastSnap.score).toBe(fastSnap.scoreBreakdown.totalScore);
    expect(fastSnap.score).toBeGreaterThan(slowSnap.score);
  });

  it('pierces inferior enemy shots with overload while normal shots still cancel 1-for-1', () => {
    const makeDuelStage = (): StageDefinition =>
      makeSandboxStage({
        scrollSpeed: 1,
        robotSpawn: { x: 420, y: 360 },
        asteroids: [
          { id: createAsteroidId('ov-top'), kind: 'anchor', x: 420, y: 170, radius: 40 },
          { id: createAsteroidId('ov-bot'), kind: 'anchor', x: 420, y: 550, radius: 40 },
        ],
        enemies: [
          {
            id: createEnemyId('duel-shooter'),
            x: 820,
            y: 360,
            radius: 22,
            hp: 2,
            fireIntervalMs: 120,
          },
        ],
      });

    // 1. Normal shot cancels 1-for-1 with enemy shot and does not hit the enemy behind it
    const normalWorld = new GameWorld([makeDuelStage()]);
    normalWorld.start();
    for (let i = 0; i < 20; i++) {
      normalWorld.step(idleInput({ x: 820, y: 360 }));
      if (normalWorld.getSnapshot().projectiles.some((p) => p.owner === 'enemy')) break;
    }
    const enemyShotBeforeNormal = normalWorld
      .getSnapshot()
      .projectiles.find((p) => p.owner === 'enemy');
    expect(enemyShotBeforeNormal).toBeDefined();
    const normalAim = enemyShotBeforeNormal!.position;
    const normalEvents: WorldEvent[] = [];
    normalEvents.push(
      ...normalWorld.step({
        aimWorld: normalAim,
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: true,
      }),
    );
    for (let i = 0; i < 30; i++) {
      normalEvents.push(...normalWorld.step(idleInput(normalAim)));
    }
    expect(normalEvents.some((e) => e.kind === 'projectilesCancelled')).toBe(true);
    expect(normalEvents.some((e) => e.kind === 'enemyHit')).toBe(false);
    expect(normalWorld.getSnapshot().enemies).toHaveLength(1);

    // 2. Overload shot cancels enemy shot(s) AND pierces straight through to destroy the enemy behind
    const overloadWorld = new GameWorld([makeDuelStage()]);
    overloadWorld.step({
      aimWorld: { x: 420, y: 170 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      overloadWorld.step(idleInput({ x: 420, y: 170 }));
      if (overloadWorld.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    overloadWorld.step({
      aimWorld: { x: 420, y: 550 },
      toggleLeftHook: false,
      toggleRightHook: true,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      overloadWorld.step(idleInput({ x: 420, y: 550 }));
      if (overloadWorld.getSnapshot().robot.hooks.right.kind === 'anchored') break;
    }

    const overloadSteps = Math.ceil(CANNON_OVERLOAD_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < overloadSteps; i++) {
      const target = overloadWorld.getSnapshot().enemies[0]!.position;
      overloadWorld.step({
        aimWorld: target,
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdCannon: true,
        holdShield: true,
      });
    }
    // Ensure at least one enemy projectile is in flight directly between robot and enemy
    for (let i = 0; i < 15; i++) {
      const snap = overloadWorld.getSnapshot();
      const target = snap.enemies[0]!.position;
      if (snap.projectiles.some((p) => p.owner === 'enemy' && p.position.x > snap.robot.position.x + 80)) {
        break;
      }
      overloadWorld.step({
        aimWorld: target,
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdCannon: true,
        holdShield: true,
      });
    }
    const targetPos = overloadWorld.getSnapshot().enemies[0]!.position;
    const overloadEvents: WorldEvent[] = [];
    // Release cannon to fire overload shot
    overloadEvents.push(...overloadWorld.step(idleInput(targetPos)));
    for (let i = 0; i < 40; i++) {
      overloadEvents.push(...overloadWorld.step(idleInput(targetPos)));
      if (overloadWorld.getSnapshot().enemies.length === 0) break;
    }

    expect(overloadEvents.some((e) => e.kind === 'projectilesCancelled')).toBe(true);
    expect(overloadEvents.some((e) => e.kind === 'enemyDestroyed')).toBe(true);
    expect(overloadWorld.getSnapshot().enemies).toHaveLength(0);
  });

  it('triggers Stage 3 boss intro, expanded 2D bossFight arena with containment, and propulsion clear on boss defeat', () => {
    const stage3Boss = STAGES[2]!.boss!;
    const bossStage = makeSandboxStage({
      id: 'boss-arena-test',
      name: 'Boss Arena Test',
      length: 5200,
      scrollSpeed: 10,
      robotSpawn: { x: 4860, y: 360 },
      finishLineX: 5010,
      boss: {
        ...stage3Boss,
        hp: 4,
        spawnPosition: { x: 5450, y: 360 },
      },
    });
    const world = new GameWorld([bossStage]);

    // Propel robot rightward across finishLineX
    world.step({
      aimWorld: { x: 4400, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    let encounteredEvent: WorldEvent | undefined;
    for (let i = 0; i < 120; i++) {
      const evs = world.step(idleInput({ x: 4400, y: 360 }));
      encounteredEvent = evs.find((e) => e.kind === 'bossEncountered');
      if (encounteredEvent) break;
    }

    expect(encounteredEvent).toBeDefined();
    const introSnap = world.getSnapshot();
    expect(introSnap.phase.kind).toBe('bossIntro');
    if (introSnap.phase.kind === 'bossIntro') {
      expect(introSnap.phase.designation).toBe('RIG-04');
      expect(introSnap.phase.callsign).toBe('BALLAST');
      expect(introSnap.phase.storyLines.length).toBeGreaterThanOrEqual(4);
    }
    expect(introSnap.arenaBounds).toEqual(stage3Boss.arenaBounds);
    expect(introSnap.boss).not.toBeNull();
    expect(introSnap.asteroids).toHaveLength(stage3Boss.arenaAsteroids.length);

    // Stepping during bossIntro holds simulation
    const elapsedBeforeConfirm = introSnap.elapsedMs;
    expect(world.step(idleInput())).toEqual([]);
    expect(world.getSnapshot().elapsedMs).toBe(elapsedBeforeConfirm);

    // Confirm intro -> bossFight
    expect(world.confirmBossIntro()).toBe(true);
    expect(world.confirmBossIntro()).toBe(false);
    expect(world.getSnapshot().phase).toEqual({ kind: 'bossFight' });

    // Pause and resume during bossFight returns to bossFight
    expect(world.togglePause()).toBe(true);
    expect(world.getSnapshot().phase).toEqual({ kind: 'paused' });
    expect(world.togglePause()).toBe(false);
    expect(world.getSnapshot().phase).toEqual({ kind: 'bossFight' });

    // Fire downward repeatedly to recoil upward into top of expanded arena -> cameraY moves negative, robot stays contained without OOB death
    const stepsPerShot = Math.ceil(CANNON_COOLDOWN_MS / FIXED_DT_MS) + 2;
    for (let shot = 0; shot < 4; shot++) {
      const pos = world.getSnapshot().robot.position;
      world.step({
        aimWorld: { x: pos.x, y: pos.y + 400 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: true,
      });
      for (let i = 0; i < stepsPerShot; i++) {
        world.step(idleInput({ x: pos.x, y: pos.y + 400 }));
      }
    }
    const afterUpwardRecoil = world.getSnapshot();
    expect(afterUpwardRecoil.phase).toEqual({ kind: 'bossFight' });
    expect(afterUpwardRecoil.cameraY).toBeLessThan(-10);
    expect(afterUpwardRecoil.robot.position.y).toBeGreaterThanOrEqual(
      stage3Boss.arenaBounds.minY + afterUpwardRecoil.robot.radius,
    );
    expect(afterUpwardRecoil.signal.strength).toBe(1);

    // Defeat the boss in an unobstructed arena -> emits bossHit, bossDestroyed, propulsionStarted -> cleared
    const duelWorld = new GameWorld([
      makeSandboxStage({
        id: 'boss-defeat-test',
        name: 'Boss Defeat Test',
        length: 5200,
        scrollSpeed: 10,
        robotSpawn: { x: 4860, y: 360 },
        finishLineX: 5010,
        boss: {
          ...stage3Boss,
          hp: 3,
          spawnPosition: { x: 5300, y: 360 },
          arenaAsteroids: [],
        },
      }),
    ]);
    duelWorld.step({
      aimWorld: { x: 4400, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    for (let i = 0; i < 120; i++) {
      duelWorld.step(idleInput({ x: 4400, y: 360 }));
      if (duelWorld.getSnapshot().phase.kind === 'bossIntro') break;
    }
    expect(duelWorld.confirmBossIntro()).toBe(true);

    const battleEvents: WorldEvent[] = [];
    for (let volley = 0; volley < 10; volley++) {
      const snap = duelWorld.getSnapshot();
      if (snap.phase.kind !== 'bossFight' || !snap.boss) break;
      const bossPos = snap.boss.position;
      battleEvents.push(
        ...duelWorld.step({
          aimWorld: bossPos,
          toggleLeftHook: false,
          toggleRightHook: false,
          fireCannon: true,
        }),
      );
      for (let i = 0; i < stepsPerShot + 12; i++) {
        const cur = duelWorld.getSnapshot();
        if (cur.phase.kind !== 'bossFight') break;
        battleEvents.push(...duelWorld.step(idleInput(cur.boss ? cur.boss.position : bossPos)));
      }
    }

    expect(battleEvents.some((e) => e.kind === 'bossHit')).toBe(true);
    expect(battleEvents.some((e) => e.kind === 'bossDestroyed')).toBe(true);
    expect(battleEvents.some((e) => e.kind === 'propulsionStarted')).toBe(false);
    const bossDyingSnap = duelWorld.getSnapshot();
    expect(bossDyingSnap.phase.kind).toBe('bossDying');
    if (bossDyingSnap.phase.kind === 'bossDying') {
      expect(bossDyingSnap.phase.durationMs).toBe(BOSS_DEATH_EXPLOSION_MS);
      expect(bossDyingSnap.phase.designation).toBe('RIG-04');
      expect(bossDyingSnap.phase.callsign).toBe('BALLAST');
    }
    expect(bossDyingSnap.boss).toBeNull();
    expect(bossDyingSnap.score).toBeGreaterThanOrEqual(SCORE_BOSS);

    // Step through bossDying -> emits bossFinalDetonation once, then starts propelling
    const bossDyingEvents: WorldEvent[] = [];
    const bossDyingSteps = Math.ceil(BOSS_DEATH_EXPLOSION_MS / FIXED_DT_MS) + 5;
    for (let i = 0; i < bossDyingSteps; i++) {
      bossDyingEvents.push(...duelWorld.step(idleInput()));
      if (duelWorld.getSnapshot().phase.kind === 'propelling') break;
    }
    expect(
      bossDyingEvents.filter((e) => e.kind === 'bossFinalDetonation'),
    ).toHaveLength(1);
    expect(bossDyingEvents.some((e) => e.kind === 'propulsionStarted')).toBe(true);
    expect(duelWorld.getSnapshot().phase.kind).toBe('propelling');

    // Finish propulsion -> cleared and cameraY returns toward 0
    for (let i = 0; i < 240; i++) {
      duelWorld.step(idleInput());
      if (duelWorld.getSnapshot().phase.kind === 'cleared') break;
    }
    const finalSnap = duelWorld.getSnapshot();
    expect(finalSnap.phase).toEqual({ kind: 'cleared' });
    expect(Math.abs(finalSnap.cameraY)).toBeLessThan(1);
  });

  it('respawns directly into Stage 3 bossFight on reset() after dying to the boss, while reset(2) restarts Stage 3 from ready', () => {
    const stage3Boss = STAGES[2]!.boss!;
    const stage3Checkpoint = makeSandboxStage({
      id: 'stage-3-boss-checkpoint',
      name: 'Stage 3 Checkpoint',
      length: 5200,
      scrollSpeed: 10,
      robotSpawn: { x: 4860, y: 360 },
      finishLineX: 5010,
      boss: {
        ...stage3Boss,
        spawnPosition: { x: 5220, y: 360 },
        arenaAsteroids: [],
      },
    });
    const world = new GameWorld([STAGES[0]!, STAGES[1]!, stage3Checkpoint], 2);

    // Cross finishLineX to reach the Stage 3 boss checkpoint
    world.step({
      aimWorld: { x: 4400, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    for (let i = 0; i < 120; i++) {
      world.step(idleInput({ x: 4400, y: 360 }));
      if (world.getSnapshot().phase.kind === 'bossIntro') break;
    }
    expect(world.confirmBossIntro()).toBe(true);
    expect(world.getSnapshot().phase).toEqual({ kind: 'bossFight' });

    // Stand still until the boss kills the robot
    for (let i = 0; i < 1200; i++) {
      world.step(idleInput({ x: 5220, y: 360 }));
      if (world.getSnapshot().phase.kind === 'dead') break;
    }
    expect(world.getSnapshot().phase).toEqual({
      kind: 'dead',
      reason: { kind: 'hullDestroyed' },
    });

    // Retry with reset() -> respawns directly in Stage 3 bossFight with fresh full-HP boss & robot
    world.reset();
    const retrySnap = world.getSnapshot();
    expect(retrySnap.stageIndex).toBe(2);
    expect(retrySnap.phase).toEqual({ kind: 'bossFight' });
    expect(retrySnap.boss).not.toBeNull();
    expect(retrySnap.boss?.hp).toBe(stage3Boss.hp);
    expect(retrySnap.boss?.maxHp).toBe(stage3Boss.hp);
    expect(retrySnap.robot.hp).toBe(ROBOT_MAX_HP);
    expect(retrySnap.arenaBounds).toEqual(stage3Boss.arenaBounds);

    // Explicit reset(2) clears boss checkpoint and restarts Stage 3 from ready at robotSpawn
    world.reset(2);
    const fullRestartSnap = world.getSnapshot();
    expect(fullRestartSnap.stageIndex).toBe(2);
    expect(fullRestartSnap.phase).toEqual({ kind: 'ready' });
    expect(fullRestartSnap.robot.position).toEqual(stage3Checkpoint.robotSpawn);
    expect(fullRestartSnap.boss).toBeNull();
    expect(fullRestartSnap.arenaBounds).toBeNull();
  });

  it('applies hookMaxChainLength devParam to flying hook auto-retract range and clamps bounds', () => {
    const openStage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 300, y: 360 },
      asteroids: [],
    });
    const shortWorld = new GameWorld([openStage], 0, { hookMaxChainLength: 260 });
    const longWorld = new GameWorld([openStage], 0, { hookMaxChainLength: 600 });

    const measureRetractStep = (w: GameWorld): number => {
      w.step({
        aimWorld: { x: 1100, y: 360 },
        toggleLeftHook: true,
        toggleRightHook: false,
        fireCannon: false,
      });
      for (let step = 1; step <= 60; step++) {
        w.step(idleInput({ x: 1100, y: 360 }));
        if (w.getSnapshot().robot.hooks.left.kind === 'retracting') {
          return step;
        }
      }
      return -1;
    };

    const shortRetractStep = measureRetractStep(shortWorld);
    const longRetractStep = measureRetractStep(longWorld);
    expect(shortRetractStep).toBeGreaterThan(0);
    expect(longRetractStep).toBeGreaterThan(shortRetractStep);

    shortWorld.setDevParams({ hookMaxChainLength: 50 });
    expect(shortWorld.getDevParams().hookMaxChainLength).toBe(MIN_HOOK_MAX_CHAIN_LENGTH);
    shortWorld.setDevParams({ hookMaxChainLength: 2000 });
    expect(shortWorld.getDevParams().hookMaxChainLength).toBe(MAX_HOOK_MAX_CHAIN_LENGTH);
  });

  it('protects anchored hook chains from enemy projectiles while shield is active', () => {
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 360, y: 360 },
      asteroids: [{ id: createAsteroidId('shield-chain-anchor'), kind: 'anchor', x: 520, y: 200, radius: 36 }],
      enemies: [{ id: createEnemyId('shield-chain-cutter'), x: 360, y: 150, radius: 18, hp: 2, fireIntervalMs: 500 }],
    });
    const world = new GameWorld([stage]);

    world.step({
      aimWorld: { x: 520, y: 200 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      world.step(idleInput({ x: 520, y: 200 }));
      if (world.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    expect(world.getSnapshot().robot.hooks.left.kind).toBe('anchored');

    let enemyFired = false;
    for (let i = 0; i < 60; i++) {
      const evs = world.step(idleInput({ x: 520, y: 200 }));
      if (evs.some((e) => e.kind === 'enemyFired')) {
        enemyFired = true;
        break;
      }
    }
    expect(enemyFired).toBe(true);

    // Recoil robot left-down so the enemy shot crosses the anchored chain while holding shield
    world.step({
      aimWorld: { x: 560, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
      holdShield: true,
    });

    const collectedEvents: WorldEvent[] = [];
    for (let i = 0; i < 60; i++) {
      const evs = world.step({
        aimWorld: { x: 560, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdShield: true,
      });
      collectedEvents.push(...evs);
      if (evs.some((e) => e.kind === 'shieldBlocked')) break;
    }

    expect(collectedEvents.some((e) => e.kind === 'shieldBlocked')).toBe(true);
    expect(collectedEvents.some((e) => e.kind === 'hookSevered')).toBe(false);
    expect(world.getSnapshot().robot.hooks.left.kind).toBe('anchored');
    expect(world.getSnapshot().robot.hp).toBe(ROBOT_MAX_HP);
  });

  it('handles save/options storage safely in Node without localStorage and round-trips when present', () => {
    // In Node without localStorage, all functions return safe defaults and never throw
    expect(loadSaveRun()).toBeNull();
    expect(loadOptions()).toEqual(DEFAULT_GAME_OPTIONS);
    expect(() => saveRunProgress({ stageIndex: 1, score: 500, updatedAt: 1000 })).not.toThrow();
    expect(() => saveOptions({ muted: true, screenShake: false })).not.toThrow();
    expect(() => clearSaveRun()).not.toThrow();

    // Install a minimal in-memory localStorage shim to verify round-trip and validation
    const store = new Map<string, string>();
    const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
    });

    try {
      saveRunProgress({ stageIndex: 2, score: 2450, updatedAt: 123456 });
      expect(loadSaveRun()).toEqual({ stageIndex: 2, score: 2450, updatedAt: 123456 });

      clearSaveRun();
      expect(loadSaveRun()).toBeNull();

      saveOptions({ muted: true, screenShake: false, tutorialPrompted: true });
      expect(loadOptions()).toEqual({
        ...DEFAULT_GAME_OPTIONS,
        muted: true,
        screenShake: false,
        tutorialPrompted: true,
      });

      // Corrupt JSON falls back cleanly
      store.set('pendulum:saveRun:v1', '{not valid json');
      store.set('pendulum:options:v1', '"bad"');
      expect(loadSaveRun()).toBeNull();
      expect(loadOptions()).toEqual(DEFAULT_GAME_OPTIONS);
    } finally {
      if (prevDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
      } else {
        delete (globalThis as { localStorage?: unknown }).localStorage;
      }
    }
  });

  it('uses ~30% longer default hook chain length (560px) and extended max bound (900px)', () => {
    expect(HOOK_MAX_CHAIN_LENGTH).toBe(560);
    expect(MAX_HOOK_MAX_CHAIN_LENGTH).toBe(900);
    const world = new GameWorld([makeSandboxStage({ scrollSpeed: 1 })]);
    expect(world.getDevParams().hookMaxChainLength).toBe(560);
  });

  it('brakes robot velocity to zero on space brake input and enforces cooldown', () => {
    const world = new GameWorld([makeSandboxStage({ scrollSpeed: 1 })]);
    world.step({
      aimWorld: { x: 100, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    const movingVel = world.getSnapshot().robot.velocity;
    expect(movingVel.x).toBeGreaterThan(200);
    expect(world.getSnapshot().robot.brake.ready).toBe(true);

    const brakeEvents = world.step({
      ...idleInput({ x: 100, y: 360 }),
      brake: true,
    });
    const brakedEvent = brakeEvents.find((e) => e.kind === 'robotBraked');
    expect(brakedEvent).toBeDefined();
    if (brakedEvent && brakedEvent.kind === 'robotBraked') {
      expect(brakedEvent.previousVelocity.x).toBeGreaterThan(200);
    }

    const stoppedSnap = world.getSnapshot();
    expect(Math.hypot(stoppedSnap.robot.velocity.x, stoppedSnap.robot.velocity.y)).toBeLessThan(1e-3);
    expect(stoppedSnap.robot.brake.ready).toBe(false);
    expect(stoppedSnap.robot.brake.cooldownMs).toBe(BRAKE_COOLDOWN_MS);

    // Firing again then braking during cooldown should NOT brake
    const cdSteps = Math.ceil(CANNON_COOLDOWN_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < cdSteps; i++) {
      world.step(idleInput({ x: 100, y: 360 }));
    }
    world.step({
      aimWorld: { x: 100, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    const blockedBrakeEvents = world.step({
      ...idleInput({ x: 100, y: 360 }),
      brake: true,
    });
    expect(blockedBrakeEvents.some((e) => e.kind === 'robotBraked')).toBe(false);
    expect(world.getSnapshot().robot.velocity.x).toBeGreaterThan(150);

    // Wait out remaining brake cooldown and verify brake works again
    const remainingSteps = Math.ceil(BRAKE_COOLDOWN_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < remainingSteps; i++) {
      world.step(idleInput({ x: 100, y: 360 }));
    }
    expect(world.getSnapshot().robot.brake.ready).toBe(true);
    const secondBrakeEvents = world.step({
      ...idleInput({ x: 100, y: 360 }),
      brake: true,
    });
    expect(secondBrakeEvents.some((e) => e.kind === 'robotBraked')).toBe(true);
  });

  it('disables small and medium enemies on chain-shot for chainDisableMs and resists on big enemies', () => {
    const smallId = createEnemyId('stun-small');
    const bigId = createEnemyId('stun-big');
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 300, y: 360 },
      enemies: [
        { id: smallId, x: 520, y: 360, radius: 18, hp: 2, fireIntervalMs: 300, tier: 'small' },
        { id: bigId, x: 300, y: 150, radius: 34, hp: 8, fireIntervalMs: 5000, tier: 'big' },
      ],
    });
    const world = new GameWorld([stage]);
    expect(world.getDevParams().chainDisableMs).toBe(DEFAULT_CHAIN_DISABLE_MS);
    world.setDevParams({ chainDisableMs: 10 });
    expect(world.getDevParams().chainDisableMs).toBe(MIN_CHAIN_DISABLE_MS);
    world.setDevParams({ chainDisableMs: 99999 });
    expect(world.getDevParams().chainDisableMs).toBe(MAX_CHAIN_DISABLE_MS);
    world.setDevParams({ chainDisableMs: 900 });

    // Shoot left hook at small enemy
    world.step({
      aimWorld: { x: 520, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });

    let disabledSmall: Extract<WorldEvent, { kind: 'enemyDisabled' }> | undefined;
    for (let i = 0; i < 20; i++) {
      const evs = world.step(idleInput({ x: 520, y: 360 }));
      const found = evs.find(
        (e): e is Extract<WorldEvent, { kind: 'enemyDisabled' }> =>
          e.kind === 'enemyDisabled' && e.enemyId === smallId,
      );
      if (found) {
        disabledSmall = found;
        break;
      }
    }

    expect(disabledSmall).toBeDefined();
    expect(disabledSmall?.resisted).toBe(false);
    expect(disabledSmall?.durationMs).toBe(900);
    expect(world.getSnapshot().robot.hooks.left.kind).toBe('retracting');

    const stunnedEnemy = world.getSnapshot().enemies.find((e) => e.id === smallId);
    expect(stunnedEnemy?.disabledDurationMs).toBe(900);
    expect(stunnedEnemy?.disabledRemainingMs).toBeCloseTo(900 - FIXED_DT_MS, 2);

    // While disabled, small enemy should not fire or bob
    const frozenPos = stunnedEnemy!.position;
    let smallFiredWhileDisabled = false;
    const stunSteps = Math.floor(800 / FIXED_DT_MS);
    for (let i = 0; i < stunSteps; i++) {
      const evs = world.step(idleInput({ x: 520, y: 360 }));
      if (evs.some((e) => e.kind === 'enemyFired' && e.enemyId === smallId)) {
        smallFiredWhileDisabled = true;
      }
    }
    expect(smallFiredWhileDisabled).toBe(false);
    expect(world.getSnapshot().enemies.find((e) => e.id === smallId)?.position).toEqual(frozenPos);

    // Shoot right hook at big enemy — must resist
    world.step({
      aimWorld: { x: 300, y: 150 },
      toggleLeftHook: false,
      toggleRightHook: true,
      fireCannon: false,
    });

    let resistedBig: Extract<WorldEvent, { kind: 'enemyDisabled' }> | undefined;
    for (let i = 0; i < 20; i++) {
      const evs = world.step(idleInput({ x: 300, y: 150 }));
      const found = evs.find(
        (e): e is Extract<WorldEvent, { kind: 'enemyDisabled' }> =>
          e.kind === 'enemyDisabled' && e.enemyId === bigId,
      );
      if (found) {
        resistedBig = found;
        break;
      }
    }

    expect(resistedBig).toBeDefined();
    expect(resistedBig?.resisted).toBe(true);
    expect(resistedBig?.durationMs).toBe(0);
    expect(world.getSnapshot().enemies.find((e) => e.id === bigId)?.disabledRemainingMs).toBe(0);
  });

  it('engages walking mode ONLY when hook is launched with hold and pulled to asteroid, supports walkAxis, and exits cleanly', () => {
    const rockId = createAsteroidId('walk-rock');
    const makeWalkStage = () =>
      makeSandboxStage({
        scrollSpeed: 0,
        robotSpawn: { x: 300, y: 360 },
        asteroids: [{ id: rockId, kind: 'anchor', x: 460, y: 360, radius: 44 }],
      });

    // 1. Tap-launch (holdLeftHook: false) then hold later must NOT engage walking mode
    const tapWorld = new GameWorld([makeWalkStage()]);
    tapWorld.step({
      aimWorld: { x: 460, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
      holdLeftHook: false,
    });
    for (let i = 0; i < 120; i++) {
      const evs = tapWorld.step({
        aimWorld: { x: 460, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdLeftHook: true,
      });
      expect(evs.some((e) => e.kind === 'walkModeEntered')).toBe(false);
    }
    expect(tapWorld.getSnapshot().robot.walking).toEqual({ kind: 'none' });

    // 2. Launch WITH holdLeftHook: true and keep holding until pulled to surface -> engages walking mode
    const holdWorld = new GameWorld([makeWalkStage()]);
    holdWorld.step({
      aimWorld: { x: 460, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
      holdLeftHook: true,
    });

    let enteredEvent: WorldEvent | undefined;
    for (let i = 0; i < 120; i++) {
      const evs = holdWorld.step({
        aimWorld: { x: 460, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdLeftHook: true,
      });
      enteredEvent = evs.find((e) => e.kind === 'walkModeEntered');
      if (enteredEvent) break;
    }

    expect(enteredEvent).toBeDefined();
    const walkSnap1 = holdWorld.getSnapshot();
    expect(walkSnap1.robot.walking.kind).toBe('walking');
    expect(walkSnap1.robot.hooks.left.kind).toBe('stowed');
    expect(walkSnap1.robot.hooks.right.kind).toBe('stowed');
    const initialAngle =
      walkSnap1.robot.walking.kind === 'walking' ? walkSnap1.robot.walking.surfaceAngle : 0;

    // Walk around perimeter with walkAxis: 1
    for (let i = 0; i < 20; i++) {
      holdWorld.step({ ...idleInput({ x: 460, y: 360 }), walkAxis: 1 });
    }
    const walkSnap2 = holdWorld.getSnapshot();
    expect(walkSnap2.robot.walking.kind).toBe('walking');
    if (walkSnap2.robot.walking.kind === 'walking') {
      expect(walkSnap2.robot.walking.surfaceAngle).toBeGreaterThan(initialAngle + 0.3);
      expect(walkSnap2.robot.walking.stridePhase).toBeGreaterThan(0);
      const distFromCenter = distance(walkSnap2.robot.position, walkSnap2.robot.walking.asteroidCenter);
      expect(distFromCenter).toBeCloseTo(44 + ROBOT_RADIUS, 1);
    }

    // Brake detaches radially outward and emits walkModeExited
    const detachEvents = holdWorld.step({ ...idleInput({ x: 460, y: 360 }), brake: true });
    expect(detachEvents.some((e) => e.kind === 'walkModeExited')).toBe(true);
    expect(holdWorld.getSnapshot().robot.walking).toEqual({ kind: 'none' });
    const detachSpeed = Math.hypot(
      holdWorld.getSnapshot().robot.velocity.x,
      holdWorld.getSnapshot().robot.velocity.y,
    );
    expect(detachSpeed).toBeGreaterThan(180);

    // 3. Launching a hook while walking exits walking mode and launches the hook
    const hookExitWorld = new GameWorld([makeWalkStage()]);
    hookExitWorld.step({
      aimWorld: { x: 460, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
      holdLeftHook: true,
    });
    for (let i = 0; i < 120; i++) {
      hookExitWorld.step({
        aimWorld: { x: 460, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdLeftHook: true,
      });
      if (hookExitWorld.getSnapshot().robot.walking.kind === 'walking') break;
    }
    expect(hookExitWorld.getSnapshot().robot.walking.kind).toBe('walking');
    const launchExitEvents = hookExitWorld.step({
      aimWorld: { x: 100, y: 200 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    expect(launchExitEvents.some((e) => e.kind === 'walkModeExited')).toBe(true);
    expect(launchExitEvents.some((e) => e.kind === 'hookLaunched')).toBe(true);
    expect(hookExitWorld.getSnapshot().robot.walking).toEqual({ kind: 'none' });

    // 4. Shattering the host breakable asteroid exits walking mode
    const breakId = createAsteroidId('walk-break');
    const shatterWorld = new GameWorld([
      makeSandboxStage({
        scrollSpeed: 0,
        robotSpawn: { x: 300, y: 360 },
        asteroids: [{ id: breakId, kind: 'breakable', x: 460, y: 360, radius: 40, hp: 1 }],
      }),
    ]);
    shatterWorld.step({
      aimWorld: { x: 460, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
      holdLeftHook: true,
    });
    for (let i = 0; i < 120; i++) {
      shatterWorld.step({
        aimWorld: { x: 460, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdLeftHook: true,
      });
      if (shatterWorld.getSnapshot().robot.walking.kind === 'walking') break;
    }
    expect(shatterWorld.getSnapshot().robot.walking.kind).toBe('walking');
    let exitedOnShatter = false;
    const astPos = shatterWorld.getSnapshot().asteroids.find((a) => a.id === breakId)!.position;
    const fireEvs = shatterWorld.step({
      aimWorld: astPos,
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });
    if (fireEvs.some((e) => e.kind === 'walkModeExited')) {
      exitedOnShatter = true;
    }
    for (let i = 0; i < 20 && !exitedOnShatter; i++) {
      const evs = shatterWorld.step(idleInput(astPos));
      if (evs.some((e) => e.kind === 'walkModeExited')) {
        exitedOnShatter = true;
        break;
      }
    }
    expect(exitedOnShatter).toBe(true);
    expect(shatterWorld.getSnapshot().robot.walking).toEqual({ kind: 'none' });
  });

  it('keeps habited asteroid crawlers walking strictly along their host asteroid perimeter', () => {
    const habId = createAsteroidId('hab-walk');
    const stage = makeSandboxStage({
      scrollSpeed: 0,
      robotSpawn: { x: 300, y: 360 },
      asteroids: [
        {
          id: habId,
          kind: 'habited',
          x: 560,
          y: 360,
          radius: 48,
          defenderHp: 2,
          defenderFireIntervalMs: 3000,
        },
      ],
    });
    const world = new GameWorld([stage]);
    world.step({
      aimWorld: { x: 560, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    for (let i = 0; i < 30; i++) {
      world.step(idleInput({ x: 560, y: 360 }));
      if (world.getSnapshot().enemies.length === 2) break;
    }
    const startSnap = world.getSnapshot();
    expect(startSnap.enemies).toHaveLength(2);
    const startAngles = startSnap.enemies.map((e) => e.surfaceAngle ?? 0);

    for (let i = 0; i < 45; i++) {
      world.step(idleInput({ x: 560, y: 360 }));
      const snap = world.getSnapshot();
      const host = snap.asteroids.find((a) => a.id === habId)!;
      for (const crawler of snap.enemies) {
        expect(crawler.hostAsteroidId).toBe(habId);
        expect(crawler.surfaceAngle).toBeDefined();
        const dist = distance(crawler.position, host.position);
        expect(dist).toBeCloseTo(host.radius + crawler.radius, 1);
      }
    }

    const endAngles = world.getSnapshot().enemies.map((e) => e.surfaceAngle ?? 0);
    expect(endAngles[0]).not.toBeCloseTo(startAngles[0]!, 2);
    expect(endAngles[1]).not.toBeCloseTo(startAngles[1]!, 2);
  });

  it('triggers overload AoE explosion scaled by overloadExplosionRatio and damages nearby enemies and asteroids', () => {
    const directAstId = createAsteroidId('aoe-anchor');
    const nearEnemyId = createEnemyId('aoe-big-enemy');
    const nearBreakId = createAsteroidId('aoe-breakable');
    const farEnemyId = createEnemyId('aoe-far-enemy');

    const stage = makeSandboxStage({
      scrollSpeed: 0,
      robotSpawn: { x: 300, y: 360 },
      asteroids: [
        { id: createAsteroidId('left-a'), kind: 'anchor', x: 300, y: 180, radius: 36 },
        { id: createAsteroidId('right-a'), kind: 'anchor', x: 300, y: 540, radius: 36 },
        { id: directAstId, kind: 'anchor', x: 640, y: 360, radius: 36 },
        { id: nearBreakId, kind: 'breakable', x: 640, y: 490, radius: 28, hp: 3 },
      ],
      enemies: [
        { id: nearEnemyId, x: 640, y: 220, radius: 34, hp: 8, fireIntervalMs: 4000, tier: 'big' },
        { id: farEnemyId, x: 960, y: 360, radius: 18, hp: 2, fireIntervalMs: 4000, tier: 'small' },
      ],
    });

    const world = new GameWorld([stage]);
    expect(world.getDevParams().overloadExplosionRatio).toBe(DEFAULT_OVERLOAD_EXPLOSION_RATIO);
    world.setDevParams({ overloadExplosionRatio: 0.01 });
    expect(world.getDevParams().overloadExplosionRatio).toBe(MIN_OVERLOAD_EXPLOSION_RATIO);
    world.setDevParams({ overloadExplosionRatio: 99 });
    expect(world.getDevParams().overloadExplosionRatio).toBe(MAX_OVERLOAD_EXPLOSION_RATIO);
    world.setDevParams({ overloadExplosionRatio: 1.5 });

    // Anchor both hooks for overload
    world.step({ aimWorld: { x: 300, y: 180 }, toggleLeftHook: true, toggleRightHook: false, fireCannon: false });
    for (let i = 0; i < 20; i++) {
      world.step(idleInput({ x: 300, y: 180 }));
      if (world.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    world.step({ aimWorld: { x: 300, y: 540 }, toggleLeftHook: false, toggleRightHook: true, fireCannon: false });
    for (let i = 0; i < 20; i++) {
      world.step(idleInput({ x: 300, y: 540 }));
      if (world.getSnapshot().robot.hooks.right.kind === 'anchored') break;
    }

    const overloadSteps = Math.ceil(CANNON_OVERLOAD_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < overloadSteps; i++) {
      world.step({
        aimWorld: { x: 640, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdCannon: true,
      });
    }
    expect(world.getSnapshot().robot.cannonCharge.tier).toBe('overload');

    // Release overload shot into directAstId
    world.step(idleInput({ x: 640, y: 360 }));
    let explosionEvent: Extract<WorldEvent, { kind: 'overloadExplosion' }> | undefined;
    for (let i = 0; i < 30; i++) {
      const evs = world.step(idleInput({ x: 640, y: 360 }));
      const found = evs.find(
        (e): e is Extract<WorldEvent, { kind: 'overloadExplosion' }> =>
          e.kind === 'overloadExplosion',
      );
      if (found) {
        explosionEvent = found;
        break;
      }
    }

    expect(explosionEvent).toBeDefined();
    expect(explosionEvent?.radius).toBeCloseTo(OVERLOAD_EXPLOSION_BASE_RADIUS * 1.5, 4);
    const afterSnap = world.getSnapshot();
    expect(afterSnap.enemies.some((e) => e.id === nearEnemyId)).toBe(false);
    expect(afterSnap.asteroids.some((a) => a.id === nearBreakId)).toBe(false);
    expect(afterSnap.enemies.some((e) => e.id === farEnemyId)).toBe(true);
  });

  it('enables cannon overload in walking mode with stowed hooks, fires AoE without recoil knockoff, and clamps charge on walk exit', () => {
    const hostId = createAsteroidId('walk-overload-host');
    const targetId = createAsteroidId('walk-overload-target');
    const splashBreakId = createAsteroidId('walk-overload-splash');

    const makeStage = () =>
      makeSandboxStage({
        scrollSpeed: 0,
        robotSpawn: { x: 300, y: 360 },
        asteroids: [
          { id: hostId, kind: 'anchor', x: 420, y: 360, radius: 40 },
          { id: targetId, kind: 'anchor', x: 120, y: 360, radius: 34 },
          { id: splashBreakId, kind: 'breakable', x: 120, y: 445, radius: 24, hp: 3 },
        ],
      });

    const enterWalkingMode = (world: GameWorld): void => {
      world.step({
        aimWorld: { x: 420, y: 360 },
        toggleLeftHook: true,
        toggleRightHook: false,
        fireCannon: false,
        holdLeftHook: true,
      });
      for (let i = 0; i < 120; i++) {
        world.step({
          aimWorld: { x: 420, y: 360 },
          toggleLeftHook: false,
          toggleRightHook: false,
          fireCannon: false,
          holdLeftHook: true,
        });
        if (world.getSnapshot().robot.walking.kind === 'walking') {
          break;
        }
      }
    };

    const world = new GameWorld([makeStage()]);
    enterWalkingMode(world);

    const walkSnap = world.getSnapshot();
    expect(walkSnap.robot.walking.kind).toBe('walking');
    expect(walkSnap.robot.hooks.left.kind).toBe('stowed');
    expect(walkSnap.robot.hooks.right.kind).toBe('stowed');
    expect(walkSnap.robot.cannonCharge.canOverload).toBe(true);

    const overloadSteps = Math.ceil(CANNON_OVERLOAD_MS / FIXED_DT_MS) + 2;
    for (let i = 0; i < overloadSteps; i++) {
      world.step({
        aimWorld: { x: 120, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdCannon: true,
      });
    }

    const chargedSnap = world.getSnapshot();
    expect(chargedSnap.robot.cannonCharge.tier).toBe('overload');
    expect(chargedSnap.robot.cannonCharge.overloadRatio).toBe(1);

    const fireEvents = world.step(idleInput({ x: 120, y: 360 }));
    const cannonFired = fireEvents.find(
      (e): e is Extract<WorldEvent, { kind: 'cannonFired' }> => e.kind === 'cannonFired',
    );
    expect(cannonFired?.chargeTier).toBe('overload');

    const postFireSnap = world.getSnapshot();
    expect(postFireSnap.robot.walking.kind).toBe('walking');
    if (postFireSnap.robot.walking.kind === 'walking') {
      expect(postFireSnap.robot.walking.asteroidId).toBe(hostId);
      expect(distance(postFireSnap.robot.position, postFireSnap.robot.walking.asteroidCenter)).toBeCloseTo(
        40 + ROBOT_RADIUS,
        1,
      );
    }

    let explosionEvent: Extract<WorldEvent, { kind: 'overloadExplosion' }> | undefined;
    for (let i = 0; i < 40; i++) {
      const evs = world.step(idleInput({ x: 120, y: 360 }));
      const found = evs.find(
        (e): e is Extract<WorldEvent, { kind: 'overloadExplosion' }> =>
          e.kind === 'overloadExplosion',
      );
      if (found) {
        explosionEvent = found;
        break;
      }
    }

    expect(explosionEvent).toBeDefined();
    expect(world.getSnapshot().asteroids.some((a) => a.id === splashBreakId)).toBe(false);
    expect(world.getSnapshot().robot.walking.kind).toBe('walking');

    const brakeClampWorld = new GameWorld([makeStage()]);
    enterWalkingMode(brakeClampWorld);
    for (let i = 0; i < overloadSteps; i++) {
      brakeClampWorld.step({
        aimWorld: { x: 120, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdCannon: true,
      });
    }
    expect(brakeClampWorld.getSnapshot().robot.cannonCharge.tier).toBe('overload');

    brakeClampWorld.step({
      aimWorld: { x: 120, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: false,
      holdCannon: true,
      brake: true,
    });

    const clampedAfterBrake = brakeClampWorld.getSnapshot();
    expect(clampedAfterBrake.robot.walking).toEqual({ kind: 'none' });
    expect(clampedAfterBrake.robot.cannonCharge.canOverload).toBe(false);
    expect(clampedAfterBrake.robot.cannonCharge.tier).toBe('charged');
    expect(clampedAfterBrake.robot.cannonCharge.overloadRatio).toBe(0);

    const releasedAfterBrake = brakeClampWorld.step(idleInput({ x: 120, y: 360 }));
    const clampedShot = releasedAfterBrake.find(
      (e): e is Extract<WorldEvent, { kind: 'cannonFired' }> => e.kind === 'cannonFired',
    );
    expect(clampedShot?.chargeTier).toBe('charged');

    const hookClampWorld = new GameWorld([makeStage()]);
    enterWalkingMode(hookClampWorld);
    for (let i = 0; i < overloadSteps; i++) {
      hookClampWorld.step({
        aimWorld: { x: 120, y: 360 },
        toggleLeftHook: false,
        toggleRightHook: false,
        fireCannon: false,
        holdCannon: true,
      });
    }
    expect(hookClampWorld.getSnapshot().robot.cannonCharge.tier).toBe('overload');

    hookClampWorld.step({
      aimWorld: { x: 120, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
      holdCannon: true,
    });

    const clampedAfterHook = hookClampWorld.getSnapshot();
    expect(clampedAfterHook.robot.walking).toEqual({ kind: 'none' });
    expect(clampedAfterHook.robot.cannonCharge.canOverload).toBe(false);
    expect(clampedAfterHook.robot.cannonCharge.tier).toBe('charged');
    expect(clampedAfterHook.robot.cannonCharge.overloadRatio).toBe(0);
  });

  it('blocks re-launching a detached hook while it is recoiling until it reaches stowed', () => {
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 300, y: 360 },
      asteroids: [{ id: createAsteroidId('recoil-a'), kind: 'anchor', x: 640, y: 360, radius: 42 }],
    });
    const world = new GameWorld([stage]);

    world.step({
      aimWorld: { x: 640, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 30; i++) {
      world.step(idleInput({ x: 640, y: 360 }));
      if (world.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    expect(world.getSnapshot().robot.hooks.left.kind).toBe('anchored');

    world.step({
      aimWorld: { x: 640, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    const retractingHook = world.getSnapshot().robot.hooks.left;
    expect(retractingHook.kind).toBe('retracting');
    if (retractingHook.kind === 'retracting') {
      expect(retractingHook.initialDistance).toBeGreaterThan(0);
    }

    const blockedEvents = world.step({
      aimWorld: { x: 640, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    expect(blockedEvents.some((e) => e.kind === 'hookLaunched' && e.hand === 'left')).toBe(false);
    expect(world.getSnapshot().robot.hooks.left.kind).toBe('retracting');

    for (let i = 0; i < 40; i++) {
      world.step(idleInput({ x: 640, y: 360 }));
      if (world.getSnapshot().robot.hooks.left.kind === 'stowed') break;
    }
    expect(world.getSnapshot().robot.hooks.left.kind).toBe('stowed');

    const relaunchEvents = world.step({
      aimWorld: { x: 640, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    expect(relaunchEvents.some((e) => e.kind === 'hookLaunched' && e.hand === 'left')).toBe(true);
    expect(world.getSnapshot().robot.hooks.left.kind).toBe('flying');
  });

  it('slowly recoils a severed hook chain into the shoulder over hookRepairTimeMs before allowing re-launch', () => {
    const repairMs = 600;
    const stage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 360, y: 360 },
      asteroids: [{ id: createAsteroidId('sever-a'), kind: 'anchor', x: 520, y: 200, radius: 36 }],
      enemies: [{ id: createEnemyId('sever-e'), x: 360, y: 150, radius: 18, hp: 2, fireIntervalMs: 500 }],
    });
    const world = new GameWorld([stage], 0, {
      hookRepairTimeMs: repairMs,
      hookRetractTimeMs: 250,
    });

    world.step({
      aimWorld: { x: 520, y: 200 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      world.step(idleInput({ x: 520, y: 200 }));
      if (world.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    expect(world.getSnapshot().robot.hooks.left.kind).toBe('anchored');

    for (let i = 0; i < 60; i++) {
      const evs = world.step(idleInput({ x: 520, y: 200 }));
      if (evs.some((e) => e.kind === 'enemyFired')) break;
    }

    world.step({
      aimWorld: { x: 560, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    let severed = false;
    for (let i = 0; i < 60; i++) {
      const evs = world.step(idleInput({ x: 560, y: 360 }));
      if (evs.some((e) => e.kind === 'hookSevered' && e.hand === 'left')) {
        severed = true;
        break;
      }
    }
    expect(severed).toBe(true);

    const firstSnap = world.getSnapshot();
    const firstHook = firstSnap.robot.hooks.left;
    expect(firstHook.kind).toBe('damaged');
    if (firstHook.kind !== 'damaged') {
      throw new Error('Expected left hook to be damaged');
    }
    expect(firstHook.totalMs).toBe(repairMs);
    expect(firstHook.remainingMs).toBe(repairMs);

    const startShoulder = computeShoulderWorldPosition(
      firstSnap.robot.position,
      firstSnap.robot.aimAngle,
      'left',
    );
    let prevDist = distance(startShoulder, firstHook.position);
    expect(prevDist).toBeGreaterThanOrEqual(HOOK_SEVERED_MIN_STUB_LENGTH - 1e-3);

    const blockedEvents = world.step({
      aimWorld: { x: 520, y: 200 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    expect(blockedEvents.some((e) => e.kind === 'hookLaunched' && e.hand === 'left')).toBe(false);
    expect(world.getSnapshot().robot.hooks.left.kind).toBe('damaged');

    let repaired = false;
    const totalSteps = Math.ceil(repairMs / FIXED_DT_MS) + 5;
    for (let i = 0; i < totalSteps; i++) {
      const evs = world.step(idleInput({ x: 520, y: 200 }));
      const snap = world.getSnapshot();
      const hook = snap.robot.hooks.left;
      if (hook.kind === 'damaged') {
        const shoulder = computeShoulderWorldPosition(
          snap.robot.position,
          snap.robot.aimAngle,
          'left',
        );
        const dist = distance(shoulder, hook.position);
        expect(dist).toBeLessThan(prevDist + 1e-6);
        prevDist = dist;
      }
      if (evs.some((e) => e.kind === 'hookRepaired' && e.hand === 'left')) {
        repaired = true;
        break;
      }
    }

    expect(repaired).toBe(true);
    expect(world.getSnapshot().robot.hooks.left).toEqual({ kind: 'stowed' });

    const relaunchEvents = world.step({
      aimWorld: { x: 520, y: 200 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    expect(relaunchEvents.some((e) => e.kind === 'hookLaunched' && e.hand === 'left')).toBe(true);
  });

  it('uses hookRetractTimeMs for normal retraction and keeps severed retraction at least 2x slower', () => {
    const retractTimeMs = 600;
    const retractStage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 360, y: 360 },
      asteroids: [{ id: createAsteroidId('retract-dur-a'), kind: 'anchor', x: 640, y: 360, radius: 34 }],
      enemies: [],
    });
    const retractWorld = new GameWorld([retractStage], 0, { hookRetractTimeMs: retractTimeMs });
    expect(retractWorld.getSnapshot().devParams.hookRetractTimeMs).toBe(retractTimeMs);

    retractWorld.step({
      aimWorld: { x: 640, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 30; i++) {
      retractWorld.step(idleInput({ x: 640, y: 360 }));
      if (retractWorld.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    expect(retractWorld.getSnapshot().robot.hooks.left.kind).toBe('anchored');

    retractWorld.step({
      aimWorld: { x: 640, y: 360 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    const startHook = retractWorld.getSnapshot().robot.hooks.left;
    expect(startHook.kind).toBe('retracting');
    if (startHook.kind !== 'retracting') {
      throw new Error('Expected left hook to be retracting');
    }
    expect(startHook.totalMs).toBe(retractTimeMs);
    expect(startHook.remainingMs).toBeCloseTo(retractTimeMs - FIXED_DT_MS, 5);

    const halfSteps = Math.floor((retractTimeMs * 0.5) / FIXED_DT_MS);
    for (let i = 0; i < halfSteps; i++) {
      retractWorld.step(idleInput({ x: 640, y: 360 }));
    }
    expect(retractWorld.getSnapshot().robot.hooks.left.kind).toBe('retracting');

    let stepsToStow = halfSteps + 1;
    for (let i = 0; i < 60; i++) {
      retractWorld.step(idleInput({ x: 640, y: 360 }));
      stepsToStow += 1;
      if (retractWorld.getSnapshot().robot.hooks.left.kind === 'stowed') break;
    }
    expect(retractWorld.getSnapshot().robot.hooks.left.kind).toBe('stowed');
    expect(stepsToStow * FIXED_DT_MS).toBeGreaterThanOrEqual(retractTimeMs - FIXED_DT_MS);
    expect(stepsToStow * FIXED_DT_MS).toBeLessThanOrEqual(retractTimeMs + FIXED_DT_MS * 2);

    const severStage = makeSandboxStage({
      scrollSpeed: 1,
      robotSpawn: { x: 360, y: 360 },
      asteroids: [{ id: createAsteroidId('sever-slow-a'), kind: 'anchor', x: 520, y: 200, radius: 36 }],
      enemies: [{ id: createEnemyId('sever-slow-e'), x: 360, y: 150, radius: 18, hp: 2, fireIntervalMs: 500 }],
    });
    const severWorld = new GameWorld([severStage], 0, {
      hookRetractTimeMs: retractTimeMs,
      hookRepairTimeMs: 400,
    });

    severWorld.step({
      aimWorld: { x: 520, y: 200 },
      toggleLeftHook: true,
      toggleRightHook: false,
      fireCannon: false,
    });
    for (let i = 0; i < 20; i++) {
      severWorld.step(idleInput({ x: 520, y: 200 }));
      if (severWorld.getSnapshot().robot.hooks.left.kind === 'anchored') break;
    }
    for (let i = 0; i < 60; i++) {
      const evs = severWorld.step(idleInput({ x: 520, y: 200 }));
      if (evs.some((e) => e.kind === 'enemyFired')) break;
    }
    severWorld.step({
      aimWorld: { x: 560, y: 360 },
      toggleLeftHook: false,
      toggleRightHook: false,
      fireCannon: true,
    });

    let severed = false;
    for (let i = 0; i < 60; i++) {
      const evs = severWorld.step(idleInput({ x: 560, y: 360 }));
      if (evs.some((e) => e.kind === 'hookSevered' && e.hand === 'left')) {
        severed = true;
        break;
      }
    }
    expect(severed).toBe(true);

    const damagedHook = severWorld.getSnapshot().robot.hooks.left;
    expect(damagedHook.kind).toBe('damaged');
    if (damagedHook.kind !== 'damaged') {
      throw new Error('Expected left hook to be damaged');
    }
    expect(damagedHook.totalMs).toBeGreaterThanOrEqual(retractTimeMs * 2);
    expect(damagedHook.remainingMs).toBe(damagedHook.totalMs);
  });
});
