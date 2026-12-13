import Matter from 'matter-js';
import {
  BREAKABLE_AIR_FRICTION,
  BREAKABLE_DENSITY,
  BREAKABLE_HIT_PUSH_SPEED,
  BREAKABLE_REFERENCE_RADIUS,
  BREAKABLE_RESTITUTION,
  CANNON_COOLDOWN_MS,
  CANNON_MUZZLE_OFFSET,
  CANNON_RECOIL_SPEED,
  FIXED_DT_MS,
  FIXED_DT_SEC,
  HOOK_LAUNCH_SPEED,
  HOOK_MAX_CHAIN_LENGTH,
  HOOK_MIN_CHAIN_LENGTH,
  HOOK_RETRACT_SNAP_DISTANCE,
  HOOK_RETRACT_SPEED,
  HOOK_SOLVER_ITERATIONS,
  MAX_ROBOT_SPEED,
  OOB_MARGIN_BOTTOM,
  OOB_MARGIN_LEFT,
  OOB_MARGIN_RIGHT,
  OOB_MARGIN_TOP,
  PROJECTILE_LIFETIME_MS,
  PROJECTILE_RADIUS,
  PROJECTILE_SPEED,
  ROBOT_AIR_FRICTION,
  ROBOT_DENSITY,
  ROBOT_RADIUS,
  ROBOT_RESTITUTION,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
} from './config';
import {
  computeLocalOffset,
  computeShoulderWorldPosition,
  computeWorldAnchor,
  resolveTautConstraint,
} from './hooks';
import {
  add,
  clamp,
  distance,
  length,
  lengthSq,
  normalize,
  scale,
  segmentCircleHit,
  sub,
} from './math';
import { STAGES } from './stages';
import {
  createProjectileId,
  type AsteroidId,
  type AsteroidKind,
  type AsteroidSnapshot,
  type DeathBoundary,
  type HookHand,
  type HookState,
  type InputFrame,
  type ProjectileId,
  type ProjectileSnapshot,
  type RunPhase,
  type StageDefinition,
  type Vec2,
  type WorldEvent,
  type WorldSnapshot,
} from './types';

interface AsteroidEntity {
  readonly id: AsteroidId;
  readonly kind: AsteroidKind;
  readonly radius: number;
  readonly maxHp: number;
  hp: number;
  readonly body: Matter.Body;
}

interface ProjectileEntity {
  readonly id: ProjectileId;
  position: Vec2;
  readonly velocity: Vec2;
  readonly radius: number;
  remainingMs: number;
}

const HANDS: readonly HookHand[] = ['left', 'right'];

export class GameWorld {
  private readonly stages: readonly StageDefinition[];
  private stageIndex: number;
  private stage!: StageDefinition;
  private engine!: Matter.Engine;
  private robotBody!: Matter.Body;
  private aimAngle = 0;
  private cannonCooldownMs = 0;
  private hooks: Record<HookHand, HookState> = {
    left: { kind: 'stowed' },
    right: { kind: 'stowed' },
  };
  private asteroids = new Map<AsteroidId, AsteroidEntity>();
  private projectiles: ProjectileEntity[] = [];
  private nextProjectileSeq = 1;
  private phase: RunPhase = { kind: 'ready' };
  private elapsedMs = 0;
  private cameraX = 0;

  constructor(stages: readonly StageDefinition[] = STAGES, initialStageIndex = 0) {
    if (stages.length === 0) {
      throw new Error('GameWorld requires at least one stage definition');
    }
    this.stages = stages;
    this.stageIndex = clamp(Math.floor(initialStageIndex), 0, stages.length - 1);
    this.buildStage(this.stageIndex);
  }

  start(): void {
    if (this.phase.kind === 'ready') {
      this.phase = { kind: 'playing' };
    }
  }

  reset(stageIndex?: number): void {
    if (stageIndex !== undefined) {
      this.stageIndex = clamp(Math.floor(stageIndex), 0, this.stages.length - 1);
    }
    this.destroy();
    this.buildStage(this.stageIndex);
  }

  destroy(): void {
    if (this.engine) {
      Matter.Composite.clear(this.engine.world, false);
      Matter.Engine.clear(this.engine);
    }
    this.asteroids.clear();
    this.projectiles = [];
  }

  step(input: InputFrame, dtMs: number = FIXED_DT_MS): readonly WorldEvent[] {
    const events: WorldEvent[] = [];

    if (this.phase.kind === 'dead' || this.phase.kind === 'cleared') {
      return events;
    }

    this.updateAimAngle(input.aimWorld);

    if (this.phase.kind === 'ready') {
      if (input.toggleLeftHook || input.toggleRightHook || input.fireCannon) {
        this.phase = { kind: 'playing' };
      } else {
        return events;
      }
    }

    const dtSec = dtMs / 1000;
    this.elapsedMs += dtMs;
    this.cannonCooldownMs = Math.max(0, this.cannonCooldownMs - dtMs);

    if (input.toggleLeftHook) {
      this.handleHookToggle('left', input.aimWorld, events);
    }
    if (input.toggleRightHook) {
      this.handleHookToggle('right', input.aimWorld, events);
    }
    if (input.fireCannon && this.cannonCooldownMs <= 0) {
      this.fireCannon(events);
    }

    Matter.Engine.update(this.engine, dtMs);
    this.clampRobotSpeed();

    this.stepHooks(dtSec, events);
    this.solveTautHooks(dtSec);
    this.clampRobotSpeed();

    this.stepProjectiles(dtMs, dtSec, events);

    const maxCameraX = Math.max(0, this.stage.length - VIEWPORT_WIDTH);
    this.cameraX = Math.min(this.cameraX + this.stage.scrollSpeed * dtSec, maxCameraX);

    if (this.checkStageClear(events)) {
      return events;
    }

    this.checkOutOfBounds(events);
    return events;
  }

  getSnapshot(): WorldSnapshot {
    const asteroidSnapshots: AsteroidSnapshot[] = [];
    for (const ast of this.asteroids.values()) {
      asteroidSnapshots.push({
        id: ast.id,
        kind: ast.kind,
        position: { x: ast.body.position.x, y: ast.body.position.y },
        angle: ast.body.angle,
        radius: ast.radius,
        hp: ast.hp,
        maxHp: ast.maxHp,
      });
    }

    const projectileSnapshots: ProjectileSnapshot[] = this.projectiles.map((proj) => ({
      id: proj.id,
      position: proj.position,
      velocity: proj.velocity,
      radius: proj.radius,
    }));

    return {
      stageIndex: this.stageIndex,
      stageCount: this.stages.length,
      stageName: this.stage.name,
      stageLength: this.stage.length,
      phase: this.phase,
      elapsedMs: this.elapsedMs,
      cameraX: this.cameraX,
      viewportWidth: VIEWPORT_WIDTH,
      viewportHeight: VIEWPORT_HEIGHT,
      robot: {
        position: { x: this.robotBody.position.x, y: this.robotBody.position.y },
        velocity: {
          x: this.robotBody.velocity.x / FIXED_DT_SEC,
          y: this.robotBody.velocity.y / FIXED_DT_SEC,
        },
        radius: ROBOT_RADIUS,
        aimAngle: this.aimAngle,
        cannonCooldownMs: this.cannonCooldownMs,
        cannonCooldownMaxMs: CANNON_COOLDOWN_MS,
        hooks: {
          left: this.hooks.left,
          right: this.hooks.right,
        },
      },
      asteroids: asteroidSnapshots,
      projectiles: projectileSnapshots,
      finishPortal: this.stage.finishPortal,
    };
  }

  private buildStage(index: number): void {
    const stage = this.stages[index];
    if (!stage) {
      throw new Error(`Invalid stage index: ${index}`);
    }
    this.stage = stage;
    this.engine = Matter.Engine.create({
      gravity: { x: 0, y: 0, scale: 0 },
    });

    this.robotBody = Matter.Bodies.circle(
      stage.robotSpawn.x,
      stage.robotSpawn.y,
      ROBOT_RADIUS,
      {
        frictionAir: ROBOT_AIR_FRICTION,
        friction: 0.1,
        restitution: ROBOT_RESTITUTION,
        density: ROBOT_DENSITY,
        inertia: Infinity,
      },
    );
    Matter.Composite.add(this.engine.world, this.robotBody);

    this.asteroids = new Map();
    for (const cfg of stage.asteroids) {
      const isStatic = cfg.kind === 'anchor';
      const body = Matter.Bodies.circle(cfg.x, cfg.y, cfg.radius, {
        isStatic,
        frictionAir: isStatic ? 0 : BREAKABLE_AIR_FRICTION,
        friction: 0.2,
        restitution: BREAKABLE_RESTITUTION,
        density: BREAKABLE_DENSITY,
      });
      Matter.Composite.add(this.engine.world, body);
      const maxHp = cfg.kind === 'breakable' ? cfg.hp : 0;
      this.asteroids.set(cfg.id, {
        id: cfg.id,
        kind: cfg.kind,
        radius: cfg.radius,
        maxHp,
        hp: maxHp,
        body,
      });
    }

    this.aimAngle = 0;
    this.cannonCooldownMs = 0;
    this.hooks = {
      left: { kind: 'stowed' },
      right: { kind: 'stowed' },
    };
    this.projectiles = [];
    this.nextProjectileSeq = 1;
    this.phase = { kind: 'ready' };
    this.elapsedMs = 0;
    this.cameraX = 0;
  }

  private updateAimAngle(aimWorld: Vec2): void {
    const delta = sub(aimWorld, this.robotBody.position);
    if (lengthSq(delta) > 1e-6) {
      this.aimAngle = Math.atan2(delta.y, delta.x);
    }
  }

  private handleHookToggle(hand: HookHand, aimWorld: Vec2, events: WorldEvent[]): void {
    const hook = this.hooks[hand];
    switch (hook.kind) {
      case 'stowed':
      case 'retracting': {
        const shoulder = computeShoulderWorldPosition(
          this.robotBody.position,
          this.aimAngle,
          hand,
        );
        const toAim = sub(aimWorld, shoulder);
        const direction =
          lengthSq(toAim) > 1e-6
            ? normalize(toAim)
            : { x: Math.cos(this.aimAngle), y: Math.sin(this.aimAngle) };

        this.hooks[hand] = {
          kind: 'flying',
          position: shoulder,
          velocity: scale(direction, HOOK_LAUNCH_SPEED),
          traveledDistance: 0,
        };
        events.push({
          kind: 'hookLaunched',
          hand,
          origin: shoulder,
          direction,
        });
        return;
      }
      case 'flying': {
        this.hooks[hand] = {
          kind: 'retracting',
          position: hook.position,
        };
        events.push({
          kind: 'hookReleased',
          hand,
          point: hook.position,
        });
        return;
      }
      case 'anchored': {
        this.hooks[hand] = {
          kind: 'retracting',
          position: hook.worldAnchor,
        };
        events.push({
          kind: 'hookReleased',
          hand,
          point: hook.worldAnchor,
        });
        return;
      }
      default: {
        const _exhaustive: never = hook;
        return _exhaustive;
      }
    }
  }

  private fireCannon(events: WorldEvent[]): void {
    const direction: Vec2 = {
      x: Math.cos(this.aimAngle),
      y: Math.sin(this.aimAngle),
    };
    const recoilMatter = CANNON_RECOIL_SPEED * FIXED_DT_SEC;
    Matter.Body.setVelocity(this.robotBody, {
      x: this.robotBody.velocity.x - direction.x * recoilMatter,
      y: this.robotBody.velocity.y - direction.y * recoilMatter,
    });
    this.clampRobotSpeed();

    const origin = add(this.robotBody.position, scale(direction, CANNON_MUZZLE_OFFSET));
    const id: ProjectileId = createProjectileId(`p-${this.nextProjectileSeq++}`);
    this.projectiles.push({
      id,
      position: origin,
      velocity: scale(direction, PROJECTILE_SPEED),
      radius: PROJECTILE_RADIUS,
      remainingMs: PROJECTILE_LIFETIME_MS,
    });

    this.cannonCooldownMs = CANNON_COOLDOWN_MS;
    events.push({
      kind: 'cannonFired',
      origin,
      direction,
    });
  }

  private clampRobotSpeed(): void {
    const maxMatterSpeed = MAX_ROBOT_SPEED * FIXED_DT_SEC;
    const vx = this.robotBody.velocity.x;
    const vy = this.robotBody.velocity.y;
    const speed = Math.hypot(vx, vy);
    if (speed > maxMatterSpeed && speed > 1e-9) {
      const factor = maxMatterSpeed / speed;
      Matter.Body.setVelocity(this.robotBody, {
        x: vx * factor,
        y: vy * factor,
      });
    }
  }

  private stepHooks(dtSec: number, events: WorldEvent[]): void {
    for (const hand of HANDS) {
      const hook = this.hooks[hand];
      switch (hook.kind) {
        case 'stowed':
          break;
        case 'flying': {
          const start = hook.position;
          const end = add(start, scale(hook.velocity, dtSec));
          const hit = this.findEarliestAsteroidHit(start, end, 0);
          if (hit) {
            const localOffset = computeLocalOffset(
              hit.asteroid.body.position,
              hit.asteroid.body.angle,
              hit.point,
            );
            const chainLength = clamp(
              distance(this.robotBody.position, hit.point),
              HOOK_MIN_CHAIN_LENGTH,
              HOOK_MAX_CHAIN_LENGTH,
            );
            this.hooks[hand] = {
              kind: 'anchored',
              asteroidId: hit.asteroid.id,
              localOffset,
              worldAnchor: hit.point,
              chainLength,
              taut: false,
            };
            events.push({
              kind: 'hookAnchored',
              hand,
              asteroidId: hit.asteroid.id,
              point: hit.point,
            });
          } else {
            const traveledDistance = hook.traveledDistance + distance(start, end);
            const shoulder = computeShoulderWorldPosition(
              this.robotBody.position,
              this.aimAngle,
              hand,
            );
            if (
              traveledDistance >= HOOK_MAX_CHAIN_LENGTH ||
              distance(shoulder, end) >= HOOK_MAX_CHAIN_LENGTH
            ) {
              this.hooks[hand] = {
                kind: 'retracting',
                position: end,
              };
              events.push({
                kind: 'hookReleased',
                hand,
                point: end,
              });
            } else {
              this.hooks[hand] = {
                kind: 'flying',
                position: end,
                velocity: hook.velocity,
                traveledDistance,
              };
            }
          }
          break;
        }
        case 'retracting': {
          const shoulder = computeShoulderWorldPosition(
            this.robotBody.position,
            this.aimAngle,
            hand,
          );
          const toShoulder = sub(shoulder, hook.position);
          const dist = length(toShoulder);
          const stepDist = HOOK_RETRACT_SPEED * dtSec;
          if (dist <= Math.max(stepDist, HOOK_RETRACT_SNAP_DISTANCE)) {
            this.hooks[hand] = { kind: 'stowed' };
          } else {
            this.hooks[hand] = {
              kind: 'retracting',
              position: add(hook.position, scale(toShoulder, stepDist / dist)),
            };
          }
          break;
        }
        case 'anchored': {
          const ast = this.asteroids.get(hook.asteroidId);
          if (!ast) {
            this.hooks[hand] = {
              kind: 'retracting',
              position: hook.worldAnchor,
            };
            events.push({
              kind: 'hookReleased',
              hand,
              point: hook.worldAnchor,
            });
          } else {
            const worldAnchor = computeWorldAnchor(
              ast.body.position,
              ast.body.angle,
              hook.localOffset,
            );
            this.hooks[hand] = {
              ...hook,
              worldAnchor,
            };
          }
          break;
        }
        default: {
          const _exhaustive: never = hook;
          return _exhaustive;
        }
      }
    }
  }

  private solveTautHooks(dtSec: number): void {
    const tautByHand: Record<HookHand, boolean> = { left: false, right: false };

    for (let iter = 0; iter < HOOK_SOLVER_ITERATIONS; iter++) {
      for (const hand of HANDS) {
        const hook = this.hooks[hand];
        if (hook.kind !== 'anchored') {
          continue;
        }
        const ast = this.asteroids.get(hook.asteroidId);
        if (!ast) {
          continue;
        }
        const worldAnchor = computeWorldAnchor(
          ast.body.position,
          ast.body.angle,
          hook.localOffset,
        );
        const isTaut = resolveTautConstraint(
          this.robotBody,
          ast.body,
          worldAnchor,
          hook.chainLength,
          dtSec,
        );
        if (isTaut) {
          tautByHand[hand] = true;
        }
      }
    }

    for (const hand of HANDS) {
      const hook = this.hooks[hand];
      if (hook.kind !== 'anchored') {
        continue;
      }
      const ast = this.asteroids.get(hook.asteroidId);
      if (!ast) {
        continue;
      }
      this.hooks[hand] = {
        ...hook,
        worldAnchor: computeWorldAnchor(
          ast.body.position,
          ast.body.angle,
          hook.localOffset,
        ),
        taut: tautByHand[hand],
      };
    }
  }

  private stepProjectiles(dtMs: number, dtSec: number, events: WorldEvent[]): void {
    const surviving: ProjectileEntity[] = [];

    for (const proj of this.projectiles) {
      const start = proj.position;
      const end = add(start, scale(proj.velocity, dtSec));
      proj.remainingMs -= dtMs;

      const hit = this.findEarliestAsteroidHit(start, end, proj.radius);
      if (hit) {
        const ast = hit.asteroid;
        if (ast.kind === 'breakable') {
          const dir = normalize(proj.velocity);
          const massScale = clamp(
            (BREAKABLE_REFERENCE_RADIUS / ast.radius) ** 2,
            0.4,
            2.0,
          );
          const pushMatter = BREAKABLE_HIT_PUSH_SPEED * massScale * FIXED_DT_SEC;
          Matter.Body.setVelocity(ast.body, {
            x: ast.body.velocity.x + dir.x * pushMatter,
            y: ast.body.velocity.y + dir.y * pushMatter,
          });

          ast.hp -= 1;
          const remainingHp = Math.max(0, ast.hp);
          events.push({
            kind: 'asteroidHit',
            asteroidId: ast.id,
            point: hit.point,
            remainingHp,
          });

          if (ast.hp <= 0) {
            this.shatterAsteroid(ast, events);
          }
        } else {
          events.push({
            kind: 'asteroidHit',
            asteroidId: ast.id,
            point: hit.point,
            remainingHp: ast.hp,
          });
        }
        continue;
      }

      if (proj.remainingMs > 0) {
        proj.position = end;
        surviving.push(proj);
      }
    }

    this.projectiles = surviving;
  }

  private shatterAsteroid(ast: AsteroidEntity, events: WorldEvent[]): void {
    Matter.Composite.remove(this.engine.world, ast.body);
    this.asteroids.delete(ast.id);

    events.push({
      kind: 'asteroidShattered',
      asteroidId: ast.id,
      position: { x: ast.body.position.x, y: ast.body.position.y },
      radius: ast.radius,
    });

    for (const hand of HANDS) {
      const hook = this.hooks[hand];
      if (hook.kind === 'anchored' && hook.asteroidId === ast.id) {
        this.hooks[hand] = {
          kind: 'retracting',
          position: hook.worldAnchor,
        };
        events.push({
          kind: 'hookReleased',
          hand,
          point: hook.worldAnchor,
        });
      }
    }
  }

  private findEarliestAsteroidHit(
    start: Vec2,
    end: Vec2,
    extraRadius: number,
  ): { readonly asteroid: AsteroidEntity; readonly point: Vec2; readonly t: number } | null {
    let best: { readonly asteroid: AsteroidEntity; readonly point: Vec2; readonly t: number } | null =
      null;

    for (const ast of this.asteroids.values()) {
      const hit = segmentCircleHit(start, end, ast.body.position, ast.radius + extraRadius);
      if (hit && (!best || hit.t < best.t)) {
        best = { asteroid: ast, point: hit.point, t: hit.t };
      }
    }

    return best;
  }

  private checkStageClear(events: WorldEvent[]): boolean {
    const portal = this.stage.finishPortal;
    if (distance(this.robotBody.position, portal) <= portal.radius + ROBOT_RADIUS) {
      this.phase = { kind: 'cleared' };
      events.push({
        kind: 'stageCleared',
        stageIndex: this.stageIndex,
        position: { x: this.robotBody.position.x, y: this.robotBody.position.y },
      });
      return true;
    }
    return false;
  }

  private checkOutOfBounds(events: WorldEvent[]): void {
    const pos = this.robotBody.position;
    let boundary: DeathBoundary | null = null;

    if (pos.x < this.cameraX - OOB_MARGIN_LEFT) {
      boundary = 'left';
    } else if (pos.x > this.cameraX + VIEWPORT_WIDTH + OOB_MARGIN_RIGHT) {
      boundary = 'right';
    } else if (pos.y < -OOB_MARGIN_TOP) {
      boundary = 'top';
    } else if (pos.y > VIEWPORT_HEIGHT + OOB_MARGIN_BOTTOM) {
      boundary = 'bottom';
    }

    if (boundary !== null) {
      this.phase = { kind: 'dead', boundary };
      events.push({
        kind: 'robotDied',
        boundary,
        position: { x: pos.x, y: pos.y },
      });
    }
  }
}
