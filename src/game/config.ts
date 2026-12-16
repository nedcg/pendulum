import type { DevParams, EnemyTier } from './types';

export const VIEWPORT_WIDTH = 1280;
export const VIEWPORT_HEIGHT = 720;

export const CAMERA_FOLLOW_LEAD_RATIO = 0.58;
export const CAMERA_FOLLOW_LERP_RATE = 8;

export const FIXED_DT_MS = 1000 / 60;
export const FIXED_DT_SEC = 1 / 60;
export const MAX_ACCUMULATOR_MS = 100;

export const ROBOT_RADIUS = 20;
export const ROBOT_MAX_HP = 100;
export const ROBOT_AIR_FRICTION = 0.004;
export const ROBOT_RESTITUTION = 0.45;
export const ROBOT_DENSITY = 0.002;
export const MAX_ROBOT_SPEED = 620;
export const SHOULDER_OFFSET = 14;
export const BRAKE_COOLDOWN_MS = 2200;
export const WALK_DETACH_IMPULSE = 220;
export const ROBOT_WALK_LINEAR_SPEED = 145;
export const WALK_ENGAGE_DISTANCE_EPS = 12;

export const SCORE_BREAKABLE = 100;
export const SCORE_HEAVY_BREAKABLE = 350;
export const SCORE_ENEMY = 200;
export const SCORE_BOSS = 1500;
export const SCORE_OVERLOAD_KILL_BONUS_RATIO = 0.5;
export const SCORE_TIME_BONUS_MAX = 2000;
export const SCORE_PAR_SPEED_MULTIPLIER = 2.5;

export const BOSS_MOVE_SPEED = 155;
export const BOSS_PHASE2_MOVE_SPEED = 215;
export const BOSS_BASE_FIRE_INTERVAL_MS = 2100;
export const BOSS_PHASE2_FIRE_INTERVAL_MS = 1450;
export const BOSS_ARENA_CAMERA_LERP_RATE = 7;
export const BOSS_DEATH_EXPLOSION_MS = 1800;
export const BOSS_DEATH_CLIMAX_MS = 1150;
export const ROBOT_DEATH_EXPLOSION_MS = 1100;

export interface EnemyTierSpec {
  readonly radius: number;
  readonly hp: number;
  readonly fireIntervalMs: number;
  readonly score: number;
  readonly projectileDamage: number;
  readonly projectileRadius: number;
  readonly overloadOnly: boolean;
}

export const ENEMY_TIER_SPECS: Record<EnemyTier, EnemyTierSpec> = {
  small: {
    radius: 18,
    hp: 2,
    fireIntervalMs: 2400,
    score: 200,
    projectileDamage: 18,
    projectileRadius: 5.5,
    overloadOnly: false,
  },
  medium: {
    radius: 25,
    hp: 5,
    fireIntervalMs: 2000,
    score: 400,
    projectileDamage: 22,
    projectileRadius: 6.5,
    overloadOnly: false,
  },
  big: {
    radius: 34,
    hp: 8,
    fireIntervalMs: 1850,
    score: 700,
    projectileDamage: 28,
    projectileRadius: 8,
    overloadOnly: true,
  },
};

export const SHIELD_MAX_ENERGY = 100;
export const SHIELD_DRAIN_PER_SEC = 45;
export const SHIELD_RECHARGE_PER_SEC = 28;
export const SHIELD_RECHARGE_DELAY_MS = 650;
export const SHIELD_MIN_ACTIVATE_ENERGY = 20;
export const SHIELD_BLOCK_ENERGY_COST = 28;
export const SHIELD_RADIUS = ROBOT_RADIUS + 14;

export const HEAL_BREAKABLE = 12;
export const HEAL_HEAVY_BREAKABLE = 25;

export const ENEMY_PROJECTILE_SPEED = 420;
export const ENEMY_PROJECTILE_RADIUS = 5.5;
export const ENEMY_PROJECTILE_LIFETIME_MS = 2600;
export const ENEMY_PROJECTILE_DAMAGE = 18;
export const ENEMY_DETECT_RANGE = 680;
export const ENEMY_BOB_AMPLITUDE = 18;
export const ENEMY_BOB_SPEED = 1.6;
export const CRAWLER_WALK_LINEAR_SPEED = 78;

export const HOOK_LAUNCH_SPEED = 1550;
export const HOOK_RETRACT_SPEED = 1000;
export const HOOK_SEVERED_MIN_STUB_LENGTH = 48;
export const HOOK_MIN_CHAIN_LENGTH = 44;
export const HOOK_MAX_CHAIN_LENGTH = 560;
export const HOOK_SOLVER_ITERATIONS = 6;
export const HOOK_BAUMGARTE = 0.28;
export const HOOK_RETRACT_SNAP_DISTANCE = 22;
export const HOOK_REEL_SPEED = 140;
export const HOOK_REEL_PULL_ACCEL = 420;
export const DUAL_HOOK_EQUALIZE_SPEED = 160;
export const DUAL_HOOK_CENTER_ACCEL = 220;

export const CANNON_RECOIL_SPEED = 260;
export const CANNON_COOLDOWN_MS = 260;
export const CANNON_MUZZLE_OFFSET = ROBOT_RADIUS + 8;
export const CANNON_FULL_CHARGE_MS = 650;
export const CANNON_OVERLOAD_MS = 1250;
export const CANNON_CHARGED_MAX_DAMAGE = 3;
export const CANNON_OVERLOAD_DAMAGE = 8;
export const CANNON_CHARGED_RECOIL_MULTIPLIER = 1.85;
export const CANNON_OVERLOAD_RECOIL_MULTIPLIER = 2.35;
export const CANNON_CHARGED_PUSH_MULTIPLIER = 1.6;
export const CANNON_OVERLOAD_PUSH_MULTIPLIER = 2.6;
export const OVERLOAD_EXPLOSION_BASE_RADIUS = 110;
export const ANCHOR_HIT_NUDGE_SPEED = 90;
export const ANCHOR_NUDGE_DAMPING = 14;

export const PROJECTILE_SPEED = 980;
export const PROJECTILE_RADIUS = 6;
export const PROJECTILE_LIFETIME_MS = 1400;

export const BREAKABLE_HIT_PUSH_SPEED = 190;
export const BREAKABLE_REFERENCE_RADIUS = 30;
export const BREAKABLE_AIR_FRICTION = 0.006;
export const BREAKABLE_RESTITUTION = 0.35;
export const BREAKABLE_DENSITY = 0.0025;

export const SIGNAL_GRACE_LEFT_MS = 1400;
export const SIGNAL_GRACE_OTHER_MS = 3200;
export const SIGNAL_RECOVER_RATE = 1.6;

export const STAGE_SPAWN_CLEARANCE = 24;

export const PROPULSION_DURATION_MS = 2900;
export const PROPULSION_CONVERT_MS = 1050;
export const PROPULSION_IGNITE_MS = 350;
export const PROPULSION_THRUST_ACCEL = 1450;
export const PROPULSION_ROTATE_SPEED = 11;

export const DEFAULT_ASTEROID_DENSITY = 1;
export const MIN_ASTEROID_DENSITY = 0.25;
export const MAX_ASTEROID_DENSITY = 2.5;

export const DEFAULT_ENEMY_DENSITY = 1;
export const MIN_ENEMY_DENSITY = 0;
export const MAX_ENEMY_DENSITY = 3;

export const DEFAULT_HOOK_MAX_CHAIN_LENGTH = HOOK_MAX_CHAIN_LENGTH;
export const MIN_HOOK_MAX_CHAIN_LENGTH = 240;
export const MAX_HOOK_MAX_CHAIN_LENGTH = 900;

export const DEFAULT_HOOK_REEL_SPEED = HOOK_REEL_SPEED;
export const MIN_HOOK_REEL_SPEED = 60;
export const MAX_HOOK_REEL_SPEED = 320;

export const DEFAULT_HOOK_RETRACT_TIME_MS = 380;
export const MIN_HOOK_RETRACT_TIME_MS = 100;
export const MAX_HOOK_RETRACT_TIME_MS = 2500;

export const DEFAULT_HOOK_REPAIR_TIME_MS = 3000;
export const MIN_HOOK_REPAIR_TIME_MS = 0;
export const MAX_HOOK_REPAIR_TIME_MS = 10000;

export const DEFAULT_PROJECTILE_SPEED_SCALE = 1;
export const MIN_PROJECTILE_SPEED_SCALE = 0.4;
export const MAX_PROJECTILE_SPEED_SCALE = 2.0;

export const DEFAULT_SCROLL_SPEED_SCALE = 1;
export const MIN_SCROLL_SPEED_SCALE = 0.2;
export const MAX_SCROLL_SPEED_SCALE = 3.0;

export const DEFAULT_CHAIN_DISABLE_MS = 1800;
export const MIN_CHAIN_DISABLE_MS = 300;
export const MAX_CHAIN_DISABLE_MS = 5000;

export const DEFAULT_OVERLOAD_EXPLOSION_RATIO = 1.0;
export const MIN_OVERLOAD_EXPLOSION_RATIO = 0.25;
export const MAX_OVERLOAD_EXPLOSION_RATIO = 2.5;

export const DEFAULT_DEV_PARAMS: DevParams = {
  asteroidDensity: DEFAULT_ASTEROID_DENSITY,
  enemyDensity: DEFAULT_ENEMY_DENSITY,
  hookMaxChainLength: DEFAULT_HOOK_MAX_CHAIN_LENGTH,
  hookReelSpeed: DEFAULT_HOOK_REEL_SPEED,
  hookRetractTimeMs: DEFAULT_HOOK_RETRACT_TIME_MS,
  hookRepairTimeMs: DEFAULT_HOOK_REPAIR_TIME_MS,
  projectileSpeedScale: DEFAULT_PROJECTILE_SPEED_SCALE,
  scrollSpeedScale: DEFAULT_SCROLL_SPEED_SCALE,
  chainDisableMs: DEFAULT_CHAIN_DISABLE_MS,
  overloadExplosionRatio: DEFAULT_OVERLOAD_EXPLOSION_RATIO,
};
