import Matter from 'matter-js';
import {
  ANCHOR_HIT_NUDGE_SPEED,
  ANCHOR_NUDGE_DAMPING,
  BOSS_ARENA_CAMERA_LERP_RATE,
  BOSS_BASE_FIRE_INTERVAL_MS,
  BOSS_DEATH_CLIMAX_MS,
  BOSS_DEATH_EXPLOSION_MS,
  BOSS_MOVE_SPEED,
  BOSS_PHASE2_FIRE_INTERVAL_MS,
  BOSS_PHASE2_MOVE_SPEED,
  BRAKE_COOLDOWN_MS,
  BREAKABLE_AIR_FRICTION,
  BREAKABLE_DENSITY,
  BREAKABLE_HIT_PUSH_SPEED,
  BREAKABLE_REFERENCE_RADIUS,
  BREAKABLE_RESTITUTION,
  CAMERA_FOLLOW_LEAD_RATIO,
  CAMERA_FOLLOW_LERP_RATE,
  CANNON_CHARGED_MAX_DAMAGE,
  CANNON_CHARGED_PUSH_MULTIPLIER,
  CANNON_CHARGED_RECOIL_MULTIPLIER,
  CANNON_COOLDOWN_MS,
  CANNON_FULL_CHARGE_MS,
  CANNON_MUZZLE_OFFSET,
  CANNON_OVERLOAD_DAMAGE,
  CANNON_OVERLOAD_MS,
  CANNON_OVERLOAD_PUSH_MULTIPLIER,
  CANNON_OVERLOAD_RECOIL_MULTIPLIER,
  CANNON_RECOIL_SPEED,
  CRAWLER_WALK_LINEAR_SPEED,
  DEFAULT_DEV_PARAMS,
  DUAL_HOOK_CENTER_ACCEL,
  DUAL_HOOK_EQUALIZE_SPEED,
  ENEMY_BOB_AMPLITUDE,
  ENEMY_BOB_SPEED,
  ENEMY_DETECT_RANGE,
  ENEMY_PROJECTILE_LIFETIME_MS,
  ENEMY_PROJECTILE_SPEED,
  ENEMY_TIER_SPECS,
  FIXED_DT_MS,
  FIXED_DT_SEC,
  HEAL_BREAKABLE,
  HEAL_HEAVY_BREAKABLE,
  HOOK_LAUNCH_SPEED,
  HOOK_MIN_CHAIN_LENGTH,
  HOOK_REEL_PULL_ACCEL,
  HOOK_REEL_SPEED,
  HOOK_SEVERED_MIN_STUB_LENGTH,
  HOOK_SOLVER_ITERATIONS,
  MAX_ASTEROID_DENSITY,
  MAX_CHAIN_DISABLE_MS,
  MAX_ENEMY_DENSITY,
  MAX_HOOK_MAX_CHAIN_LENGTH,
  MAX_HOOK_REEL_SPEED,
  MAX_HOOK_REPAIR_TIME_MS,
  MAX_HOOK_RETRACT_TIME_MS,
  MAX_OVERLOAD_EXPLOSION_RATIO,
  MAX_PROJECTILE_SPEED_SCALE,
  MAX_ROBOT_SPEED,
  MAX_SCROLL_SPEED_SCALE,
  MIN_ASTEROID_DENSITY,
  MIN_CHAIN_DISABLE_MS,
  MIN_ENEMY_DENSITY,
  MIN_HOOK_MAX_CHAIN_LENGTH,
  MIN_HOOK_REEL_SPEED,
  MIN_HOOK_REPAIR_TIME_MS,
  MIN_HOOK_RETRACT_TIME_MS,
  MIN_OVERLOAD_EXPLOSION_RATIO,
  MIN_PROJECTILE_SPEED_SCALE,
  MIN_SCROLL_SPEED_SCALE,
  OVERLOAD_EXPLOSION_BASE_RADIUS,
  PROJECTILE_LIFETIME_MS,
  PROJECTILE_RADIUS,
  PROJECTILE_SPEED,
  PROPULSION_CONVERT_MS,
  PROPULSION_DURATION_MS,
  PROPULSION_IGNITE_MS,
  PROPULSION_ROTATE_SPEED,
  PROPULSION_THRUST_ACCEL,
  ROBOT_AIR_FRICTION,
  ROBOT_DEATH_EXPLOSION_MS,
  ROBOT_DENSITY,
  ROBOT_MAX_HP,
  ROBOT_RADIUS,
  ROBOT_RESTITUTION,
  ROBOT_WALK_LINEAR_SPEED,
  SCORE_BOSS,
  SCORE_BREAKABLE,
  SCORE_HEAVY_BREAKABLE,
  SCORE_OVERLOAD_KILL_BONUS_RATIO,
  SCORE_PAR_SPEED_MULTIPLIER,
  SCORE_TIME_BONUS_MAX,
  SHIELD_BLOCK_ENERGY_COST,
  SHIELD_DRAIN_PER_SEC,
  SHIELD_MAX_ENERGY,
  SHIELD_MIN_ACTIVATE_ENERGY,
  SHIELD_RADIUS,
  SHIELD_RECHARGE_DELAY_MS,
  SHIELD_RECHARGE_PER_SEC,
  SIGNAL_GRACE_LEFT_MS,
  SIGNAL_GRACE_OTHER_MS,
  SIGNAL_RECOVER_RATE,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
  WALK_DETACH_IMPULSE,
  WALK_ENGAGE_DISTANCE_EPS,
} from './config';
import {
  applyHookReelPull,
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
  segmentSegmentHit,
  sub,
} from './math';
import { buildStageWithDevParams, STAGES } from './stages';
import {
  createEnemyId,
  createProjectileId,
  type ArenaBounds,
  type AsteroidConfig,
  type AsteroidId,
  type AsteroidKind,
  type AsteroidSnapshot,
  type BossAttackPattern,
  type BossConfig,
  type BossSnapshot,
  type BrakeSnapshot,
  type CannonChargeSnapshot,
  type CannonChargeTier,
  type DeathBoundary,
  type DeathReason,
  type DevParams,
  type EnemyArchetype,
  type EnemyId,
  type EnemySnapshot,
  type EnemyTier,
  type HookHand,
  type HookState,
  type InputFrame,
  type ProjectileId,
  type ProjectileOwner,
  type ProjectileSnapshot,
  type PropulsionStage,
  type RobotWalkingSnapshot,
  type RunPhase,
  type ShieldSnapshot,
  type ShieldStatus,
  type StageDefinition,
  type StageScoreBreakdown,
  type Vec2,
  type WorldEvent,
  type WorldSnapshot,
} from './types';

type CannonChargeState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'charging'; readonly elapsedMs: number };

export interface CannonShotProfile {
  readonly tier: CannonChargeTier;
  readonly damage: number;
  readonly recoilSpeed: number;
  readonly projectileRadius: number;
  readonly pushMultiplier: number;
}

export function computeCannonShotProfile(
  chargeMs: number,
  canOverload: boolean,
): CannonShotProfile {
  const clampedMs = Math.max(0, chargeMs);
  const normalRatio = clamp(clampedMs / CANNON_FULL_CHARGE_MS, 0, 1);
  const isOverload = canOverload && clampedMs >= CANNON_OVERLOAD_MS;

  if (isOverload) {
    return {
      tier: 'overload',
      damage: CANNON_OVERLOAD_DAMAGE,
      recoilSpeed: CANNON_RECOIL_SPEED * CANNON_OVERLOAD_RECOIL_MULTIPLIER,
      projectileRadius: 15,
      pushMultiplier: CANNON_OVERLOAD_PUSH_MULTIPLIER,
    };
  }

  const tier: CannonChargeTier =
    normalRatio >= 1 ? 'charged' : clampedMs > 0 ? 'charging' : 'none';

  return {
    tier,
    damage: 1 + Math.round(normalRatio * (CANNON_CHARGED_MAX_DAMAGE - 1)),
    recoilSpeed:
      CANNON_RECOIL_SPEED * (1 + normalRatio * (CANNON_CHARGED_RECOIL_MULTIPLIER - 1)),
    projectileRadius: PROJECTILE_RADIUS + normalRatio * 4,
    pushMultiplier: 1 + normalRatio * (CANNON_CHARGED_PUSH_MULTIPLIER - 1),
  };
}

export interface ScoreBreakdownInput {
  readonly breakablesDestroyed: number;
  readonly heavyBreakablesDestroyed: number;
  readonly enemiesDestroyed: number;
  readonly overloadKills: number;
  readonly asteroidPoints: number;
  readonly enemyPoints: number;
  readonly overloadBonusPoints: number;
  readonly elapsedMs: number;
  readonly parTimeMs: number;
  readonly includeTimeBonus: boolean;
}

export function computeStageParTimeMs(stage: StageDefinition): number {
  const travelDistance = Math.max(0, stage.finishLineX - stage.robotSpawn.x);
  const parSpeed = Math.max(1, stage.scrollSpeed * SCORE_PAR_SPEED_MULTIPLIER);
  return Math.max(10000, Math.round((travelDistance / parSpeed) * 1000));
}

export function computeScoreBreakdown(input: ScoreBreakdownInput): StageScoreBreakdown {
  const combatScore =
    input.asteroidPoints + input.enemyPoints + input.overloadBonusPoints;
  const timeBonus = input.includeTimeBonus
    ? Math.max(
        0,
        Math.round(
          SCORE_TIME_BONUS_MAX *
            clamp(1 - input.elapsedMs / (input.parTimeMs * 1.5), 0, 1),
        ),
      )
    : 0;
  return {
    breakablesDestroyed: input.breakablesDestroyed,
    heavyBreakablesDestroyed: input.heavyBreakablesDestroyed,
    enemiesDestroyed: input.enemiesDestroyed,
    overloadKills: input.overloadKills,
    asteroidPoints: input.asteroidPoints,
    enemyPoints: input.enemyPoints,
    overloadBonusPoints: input.overloadBonusPoints,
    combatScore,
    elapsedMs: input.elapsedMs,
    parTimeMs: input.parTimeMs,
    timeBonus,
    totalScore: combatScore + timeBonus,
  };
}

function normalizeDevParams(
  patch?: Partial<DevParams>,
  base: DevParams = DEFAULT_DEV_PARAMS,
): DevParams {
  return {
    asteroidDensity: clamp(
      patch?.asteroidDensity ?? base.asteroidDensity,
      MIN_ASTEROID_DENSITY,
      MAX_ASTEROID_DENSITY,
    ),
    enemyDensity: clamp(
      patch?.enemyDensity ?? base.enemyDensity,
      MIN_ENEMY_DENSITY,
      MAX_ENEMY_DENSITY,
    ),
    hookMaxChainLength: clamp(
      patch?.hookMaxChainLength ?? base.hookMaxChainLength,
      MIN_HOOK_MAX_CHAIN_LENGTH,
      MAX_HOOK_MAX_CHAIN_LENGTH,
    ),
    hookReelSpeed: clamp(
      patch?.hookReelSpeed ?? base.hookReelSpeed,
      MIN_HOOK_REEL_SPEED,
      MAX_HOOK_REEL_SPEED,
    ),
    hookRetractTimeMs: clamp(
      patch?.hookRetractTimeMs ?? base.hookRetractTimeMs,
      MIN_HOOK_RETRACT_TIME_MS,
      MAX_HOOK_RETRACT_TIME_MS,
    ),
    hookRepairTimeMs: clamp(
      patch?.hookRepairTimeMs ?? base.hookRepairTimeMs,
      MIN_HOOK_REPAIR_TIME_MS,
      MAX_HOOK_REPAIR_TIME_MS,
    ),
    projectileSpeedScale: clamp(
      patch?.projectileSpeedScale ?? base.projectileSpeedScale,
      MIN_PROJECTILE_SPEED_SCALE,
      MAX_PROJECTILE_SPEED_SCALE,
    ),
    scrollSpeedScale: clamp(
      patch?.scrollSpeedScale ?? base.scrollSpeedScale,
      MIN_SCROLL_SPEED_SCALE,
      MAX_SCROLL_SPEED_SCALE,
    ),
    chainDisableMs: clamp(
      patch?.chainDisableMs ?? base.chainDisableMs,
      MIN_CHAIN_DISABLE_MS,
      MAX_CHAIN_DISABLE_MS,
    ),
    overloadExplosionRatio: clamp(
      patch?.overloadExplosionRatio ?? base.overloadExplosionRatio,
      MIN_OVERLOAD_EXPLOSION_RATIO,
      MAX_OVERLOAD_EXPLOSION_RATIO,
    ),
  };
}

interface AsteroidEntity {
  readonly id: AsteroidId;
  readonly kind: AsteroidKind;
  readonly radius: number;
  readonly maxHp: number;
  hp: number;
  readonly body: Matter.Body;
  nudgeVelocity: Vec2;
  disturbed: boolean;
  readonly defenderHp: number;
  readonly defenderFireIntervalMs: number;
}

type EnemyMotion =
  | { readonly kind: 'hover'; readonly baseX: number; readonly baseY: number }
  | {
      readonly kind: 'asteroidWalk';
      readonly asteroidId: AsteroidId;
      surfaceAngle: number;
      readonly walkDirection: -1 | 1;
      readonly angularSpeed: number;
    };

type RobotWalkingState =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'walking';
      readonly asteroidId: AsteroidId;
      surfaceAngle: number;
      stridePhase: number;
    };

interface EnemyEntity {
  readonly id: EnemyId;
  readonly archetype: EnemyArchetype;
  readonly tier: EnemyTier;
  readonly motion: EnemyMotion;
  position: Vec2;
  readonly radius: number;
  readonly maxHp: number;
  hp: number;
  readonly fireIntervalMs: number;
  fireCooldownMs: number;
  aimAngle: number;
  readonly phaseOffset: number;
  disabledMs: number;
  disabledDurationMs: number;
}

interface ProjectileEntity {
  readonly id: ProjectileId;
  readonly owner: ProjectileOwner;
  position: Vec2;
  readonly velocity: Vec2;
  readonly radius: number;
  readonly damage: number;
  readonly pushMultiplier: number;
  readonly chargeTier: CannonChargeTier;
  remainingMs: number;
  readonly hitIds: Set<string>;
}

interface BossEntity {
  readonly id: EnemyId;
  readonly designation: string;
  readonly callsign: string;
  readonly radius: number;
  readonly maxHp: number;
  hp: number;
  position: Vec2;
  velocity: Vec2;
  aimAngle: number;
  fireCooldownMs: number;
  fireIntervalMs: number;
  attackIndex: number;
  waypointIndex: number;
  waypointTimerMs: number;
  readonly waypoints: readonly Vec2[];
}

const BOSS_ATTACK_PATTERNS: readonly BossAttackPattern[] = [
  'aimedVolley',
  'radialFlak',
  'heavyShell',
];

const BOSS_WAYPOINT_TIMEOUT_MS = 4200;

const HANDS: readonly HookHand[] = ['left', 'right'];

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) {
    diff -= Math.PI * 2;
  }
  if (diff < -Math.PI) {
    diff += Math.PI * 2;
  }
  return diff;
}

export class GameWorld {
  private readonly stages: readonly StageDefinition[];
  private stageIndex: number;
  private stage!: StageDefinition;
  private engine!: Matter.Engine;
  private robotBody!: Matter.Body;
  private aimAngle = 0;
  private cannonCooldownMs = 0;
  private cannonCharge: CannonChargeState = { kind: 'idle' };
  private devParams: DevParams;
  private hooks: Record<HookHand, HookState> = {
    left: { kind: 'stowed' },
    right: { kind: 'stowed' },
  };
  private hookHoldSinceLaunch: Record<HookHand, boolean> = {
    left: false,
    right: false,
  };
  private brakeCooldownMs = 0;
  private walking: RobotWalkingState = { kind: 'none' };
  private asteroids = new Map<AsteroidId, AsteroidEntity>();
  private enemies = new Map<EnemyId, EnemyEntity>();
  private projectiles: ProjectileEntity[] = [];
  private nextProjectileSeq = 1;
  private phase: RunPhase = { kind: 'ready' };
  private elapsedMs = 0;
  private robotHp = ROBOT_MAX_HP;
  private score = 0;
  private breakablesDestroyed = 0;
  private heavyBreakablesDestroyed = 0;
  private enemiesDestroyed = 0;
  private overloadKills = 0;
  private asteroidPoints = 0;
  private enemyPoints = 0;
  private overloadBonusPoints = 0;
  private shieldEnergy = SHIELD_MAX_ENERGY;
  private shieldStatus: ShieldStatus = 'ready';
  private shieldRechargeDelayMs = 0;
  private cameraX = 0;
  private cameraY = 0;
  private arenaBounds: ArenaBounds | null = null;
  private boss: BossEntity | null = null;
  private bossDefeated = false;
  private bossCheckpointReached = false;
  private pausedFromPhase: 'playing' | 'bossFight' = 'playing';
  private signalStrength = 1;
  private signalDrainingBoundary: DeathBoundary | null = null;

  constructor(
    stages: readonly StageDefinition[] = STAGES,
    initialStageIndex = 0,
    devParams?: Partial<DevParams>,
  ) {
    if (stages.length === 0) {
      throw new Error('GameWorld requires at least one stage definition');
    }
    this.stages = stages;
    this.stageIndex = clamp(Math.floor(initialStageIndex), 0, stages.length - 1);
    this.devParams = normalizeDevParams(devParams);
    this.buildStage(this.stageIndex);
  }

  getDevParams(): DevParams {
    return this.devParams;
  }

  setDevParams(patch: Partial<DevParams>): void {
    const next = normalizeDevParams(patch, this.devParams);
    const stageLayoutChanged =
      Math.abs(next.asteroidDensity - this.devParams.asteroidDensity) > 1e-6 ||
      Math.abs(next.enemyDensity - this.devParams.enemyDensity) > 1e-6;
    this.devParams = next;
    if (stageLayoutChanged) {
      this.destroy();
      this.buildStage(this.stageIndex);
    }
  }

  start(): void {
    if (this.phase.kind === 'ready') {
      this.phase = { kind: 'playing' };
    }
  }

  confirmBossIntro(): boolean {
    if (this.phase.kind !== 'bossIntro') {
      return false;
    }
    this.phase = { kind: 'bossFight' };
    return true;
  }

  togglePause(): boolean {
    if (this.phase.kind === 'playing' || this.phase.kind === 'bossFight') {
      this.pausedFromPhase = this.phase.kind;
      this.phase = { kind: 'paused' };
      return true;
    }
    if (this.phase.kind === 'paused') {
      this.phase = { kind: this.pausedFromPhase };
      return false;
    }
    return false;
  }

  reset(stageIndex?: number): void {
    if (stageIndex !== undefined) {
      this.stageIndex = clamp(Math.floor(stageIndex), 0, this.stages.length - 1);
      this.bossCheckpointReached = false;
      this.destroy();
      this.buildStage(this.stageIndex);
      return;
    }

    if (this.bossCheckpointReached && this.stage.boss && !this.bossDefeated) {
      this.destroy();
      this.buildStage(this.stageIndex);
      this.bossCheckpointReached = true;
      const respawnPos: Vec2 = {
        x: this.stage.finishLineX - 80,
        y: VIEWPORT_HEIGHT * 0.5,
      };
      Matter.Body.setPosition(this.robotBody, respawnPos);
      Matter.Body.setVelocity(this.robotBody, { x: 0, y: 0 });
      if (this.stage.boss) {
        this.enterBossEncounter(this.stage.boss, []);
      }
      this.phase = { kind: 'bossFight' };
      if (this.arenaBounds) {
        const minCamX = this.arenaBounds.minX;
        const maxCamX = Math.max(minCamX, this.arenaBounds.maxX - VIEWPORT_WIDTH);
        const minCamY = this.arenaBounds.minY;
        const maxCamY = Math.max(minCamY, this.arenaBounds.maxY - VIEWPORT_HEIGHT);
        this.cameraX = clamp(respawnPos.x - VIEWPORT_WIDTH * 0.5, minCamX, maxCamX);
        this.cameraY = clamp(respawnPos.y - VIEWPORT_HEIGHT * 0.5, minCamY, maxCamY);
      }
      return;
    }

    this.bossCheckpointReached = false;
    this.destroy();
    this.buildStage(this.stageIndex);
  }

  destroy(): void {
    if (this.engine) {
      Matter.Composite.clear(this.engine.world, false);
      Matter.Engine.clear(this.engine);
    }
    this.asteroids.clear();
    this.enemies.clear();
    this.boss = null;
    this.projectiles = [];
  }

  step(input: InputFrame, dtMs: number = FIXED_DT_MS): readonly WorldEvent[] {
    const events: WorldEvent[] = [];

    if (
      this.phase.kind === 'dead' ||
      this.phase.kind === 'cleared' ||
      this.phase.kind === 'paused' ||
      this.phase.kind === 'bossIntro'
    ) {
      return events;
    }

    if (this.phase.kind === 'dying') {
      this.stepDying(dtMs);
      return events;
    }

    if (this.phase.kind === 'bossDying') {
      this.stepBossDying(dtMs, events);
      return events;
    }

    if (this.phase.kind === 'propelling') {
      this.stepPropelling(dtMs, events);
      return events;
    }

    this.updateAimAngle(input.aimWorld);

    const holdCannon = input.holdCannon ?? false;
    const holdShield = input.holdShield ?? false;
    const holdHooks: Record<HookHand, boolean> = {
      left: input.holdLeftHook ?? false,
      right: input.holdRightHook ?? false,
    };

    if (this.phase.kind === 'ready') {
      if (
        input.toggleLeftHook ||
        input.toggleRightHook ||
        input.fireCannon ||
        holdCannon ||
        holdShield ||
        input.brake
      ) {
        this.phase = { kind: 'playing' };
      } else {
        return events;
      }
    }

    const dtSec = dtMs / 1000;
    this.elapsedMs += dtMs;
    this.cannonCooldownMs = Math.max(0, this.cannonCooldownMs - dtMs);
    this.brakeCooldownMs = Math.max(0, this.brakeCooldownMs - dtMs);

    if (input.brake) {
      this.handleBrakeInput(events);
    }

    if (input.toggleLeftHook) {
      if (this.walking.kind === 'walking') {
        this.exitWalkingMode(events, false);
      }
      this.handleHookToggle('left', input.aimWorld, holdHooks.left, events);
    }
    if (input.toggleRightHook) {
      if (this.walking.kind === 'walking') {
        this.exitWalkingMode(events, false);
      }
      this.handleHookToggle('right', input.aimWorld, holdHooks.right, events);
    }

    this.stepCannonInput(holdCannon, input.fireCannon, dtMs, events);
    this.stepShield(holdShield, dtMs, dtSec, events);

    Matter.Engine.update(this.engine, dtMs);
    this.stepAnchorNudges(dtSec);
    this.stepWalking(input.walkAxis ?? 0, dtSec, events);
    this.clampRobotSpeed();

    this.stepHooks(dtMs, dtSec, holdHooks, events);
    this.balanceDualHooks(dtSec);
    this.solveTautHooks(dtSec);
    this.clampRobotSpeed();

    this.stepEnemies(dtMs, events);
    if (this.phase.kind === 'bossFight') {
      this.stepBoss(dtMs, dtSec, events);
    }
    this.stepProjectiles(dtMs, dtSec, events);
    this.clampCannonChargeForHooks();

    const postStepPhase = this.getPhase();
    if (
      this.robotHp <= 0 ||
      postStepPhase.kind === 'propelling' ||
      postStepPhase.kind === 'bossDying' ||
      postStepPhase.kind === 'dying'
    ) {
      return events;
    }

    if (postStepPhase.kind === 'bossFight') {
      this.containRobotInArena();
      if (this.arenaBounds) {
        const minCamX = this.arenaBounds.minX;
        const maxCamX = Math.max(minCamX, this.arenaBounds.maxX - VIEWPORT_WIDTH);
        const minCamY = this.arenaBounds.minY;
        const maxCamY = Math.max(minCamY, this.arenaBounds.maxY - VIEWPORT_HEIGHT);
        const targetCamX = clamp(
          this.robotBody.position.x - VIEWPORT_WIDTH * 0.5,
          minCamX,
          maxCamX,
        );
        const targetCamY = clamp(
          this.robotBody.position.y - VIEWPORT_HEIGHT * 0.5,
          minCamY,
          maxCamY,
        );
        const lerpAlpha = clamp(BOSS_ARENA_CAMERA_LERP_RATE * dtSec, 0, 1);
        this.cameraX += (targetCamX - this.cameraX) * lerpAlpha;
        this.cameraY += (targetCamY - this.cameraY) * lerpAlpha;
      }
      return events;
    }

    const maxCameraX = Math.max(0, this.stage.length - VIEWPORT_WIDTH);
    const effectiveScrollSpeed = this.getEffectiveScrollSpeed();
    const baseScrollX = this.cameraX + effectiveScrollSpeed * dtSec;
    const followTargetX = this.robotBody.position.x - VIEWPORT_WIDTH * CAMERA_FOLLOW_LEAD_RATIO;
    const followedX =
      followTargetX > baseScrollX
        ? baseScrollX + (followTargetX - baseScrollX) * clamp(CAMERA_FOLLOW_LERP_RATE * dtSec, 0, 1)
        : baseScrollX;
    this.cameraX = Math.min(followedX, maxCameraX);

    if (this.checkStageClear(events)) {
      return events;
    }

    this.checkOutOfBounds(dtMs, dtSec, events);
    return events;
  }

  getSnapshot(): WorldSnapshot {
    const asteroidSnapshots: AsteroidSnapshot[] = [];
    for (const ast of this.asteroids.values()) {
      const baseSnapshot: AsteroidSnapshot = {
        id: ast.id,
        kind: ast.kind,
        position: { x: ast.body.position.x, y: ast.body.position.y },
        angle: ast.body.angle,
        radius: ast.radius,
        hp: ast.hp,
        maxHp: ast.maxHp,
      };
      asteroidSnapshots.push(
        ast.kind === 'habited'
          ? { ...baseSnapshot, disturbed: ast.disturbed }
          : baseSnapshot,
      );
    }

    const enemySnapshots: EnemySnapshot[] = [];
    for (const enemy of this.enemies.values()) {
      const baseEnemy: EnemySnapshot = {
        id: enemy.id,
        archetype: enemy.archetype,
        tier: enemy.tier,
        position: enemy.position,
        radius: enemy.radius,
        aimAngle: enemy.aimAngle,
        hp: enemy.hp,
        maxHp: enemy.maxHp,
        fireChargeRatio: clamp(1 - enemy.fireCooldownMs / enemy.fireIntervalMs, 0, 1),
        disabledRemainingMs: enemy.disabledMs,
        disabledDurationMs: enemy.disabledDurationMs,
      };
      enemySnapshots.push(
        enemy.motion.kind === 'asteroidWalk'
          ? {
              ...baseEnemy,
              hostAsteroidId: enemy.motion.asteroidId,
              surfaceAngle: enemy.motion.surfaceAngle,
            }
          : baseEnemy,
      );
    }

    const projectileSnapshots: ProjectileSnapshot[] = this.projectiles.map((proj) => ({
      id: proj.id,
      owner: proj.owner,
      position: proj.position,
      velocity: proj.velocity,
      radius: proj.radius,
      chargeTier: proj.chargeTier,
    }));

    return {
      stageIndex: this.stageIndex,
      stageCount: this.stages.length,
      stageName: this.stage.name,
      stageLength: this.stage.length,
      phase: this.phase,
      elapsedMs: this.elapsedMs,
      score: this.score,
      scoreBreakdown: this.getScoreBreakdown(),
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      viewportWidth: VIEWPORT_WIDTH,
      viewportHeight: VIEWPORT_HEIGHT,
      arenaBounds: this.arenaBounds,
      signal: {
        strength: this.signalStrength,
        drainingBoundary: this.signalDrainingBoundary,
      },
      devParams: this.devParams,
      effectiveScrollSpeed: this.getEffectiveScrollSpeed(),
      robot: {
        position: { x: this.robotBody.position.x, y: this.robotBody.position.y },
        velocity: {
          x: this.robotBody.velocity.x / FIXED_DT_SEC,
          y: this.robotBody.velocity.y / FIXED_DT_SEC,
        },
        radius: ROBOT_RADIUS,
        aimAngle: this.aimAngle,
        hp: this.robotHp,
        maxHp: ROBOT_MAX_HP,
        cannonCooldownMs: this.cannonCooldownMs,
        cannonCooldownMaxMs: CANNON_COOLDOWN_MS,
        cannonCharge: this.getCannonChargeSnapshot(),
        shield: this.getShieldSnapshot(),
        brake: this.getBrakeSnapshot(),
        walking: this.getWalkingSnapshot(),
        hooks: {
          left: this.hooks.left,
          right: this.hooks.right,
        },
      },
      asteroids: asteroidSnapshots,
      enemies: enemySnapshots,
      boss: this.getBossSnapshot(),
      projectiles: projectileSnapshots,
      finishLineX: this.stage.finishLineX,
    };
  }

  private buildStage(index: number): void {
    const baseStage = this.stages[index];
    if (!baseStage) {
      throw new Error(`Invalid stage index: ${index}`);
    }
    const stage = buildStageWithDevParams(baseStage, this.devParams);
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
      this.spawnAsteroid(cfg);
    }

    this.enemies = new Map();
    for (let i = 0; i < stage.enemies.length; i++) {
      const cfg = stage.enemies[i];
      if (!cfg) continue;
      this.enemies.set(cfg.id, {
        id: cfg.id,
        archetype: cfg.archetype ?? 'spaceship',
        tier: cfg.tier ?? 'small',
        motion: { kind: 'hover', baseX: cfg.x, baseY: cfg.y },
        position: { x: cfg.x, y: cfg.y },
        radius: cfg.radius,
        maxHp: cfg.hp,
        hp: cfg.hp,
        fireIntervalMs: cfg.fireIntervalMs,
        fireCooldownMs: cfg.fireIntervalMs,
        aimAngle: Math.PI,
        phaseOffset: i * 1.7,
        disabledMs: 0,
        disabledDurationMs: 0,
      });
    }

    this.aimAngle = 0;
    this.cannonCooldownMs = 0;
    this.cannonCharge = { kind: 'idle' };
    this.brakeCooldownMs = 0;
    this.walking = { kind: 'none' };
    this.hooks = {
      left: { kind: 'stowed' },
      right: { kind: 'stowed' },
    };
    this.hookHoldSinceLaunch = {
      left: false,
      right: false,
    };
    this.projectiles = [];
    this.nextProjectileSeq = 1;
    this.phase = { kind: 'ready' };
    this.elapsedMs = 0;
    this.robotHp = ROBOT_MAX_HP;
    this.score = 0;
    this.breakablesDestroyed = 0;
    this.heavyBreakablesDestroyed = 0;
    this.enemiesDestroyed = 0;
    this.overloadKills = 0;
    this.asteroidPoints = 0;
    this.enemyPoints = 0;
    this.overloadBonusPoints = 0;
    this.shieldEnergy = SHIELD_MAX_ENERGY;
    this.shieldStatus = 'ready';
    this.shieldRechargeDelayMs = 0;
    this.cameraX = 0;
    this.cameraY = 0;
    this.arenaBounds = null;
    this.boss = null;
    this.bossDefeated = false;
    this.pausedFromPhase = 'playing';
    this.signalStrength = 1;
    this.signalDrainingBoundary = null;
  }

  private spawnAsteroid(cfg: AsteroidConfig): void {
    const isStatic = cfg.kind === 'anchor' || cfg.kind === 'habited';
    const density =
      cfg.kind === 'heavyBreakable' ? BREAKABLE_DENSITY * 2.2 : BREAKABLE_DENSITY;
    const body = Matter.Bodies.circle(cfg.x, cfg.y, cfg.radius, {
      isStatic,
      frictionAir: isStatic ? 0 : BREAKABLE_AIR_FRICTION,
      friction: 0.2,
      restitution: BREAKABLE_RESTITUTION,
      density,
    });
    Matter.Composite.add(this.engine.world, body);
    const maxHp = cfg.kind === 'anchor' || cfg.kind === 'habited' ? 0 : cfg.hp;
    this.asteroids.set(cfg.id, {
      id: cfg.id,
      kind: cfg.kind,
      radius: cfg.radius,
      maxHp,
      hp: maxHp,
      body,
      nudgeVelocity: { x: 0, y: 0 },
      disturbed: false,
      defenderHp: cfg.kind === 'habited' ? cfg.defenderHp : 0,
      defenderFireIntervalMs: cfg.kind === 'habited' ? cfg.defenderFireIntervalMs : 0,
    });
  }

  private getBossSnapshot(): BossSnapshot | null {
    if (!this.boss) {
      return null;
    }
    const pattern = BOSS_ATTACK_PATTERNS[this.boss.attackIndex] ?? 'aimedVolley';
    return {
      id: this.boss.id,
      designation: this.boss.designation,
      callsign: this.boss.callsign,
      position: this.boss.position,
      velocity: this.boss.velocity,
      radius: this.boss.radius,
      aimAngle: this.boss.aimAngle,
      hp: this.boss.hp,
      maxHp: this.boss.maxHp,
      fireChargeRatio: clamp(1 - this.boss.fireCooldownMs / this.boss.fireIntervalMs, 0, 1),
      attackPattern: pattern,
      phaseNumber: this.boss.hp <= this.boss.maxHp * 0.5 ? 2 : 1,
    };
  }

  private updateAimAngle(aimWorld: Vec2): void {
    const delta = sub(aimWorld, this.robotBody.position);
    if (lengthSq(delta) > 1e-6) {
      this.aimAngle = Math.atan2(delta.y, delta.x);
    }
  }

  private handleBrakeInput(events: WorldEvent[]): void {
    if (this.walking.kind === 'walking') {
      this.exitWalkingMode(events, true);
      return;
    }
    if (this.brakeCooldownMs > 0) {
      return;
    }
    const previousVelocity: Vec2 = {
      x: this.robotBody.velocity.x / FIXED_DT_SEC,
      y: this.robotBody.velocity.y / FIXED_DT_SEC,
    };
    Matter.Body.setVelocity(this.robotBody, { x: 0, y: 0 });
    Matter.Body.setAngularVelocity(this.robotBody, 0);
    this.brakeCooldownMs = BRAKE_COOLDOWN_MS;
    events.push({
      kind: 'robotBraked',
      position: { x: this.robotBody.position.x, y: this.robotBody.position.y },
      previousVelocity,
    });
  }

  private getBrakeSnapshot(): BrakeSnapshot {
    return {
      cooldownMs: this.brakeCooldownMs,
      cooldownMaxMs: BRAKE_COOLDOWN_MS,
      ready: this.brakeCooldownMs <= 0,
    };
  }

  private getWalkingSnapshot(): RobotWalkingSnapshot {
    if (this.walking.kind !== 'walking') {
      return { kind: 'none' };
    }
    const ast = this.asteroids.get(this.walking.asteroidId);
    if (!ast) {
      return { kind: 'none' };
    }
    return {
      kind: 'walking',
      asteroidId: ast.id,
      asteroidCenter: { x: ast.body.position.x, y: ast.body.position.y },
      asteroidRadius: ast.radius,
      surfaceAngle: this.walking.surfaceAngle,
      stridePhase: this.walking.stridePhase,
    };
  }

  private exitWalkingMode(events: WorldEvent[], applyDetachImpulse: boolean): void {
    if (this.walking.kind !== 'walking') {
      return;
    }
    const surfaceAngle = this.walking.surfaceAngle;
    this.walking = { kind: 'none' };
    const pos: Vec2 = { x: this.robotBody.position.x, y: this.robotBody.position.y };
    if (applyDetachImpulse) {
      const detachMatter = WALK_DETACH_IMPULSE * FIXED_DT_SEC;
      Matter.Body.setVelocity(this.robotBody, {
        x: Math.cos(surfaceAngle) * detachMatter,
        y: Math.sin(surfaceAngle) * detachMatter,
      });
    }
    events.push({
      kind: 'walkModeExited',
      position: pos,
    });
  }

  private stepWalking(walkAxis: -1 | 0 | 1, dtSec: number, events: WorldEvent[]): void {
    if (this.walking.kind !== 'walking') {
      return;
    }
    const ast = this.asteroids.get(this.walking.asteroidId);
    if (!ast) {
      this.exitWalkingMode(events, false);
      return;
    }
    const orbitRadius = ast.radius + ROBOT_RADIUS;
    if (walkAxis === -1 || walkAxis === 1) {
      this.walking.surfaceAngle += walkAxis * (ROBOT_WALK_LINEAR_SPEED / orbitRadius) * dtSec;
      this.walking.stridePhase += (ROBOT_WALK_LINEAR_SPEED / 14) * dtSec;
    }
    const surfacePos: Vec2 = {
      x: ast.body.position.x + Math.cos(this.walking.surfaceAngle) * orbitRadius,
      y: ast.body.position.y + Math.sin(this.walking.surfaceAngle) * orbitRadius,
    };
    Matter.Body.setPosition(this.robotBody, surfacePos);
    Matter.Body.setVelocity(this.robotBody, { x: 0, y: 0 });
    Matter.Body.setAngularVelocity(this.robotBody, 0);
  }

  private createRetractingHook(
    hand: HookHand,
    startPos: Vec2,
  ): Extract<HookState, { kind: 'retracting' }> {
    const shoulder = computeShoulderWorldPosition(
      this.robotBody.position,
      this.aimAngle,
      hand,
    );
    const startOffset = sub(startPos, shoulder);
    const totalMs = this.devParams.hookRetractTimeMs;
    return {
      kind: 'retracting',
      position: startPos,
      initialDistance: Math.max(1, length(startOffset)),
      remainingMs: totalMs,
      totalMs,
      startOffset,
    };
  }

  private handleHookToggle(
    hand: HookHand,
    aimWorld: Vec2,
    isHolding: boolean,
    events: WorldEvent[],
  ): void {
    const hook = this.hooks[hand];
    switch (hook.kind) {
      case 'stowed': {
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
        this.hookHoldSinceLaunch[hand] = isHolding;
        events.push({
          kind: 'hookLaunched',
          hand,
          origin: shoulder,
          direction,
        });
        return;
      }
      case 'flying': {
        this.hooks[hand] = this.createRetractingHook(hand, hook.position);
        this.hookHoldSinceLaunch[hand] = false;
        events.push({
          kind: 'hookReleased',
          hand,
          point: hook.position,
        });
        return;
      }
      case 'anchored': {
        this.hooks[hand] = this.createRetractingHook(hand, hook.worldAnchor);
        this.hookHoldSinceLaunch[hand] = false;
        this.relaxSiblingHookAfterRelease(hand);
        events.push({
          kind: 'hookReleased',
          hand,
          point: hook.worldAnchor,
        });
        return;
      }
      case 'retracting':
      case 'damaged':
        return;
      default: {
        const _exhaustive: never = hook;
        return _exhaustive;
      }
    }
  }

  private canOverloadCannon(): boolean {
    return (
      this.walking.kind === 'walking' ||
      (this.hooks.left.kind === 'anchored' && this.hooks.right.kind === 'anchored')
    );
  }

  private clampCannonChargeForHooks(): void {
    if (this.cannonCharge.kind !== 'charging') {
      return;
    }
    if (!this.canOverloadCannon() && this.cannonCharge.elapsedMs > CANNON_FULL_CHARGE_MS) {
      this.cannonCharge = { kind: 'charging', elapsedMs: CANNON_FULL_CHARGE_MS };
    }
  }

  private getCannonChargeSnapshot(): CannonChargeSnapshot {
    const canOverload = this.canOverloadCannon();
    if (this.cannonCharge.kind === 'idle') {
      return {
        tier: 'none',
        normalRatio: 0,
        overloadRatio: 0,
        canOverload,
      };
    }

    const maxChargeMs = canOverload ? CANNON_OVERLOAD_MS : CANNON_FULL_CHARGE_MS;
    const elapsedMs = Math.min(this.cannonCharge.elapsedMs, maxChargeMs);
    const normalRatio = clamp(elapsedMs / CANNON_FULL_CHARGE_MS, 0, 1);
    const overloadRatio = canOverload
      ? clamp(
          (elapsedMs - CANNON_FULL_CHARGE_MS) /
            (CANNON_OVERLOAD_MS - CANNON_FULL_CHARGE_MS),
          0,
          1,
        )
      : 0;
    const tier: CannonChargeTier =
      canOverload && elapsedMs >= CANNON_OVERLOAD_MS
        ? 'overload'
        : normalRatio >= 1
          ? 'charged'
          : 'charging';

    return {
      tier,
      normalRatio,
      overloadRatio,
      canOverload,
    };
  }

  private stepCannonInput(
    holdCannon: boolean,
    fireCannon: boolean,
    dtMs: number,
    events: WorldEvent[],
  ): void {
    const canOverload = this.canOverloadCannon();
    const maxChargeMs = canOverload ? CANNON_OVERLOAD_MS : CANNON_FULL_CHARGE_MS;

    if (holdCannon) {
      if (this.cannonCharge.kind === 'charging') {
        this.cannonCharge = {
          kind: 'charging',
          elapsedMs: Math.min(this.cannonCharge.elapsedMs + dtMs, maxChargeMs),
        };
      } else if (this.cannonCooldownMs <= 0) {
        this.cannonCharge = { kind: 'charging', elapsedMs: 0 };
      }
      return;
    }

    if (this.cannonCharge.kind === 'charging') {
      const chargeMs = Math.min(this.cannonCharge.elapsedMs, maxChargeMs);
      this.cannonCharge = { kind: 'idle' };
      this.fireCannon(chargeMs, canOverload, events);
      return;
    }

    if (fireCannon && this.cannonCooldownMs <= 0) {
      this.fireCannon(0, canOverload, events);
    }
  }

  private fireCannon(chargeMs: number, canOverload: boolean, events: WorldEvent[]): void {
    const profile = computeCannonShotProfile(chargeMs, canOverload);
    const direction: Vec2 = {
      x: Math.cos(this.aimAngle),
      y: Math.sin(this.aimAngle),
    };
    if (this.walking.kind !== 'walking') {
      const recoilMatter = profile.recoilSpeed * FIXED_DT_SEC;
      Matter.Body.setVelocity(this.robotBody, {
        x: this.robotBody.velocity.x - direction.x * recoilMatter,
        y: this.robotBody.velocity.y - direction.y * recoilMatter,
      });
      this.clampRobotSpeed();
    }

    const origin = add(this.robotBody.position, scale(direction, CANNON_MUZZLE_OFFSET));
    const id: ProjectileId = createProjectileId(`p-${this.nextProjectileSeq++}`);
    this.projectiles.push({
      id,
      owner: 'player',
      position: origin,
      velocity: scale(direction, PROJECTILE_SPEED * this.devParams.projectileSpeedScale),
      radius: profile.projectileRadius,
      damage: profile.damage,
      pushMultiplier: profile.pushMultiplier,
      chargeTier: profile.tier,
      remainingMs: PROJECTILE_LIFETIME_MS,
      hitIds: new Set<string>(),
    });

    this.cannonCooldownMs = CANNON_COOLDOWN_MS;
    events.push({
      kind: 'cannonFired',
      origin,
      direction,
      chargeTier: profile.tier,
    });
  }

  private getShieldSnapshot(): ShieldSnapshot {
    return {
      status: this.shieldStatus,
      active: this.shieldStatus === 'active',
      energy: this.shieldEnergy,
      maxEnergy: SHIELD_MAX_ENERGY,
      ratio: clamp(this.shieldEnergy / SHIELD_MAX_ENERGY, 0, 1),
    };
  }

  private getScoreBreakdown(): StageScoreBreakdown {
    return computeScoreBreakdown({
      breakablesDestroyed: this.breakablesDestroyed,
      heavyBreakablesDestroyed: this.heavyBreakablesDestroyed,
      enemiesDestroyed: this.enemiesDestroyed,
      overloadKills: this.overloadKills,
      asteroidPoints: this.asteroidPoints,
      enemyPoints: this.enemyPoints,
      overloadBonusPoints: this.overloadBonusPoints,
      elapsedMs: this.elapsedMs,
      parTimeMs: computeStageParTimeMs(this.stage),
      includeTimeBonus: this.phase.kind === 'cleared',
    });
  }

  private stepShield(
    holdShield: boolean,
    dtMs: number,
    dtSec: number,
    events: WorldEvent[],
  ): void {
    if (holdShield && this.shieldStatus !== 'depleted' && this.shieldEnergy > 0) {
      if (this.shieldStatus !== 'active') {
        this.shieldStatus = 'active';
        events.push({
          kind: 'shieldActivated',
          position: { x: this.robotBody.position.x, y: this.robotBody.position.y },
        });
      }
      this.shieldEnergy -= SHIELD_DRAIN_PER_SEC * dtSec;
      if (this.shieldEnergy <= 0) {
        this.shieldEnergy = 0;
        this.shieldStatus = 'depleted';
        this.shieldRechargeDelayMs = SHIELD_RECHARGE_DELAY_MS;
        events.push({
          kind: 'shieldBroken',
          position: { x: this.robotBody.position.x, y: this.robotBody.position.y },
        });
      }
      return;
    }

    if (this.shieldStatus === 'active') {
      this.shieldStatus = 'ready';
      this.shieldRechargeDelayMs = SHIELD_RECHARGE_DELAY_MS;
    }

    if (this.shieldRechargeDelayMs > 0) {
      this.shieldRechargeDelayMs = Math.max(0, this.shieldRechargeDelayMs - dtMs);
    } else if (this.shieldEnergy < SHIELD_MAX_ENERGY) {
      this.shieldEnergy = Math.min(
        SHIELD_MAX_ENERGY,
        this.shieldEnergy + SHIELD_RECHARGE_PER_SEC * dtSec,
      );
    }

    if (this.shieldStatus === 'depleted' && this.shieldEnergy >= SHIELD_MIN_ACTIVATE_ENERGY) {
      this.shieldStatus = 'ready';
    }
  }

  private stepAnchorNudges(dtSec: number): void {
    const decay = Math.exp(-ANCHOR_NUDGE_DAMPING * dtSec);
    for (const ast of this.asteroids.values()) {
      if (ast.kind !== 'anchor' && ast.kind !== 'habited') {
        continue;
      }
      if (lengthSq(ast.nudgeVelocity) <= 1e-4) {
        ast.nudgeVelocity = { x: 0, y: 0 };
        continue;
      }
      const nextPos = add(ast.body.position, scale(ast.nudgeVelocity, dtSec));
      Matter.Body.setPosition(ast.body, nextPos);
      ast.nudgeVelocity = scale(ast.nudgeVelocity, decay);
    }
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

  private stepHooks(
    dtMs: number,
    dtSec: number,
    holdHooks: Record<HookHand, boolean>,
    events: WorldEvent[],
  ): void {
    for (const hand of HANDS) {
      const hook = this.hooks[hand];
      switch (hook.kind) {
        case 'stowed':
          break;
        case 'flying': {
          if (!holdHooks[hand]) {
            this.hookHoldSinceLaunch[hand] = false;
          }
          const start = hook.position;
          const end = add(start, scale(hook.velocity, dtSec));
          const asteroidHit = this.findEarliestAsteroidHit(start, end, 0);
          const enemyHit = this.findEarliestEnemyHit(start, end, 0);
          if (enemyHit && (!asteroidHit || enemyHit.t < asteroidHit.t)) {
            this.hooks[hand] = this.createRetractingHook(hand, enemyHit.point);
            this.hookHoldSinceLaunch[hand] = false;
            if (enemyHit.enemy.tier !== 'big') {
              enemyHit.enemy.disabledMs = this.devParams.chainDisableMs;
              enemyHit.enemy.disabledDurationMs = this.devParams.chainDisableMs;
              events.push({
                kind: 'enemyDisabled',
                enemyId: enemyHit.enemy.id,
                position: enemyHit.point,
                durationMs: this.devParams.chainDisableMs,
                resisted: false,
              });
            } else {
              events.push({
                kind: 'enemyDisabled',
                enemyId: enemyHit.enemy.id,
                position: enemyHit.point,
                durationMs: 0,
                resisted: true,
              });
            }
          } else if (asteroidHit) {
            const localOffset = computeLocalOffset(
              asteroidHit.asteroid.body.position,
              asteroidHit.asteroid.body.angle,
              asteroidHit.point,
            );
            const chainLength = clamp(
              distance(this.robotBody.position, asteroidHit.point),
              HOOK_MIN_CHAIN_LENGTH,
              this.devParams.hookMaxChainLength,
            );
            const toPoint = sub(asteroidHit.point, asteroidHit.asteroid.body.position);
            const normal = lengthSq(toPoint) > 1e-6 ? normalize(toPoint) : { x: 0, y: -1 };
            this.hooks[hand] = {
              kind: 'anchored',
              asteroidId: asteroidHit.asteroid.id,
              localOffset,
              worldAnchor: asteroidHit.point,
              chainLength,
              taut: false,
              reeling: false,
            };
            events.push({
              kind: 'hookAnchored',
              hand,
              asteroidId: asteroidHit.asteroid.id,
              point: asteroidHit.point,
              normal,
            });
          } else {
            const traveledDistance = hook.traveledDistance + distance(start, end);
            const shoulder = computeShoulderWorldPosition(
              this.robotBody.position,
              this.aimAngle,
              hand,
            );
            if (
              traveledDistance >= this.devParams.hookMaxChainLength ||
              distance(shoulder, end) >= this.devParams.hookMaxChainLength
            ) {
              this.hooks[hand] = this.createRetractingHook(hand, end);
              this.hookHoldSinceLaunch[hand] = false;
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
          const remainingMs = hook.remainingMs - dtMs;
          const shoulder = computeShoulderWorldPosition(
            this.robotBody.position,
            this.aimAngle,
            hand,
          );
          if (remainingMs <= 0) {
            this.hooks[hand] = { kind: 'stowed' };
          } else {
            const ratio = hook.totalMs > 0 ? clamp(remainingMs / hook.totalMs, 0, 1) : 0;
            this.hooks[hand] = {
              kind: 'retracting',
              position: add(shoulder, scale(hook.startOffset, ratio)),
              initialDistance: hook.initialDistance,
              remainingMs,
              totalMs: hook.totalMs,
              startOffset: hook.startOffset,
            };
          }
          break;
        }
        case 'anchored': {
          if (!holdHooks[hand]) {
            this.hookHoldSinceLaunch[hand] = false;
          }
          const ast = this.asteroids.get(hook.asteroidId);
          if (!ast) {
            this.hooks[hand] = this.createRetractingHook(hand, hook.worldAnchor);
            this.hookHoldSinceLaunch[hand] = false;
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
            const reeling = holdHooks[hand];
            let chainLength = hook.chainLength;
            if (reeling) {
              const dist = distance(this.robotBody.position, worldAnchor);
              const reelSpeed = this.devParams.hookReelSpeed;
              const reelPullAccel = HOOK_REEL_PULL_ACCEL * (reelSpeed / HOOK_REEL_SPEED);
              chainLength = clamp(
                dist - reelSpeed * dtSec,
                HOOK_MIN_CHAIN_LENGTH,
                hook.chainLength,
              );
              applyHookReelPull(this.robotBody, ast.body, worldAnchor, dtSec, reelPullAccel);
            }
            const distToAst = distance(this.robotBody.position, ast.body.position);
            const engageThreshold = ast.radius + ROBOT_RADIUS + WALK_ENGAGE_DISTANCE_EPS;
            const atMinChain =
              chainLength <= HOOK_MIN_CHAIN_LENGTH + 4 &&
              distToAst <= ast.radius + ROBOT_RADIUS + 20;
            if (
              this.hookHoldSinceLaunch[hand] &&
              reeling &&
              (distToAst <= engageThreshold || atMinChain)
            ) {
              const surfaceAngle = Math.atan2(
                this.robotBody.position.y - ast.body.position.y,
                this.robotBody.position.x - ast.body.position.x,
              );
              const orbitRadius = ast.radius + ROBOT_RADIUS;
              const surfacePos: Vec2 = {
                x: ast.body.position.x + Math.cos(surfaceAngle) * orbitRadius,
                y: ast.body.position.y + Math.sin(surfaceAngle) * orbitRadius,
              };
              this.walking = {
                kind: 'walking',
                asteroidId: ast.id,
                surfaceAngle,
                stridePhase: 0,
              };
              this.hooks = {
                left: { kind: 'stowed' },
                right: { kind: 'stowed' },
              };
              this.hookHoldSinceLaunch = { left: false, right: false };
              Matter.Body.setPosition(this.robotBody, surfacePos);
              Matter.Body.setVelocity(this.robotBody, { x: 0, y: 0 });
              Matter.Body.setAngularVelocity(this.robotBody, 0);
              events.push({
                kind: 'walkModeEntered',
                asteroidId: ast.id,
                position: surfacePos,
              });
              return;
            }
            this.hooks[hand] = {
              ...hook,
              worldAnchor,
              chainLength,
              reeling,
            };
          }
          break;
        }
        case 'damaged': {
          const remainingMs = hook.remainingMs - dtMs;
          const shoulder = computeShoulderWorldPosition(
            this.robotBody.position,
            this.aimAngle,
            hand,
          );
          if (remainingMs <= 0) {
            this.hooks[hand] = { kind: 'stowed' };
            events.push({
              kind: 'hookRepaired',
              hand,
              position: shoulder,
            });
          } else {
            const ratio = hook.totalMs > 0 ? clamp(remainingMs / hook.totalMs, 0, 1) : 0;
            this.hooks[hand] = {
              kind: 'damaged',
              remainingMs,
              totalMs: hook.totalMs,
              startOffset: hook.startOffset,
              position: add(shoulder, scale(hook.startOffset, ratio)),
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

  private balanceDualHooks(dtSec: number): void {
    const left = this.hooks.left;
    const right = this.hooks.right;
    if (left.kind !== 'anchored' || right.kind !== 'anchored') {
      return;
    }
    if (left.reeling || right.reeling) {
      return;
    }

    const anchorL = left.worldAnchor;
    const anchorR = right.worldAnchor;
    const span = distance(anchorL, anchorR);
    const avgChain = (left.chainLength + right.chainLength) * 0.5;
    const targetChain = clamp(
      Math.max(avgChain, span * 0.5 + 8),
      HOOK_MIN_CHAIN_LENGTH,
      this.devParams.hookMaxChainLength,
    );

    const maxStep = DUAL_HOOK_EQUALIZE_SPEED * dtSec;
    const nextLeftChain =
      left.chainLength + clamp(targetChain - left.chainLength, -maxStep, maxStep);
    const nextRightChain =
      right.chainLength + clamp(targetChain - right.chainLength, -maxStep, maxStep);

    this.hooks.left = { ...left, chainLength: nextLeftChain };
    this.hooks.right = { ...right, chainLength: nextRightChain };

    const robotPos = this.robotBody.position;
    const distL = distance(robotPos, anchorL);
    const distR = distance(robotPos, anchorR);
    const imbalance = Math.abs(distL - distR);
    if (imbalance > 4) {
      const mid: Vec2 = {
        x: (anchorL.x + anchorR.x) * 0.5,
        y: (anchorL.y + anchorR.y) * 0.5,
      };
      const toMid = sub(mid, robotPos);
      const toMidDist = length(toMid);
      if (toMidDist > 1e-6) {
        const dir = scale(toMid, 1 / toMidDist);
        const strength = clamp(imbalance / 140, 0, 1);
        const deltaV = strength * DUAL_HOOK_CENTER_ACCEL * dtSec * FIXED_DT_SEC;
        Matter.Body.setVelocity(this.robotBody, {
          x: this.robotBody.velocity.x + dir.x * deltaV,
          y: this.robotBody.velocity.y + dir.y * deltaV,
        });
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

  private stepEnemies(dtMs: number, events: WorldEvent[]): void {
    const dtSec = dtMs / 1000;
    const elapsedSec = this.elapsedMs / 1000;
    const minVisibleX = this.cameraX - 40;
    const maxVisibleX = this.cameraX + VIEWPORT_WIDTH + 40;

    for (const enemy of this.enemies.values()) {
      if (enemy.disabledMs > 0) {
        enemy.disabledMs = Math.max(0, enemy.disabledMs - dtMs);
        if (enemy.motion.kind === 'asteroidWalk') {
          const host = this.asteroids.get(enemy.motion.asteroidId);
          if (host) {
            const orbitRadius = host.radius + enemy.radius;
            enemy.position = {
              x: host.body.position.x + Math.cos(enemy.motion.surfaceAngle) * orbitRadius,
              y: host.body.position.y + Math.sin(enemy.motion.surfaceAngle) * orbitRadius,
            };
          }
        }
        continue;
      }

      if (enemy.motion.kind === 'asteroidWalk') {
        const host = this.asteroids.get(enemy.motion.asteroidId);
        if (host) {
          enemy.motion.surfaceAngle +=
            enemy.motion.walkDirection * enemy.motion.angularSpeed * dtSec;
          const orbitRadius = host.radius + enemy.radius;
          enemy.position = {
            x: host.body.position.x + Math.cos(enemy.motion.surfaceAngle) * orbitRadius,
            y: host.body.position.y + Math.sin(enemy.motion.surfaceAngle) * orbitRadius,
          };
        }
      } else {
        const y =
          enemy.motion.baseY +
          Math.sin(elapsedSec * ENEMY_BOB_SPEED + enemy.phaseOffset) * ENEMY_BOB_AMPLITUDE;
        enemy.position = { x: enemy.motion.baseX, y };
      }

      const toRobot = sub(this.robotBody.position, enemy.position);
      const dist = length(toRobot);
      if (dist > 1e-6) {
        enemy.aimAngle = Math.atan2(toRobot.y, toRobot.x);
      }

      const onScreen = enemy.position.x >= minVisibleX && enemy.position.x <= maxVisibleX;
      if (onScreen && dist <= ENEMY_DETECT_RANGE) {
        enemy.fireCooldownMs -= dtMs;
        if (enemy.fireCooldownMs <= 0) {
          const direction =
            dist > 1e-6 ? scale(toRobot, 1 / dist) : { x: Math.cos(enemy.aimAngle), y: Math.sin(enemy.aimAngle) };
          const origin = add(enemy.position, scale(direction, enemy.radius + 6));
          const id = createProjectileId(`ep-${this.nextProjectileSeq++}`);
          const spec = ENEMY_TIER_SPECS[enemy.tier];
          this.projectiles.push({
            id,
            owner: 'enemy',
            position: origin,
            velocity: scale(direction, ENEMY_PROJECTILE_SPEED * this.devParams.projectileSpeedScale),
            radius: spec.projectileRadius,
            damage: spec.projectileDamage,
            pushMultiplier: 0,
            chargeTier: 'none',
            remainingMs: ENEMY_PROJECTILE_LIFETIME_MS,
            hitIds: new Set<string>(),
          });
          enemy.fireCooldownMs = enemy.fireIntervalMs;
          events.push({
            kind: 'enemyFired',
            enemyId: enemy.id,
            origin,
            direction,
          });
        }
      }
    }
  }

  private stepBoss(dtMs: number, dtSec: number, events: WorldEvent[]): void {
    const boss = this.boss;
    if (!boss) {
      return;
    }

    const isPhase2 = boss.hp <= boss.maxHp * 0.5;
    const moveSpeed = isPhase2 ? BOSS_PHASE2_MOVE_SPEED : BOSS_MOVE_SPEED;
    boss.fireIntervalMs = isPhase2 ? BOSS_PHASE2_FIRE_INTERVAL_MS : BOSS_BASE_FIRE_INTERVAL_MS;

    const waypoint = boss.waypoints[boss.waypointIndex];
    if (waypoint) {
      const toWp = sub(waypoint, boss.position);
      const wpDist = length(toWp);
      boss.waypointTimerMs -= dtMs;
      if (wpDist <= 28 || boss.waypointTimerMs <= 0) {
        boss.waypointIndex = (boss.waypointIndex + 1) % boss.waypoints.length;
        boss.waypointTimerMs = BOSS_WAYPOINT_TIMEOUT_MS;
      }
      const activeWaypoint = boss.waypoints[boss.waypointIndex] ?? waypoint;
      const moveDelta = sub(activeWaypoint, boss.position);
      const moveDist = length(moveDelta);
      if (moveDist > 1e-6) {
        const desiredVel = scale(moveDelta, moveSpeed / moveDist);
        const blend = clamp(4.5 * dtSec, 0, 1);
        boss.velocity = {
          x: boss.velocity.x + (desiredVel.x - boss.velocity.x) * blend,
          y: boss.velocity.y + (desiredVel.y - boss.velocity.y) * blend,
        };
      }
      boss.position = add(boss.position, scale(boss.velocity, dtSec));
    }

    const toRobot = sub(this.robotBody.position, boss.position);
    const dist = length(toRobot);
    if (dist > 1e-6) {
      boss.aimAngle = Math.atan2(toRobot.y, toRobot.x);
    }

    boss.fireCooldownMs -= dtMs;
    if (boss.fireCooldownMs <= 0) {
      const pattern = BOSS_ATTACK_PATTERNS[boss.attackIndex] ?? 'aimedVolley';
      const speedScale = this.devParams.projectileSpeedScale;
      const aimDir =
        dist > 1e-6
          ? scale(toRobot, 1 / dist)
          : { x: Math.cos(boss.aimAngle), y: Math.sin(boss.aimAngle) };
      const muzzleOrigin = add(boss.position, scale(aimDir, boss.radius + 8));

      switch (pattern) {
        case 'aimedVolley': {
          const offsets = [-0.22, 0, 0.22];
          for (const offset of offsets) {
            const angle = boss.aimAngle + offset;
            const dir = { x: Math.cos(angle), y: Math.sin(angle) };
            const origin = add(boss.position, scale(dir, boss.radius + 8));
            this.projectiles.push({
              id: createProjectileId(`ep-${this.nextProjectileSeq++}`),
              owner: 'enemy',
              position: origin,
              velocity: scale(dir, ENEMY_PROJECTILE_SPEED * 1.05 * speedScale),
              radius: 6,
              damage: 18,
              pushMultiplier: 0,
              chargeTier: 'none',
              remainingMs: ENEMY_PROJECTILE_LIFETIME_MS,
              hitIds: new Set<string>(),
            });
          }
          break;
        }
        case 'radialFlak': {
          const count = 8;
          for (let i = 0; i < count; i++) {
            const angle = boss.aimAngle + (i * Math.PI * 2) / count;
            const dir = { x: Math.cos(angle), y: Math.sin(angle) };
            const origin = add(boss.position, scale(dir, boss.radius + 8));
            this.projectiles.push({
              id: createProjectileId(`ep-${this.nextProjectileSeq++}`),
              owner: 'enemy',
              position: origin,
              velocity: scale(dir, ENEMY_PROJECTILE_SPEED * 0.9 * speedScale),
              radius: 6,
              damage: 16,
              pushMultiplier: 0,
              chargeTier: 'none',
              remainingMs: ENEMY_PROJECTILE_LIFETIME_MS,
              hitIds: new Set<string>(),
            });
          }
          break;
        }
        case 'heavyShell': {
          this.projectiles.push({
            id: createProjectileId(`ep-${this.nextProjectileSeq++}`),
            owner: 'enemy',
            position: muzzleOrigin,
            velocity: scale(aimDir, ENEMY_PROJECTILE_SPEED * 1.35 * speedScale),
            radius: 9,
            damage: 28,
            pushMultiplier: 0,
            chargeTier: 'none',
            remainingMs: ENEMY_PROJECTILE_LIFETIME_MS + 400,
            hitIds: new Set<string>(),
          });
          break;
        }
        default: {
          const _exhaustive: never = pattern;
          return _exhaustive;
        }
      }

      events.push({
        kind: 'enemyFired',
        enemyId: boss.id,
        origin: muzzleOrigin,
        direction: aimDir,
      });
      boss.attackIndex = (boss.attackIndex + 1) % BOSS_ATTACK_PATTERNS.length;
      boss.fireCooldownMs = boss.fireIntervalMs;
    }
  }

  private containRobotInArena(): void {
    const bounds = this.arenaBounds;
    if (!bounds) {
      return;
    }
    const margin = ROBOT_RADIUS + 8;
    const minX = bounds.minX + margin;
    const maxX = bounds.maxX - margin;
    const minY = bounds.minY + margin;
    const maxY = bounds.maxY - margin;

    let x = this.robotBody.position.x;
    let y = this.robotBody.position.y;
    let vx = this.robotBody.velocity.x;
    let vy = this.robotBody.velocity.y;
    let clamped = false;

    if (x < minX) {
      x = minX;
      vx = Math.abs(vx) * 0.55;
      clamped = true;
    } else if (x > maxX) {
      x = maxX;
      vx = -Math.abs(vx) * 0.55;
      clamped = true;
    }

    if (y < minY) {
      y = minY;
      vy = Math.abs(vy) * 0.55;
      clamped = true;
    } else if (y > maxY) {
      y = maxY;
      vy = -Math.abs(vy) * 0.55;
      clamped = true;
    }

    if (clamped) {
      Matter.Body.setPosition(this.robotBody, { x, y });
      Matter.Body.setVelocity(this.robotBody, { x: vx, y: vy });
    }
  }

  private stepProjectiles(dtMs: number, dtSec: number, events: WorldEvent[]): void {
    const stepEnds = this.projectiles.map((proj) =>
      add(proj.position, scale(proj.velocity, dtSec)),
    );
    const cancelled = new Set<ProjectileId>();

    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      const endP = stepEnds[i];
      if (!p || !endP || p.owner !== 'player' || cancelled.has(p.id)) {
        continue;
      }
      for (let j = 0; j < this.projectiles.length; j++) {
        const e = this.projectiles[j];
        const endE = stepEnds[j];
        if (!e || !endE || e.owner !== 'enemy' || cancelled.has(e.id)) {
          continue;
        }
        const hit = segmentSegmentHit(
          p.position,
          endP,
          e.position,
          endE,
          p.radius + e.radius + 2,
        );
        if (hit) {
          cancelled.add(e.id);
          events.push({
            kind: 'projectilesCancelled',
            position: hit.point,
          });
          if (p.chargeTier !== 'overload') {
            cancelled.add(p.id);
            break;
          }
        }
      }
    }

    const surviving: ProjectileEntity[] = [];

    for (let i = 0; i < this.projectiles.length; i++) {
      const proj = this.projectiles[i];
      const end = stepEnds[i];
      if (!proj || !end || cancelled.has(proj.id)) {
        continue;
      }

      const start = proj.position;
      proj.remainingMs -= dtMs;

      if (proj.owner === 'player') {
        if (proj.chargeTier === 'overload') {
          const stopHit = this.findEarliestSolidAnchorHit(start, end, proj.radius);
          const stopT = stopHit ? stopHit.t : Infinity;

          type PierceTarget =
            | {
                readonly kind: 'asteroid';
                readonly asteroid: AsteroidEntity;
                readonly point: Vec2;
                readonly t: number;
              }
            | {
                readonly kind: 'enemy';
                readonly enemy: EnemyEntity;
                readonly point: Vec2;
                readonly t: number;
              }
            | {
                readonly kind: 'boss';
                readonly boss: BossEntity;
                readonly point: Vec2;
                readonly t: number;
              };

          const piercedTargets: PierceTarget[] = [];

          for (const ast of this.asteroids.values()) {
            if (ast.kind !== 'breakable' && ast.kind !== 'heavyBreakable') {
              continue;
            }
            if (proj.hitIds.has(ast.id)) {
              continue;
            }
            const hit = segmentCircleHit(start, end, ast.body.position, ast.radius + proj.radius);
            if (hit && hit.t <= stopT) {
              piercedTargets.push({ kind: 'asteroid', asteroid: ast, point: hit.point, t: hit.t });
            }
          }

          for (const enemy of this.enemies.values()) {
            if (proj.hitIds.has(enemy.id)) {
              continue;
            }
            const hit = segmentCircleHit(start, end, enemy.position, enemy.radius + proj.radius);
            if (hit && hit.t <= stopT) {
              piercedTargets.push({ kind: 'enemy', enemy, point: hit.point, t: hit.t });
            }
          }

          if (this.boss && !proj.hitIds.has(this.boss.id)) {
            const hit = segmentCircleHit(
              start,
              end,
              this.boss.position,
              this.boss.radius + proj.radius,
            );
            if (hit && hit.t <= stopT) {
              piercedTargets.push({ kind: 'boss', boss: this.boss, point: hit.point, t: hit.t });
            }
          }

          piercedTargets.sort((a, b) => a.t - b.t);

          for (const target of piercedTargets) {
            if (target.kind === 'asteroid') {
              proj.hitIds.add(target.asteroid.id);
              this.applyPlayerProjectileToAsteroid(proj, target.asteroid, target.point, events);
            } else if (target.kind === 'enemy') {
              proj.hitIds.add(target.enemy.id);
              this.applyPlayerProjectileToEnemy(proj, target.enemy, target.point, events);
            } else {
              proj.hitIds.add(target.boss.id);
              this.applyPlayerProjectileToBoss(proj, target.boss, target.point, events);
            }
          }

          if (stopHit) {
            this.applyPlayerProjectileToAsteroid(proj, stopHit.asteroid, stopHit.point, events);
            continue;
          }
        } else {
          const asteroidHit = this.findEarliestAsteroidHit(start, end, proj.radius);
          const enemyHit = this.findEarliestEnemyHit(start, end, proj.radius);
          const bossHit = this.boss
            ? segmentCircleHit(start, end, this.boss.position, this.boss.radius + proj.radius)
            : null;

          const asteroidT = asteroidHit ? asteroidHit.t : Infinity;
          const enemyT = enemyHit ? enemyHit.t : Infinity;
          const bossT = bossHit ? bossHit.t : Infinity;

          if (bossHit && this.boss && bossT <= enemyT && bossT <= asteroidT) {
            this.applyPlayerProjectileToBoss(proj, this.boss, bossHit.point, events);
            continue;
          }

          if (enemyHit && enemyT < asteroidT) {
            this.applyPlayerProjectileToEnemy(proj, enemyHit.enemy, enemyHit.point, events);
            continue;
          }

          if (asteroidHit) {
            this.applyPlayerProjectileToAsteroid(
              proj,
              asteroidHit.asteroid,
              asteroidHit.point,
              events,
            );
            continue;
          }
        }
      } else {
        if (this.phase.kind === 'bossDying') {
          continue;
        }
        const asteroidHit = this.findEarliestAsteroidHit(start, end, proj.radius);
        const shieldHit =
          this.shieldStatus === 'active'
            ? segmentCircleHit(
                start,
                end,
                this.robotBody.position,
                SHIELD_RADIUS + proj.radius,
              )
            : null;
        const robotHit = segmentCircleHit(
          start,
          end,
          this.robotBody.position,
          ROBOT_RADIUS + proj.radius,
        );
        const chainHit = this.findEarliestHookChainHit(start, end, proj.radius + 3);

        if (
          shieldHit &&
          (!asteroidHit || shieldHit.t < asteroidHit.t) &&
          (!chainHit || shieldHit.t <= chainHit.t)
        ) {
          this.absorbWithShield(shieldHit.point, events);
          continue;
        }

        if (
          chainHit &&
          (!asteroidHit || chainHit.t < asteroidHit.t) &&
          (!robotHit || chainHit.t < robotHit.t)
        ) {
          if (this.shieldStatus === 'active') {
            this.absorbWithShield(chainHit.point, events);
            continue;
          }
          if (this.devParams.hookRepairTimeMs > 0) {
            const totalMs = Math.max(
              this.devParams.hookRepairTimeMs,
              this.devParams.hookRetractTimeMs * 2,
            );
            const shoulder = computeShoulderWorldPosition(
              this.robotBody.position,
              this.aimAngle,
              chainHit.hand,
            );
            const rawOffset = sub(chainHit.point, shoulder);
            let startOffset = rawOffset;
            if (length(rawOffset) < HOOK_SEVERED_MIN_STUB_LENGTH) {
              const fallbackVec = sub(chainHit.tip, shoulder);
              const dir =
                lengthSq(rawOffset) > 1e-6
                  ? normalize(rawOffset)
                  : lengthSq(fallbackVec) > 1e-6
                    ? normalize(fallbackVec)
                    : { x: Math.cos(this.aimAngle), y: Math.sin(this.aimAngle) };
              startOffset = scale(dir, HOOK_SEVERED_MIN_STUB_LENGTH);
            }
            this.hooks[chainHit.hand] = {
              kind: 'damaged',
              remainingMs: totalMs,
              totalMs,
              startOffset,
              position: add(shoulder, startOffset),
            };
          } else {
            this.hooks[chainHit.hand] = this.createRetractingHook(
              chainHit.hand,
              chainHit.tip,
            );
          }
          this.hookHoldSinceLaunch[chainHit.hand] = false;
          if (chainHit.wasAnchored) {
            this.relaxSiblingHookAfterRelease(chainHit.hand);
          }
          events.push({
            kind: 'hookSevered',
            hand: chainHit.hand,
            point: chainHit.point,
          });
          events.push({
            kind: 'hookReleased',
            hand: chainHit.hand,
            point: chainHit.tip,
          });
          continue;
        }

        if (robotHit && (!asteroidHit || robotHit.t < asteroidHit.t)) {
          this.robotHp = Math.max(0, this.robotHp - proj.damage);
          events.push({
            kind: 'robotDamaged',
            amount: proj.damage,
            remainingHp: this.robotHp,
            point: robotHit.point,
          });

          if (
            this.robotHp <= 0 &&
            this.phase.kind !== 'dead' &&
            this.phase.kind !== 'dying'
          ) {
            const reason: DeathReason = { kind: 'hullDestroyed' };
            this.hooks = {
              left: { kind: 'stowed' },
              right: { kind: 'stowed' },
            };
            this.hookHoldSinceLaunch = { left: false, right: false };
            this.walking = { kind: 'none' };
            this.shieldStatus = 'ready';
            this.cannonCharge = { kind: 'idle' };
            const pos: Vec2 = {
              x: this.robotBody.position.x,
              y: this.robotBody.position.y,
            };
            this.phase = {
              kind: 'dying',
              reason,
              elapsedMs: 0,
              durationMs: ROBOT_DEATH_EXPLOSION_MS,
              position: pos,
            };
            events.push({
              kind: 'robotDied',
              reason,
              position: pos,
            });
          }
          continue;
        }

        if (asteroidHit) {
          events.push({
            kind: 'asteroidHit',
            asteroidId: asteroidHit.asteroid.id,
            point: asteroidHit.point,
            remainingHp: asteroidHit.asteroid.hp,
          });
          continue;
        }
      }

      if (proj.remainingMs > 0) {
        proj.position = end;
        surviving.push(proj);
      }
    }

    this.projectiles =
      this.phase.kind === 'bossDying'
        ? surviving.filter((p) => p.owner !== 'enemy')
        : surviving;
  }

  private absorbWithShield(point: Vec2, events: WorldEvent[]): void {
    this.shieldEnergy = Math.max(0, this.shieldEnergy - SHIELD_BLOCK_ENERGY_COST);
    this.shieldRechargeDelayMs = SHIELD_RECHARGE_DELAY_MS;
    events.push({
      kind: 'shieldBlocked',
      point,
      remainingEnergy: this.shieldEnergy,
    });
    if (this.shieldEnergy <= 0) {
      this.shieldEnergy = 0;
      this.shieldStatus = 'depleted';
      events.push({
        kind: 'shieldBroken',
        position: { x: this.robotBody.position.x, y: this.robotBody.position.y },
      });
    }
  }

  private damageEnemy(
    enemy: EnemyEntity,
    damage: number,
    hitPoint: Vec2,
    isOverload: boolean,
    events: WorldEvent[],
  ): void {
    const spec = ENEMY_TIER_SPECS[enemy.tier];
    if (spec.overloadOnly && !isOverload) {
      events.push({
        kind: 'enemyHit',
        enemyId: enemy.id,
        point: hitPoint,
        remainingHp: enemy.hp,
        deflected: true,
      });
      return;
    }

    enemy.hp -= damage;
    const remainingHp = Math.max(0, enemy.hp);
    events.push({
      kind: 'enemyHit',
      enemyId: enemy.id,
      point: hitPoint,
      remainingHp,
    });

    if (enemy.hp <= 0) {
      this.enemies.delete(enemy.id);
      const basePoints = spec.score;
      const overloadKill = isOverload;
      const overloadBonusAwarded = overloadKill
        ? Math.round(basePoints * SCORE_OVERLOAD_KILL_BONUS_RATIO)
        : 0;
      const scoreAwarded = basePoints + overloadBonusAwarded;

      this.enemiesDestroyed += 1;
      if (overloadKill) {
        this.overloadKills += 1;
      }
      this.enemyPoints += basePoints;
      this.overloadBonusPoints += overloadBonusAwarded;
      this.score += scoreAwarded;

      events.push({
        kind: 'enemyDestroyed',
        enemyId: enemy.id,
        tier: enemy.tier,
        archetype: enemy.archetype,
        position: enemy.position,
        radius: enemy.radius,
        scoreAwarded,
        overloadKill,
        overloadBonusAwarded,
      });
    }
  }

  private damageBoss(
    boss: BossEntity,
    damage: number,
    hitPoint: Vec2,
    isOverload: boolean,
    events: WorldEvent[],
  ): void {
    boss.hp -= damage;
    const remainingHp = Math.max(0, boss.hp);
    events.push({
      kind: 'bossHit',
      point: hitPoint,
      remainingHp,
      maxHp: boss.maxHp,
    });

    if (boss.hp <= 0) {
      this.boss = null;
      this.bossDefeated = true;
      const basePoints = SCORE_BOSS;
      const overloadKill = isOverload;
      const overloadBonusAwarded = overloadKill
        ? Math.round(basePoints * SCORE_OVERLOAD_KILL_BONUS_RATIO)
        : 0;
      const scoreAwarded = basePoints + overloadBonusAwarded;

      this.enemiesDestroyed += 1;
      if (overloadKill) {
        this.overloadKills += 1;
      }
      this.enemyPoints += basePoints;
      this.overloadBonusPoints += overloadBonusAwarded;
      this.score += scoreAwarded;

      events.push({
        kind: 'bossDestroyed',
        designation: boss.designation,
        position: boss.position,
        radius: boss.radius,
        scoreAwarded,
        overloadKill,
        overloadBonusAwarded,
      });

      this.projectiles = this.projectiles.filter((p) => p.owner !== 'enemy');
      this.phase = {
        kind: 'bossDying',
        elapsedMs: 0,
        durationMs: BOSS_DEATH_EXPLOSION_MS,
        position: { x: boss.position.x, y: boss.position.y },
        radius: boss.radius,
        designation: boss.designation,
        callsign: boss.callsign,
      };
    }
  }

  private triggerOverloadExplosion(
    center: Vec2,
    excludeId: string | null,
    events: WorldEvent[],
  ): void {
    const radius = OVERLOAD_EXPLOSION_BASE_RADIUS * this.devParams.overloadExplosionRatio;
    events.push({
      kind: 'overloadExplosion',
      position: center,
      radius,
    });

    const enemySnapshot = [...this.enemies.values()];
    for (const enemy of enemySnapshot) {
      if (enemy.id === excludeId || !this.enemies.has(enemy.id)) {
        continue;
      }
      if (distance(center, enemy.position) <= radius + enemy.radius) {
        this.damageEnemy(enemy, CANNON_OVERLOAD_DAMAGE, enemy.position, true, events);
      }
    }

    if (
      this.boss &&
      this.boss.id !== excludeId &&
      distance(center, this.boss.position) <= radius + this.boss.radius
    ) {
      this.damageBoss(this.boss, CANNON_OVERLOAD_DAMAGE, this.boss.position, true, events);
    }

    const asteroidSnapshot = [...this.asteroids.values()];
    for (const ast of asteroidSnapshot) {
      if (ast.id === excludeId || !this.asteroids.has(ast.id)) {
        continue;
      }
      if (distance(center, ast.body.position) > radius + ast.radius) {
        continue;
      }
      if (ast.kind === 'breakable' || ast.kind === 'heavyBreakable') {
        ast.hp -= CANNON_OVERLOAD_DAMAGE;
        const remainingHp = Math.max(0, ast.hp);
        events.push({
          kind: 'asteroidHit',
          asteroidId: ast.id,
          point: { x: ast.body.position.x, y: ast.body.position.y },
          remainingHp,
        });
        if (ast.hp <= 0) {
          this.shatterAsteroid(ast, events);
        }
      } else if (ast.kind === 'habited' && !ast.disturbed) {
        this.disturbHabitedAsteroid(ast, events);
      }
    }
  }

  private applyPlayerProjectileToEnemy(
    proj: ProjectileEntity,
    enemy: EnemyEntity,
    hitPoint: Vec2,
    events: WorldEvent[],
  ): void {
    const isOverload = proj.chargeTier === 'overload';
    this.damageEnemy(enemy, proj.damage, hitPoint, isOverload, events);
    if (isOverload) {
      this.triggerOverloadExplosion(hitPoint, enemy.id, events);
    }
  }

  private applyPlayerProjectileToBoss(
    proj: ProjectileEntity,
    boss: BossEntity,
    hitPoint: Vec2,
    events: WorldEvent[],
  ): void {
    const isOverload = proj.chargeTier === 'overload';
    this.damageBoss(boss, proj.damage, hitPoint, isOverload, events);
    if (isOverload) {
      this.triggerOverloadExplosion(hitPoint, boss.id, events);
    }
  }

  private applyPlayerProjectileToAsteroid(
    proj: ProjectileEntity,
    ast: AsteroidEntity,
    hitPoint: Vec2,
    events: WorldEvent[],
  ): void {
    const dir = normalize(proj.velocity);
    const isOverload = proj.chargeTier === 'overload';
    switch (ast.kind) {
      case 'breakable': {
        const massScale = clamp(
          (BREAKABLE_REFERENCE_RADIUS / ast.radius) ** 2,
          0.4,
          2.0,
        );
        const pushMatter =
          BREAKABLE_HIT_PUSH_SPEED * massScale * proj.pushMultiplier * FIXED_DT_SEC;
        Matter.Body.setVelocity(ast.body, {
          x: ast.body.velocity.x + dir.x * pushMatter,
          y: ast.body.velocity.y + dir.y * pushMatter,
        });

        ast.hp -= proj.damage;
        const remainingHp = Math.max(0, ast.hp);
        events.push({
          kind: 'asteroidHit',
          asteroidId: ast.id,
          point: hitPoint,
          remainingHp,
        });

        if (ast.hp <= 0) {
          this.shatterAsteroid(ast, events);
        }
        if (isOverload) {
          this.triggerOverloadExplosion(hitPoint, ast.id, events);
        }
        return;
      }
      case 'heavyBreakable': {
        const massScale = clamp(
          (BREAKABLE_REFERENCE_RADIUS / ast.radius) ** 2,
          0.3,
          1.5,
        );
        if (!isOverload) {
          const pushMatter =
            BREAKABLE_HIT_PUSH_SPEED * massScale * proj.pushMultiplier * 0.25 * FIXED_DT_SEC;
          Matter.Body.setVelocity(ast.body, {
            x: ast.body.velocity.x + dir.x * pushMatter,
            y: ast.body.velocity.y + dir.y * pushMatter,
          });
          events.push({
            kind: 'asteroidHit',
            asteroidId: ast.id,
            point: hitPoint,
            remainingHp: ast.hp,
            deflected: true,
          });
          return;
        }

        const pushMatter =
          BREAKABLE_HIT_PUSH_SPEED * massScale * proj.pushMultiplier * FIXED_DT_SEC;
        Matter.Body.setVelocity(ast.body, {
          x: ast.body.velocity.x + dir.x * pushMatter,
          y: ast.body.velocity.y + dir.y * pushMatter,
        });

        ast.hp -= proj.damage;
        const remainingHp = Math.max(0, ast.hp);
        events.push({
          kind: 'asteroidHit',
          asteroidId: ast.id,
          point: hitPoint,
          remainingHp,
        });

        if (ast.hp <= 0) {
          this.shatterAsteroid(ast, events);
        }
        this.triggerOverloadExplosion(hitPoint, ast.id, events);
        return;
      }
      case 'anchor': {
        const nudgeSpeed = ANCHOR_HIT_NUDGE_SPEED * proj.pushMultiplier;
        ast.nudgeVelocity = add(ast.nudgeVelocity, scale(dir, nudgeSpeed));
        events.push({
          kind: 'asteroidHit',
          asteroidId: ast.id,
          point: hitPoint,
          remainingHp: ast.hp,
        });
        if (isOverload) {
          this.triggerOverloadExplosion(hitPoint, ast.id, events);
        }
        return;
      }
      case 'habited': {
        const nudgeSpeed = ANCHOR_HIT_NUDGE_SPEED * proj.pushMultiplier;
        ast.nudgeVelocity = add(ast.nudgeVelocity, scale(dir, nudgeSpeed));
        events.push({
          kind: 'asteroidHit',
          asteroidId: ast.id,
          point: hitPoint,
          remainingHp: ast.hp,
        });
        if (!ast.disturbed) {
          this.disturbHabitedAsteroid(ast, events);
        }
        if (isOverload) {
          this.triggerOverloadExplosion(hitPoint, ast.id, events);
        }
        return;
      }
      default: {
        const _exhaustive: never = ast.kind;
        return _exhaustive;
      }
    }
  }

  private shatterAsteroid(ast: AsteroidEntity, events: WorldEvent[]): void {
    Matter.Composite.remove(this.engine.world, ast.body);
    this.asteroids.delete(ast.id);

    const asteroidKind: 'breakable' | 'heavyBreakable' =
      ast.kind === 'heavyBreakable' ? 'heavyBreakable' : 'breakable';
    const scoreAwarded =
      asteroidKind === 'heavyBreakable' ? SCORE_HEAVY_BREAKABLE : SCORE_BREAKABLE;
    const healAmount =
      asteroidKind === 'heavyBreakable' ? HEAL_HEAVY_BREAKABLE : HEAL_BREAKABLE;

    if (asteroidKind === 'heavyBreakable') {
      this.heavyBreakablesDestroyed += 1;
    } else {
      this.breakablesDestroyed += 1;
    }
    this.asteroidPoints += scoreAwarded;
    this.score += scoreAwarded;
    const prevHp = this.robotHp;
    this.robotHp = Math.min(ROBOT_MAX_HP, this.robotHp + healAmount);
    const actualHeal = this.robotHp - prevHp;

    events.push({
      kind: 'asteroidShattered',
      asteroidId: ast.id,
      asteroidKind,
      position: { x: ast.body.position.x, y: ast.body.position.y },
      radius: ast.radius,
      scoreAwarded,
      healAwarded: actualHeal,
    });

    if (actualHeal > 0) {
      events.push({
        kind: 'robotHealed',
        amount: actualHeal,
        hp: this.robotHp,
        position: { x: this.robotBody.position.x, y: this.robotBody.position.y },
      });
    }

    if (this.walking.kind === 'walking' && this.walking.asteroidId === ast.id) {
      this.exitWalkingMode(events, false);
    }

    for (const hand of HANDS) {
      const hook = this.hooks[hand];
      if (hook.kind === 'anchored' && hook.asteroidId === ast.id) {
        this.hooks[hand] = this.createRetractingHook(hand, hook.worldAnchor);
        this.hookHoldSinceLaunch[hand] = false;
        this.relaxSiblingHookAfterRelease(hand);
        events.push({
          kind: 'hookReleased',
          hand,
          point: hook.worldAnchor,
        });
      }
    }
  }

  private relaxSiblingHookAfterRelease(releasedHand: HookHand): void {
    const siblingHand: HookHand = releasedHand === 'left' ? 'right' : 'left';
    const siblingHook = this.hooks[siblingHand];
    if (siblingHook.kind !== 'anchored' || siblingHook.reeling) {
      return;
    }

    const siblingAst = this.asteroids.get(siblingHook.asteroidId);
    const siblingWorldAnchor = siblingAst
      ? computeWorldAnchor(
          siblingAst.body.position,
          siblingAst.body.angle,
          siblingHook.localOffset,
        )
      : siblingHook.worldAnchor;
    const siblingDist = distance(this.robotBody.position, siblingWorldAnchor);

    if (siblingDist > siblingHook.chainLength) {
      this.hooks[siblingHand] = {
        ...siblingHook,
        worldAnchor: siblingWorldAnchor,
        chainLength: clamp(
          siblingDist,
          HOOK_MIN_CHAIN_LENGTH,
          this.devParams.hookMaxChainLength,
        ),
        taut: false,
      };
    }
  }

  private disturbHabitedAsteroid(ast: AsteroidEntity, events: WorldEvent[]): void {
    ast.disturbed = true;
    const astPos: Vec2 = { x: ast.body.position.x, y: ast.body.position.y };
    const toRobot = sub(this.robotBody.position, astPos);
    const dir = lengthSq(toRobot) > 1e-6 ? normalize(toRobot) : { x: -1, y: 0 };
    const baseAngle = Math.atan2(dir.y, dir.x);
    const crawlerRadius = 18;
    const orbitDist = ast.radius + crawlerRadius;
    const angularSpeed = CRAWLER_WALK_LINEAR_SPEED / orbitDist;

    const enemyId1 = createEnemyId(`${ast.id}-defender-1`);
    const enemyId2 = createEnemyId(`${ast.id}-defender-2`);
    const defenderSpecs = [
      {
        id: enemyId1,
        angleOffset: 0.55,
        walkDirection: 1 as const,
        fireCooldownMs: Math.min(800, ast.defenderFireIntervalMs * 0.4),
      },
      {
        id: enemyId2,
        angleOffset: -0.55,
        walkDirection: -1 as const,
        fireCooldownMs: Math.min(1150, ast.defenderFireIntervalMs * 0.65),
      },
    ] as const;

    for (const spec of defenderSpecs) {
      const surfaceAngle = baseAngle + spec.angleOffset;
      const spawnPos: Vec2 = {
        x: astPos.x + Math.cos(surfaceAngle) * orbitDist,
        y: astPos.y + Math.sin(surfaceAngle) * orbitDist,
      };
      const toRobotFromSpawn = sub(this.robotBody.position, spawnPos);
      const aimAngle =
        lengthSq(toRobotFromSpawn) > 1e-6
          ? Math.atan2(toRobotFromSpawn.y, toRobotFromSpawn.x)
          : baseAngle;

      this.enemies.set(spec.id, {
        id: spec.id,
        archetype: 'crawler',
        tier: 'small',
        motion: {
          kind: 'asteroidWalk',
          asteroidId: ast.id,
          surfaceAngle,
          walkDirection: spec.walkDirection,
          angularSpeed,
        },
        position: spawnPos,
        radius: crawlerRadius,
        maxHp: ast.defenderHp,
        hp: ast.defenderHp,
        fireIntervalMs: ast.defenderFireIntervalMs,
        fireCooldownMs: spec.fireCooldownMs,
        aimAngle,
        phaseOffset: this.enemies.size * 1.7,
        disabledMs: 0,
        disabledDurationMs: 0,
      });
    }

    events.push({
      kind: 'asteroidDisturbed',
      asteroidId: ast.id,
      enemyIds: [enemyId1, enemyId2],
      position: astPos,
    });
  }

  private findEarliestSolidAnchorHit(
    start: Vec2,
    end: Vec2,
    extraRadius: number,
  ): { readonly asteroid: AsteroidEntity; readonly point: Vec2; readonly t: number } | null {
    let best: { readonly asteroid: AsteroidEntity; readonly point: Vec2; readonly t: number } | null =
      null;

    for (const ast of this.asteroids.values()) {
      if (ast.kind !== 'anchor' && ast.kind !== 'habited') {
        continue;
      }
      const hit = segmentCircleHit(start, end, ast.body.position, ast.radius + extraRadius);
      if (hit && (!best || hit.t < best.t)) {
        best = { asteroid: ast, point: hit.point, t: hit.t };
      }
    }

    return best;
  }

  private findEarliestHookChainHit(
    start: Vec2,
    end: Vec2,
    tolerance: number,
  ): {
    readonly hand: HookHand;
    readonly tip: Vec2;
    readonly wasAnchored: boolean;
    readonly point: Vec2;
    readonly t: number;
  } | null {
    let best: {
      readonly hand: HookHand;
      readonly tip: Vec2;
      readonly wasAnchored: boolean;
      readonly point: Vec2;
      readonly t: number;
    } | null = null;

    for (const hand of HANDS) {
      const hook = this.hooks[hand];
      if (hook.kind !== 'anchored' && hook.kind !== 'flying') {
        continue;
      }
      const shoulder = computeShoulderWorldPosition(
        this.robotBody.position,
        this.aimAngle,
        hand,
      );
      const tip = hook.kind === 'anchored' ? hook.worldAnchor : hook.position;
      const hit = segmentSegmentHit(start, end, shoulder, tip, tolerance);
      if (hit && (!best || hit.t < best.t)) {
        best = {
          hand,
          tip,
          wasAnchored: hook.kind === 'anchored',
          point: hit.point,
          t: hit.t,
        };
      }
    }

    return best;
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

  private findEarliestEnemyHit(
    start: Vec2,
    end: Vec2,
    extraRadius: number,
  ): { readonly enemy: EnemyEntity; readonly point: Vec2; readonly t: number } | null {
    let best: { readonly enemy: EnemyEntity; readonly point: Vec2; readonly t: number } | null =
      null;

    for (const enemy of this.enemies.values()) {
      const hit = segmentCircleHit(start, end, enemy.position, enemy.radius + extraRadius);
      if (hit && (!best || hit.t < best.t)) {
        best = { enemy, point: hit.point, t: hit.t };
      }
    }

    return best;
  }

  private stepDying(dtMs: number): void {
    if (this.phase.kind !== 'dying') {
      return;
    }

    const dtSec = dtMs / 1000;
    const nextElapsed = this.phase.elapsedMs + dtMs;
    const damp = Math.exp(-3.5 * dtSec);
    Matter.Body.setVelocity(this.robotBody, {
      x: this.robotBody.velocity.x * damp,
      y: this.robotBody.velocity.y * damp,
    });
    Matter.Engine.update(this.engine, dtMs);

    if (nextElapsed >= this.phase.durationMs) {
      this.phase = { kind: 'dead', reason: this.phase.reason };
    } else {
      this.phase = {
        ...this.phase,
        elapsedMs: nextElapsed,
        position: { x: this.robotBody.position.x, y: this.robotBody.position.y },
      };
    }
  }

  private stepBossDying(dtMs: number, events: WorldEvent[]): void {
    if (this.phase.kind !== 'bossDying') {
      return;
    }

    const dtSec = dtMs / 1000;
    const prevElapsed = this.phase.elapsedMs;
    const nextElapsed = prevElapsed + dtMs;

    if (prevElapsed < BOSS_DEATH_CLIMAX_MS && nextElapsed >= BOSS_DEATH_CLIMAX_MS) {
      events.push({
        kind: 'bossFinalDetonation',
        position: this.phase.position,
        radius: this.phase.radius,
      });
    }

    const damp = Math.exp(-3.0 * dtSec);
    Matter.Body.setVelocity(this.robotBody, {
      x: this.robotBody.velocity.x * damp,
      y: this.robotBody.velocity.y * damp,
    });
    Matter.Engine.update(this.engine, dtMs);

    if (nextElapsed >= this.phase.durationMs) {
      this.startPropulsion(events);
    } else {
      this.phase = {
        ...this.phase,
        elapsedMs: nextElapsed,
      };
    }
  }

  private stepPropelling(dtMs: number, events: WorldEvent[]): void {
    if (this.phase.kind !== 'propelling') {
      return;
    }

    const dtSec = dtMs / 1000;
    const prevElapsed = this.phase.elapsedMs;
    const propellingElapsed = prevElapsed + dtMs;

    const maxRotateStep = PROPULSION_ROTATE_SPEED * dtSec;
    const angleDiff = shortestAngleDiff(this.aimAngle, Math.PI);
    this.aimAngle += clamp(angleDiff, -maxRotateStep, maxRotateStep);

    if (prevElapsed < PROPULSION_CONVERT_MS && propellingElapsed >= PROPULSION_CONVERT_MS) {
      events.push({
        kind: 'propulsionIgnited',
        stageIndex: this.stageIndex,
        position: { x: this.robotBody.position.x, y: this.robotBody.position.y },
      });
    }

    let stage: PropulsionStage;
    let cannonMorph: number;
    let thrustRatio: number;

    if (propellingElapsed < PROPULSION_CONVERT_MS) {
      stage = 'converting';
      const raw = clamp(propellingElapsed / PROPULSION_CONVERT_MS, 0, 1);
      cannonMorph = raw * raw * (3 - 2 * raw);
      thrustRatio = 0;

      Matter.Engine.update(this.engine, dtMs);

      const targetX = this.stage.finishLineX;
      const targetY = VIEWPORT_HEIGHT * 0.5;
      const alpha = 1 - Math.exp(-6.5 * dtSec);
      const pos = this.robotBody.position;
      Matter.Body.setPosition(this.robotBody, {
        x: pos.x + (targetX - pos.x) * alpha,
        y: pos.y + (targetY - pos.y) * alpha,
      });
      Matter.Body.setVelocity(this.robotBody, { x: 0, y: 0 });

      const targetCamX = Math.max(0, this.stage.finishLineX - VIEWPORT_WIDTH * 0.5);
      const camAlpha = 1 - Math.exp(-6 * dtSec);
      this.cameraX += (targetCamX - this.cameraX) * camAlpha;
      this.cameraY += (0 - this.cameraY) * camAlpha;
    } else {
      let nextVx: number;
      const nextVy = this.robotBody.velocity.y * Math.exp(-4.5 * dtSec);

      if (propellingElapsed < PROPULSION_CONVERT_MS + PROPULSION_IGNITE_MS) {
        stage = 'igniting';
        cannonMorph = 1;
        thrustRatio = clamp(
          (propellingElapsed - PROPULSION_CONVERT_MS) / PROPULSION_IGNITE_MS,
          0,
          1,
        );
        nextVx =
          this.robotBody.velocity.x +
          PROPULSION_THRUST_ACCEL * (0.25 + 0.75 * thrustRatio) * dtSec * FIXED_DT_SEC;
      } else {
        stage = 'cruising';
        cannonMorph = 1;
        thrustRatio = 1;
        nextVx =
          this.robotBody.velocity.x + PROPULSION_THRUST_ACCEL * dtSec * FIXED_DT_SEC;
      }

      Matter.Body.setVelocity(this.robotBody, { x: nextVx, y: nextVy });
      Matter.Engine.update(this.engine, dtMs);

      const targetCameraX = Math.max(
        this.cameraX,
        this.robotBody.position.x - VIEWPORT_WIDTH * 0.48,
      );
      this.cameraX += (targetCameraX - this.cameraX) * clamp(6 * dtSec, 0, 1);
      this.cameraY += (0 - this.cameraY) * clamp(6 * dtSec, 0, 1);
    }

    if (propellingElapsed >= this.phase.durationMs) {
      this.phase = { kind: 'cleared' };
      const finalBreakdown = this.getScoreBreakdown();
      this.score = finalBreakdown.totalScore;
      events.push({
        kind: 'stageCleared',
        stageIndex: this.stageIndex,
        position: { x: this.robotBody.position.x, y: this.robotBody.position.y },
      });
    } else {
      this.phase = {
        kind: 'propelling',
        elapsedMs: propellingElapsed,
        durationMs: this.phase.durationMs,
        stage,
        cannonMorph,
        thrustRatio,
      };
    }
  }

  private startPropulsion(events: WorldEvent[]): void {
    this.hooks = {
      left: { kind: 'stowed' },
      right: { kind: 'stowed' },
    };
    this.hookHoldSinceLaunch = { left: false, right: false };
    this.walking = { kind: 'none' };
    this.cannonCharge = { kind: 'idle' };
    this.shieldStatus = 'ready';
    this.signalStrength = 1;
    this.signalDrainingBoundary = null;
    this.phase = {
      kind: 'propelling',
      elapsedMs: 0,
      durationMs: PROPULSION_DURATION_MS,
      stage: 'converting',
      cannonMorph: 0,
      thrustRatio: 0,
    };
    events.push({
      kind: 'propulsionStarted',
      stageIndex: this.stageIndex,
      position: { x: this.robotBody.position.x, y: this.robotBody.position.y },
    });
  }

  private enterBossEncounter(bossCfg: BossConfig, events: WorldEvent[]): void {
    this.bossCheckpointReached = true;
    this.arenaBounds = bossCfg.arenaBounds;
    for (const astCfg of bossCfg.arenaAsteroids) {
      if (!this.asteroids.has(astCfg.id)) {
        this.spawnAsteroid(astCfg);
      }
    }

    const b = bossCfg.arenaBounds;
    const width = b.maxX - b.minX;
    const height = b.maxY - b.minY;
    const waypoints: readonly Vec2[] = [
      { x: bossCfg.spawnPosition.x, y: bossCfg.spawnPosition.y },
      { x: b.minX + width * 0.78, y: b.minY + height * 0.22 },
      { x: b.minX + width * 0.56, y: b.minY + height * 0.28 },
      { x: b.minX + width * 0.78, y: b.minY + height * 0.78 },
      { x: b.minX + width * 0.56, y: b.minY + height * 0.72 },
    ];

    this.boss = {
      id: bossCfg.id,
      designation: bossCfg.designation,
      callsign: bossCfg.callsign,
      radius: bossCfg.radius,
      maxHp: bossCfg.hp,
      hp: bossCfg.hp,
      position: { x: bossCfg.spawnPosition.x, y: bossCfg.spawnPosition.y },
      velocity: { x: 0, y: 0 },
      aimAngle: Math.PI,
      fireCooldownMs: BOSS_BASE_FIRE_INTERVAL_MS * 0.6,
      fireIntervalMs: BOSS_BASE_FIRE_INTERVAL_MS,
      attackIndex: 0,
      waypointIndex: 1,
      waypointTimerMs: BOSS_WAYPOINT_TIMEOUT_MS,
      waypoints,
    };

    this.projectiles = this.projectiles.filter((p) => p.owner !== 'enemy');
    this.signalStrength = 1;
    this.signalDrainingBoundary = null;
    this.phase = {
      kind: 'bossIntro',
      designation: bossCfg.designation,
      callsign: bossCfg.callsign,
      title: bossCfg.title,
      storyLines: bossCfg.storyLines,
    };
    events.push({
      kind: 'bossEncountered',
      designation: bossCfg.designation,
      callsign: bossCfg.callsign,
      position: { x: bossCfg.spawnPosition.x, y: bossCfg.spawnPosition.y },
    });
  }

  private checkStageClear(events: WorldEvent[]): boolean {
    if (this.robotBody.position.x + ROBOT_RADIUS >= this.stage.finishLineX) {
      if (this.stage.boss && !this.bossDefeated && this.phase.kind === 'playing') {
        this.enterBossEncounter(this.stage.boss, events);
        return true;
      }
      this.startPropulsion(events);
      return true;
    }
    return false;
  }

  private getPhase(): RunPhase {
    return this.phase;
  }

  private getEffectiveScrollSpeed(): number {
    return this.stage.scrollSpeed * this.devParams.scrollSpeedScale;
  }

  private checkOutOfBounds(dtMs: number, dtSec: number, events: WorldEvent[]): void {
    const pos = this.robotBody.position;
    let boundary: DeathBoundary | null = null;

    if (pos.x < this.cameraX) {
      boundary = 'left';
    } else if (pos.x > this.cameraX + VIEWPORT_WIDTH) {
      boundary = 'right';
    } else if (pos.y < 0) {
      boundary = 'top';
    } else if (pos.y > VIEWPORT_HEIGHT) {
      boundary = 'bottom';
    }

    if (boundary !== null) {
      this.signalDrainingBoundary = boundary;
      const graceDurationMs = boundary === 'left' ? SIGNAL_GRACE_LEFT_MS : SIGNAL_GRACE_OTHER_MS;
      this.signalStrength = Math.max(0, this.signalStrength - dtMs / graceDurationMs);

      if (this.signalStrength <= 0) {
        const reason: DeathReason = { kind: 'signalLost', boundary };
        this.phase = { kind: 'dead', reason };
        events.push({
          kind: 'robotDied',
          reason,
          position: { x: pos.x, y: pos.y },
        });
      }
      return;
    }

    this.signalDrainingBoundary = null;
    this.signalStrength = Math.min(1, this.signalStrength + SIGNAL_RECOVER_RATE * dtSec);
  }
}
