export type AsteroidId = string & { readonly __brand: 'AsteroidId' };
export type ProjectileId = string & { readonly __brand: 'ProjectileId' };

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

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export interface DevParams {
  readonly asteroidDensity: number;
  readonly oobExtraMargin: number;
  readonly scrollSpeedScale: number;
}

export interface OobMargins {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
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
    };

export type AsteroidKind = 'anchor' | 'breakable';

export type DeathBoundary = 'left' | 'right' | 'top' | 'bottom';

export type RunPhase =
  | { readonly kind: 'ready' }
  | { readonly kind: 'playing' }
  | { readonly kind: 'paused' }
  | { readonly kind: 'dead'; readonly boundary: DeathBoundary }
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
    }
  | {
      readonly id: AsteroidId;
      readonly kind: 'breakable';
      readonly x: number;
      readonly y: number;
      readonly radius: number;
      readonly hp: number;
    };

export interface FinishPortal {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

export interface StageDefinition {
  readonly id: string;
  readonly name: string;
  readonly length: number;
  readonly scrollSpeed: number;
  readonly robotSpawn: Vec2;
  readonly finishPortal: FinishPortal;
  readonly asteroids: readonly AsteroidConfig[];
}

export interface AsteroidSnapshot {
  readonly id: AsteroidId;
  readonly kind: AsteroidKind;
  readonly position: Vec2;
  readonly angle: number;
  readonly radius: number;
  readonly hp: number;
  readonly maxHp: number;
}

export interface ProjectileSnapshot {
  readonly id: ProjectileId;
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
    }
  | {
      readonly kind: 'hookReleased';
      readonly hand: HookHand;
      readonly point: Vec2;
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
    }
  | {
      readonly kind: 'asteroidShattered';
      readonly asteroidId: AsteroidId;
      readonly position: Vec2;
      readonly radius: number;
    }
  | {
      readonly kind: 'robotDied';
      readonly boundary: DeathBoundary;
      readonly position: Vec2;
    }
  | {
      readonly kind: 'stageCleared';
      readonly stageIndex: number;
      readonly position: Vec2;
    };

export interface WorldSnapshot {
  readonly stageIndex: number;
  readonly stageCount: number;
  readonly stageName: string;
  readonly stageLength: number;
  readonly phase: RunPhase;
  readonly elapsedMs: number;
  readonly cameraX: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly oobMargins: OobMargins;
  readonly signal: SignalState;
  readonly devParams: DevParams;
  readonly effectiveScrollSpeed: number;
  readonly robot: RobotSnapshot;
  readonly asteroids: readonly AsteroidSnapshot[];
  readonly projectiles: readonly ProjectileSnapshot[];
  readonly finishPortal: FinishPortal;
}
