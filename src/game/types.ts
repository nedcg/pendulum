export type AsteroidId = string & { readonly __brand: 'AsteroidId' };
export type ProjectileId = string & { readonly __brand: 'ProjectileId' };
export type EnemyId = string & { readonly __brand: 'EnemyId' };
export type HealthDropId = string & { readonly __brand: 'HealthDropId' };

export function isAsteroidId(value: string): value is AsteroidId {
  return value.length > 0;
}

export function createAsteroidId(value: string): AsteroidId {
  if (!isAsteroidId(value)) {
    throw new Error('AsteroidId must be a non-empty string');
  }
  return value;
}

export function isProjectileId(value: string): value is ProjectileId {
  return value.length > 0;
}

export function createProjectileId(value: string): ProjectileId {
  if (!isProjectileId(value)) {
    throw new Error('ProjectileId must be a non-empty string');
  }
  return value;
}

export function isEnemyId(value: string): value is EnemyId {
  return value.length > 0;
}

export function createEnemyId(value: string): EnemyId {
  if (!isEnemyId(value)) {
    throw new Error('EnemyId must be a non-empty string');
  }
  return value;
}

export function isHealthDropId(value: string): value is HealthDropId {
  return value.length > 0;
}

export function createHealthDropId(value: string): HealthDropId {
  if (!isHealthDropId(value)) {
    throw new Error('HealthDropId must be a non-empty string');
  }
  return value;
}

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export interface DevParams {
  readonly asteroidDensity: number;
  readonly enemyDensity: number;
  readonly hookMaxChainLength: number;
  readonly hookReelSpeed: number;
  readonly hookRetractTimeMs: number;
  readonly hookRepairTimeMs: number;
  readonly projectileSpeedScale: number;
  readonly scrollSpeedScale: number;
  readonly chainDisableMs: number;
  readonly overloadExplosionRatio: number;
}

export type CannonChargeTier = 'none' | 'charging' | 'charged' | 'overload';

export interface CannonChargeSnapshot {
  readonly tier: CannonChargeTier;
  readonly normalRatio: number;
  readonly overloadRatio: number;
  readonly canOverload: boolean;
}

export type HookHand = 'left' | 'right';

export type HookState =
  | { readonly kind: 'stowed' }
  | {
      readonly kind: 'flying';
      readonly position: Vec2;
      readonly velocity: Vec2;
      readonly traveledDistance: number;
    }
  | {
      readonly kind: 'anchored';
      readonly asteroidId: AsteroidId;
      readonly localOffset: Vec2;
      readonly worldAnchor: Vec2;
      readonly chainLength: number;
      readonly taut: boolean;
      readonly reeling: boolean;
    }
  | {
      readonly kind: 'retracting';
      readonly position: Vec2;
      readonly initialDistance: number;
      readonly remainingMs: number;
      readonly totalMs: number;
      readonly startOffset: Vec2;
    }
  | {
      readonly kind: 'damaged';
      readonly remainingMs: number;
      readonly totalMs: number;
      readonly position: Vec2;
      readonly startOffset: Vec2;
    };

export type AsteroidKind = 'anchor' | 'habited' | 'breakable' | 'heavyBreakable';

export type DeathBoundary = 'left' | 'right' | 'top' | 'bottom';

export type DeathReason =
  | { readonly kind: 'signalLost'; readonly boundary: DeathBoundary }
  | { readonly kind: 'hullDestroyed' };

export type EnemyArchetype = 'spaceship' | 'crawler';
export type EnemyTier = 'small' | 'medium' | 'big';
export type PropulsionStage = 'converting' | 'igniting' | 'cruising';

export interface ArenaBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

export type PlanetConfig =
  | {
      readonly kind: 'planet';
      readonly id: string;
      readonly x: number;
      readonly y: number;
      readonly radius: number;
      readonly color: number;
      readonly ring?: boolean;
    }
  | {
      readonly kind: 'moon';
      readonly id: string;
      readonly x: number;
      readonly y: number;
      readonly radius: number;
      readonly color: number;
      readonly orbitRadius: number;
    };

export type ObstacleConfig =
  | {
      readonly kind: 'minefield';
      readonly id: string;
      readonly x: number;
      readonly y: number;
      readonly radius: number;
      readonly count: number;
    }
  | {
      readonly kind: 'bulkhead';
      readonly id: string;
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    };

export interface HealthDropSpawnConfig {
  readonly amount: number;
  readonly radius: number;
  readonly lifetimeMs: number;
}

export type BossAttackPattern = 'aimedVolley' | 'radialFlak' | 'heavyShell';

export interface BossConfig {
  readonly id: EnemyId;
  readonly designation: string;
  readonly callsign: string;
  readonly title: string;
  readonly storyLines: readonly string[];
  readonly radius: number;
  readonly hp: number;
  readonly arenaBounds: ArenaBounds;
  readonly spawnPosition: Vec2;
  readonly arenaAsteroids: readonly AsteroidConfig[];
}

export interface BossSnapshot {
  readonly id: EnemyId;
  readonly designation: string;
  readonly callsign: string;
  readonly position: Vec2;
  readonly velocity: Vec2;
  readonly radius: number;
  readonly aimAngle: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly fireChargeRatio: number;
  readonly attackPattern: BossAttackPattern;
  readonly phaseNumber: 1 | 2;
}

export interface StageScoreBreakdown {
  readonly breakablesDestroyed: number;
  readonly heavyBreakablesDestroyed: number;
  readonly enemiesDestroyed: number;
  readonly overloadKills: number;
  readonly asteroidPoints: number;
  readonly enemyPoints: number;
  readonly overloadBonusPoints: number;
  readonly combatScore: number;
  readonly elapsedMs: number;
  readonly parTimeMs: number;
  readonly timeBonus: number;
  readonly totalScore: number;
}

export type RunPhase =
  | { readonly kind: 'ready' }
  | { readonly kind: 'playing' }
  | { readonly kind: 'paused' }
  | {
      readonly kind: 'bossIntro';
      readonly designation: string;
      readonly callsign: string;
      readonly title: string;
      readonly storyLines: readonly string[];
    }
  | { readonly kind: 'bossFight' }
  | {
      readonly kind: 'bossDying';
      readonly elapsedMs: number;
      readonly durationMs: number;
      readonly position: Vec2;
      readonly radius: number;
      readonly designation: string;
      readonly callsign: string;
    }
  | {
      readonly kind: 'propelling';
      readonly elapsedMs: number;
      readonly durationMs: number;
      readonly stage: PropulsionStage;
      readonly cannonMorph: number;
      readonly thrustRatio: number;
    }
  | {
      readonly kind: 'dying';
      readonly reason: DeathReason;
      readonly elapsedMs: number;
      readonly durationMs: number;
      readonly position: Vec2;
    }
  | { readonly kind: 'dead'; readonly reason: DeathReason }
  | { readonly kind: 'cleared' };

export interface SignalState {
  readonly strength: number;
  readonly drainingBoundary: DeathBoundary | null;
}

export interface InputFrame {
  readonly aimWorld: Vec2;
  readonly toggleLeftHook: boolean;
  readonly toggleRightHook: boolean;
  readonly fireCannon: boolean;
  readonly holdLeftHook?: boolean;
  readonly holdRightHook?: boolean;
  readonly holdCannon?: boolean;
}

export type AsteroidConfig =
  | {
      readonly id: AsteroidId;
      readonly kind: 'anchor';
      readonly x: number;
      readonly y: number;
      readonly radius: number;
      readonly healthDrop?: HealthDropSpawnConfig;
    }
  | {
      readonly id: AsteroidId;
      readonly kind: 'habited';
      readonly x: number;
      readonly y: number;
      readonly radius: number;
      readonly defenderHp: number;
      readonly defenderFireIntervalMs: number;
      readonly healthDrop?: HealthDropSpawnConfig;
    }
  | {
      readonly id: AsteroidId;
      readonly kind: 'breakable';
      readonly x: number;
      readonly y: number;
      readonly radius: number;
      readonly hp: number;
      readonly healthDrop?: HealthDropSpawnConfig;
    }
  | {
      readonly id: AsteroidId;
      readonly kind: 'heavyBreakable';
      readonly x: number;
      readonly y: number;
      readonly radius: number;
      readonly hp: number;
      readonly healthDrop?: HealthDropSpawnConfig;
    };

export interface EnemyConfig {
  readonly id: EnemyId;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly hp: number;
  readonly fireIntervalMs: number;
  readonly tier?: EnemyTier;
  readonly archetype?: EnemyArchetype;
  readonly healthDrop?: HealthDropSpawnConfig;
}

export interface StageDefinition {
  readonly id: string;
  readonly name: string;
  readonly length: number;
  readonly scrollSpeed: number;
  readonly robotSpawn: Vec2;
  readonly finishLineX: number;
  readonly asteroids: readonly AsteroidConfig[];
  readonly enemies: readonly EnemyConfig[];
  readonly planets?: readonly PlanetConfig[];
  readonly obstacles?: readonly ObstacleConfig[];
  readonly boss?: BossConfig;
}

export interface EnemySnapshot {
  readonly id: EnemyId;
  readonly archetype: EnemyArchetype;
  readonly tier: EnemyTier;
  readonly position: Vec2;
  readonly radius: number;
  readonly aimAngle: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly fireChargeRatio: number;
  readonly disabledRemainingMs: number;
  readonly disabledDurationMs: number;
  readonly hostAsteroidId?: AsteroidId;
  readonly surfaceAngle?: number;
}

export interface AsteroidSnapshot {
  readonly id: AsteroidId;
  readonly kind: AsteroidKind;
  readonly position: Vec2;
  readonly angle: number;
  readonly radius: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly disturbed?: boolean;
}

export type PlanetSnapshot = PlanetConfig & {
  readonly position: Vec2;
};

export type ObstacleSnapshot = ObstacleConfig & {
  readonly position: Vec2;
};

export interface HealthDropSnapshot {
  readonly id: HealthDropId;
  readonly position: Vec2;
  readonly velocity: Vec2;
  readonly amount: number;
  readonly radius: number;
  readonly remainingMs: number;
  readonly lifetimeMs: number;
}

export type ProjectileOwner = 'player' | 'enemy';

export interface ProjectileSnapshot {
  readonly id: ProjectileId;
  readonly owner: ProjectileOwner;
  readonly position: Vec2;
  readonly velocity: Vec2;
  readonly radius: number;
  readonly chargeTier: CannonChargeTier;
}

export interface RobotSnapshot {
  readonly position: Vec2;
  readonly velocity: Vec2;
  readonly radius: number;
  readonly aimAngle: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly cannonCooldownMs: number;
  readonly cannonCooldownMaxMs: number;
  readonly cannonCharge: CannonChargeSnapshot;
  readonly hooks: {
    readonly left: HookState;
    readonly right: HookState;
  };
}

export type WorldEvent =
  | {
      readonly kind: 'hookLaunched';
      readonly hand: HookHand;
      readonly origin: Vec2;
      readonly direction: Vec2;
    }
  | {
      readonly kind: 'hookAnchored';
      readonly hand: HookHand;
      readonly asteroidId: AsteroidId;
      readonly point: Vec2;
      readonly normal: Vec2;
    }
  | {
      readonly kind: 'hookReleased';
      readonly hand: HookHand;
      readonly point: Vec2;
    }
  | {
      readonly kind: 'hookSevered';
      readonly hand: HookHand;
      readonly point: Vec2;
    }
  | {
      readonly kind: 'hookRepaired';
      readonly hand: HookHand;
      readonly position: Vec2;
    }
  | {
      readonly kind: 'projectilesCancelled';
      readonly position: Vec2;
    }
  | {
      readonly kind: 'asteroidDisturbed';
      readonly asteroidId: AsteroidId;
      readonly enemyIds: readonly [EnemyId, EnemyId];
      readonly position: Vec2;
    }
  | {
      readonly kind: 'cannonFired';
      readonly origin: Vec2;
      readonly direction: Vec2;
      readonly chargeTier: CannonChargeTier;
    }
  | {
      readonly kind: 'asteroidHit';
      readonly asteroidId: AsteroidId;
      readonly point: Vec2;
      readonly remainingHp: number;
      readonly deflected?: boolean;
    }
  | {
      readonly kind: 'asteroidShattered';
      readonly asteroidId: AsteroidId;
      readonly asteroidKind: 'breakable' | 'heavyBreakable';
      readonly position: Vec2;
      readonly radius: number;
      readonly scoreAwarded: number;
      readonly healAwarded: number;
      readonly healthDropId: HealthDropId | undefined;
    }
  | {
      readonly kind: 'enemyFired';
      readonly enemyId: EnemyId;
      readonly origin: Vec2;
      readonly direction: Vec2;
    }
  | {
      readonly kind: 'enemyHit';
      readonly enemyId: EnemyId;
      readonly point: Vec2;
      readonly remainingHp: number;
      readonly deflected?: boolean;
    }
  | {
      readonly kind: 'enemyDestroyed';
      readonly enemyId: EnemyId;
      readonly tier: EnemyTier;
      readonly archetype: EnemyArchetype;
      readonly position: Vec2;
      readonly radius: number;
      readonly scoreAwarded: number;
      readonly overloadKill: boolean;
      readonly overloadBonusAwarded: number;
      readonly healthDropId: HealthDropId | undefined;
    }
  | {
      readonly kind: 'healthDropSpawned';
      readonly id: HealthDropId;
      readonly position: Vec2;
      readonly amount: number;
    }
  | {
      readonly kind: 'healthDropCollected';
      readonly id: HealthDropId;
      readonly amount: number;
      readonly position: Vec2;
    }
  | {
      readonly kind: 'healthDropExpired';
      readonly id: HealthDropId;
      readonly position: Vec2;
    }
  | {
      readonly kind: 'robotDamaged';
      readonly amount: number;
      readonly remainingHp: number;
      readonly point: Vec2;
    }
  | {
      readonly kind: 'robotHealed';
      readonly amount: number;
      readonly hp: number;
      readonly position: Vec2;
    }
  | {
      readonly kind: 'robotDied';
      readonly reason: DeathReason;
      readonly position: Vec2;
    }
  | {
      readonly kind: 'bossEncountered';
      readonly designation: string;
      readonly callsign: string;
      readonly position: Vec2;
    }
  | {
      readonly kind: 'bossHit';
      readonly point: Vec2;
      readonly remainingHp: number;
      readonly maxHp: number;
    }
  | {
      readonly kind: 'bossDestroyed';
      readonly designation: string;
      readonly position: Vec2;
      readonly radius: number;
      readonly scoreAwarded: number;
      readonly overloadKill: boolean;
      readonly overloadBonusAwarded: number;
    }
  | {
      readonly kind: 'bossFinalDetonation';
      readonly position: Vec2;
      readonly radius: number;
    }
  | {
      readonly kind: 'propulsionStarted';
      readonly stageIndex: number;
      readonly position: Vec2;
    }
  | {
      readonly kind: 'propulsionIgnited';
      readonly stageIndex: number;
      readonly position: Vec2;
    }
  | {
      readonly kind: 'stageCleared';
      readonly stageIndex: number;
      readonly position: Vec2;
    }
  | {
      readonly kind: 'enemyDisabled';
      readonly enemyId: EnemyId;
      readonly position: Vec2;
      readonly durationMs: number;
      readonly resisted: boolean;
    }
  | {
      readonly kind: 'overloadExplosion';
      readonly position: Vec2;
      readonly radius: number;
    };

export interface WorldSnapshot {
  readonly stageIndex: number;
  readonly stageCount: number;
  readonly stageName: string;
  readonly stageLength: number;
  readonly phase: RunPhase;
  readonly elapsedMs: number;
  readonly score: number;
  readonly scoreBreakdown: StageScoreBreakdown;
  readonly cameraX: number;
  readonly cameraY: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly arenaBounds: ArenaBounds | null;
  readonly signal: SignalState;
  readonly devParams: DevParams;
  readonly effectiveScrollSpeed: number;
  readonly robot: RobotSnapshot;
  readonly asteroids: readonly AsteroidSnapshot[];
  readonly planets: readonly PlanetSnapshot[];
  readonly obstacles: readonly ObstacleSnapshot[];
  readonly enemies: readonly EnemySnapshot[];
  readonly healthDrops: readonly HealthDropSnapshot[];
  readonly boss: BossSnapshot | null;
  readonly projectiles: readonly ProjectileSnapshot[];
  readonly finishLineX: number;
}
