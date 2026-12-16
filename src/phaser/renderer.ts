import * as Phaser from 'phaser';
import {
  BOSS_DEATH_CLIMAX_MS,
  CANNON_MUZZLE_OFFSET,
  SHIELD_RADIUS,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
} from '../game/config';
import { computeShoulderWorldPosition } from '../game/hooks';
import type {
  ArenaBounds,
  AsteroidId,
  AsteroidSnapshot,
  BossSnapshot,
  CannonChargeTier,
  DeathBoundary,
  EnemySnapshot,
  EnemyTier,
  HookHand,
  HookState,
  ProjectileSnapshot,
  RobotSnapshot,
  RunPhase,
  Vec2,
  WorldEvent,
  WorldSnapshot,
} from '../game/types';
import {
  createCannonMorphState,
  evaluateCannonMorphPose,
  resolveCannonMorphTrigger,
  stepCannonMorph,
  type CannonMorphPose,
  type CannonMorphState,
  type CannonMorphStepResult,
} from './cannonMorph';

const COLOR_BG = 0x11100e;
const COLOR_LEFT_HOOK = 0x4cb8d8;
const COLOR_RIGHT_HOOK = 0xe59532;
const COLOR_ANCHOR_FILL = 0x2e2c28;
const COLOR_ANCHOR_INNER = 0x423e38;
const COLOR_ANCHOR_RIM = 0x706a60;
const COLOR_ANCHOR_SUNLIT = 0x9a9284;
const COLOR_HABITED_FILL = 0x33261d;
const COLOR_HABITED_INNER = 0x4a3525;
const COLOR_HABITED_RIM = 0xb87634;
const COLOR_HABITED_GLOW = 0xd97706;
const COLOR_HABITED_CRIMSON = 0xc94a38;
const COLOR_BREAKABLE_FILL = 0x4a2915;
const COLOR_BREAKABLE_INNER = 0x753c1b;
const COLOR_BREAKABLE_RIM = 0xc97b32;
const COLOR_BREAKABLE_CRACK = 0xf59e0b;
const COLOR_HEAVY_FILL = 0x181f2b;
const COLOR_HEAVY_INNER = 0x243044;
const COLOR_HEAVY_RIM = 0x5b88c9;
const COLOR_HEAVY_SEAM = 0xa8d1ff;
const COLOR_OVERLOAD_ARC = 0x7cb4ff;
const COLOR_ENEMY_INNER = 0x4a3529;
const COLOR_ENEMY_RIM = 0xd9533b;
const COLOR_BRASS_DARK = 0x6e5633;
const COLOR_BRASS_MID = 0x8f7244;
const COLOR_BRASS_BRIGHT = 0xb89658;
const COLOR_HEAL = 0x68b5a6;
const COLOR_HAZARD = 0xd9483b;
const COLOR_PORTAL_OUTER = 0x68b5a6;
const COLOR_PORTAL_INNER = 0xa7e3d4;
const EDGE_WARNING_DISTANCE = 110;
const HOOK_LATCH_ANIM_DURATION_SEC = 0.42;
const HOOK_STONE_CHIP_COLORS: readonly [number, number, number] = [0x5b554c, 0x7c7468, 0x3f3b35];
const HOOK_STONE_CHIP_RIM = 0x9b9285;
const HOOK_DUST_COLORS: readonly [number, number, number] = [0x8c8478, 0x756e64, 0x9f9688];
const FLUKE_MORPH_VERTICES: readonly (readonly [number, number, number, number])[] = [
  [-4.5, -2.4, -4.5, -2.5],
  [-9.2, -5.8, -7.2, -9.8],
  [-5.2, -5.1, 1.8, -8.4],
  [-2.2, -4.6, -1.4, -5.6],
  [2.6, -2.2, 2.6, -2.4],
];

interface Star {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly alpha: number;
  readonly parallax: number;
  readonly color: number;
}

interface SpeedStreak {
  readonly x: number;
  readonly y: number;
  readonly length: number;
  readonly width: number;
  readonly alpha: number;
  readonly speedFactor: number;
  readonly color: number;
}

interface AsteroidCrater {
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
  readonly tilt: number;
}

interface AsteroidFleck {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly bright: boolean;
}

interface AsteroidShape {
  readonly angles: readonly number[];
  readonly radii: readonly number[];
  readonly craters: readonly AsteroidCrater[];
  readonly ridges: readonly (readonly [Vec2, Vec2])[];
  readonly flecks: readonly AsteroidFleck[];
  readonly cracks: readonly (readonly [Vec2, Vec2])[];
  readonly crystalFacets: readonly (readonly [Vec2, Vec2, Vec2])[];
}

interface AsteroidPalette {
  readonly fill: number;
  readonly inner: number;
  readonly highlight: number;
  readonly shadow: number;
  readonly rim: number;
  readonly sunlitRim: number;
  readonly craterShadow: number;
  readonly craterFloor: number;
  readonly craterRim: number;
  readonly ridge: number;
  readonly fleckBright: number;
  readonly fleckDark: number;
}

interface SparkParticle {
  readonly kind: 'spark';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: number;
  age: number;
  maxAge: number;
}

interface ShardParticle {
  readonly kind: 'shard';
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  size: number;
  color: number;
  rimColor: number;
  age: number;
  maxAge: number;
}

interface RingParticle {
  readonly kind: 'ring';
  x: number;
  y: number;
  startRadius: number;
  endRadius: number;
  color: number;
  age: number;
  maxAge: number;
}

interface ClashParticle {
  readonly kind: 'clash';
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly maxRadius: number;
  age: number;
  maxAge: number;
}

interface LatchParticle {
  readonly kind: 'latch';
  readonly x: number;
  readonly y: number;
  readonly normalAngle: number;
  readonly color: number;
  readonly seed: number;
  age: number;
  maxAge: number;
}

interface DustParticle {
  readonly kind: 'dust';
  x: number;
  y: number;
  vx: number;
  vy: number;
  startRadius: number;
  endRadius: number;
  color: number;
  age: number;
  maxAge: number;
}

interface FlashParticle {
  readonly kind: 'flash';
  readonly x: number;
  readonly y: number;
  readonly maxRadius: number;
  readonly color: number;
  age: number;
  maxAge: number;
}

interface HookLatchAnim {
  elapsed: number;
  readonly duration: number;
  readonly normalAngle: number;
}

type Particle =
  | SparkParticle
  | ShardParticle
  | DustParticle
  | RingParticle
  | ClashParticle
  | LatchParticle
  | FlashParticle;

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hookAccentColor(hand: HookHand): number {
  return hand === 'left' ? COLOR_LEFT_HOOK : COLOR_RIGHT_HOOK;
}

function positiveMod(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus;
}

export class WorldRenderer {
  private readonly bgGraphics: Phaser.GameObjects.Graphics;
  private readonly worldGraphics: Phaser.GameObjects.Graphics;
  private readonly overlayGraphics: Phaser.GameObjects.Graphics;
  private readonly stars: readonly Star[];
  private readonly speedStreaks: readonly SpeedStreak[];
  private readonly asteroidShapes = new Map<AsteroidId, AsteroidShape>();
  private particles: Particle[] = [];
  private cannonMorph: CannonMorphState = createCannonMorphState();
  private lastRenderTimeMs: number | null = null;
  private hookLatchAnim: Record<HookHand, HookLatchAnim | null> = {
    left: null,
    right: null,
  };

  constructor(scene: Phaser.Scene) {
    this.bgGraphics = scene.add.graphics().setScrollFactor(0).setDepth(0);
    this.worldGraphics = scene.add.graphics().setScrollFactor(1).setDepth(10);
    this.overlayGraphics = scene.add.graphics().setScrollFactor(0).setDepth(20);
    this.stars = this.generateStars();
    this.speedStreaks = this.generateSpeedStreaks();
  }

  clearParticles(): void {
    this.particles = [];
    this.cannonMorph = createCannonMorphState();
    this.lastRenderTimeMs = null;
    this.hookLatchAnim = { left: null, right: null };
  }

  consumeEvents(events: readonly WorldEvent[]): void {
    for (const event of events) {
      switch (event.kind) {
        case 'hookLaunched':
          this.hookLatchAnim[event.hand] = null;
          this.spawnSparks(event.origin, event.direction, hookAccentColor(event.hand), 5, 110, 0.18);
          break;
        case 'hookAnchored': {
          const accent = hookAccentColor(event.hand);
          const normalAngle = Math.atan2(event.normal.y, event.normal.x);
          this.hookLatchAnim[event.hand] = {
            elapsed: 0,
            duration: HOOK_LATCH_ANIM_DURATION_SEC,
            normalAngle,
          };

          const chipCount = 7 + Math.floor(Math.random() * 3);
          for (let i = 0; i < chipCount; i++) {
            const chipAngle = normalAngle + (Math.random() - 0.5) * 1.95;
            const speed = 90 + Math.random() * 150;
            const chipColor =
              HOOK_STONE_CHIP_COLORS[Math.floor(Math.random() * HOOK_STONE_CHIP_COLORS.length)] ??
              0x5b554c;
            this.particles.push({
              kind: 'shard',
              x: event.point.x + Math.cos(normalAngle) * 2,
              y: event.point.y + Math.sin(normalAngle) * 2,
              vx: Math.cos(chipAngle) * speed,
              vy: Math.sin(chipAngle) * speed,
              angle: Math.random() * Phaser.Math.TAU,
              spin: (Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * 10),
              size: 2.8 + Math.random() * 3.5,
              color: chipColor,
              rimColor: HOOK_STONE_CHIP_RIM,
              age: 0,
              maxAge: 0.34 + Math.random() * 0.24,
            });
          }

          const dustCount = 6;
          for (let i = 0; i < dustCount; i++) {
            const dustAngle = normalAngle + (Math.random() - 0.5) * 1.65;
            const dustSpeed = 42 + Math.random() * 88;
            const dustColor =
              HOOK_DUST_COLORS[Math.floor(Math.random() * HOOK_DUST_COLORS.length)] ?? 0x8c8478;
            this.particles.push({
              kind: 'dust',
              x: event.point.x + Math.cos(dustAngle) * (2 + Math.random() * 4),
              y: event.point.y + Math.sin(dustAngle) * (2 + Math.random() * 4),
              vx: Math.cos(dustAngle) * dustSpeed,
              vy: Math.sin(dustAngle) * dustSpeed,
              startRadius: 3.5 + Math.random() * 2.5,
              endRadius: 13 + Math.random() * 9,
              color: dustColor,
              age: 0,
              maxAge: 0.38 + Math.random() * 0.14,
            });
          }

          const tangentA: Vec2 = {
            x: Math.cos(normalAngle + Math.PI * 0.44),
            y: Math.sin(normalAngle + Math.PI * 0.44),
          };
          const tangentB: Vec2 = {
            x: Math.cos(normalAngle - Math.PI * 0.44),
            y: Math.sin(normalAngle - Math.PI * 0.44),
          };
          this.spawnSparks(event.point, event.normal, accent, 6, 225, 0.28);
          this.spawnSparks(event.point, tangentA, COLOR_BRASS_BRIGHT, 2, 195, 0.26);
          this.spawnSparks(event.point, tangentB, COLOR_BRASS_BRIGHT, 2, 195, 0.26);
          this.spawnSparks(event.point, event.normal, 0xf8fafc, 4, 210, 0.22);
          this.spawnSparks(event.point, tangentA, 0xffffff, 1, 185, 0.19);
          this.spawnSparks(event.point, tangentB, 0xffffff, 1, 185, 0.19);

          this.particles.push({
            kind: 'latch',
            x: event.point.x,
            y: event.point.y,
            normalAngle,
            color: accent,
            seed: Math.random() * Phaser.Math.TAU,
            age: 0,
            maxAge: 0.4,
          });
          this.particles.push({
            kind: 'ring',
            x: event.point.x,
            y: event.point.y,
            startRadius: 4,
            endRadius: 32,
            color: accent,
            age: 0,
            maxAge: 0.26,
          });
          break;
        }
        case 'hookReleased':
          this.hookLatchAnim[event.hand] = null;
          this.spawnRadialSparks(event.point, hookAccentColor(event.hand), 4, 80, 0.16);
          break;
        case 'hookSevered':
          this.hookLatchAnim[event.hand] = null;
          this.spawnRadialSparks(event.point, 0xfef08a, 12, 230, 0.28);
          this.spawnRadialSparks(event.point, 0x22d3ee, 8, 180, 0.24);
          this.particles.push({
            kind: 'ring',
            x: event.point.x,
            y: event.point.y,
            startRadius: 3,
            endRadius: 30,
            color: 0xfef08a,
            age: 0,
            maxAge: 0.22,
          });
          break;
        case 'hookRepaired':
          this.spawnRadialSparks(event.position, hookAccentColor(event.hand), 10, 145, 0.26);
          this.particles.push({
            kind: 'ring',
            x: event.position.x,
            y: event.position.y,
            startRadius: 5,
            endRadius: 22,
            color: hookAccentColor(event.hand),
            age: 0,
            maxAge: 0.24,
          });
          break;
        case 'projectilesCancelled':
          this.spawnRadialSparks(event.position, 0x22d3ee, 10, 220, 0.26);
          this.spawnRadialSparks(event.position, COLOR_HABITED_CRIMSON, 10, 220, 0.26);
          this.spawnRadialSparks(event.position, 0xffffff, 6, 170, 0.18);
          this.particles.push({
            kind: 'clash',
            x: event.position.x,
            y: event.position.y,
            angle: Math.random() * Phaser.Math.TAU,
            maxRadius: 34,
            age: 0,
            maxAge: 0.24,
          });
          break;
        case 'asteroidDisturbed':
          this.spawnRadialSparks(event.position, COLOR_HABITED_CRIMSON, 12, 210, 0.34);
          this.spawnRadialSparks(event.position, COLOR_HABITED_GLOW, 10, 170, 0.32);
          this.particles.push({
            kind: 'ring',
            x: event.position.x,
            y: event.position.y,
            startRadius: 6,
            endRadius: 44,
            color: COLOR_HABITED_CRIMSON,
            age: 0,
            maxAge: 0.32,
          });
          break;
        case 'cannonFired':
          this.spawnCannonBurst(event.origin, event.direction, event.chargeTier);
          break;
        case 'asteroidHit':
          if (event.deflected) {
            this.spawnRadialSparks(event.point, 0xe2e8f0, 8, 210, 0.22);
            this.spawnRadialSparks(event.point, COLOR_HEAVY_SEAM, 5, 160, 0.2);
            this.particles.push({
              kind: 'ring',
              x: event.point.x,
              y: event.point.y,
              startRadius: 3,
              endRadius: 22,
              color: 0xe2e8f0,
              age: 0,
              maxAge: 0.18,
            });
          } else {
            this.spawnRadialSparks(event.point, 0xfbbf24, 9, 190, 0.25);
          }
          break;
        case 'asteroidShattered':
          this.spawnShatterShards(event.position, event.radius, event.asteroidKind);
          break;
        case 'enemyFired':
          this.spawnSparks(event.origin, event.direction, 0xf97316, 5, 130, 0.16);
          break;
        case 'enemyHit':
          if (event.deflected) {
            this.spawnRadialSparks(event.point, 0xe2e8f0, 8, 210, 0.22);
            this.spawnRadialSparks(event.point, COLOR_HEAVY_SEAM, 6, 170, 0.22);
            this.particles.push({
              kind: 'ring',
              x: event.point.x,
              y: event.point.y,
              startRadius: 3,
              endRadius: 24,
              color: COLOR_HEAVY_SEAM,
              age: 0,
              maxAge: 0.19,
            });
          } else {
            this.spawnRadialSparks(event.point, 0xf87171, 10, 200, 0.24);
          }
          break;
        case 'enemyDestroyed':
          this.spawnEnemyExplosion(event.position, event.radius, event.tier, event.overloadKill);
          break;
        case 'shieldActivated':
          this.spawnRadialSparks(event.position, 0x22d3ee, 8, 120, 0.22);
          this.particles.push({
            kind: 'ring',
            x: event.position.x,
            y: event.position.y,
            startRadius: SHIELD_RADIUS * 0.55,
            endRadius: SHIELD_RADIUS + 4,
            color: 0x22d3ee,
            age: 0,
            maxAge: 0.2,
          });
          break;
        case 'shieldBlocked':
          this.spawnRadialSparks(event.point, 0x67e8f9, 10, 210, 0.24);
          this.spawnRadialSparks(event.point, 0xffffff, 5, 160, 0.18);
          this.particles.push({
            kind: 'ring',
            x: event.point.x,
            y: event.point.y,
            startRadius: 3,
            endRadius: 26,
            color: 0x67e8f9,
            age: 0,
            maxAge: 0.2,
          });
          break;
        case 'shieldBroken':
          this.spawnRadialSparks(event.position, 0x22d3ee, 16, 250, 0.36);
          this.spawnRadialSparks(event.position, 0xe0f2fe, 10, 190, 0.3);
          this.particles.push({
            kind: 'ring',
            x: event.position.x,
            y: event.position.y,
            startRadius: SHIELD_RADIUS * 0.85,
            endRadius: SHIELD_RADIUS + 30,
            color: 0x38bdf8,
            age: 0,
            maxAge: 0.3,
          });
          break;
        case 'robotDamaged':
          this.spawnRadialSparks(event.point, COLOR_HAZARD, 12, 220, 0.3);
          this.particles.push({
            kind: 'ring',
            x: event.point.x,
            y: event.point.y,
            startRadius: 4,
            endRadius: 30,
            color: COLOR_HAZARD,
            age: 0,
            maxAge: 0.24,
          });
          break;
        case 'robotHealed':
          this.spawnRadialSparks(event.position, COLOR_HEAL, 10, 140, 0.4);
          this.particles.push({
            kind: 'ring',
            x: event.position.x,
            y: event.position.y,
            startRadius: 12,
            endRadius: 42,
            color: COLOR_HEAL,
            age: 0,
            maxAge: 0.35,
          });
          break;
        case 'robotDied':
          if (event.reason.kind === 'hullDestroyed') {
            this.spawnHullExplosion(event.position);
          } else {
            this.spawnRadialSparks(event.position, COLOR_HAZARD, 18, 240, 0.55);
            this.particles.push({
              kind: 'ring',
              x: event.position.x,
              y: event.position.y,
              startRadius: 10,
              endRadius: 72,
              color: COLOR_HAZARD,
              age: 0,
              maxAge: 0.45,
            });
          }
          break;
        case 'bossEncountered': {
          this.spawnRadialSparks(event.position, COLOR_BRASS_BRIGHT, 16, 220, 0.42);
          this.particles.push({
            kind: 'ring',
            x: event.position.x,
            y: event.position.y,
            startRadius: 24,
            endRadius: 120,
            color: COLOR_RIGHT_HOOK,
            age: 0,
            maxAge: 0.52,
          });
          this.particles.push({
            kind: 'ring',
            x: event.position.x,
            y: event.position.y,
            startRadius: 12,
            endRadius: 84,
            color: COLOR_BRASS_BRIGHT,
            age: 0,
            maxAge: 0.38,
          });
          break;
        }
        case 'bossHit': {
          this.spawnRadialSparks(event.point, COLOR_RIGHT_HOOK, 12, 230, 0.28);
          this.spawnRadialSparks(event.point, COLOR_ANCHOR_SUNLIT, 6, 150, 0.26);
          for (let i = 0; i < 4; i++) {
            const angle = Math.random() * Phaser.Math.TAU;
            const speed = 70 + Math.random() * 140;
            this.particles.push({
              kind: 'shard',
              x: event.point.x,
              y: event.point.y,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              angle: Math.random() * Phaser.Math.TAU,
              spin: (Math.random() - 0.5) * 9,
              size: 3.5 + Math.random() * 4,
              color: 0x595247,
              rimColor: COLOR_BRASS_BRIGHT,
              age: 0,
              maxAge: 0.36 + Math.random() * 0.2,
            });
          }
          break;
        }
        case 'bossDestroyed': {
          this.spawnBossExplosion(event.position, event.radius, event.overloadKill);
          break;
        }
        case 'bossFinalDetonation': {
          this.spawnBossFinalDetonation(event.position, event.radius);
          break;
        }
        case 'propulsionStarted': {
          this.spawnRadialSparks(event.position, COLOR_BRASS_BRIGHT, 8, 120, 0.24);
          this.particles.push({
            kind: 'ring',
            x: event.position.x,
            y: event.position.y,
            startRadius: 14,
            endRadius: 46,
            color: COLOR_PORTAL_OUTER,
            age: 0,
            maxAge: 0.3,
          });
          break;
        }
        case 'propulsionIgnited': {
          const backDir: Vec2 = { x: -1, y: 0 };
          const rearOrigin: Vec2 = {
            x: event.position.x - (CANNON_MUZZLE_OFFSET + 2),
            y: event.position.y,
          };
          this.spawnSparks(rearOrigin, backDir, COLOR_RIGHT_HOOK, 24, 480, 0.46);
          this.spawnSparks(rearOrigin, backDir, COLOR_PORTAL_INNER, 16, 360, 0.34);
          this.particles.push({
            kind: 'ring',
            x: rearOrigin.x,
            y: rearOrigin.y,
            startRadius: 6,
            endRadius: 84,
            color: COLOR_RIGHT_HOOK,
            age: 0,
            maxAge: 0.36,
          });
          this.particles.push({
            kind: 'ring',
            x: rearOrigin.x,
            y: rearOrigin.y,
            startRadius: 4,
            endRadius: 56,
            color: COLOR_PORTAL_INNER,
            age: 0,
            maxAge: 0.26,
          });
          break;
        }
        case 'stageCleared':
          this.spawnRadialSparks(event.position, COLOR_PORTAL_INNER, 22, 260, 0.65);
          this.particles.push({
            kind: 'ring',
            x: event.position.x,
            y: event.position.y,
            startRadius: 12,
            endRadius: 96,
            color: COLOR_PORTAL_OUTER,
            age: 0,
            maxAge: 0.55,
          });
          break;
        case 'robotBraked': {
          const speed = Math.hypot(event.previousVelocity.x, event.previousVelocity.y);
          if (speed > 10) {
            const dir: Vec2 = {
              x: event.previousVelocity.x / speed,
              y: event.previousVelocity.y / speed,
            };
            const opp: Vec2 = { x: -dir.x, y: -dir.y };
            this.spawnSparks(event.position, dir, 0x67e8f9, 10, 220, 0.26);
            this.spawnSparks(event.position, opp, COLOR_BRASS_BRIGHT, 6, 140, 0.22);
          } else {
            this.spawnRadialSparks(event.position, 0x67e8f9, 10, 150, 0.24);
          }
          this.particles.push({
            kind: 'ring',
            x: event.position.x,
            y: event.position.y,
            startRadius: 10,
            endRadius: 42,
            color: 0x67e8f9,
            age: 0,
            maxAge: 0.24,
          });
          break;
        }
        case 'enemyDisabled': {
          if (event.resisted) {
            this.spawnRadialSparks(event.position, 0x94a3b8, 8, 160, 0.22);
            this.particles.push({
              kind: 'ring',
              x: event.position.x,
              y: event.position.y,
              startRadius: 4,
              endRadius: 24,
              color: 0x94a3b8,
              age: 0,
              maxAge: 0.2,
            });
          } else {
            this.spawnRadialSparks(event.position, 0x22d3ee, 14, 210, 0.3);
            this.spawnRadialSparks(event.position, 0xe0f7fa, 6, 150, 0.22);
            this.particles.push({
              kind: 'ring',
              x: event.position.x,
              y: event.position.y,
              startRadius: 5,
              endRadius: 34,
              color: 0x22d3ee,
              age: 0,
              maxAge: 0.26,
            });
          }
          break;
        }
        case 'walkModeEntered': {
          this.spawnRadialSparks(event.position, COLOR_BRASS_BRIGHT, 10, 150, 0.24);
          this.spawnRadialSparks(event.position, COLOR_LEFT_HOOK, 6, 110, 0.22);
          this.particles.push({
            kind: 'ring',
            x: event.position.x,
            y: event.position.y,
            startRadius: 8,
            endRadius: 32,
            color: COLOR_BRASS_BRIGHT,
            age: 0,
            maxAge: 0.24,
          });
          break;
        }
        case 'walkModeExited': {
          this.spawnRadialSparks(event.position, 0x94a3b8, 8, 130, 0.2);
          this.particles.push({
            kind: 'ring',
            x: event.position.x,
            y: event.position.y,
            startRadius: 6,
            endRadius: 26,
            color: COLOR_LEFT_HOOK,
            age: 0,
            maxAge: 0.2,
          });
          break;
        }
        case 'overloadExplosion': {
          this.particles.push({
            kind: 'flash',
            x: event.position.x,
            y: event.position.y,
            maxRadius: event.radius * 0.92,
            color: 0x22d3ee,
            age: 0,
            maxAge: 0.22,
          });
          this.particles.push({
            kind: 'ring',
            x: event.position.x,
            y: event.position.y,
            startRadius: 10,
            endRadius: event.radius,
            color: 0x22d3ee,
            age: 0,
            maxAge: 0.34,
          });
          this.particles.push({
            kind: 'ring',
            x: event.position.x,
            y: event.position.y,
            startRadius: 6,
            endRadius: event.radius * 0.78,
            color: COLOR_OVERLOAD_ARC,
            age: 0,
            maxAge: 0.26,
          });
          this.spawnRadialSparks(event.position, 0x22d3ee, 16, Math.max(220, event.radius * 2.4), 0.36);
          this.spawnRadialSparks(event.position, COLOR_OVERLOAD_ARC, 12, Math.max(180, event.radius * 2.0), 0.32);
          this.spawnRadialSparks(event.position, COLOR_RIGHT_HOOK, 10, Math.max(150, event.radius * 1.6), 0.28);
          break;
        }
        default: {
          const _exhaustive: never = event;
          void _exhaustive;
        }
      }
    }
  }

  updateParticles(dtSec: number): void {
    for (const hand of ['left', 'right'] as const) {
      const anim = this.hookLatchAnim[hand];
      if (anim !== null) {
        anim.elapsed += dtSec;
        if (anim.elapsed >= anim.duration) {
          this.hookLatchAnim[hand] = null;
        }
      }
    }

    if (this.particles.length === 0) {
      return;
    }
    const next: Particle[] = [];
    for (const p of this.particles) {
      p.age += dtSec;
      if (p.age >= p.maxAge) {
        continue;
      }
      if (p.kind === 'spark') {
        p.x += p.vx * dtSec;
        p.y += p.vy * dtSec;
        p.vx *= 0.96;
        p.vy *= 0.96;
      } else if (p.kind === 'shard') {
        p.x += p.vx * dtSec;
        p.y += p.vy * dtSec;
        p.angle += p.spin * dtSec;
        p.vx *= 0.985;
        p.vy *= 0.985;
      } else if (p.kind === 'dust') {
        p.x += p.vx * dtSec;
        p.y += p.vy * dtSec;
        p.vx *= 0.92;
        p.vy *= 0.92;
      }
      next.push(p);
    }
    this.particles = next;
  }

  emitPropulsionExhaust(robot: RobotSnapshot, thrustRatio: number): void {
    const power = Phaser.Math.Clamp(thrustRatio, 0, 1);
    if (power <= 0.02) {
      return;
    }
    const muzzleDirX = Math.cos(robot.aimAngle);
    const muzzleDirY = Math.sin(robot.aimAngle);
    const muzzleOffset = CANNON_MUZZLE_OFFSET + 2;
    const muzzle: Vec2 = {
      x: robot.position.x + muzzleDirX * muzzleOffset,
      y: robot.position.y + muzzleDirY * muzzleOffset,
    };
    const direction: Vec2 = { x: muzzleDirX, y: muzzleDirY };

    this.spawnSparks(muzzle, direction, COLOR_RIGHT_HOOK, 3, 460 * power, 0.3);
    this.spawnSparks(muzzle, direction, COLOR_PORTAL_INNER, 2, 340 * power, 0.22);

    if (Math.random() < 0.28 * power) {
      this.particles.push({
        kind: 'ring',
        x: muzzle.x + muzzleDirX * 12,
        y: muzzle.y + muzzleDirY * 12,
        startRadius: 5,
        endRadius: 28 * power,
        color: COLOR_RIGHT_HOOK,
        age: 0,
        maxAge: 0.22,
      });
    }
  }

  emitHullExplosionParticles(position: Vec2, elapsedMs: number, durationMs: number): void {
    const windowMs = Math.min(650, durationMs);
    if (elapsedMs < 0 || elapsedMs > windowMs || windowMs <= 0) {
      return;
    }
    const intensity = Phaser.Math.Clamp(1 - elapsedMs / windowMs, 0, 1);
    const offsetAngle = Math.random() * Phaser.Math.TAU;
    const offsetDist = Math.random() * 18;
    const origin: Vec2 = {
      x: position.x + Math.cos(offsetAngle) * offsetDist,
      y: position.y + Math.sin(offsetAngle) * offsetDist,
    };

    if (Math.random() < 0.72 * intensity + 0.12) {
      const color = Math.random() < 0.55 ? COLOR_RIGHT_HOOK : COLOR_HAZARD;
      this.spawnRadialSparks(origin, color, 2, 130 + 140 * intensity, 0.26 + 0.14 * intensity);
    }

    if (Math.random() < 0.34 * intensity) {
      const shardAngle = Math.random() * Phaser.Math.TAU;
      const speed = 75 + Math.random() * 175;
      const isOchre = Math.random() < 0.45;
      this.particles.push({
        kind: 'shard',
        x: origin.x,
        y: origin.y,
        vx: Math.cos(shardAngle) * speed,
        vy: Math.sin(shardAngle) * speed,
        angle: Math.random() * Phaser.Math.TAU,
        spin: (Math.random() - 0.5) * 11,
        size: 4 + Math.random() * 5,
        color: isOchre ? 0x8c6430 : 0x382820,
        rimColor: isOchre ? COLOR_BRASS_BRIGHT : COLOR_RIGHT_HOOK,
        age: 0,
        maxAge: 0.45 + Math.random() * 0.28,
      });
    }
  }

  emitBossDyingParticles(position: Vec2, radius: number, elapsedMs: number): void {
    if (elapsedMs < 0 || elapsedMs >= BOSS_DEATH_CLIMAX_MS) {
      return;
    }
    const progress = Phaser.Math.Clamp(elapsedMs / BOSS_DEATH_CLIMAX_MS, 0, 1);
    const angle = Math.random() * Phaser.Math.TAU;
    const dist = (0.15 + Math.random() * 0.8) * radius;
    const breach: Vec2 = {
      x: position.x + Math.cos(angle) * dist,
      y: position.y + Math.sin(angle) * dist,
    };

    const sparkCount = progress > 0.6 ? 4 : 2;
    const sparkColor =
      Math.random() < 0.3 ? 0xfef08a : Math.random() < 0.65 ? COLOR_RIGHT_HOOK : COLOR_HAZARD;
    this.spawnRadialSparks(breach, sparkColor, sparkCount, 170 + 180 * progress, 0.26 + 0.14 * progress);

    if (Math.random() < 0.18 + 0.28 * progress) {
      this.particles.push({
        kind: 'ring',
        x: breach.x,
        y: breach.y,
        startRadius: 4,
        endRadius: 24 + 28 * progress,
        color: Math.random() < 0.4 ? 0xf6cf88 : COLOR_HAZARD,
        age: 0,
        maxAge: 0.22 + 0.08 * progress,
      });
    }

    if (Math.random() < 0.35 + 0.42 * progress) {
      const shardAngle = Math.random() * Phaser.Math.TAU;
      const speed = 90 + Math.random() * (180 + 120 * progress);
      const isOchre = Math.random() < 0.45;
      this.particles.push({
        kind: 'shard',
        x: breach.x,
        y: breach.y,
        vx: Math.cos(shardAngle) * speed,
        vy: Math.sin(shardAngle) * speed,
        angle: Math.random() * Phaser.Math.TAU,
        spin: (Math.random() - 0.5) * 12,
        size: 5 + Math.random() * 7,
        color: isOchre ? 0x8c6430 : 0x382820,
        rimColor: isOchre ? COLOR_BRASS_BRIGHT : COLOR_RIGHT_HOOK,
        age: 0,
        maxAge: 0.52 + Math.random() * 0.3,
      });
    }
  }

  render(snapshot: WorldSnapshot, aimWorld: Vec2, timeMs: number): CannonMorphStepResult {
    const dtSec =
      this.lastRenderTimeMs === null
        ? 0
        : Phaser.Math.Clamp((timeMs - this.lastRenderTimeMs) / 1000, 0, 0.05);
    this.lastRenderTimeMs = timeMs;

    const trigger = resolveCannonMorphTrigger(
      snapshot.robot.walking.kind,
      snapshot.robot.hooks.left.kind,
      snapshot.robot.hooks.right.kind,
    );
    const armed =
      snapshot.phase.kind !== 'propelling' && snapshot.robot.cannonCharge.canOverload;
    let morphStep: CannonMorphStepResult = {
      state: this.cannonMorph,
      deployStarted: false,
      lockCompleted: false,
      retractStarted: false,
    };
    if (snapshot.phase.kind !== 'paused') {
      morphStep = stepCannonMorph(this.cannonMorph, armed, trigger, dtSec);
      this.cannonMorph = morphStep.state;
      if (morphStep.deployStarted) {
        this.emitOverloadDeploySparks(snapshot.robot);
      }
      if (morphStep.lockCompleted) {
        this.emitOverloadLockSparks(snapshot.robot);
      }
    }

    this.drawBackground(snapshot, timeMs);

    const g = this.worldGraphics;
    g.clear();

    const inBossArena =
      snapshot.phase.kind === 'bossFight' ||
      snapshot.phase.kind === 'bossIntro' ||
      snapshot.phase.kind === 'bossDying';

    if (snapshot.arenaBounds !== null) {
      this.drawArenaBounds(g, snapshot.arenaBounds, timeMs);
    }

    if (!inBossArena) {
      this.drawFinishLine(g, snapshot.finishLineX, timeMs);
    }

    for (const asteroid of snapshot.asteroids) {
      this.drawAsteroid(g, asteroid, timeMs);
    }

    for (const enemy of snapshot.enemies) {
      this.drawEnemy(g, enemy, timeMs);
    }

    if (snapshot.boss !== null) {
      this.drawBoss(g, snapshot.boss, timeMs);
    }

    if (snapshot.phase.kind === 'bossDying') {
      if (snapshot.phase.elapsedMs < BOSS_DEATH_CLIMAX_MS) {
        this.drawDyingBoss(
          g,
          snapshot.phase.position,
          snapshot.phase.radius,
          snapshot.phase.elapsedMs,
          timeMs,
        );
      } else {
        this.drawBossFinalFlash(
          g,
          snapshot.phase.position,
          snapshot.phase.radius,
          snapshot.phase.elapsedMs - BOSS_DEATH_CLIMAX_MS,
          Math.max(1, snapshot.phase.durationMs - BOSS_DEATH_CLIMAX_MS),
        );
      }
    }

    this.drawHook(g, snapshot.robot, 'left', snapshot.robot.hooks.left, timeMs);
    this.drawHook(g, snapshot.robot, 'right', snapshot.robot.hooks.right, timeMs);
    this.drawAimReticle(g, snapshot.robot, aimWorld, snapshot.phase.kind);
    if (snapshot.phase.kind === 'propelling') {
      this.drawPropulsionPlume(g, snapshot.robot, snapshot.phase, timeMs);
    }
    const hideRobot =
      (snapshot.phase.kind === 'dying' && snapshot.phase.elapsedMs >= 180) ||
      (snapshot.phase.kind === 'dead' && snapshot.phase.reason.kind === 'hullDestroyed');
    if (!hideRobot) {
      this.drawRobot(g, snapshot.robot, snapshot.phase, timeMs);
    }
    if (snapshot.phase.kind === 'dying') {
      this.drawHullExplosion(
        g,
        snapshot.phase.position,
        snapshot.phase.elapsedMs,
        snapshot.phase.durationMs,
        timeMs,
      );
    }

    for (const proj of snapshot.projectiles) {
      this.drawProjectile(g, proj);
    }

    this.drawParticles(g);
    if (!inBossArena) {
      this.drawLeftHazardWall(
        g,
        snapshot.cameraX,
        timeMs,
        snapshot.signal.drainingBoundary === 'left',
        snapshot.signal.strength,
      );
    }
    this.drawOverlayElements(snapshot, timeMs);
    return morphStep;
  }

  destroy(): void {
    this.bgGraphics.destroy();
    this.worldGraphics.destroy();
    this.overlayGraphics.destroy();
    this.particles = [];
    this.hookLatchAnim = { left: null, right: null };
  }

  private generateStars(): Star[] {
    const rng = createRng(0x5a7f1c3d);
    const palette: readonly number[] = [0xd6cfc2, 0xb8ad9a, 0x8f8575, 0xa8b5b2];
    const layers: readonly { count: number; parallax: number; minR: number; maxR: number; alpha: number }[] = [
      { count: 68, parallax: 0.08, minR: 0.65, maxR: 1.2, alpha: 0.28 },
      { count: 44, parallax: 0.16, minR: 1.0, maxR: 1.7, alpha: 0.42 },
      { count: 22, parallax: 0.32, minR: 1.3, maxR: 2.1, alpha: 0.56 },
    ];

    const stars: Star[] = [];
    for (const layer of layers) {
      for (let i = 0; i < layer.count; i++) {
        const colorIndex = Math.floor(rng() * palette.length);
        const color = palette[colorIndex] ?? 0xd6cfc2;
        stars.push({
          x: rng() * VIEWPORT_WIDTH,
          y: rng() * VIEWPORT_HEIGHT,
          radius: layer.minR + rng() * (layer.maxR - layer.minR),
          alpha: layer.alpha * (0.7 + rng() * 0.3),
          parallax: layer.parallax,
          color,
        });
      }
    }
    return stars;
  }

  private generateSpeedStreaks(): SpeedStreak[] {
    const rng = createRng(0x3c9e2b71);
    const palette: readonly number[] = [0xe5dfd3, COLOR_PORTAL_INNER, COLOR_RIGHT_HOOK, 0xb8ad9a];
    const streaks: SpeedStreak[] = [];
    for (let i = 0; i < 24; i++) {
      const color = palette[Math.floor(rng() * palette.length)] ?? 0xe5dfd3;
      streaks.push({
        x: rng() * (VIEWPORT_WIDTH + 180),
        y: 56 + rng() * (VIEWPORT_HEIGHT - 76),
        length: 48 + rng() * 116,
        width: 1 + rng() * 0.85,
        alpha: 0.08 + rng() * 0.16,
        speedFactor: 0.95 + rng() * 1.45,
        color,
      });
    }
    return streaks;
  }

  private drawBackground(snapshot: WorldSnapshot, timeMs: number): void {
    const g = this.bgGraphics;
    g.clear();

    const { cameraX, cameraY } = snapshot;

    // Deep soot-charcoal interior hull backing
    g.fillStyle(COLOR_BG, 1);
    g.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);

    // Subtle interior bulkhead plating grid (parallax 0.14)
    const oculusParallax = 0.14;
    const oculusSpacing = 760;
    const oculusOffsetX = positiveMod(-cameraX * oculusParallax + 340, oculusSpacing);
    const oculusY = VIEWPORT_HEIGHT * 0.5 + Phaser.Math.Clamp(-cameraY * oculusParallax * 0.65, -135, 135);
    const oculusInnerR = 176;
    const oculusOuterR = 220;

    // Collect visible oculus centers so starlight shines cleanly through the circular viewports
    const oculusXs: number[] = [];
    for (let ox = oculusOffsetX - oculusSpacing; ox < VIEWPORT_WIDTH + oculusSpacing; ox += oculusSpacing) {
      oculusXs.push(ox);
    }

    // Far interior hull wall panels & horizontal seam lines
    const wallSeamY = positiveMod(-cameraY * oculusParallax, 144);
    g.fillStyle(0x151412, 0.94);
    g.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
    g.lineStyle(1, 0x1e1c19, 0.65);
    for (let wy = wallSeamY; wy < VIEWPORT_HEIGHT; wy += 144) {
      g.lineBetween(0, wy, VIEWPORT_WIDTH, wy);
    }
    const panelSpacing = 190;
    const panelOffsetX = positiveMod(-cameraX * oculusParallax, panelSpacing);
    for (let px = panelOffsetX - panelSpacing; px < VIEWPORT_WIDTH + panelSpacing; px += panelSpacing) {
      g.lineBetween(px, 0, px, VIEWPORT_HEIGHT);
    }

    // Monumental circular oculus viewport openings exposing deep void & starlight
    for (const ox of oculusXs) {
      // Deep space aperture
      g.fillStyle(0x0a0a0c, 1);
      g.fillCircle(ox, oculusY, oculusInnerR);
      // Faint starlight rim tint inside the viewport glass
      g.fillStyle(0x181f22, 0.22);
      g.fillCircle(ox, oculusY, oculusInnerR - 6);
    }

    // Deep starfield shining through the circular oculus viewport bulkheads (2D parallax)
    const twinklePhase = timeMs * 0.0022;
    const starClipR2 = (oculusInnerR - 5) * (oculusInnerR - 5);
    for (let i = 0; i < this.stars.length; i++) {
      const star = this.stars[i];
      if (!star) {
        continue;
      }
      const sx = positiveMod(star.x - cameraX * star.parallax, VIEWPORT_WIDTH);
      const sy = positiveMod(star.y - cameraY * star.parallax, VIEWPORT_HEIGHT);

      let insideOculus = false;
      for (const ox of oculusXs) {
        const dx = sx - ox;
        const dy = sy - oculusY;
        if (dx * dx + dy * dy <= starClipR2) {
          insideOculus = true;
          break;
        }
      }
      if (!insideOculus) {
        continue;
      }

      const twinkle = 0.82 + 0.18 * Math.sin(twinklePhase + i * 1.37);
      g.fillStyle(star.color, star.alpha * 1.15 * twinkle);
      g.fillCircle(sx, sy, star.radius);
    }

    // Thick riveted oculus ring collars, radial girder spokes, and bolted outer flange plates
    for (const ox of oculusXs) {
      // Subtle radial mullion girder spokes across viewport rim
      g.lineStyle(2.2, 0x1d1b18, 0.78);
      for (let s = 0; s < 8; s++) {
        const a = (s / 8) * Phaser.Math.TAU + Math.PI / 8;
        g.lineBetween(
          ox + Math.cos(a) * (oculusInnerR * 0.66),
          oculusY + Math.sin(a) * (oculusInnerR * 0.66),
          ox + Math.cos(a) * oculusOuterR,
          oculusY + Math.sin(a) * oculusOuterR,
        );
      }
      g.lineStyle(1.6, 0x22201c, 0.55);
      g.strokeCircle(ox, oculusY, oculusInnerR * 0.66);

      // Thick riveted outer collar
      g.lineStyle(26, 0x1e1c19, 0.96);
      g.strokeCircle(ox, oculusY, (oculusInnerR + oculusOuterR) * 0.5);
      g.lineStyle(2.5, 0x2b2723, 0.85);
      g.strokeCircle(ox, oculusY, oculusInnerR);
      g.strokeCircle(ox, oculusY, oculusOuterR);

      // Bolted outer flange plates at 8 structural anchor points
      for (let f = 0; f < 8; f++) {
        const a = (f / 8) * Phaser.Math.TAU;
        const fx = ox + Math.cos(a) * (oculusOuterR + 4);
        const fy = oculusY + Math.sin(a) * (oculusOuterR + 4);
        g.fillStyle(0x23201c, 0.95);
        g.fillRect(fx - 10, fy - 7, 20, 14);
        g.lineStyle(1.2, 0x2b2723, 0.78);
        g.strokeRect(fx - 10, fy - 7, 20, 14);
        // Flange bolts
        g.fillStyle(0x2b2723, 0.9);
        g.fillCircle(fx - 5, fy, 1.5);
        g.fillCircle(fx + 5, fy, 1.5);
      }

      // Rivets around the oculus collar
      const collarR = (oculusInnerR + oculusOuterR) * 0.5;
      for (let rIdx = 0; rIdx < 24; rIdx++) {
        const a = (rIdx / 24) * Phaser.Math.TAU;
        const rx = ox + Math.cos(a) * collarR;
        const ry = oculusY + Math.sin(a) * collarR;
        g.fillStyle(0x2b2723, 0.82);
        g.fillCircle(rx, ry, 1.9);
      }
    }

    // Mid-bay architectural layer (parallax 0.24): vaulted curved hull ribs, diagonal truss girders,
    // longitudinal conduit pipes, and recessed maintenance bay alcoves
    const bayParallax = 0.24;
    const ribSpacing = 340;
    const bayOffsetX = positiveMod(-cameraX * bayParallax, ribSpacing);
    const bayShiftY = Phaser.Math.Clamp(-cameraY * bayParallax * 0.35, -72, 72);
    const midOffsetY = positiveMod(-cameraY * bayParallax, 180);

    const ceilingY = 92 + bayShiftY * 0.45;
    const floorY = VIEWPORT_HEIGHT - 88 + bayShiftY * 0.45;

    // Upper vaulted ceiling & lower deck hull bands
    g.fillStyle(0x161412, 0.92);
    g.fillRect(0, 0, VIEWPORT_WIDTH, Math.max(54, ceilingY));
    g.fillRect(0, Math.min(VIEWPORT_HEIGHT - 54, floorY), VIEWPORT_WIDTH, VIEWPORT_HEIGHT);

    // Diagonal truss girders spanning ceiling and floor bays
    const trussStep = 85;
    const trussOffsetX = positiveMod(-cameraX * bayParallax, trussStep);
    g.lineStyle(1.5, 0x24211d, 0.65);
    for (let tx = trussOffsetX - trussStep; tx < VIEWPORT_WIDTH + trussStep; tx += trussStep) {
      // Upper ceiling truss X-bracing
      g.lineBetween(tx, Math.max(12, ceilingY - 46), tx + trussStep, ceilingY);
      g.lineBetween(tx + trussStep, Math.max(12, ceilingY - 46), tx, ceilingY);
      // Lower floor truss X-bracing
      g.lineBetween(tx, floorY, tx + trussStep, Math.min(VIEWPORT_HEIGHT - 8, floorY + 46));
      g.lineBetween(tx + trussStep, floorY, tx, Math.min(VIEWPORT_HEIGHT - 8, floorY + 46));
    }

    // Horizontal longitudinal conduit pipes & bolted pipe clamps along upper & lower hull
    const pipeYs: readonly number[] = [
      ceilingY - 12,
      ceilingY + 8,
      floorY - 8,
      floorY + 12,
    ];
    for (const py of pipeYs) {
      g.lineStyle(4.5, 0x191714, 0.92);
      g.lineBetween(0, py, VIEWPORT_WIDTH, py);
      g.lineStyle(1.4, 0x272420, 0.72);
      g.lineBetween(0, py - 1.5, VIEWPORT_WIDTH, py - 1.5);
    }

    // Curved vaulted hull ribs & vertical structural columns with recessed maintenance alcoves
    for (let mx = bayOffsetX - ribSpacing; mx < VIEWPORT_WIDTH + ribSpacing; mx += ribSpacing) {
      // Curved ceiling & floor hull haunch arches between ribs
      const archCenterX = mx + ribSpacing * 0.5;
      g.lineStyle(6, 0x1c1a17, 0.85);
      g.beginPath();
      g.arc(archCenterX, ceilingY + 110, 152, Math.PI * 1.18, Math.PI * 1.82, false);
      g.strokePath();
      g.beginPath();
      g.arc(archCenterX, floorY - 110, 152, Math.PI * 0.18, Math.PI * 0.82, false);
      g.strokePath();

      g.lineStyle(1.5, 0x2a2622, 0.58);
      g.beginPath();
      g.arc(archCenterX, ceilingY + 110, 146, Math.PI * 1.18, Math.PI * 1.82, false);
      g.strokePath();
      g.beginPath();
      g.arc(archCenterX, floorY - 110, 146, Math.PI * 0.18, Math.PI * 0.82, false);
      g.strokePath();

      // Heavy vertical structural hull rib column
      g.fillStyle(0x1b1916, 0.84);
      g.fillRect(mx - 20, 0, 40, VIEWPORT_HEIGHT);
      g.fillStyle(0x141311, 0.88);
      g.fillRect(mx - 9, 0, 18, VIEWPORT_HEIGHT);

      g.lineStyle(1.4, 0x292622, 0.68);
      g.lineBetween(mx - 20, 0, mx - 20, VIEWPORT_HEIGHT);
      g.lineStyle(1.2, 0x23201c, 0.55);
      g.lineBetween(mx + 20, 0, mx + 20, VIEWPORT_HEIGHT);

      // Pipe clamp collars where conduits cross the vertical rib
      for (const py of pipeYs) {
        g.fillStyle(0x24211d, 0.92);
        g.fillRect(mx - 24, py - 4, 48, 8);
        g.lineStyle(1, 0x2b2723, 0.65);
        g.strokeRect(mx - 24, py - 4, 48, 8);
      }

      // Recessed maintenance bay alcoves & bolted deck plates along the rib
      for (let ay = midOffsetY - 180; ay < VIEWPORT_HEIGHT + 180; ay += 180) {
        g.fillStyle(0x12110f, 0.9);
        g.fillRoundedRect(mx - 7, ay + 34, 14, 42, 3);
        g.lineStyle(1, 0x2a2622, 0.6);
        g.strokeRoundedRect(mx - 7, ay + 34, 14, 42, 3);
      }
    }

    // Upper & lower main structural stringer rails
    g.lineStyle(2, 0x292521, 0.78);
    g.lineBetween(0, ceilingY, VIEWPORT_WIDTH, ceilingY);
    g.lineBetween(0, floorY, VIEWPORT_WIDTH, floorY);

    if (snapshot.phase.kind === 'propelling' && snapshot.phase.thrustRatio > 0.02) {
      const thrust = Phaser.Math.Clamp(snapshot.phase.thrustRatio, 0, 1);
      const fade =
        snapshot.phase.elapsedMs > snapshot.phase.durationMs - 220
          ? Phaser.Math.Clamp((snapshot.phase.durationMs - snapshot.phase.elapsedMs) / 220, 0.25, 1)
          : 1;
      const intensity = thrust * fade;

      for (const streak of this.speedStreaks) {
        const span = VIEWPORT_WIDTH + streak.length + 40;
        const sx = positiveMod(streak.x - cameraX * streak.speedFactor, span) - streak.length;
        const len = streak.length * (0.45 + 1.15 * thrust);
        g.lineStyle(streak.width, streak.color, streak.alpha * (0.35 + 0.95 * intensity));
        g.lineBetween(sx, streak.y, sx + len, streak.y);
      }
    }
  }

  private sampleSilhouetteRadius(
    angles: readonly number[],
    radii: readonly number[],
    targetAngle: number,
  ): number {
    const count = angles.length;
    if (count === 0) {
      return 1;
    }
    const norm = positiveMod(targetAngle, Phaser.Math.TAU);
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < count; i++) {
      const a = positiveMod(angles[i] ?? 0, Phaser.Math.TAU);
      let d = Math.abs(a - norm);
      if (d > Math.PI) {
        d = Phaser.Math.TAU - d;
      }
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return radii[bestIdx] ?? 0.9;
  }

  private getAsteroidShape(id: AsteroidId): AsteroidShape {
    const existing = this.asteroidShapes.get(id);
    if (existing) {
      return existing;
    }

    const rng = createRng(hashString(id));
    const vertexCount = 9 + Math.floor(rng() * 5);
    const lobe2Phase = rng() * Phaser.Math.TAU;
    const lobe2Amp = 0.04 + rng() * 0.085;
    const lobe3Phase = rng() * Phaser.Math.TAU;
    const lobe3Amp = 0.03 + rng() * 0.075;
    const angles: number[] = [];
    const radii: number[] = [];

    for (let i = 0; i < vertexCount; i++) {
      const baseAngle = (i / vertexCount) * Phaser.Math.TAU;
      const jitter = (rng() - 0.5) * (Phaser.Math.TAU / vertexCount) * 0.34;
      const a = baseAngle + jitter;
      const harmonic =
        lobe2Amp * Math.cos(2 * baseAngle + lobe2Phase) +
        lobe3Amp * Math.cos(3 * baseAngle + lobe3Phase);
      const r = Phaser.Math.Clamp(0.94 + harmonic + (rng() - 0.5) * 0.15, 0.78, 1.12);
      angles.push(a);
      radii.push(r);
    }

    const craters: AsteroidCrater[] = [];
    const craterTarget = 3 + Math.floor(rng() * 3);
    const sectorStart = rng() * Phaser.Math.TAU;
    for (let slot = 0; slot < craterTarget; slot++) {
      const sectorAngle = sectorStart + (slot / craterTarget) * Phaser.Math.TAU;
      for (let attempt = 0; attempt < 16; attempt++) {
        const angle = sectorAngle + (rng() - 0.5) * (Phaser.Math.TAU / craterTarget) * 0.75;
        const maxSilR = this.sampleSilhouetteRadius(angles, radii, angle);
        const rx = 0.11 + rng() * 0.095;
        const ry = rx * (0.72 + rng() * 0.26);
        const minDist = 0.38 + rx;
        const maxDist = maxSilR - rx - 0.09;
        if (maxDist <= minDist) {
          continue;
        }
        const dist = minDist + rng() * (maxDist - minDist);
        const cx = Math.cos(angle) * dist;
        const cy = Math.sin(angle) * dist;

        let overlaps = false;
        for (const other of craters) {
          if (Math.hypot(cx - other.x, cy - other.y) < other.rx + rx + 0.045) {
            overlaps = true;
            break;
          }
        }
        if (!overlaps) {
          craters.push({ x: cx, y: cy, rx, ry, tilt: rng() * Phaser.Math.TAU });
          break;
        }
      }
    }

    const ridges: [Vec2, Vec2][] = [];
    const ridgeCount = 3 + Math.floor(rng() * 3);
    for (let i = 0; i < ridgeCount; i++) {
      const a = rng() * Phaser.Math.TAU;
      const dist = 0.44 + rng() * 0.28;
      const span = 0.14 + rng() * 0.14;
      const dirA = a + Math.PI * 0.5 + (rng() - 0.5) * 0.9;
      const cx = Math.cos(a) * dist;
      const cy = Math.sin(a) * dist;
      ridges.push([
        { x: cx - Math.cos(dirA) * span * 0.5, y: cy - Math.sin(dirA) * span * 0.5 },
        { x: cx + Math.cos(dirA) * span * 0.5, y: cy + Math.sin(dirA) * span * 0.5 },
      ]);
    }

    const flecks: AsteroidFleck[] = [];
    const fleckCount = 5 + Math.floor(rng() * 3);
    for (let i = 0; i < fleckCount; i++) {
      const a = rng() * Phaser.Math.TAU;
      const maxSilR = this.sampleSilhouetteRadius(angles, radii, a);
      const dist = 0.42 + rng() * Math.max(0.08, maxSilR - 0.54);
      flecks.push({
        x: Math.cos(a) * dist,
        y: Math.sin(a) * dist,
        radius: 0.02 + rng() * 0.022,
        bright: rng() > 0.45,
      });
    }

    const cracks: [Vec2, Vec2][] = [];
    const crackCount = 4 + Math.floor(rng() * 2);
    for (let i = 0; i < crackCount; i++) {
      const a = (i / crackCount) * Phaser.Math.TAU + (rng() - 0.5) * 0.5;
      const innerR = 0.14 + rng() * 0.18;
      const outerR = 0.66 + rng() * 0.2;
      cracks.push([
        { x: Math.cos(a) * innerR, y: Math.sin(a) * innerR },
        { x: Math.cos(a + (rng() - 0.5) * 0.34) * outerR, y: Math.sin(a + (rng() - 0.5) * 0.34) * outerR },
      ]);
    }

    const crystalFacets: [Vec2, Vec2, Vec2][] = [];
    const facetCount = 3;
    for (let i = 0; i < facetCount; i++) {
      const a = (i / facetCount) * Phaser.Math.TAU + rng() * 0.7;
      const r0 = 0.4 + rng() * 0.12;
      const r1 = 0.72 + rng() * 0.14;
      const spread = 0.22 + rng() * 0.14;
      crystalFacets.push([
        { x: Math.cos(a) * r0, y: Math.sin(a) * r0 },
        { x: Math.cos(a - spread) * r1, y: Math.sin(a - spread) * r1 },
        { x: Math.cos(a + spread) * r1, y: Math.sin(a + spread) * r1 },
      ]);
    }

    const shape: AsteroidShape = {
      angles,
      radii,
      craters,
      ridges,
      flecks,
      cracks,
      crystalFacets,
    };
    this.asteroidShapes.set(id, shape);
    return shape;
  }

  private getAsteroidPalette(asteroid: AsteroidSnapshot): AsteroidPalette {
    switch (asteroid.kind) {
      case 'anchor':
        return {
          fill: COLOR_ANCHOR_FILL,
          inner: COLOR_ANCHOR_INNER,
          highlight: 0x575249,
          shadow: 0x1b1917,
          rim: COLOR_ANCHOR_RIM,
          sunlitRim: COLOR_ANCHOR_SUNLIT,
          craterShadow: 0x171513,
          craterFloor: 0x262420,
          craterRim: 0x6b655b,
          ridge: 0x524d45,
          fleckBright: 0x91897c,
          fleckDark: 0x1a1815,
        };
      case 'habited': {
        const disturbed = asteroid.disturbed ?? false;
        return {
          fill: disturbed ? 0x2c261f : COLOR_HABITED_FILL,
          inner: disturbed ? 0x3d362d : COLOR_HABITED_INNER,
          highlight: disturbed ? 0x544b3f : 0x634730,
          shadow: disturbed ? 0x1a1612 : 0x1f1610,
          rim: disturbed ? COLOR_ANCHOR_RIM : COLOR_HABITED_RIM,
          sunlitRim: disturbed ? COLOR_ANCHOR_SUNLIT : COLOR_HABITED_GLOW,
          craterShadow: disturbed ? 0x14110e : 0x1a110b,
          craterFloor: disturbed ? 0x241f1a : 0x2e1f15,
          craterRim: disturbed ? 0x70675a : 0x8f592c,
          ridge: disturbed ? 0x524a3e : 0x754925,
          fleckBright: disturbed ? 0x8a8070 : COLOR_HABITED_RIM,
          fleckDark: disturbed ? 0x171410 : 0x1a110b,
        };
      }
      case 'heavyBreakable':
        return {
          fill: COLOR_HEAVY_FILL,
          inner: COLOR_HEAVY_INNER,
          highlight: 0x354866,
          shadow: 0x0f141c,
          rim: COLOR_HEAVY_RIM,
          sunlitRim: COLOR_HEAVY_SEAM,
          craterShadow: 0x0c1017,
          craterFloor: 0x161f2e,
          craterRim: 0x476b9e,
          ridge: 0x3c5a85,
          fleckBright: 0x82aee8,
          fleckDark: 0x0c1017,
        };
      case 'breakable':
        return {
          fill: COLOR_BREAKABLE_FILL,
          inner: COLOR_BREAKABLE_INNER,
          highlight: 0x8f4c24,
          shadow: 0x2b170b,
          rim: COLOR_BREAKABLE_RIM,
          sunlitRim: COLOR_BREAKABLE_CRACK,
          craterShadow: 0x211108,
          craterFloor: 0x3d2111,
          craterRim: 0xa66026,
          ridge: 0x8a4a21,
          fleckBright: 0xd98a36,
          fleckDark: 0x241208,
        };
      default: {
        const _exhaustive: never = asteroid.kind;
        return _exhaustive;
      }
    }
  }

  private drawAsteroid(
    g: Phaser.GameObjects.Graphics,
    asteroid: AsteroidSnapshot,
    timeMs: number,
  ): void {
    const shape = this.getAsteroidShape(asteroid.id);
    const palette = this.getAsteroidPalette(asteroid);
    const { x: ax, y: ay } = asteroid.position;
    const rad = asteroid.radius;
    const cosA = Math.cos(asteroid.angle);
    const sinA = Math.sin(asteroid.angle);

    const lightLocalX = -Math.SQRT1_2;
    const lightLocalY = -Math.SQRT1_2;
    const lightShiftX = (lightLocalX * cosA - lightLocalY * sinA) * rad * 0.08;
    const lightShiftY = (lightLocalX * sinA + lightLocalY * cosA) * rad * 0.08;

    const outerPoints: Phaser.Math.Vector2[] = [];
    const innerPoints: Phaser.Math.Vector2[] = [];
    const localDots: number[] = [];

    for (let i = 0; i < shape.angles.length; i++) {
      const localA = shape.angles[i] ?? 0;
      const worldA = localA + asteroid.angle;
      const r = rad * (shape.radii[i] ?? 1);
      outerPoints.push(
        new Phaser.Math.Vector2(ax + Math.cos(worldA) * r, ay + Math.sin(worldA) * r),
      );
      innerPoints.push(
        new Phaser.Math.Vector2(
          ax + lightShiftX + Math.cos(worldA) * r * 0.64,
          ay + lightShiftY + Math.sin(worldA) * r * 0.64,
        ),
      );
      localDots.push(Math.cos(localA) * lightLocalX + Math.sin(localA) * lightLocalY);
    }

    g.lineJoin('round');

    g.fillStyle(palette.fill, 1);
    g.fillPoints(outerPoints, true, true);

    const collectContiguousArc = (predicate: (dot: number) => boolean): Phaser.Math.Vector2[] => {
      const n = outerPoints.length;
      let startOutside = 0;
      for (let i = 0; i < n; i++) {
        if (!predicate(localDots[i] ?? 0)) {
          startOutside = i;
          break;
        }
      }
      const arc: Phaser.Math.Vector2[] = [];
      for (let k = 0; k < n; k++) {
        const idx = (startOutside + k) % n;
        const pt = outerPoints[idx];
        if (pt && predicate(localDots[idx] ?? 0)) {
          arc.push(pt);
        }
      }
      return arc;
    };

    const shadowFacet = collectContiguousArc((dot) => dot <= 0.15);
    if (shadowFacet.length >= 3) {
      shadowFacet.push(new Phaser.Math.Vector2(ax - lightShiftX * 0.5, ay - lightShiftY * 0.5));
      g.fillStyle(palette.shadow, 0.52);
      g.fillPoints(shadowFacet, true, true);
    }

    const highlightFacet = collectContiguousArc((dot) => dot >= -0.15);
    if (highlightFacet.length >= 3) {
      highlightFacet.push(new Phaser.Math.Vector2(ax + lightShiftX * 0.5, ay + lightShiftY * 0.5));
      g.fillStyle(palette.highlight, 0.34);
      g.fillPoints(highlightFacet, true, true);
    }

    g.fillStyle(palette.inner, 0.62);
    g.fillPoints(innerPoints, true, true);

    if (asteroid.kind === 'heavyBreakable') {
      for (const [p0, p1, p2] of shape.crystalFacets) {
        const tri = [
          new Phaser.Math.Vector2(
            ax + (p0.x * cosA - p0.y * sinA) * rad,
            ay + (p0.x * sinA + p0.y * cosA) * rad,
          ),
          new Phaser.Math.Vector2(
            ax + (p1.x * cosA - p1.y * sinA) * rad,
            ay + (p1.x * sinA + p1.y * cosA) * rad,
          ),
          new Phaser.Math.Vector2(
            ax + (p2.x * cosA - p2.y * sinA) * rad,
            ay + (p2.x * sinA + p2.y * cosA) * rad,
          ),
        ];
        g.fillStyle(0x3b67a8, 0.24);
        g.fillPoints(tri, true, true);
        g.lineStyle(1, COLOR_HEAVY_SEAM, 0.28);
        g.strokePoints(tri, true, true);
      }
    }

    g.lineStyle(1.1, palette.ridge, 0.34);
    for (const [p0, p1] of shape.ridges) {
      const x0 = ax + (p0.x * cosA - p0.y * sinA) * rad;
      const y0 = ay + (p0.x * sinA + p0.y * cosA) * rad;
      const x1 = ax + (p1.x * cosA - p1.y * sinA) * rad;
      const y1 = ay + (p1.x * sinA + p1.y * cosA) * rad;
      g.lineBetween(x0, y0, x1, y1);
    }

    for (const crater of shape.craters) {
      const cx = ax + (crater.x * cosA - crater.y * sinA) * rad;
      const cy = ay + (crater.x * sinA + crater.y * cosA) * rad;
      const cw = Math.max(4, crater.rx * rad * 2);
      const ch = Math.max(3.2, crater.ry * rad * 2);

      const cosT = Math.cos(-crater.tilt);
      const sinT = Math.sin(-crater.tilt);
      const oppX = Math.SQRT1_2 * cosT - Math.SQRT1_2 * sinT;
      const oppY = Math.SQRT1_2 * sinT + Math.SQRT1_2 * cosT;
      const rimShift = Math.max(0.8, crater.rx * rad * 0.11);
      const floorShift = Math.max(1.1, crater.rx * rad * 0.18);

      g.save();
      g.translateCanvas(cx, cy);
      g.rotateCanvas(asteroid.angle + crater.tilt);

      g.fillStyle(palette.craterRim, 0.36);
      g.fillEllipse(oppX * rimShift, oppY * rimShift, cw + 1.6, ch + 1.6);

      g.fillStyle(palette.craterShadow, 0.86);
      g.fillEllipse(0, 0, cw, ch);

      g.fillStyle(palette.craterFloor, 0.88);
      g.fillEllipse(oppX * floorShift, oppY * floorShift, cw * 0.82, ch * 0.82);

      g.restore();
    }

    for (const fleck of shape.flecks) {
      const fx = ax + (fleck.x * cosA - fleck.y * sinA) * rad;
      const fy = ay + (fleck.x * sinA + fleck.y * cosA) * rad;
      g.fillStyle(fleck.bright ? palette.fleckBright : palette.fleckDark, fleck.bright ? 0.34 : 0.42);
      g.fillCircle(fx, fy, Math.max(1.1, fleck.radius * rad));
    }

    const rimWidth = asteroid.kind === 'heavyBreakable' ? 2.8 : asteroid.kind === 'habited' ? 2.4 : 2.1;
    g.lineStyle(rimWidth, palette.rim, 0.94);
    g.strokePoints(outerPoints, true, true);

    g.lineStyle(1.4, palette.sunlitRim, 0.56);
    for (let i = 0; i < outerPoints.length; i++) {
      const nextIdx = (i + 1) % outerPoints.length;
      const p0 = outerPoints[i];
      const p1 = outerPoints[nextIdx];
      const avgDot = ((localDots[i] ?? 0) + (localDots[nextIdx] ?? 0)) * 0.5;
      if (p0 && p1 && avgDot > 0.18) {
        g.lineBetween(p0.x, p0.y, p1.x, p1.y);
      }
    }

    switch (asteroid.kind) {
      case 'anchor':
        return;
      case 'habited': {
        const disturbed = asteroid.disturbed ?? false;
        const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.007);
        if (!disturbed) {
          g.lineStyle(5.5 + pulse * 2.2, COLOR_HABITED_CRIMSON, 0.2 * pulse);
          g.strokePoints(outerPoints, true, true);
          g.lineStyle(2.2, COLOR_HABITED_GLOW, 0.48 * pulse);
          g.strokePoints(outerPoints, true, true);

          for (const [p0, p1] of shape.cracks) {
            const x0 = ax + (p0.x * cosA - p0.y * sinA) * rad;
            const y0 = ay + (p0.x * sinA + p0.y * cosA) * rad;
            const x1 = ax + (p1.x * cosA - p1.y * sinA) * rad;
            const y1 = ay + (p1.x * sinA + p1.y * cosA) * rad;
            g.lineStyle(2.8, COLOR_HABITED_CRIMSON, 0.28 * pulse);
            g.lineBetween(x0, y0, x1, y1);
            g.lineStyle(1.2, COLOR_HABITED_GLOW, 0.68 * pulse);
            g.lineBetween(x0, y0, x1, y1);
          }
        } else {
          for (const [p0, p1] of shape.cracks) {
            const x0 = ax + (p0.x * cosA - p0.y * sinA) * rad;
            const y0 = ay + (p0.x * sinA + p0.y * cosA) * rad;
            const x1 = ax + (p1.x * cosA - p1.y * sinA) * rad;
            const y1 = ay + (p1.x * sinA + p1.y * cosA) * rad;
            g.lineStyle(1.6, 0x120c0a, 0.72);
            g.lineBetween(x0, y0, x1, y1);
            g.lineStyle(0.9, 0x7c2d12, 0.34);
            g.lineBetween(x0, y0, x1, y1);
          }
        }
        return;
      }
      case 'heavyBreakable': {
        const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.006);
        for (const [p0, p1] of shape.cracks) {
          const x0 = ax + (p0.x * cosA - p0.y * sinA) * rad;
          const y0 = ay + (p0.x * sinA + p0.y * cosA) * rad;
          const x1 = ax + (p1.x * cosA - p1.y * sinA) * rad;
          const y1 = ay + (p1.x * sinA + p1.y * cosA) * rad;
          g.lineStyle(4.2, COLOR_HEAVY_RIM, 0.24 * pulse);
          g.lineBetween(x0, y0, x1, y1);
          g.lineStyle(2.1, COLOR_HEAVY_SEAM, 0.7 + 0.26 * pulse);
          g.lineBetween(x0, y0, x1, y1);
        }
        return;
      }
      case 'breakable': {
        const damageRatio =
          asteroid.maxHp > 0 ? Phaser.Math.Clamp(1 - asteroid.hp / asteroid.maxHp, 0, 1) : 0;
        const crackAlpha = 0.35 + damageRatio * 0.64;
        const crackWidth = 1.2 + damageRatio * 1.6;

        for (const [p0, p1] of shape.cracks) {
          const x0 = ax + (p0.x * cosA - p0.y * sinA) * rad;
          const y0 = ay + (p0.x * sinA + p0.y * cosA) * rad;
          const x1 = ax + (p1.x * cosA - p1.y * sinA) * rad;
          const y1 = ay + (p1.x * sinA + p1.y * cosA) * rad;
          if (damageRatio > 0) {
            g.lineStyle(crackWidth + 2.4, 0xf97316, 0.26 * damageRatio);
            g.lineBetween(x0, y0, x1, y1);
          }
          g.lineStyle(crackWidth, damageRatio > 0 ? COLOR_BREAKABLE_CRACK : 0xf97316, crackAlpha);
          g.lineBetween(x0, y0, x1, y1);
        }
        return;
      }
      default: {
        const _exhaustive: never = asteroid.kind;
        return _exhaustive;
      }
    }
  }

  private drawEnemy(
    g: Phaser.GameObjects.Graphics,
    enemy: EnemySnapshot,
    timeMs: number,
  ): void {
    const { x, y } = enemy.position;
    const r = enemy.radius;
    const isDisabled = enemy.disabledRemainingMs > 0;
    const charge = isDisabled ? 0 : Phaser.Math.Clamp(enemy.fireChargeRatio, 0, 1);
    const pulse = 0.7 + 0.3 * Math.sin(timeMs * 0.02);

    if (!isDisabled && charge > 0.15) {
      const telegraphColor = enemy.tier === 'big' ? COLOR_HEAVY_RIM : 0xf97316;
      g.lineStyle(enemy.tier === 'big' ? 2.6 : 2.2, telegraphColor, 0.25 + charge * 0.65);
      g.beginPath();
      g.arc(x, y, r + 6, -Math.PI / 2, -Math.PI / 2 + charge * Phaser.Math.TAU, false);
      g.strokePath();
    }

    switch (enemy.archetype) {
      case 'crawler':
        this.drawCrawlerEnemy(g, enemy, charge, pulse, timeMs);
        break;
      case 'spaceship':
        this.drawSpaceshipEnemy(g, enemy, charge, pulse, timeMs);
        break;
      default: {
        const _exhaustive: never = enemy.archetype;
        void _exhaustive;
      }
    }

    if (isDisabled) {
      this.drawEnemyStunArcs(g, enemy, timeMs);
    }

    const showHpBar = enemy.maxHp > 1 && (enemy.hp < enemy.maxHp || enemy.tier === 'big');
    if (showHpBar) {
      const isBig = enemy.tier === 'big';
      const pipSize = isBig ? 6 : 5;
      const pipGap = 2.5;
      const totalW = enemy.maxHp * pipSize + (enemy.maxHp - 1) * pipGap;
      const startX = x - totalW / 2;
      const pipY = y - r - 12;
      if (isBig) {
        g.fillStyle(0x09101f, 0.78);
        g.fillRoundedRect(startX - 3, pipY - 2, totalW + 6, 8, 2);
        g.lineStyle(1, COLOR_HEAVY_SEAM, 0.55);
        g.strokeRoundedRect(startX - 3, pipY - 2, totalW + 6, 8, 2);
      }
      const pipFill = isBig ? COLOR_HEAVY_RIM : COLOR_ENEMY_RIM;
      for (let i = 0; i < enemy.maxHp; i++) {
        const px = startX + i * (pipSize + pipGap);
        g.fillStyle(i < enemy.hp ? pipFill : 0x1e293b, 0.95);
        g.fillRect(px, pipY, pipSize, 4);
      }
    }
  }

  private drawEnemyStunArcs(
    g: Phaser.GameObjects.Graphics,
    enemy: EnemySnapshot,
    timeMs: number,
  ): void {
    const { x, y } = enemy.position;
    const r = enemy.radius;
    const ratio =
      enemy.disabledDurationMs > 0
        ? Phaser.Math.Clamp(enemy.disabledRemainingMs / enemy.disabledDurationMs, 0, 1)
        : 0;
    const tick = Math.floor(timeMs / 55);
    const seed = hashString(enemy.id) * 0.001;

    g.lineStyle(2.2, 0x22d3ee, 0.55 + 0.35 * Math.sin(timeMs * 0.03));
    g.beginPath();
    g.arc(x, y, r + 6, -Math.PI / 2, -Math.PI / 2 + ratio * Phaser.Math.TAU, false);
    g.strokePath();

    for (let bolt = 0; bolt < 3; bolt++) {
      const a0 = seed + tick * 1.37 + (bolt * Phaser.Math.TAU) / 3;
      const a1 = a0 + 0.85;
      const a2 = a0 + 1.65;
      const p0x = x + Math.cos(a0) * (r * 0.82);
      const p0y = y + Math.sin(a0) * (r * 0.82);
      const p1x = x + Math.cos(a1) * (r + 7.5 + (bolt % 2) * 2.5);
      const p1y = y + Math.sin(a1) * (r + 7.5 + (bolt % 2) * 2.5);
      const p2x = x + Math.cos(a2) * (r * 0.9);
      const p2y = y + Math.sin(a2) * (r * 0.9);

      g.lineStyle(2.4, 0x22d3ee, 0.78);
      g.lineBetween(p0x, p0y, p1x, p1y);
      g.lineBetween(p1x, p1y, p2x, p2y);
      g.lineStyle(1.1, 0xe0f7fa, 0.95);
      g.lineBetween(p0x, p0y, p1x, p1y);
      g.lineBetween(p1x, p1y, p2x, p2y);
    }
  }

  private drawCrawlerEnemy(
    g: Phaser.GameObjects.Graphics,
    enemy: EnemySnapshot,
    charge: number,
    pulse: number,
    timeMs: number,
  ): void {
    const { x, y } = enemy.position;
    const r = enemy.radius;
    const phase = (hashString(enemy.id) % 1000) * 0.00628;
    const scuttleBase = (enemy.disabledRemainingMs > 0 ? 0 : timeMs * 0.015) + phase;

    const legMounts: readonly { readonly hx: number; readonly spreadX: number; readonly stride: number }[] = [
      { hx: r * 0.28, spreadX: r * 0.55, stride: 0 },
      { hx: -r * 0.04, spreadX: r * 0.05, stride: Math.PI * 0.65 },
      { hx: -r * 0.36, spreadX: -r * 0.45, stride: Math.PI * 1.3 },
    ];

    if (enemy.surfaceAngle !== undefined) {
      g.save();
      g.translateCanvas(x, y);
      g.rotateCanvas(enemy.surfaceAngle + Math.PI);
      const rimOffsets: readonly { readonly y: number; readonly stride: number }[] = [
        { y: -r * 0.54, stride: 0 },
        { y: 0, stride: Math.PI * 0.7 },
        { y: r * 0.54, stride: Math.PI * 1.4 },
      ];
      for (const leg of rimOffsets) {
        const swing = Math.sin(scuttleBase + leg.stride) * (r * 0.2);
        const reach = Math.cos(scuttleBase + leg.stride) * (r * 0.08);
        const hipX = r * 0.22;
        const hipY = leg.y * 0.72;
        const kneeX = r * 0.72 + reach;
        const kneeY = leg.y * 1.18 + swing * 0.5;
        const footX = r * 1.06;
        const footY = leg.y * 1.32 + swing;

        g.lineStyle(2.4, 0x3b2c23, 0.96);
        g.lineBetween(hipX, hipY, kneeX, kneeY);
        g.lineStyle(1.8, COLOR_BRASS_MID, 0.92);
        g.lineBetween(kneeX, kneeY, footX, footY);
        g.fillStyle(COLOR_BRASS_BRIGHT, 0.95);
        g.fillCircle(kneeX, kneeY, 1.9);
        g.fillStyle(0xd99b4e, 0.88);
        g.fillCircle(footX, footY, 1.4);
      }
      g.restore();
    }

    g.save();
    g.translateCanvas(x, y);
    g.rotateCanvas(enemy.aimAngle);

    if (enemy.surfaceAngle === undefined) {
      for (let i = 0; i < legMounts.length; i++) {
        const mount = legMounts[i];
        if (!mount) {
          continue;
        }
        for (const side of [-1, 1] as const) {
          const swing = Math.sin(scuttleBase + mount.stride + (side === -1 ? 0 : Math.PI)) * (r * 0.24);
          const lift = Math.cos(scuttleBase + mount.stride + (side === -1 ? 0 : Math.PI)) * (r * 0.08);
          const hipX = mount.hx;
          const hipY = side * r * 0.46;
          const kneeX = mount.hx + mount.spreadX * 0.48 + swing * 0.5;
          const kneeY = side * (r * 0.96 + lift);
          const footX = mount.hx + mount.spreadX + swing;
          const footY = side * (r * 1.32 + lift * 0.6);

          g.lineStyle(2.4, 0x3b2c23, 0.96);
          g.lineBetween(hipX, hipY, kneeX, kneeY);
          g.lineStyle(1.8, COLOR_BRASS_MID, 0.92);
          g.lineBetween(kneeX, kneeY, footX, footY);
          g.fillStyle(COLOR_BRASS_BRIGHT, 0.95);
          g.fillCircle(kneeX, kneeY, 1.9);
          g.fillStyle(0xd99b4e, 0.85);
          g.fillCircle(footX, footY, 1.3);
        }
      }
    }

    const abdomen = [
      new Phaser.Math.Vector2(-r * 0.98, 0),
      new Phaser.Math.Vector2(-r * 0.68, -r * 0.52),
      new Phaser.Math.Vector2(-r * 0.14, -r * 0.58),
      new Phaser.Math.Vector2(-r * 0.06, 0),
      new Phaser.Math.Vector2(-r * 0.14, r * 0.58),
      new Phaser.Math.Vector2(-r * 0.68, r * 0.52),
    ];
    g.fillStyle(0x2b2019, 1);
    g.fillPoints(abdomen, true, true);
    g.lineStyle(1.5, COLOR_BRASS_MID, 0.92);
    g.strokePoints(abdomen, true, true);

    g.lineStyle(1.1, COLOR_BRASS_BRIGHT, 0.55);
    g.lineBetween(-r * 0.62, -r * 0.36, -r * 0.62, r * 0.36);
    g.lineBetween(-r * 0.36, -r * 0.46, -r * 0.36, r * 0.46);

    const carapace = [
      new Phaser.Math.Vector2(r * 0.78, -r * 0.24),
      new Phaser.Math.Vector2(r * 0.32, -r * 0.66),
      new Phaser.Math.Vector2(-r * 0.28, -r * 0.62),
      new Phaser.Math.Vector2(-r * 0.44, 0),
      new Phaser.Math.Vector2(-r * 0.28, r * 0.62),
      new Phaser.Math.Vector2(r * 0.32, r * 0.66),
      new Phaser.Math.Vector2(r * 0.78, r * 0.24),
    ];
    g.fillStyle(0x473427, 1);
    g.fillPoints(carapace, true, true);
    g.fillStyle(0x6e4e2e, 0.78);
    g.fillEllipse(r * 0.08, 0, r * 0.84, r * 0.86);
    g.lineStyle(1.9, COLOR_BRASS_BRIGHT, 0.94);
    g.strokePoints(carapace, true, true);

    for (const side of [-1, 1] as const) {
      const mandible = [
        new Phaser.Math.Vector2(r * 0.62, side * r * 0.26),
        new Phaser.Math.Vector2(r * 1.12, side * r * 0.44),
        new Phaser.Math.Vector2(r * 1.18, side * r * 0.14),
        new Phaser.Math.Vector2(r * 0.78, side * r * 0.14),
      ];
      g.fillStyle(0x3a2a20, 1);
      g.fillPoints(mandible, true, true);
      g.lineStyle(1.1, COLOR_BRASS_BRIGHT, 0.9);
      g.strokePoints(mandible, true, true);

      g.fillStyle(charge > 0.7 ? 0xf6cf88 : COLOR_RIGHT_HOOK, 0.95 * pulse);
      g.fillCircle(r * 0.56, side * r * 0.32, 2.3);
      g.fillStyle(0xfff6e5, 0.85);
      g.fillCircle(r * 0.6, side * r * 0.31, 0.95);
    }

    const barrelEnd = r + 7;
    g.fillStyle(0x211a15, 1);
    g.fillCircle(0, 0, r * 0.34);
    g.lineStyle(1.3, COLOR_BRASS_BRIGHT, 0.88);
    g.strokeCircle(0, 0, r * 0.34);

    g.fillStyle(0x5c3626, 1);
    g.fillRoundedRect(r * 0.1, -2.8, barrelEnd - r * 0.1, 5.6, 1.5);
    g.lineStyle(1.1, COLOR_ENEMY_RIM, 0.92);
    g.strokeRoundedRect(r * 0.1, -2.8, barrelEnd - r * 0.1, 5.6, 1.5);

    g.fillStyle(charge > 0.75 ? 0xf6cf88 : COLOR_ENEMY_RIM, 0.92 * pulse);
    g.fillCircle(0, 0, 3.2);

    if (charge > 0.55) {
      g.fillStyle(COLOR_RIGHT_HOOK, 0.48 * charge * pulse);
      g.fillCircle(barrelEnd, 0, 3.5 + charge * 3.8);
      g.fillStyle(0xfff4e0, 0.92);
      g.fillCircle(barrelEnd, 0, 2);
    }

    g.restore();
  }

  private drawSpaceshipEnemy(
    g: Phaser.GameObjects.Graphics,
    enemy: EnemySnapshot,
    charge: number,
    pulse: number,
    timeMs: number,
  ): void {
    const { x, y } = enemy.position;
    const r = enemy.radius;
    const thrusterFlicker = 0.78 + 0.22 * Math.sin(timeMs * 0.04 + hashString(enemy.id) * 0.01);

    g.save();
    g.translateCanvas(x, y);
    g.rotateCanvas(enemy.aimAngle);

    switch (enemy.tier) {
      case 'small': {
        // Diving-Bell Patrol Pod: chunky rounded-ovoid riveted cast-iron pressure drum
        // Stubby rear exhaust drum with warm amber glow
        const exhaustLen = r * 0.42 * thrusterFlicker;
        g.fillStyle(COLOR_RIGHT_HOOK, 0.48 * thrusterFlicker);
        g.fillEllipse(-r * 0.98 - exhaustLen * 0.45, 0, exhaustLen, r * 0.46);
        g.fillStyle(0xf6cf88, 0.85 * thrusterFlicker);
        g.fillEllipse(-r * 0.96 - exhaustLen * 0.22, 0, exhaustLen * 0.5, r * 0.24);

        g.fillStyle(0x221d19, 1);
        g.fillRoundedRect(-r * 1.06, -r * 0.34, r * 0.42, r * 0.68, 3);
        g.lineStyle(1.4, COLOR_BRASS_DARK, 0.95);
        g.strokeRoundedRect(-r * 1.06, -r * 0.34, r * 0.42, r * 0.68, 3);

        // Short heavy pipe-barrel blaster on the nose
        const barrelStart = r * 0.64;
        const barrelLen = r * 0.54;
        g.fillStyle(0x28221d, 1);
        g.fillRoundedRect(barrelStart, -3.4, barrelLen, 6.8, 1.5);
        g.lineStyle(1.3, 0x6e6255, 0.95);
        g.strokeRoundedRect(barrelStart, -3.4, barrelLen, 6.8, 1.5);
        // Brass recoil collar
        g.fillStyle(COLOR_BRASS_MID, 0.95);
        g.fillRect(barrelStart + 3, -4.4, 3.5, 8.8);

        if (charge > 0.55) {
          const muzzleX = barrelStart + barrelLen + 1;
          g.fillStyle(COLOR_RIGHT_HOOK, 0.48 * charge * pulse);
          g.fillCircle(muzzleX, 0, 3.8 + charge * 3.8);
          g.fillStyle(0xfff4d6, 0.92);
          g.fillCircle(muzzleX, 0, 2);
        }

        // Main rounded-ovoid cast-iron pressure drum
        g.fillStyle(0x2d2621, 1);
        g.fillEllipse(0, 0, r * 1.72, r * 1.56);
        g.fillStyle(0x41362e, 0.95);
        g.fillEllipse(-r * 0.06, -r * 0.04, r * 1.44, r * 1.28);

        // Riveted ochre weld patch on rear hull
        g.fillStyle(0x7c5b34, 0.85);
        g.fillRoundedRect(-r * 0.62, -r * 0.44, r * 0.48, r * 0.88, 4);
        g.lineStyle(1.2, 0x1d1814, 0.9);
        g.strokeRoundedRect(-r * 0.62, -r * 0.44, r * 0.48, r * 0.88, 4);

        // Heavy cast-iron outer casing rim & tarnished brass trim
        g.lineStyle(2.2, COLOR_ENEMY_RIM, 0.92);
        g.strokeEllipse(0, 0, r * 1.72, r * 1.56);
        g.lineStyle(1.2, COLOR_BRASS_MID, 0.85);
        g.strokeEllipse(0, 0, r * 1.56, r * 1.4);

        // Central vertical weld seam band with tiny rivets
        g.fillStyle(0x211c18, 0.92);
        g.fillRect(-r * 0.14, -r * 0.74, r * 0.18, r * 1.48);
        g.lineStyle(1, COLOR_BRASS_DARK, 0.85);
        g.lineBetween(-r * 0.14, -r * 0.72, -r * 0.14, r * 0.72);
        g.lineBetween(r * 0.04, -r * 0.72, r * 0.04, r * 0.72);
        for (const ry of [-r * 0.52, -r * 0.22, r * 0.22, r * 0.52]) {
          g.fillStyle(COLOR_BRASS_BRIGHT, 0.9);
          g.fillCircle(-r * 0.05, ry, 1.3);
        }

        // Brass-rimmed crimson porthole eye
        const eyeX = r * 0.34;
        g.fillStyle(COLOR_BRASS_DARK, 1);
        g.fillCircle(eyeX, 0, r * 0.36);
        g.lineStyle(1.5, COLOR_BRASS_BRIGHT, 0.95);
        g.strokeCircle(eyeX, 0, r * 0.36);
        g.fillStyle(0x1a1210, 1);
        g.fillCircle(eyeX, 0, r * 0.26);
        g.fillStyle(charge > 0.7 ? 0xf6cf88 : COLOR_HAZARD, 0.95 * pulse);
        g.fillCircle(eyeX, 0, r * 0.21);
        g.fillStyle(0xffe7d6, 0.88);
        g.fillCircle(eyeX - r * 0.06, -r * 0.07, r * 0.07);
        break;
      }

      case 'medium': {
        // Twin-Tank Salvage Gunboat: welded boxy central iron bridge flanked by two cylindrical ochre/iron ballast tanks
        const tankY = r * 0.56;
        const exhaustLen = r * 0.44 * thrusterFlicker;

        // Twin rear exhaust stacks & amber ember plumes
        for (const side of [-1, 1] as const) {
          const ey = side * tankY;
          g.fillStyle(COLOR_RIGHT_HOOK, 0.5 * thrusterFlicker);
          g.fillEllipse(-r * 0.94 - exhaustLen * 0.45, ey, exhaustLen, r * 0.3);
          g.fillStyle(0xf6cf88, 0.88 * thrusterFlicker);
          g.fillEllipse(-r * 0.92 - exhaustLen * 0.22, ey, exhaustLen * 0.5, r * 0.16);

          g.fillStyle(0x1e1916, 1);
          g.fillRect(-r * 1.04, ey - r * 0.16, r * 0.28, r * 0.32);
          g.lineStyle(1.3, COLOR_BRASS_DARK, 0.92);
          g.strokeRect(-r * 1.04, ey - r * 0.16, r * 0.28, r * 0.32);
        }

        // Heavy iron cross-struts joining the two ballast tanks to the central bridge
        g.fillStyle(0x231e1a, 1);
        g.fillRect(-r * 0.44, -tankY, r * 0.26, tankY * 2);
        g.fillRect(r * 0.16, -tankY, r * 0.26, tankY * 2);
        g.lineStyle(1.2, COLOR_BRASS_DARK, 0.85);
        g.strokeRect(-r * 0.44, -tankY, r * 0.26, tankY * 2);
        g.strokeRect(r * 0.16, -tankY, r * 0.26, tankY * 2);

        // Two cylindrical ochre/iron ballast tanks strapped with rivet bands
        for (const side of [-1, 1] as const) {
          const ty = side * tankY;
          const tankH = r * 0.52;
          const tankW = r * 1.48;
          const tankX = -r * 0.82;
          const tankTop = ty - tankH * 0.5;

          g.fillStyle(side < 0 ? 0x805e35 : 0x6b4f2e, 1);
          g.fillRoundedRect(tankX, tankTop, tankW, tankH, tankH * 0.45);
          // Iron end caps
          g.fillStyle(0x3a3129, 0.95);
          g.fillRoundedRect(tankX, tankTop, r * 0.26, tankH, tankH * 0.4);
          g.fillRoundedRect(tankX + tankW - r * 0.26, tankTop, r * 0.26, tankH, tankH * 0.4);

          g.lineStyle(1.8, COLOR_ENEMY_RIM, 0.92);
          g.strokeRoundedRect(tankX, tankTop, tankW, tankH, tankH * 0.45);

          // Strapped iron & brass rivet bands around each tank
          for (const bandX of [-r * 0.4, r * 0.18]) {
            g.fillStyle(0x241f1b, 0.95);
            g.fillRect(bandX, tankTop - 1, r * 0.15, tankH + 2);
            g.lineStyle(1, COLOR_BRASS_BRIGHT, 0.85);
            g.strokeRect(bandX, tankTop - 1, r * 0.15, tankH + 2);
            g.fillStyle(COLOR_BRASS_BRIGHT, 0.9);
            g.fillCircle(bandX + r * 0.075, ty - tankH * 0.26, 1.2);
            g.fillCircle(bandX + r * 0.075, ty + tankH * 0.26, 1.2);
          }
        }

        // Heavy twin-bore pipe turret on the nose
        for (const side of [-1, 1] as const) {
          const by = side * r * 0.17;
          g.fillStyle(0x26201b, 1);
          g.fillRoundedRect(r * 0.56, by - 2.6, r * 0.6, 5.2, 1.2);
          g.lineStyle(1.2, 0x736657, 0.95);
          g.strokeRoundedRect(r * 0.56, by - 2.6, r * 0.6, 5.2, 1.2);
          g.fillStyle(COLOR_BRASS_MID, 0.95);
          g.fillRect(r * 0.72, by - 3.3, 3.2, 6.6);

          if (charge > 0.55) {
            g.fillStyle(COLOR_RIGHT_HOOK, 0.46 * charge * pulse);
            g.fillCircle(r * 1.18, by, 3.6 + charge * 3.5);
            g.fillStyle(0xfff4e0, 0.9);
            g.fillCircle(r * 1.18, by, 1.9);
          }
        }

        // Welded boxy central iron bridge
        g.fillStyle(0x2b241f, 1);
        g.fillRoundedRect(-r * 0.64, -r * 0.38, r * 1.32, r * 0.76, 4);
        g.fillStyle(0x3f352d, 0.96);
        g.fillRoundedRect(-r * 0.54, -r * 0.29, r * 1.12, r * 0.58, 3);
        g.lineStyle(2, COLOR_BRASS_MID, 0.95);
        g.strokeRoundedRect(-r * 0.64, -r * 0.38, r * 1.32, r * 0.76, 4);

        // Corner rivets on the central bridge
        for (const rx of [-r * 0.54, r * 0.56]) {
          for (const ry of [-r * 0.29, r * 0.29]) {
            g.fillStyle(COLOR_BRASS_BRIGHT, 0.88);
            g.fillCircle(rx, ry, 1.4);
          }
        }

        // Brass-rimmed armored viewport slit
        g.fillStyle(0x181310, 1);
        g.fillRoundedRect(r * 0.14, -r * 0.24, r * 0.36, r * 0.48, 3);
        g.lineStyle(1.5, COLOR_BRASS_BRIGHT, 0.95);
        g.strokeRoundedRect(r * 0.14, -r * 0.24, r * 0.36, r * 0.48, 3);
        g.fillStyle(charge > 0.7 ? 0xf6cf88 : COLOR_HAZARD, 0.94 * pulse);
        g.fillRoundedRect(r * 0.2, -r * 0.17, r * 0.22, r * 0.34, 2);
        g.fillStyle(0xfff0d9, 0.86);
        g.fillRect(r * 0.25, -r * 0.11, r * 0.07, r * 0.22);
        break;
      }

      case 'big': {
        // Orbital Caisson Barge / Dreadnought: massive bolted iron-and-ochre hull blocks
        // with unmistakable bolted plum-violet overload-only reactor seams
        const armorPulse = 0.65 + 0.35 * Math.sin(timeMs * 0.007);
        const exhausts: readonly { readonly y: number; readonly h: number; readonly len: number }[] = [
          { y: -r * 0.56, h: 7.5, len: r * 0.38 },
          { y: 0, h: 10, len: r * 0.5 },
          { y: r * 0.56, h: 7.5, len: r * 0.38 },
        ];

        // Rear recessed furnace exhaust vents
        for (const ex of exhausts) {
          const fl = ex.len * thrusterFlicker;
          g.fillStyle(COLOR_HEAVY_RIM, 0.42 * thrusterFlicker);
          g.fillEllipse(-r * 0.96 - fl * 0.45, ex.y, fl, ex.h);
          g.fillStyle(COLOR_HEAVY_SEAM, 0.85 * thrusterFlicker);
          g.fillEllipse(-r * 0.95 - fl * 0.2, ex.y, fl * 0.46, ex.h * 0.5);

          g.fillStyle(0x1b161a, 1);
          g.fillRoundedRect(-r * 1.05, ex.y - ex.h * 0.6, r * 0.24, ex.h * 1.2, 2);
          g.lineStyle(1.3, COLOR_BRASS_DARK, 0.92);
          g.strokeRoundedRect(-r * 1.05, ex.y - ex.h * 0.6, r * 0.24, ex.h * 1.2, 2);
        }

        // Twin heavy demolition mortars protruding from forward caisson bays
        for (const side of [-1, 1] as const) {
          const my = side * r * 0.44;
          g.fillStyle(0x241d22, 1);
          g.fillRoundedRect(r * 0.48, my - 5.2, r * 0.68, 10.4, 2.5);
          g.lineStyle(1.6, COLOR_HEAVY_RIM, 0.94);
          g.strokeRoundedRect(r * 0.48, my - 5.2, r * 0.68, 10.4, 2.5);

          // Brass recoil collar & violet seam band
          g.fillStyle(COLOR_BRASS_MID, 0.95);
          g.fillRect(r * 0.68, my - 6.2, 4.5, 12.4);
          g.lineStyle(1.4, COLOR_HEAVY_SEAM, 0.88);
          g.lineBetween(r * 0.54, my, r * 1.06, my);

          if (charge > 0.55) {
            g.fillStyle(COLOR_HEAVY_RIM, 0.54 * charge * pulse);
            g.fillCircle(r * 1.18, my, 4.8 + charge * 4.4);
            g.fillStyle(0xffffff, 0.94);
            g.fillCircle(r * 1.18, my, 2.4);
          }
        }

        // Outer massive cast-iron caisson barge block
        g.fillStyle(0x1c2129, 1);
        g.fillRoundedRect(-r * 0.9, -r * 0.84, r * 1.66, r * 1.68, 9);

        // Heavy side armor caisson sponsons
        for (const side of [-1, 1] as const) {
          const sy = side < 0 ? -r * 0.96 : r * 0.56;
          g.fillStyle(0x312726, 1);
          g.fillRoundedRect(-r * 0.72, sy, r * 1.26, r * 0.4, 5);
          g.lineStyle(1.6, COLOR_BRASS_DARK, 0.92);
          g.strokeRoundedRect(-r * 0.72, sy, r * 1.26, r * 0.4, 5);

          // Recessed furnace vent grates on flanks
          g.fillStyle(0x161215, 1);
          g.fillRoundedRect(-r * 0.42, side * r * 0.76 - 3.5, r * 0.56, 7, 2);
          g.fillStyle(COLOR_HEAVY_RIM, 0.65 * armorPulse);
          g.fillRect(-r * 0.38, side * r * 0.76 - 1.8, r * 0.48, 3.6);
        }

        // Weathered ochre bolted hull plates on upper & lower deck
        for (const side of [-1, 1] as const) {
          const py = side < 0 ? -r * 0.68 : r * 0.16;
          g.fillStyle(0x755530, 0.9);
          g.fillRoundedRect(-r * 0.66, py, r * 1.18, r * 0.52, 4);
          g.lineStyle(1.4, COLOR_BRASS_BRIGHT, 0.85);
          g.strokeRoundedRect(-r * 0.66, py, r * 1.18, r * 0.52, 4);
        }

        // Outer heavy armor rim with subtle overload-only violet aura
        g.lineStyle(4.2, COLOR_HEAVY_RIM, 0.24 * armorPulse);
        g.strokeRoundedRect(-r * 0.9, -r * 0.84, r * 1.66, r * 1.68, 9);
        g.lineStyle(2.4, COLOR_HEAVY_RIM, 0.96);
        g.strokeRoundedRect(-r * 0.9, -r * 0.84, r * 1.66, r * 1.68, 9);

        // Unmistakable bolted plum-violet overload-only reactor seams across the barge
        g.lineStyle(2, COLOR_HEAVY_SEAM, 0.76 + 0.24 * armorPulse);
        g.lineBetween(-r * 0.84, 0, r * 0.72, 0);
        g.lineBetween(-r * 0.1, -r * 0.8, -r * 0.1, r * 0.8);
        g.lineBetween(r * 0.34, -r * 0.76, r * 0.34, r * 0.76);

        // Brass rivet collars around hull perimeter
        const rivetCoords: readonly (readonly [number, number])[] = [
          [-r * 0.78, -r * 0.72],
          [0, -r * 0.74],
          [r * 0.62, -r * 0.72],
          [-r * 0.78, r * 0.72],
          [0, r * 0.74],
          [r * 0.62, r * 0.72],
          [-r * 0.78, -r * 0.24],
          [-r * 0.78, r * 0.24],
          [r * 0.62, -r * 0.24],
          [r * 0.62, r * 0.24],
        ];
        for (const [rx, ry] of rivetCoords) {
          g.fillStyle(0x161215, 0.95);
          g.fillCircle(rx, ry, 2.3);
          g.fillStyle(COLOR_BRASS_BRIGHT, 0.9);
          g.fillCircle(rx - 0.4, ry - 0.4, 1.2);
        }

        // Central bolted circular containment core (plum-violet overload reactor)
        const coreX = -r * 0.08;
        g.fillStyle(0x1c161b, 1);
        g.fillCircle(coreX, 0, r * 0.38);
        g.lineStyle(2.4, COLOR_BRASS_MID, 0.96);
        g.strokeCircle(coreX, 0, r * 0.38);
        g.fillStyle(COLOR_HEAVY_RIM, 0.36 * pulse);
        g.fillCircle(coreX, 0, r * 0.31);
        g.fillStyle(charge > 0.75 ? 0xf6cf88 : COLOR_HEAVY_SEAM, 0.94 * pulse);
        g.fillCircle(coreX, 0, r * 0.2);
        g.fillStyle(0xffffff, 0.95);
        g.fillCircle(coreX - r * 0.04, -r * 0.05, r * 0.08);
        break;
      }

      default: {
        const _exhaustive: never = enemy.tier;
        void _exhaustive;
      }
    }

    g.restore();
  }

  private drawBoss(
    g: Phaser.GameObjects.Graphics,
    boss: BossSnapshot,
    timeMs: number,
  ): void {
    const { x, y } = boss.position;
    const r = boss.radius;
    const charge = Phaser.Math.Clamp(boss.fireChargeRatio, 0, 1);
    const pulse = 0.72 + 0.28 * Math.sin(timeMs * 0.016);
    const isPhase2 = boss.phaseNumber === 2;

    // Fire-charge telegraph ring around the caisson hull
    if (charge > 0.15) {
      const telegraphColor = isPhase2 ? COLOR_HAZARD : COLOR_RIGHT_HOOK;
      g.lineStyle(3.2, telegraphColor, 0.28 + charge * 0.65);
      g.beginPath();
      g.arc(x, y, r + 11, -Math.PI / 2, -Math.PI / 2 + charge * Phaser.Math.TAU, false);
      g.strokePath();
    }

    // Subtle warning aura in Phase 2 (below 50% HP)
    if (isPhase2) {
      const ventPulse = 0.55 + 0.45 * Math.sin(timeMs * 0.025);
      g.lineStyle(4, COLOR_HAZARD, 0.22 * ventPulse);
      g.strokeCircle(x, y, r + 6);
    }

    g.save();
    g.translateCanvas(x, y);
    g.rotateCanvas(boss.aimAngle);

    // Twin heavy industrial salvage clamps on flanks
    for (const side of [-1, 1] as const) {
      const clampArm = [
        new Phaser.Math.Vector2(-r * 0.28, side * r * 0.74),
        new Phaser.Math.Vector2(r * 0.48, side * r * 1.18),
        new Phaser.Math.Vector2(r * 0.92, side * r * 0.92),
        new Phaser.Math.Vector2(r * 0.68, side * r * 0.78),
        new Phaser.Math.Vector2(r * 0.34, side * r * 0.94),
        new Phaser.Math.Vector2(-r * 0.12, side * r * 0.62),
      ];
      g.fillStyle(0x28211c, 1);
      g.fillPoints(clampArm, true, true);
      g.lineStyle(2, COLOR_BRASS_MID, 0.92);
      g.strokePoints(clampArm, true, true);

      // Hydraulic piston shoulder pin
      g.fillStyle(0x1b1714, 1);
      g.fillCircle(r * 0.04, side * r * 0.86, 6);
      g.lineStyle(1.6, COLOR_BRASS_BRIGHT, 0.95);
      g.strokeCircle(r * 0.04, side * r * 0.86, 6);
      g.fillStyle(isPhase2 ? COLOR_HAZARD : COLOR_RIGHT_HOOK, 0.9 * pulse);
      g.fillCircle(r * 0.04, side * r * 0.86, 2.5);
    }

    // Rear ballast exhaust vents (glow red-amber in Phase 2)
    for (const side of [-1, 1] as const) {
      const vy = side * r * 0.42;
      g.fillStyle(0x1a1512, 1);
      g.fillRoundedRect(-r * 1.08, vy - 7, r * 0.38, 14, 3);
      g.lineStyle(1.4, COLOR_BRASS_DARK, 0.95);
      g.strokeRoundedRect(-r * 1.08, vy - 7, r * 0.38, 14, 3);
      if (isPhase2) {
        g.fillStyle(COLOR_HAZARD, 0.72 * pulse);
        g.fillRect(-r * 1.05, vy - 4.5, 6, 9);
        g.fillStyle(0xf6cf88, 0.88 * pulse);
        g.fillRect(-r * 1.03, vy - 2, 3, 4);
      } else {
        g.fillStyle(COLOR_RIGHT_HOOK, 0.38);
        g.fillRect(-r * 1.04, vy - 3.5, 4, 7);
      }
    }

    // Soot-black bolted bulkhead collar
    g.fillStyle(0x1b1613, 1);
    g.fillCircle(0, 0, r * 1.02);
    g.lineStyle(2.4, 0x574838, 0.96);
    g.strokeCircle(0, 0, r * 1.02);

    // Main heavy-caisson pressure hull in dark oxidized iron
    g.fillStyle(0x382820, 1);
    g.fillEllipse(-r * 0.04, 0, r * 1.88, r * 1.78);

    // Weathered ochre armor plates riveted onto the hull
    const upperPlate = [
      new Phaser.Math.Vector2(-r * 0.56, -r * 0.62),
      new Phaser.Math.Vector2(r * 0.26, -r * 0.72),
      new Phaser.Math.Vector2(r * 0.46, -r * 0.32),
      new Phaser.Math.Vector2(-r * 0.66, -r * 0.24),
    ];
    const lowerPlate = upperPlate.map((p) => new Phaser.Math.Vector2(p.x, -p.y));
    g.fillStyle(0x8c6430, 0.88);
    g.fillPoints(upperPlate, true, true);
    g.fillPoints(lowerPlate, true, true);
    g.lineStyle(1.4, COLOR_BRASS_BRIGHT, 0.85);
    g.strokePoints(upperPlate, true, true);
    g.strokePoints(lowerPlate, true, true);

    // Central cast-iron dome cap & tarnished brass trim ring
    g.fillStyle(0x473429, 0.96);
    g.fillCircle(-r * 0.06, 0, r * 0.66);
    g.lineStyle(2.4, COLOR_BRASS_BRIGHT, 0.92);
    g.strokeCircle(-r * 0.06, 0, r * 0.66);

    // Tarnished brass rivets around the bulkhead perimeter
    const rivetCount = 10;
    for (let i = 0; i < rivetCount; i++) {
      const a = (i / rivetCount) * Phaser.Math.TAU;
      const rx = Math.cos(a) * (r * 0.84);
      const ry = Math.sin(a) * (r * 0.84);
      g.fillStyle(0x1b1613, 0.95);
      g.fillCircle(rx, ry, 2.3);
      g.fillStyle(COLOR_BRASS_BRIGHT, 0.85);
      g.fillCircle(rx - 0.5, ry - 0.5, 1.2);
    }

    // Armored recessed amber-crimson viewport slit
    g.fillStyle(0x17120f, 1);
    g.fillRoundedRect(r * 0.08, -r * 0.34, r * 0.38, r * 0.68, 5);
    g.lineStyle(1.8, COLOR_BRASS_BRIGHT, 0.95);
    g.strokeRoundedRect(r * 0.08, -r * 0.34, r * 0.38, r * 0.68, 5);

    const visorColor = isPhase2 || charge > 0.7 ? COLOR_HAZARD : COLOR_RIGHT_HOOK;
    g.fillStyle(visorColor, 0.92 * pulse);
    g.fillRoundedRect(r * 0.14, -r * 0.26, r * 0.24, r * 0.52, 3);
    g.fillStyle(0xffe7b8, 0.85);
    g.fillRect(r * 0.19, -r * 0.18, r * 0.08, r * 0.36);

    // Massive rotary demolition mortar tracking boss.aimAngle
    const mortarStart = r * 0.44;
    const mortarLen = r * 0.92;
    g.fillStyle(0x26201c, 1);
    g.fillRoundedRect(mortarStart, -12, mortarLen, 24, 4);
    g.lineStyle(2, 0x706252, 0.95);
    g.strokeRoundedRect(mortarStart, -12, mortarLen, 24, 4);

    // Brass cooling bands & heavy recoil collar
    g.fillStyle(COLOR_BRASS_MID, 0.95);
    g.fillRect(mortarStart + 6, -13, 6, 26);
    g.fillRect(mortarStart + mortarLen * 0.52, -12.5, 5, 25);

    // Dark bore muzzle + glowing charge core
    const muzzleX = mortarStart + mortarLen;
    g.fillStyle(0x110e0c, 1);
    g.fillRect(muzzleX - 4, -8, 6, 16);
    g.lineStyle(1.6, COLOR_BRASS_BRIGHT, 0.95);
    g.strokeRect(muzzleX - 4, -9, 6, 18);

    if (charge > 0.45) {
      const glowColor = isPhase2 ? COLOR_HAZARD : COLOR_RIGHT_HOOK;
      g.fillStyle(glowColor, 0.5 * charge * pulse);
      g.fillCircle(muzzleX + 2, 0, 6 + charge * 8);
      g.fillStyle(0xfff4d6, 0.95);
      g.fillCircle(muzzleX + 2, 0, 3 + charge * 3);
    }

    g.restore();
  }

  private drawHook(
    g: Phaser.GameObjects.Graphics,
    robot: RobotSnapshot,
    hand: HookHand,
    hook: HookState,
    timeMs: number,
  ): void {
    if (hook.kind === 'stowed') {
      return;
    }

    const shoulder = computeShoulderWorldPosition(robot.position, robot.aimAngle, hand);
    const tip = hook.kind === 'anchored' ? hook.worldAnchor : hook.position;
    const accent = hookAccentColor(hand);

    const dx = tip.x - shoulder.x;
    const dy = tip.y - shoulder.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) {
      return;
    }

    const isAnchored = hook.kind === 'anchored';
    const isTaut = isAnchored && hook.taut;
    const isReeling = isAnchored && hook.reeling;
    const isRetracting = hook.kind === 'retracting';
    const isDamaged = hook.kind === 'damaged';
    const slack = isAnchored && !isTaut ? Math.max(0, hook.chainLength - dist) : 0;

    const midX = (shoulder.x + tip.x) * 0.5;
    const midY = (shoulder.y + tip.y) * 0.5;
    const perpX = -dy / dist;
    const perpY = dx / dist;
    const sagSign = hand === 'left' ? -1 : 1;
    let sagAmount = Math.min(48, slack * 0.45) * sagSign;
    if (isDamaged) {
      const swayPhase = timeMs * 0.0085 + (hand === 'left' ? 0 : 2.1);
      sagAmount =
        Math.min(26, dist * 0.24) * Math.sin(swayPhase) +
        Math.min(10, dist * 0.08) * sagSign;
    } else if (isRetracting) {
      const swayPhase = timeMs * 0.02 + (hand === 'left' ? 0.5 : 3.4);
      sagAmount = Math.min(16, dist * 0.14) * Math.sin(swayPhase);
    }
    const ctrlX = midX + perpX * sagAmount;
    const ctrlY = midY + perpY * sagAmount;

    const linkSpacing = 9.5;
    const steps = Math.max(2, Math.ceil(dist / linkSpacing));
    const straight = isTaut || isReeling;

    if (isReeling) {
      const reelPulse = 0.65 + 0.35 * Math.sin(timeMs * 0.025);
      g.lineStyle(12, 0x22d3ee, 0.22 * reelPulse);
      g.lineBetween(shoulder.x, shoulder.y, tip.x, tip.y);
      g.lineStyle(5.5, accent, 0.44 * reelPulse);
      g.lineBetween(shoulder.x, shoulder.y, tip.x, tip.y);
    } else if (isTaut) {
      g.lineStyle(7.5, accent, 0.22);
      g.lineBetween(shoulder.x, shoulder.y, tip.x, tip.y);
      g.lineStyle(3.2, 0xe2e8f0, 0.28);
      g.lineBetween(shoulder.x, shoulder.y, tip.x, tip.y);
    } else if (isRetracting) {
      g.lineStyle(4.2, accent, 0.16);
      g.lineBetween(shoulder.x, shoulder.y, tip.x, tip.y);
    }

    let prevX = shoulder.x;
    let prevY = shoulder.y;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const inv = 1 - t;
      const px = straight
        ? shoulder.x + dx * t
        : inv * inv * shoulder.x + 2 * inv * t * ctrlX + t * t * tip.x;
      const py = straight
        ? shoulder.y + dy * t
        : inv * inv * shoulder.y + 2 * inv * t * ctrlY + t * t * tip.y;

      const segDx = px - prevX;
      const segDy = py - prevY;
      const segLen = Math.hypot(segDx, segDy);
      if (segLen > 0.5) {
        const mx = (prevX + px) * 0.5;
        const my = (prevY + py) * 0.5;
        const segAngle = Math.atan2(segDy, segDx);

        g.save();
        g.translateCanvas(mx, my);
        g.rotateCanvas(segAngle);

        if (isDamaged) {
          const nearCut = t >= 0.72;
          const scorched = t >= 0.45 && !nearCut;
          if (i % 2 === 1) {
            const linkLen = Math.max(7.5, segLen * 1.24);
            const linkW = 5.0;
            const outerColor = nearCut
              ? COLOR_HAZARD
              : scorched
                ? 0xf59e0b
                : 0x706a60;
            const fillCol = nearCut ? 0x3a1816 : 0x24211d;

            g.fillStyle(fillCol, 0.94);
            g.fillRoundedRect(-linkLen * 0.5, -linkW * 0.5, linkLen, linkW, linkW * 0.5);
            g.fillStyle(COLOR_BG, 0.95);
            g.fillRoundedRect(
              -linkLen * 0.26,
              -linkW * 0.22,
              linkLen * 0.52,
              linkW * 0.44,
              linkW * 0.22,
            );
            g.lineStyle(1.3, outerColor, nearCut ? 0.92 : 0.78);
            g.strokeRoundedRect(-linkLen * 0.5, -linkW * 0.5, linkLen, linkW, linkW * 0.5);
          } else {
            const barLen = Math.max(6.2, segLen * 1.08);
            const barH = 2.4;
            const barColor = nearCut ? 0xf59e0b : scorched ? 0x8f7244 : 0x595247;

            g.fillStyle(0x11100e, 0.95);
            g.fillRoundedRect(-barLen * 0.5, -barH * 0.5 - 0.5, barLen, barH + 1.0, 1.3);
            g.fillStyle(barColor, nearCut ? 0.94 : 0.8);
            g.fillRoundedRect(-barLen * 0.46, -barH * 0.44, barLen * 0.92, barH * 0.88, 1.0);
          }
        } else if (i % 2 === 1) {
          const linkLen = Math.max(8, segLen * 1.3);
          const linkW = 5.4;
          const outerColor = isReeling ? 0x67e8f9 : isTaut ? 0xe2e8f0 : accent;
          const fillCol = isReeling ? 0x164e63 : 0x1e293b;

          g.fillStyle(fillCol, isRetracting ? 0.88 : 0.96);
          g.fillRoundedRect(-linkLen * 0.5, -linkW * 0.5, linkLen, linkW, linkW * 0.5);
          g.fillStyle(COLOR_BG, 0.95);
          g.fillRoundedRect(-linkLen * 0.26, -linkW * 0.22, linkLen * 0.52, linkW * 0.44, linkW * 0.22);
          g.lineStyle(1.4, outerColor, straight ? 0.98 : isRetracting ? 0.76 : 0.88);
          g.strokeRoundedRect(-linkLen * 0.5, -linkW * 0.5, linkLen, linkW, linkW * 0.5);
          g.lineStyle(0.9, 0xf8fafc, straight ? 0.85 : isRetracting ? 0.36 : 0.52);
          g.lineBetween(-linkLen * 0.22, -linkW * 0.42, linkLen * 0.22, -linkW * 0.42);
        } else {
          const barLen = Math.max(6.5, segLen * 1.12);
          const barH = 2.6;
          const barColor = isReeling ? 0xe0f2fe : isTaut ? accent : 0x94a3b8;

          g.fillStyle(0x0f172a, 0.98);
          g.fillRoundedRect(-barLen * 0.5, -barH * 0.5 - 0.6, barLen, barH + 1.2, 1.5);
          g.fillStyle(barColor, straight ? 0.98 : isRetracting ? 0.76 : 0.9);
          g.fillRoundedRect(-barLen * 0.46, -barH * 0.44, barLen * 0.92, barH * 0.88, 1.1);
          g.lineStyle(0.85, 0xf8fafc, straight ? 0.88 : isRetracting ? 0.34 : 0.5);
          g.lineBetween(-barLen * 0.28, -0.35, barLen * 0.28, -0.35);
        }

        g.restore();
      }

      prevX = px;
      prevY = py;
    }

    const tangentX = straight ? dx : tip.x - ctrlX;
    const tangentY = straight ? dy : tip.y - ctrlY;
    const headAngle = Math.atan2(tangentY, tangentX);

    if (isDamaged) {
      this.drawSeveredChainTip(g, tip, headAngle, hand, timeMs);
      return;
    }

    const latchAnim = isAnchored ? this.hookLatchAnim[hand] : null;
    const latchProgress = isAnchored
      ? latchAnim !== null
        ? Phaser.Math.Clamp(latchAnim.elapsed / latchAnim.duration, 0, 1)
        : 1
      : 0;
    const normalAngle = latchAnim !== null ? latchAnim.normalAngle : headAngle + Math.PI;
    this.drawHarpoonHead(
      g,
      tip,
      headAngle,
      accent,
      isAnchored,
      isTaut,
      isReeling,
      latchProgress,
      normalAngle,
      timeMs,
    );

    if (robot.shield.active && (hook.kind === 'anchored' || hook.kind === 'flying')) {
      const timeStep = Math.floor(timeMs / 42);
      const handSeed = hand === 'left' ? 1.3 : 4.7;
      const boltSegments = Math.max(5, Math.min(22, Math.ceil(dist / 26)));

      for (let bolt = 0; bolt < 2; bolt++) {
        const points: Phaser.Math.Vector2[] = [];
        const boltPhase = timeStep * (2.37 + bolt * 1.61) + handSeed + bolt * 3.1;
        const amp = bolt === 0 ? 7.5 : 5.5;

        for (let i = 0; i <= boltSegments; i++) {
          const t = i / boltSegments;
          const inv = 1 - t;
          const bx = straight
            ? shoulder.x + dx * t
            : inv * inv * shoulder.x + 2 * inv * t * ctrlX + t * t * tip.x;
          const by = straight
            ? shoulder.y + dy * t
            : inv * inv * shoulder.y + 2 * inv * t * ctrlY + t * t * tip.y;

          if (i === 0 || i === boltSegments) {
            points.push(new Phaser.Math.Vector2(bx, by));
          } else {
            const envelope = Math.sin(t * Math.PI);
            const jitter =
              Math.sin(i * 4.31 + boltPhase) * 0.65 +
              Math.sin(i * 9.73 - boltPhase * 1.43) * 0.35;
            const offset = jitter * amp * (0.45 + 0.55 * envelope);
            points.push(new Phaser.Math.Vector2(bx + perpX * offset, by + perpY * offset));
          }
        }

        g.lineStyle(2.2, 0x4cb8d8, 0.78);
        g.strokePoints(points, false, false);
        g.lineStyle(1.1, 0xe0f7fa, 0.95);
        g.strokePoints(points, false, false);
      }

      // Pulsing cyan-white electric corona ring around the grapple tip/anchor
      const coronaPulse = 0.65 + 0.35 * Math.sin(timeMs * 0.032 + handSeed);
      g.lineStyle(2.6, 0x4cb8d8, 0.42 * coronaPulse);
      g.strokeCircle(tip.x, tip.y, 12.5 + coronaPulse * 3.2);
      g.lineStyle(1.3, 0xe0f7fa, 0.9 * coronaPulse);
      g.strokeCircle(tip.x, tip.y, 8.8 + coronaPulse * 2);
    }
  }

  private drawSeveredChainTip(
    g: Phaser.GameObjects.Graphics,
    tip: Vec2,
    angle: number,
    hand: HookHand,
    timeMs: number,
  ): void {
    const seed = hand === 'left' ? 0.8 : 3.7;
    const pulse = 0.55 + 0.45 * Math.sin(timeMs * 0.022 + seed);

    g.save();
    g.translateCanvas(tip.x, tip.y);
    g.rotateCanvas(angle);

    // Smoldering hazard ember halo
    g.fillStyle(COLOR_HAZARD, 0.24 + 0.2 * pulse);
    g.fillCircle(0, 0, 7.2 + pulse * 2.2);

    // Jagged torn iron shackle halves
    g.lineStyle(1.9, 0x3e3a34, 0.96);
    g.lineBetween(-4.2, -2.6, 2.8, -4.4);
    g.lineBetween(-4.2, 2.6, 3.2, 4.0);
    g.lineStyle(1.3, 0xf59e0b, 0.92);
    g.lineBetween(-1.5, -2.2, 3.6, -4.1);
    g.lineBetween(-1.5, 2.2, 3.8, 3.6);
    g.lineBetween(0.2, 0, 4.6, -1.2);

    // Glowing cut-metal core
    g.fillStyle(0xf59e0b, 0.88);
    g.fillCircle(0.8, 0, 2.5);
    g.fillStyle(0xfef08a, 0.95 * pulse);
    g.fillCircle(1.0, 0, 1.3);

    // Flickering frayed sparks along the cut end
    for (let s = 0; s < 3; s++) {
      const sparkPhase = ((timeMs * 0.0045 + seed + s * 0.37) % 1);
      const spreadAngle = (s - 1) * 0.65 + Math.sin(timeMs * 0.015 + s * 2.1) * 0.25;
      const dist = 3.5 + sparkPhase * 9.5;
      const sx = Math.cos(spreadAngle) * dist;
      const sy = Math.sin(spreadAngle) * dist;
      const alpha = (1 - sparkPhase) * 0.92;
      g.fillStyle(s === 1 ? 0xf59e0b : COLOR_HAZARD, alpha);
      g.fillCircle(sx, sy, 1.6 * (1 - sparkPhase * 0.45));
    }

    g.restore();
  }

  private drawHarpoonHead(
    g: Phaser.GameObjects.Graphics,
    tip: Vec2,
    angle: number,
    color: number,
    isAnchored: boolean,
    isTaut: boolean,
    isReeling: boolean,
    latchProgress: number,
    normalAngle: number,
    timeMs: number,
  ): void {
    const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.028);

    if (isAnchored) {
      g.save();
      g.translateCanvas(tip.x, tip.y);
      g.rotateCanvas(angle);

      const socketAlpha = latchProgress < 0.15 ? 0.45 + (latchProgress / 0.15) * 0.55 : 1;
      const socketX = 2.6;

      for (let i = 0; i < 5; i++) {
        const crackAngle = -1.25 + i * 0.625 + (i % 2 === 0 ? 0.09 : -0.07);
        const midR = 7.2 + (i % 2) * 1.6;
        const endR = 11.8 + (i % 3) * 2.1;
        const bend = i % 2 === 0 ? 0.2 : -0.22;
        const mx = socketX + Math.cos(crackAngle) * midR;
        const my = Math.sin(crackAngle) * midR;
        const ex = socketX + Math.cos(crackAngle + bend) * endR;
        const ey = Math.sin(crackAngle + bend) * endR;
        g.lineStyle(2.1, 0x11100e, 0.85 * socketAlpha);
        g.lineBetween(socketX, 0, mx, my);
        g.lineBetween(mx, my, ex, ey);
        g.lineStyle(0.9, 0x7c7468, 0.55 * socketAlpha);
        g.lineBetween(socketX, 0, mx, my);
      }

      g.fillStyle(0x0c0b09, 0.9 * socketAlpha);
      g.fillEllipse(socketX, 0, 14.5, 16.8);
      g.fillStyle(0x1f1c18, 0.88 * socketAlpha);
      g.fillEllipse(socketX - 0.6, 0, 10.6, 12.6);
      g.lineStyle(1.3, 0x6b6358, 0.78 * socketAlpha);
      g.strokeEllipse(socketX, 0, 14.5, 16.8);

      g.lineStyle(1.3, isTaut ? color : COLOR_BRASS_MID, (isTaut ? 0.82 : 0.62) * socketAlpha);
      g.strokeCircle(socketX - 0.4, 0, 8.6);
      for (const toothSide of [-1, 1] as const) {
        g.fillStyle(0x3f3b35, 0.92 * socketAlpha);
        g.fillCircle(socketX + 1.2, toothSide * 8.2, 1.9);
        g.fillStyle(COLOR_BRASS_BRIGHT, 0.72 * socketAlpha);
        g.fillCircle(socketX + 1.2, toothSide * 8.2, 0.9);
      }

      if (latchProgress < 0.45) {
        const emberAlpha = 1 - latchProgress / 0.45;
        g.fillStyle(color, 0.42 * emberAlpha);
        g.fillCircle(socketX, 0, 9.5 * (0.7 + 0.3 * emberAlpha));
        g.fillStyle(COLOR_BRASS_BRIGHT, 0.7 * emberAlpha);
        g.fillCircle(socketX, 0, 5.2 * emberAlpha);
      }

      g.restore();

      if (latchProgress < 0.4) {
        const seamAlpha = 1 - latchProgress / 0.4;
        g.save();
        g.translateCanvas(tip.x, tip.y);
        g.rotateCanvas(normalAngle);
        g.lineStyle(2.4 * seamAlpha, COLOR_BRASS_BRIGHT, 0.85 * seamAlpha);
        g.lineBetween(0, -11.5, 0, 11.5);
        g.lineStyle(1.2 * seamAlpha, 0xffffff, 0.92 * seamAlpha);
        g.lineBetween(0, -7.5, 0, 7.5);
        g.restore();
      }
    }

    let slamOffset = 0;
    if (isAnchored && latchProgress < 1) {
      if (latchProgress < 0.18) {
        slamOffset = Math.sin((latchProgress / 0.18) * (Math.PI * 0.5)) * 7.5;
      } else if (latchProgress < 0.45) {
        const u = (latchProgress - 0.18) / 0.27;
        slamOffset = 7.5 - 10.5 * (0.5 - 0.5 * Math.cos(u * Math.PI));
      } else {
        const u = (latchProgress - 0.45) / 0.55;
        slamOffset = -3.0 * Math.pow(1 - u, 2) * Math.cos(u * Math.PI * 1.5);
      }
    }

    let clawDeploy = 0;
    if (isAnchored) {
      if (latchProgress >= 1) {
        clawDeploy = 1;
      } else {
        const clawT = Phaser.Math.Clamp((latchProgress - 0.06) / 0.44, 0, 1);
        const c1 = 2.1;
        const c3 = c1 + 1;
        const backEase = 1 + c3 * Math.pow(clawT - 1, 3) + c1 * Math.pow(clawT - 1, 2);
        clawDeploy = clawT <= 0 ? 0 : Math.min(1.18, backEase);
      }
    }

    g.save();
    g.translateCanvas(tip.x, tip.y);
    g.rotateCanvas(angle);
    if (slamOffset !== 0) {
      g.translateCanvas(slamOffset, 0);
    }

    if (isReeling) {
      g.fillStyle(0x22d3ee, 0.24 * pulse);
      g.fillCircle(0, 0, 14 + pulse * 3);
      g.lineStyle(2.2, 0x22d3ee, 0.88 * pulse);
      g.strokeCircle(0, 0, 11 + pulse * 2);
    } else if (isAnchored && isTaut) {
      g.lineStyle(1.8, color, 0.72);
      g.strokeCircle(0, 0, 10.5);
    }

    g.fillStyle(0x0f172a, 1);
    g.fillCircle(-11, 0, 3.6);
    g.lineStyle(1.7, isReeling ? 0x67e8f9 : 0x94a3b8, 0.96);
    g.strokeCircle(-11, 0, 3.6);

    g.fillStyle(0x334155, 1);
    g.fillRoundedRect(-9, -3.1, 5.2, 6.2, 1.4);
    g.lineStyle(1.1, 0xcbd5e1, 0.86);
    g.strokeRoundedRect(-9, -3.1, 5.2, 6.2, 1.4);

    const upperFluke = FLUKE_MORPH_VERTICES.map(
      ([cx, cy, ax, ay]) =>
        new Phaser.Math.Vector2(cx + (ax - cx) * clawDeploy, cy + (ay - cy) * clawDeploy),
    );

    const lowerFluke = upperFluke.map((p) => new Phaser.Math.Vector2(p.x, -p.y));
    const flukeFill = isReeling ? 0x164e63 : 0x1e293b;
    const flukeRim = isReeling ? 0x67e8f9 : isAnchored ? color : 0xcbd5e1;

    g.fillStyle(flukeFill, 1);
    g.fillPoints(upperFluke, true, true);
    g.fillPoints(lowerFluke, true, true);
    g.lineStyle(1.3, flukeRim, 0.95);
    g.strokePoints(upperFluke, true, true);
    g.strokePoints(lowerFluke, true, true);

    if (isAnchored && latchProgress < 0.35) {
      const hingeFlash = 1 - latchProgress / 0.35;
      const hingeGlowR = 2.4 + 3.0 * (1 - hingeFlash);
      for (const side of [-1, 1] as const) {
        g.fillStyle(COLOR_BRASS_BRIGHT, 0.82 * hingeFlash);
        g.fillCircle(-4.2, side * 2.6, hingeGlowR);
        g.fillCircle(2.2, side * 2.5, hingeGlowR * 0.85);
        g.fillStyle(0xffffff, 0.96 * hingeFlash);
        g.fillCircle(-4.2, side * 2.6, 1.7 * hingeFlash);
        g.fillCircle(2.2, side * 2.5, 1.4 * hingeFlash);
        g.lineStyle(1.3 * hingeFlash, 0xfff8e6, 0.9 * hingeFlash);
        g.lineBetween(-4.2, side * 2.6, -7.2, side * (6.2 + 2.5 * (1 - hingeFlash)));
      }
    }

    const spearShaft = [
      new Phaser.Math.Vector2(-5.2, -3.0),
      new Phaser.Math.Vector2(1.2, -2.5),
      new Phaser.Math.Vector2(9.8, 0),
      new Phaser.Math.Vector2(1.2, 2.5),
      new Phaser.Math.Vector2(-5.2, 3.0),
    ];
    const spearHighlight = [
      new Phaser.Math.Vector2(-4.8, -2.6),
      new Phaser.Math.Vector2(1.2, -2.1),
      new Phaser.Math.Vector2(9.2, 0),
      new Phaser.Math.Vector2(-4.8, 0),
    ];

    g.fillStyle(isReeling ? 0x0e7490 : 0x475569, 1);
    g.fillPoints(spearShaft, true, true);
    g.fillStyle(isReeling ? 0xbae6fd : 0x94a3b8, 0.72);
    g.fillPoints(spearHighlight, true, true);
    g.lineStyle(1.2, 0xf8fafc, 0.94);
    g.strokePoints(spearShaft, true, true);

    g.lineStyle(1, 0xe2e8f0, 0.78);
    g.lineBetween(-4.2, 0, 8.2, 0);

    g.fillStyle(0x0f172a, 1);
    g.fillCircle(-1.6, 0, 2.5);
    const diodeColor = isReeling ? 0x22d3ee : color;
    g.fillStyle(diodeColor, isReeling ? 0.8 + 0.2 * pulse : 0.96);
    g.fillCircle(-1.6, 0, 1.7);
    if (isAnchored || isReeling) {
      g.fillStyle(0xffffff, isReeling ? 0.95 * pulse : isTaut ? 0.95 : 0.65);
      g.fillCircle(-1.2, -0.35, 0.85);
    }

    g.restore();
  }

  private drawAimReticle(
    g: Phaser.GameObjects.Graphics,
    robot: RobotSnapshot,
    aimWorld: Vec2,
    phaseKind: WorldSnapshot['phase']['kind'],
  ): void {
    if (
      phaseKind === 'dead' ||
      phaseKind === 'dying' ||
      phaseKind === 'bossDying' ||
      phaseKind === 'propelling' ||
      phaseKind === 'cleared' ||
      phaseKind === 'bossIntro'
    ) {
      return;
    }
    const dirX = Math.cos(robot.aimAngle);
    const dirY = Math.sin(robot.aimAngle);
    const morphPose = this.getActiveCannonMorphPose(robot, phaseKind);
    const barrelExtend = 12 * morphPose.barrelExtend - 1.8 * morphPose.recoilKick;
    const startX = robot.position.x + dirX * (CANNON_MUZZLE_OFFSET + 6 + barrelExtend);
    const startY = robot.position.y + dirY * (CANNON_MUZZLE_OFFSET + 6 + barrelExtend);
    const dx = aimWorld.x - startX;
    const dy = aimWorld.y - startY;
    const dist = Math.hypot(dx, dy);

    if (dist > 14) {
      const dashLen = 8;
      const gapLen = 8;
      const ux = dx / dist;
      const uy = dy / dist;
      const maxLen = Math.min(dist - 10, 420);
      g.lineStyle(1.2, 0x9a9284, 0.35);
      for (let d = 0; d < maxLen; d += dashLen + gapLen) {
        const segEnd = Math.min(d + dashLen, maxLen);
        g.lineBetween(
          startX + ux * d,
          startY + uy * d,
          startX + ux * segEnd,
          startY + uy * segEnd,
        );
      }
    }

    const r = 9;
    g.lineStyle(1.5, COLOR_BRASS_BRIGHT, 0.85);
    g.strokeCircle(aimWorld.x, aimWorld.y, r);
    g.lineBetween(aimWorld.x - r - 4, aimWorld.y, aimWorld.x - r + 2, aimWorld.y);
    g.lineBetween(aimWorld.x + r - 2, aimWorld.y, aimWorld.x + r + 4, aimWorld.y);
    g.lineBetween(aimWorld.x, aimWorld.y - r - 4, aimWorld.x, aimWorld.y - r + 2);
    g.lineBetween(aimWorld.x, aimWorld.y + r - 2, aimWorld.x, aimWorld.y + r + 4);
  }

  private drawRobot(
    g: Phaser.GameObjects.Graphics,
    robot: RobotSnapshot,
    phase: RunPhase,
    timeMs: number,
  ): void {
    const { x, y } = robot.position;
    const r = robot.radius;
    const speed = Math.hypot(robot.velocity.x, robot.velocity.y);
    const cosA = Math.cos(robot.aimAngle);
    const sinA = Math.sin(robot.aimAngle);
    const perpX = -sinA;
    const perpY = cosA;
    const isPropelling = phase.kind === 'propelling';
    const isWalking = robot.walking.kind === 'walking';
    const thrustRatio = isPropelling ? Phaser.Math.Clamp(phase.thrustRatio, 0, 1) : 0;

    if (robot.walking.kind === 'walking') {
      this.drawRobotWalkingLegs(g, robot.position, r, robot.walking.surfaceAngle, robot.walking.stridePhase);
    }

    // Subtle maneuvering steam/rcs jets during normal movement
    const nozzleBack = r * 0.94;
    const nozzleSpread = 6.2;
    if (!isPropelling && !isWalking && speed > 30) {
      const vx = -robot.velocity.x / speed;
      const vy = -robot.velocity.y / speed;
      const sideX = -vy;
      const sideY = vx;
      const intensity = Math.min(1, speed / 340);
      const flicker = Math.sin(timeMs * 0.045) * 2.2;
      const flameLen = 7 + intensity * 13 + flicker;
      const halfW = 2.8 + intensity * 1.8;

      const nozzleOffsets: readonly number[] = [-nozzleSpread, nozzleSpread];
      for (const offset of nozzleOffsets) {
        const nx = x - cosA * nozzleBack + perpX * offset;
        const ny = y - sinA * nozzleBack + perpY * offset;
        const tipX = nx + vx * flameLen;
        const tipY = ny + vy * flameLen;
        const coreTipX = nx + vx * (flameLen * 0.56);
        const coreTipY = ny + vy * (flameLen * 0.56);

        g.fillStyle(COLOR_RIGHT_HOOK, 0.36 * intensity);
        g.fillTriangle(
          tipX,
          tipY,
          nx + sideX * halfW,
          ny + sideY * halfW,
          nx - sideX * halfW,
          ny - sideY * halfW,
        );
        g.fillStyle(0xf6cf88, 0.72 * intensity);
        g.fillTriangle(
          coreTipX,
          coreTipY,
          nx + sideX * (halfW * 0.48),
          ny + sideY * (halfW * 0.48),
          nx - sideX * (halfW * 0.48),
          ny - sideY * (halfW * 0.48),
        );
      }
    }

    // Reload / ready indicator ring around hull
    const readyRatio =
      robot.cannonCooldownMaxMs > 0
        ? Math.max(0, Math.min(1, 1 - robot.cannonCooldownMs / robot.cannonCooldownMaxMs))
        : 1;
    const ringRadius = r + 5;
    if (!isPropelling) {
      if (readyRatio < 1) {
        g.lineStyle(2.2, 0x3b352e, 0.6);
        g.strokeCircle(x, y, ringRadius);
        g.lineStyle(2.4, COLOR_RIGHT_HOOK, 0.9);
        g.beginPath();
        g.arc(
          x,
          y,
          ringRadius,
          -Math.PI / 2,
          -Math.PI / 2 + readyRatio * Phaser.Math.TAU,
          false,
        );
        g.strokePath();
      } else {
        g.lineStyle(1.4, COLOR_BRASS_BRIGHT, 0.35);
        g.strokeCircle(x, y, ringRadius);
      }
    }

    const leftShoulder = computeShoulderWorldPosition(robot.position, robot.aimAngle, 'left');
    const rightShoulder = computeShoulderWorldPosition(robot.position, robot.aimAngle, 'right');

    const charge = robot.cannonCharge;
    const pose = this.getActiveCannonMorphPose(robot, phase.kind);
    const barrelEnd = CANNON_MUZZLE_OFFSET + 2 + 12 * pose.barrelExtend - 1.8 * pose.recoilKick;

    // RIG-09 "PENDULUM": 1960s deep-sea bathyscaphe + heavy salvage tug
    // Bulbous riveted ovoid-spherical pressure hull with NO wings and NO pointy nose
    g.save();
    g.translateCanvas(x, y);
    g.rotateCanvas(robot.aimAngle);

    // Bolted shoulder winch mounting gussets connecting pressure hull to both shoulder pods
    for (const side of [-1, 1] as const) {
      const gussetY = side * (r * 0.56);
      const gussetPoly = [
        new Phaser.Math.Vector2(-r * 0.34, gussetY - side * 3.2),
        new Phaser.Math.Vector2(r * 0.24, gussetY - side * 2.4),
        new Phaser.Math.Vector2(r * 0.16, gussetY + side * 4.4),
        new Phaser.Math.Vector2(-r * 0.24, gussetY + side * 4.4),
      ];
      g.fillStyle(0x24211d, 1);
      g.fillPoints(gussetPoly, true, true);
      g.lineStyle(1.3, COLOR_BRASS_MID, 0.9);
      g.strokePoints(gussetPoly, true, true);
      g.fillStyle(COLOR_BRASS_DARK, 0.95);
      g.fillRect(-r * 0.18, gussetY + side * 0.6 - 1.2, r * 0.3, 2.4);
      g.fillStyle(0x1b1814, 0.92);
      g.fillCircle(-r * 0.12, gussetY + side * 2.2, 1.1);
      g.fillCircle(r * 0.08, gussetY + side * 2.2, 1.1);
    }

    // Bolted rear hydro-ballast tank housing (rounded, no wings)
    g.fillStyle(0x28241f, 1);
    g.fillRoundedRect(-r * 1.12, -10.5, r * 0.56, 21, 4.5);
    g.lineStyle(1.4, 0x595247, 0.9);
    g.strokeRoundedRect(-r * 1.12, -10.5, r * 0.56, 21, 4.5);
    g.lineStyle(1.1, 0x24211d, 0.95);
    g.strokeRoundedRect(-r * 1.14, -10.9, r * 0.6, 21.8, 4.8);

    // Brass hydro-ballast retention straps
    g.fillStyle(COLOR_BRASS_DARK, 0.95);
    g.fillRect(-r * 0.97, -10.2, 2.6, 20.4);
    g.fillRect(-r * 0.74, -10.2, 2.2, 20.4);
    g.fillStyle(COLOR_BRASS_MID, 0.8);
    g.fillRect(-r * 0.96, -10.2, 1.0, 20.4);

    // Dual rear exhaust louver slots aligned with RCS nozzles
    for (const louverY of [-6.2, 6.2] as const) {
      g.fillStyle(0x161412, 1);
      g.fillRoundedRect(-r * 1.14, louverY - 2.4, 3.6, 4.8, 1.1);
      g.lineStyle(1.0, 0x595247, 0.88);
      g.strokeRoundedRect(-r * 1.14, louverY - 2.4, 3.6, 4.8, 1.1);
    }

    // Rear ballast perimeter rivets
    g.fillStyle(0x1b1814, 0.92);
    for (const [bx, by] of [
      [-r * 1.04, -8.0],
      [-r * 1.04, 8.0],
      [-r * 0.84, -8.2],
      [-r * 0.84, 8.2],
    ] as const) {
      g.fillCircle(bx, by, 1.05);
    }

    // Heavy riveted cast-iron bathyscaphe pressure sphere (outer collar -> main shell -> sunlit bevel)
    g.fillStyle(0x24211d, 1);
    g.fillEllipse(-r * 0.04, 0, r * 2.08, r * 1.96);

    g.fillStyle(0x3e3a34, 1);
    g.fillEllipse(-r * 0.03, 0, r * 1.92, r * 1.82);

    // Sunlit upper-left cast-iron bevel
    g.fillStyle(0x595247, 0.78);
    g.fillEllipse(-r * 0.14, -r * 0.22, r * 1.38, r * 1.08);
    g.lineStyle(1.2, 0x595247, 0.65);
    g.beginPath();
    g.arc(-r * 0.03, 0, r * 0.84, Math.PI * 0.95, Math.PI * 1.62, false);
    g.strokePath();

    // Field-welded asymmetrical heat plates: upper-left ochre patch + lower-right oxidized-iron plate
    const ochrePatch = [
      new Phaser.Math.Vector2(-r * 0.7, -r * 0.56),
      new Phaser.Math.Vector2(-r * 0.02, -r * 0.72),
      new Phaser.Math.Vector2(r * 0.08, -r * 0.24),
      new Phaser.Math.Vector2(-r * 0.74, -r * 0.14),
    ];
    g.fillStyle(0x7d5d33, 0.94);
    g.fillPoints(ochrePatch, true, true);
    const ochreBevel = [
      new Phaser.Math.Vector2(-r * 0.64, -r * 0.52),
      new Phaser.Math.Vector2(-r * 0.06, -r * 0.64),
      new Phaser.Math.Vector2(-r * 0.02, -r * 0.44),
      new Phaser.Math.Vector2(-r * 0.66, -r * 0.36),
    ];
    g.fillStyle(0x87673e, 0.86);
    g.fillPoints(ochreBevel, true, true);
    g.lineStyle(1.3, 0x211e1a, 0.92);
    g.strokePoints(ochrePatch, true, true);

    const ironPatch = [
      new Phaser.Math.Vector2(-r * 0.62, r * 0.18),
      new Phaser.Math.Vector2(r * 0.16, r * 0.26),
      new Phaser.Math.Vector2(r * 0.02, r * 0.68),
      new Phaser.Math.Vector2(-r * 0.68, r * 0.54),
    ];
    g.fillStyle(0x4d3c2e, 0.94);
    g.fillPoints(ironPatch, true, true);
    g.lineStyle(1.3, 0x211e1a, 0.9);
    g.strokePoints(ironPatch, true, true);

    // Thick tarnished-brass equatorial waist band & vertical bulkhead seam
    g.lineStyle(2.6, COLOR_BRASS_MID, 0.95);
    g.strokeEllipse(-r * 0.03, 0, r * 1.92, r * 1.82);
    g.lineStyle(1.1, COLOR_BRASS_BRIGHT, 0.86);
    g.strokeEllipse(-r * 0.03, 0, r * 1.82, r * 1.72);

    g.lineStyle(1.4, 0x211e1a, 0.82);
    g.lineBetween(-r * 0.36, -r * 0.84, -r * 0.36, r * 0.84);
    g.lineStyle(1.1, COLOR_BRASS_DARK, 0.72);
    g.lineBetween(-r * 0.31, -r * 0.82, -r * 0.31, r * 0.82);

    // Corner heat-plate and perimeter rivets
    const rivetPositions: readonly [number, number][] = [
      [-r * 0.62, -r * 0.48],
      [-r * 0.1, -r * 0.6],
      [-r * 0.02, -r * 0.32],
      [-r * 0.64, -r * 0.24],
      [-r * 0.56, r * 0.26],
      [r * 0.06, r * 0.34],
      [-r * 0.04, r * 0.58],
      [-r * 0.58, r * 0.48],
      [-r * 0.78, -r * 0.08],
      [-r * 0.78, r * 0.08],
    ];
    g.fillStyle(0x1b1814, 0.94);
    for (const [rx, ry] of rivetPositions) {
      g.fillCircle(rx, ry, 1.25);
    }

    // Deep-sea bathyscaphe amber observation cupola with riveted brass bezel and guard bars
    const vpX = r * 0.2;
    g.fillStyle(0x1b1814, 1);
    g.fillCircle(vpX, 0, 8.4);
    g.fillStyle(COLOR_BRASS_DARK, 1);
    g.fillCircle(vpX, 0, 7.8);
    g.lineStyle(1.8, COLOR_BRASS_BRIGHT, 0.96);
    g.strokeCircle(vpX, 0, 7.1);

    // 6 bezel bolts around the cupola ring
    g.fillStyle(0x1b1814, 0.92);
    for (let i = 0; i < 6; i++) {
      const boltAngle = (i / 6) * Phaser.Math.TAU + Math.PI / 6;
      g.fillCircle(vpX + Math.cos(boltAngle) * 7.2, Math.sin(boltAngle) * 7.2, 0.95);
    }

    // Multi-stop amber glass dome (#c98f3a -> #f2d08a -> #fff8e6)
    g.fillStyle(0x4a2f15, 1);
    g.fillCircle(vpX, 0, 5.8);
    g.fillStyle(0xc98f3a, 0.95);
    g.fillCircle(vpX + 0.35, 0, 5.2);
    g.fillStyle(0xf2d08a, 0.88);
    g.fillEllipse(vpX + 1.1, -1.1, 5.4, 4.5);
    g.fillStyle(0xfff8e6, 0.96);
    g.fillCircle(vpX + 2.1, -2.0, 1.45);

    // Subtle crossed brass viewport guard bars
    g.lineStyle(0.95, COLOR_BRASS_DARK, 0.78);
    g.lineBetween(vpX - 5.2, 0, vpX + 5.2, 0);
    g.lineBetween(vpX, -5.2, vpX, 5.2);
    g.lineStyle(0.6, COLOR_BRASS_MID, 0.55);
    g.lineBetween(vpX - 4.8, -0.35, vpX + 4.8, -0.35);

    const collarX = r * 0.56;
    const barrelStart = r * 0.68;
    const barrelLen = Math.max(9, barrelEnd - barrelStart);
    const collarHalfH = 6.4 + 2.6 * pose.collarExpand;
    const collarW = 7.5 + 1.8 * pose.collarExpand;
    const barrelHalfH = 5.2 + 3.8 * pose.barrelExtend;
    const overloadActive =
      charge.tier === 'overload' || (charge.canOverload && charge.overloadRatio > 0);

    g.fillStyle(0x26221e, 1);
    g.fillRoundedRect(collarX, -collarHalfH, collarW, collarHalfH * 2, 2.2);
    g.lineStyle(1.3, pose.collarExpand > 0.25 ? COLOR_BRASS_BRIGHT : COLOR_BRASS_MID, 0.94);
    g.strokeRoundedRect(collarX, -collarHalfH, collarW, collarHalfH * 2, 2.2);
    if (pose.collarExpand > 0.15) {
      const lockAlpha = Phaser.Math.Clamp((pose.collarExpand - 0.15) / 0.35, 0, 1);
      g.fillStyle(COLOR_BRASS_BRIGHT, 0.9 * lockAlpha);
      g.fillCircle(collarX + collarW * 0.48, -(collarHalfH - 2.1), 1.25);
      g.fillCircle(collarX + collarW * 0.48, collarHalfH - 2.1, 1.25);
    }
    if (pose.lockFlash > 0.01) {
      g.lineStyle(2.0, COLOR_BRASS_BRIGHT, 0.85 * pose.lockFlash);
      g.strokeRoundedRect(collarX - 0.8, -(collarHalfH + 0.8), collarW + 1.6, (collarHalfH + 0.8) * 2, 2.6);
      g.lineStyle(1.2, COLOR_HEAVY_SEAM, 0.72 * pose.lockFlash);
      g.strokeRoundedRect(collarX - 1.6, -(collarHalfH + 1.6), collarW + 3.2, (collarHalfH + 1.6) * 2, 3.0);
    }

    g.fillStyle(0x2e2b27, 1);
    g.fillRoundedRect(barrelStart, -barrelHalfH, barrelLen, barrelHalfH * 2, 1.8 + 0.5 * pose.barrelExtend);
    g.lineStyle(1.2 + 0.3 * Math.min(1, pose.barrelExtend), 0x706a60, 0.92);
    g.strokeRoundedRect(barrelStart, -barrelHalfH, barrelLen, barrelHalfH * 2, 1.8 + 0.5 * pose.barrelExtend);

    g.fillStyle(COLOR_BRASS_MID, 0.92);
    g.fillRect(barrelStart + 2.4, -(barrelHalfH + 0.4), 2.4, (barrelHalfH + 0.4) * 2);
    if (pose.shroudOpen < 0.35) {
      g.fillStyle(COLOR_BRASS_MID, 0.92 * (1 - pose.shroudOpen / 0.35));
      g.fillRect(barrelStart + barrelLen * 0.56, -(barrelHalfH + 0.4), 2.2, (barrelHalfH + 0.4) * 2);
    }

    if (pose.shroudOpen > 0.04 || pose.barrelExtend > 0.04) {
      const bayVis = Phaser.Math.Clamp(Math.max(pose.shroudOpen, pose.barrelExtend) / 0.45, 0, 1);
      const coilBayStart = barrelStart + 5.2;
      const coilBayEnd = barrelEnd - (4.6 + 2.4 * pose.muzzleFlare);
      const coilBayW = Math.max(4, coilBayEnd - coilBayStart);
      const coilBayHalfH = barrelHalfH * 0.68;

      g.fillStyle(0x13110f, 0.94 * bayVis);
      g.fillRoundedRect(coilBayStart, -coilBayHalfH, coilBayW, coilBayHalfH * 2, 1.4);

      const coilFreq = overloadActive ? 0.032 + 0.026 * charge.overloadRatio : 0.01;
      for (let i = 0; i < 3; i++) {
        const cx = coilBayStart + ((i + 0.5) / 3) * coilBayW;
        const ignite = pose.coilIgnition[i] ?? 0;
        const wave = 0.58 + 0.42 * Math.sin(timeMs * coilFreq - i * 1.15);
        let coilColor = i === 1 ? 0xf6cf88 : COLOR_LEFT_HOOK;
        if (charge.tier === 'overload') {
          coilColor = i === 1 ? COLOR_HEAVY_SEAM : 0x67e8f9;
        } else if (charge.canOverload && charge.overloadRatio > 0) {
          coilColor = i === 1 && charge.overloadRatio > 0.45 ? COLOR_HEAVY_SEAM : 0x22d3ee;
        } else if (charge.tier !== 'none') {
          coilColor = i === 1 ? COLOR_RIGHT_HOOK : 0x67e8f9;
        }

        const barHalfH = Math.max(2.5, coilBayHalfH - 1.1);
        if (ignite > 0.01) {
          g.fillStyle(coilColor, (0.34 + 0.24 * charge.overloadRatio) * ignite * wave);
          g.fillRect(cx - 2.6, -barHalfH - 0.5, 5.2, (barHalfH + 0.5) * 2);
          g.fillStyle(coilColor, (0.76 + 0.24 * wave) * ignite);
          g.fillRoundedRect(cx - 1.35, -barHalfH, 2.7, barHalfH * 2, 1);
          g.fillStyle(0xffffff, (0.42 + 0.52 * charge.overloadRatio) * ignite * wave);
          g.fillRect(cx - 0.6, -barHalfH * 0.68, 1.2, barHalfH * 1.36);
        } else {
          g.fillStyle(0x2a2723, 0.85 * bayVis);
          g.fillRoundedRect(cx - 1.25, -barHalfH, 2.5, barHalfH * 2, 1);
        }

        g.fillStyle(COLOR_BRASS_DARK, 0.92 * bayVis);
        g.fillRect(cx - 1.7, -coilBayHalfH - 0.6, 3.4, 1.6);
        g.fillRect(cx - 1.7, coilBayHalfH - 1.0, 3.4, 1.6);
      }
    }

    let conduitColor = COLOR_LEFT_HOOK;
    let conduitAlpha = readyRatio >= 1 ? 0.68 : 0.32;
    if (isPropelling && thrustRatio > 0.02) {
      conduitColor = COLOR_RIGHT_HOOK;
      conduitAlpha = 0.7 + 0.3 * thrustRatio;
    } else if (overloadActive) {
      const overloadPulse = 0.7 + 0.3 * Math.sin(timeMs * 0.045);
      conduitColor = charge.tier === 'overload' ? COLOR_HEAVY_SEAM : COLOR_LEFT_HOOK;
      conduitAlpha = 0.88 * overloadPulse;
    } else if (charge.tier !== 'none') {
      conduitColor = charge.normalRatio >= 1 ? 0xf6cf88 : COLOR_RIGHT_HOOK;
      conduitAlpha = 0.68 + 0.32 * charge.normalRatio;
    }
    g.fillStyle(0x141210, 0.96);
    g.fillRect(barrelStart, -1.9, barrelLen, 3.8);
    g.fillStyle(conduitColor, conduitAlpha);
    g.fillRect(barrelStart + 0.5, -1.2, barrelLen - 1, 2.4);

    if (pose.shroudOpen > 0.02) {
      const shroudAlpha = Phaser.Math.Clamp(pose.shroudOpen / 0.24, 0, 1);
      const shroudStart = barrelStart + 1.8;
      const shroudEnd = barrelEnd - (4.6 + 2.2 * pose.muzzleFlare);
      const shroudSpan = Math.max(7.5, shroudEnd - shroudStart);
      const shroudCenterY = 5.5 + 3.2 * pose.shroudOpen;
      const shroudThick = 3.0 + 1.0 * Math.min(1.16, pose.shroudOpen);

      for (const side of [-1, 1] as const) {
        const innerY = side * (shroudCenterY - shroudThick * 0.5);
        const outerY = side * (shroudCenterY + shroudThick * 0.5);
        const strutBaseY = side * Math.max(2.5, barrelHalfH * 0.52);

        g.lineStyle(1.6, COLOR_BRASS_MID, 0.9 * shroudAlpha);
        g.lineBetween(shroudStart + shroudSpan * 0.24, strutBaseY, shroudStart + shroudSpan * 0.24, innerY);
        g.lineBetween(shroudStart + shroudSpan * 0.74, strutBaseY, shroudStart + shroudSpan * 0.74, innerY);

        const shroudPoly = [
          new Phaser.Math.Vector2(shroudStart, innerY),
          new Phaser.Math.Vector2(shroudStart + 2.2, outerY),
          new Phaser.Math.Vector2(shroudEnd - 1.6, outerY),
          new Phaser.Math.Vector2(shroudEnd + 1.2, innerY),
        ];
        g.fillStyle(0x3a352e, 0.98 * shroudAlpha);
        g.fillPoints(shroudPoly, true, true);
        g.lineStyle(1.1, 0x1b1814, 0.88 * shroudAlpha);
        g.strokePoints(shroudPoly, true, true);
        g.lineStyle(1.8, COLOR_BRASS_BRIGHT, 0.96 * shroudAlpha);
        g.lineBetween(shroudStart + 2.2, outerY, shroudEnd - 1.6, outerY);

        const pipColor =
          charge.tier === 'overload' ? COLOR_HEAVY_SEAM : overloadActive ? 0x67e8f9 : COLOR_LEFT_HOOK;
        g.fillStyle(pipColor, 0.9 * shroudAlpha);
        g.fillCircle(shroudEnd - 2.6, side * shroudCenterY, 1.25);
      }
    }

    const muzzleW = 4.2 + 3.2 * pose.muzzleFlare;
    const muzzleHalfH = 6.2 + 4.4 * pose.muzzleFlare;
    const muzzleLeft = barrelEnd - muzzleW + 0.6;
    g.fillStyle(0x3e3a34, 1);
    g.fillRoundedRect(muzzleLeft, -muzzleHalfH, muzzleW, muzzleHalfH * 2, 1.5 + 0.4 * pose.muzzleFlare);
    g.lineStyle(1.2 + 0.35 * Math.min(1, pose.muzzleFlare), COLOR_BRASS_BRIGHT, 0.95);
    g.strokeRoundedRect(muzzleLeft, -muzzleHalfH, muzzleW, muzzleHalfH * 2, 1.5 + 0.4 * pose.muzzleFlare);
    if (pose.lockFlash > 0.01) {
      g.lineStyle(2.1, COLOR_BRASS_BRIGHT, 0.88 * pose.lockFlash);
      g.strokeRoundedRect(
        muzzleLeft - 0.9,
        -(muzzleHalfH + 0.9),
        muzzleW + 1.8,
        (muzzleHalfH + 0.9) * 2,
        2.1,
      );
      g.lineStyle(1.3, COLOR_HEAVY_SEAM, 0.82 * pose.lockFlash);
      g.strokeRoundedRect(
        muzzleLeft - 1.8,
        -(muzzleHalfH + 1.8),
        muzzleW + 3.6,
        (muzzleHalfH + 1.8) * 2,
        2.6,
      );
    }

    if (pose.muzzleFlare > 0.14) {
      const ventAlpha = Phaser.Math.Clamp((pose.muzzleFlare - 0.14) / 0.35, 0, 1);
      const ventGlow = overloadActive ? COLOR_HEAVY_SEAM : COLOR_LEFT_HOOK;
      const ventPulse = 0.62 + 0.38 * Math.sin(timeMs * (overloadActive ? 0.04 : 0.014));
      for (const side of [-1, 1] as const) {
        const vy = side * (muzzleHalfH - 2.4) - 1.0;
        g.fillStyle(0x12100e, 0.96 * ventAlpha);
        g.fillRect(muzzleLeft + 1.1, vy, Math.max(2.2, muzzleW - 2.4), 2.0);
        g.fillStyle(ventGlow, (0.62 + 0.35 * charge.overloadRatio) * ventAlpha * ventPulse);
        g.fillRect(muzzleLeft + 1.5, vy + 0.4, Math.max(1.4, muzzleW - 3.2), 1.2);
      }
    }

    const boreHalfH = 3.2 + 2.0 * pose.muzzleFlare;
    const boreW = 2.4 + 0.8 * pose.muzzleFlare;
    const boreX = barrelEnd - 1.6 - 0.8 * pose.muzzleFlare;
    g.fillStyle(0x0f0e0c, 1);
    g.fillRect(boreX, -boreHalfH, boreW, boreHalfH * 2);
    if (pose.muzzleFlare > 0.08) {
      const borePulse = 0.68 + 0.32 * Math.sin(timeMs * (overloadActive ? 0.042 : 0.015));
      const boreAlpha =
        Phaser.Math.Clamp((pose.muzzleFlare - 0.08) / 0.4, 0, 1) *
        (0.58 + 0.42 * charge.overloadRatio) *
        borePulse;
      const boreColor =
        charge.tier === 'overload'
          ? COLOR_HEAVY_SEAM
          : charge.overloadRatio > 0
            ? 0x67e8f9
            : COLOR_LEFT_HOOK;
      g.fillStyle(boreColor, boreAlpha);
      g.fillRoundedRect(boreX + 0.35, -(boreHalfH - 0.8), boreW - 0.4, (boreHalfH - 0.8) * 2, 1.0);
      g.fillStyle(0xffffff, boreAlpha * (0.55 + 0.4 * charge.overloadRatio));
      g.fillRect(boreX + 0.7, -(boreHalfH * 0.45), Math.max(0.9, boreW - 1.1), boreHalfH * 0.9);
    }

    g.restore();

    this.drawShoulderPod(g, leftShoulder, robot.aimAngle, 'left', robot.hooks.left, timeMs);
    this.drawShoulderPod(g, rightShoulder, robot.aimAngle, 'right', robot.hooks.right, timeMs);

    const muzzleX = x + cosA * barrelEnd;
    const muzzleY = y + sinA * barrelEnd;

    if (!isPropelling && readyRatio >= 1 && robot.cannonCharge.tier === 'none') {
      g.fillStyle(0xf6cf88, 0.82);
      g.fillCircle(muzzleX, muzzleY, 2.3);
    }

    if (!isPropelling && charge.tier !== 'none') {
      const chargePulse = 0.75 + 0.25 * Math.sin(timeMs * 0.03);
      const normalColor = charge.normalRatio >= 1 ? 0xf6cf88 : COLOR_RIGHT_HOOK;
      const chargeRingR = r + 9;

      g.lineStyle(2.6, normalColor, 0.9 * chargePulse);
      g.beginPath();
      g.arc(
        x,
        y,
        chargeRingR,
        -Math.PI / 2,
        -Math.PI / 2 + charge.normalRatio * Phaser.Math.TAU,
        false,
      );
      g.strokePath();

      const orbRadius = 3 + charge.normalRatio * 5.5 + charge.overloadRatio * 4.5;
      g.fillStyle(normalColor, 0.35 * chargePulse);
      g.fillCircle(muzzleX, muzzleY, orbRadius * 1.9);
      g.fillStyle(0xffffff, 0.92);
      g.fillCircle(muzzleX, muzzleY, orbRadius * 0.72);

      if (charge.canOverload && charge.overloadRatio > 0) {
        const overloadPulse = 0.65 + 0.35 * Math.sin(timeMs * 0.045);
        const isFullOverload = charge.tier === 'overload';
        const overloadRingR = r + 13.5 + (isFullOverload ? overloadPulse * 2.5 : 0);

        g.lineStyle(isFullOverload ? 3.2 : 2.4, COLOR_LEFT_HOOK, 0.92 * overloadPulse);
        g.beginPath();
        g.arc(
          x,
          y,
          overloadRingR,
          -Math.PI / 2,
          -Math.PI / 2 + charge.overloadRatio * Phaser.Math.TAU,
          false,
        );
        g.strokePath();

        if (isFullOverload) {
          g.lineStyle(2.2, COLOR_HEAVY_SEAM, 0.85 * overloadPulse);
          g.strokeCircle(x, y, overloadRingR + 3.5);
          g.fillStyle(COLOR_LEFT_HOOK, 0.35 * overloadPulse);
          g.fillCircle(muzzleX, muzzleY, orbRadius * 2.5);
          g.lineStyle(2, COLOR_HEAVY_SEAM, 0.9 * overloadPulse);
          g.strokeCircle(muzzleX, muzzleY, orbRadius * 1.65);
        }

        const shoulders: readonly Vec2[] = [leftShoulder, rightShoulder];
        for (let s = 0; s < shoulders.length; s++) {
          const sh = shoulders[s];
          if (!sh) {
            continue;
          }
          const midArcX =
            (sh.x + muzzleX) * 0.5 +
            perpX * (s === 0 ? -1 : 1) * (8 + Math.sin(timeMs * 0.05 + s * 2.1) * 5);
          const midArcY =
            (sh.y + muzzleY) * 0.5 +
            perpY * (s === 0 ? -1 : 1) * (8 + Math.cos(timeMs * 0.05 + s * 2.1) * 5);
          g.lineStyle(
            isFullOverload ? 2.6 : 1.8,
            s === 0 ? COLOR_LEFT_HOOK : COLOR_HEAVY_SEAM,
            0.85 * overloadPulse,
          );
          g.lineBetween(sh.x, sh.y, midArcX, midArcY);
          g.lineBetween(midArcX, midArcY, muzzleX, muzzleY);
        }
      }
    }

    if (!isPropelling) {
      this.drawRobotShield(g, robot, timeMs);
    }
  }

  private getActiveCannonMorphPose(
    robot: RobotSnapshot,
    phaseKind: RunPhase['kind'],
  ): CannonMorphPose {
    if (phaseKind === 'propelling') {
      return evaluateCannonMorphPose(createCannonMorphState(), 0);
    }
    return evaluateCannonMorphPose(
      this.cannonMorph,
      robot.cannonCharge.canOverload ? robot.cannonCharge.overloadRatio : 0,
    );
  }

  private emitOverloadDeploySparks(robot: RobotSnapshot): void {
    const cosA = Math.cos(robot.aimAngle);
    const sinA = Math.sin(robot.aimAngle);
    const perpX = -sinA;
    const perpY = cosA;
    const collarDist = robot.radius * 0.72;
    const collarPos: Vec2 = {
      x: robot.position.x + cosA * collarDist,
      y: robot.position.y + sinA * collarDist,
    };

    for (const side of [-1, 1] as const) {
      const ventDir: Vec2 = {
        x: cosA * 0.35 + perpX * side,
        y: sinA * 0.35 + perpY * side,
      };
      this.spawnSparks(collarPos, ventDir, COLOR_BRASS_BRIGHT, 5, 135, 0.22);
      this.spawnSparks(collarPos, ventDir, 0x67e8f9, 4, 165, 0.24);
    }

    this.particles.push({
      kind: 'ring',
      x: collarPos.x,
      y: collarPos.y,
      startRadius: 5,
      endRadius: 22,
      color: COLOR_LEFT_HOOK,
      age: 0,
      maxAge: 0.22,
    });
  }

  private emitOverloadLockSparks(robot: RobotSnapshot): void {
    const cosA = Math.cos(robot.aimAngle);
    const sinA = Math.sin(robot.aimAngle);
    const perpX = -sinA;
    const perpY = cosA;
    const muzzleDist = CANNON_MUZZLE_OFFSET + 14;
    const muzzlePos: Vec2 = {
      x: robot.position.x + cosA * muzzleDist,
      y: robot.position.y + sinA * muzzleDist,
    };

    for (const side of [-1, 1] as const) {
      const ventDir: Vec2 = {
        x: cosA * 0.28 + perpX * side,
        y: sinA * 0.28 + perpY * side,
      };
      this.spawnSparks(muzzlePos, ventDir, COLOR_BRASS_BRIGHT, 5, 150, 0.2);
      this.spawnSparks(muzzlePos, ventDir, COLOR_HEAVY_SEAM, 5, 180, 0.22);
    }

    this.particles.push({
      kind: 'ring',
      x: muzzlePos.x,
      y: muzzlePos.y,
      startRadius: 4,
      endRadius: 20,
      color: COLOR_HEAVY_SEAM,
      age: 0,
      maxAge: 0.2,
    });
  }

  private drawRobotWalkingLegs(
    g: Phaser.GameObjects.Graphics,
    position: Vec2,
    radius: number,
    surfaceAngle: number,
    stridePhase: number,
  ): void {
    g.save();
    g.translateCanvas(position.x, position.y);
    g.rotateCanvas(surfaceAngle + Math.PI);

    const legs: readonly { readonly y: number; readonly stride: number }[] = [
      { y: -radius * 0.56, stride: 0 },
      { y: 0, stride: Math.PI * 0.67 },
      { y: radius * 0.56, stride: Math.PI * 1.34 },
    ];
    for (const leg of legs) {
      const swing = Math.sin(stridePhase + leg.stride) * (radius * 0.2);
      const lift = Math.max(0, Math.cos(stridePhase + leg.stride)) * (radius * 0.14);
      const hipX = radius * 0.35;
      const hipY = leg.y * 0.72;
      const kneeX = radius * 0.84 - lift * 0.4;
      const kneeY = leg.y * 1.15 + swing * 0.5;
      const footX = radius * 1.06 - lift;
      const footY = leg.y * 1.24 + swing;

      g.lineStyle(3.0, 0x26221e, 0.98);
      g.lineBetween(hipX, hipY, kneeX, kneeY);
      g.lineStyle(2.2, COLOR_BRASS_MID, 0.95);
      g.lineBetween(kneeX, kneeY, footX, footY);
      g.fillStyle(COLOR_BRASS_BRIGHT, 0.96);
      g.fillCircle(kneeX, kneeY, 2.2);
      g.fillStyle(COLOR_LEFT_HOOK, 0.92);
      g.fillCircle(footX, footY, 2.1);
    }

    g.restore();
  }

  private drawRobotShield(
    g: Phaser.GameObjects.Graphics,
    robot: RobotSnapshot,
    timeMs: number,
  ): void {
    const { x, y } = robot.position;
    const shield = robot.shield;
    const ratio = Phaser.Math.Clamp(shield.ratio, 0, 1);

    if (shield.active) {
      const pulse = 0.78 + 0.22 * Math.sin(timeMs * 0.022);
      const domeR = SHIELD_RADIUS;

      g.fillStyle(0x22d3ee, 0.14 * pulse);
      g.fillCircle(x, y, domeR);
      g.fillStyle(0x67e8f9, 0.08 * pulse);
      g.fillCircle(x, y, domeR * 0.82);

      g.lineStyle(3.2, 0x22d3ee, 0.28 * pulse);
      g.strokeCircle(x, y, domeR + 1.5);
      g.lineStyle(1.8, 0x67e8f9, 0.75 * pulse);
      g.strokeCircle(x, y, domeR);

      const spin = timeMs * 0.0018;
      const segCount = 6;
      const hexPts: Phaser.Math.Vector2[] = [];
      for (let i = 0; i < segCount; i++) {
        const a = spin + (i / segCount) * Phaser.Math.TAU;
        hexPts.push(
          new Phaser.Math.Vector2(x + Math.cos(a) * (domeR - 2.5), y + Math.sin(a) * (domeR - 2.5)),
        );
      }
      g.lineStyle(1.1, 0xbae6fd, 0.34 * pulse);
      g.strokePoints(hexPts, true, true);

      if (ratio > 0.01) {
        g.lineStyle(2.6, 0xe0f2fe, 0.92);
        g.beginPath();
        g.arc(
          x,
          y,
          domeR + 2.5,
          -Math.PI / 2,
          -Math.PI / 2 + ratio * Phaser.Math.TAU,
          false,
        );
        g.strokePath();
      }
      return;
    }

    if (shield.status === 'depleted' && ratio > 0.01) {
      const rechargeR = robot.radius + 8;
      g.lineStyle(1.4, 0x38bdf8, 0.28);
      g.beginPath();
      g.arc(
        x,
        y,
        rechargeR,
        -Math.PI / 2,
        -Math.PI / 2 + ratio * Phaser.Math.TAU,
        false,
      );
      g.strokePath();
    }
  }

  private drawShoulderPod(
    g: Phaser.GameObjects.Graphics,
    pos: Vec2,
    aimAngle: number,
    hand: HookHand,
    hook: HookState,
    timeMs: number,
  ): void {
    const accent = hookAccentColor(hand);
    const isDamaged = hook.kind === 'damaged';
    const isRetracting = hook.kind === 'retracting';
    const handDir = hand === 'left' ? -1 : 1;

    g.save();
    g.translateCanvas(pos.x, pos.y);
    g.rotateCanvas(aimAngle);

    // Cast-iron industrial winch-boom housing
    g.fillStyle(0x24201c, 1);
    g.fillRoundedRect(-6.2, -5.8, 12.4, 11.6, 3.0);
    g.lineStyle(
      1.4,
      isDamaged ? COLOR_HAZARD : isRetracting ? 0xd4a853 : COLOR_BRASS_BRIGHT,
      0.95,
    );
    g.strokeRoundedRect(-6.2, -5.8, 12.4, 11.6, 3.0);

    // Cable drum & brass collar
    g.fillStyle(0x3a342d, 1);
    g.fillCircle(0, 0, 3.8);
    g.lineStyle(
      1.6,
      isDamaged ? 0xf59e0b : isRetracting ? 0xd4a853 : accent,
      0.95,
    );
    g.strokeCircle(0, 0, 3.8);

    if (isDamaged) {
      const warnPulse = 0.55 + 0.45 * Math.sin(timeMs * 0.02);
      g.fillStyle(COLOR_HAZARD, 0.28 * warnPulse);
      g.fillCircle(0, 0, 5.2);
      const spin = -timeMs * 0.005 * handDir;
      g.lineStyle(1.1, 0xf59e0b, 0.92);
      for (let s = 0; s < 3; s++) {
        const a = spin + (s * Phaser.Math.TAU) / 3;
        g.lineBetween(0, 0, Math.cos(a) * 3.4, Math.sin(a) * 3.4);
      }
      g.fillStyle(COLOR_HAZARD, 0.95);
      g.fillCircle(0, 0, 1.3);
    } else if (isRetracting) {
      const spin = -timeMs * 0.011 * handDir;
      g.lineStyle(1.1, 0xf6cf88, 0.92);
      for (let s = 0; s < 3; s++) {
        const a = spin + (s * Phaser.Math.TAU) / 3;
        g.lineBetween(0, 0, Math.cos(a) * 3.4, Math.sin(a) * 3.4);
      }
      g.fillStyle(accent, 0.9);
      g.fillCircle(0, 0, 1.3);
    } else {
      g.fillStyle(accent, 0.95);
      g.fillCircle(0, 0, 1.6);
    }

    g.restore();

    if (hook.kind === 'damaged') {
      const progress =
        hook.totalMs > 0 ? Phaser.Math.Clamp(1 - hook.remainingMs / hook.totalMs, 0, 1) : 1;
      const warnPulse = 0.6 + 0.4 * Math.sin(timeMs * 0.018);
      const repairRingR = 8.6;

      g.lineStyle(2.0, 0x1e293b, 0.78);
      g.strokeCircle(pos.x, pos.y, repairRingR);
      g.lineStyle(1.2, COLOR_HAZARD, 0.45 * warnPulse);
      g.strokeCircle(pos.x, pos.y, repairRingR + 2.2);

      if (progress > 0.01) {
        g.lineStyle(2.2, 0xf59e0b, 0.95);
        g.beginPath();
        g.arc(
          pos.x,
          pos.y,
          repairRingR,
          -Math.PI / 2,
          -Math.PI / 2 + progress * Phaser.Math.TAU,
          false,
        );
        g.strokePath();
      }
    }
  }

  private drawProjectile(g: Phaser.GameObjects.Graphics, proj: ProjectileSnapshot): void {
    const speed = Math.hypot(proj.velocity.x, proj.velocity.y);

    if (proj.owner === 'enemy') {
      if (speed > 1) {
        const ux = proj.velocity.x / speed;
        const uy = proj.velocity.y / speed;
        g.lineStyle(proj.radius * 1.6, 0xef4444, 0.45);
        g.lineBetween(
          proj.position.x - ux * 24,
          proj.position.y - uy * 24,
          proj.position.x,
          proj.position.y,
        );
        g.lineStyle(proj.radius * 0.85, 0xf97316, 0.9);
        g.lineBetween(
          proj.position.x - ux * 12,
          proj.position.y - uy * 12,
          proj.position.x,
          proj.position.y,
        );
      }

      g.fillStyle(0xef4444, 0.4);
      g.fillCircle(proj.position.x, proj.position.y, proj.radius * 1.9);
      g.fillStyle(0xf87171, 0.95);
      g.fillCircle(proj.position.x, proj.position.y, proj.radius);
      g.fillStyle(0xfef2f2, 1);
      g.fillCircle(proj.position.x, proj.position.y, proj.radius * 0.5);
      return;
    }

    const tier = proj.chargeTier;

    if (tier === 'overload') {
      if (speed > 1) {
        const ux = proj.velocity.x / speed;
        const uy = proj.velocity.y / speed;
        g.lineStyle(proj.radius * 2.1, COLOR_OVERLOAD_ARC, 0.34);
        g.lineBetween(
          proj.position.x - ux * 54,
          proj.position.y - uy * 54,
          proj.position.x,
          proj.position.y,
        );
        g.lineStyle(proj.radius * 1.25, 0x22d3ee, 0.72);
        g.lineBetween(
          proj.position.x - ux * 36,
          proj.position.y - uy * 36,
          proj.position.x,
          proj.position.y,
        );
        g.lineStyle(proj.radius * 0.55, 0xffffff, 0.95);
        g.lineBetween(
          proj.position.x - ux * 18,
          proj.position.y - uy * 18,
          proj.position.x,
          proj.position.y,
        );
      }

      g.fillStyle(COLOR_OVERLOAD_ARC, 0.24);
      g.fillCircle(proj.position.x, proj.position.y, proj.radius * 2.2);
      g.fillStyle(0x22d3ee, 0.48);
      g.fillCircle(proj.position.x, proj.position.y, proj.radius * 1.45);
      g.lineStyle(2.2, COLOR_OVERLOAD_ARC, 0.85);
      g.strokeCircle(proj.position.x, proj.position.y, proj.radius * 1.65);
      g.lineStyle(1.8, 0x22d3ee, 0.92);
      g.strokeCircle(proj.position.x, proj.position.y, proj.radius * 1.15);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(proj.position.x, proj.position.y, proj.radius * 0.78);
      return;
    }

    if (tier === 'charged') {
      if (speed > 1) {
        const ux = proj.velocity.x / speed;
        const uy = proj.velocity.y / speed;
        g.lineStyle(proj.radius * 1.8, 0xf59e0b, 0.42);
        g.lineBetween(
          proj.position.x - ux * 38,
          proj.position.y - uy * 38,
          proj.position.x,
          proj.position.y,
        );
        g.lineStyle(proj.radius * 0.95, 0xfef08a, 0.92);
        g.lineBetween(
          proj.position.x - ux * 20,
          proj.position.y - uy * 20,
          proj.position.x,
          proj.position.y,
        );
      }

      g.fillStyle(0xf59e0b, 0.36);
      g.fillCircle(proj.position.x, proj.position.y, proj.radius * 2.0);
      g.fillStyle(0xfef08a, 0.95);
      g.fillCircle(proj.position.x, proj.position.y, proj.radius * 1.15);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(proj.position.x, proj.position.y, proj.radius * 0.62);
      return;
    }

    if (speed > 1) {
      const ux = proj.velocity.x / speed;
      const uy = proj.velocity.y / speed;
      const tailLen = tier === 'charging' ? 30 : 24;
      const tailX = proj.position.x - ux * tailLen;
      const tailY = proj.position.y - uy * tailLen;
      g.lineStyle(proj.radius * 1.4, 0xf97316, 0.38);
      g.lineBetween(tailX, tailY, proj.position.x, proj.position.y);
      g.lineStyle(proj.radius * 0.75, 0xfef08a, 0.85);
      g.lineBetween(
        proj.position.x - ux * (tailLen * 0.5),
        proj.position.y - uy * (tailLen * 0.5),
        proj.position.x,
        proj.position.y,
      );
    }

    g.fillStyle(0xf97316, 0.35);
    g.fillCircle(proj.position.x, proj.position.y, proj.radius * 1.8);
    g.fillStyle(0xfef08a, 1);
    g.fillCircle(proj.position.x, proj.position.y, proj.radius);
  }

  private drawArenaBounds(
    g: Phaser.GameObjects.Graphics,
    bounds: ArenaBounds,
    timeMs: number,
  ): void {
    const wallThickness = 34;
    const pulse = 0.7 + 0.3 * Math.sin(timeMs * 0.005);
    const { minX, maxX, minY, maxY } = bounds;
    const width = maxX - minX;
    const height = maxY - minY;

    // Thick poured-concrete brutalist perimeter bulkheads
    g.fillStyle(0x23201c, 0.96);
    g.fillRect(minX - wallThickness, minY - wallThickness, width + wallThickness * 2, wallThickness);
    g.fillRect(minX - wallThickness, maxY, width + wallThickness * 2, wallThickness);
    g.fillRect(minX - wallThickness, minY, wallThickness, height);
    g.fillRect(maxX, minY, wallThickness, height);

    // Inner concrete bevel edge & structural ribs
    g.lineStyle(2.5, 0x5c554a, 0.92);
    g.strokeRect(minX, minY, width, height);
    g.lineStyle(1.4, COLOR_BRASS_DARK, 0.72);
    g.strokeRect(minX - 6, minY - 6, width + 12, height + 12);

    const ribSpacing = 120;
    g.lineStyle(2, 0x3b362f, 0.85);
    for (let x = minX; x <= maxX; x += ribSpacing) {
      g.lineBetween(x, minY - wallThickness, x, minY);
      g.lineBetween(x, maxY, x, maxY + wallThickness);
    }
    for (let y = minY; y <= maxY; y += ribSpacing) {
      g.lineBetween(minX - wallThickness, y, minX, y);
      g.lineBetween(maxX, y, maxX + wallThickness, y);
    }

    // Muted amber-ochre hazard warning chevrons along inner perimeter
    g.lineStyle(2, COLOR_RIGHT_HOOK, 0.34 * pulse);
    for (let x = minX + 24; x < maxX - 24; x += 64) {
      g.lineBetween(x, minY - 12, x + 16, minY - 4);
      g.lineBetween(x, maxY + 12, x + 16, maxY + 4);
    }
    for (let y = minY + 24; y < maxY - 24; y += 64) {
      g.lineBetween(minX - 12, y, minX - 4, y + 16);
      g.lineBetween(maxX + 12, y, maxX + 4, y + 16);
    }
  }

  private drawFinishLine(
    g: Phaser.GameObjects.Graphics,
    finishLineX: number,
    timeMs: number,
  ): void {
    const pulse = 0.78 + 0.22 * Math.sin(timeMs * 0.004);
    const centerY = VIEWPORT_HEIGHT * 0.5;
    const outerR = 176;
    const innerR = 148;

    // Subtle top & bottom vertical concrete guide stanchions
    g.fillStyle(0x23201c, 0.85);
    g.fillRect(finishLineX - 10, 48, 20, centerY - outerR - 44);
    g.fillRect(finishLineX - 10, centerY + outerR - 4, 20, VIEWPORT_HEIGHT - (centerY + outerR - 4));
    g.lineStyle(1.4, 0x4f4940, 0.75);
    g.strokeRect(finishLineX - 10, 48, 20, centerY - outerR - 44);
    g.strokeRect(finishLineX - 10, centerY + outerR - 4, 20, VIEWPORT_HEIGHT - (centerY + outerR - 4));

    // Soft mint-cyan beacon aperture glow inside the oculus
    g.fillStyle(COLOR_PORTAL_OUTER, 0.055 * pulse);
    g.fillCircle(finishLineX, centerY, innerR);
    g.fillStyle(COLOR_PORTAL_INNER, 0.04 * pulse);
    g.fillCircle(finishLineX, centerY, innerR * 0.72);

    // Monumental circular poured-concrete oculus ring
    g.lineStyle(outerR - innerR, 0x2a2723, 0.92);
    g.strokeCircle(finishLineX, centerY, (outerR + innerR) * 0.5);
    g.lineStyle(2.2, 0x5c554a, 0.9);
    g.strokeCircle(finishLineX, centerY, outerR);
    g.lineStyle(2.4, COLOR_PORTAL_OUTER, 0.72 * pulse);
    g.strokeCircle(finishLineX, centerY, innerR);
    g.lineStyle(1.3, COLOR_PORTAL_INNER, 0.9 * pulse);
    g.strokeCircle(finishLineX, centerY, innerR - 4);

    // Radial poured-concrete rib ticks around the oculus ring
    const ribCount = 16;
    for (let i = 0; i < ribCount; i++) {
      const a = (i / ribCount) * Phaser.Math.TAU;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      g.lineStyle(2, 0x454038, 0.85);
      g.lineBetween(
        finishLineX + cosA * innerR,
        centerY + sinA * innerR,
        finishLineX + cosA * outerR,
        centerY + sinA * outerR,
      );
      if (i % 4 === 0) {
        g.fillStyle(COLOR_PORTAL_INNER, 0.78 * pulse);
        g.fillCircle(
          finishLineX + cosA * ((innerR + outerR) * 0.5),
          centerY + sinA * ((innerR + outerR) * 0.5),
          3.2,
        );
      }
    }

    // Subtle vertical beacon alignment dashes through the aperture
    const dashLen = 10;
    const gapLen = 12;
    g.lineStyle(1.2, COLOR_PORTAL_INNER, 0.3 * pulse);
    for (let y = centerY - innerR + 12; y < centerY + innerR - 12; y += dashLen + gapLen) {
      g.lineBetween(finishLineX, y, finishLineX, Math.min(y + dashLen, centerY + innerR - 12));
    }
  }

  private drawPropulsionPlume(
    g: Phaser.GameObjects.Graphics,
    robot: RobotSnapshot,
    phase: Extract<RunPhase, { readonly kind: 'propelling' }>,
    timeMs: number,
  ): void {
    if (phase.thrustRatio <= 0.02) {
      return;
    }

    const fade =
      phase.elapsedMs > phase.durationMs - 200
        ? Phaser.Math.Clamp((phase.durationMs - phase.elapsedMs) / 200, 0.2, 1)
        : 1;
    const isIgniting = phase.stage === 'igniting';
    const power = Phaser.Math.Clamp(phase.thrustRatio, 0, 1) * fade;

    // Exhaust shoots straight out of the backward-pointing demolition cannon muzzle
    const muzzleDirX = Math.cos(robot.aimAngle);
    const muzzleDirY = Math.sin(robot.aimAngle);
    const perpX = -muzzleDirY;
    const perpY = muzzleDirX;

    const muzzleOffset = CANNON_MUZZLE_OFFSET + 2;
    const nozzleX = robot.position.x + muzzleDirX * muzzleOffset;
    const nozzleY = robot.position.y + muzzleDirY * muzzleOffset;
    const flicker = 0.88 + 0.12 * Math.sin(timeMs * 0.065) + 0.08 * Math.cos(timeMs * 0.11);
    const flareBoost = isIgniting ? 1.24 : 1;

    // Sodium-amber industrial outer wash
    const outerLen = 156 * power * flicker;
    const outerHalfW = 21 * power * flareBoost;
    const outerTipX = nozzleX + muzzleDirX * outerLen;
    const outerTipY = nozzleY + muzzleDirY * outerLen;
    g.fillStyle(COLOR_RIGHT_HOOK, 0.36 * power);
    g.fillTriangle(
      outerTipX,
      outerTipY,
      nozzleX + perpX * outerHalfW,
      nozzleY + perpY * outerHalfW,
      nozzleX - perpX * outerHalfW,
      nozzleY - perpY * outerHalfW,
    );

    // Mid warm-cyan plasma plume
    const midLen = 112 * power * flicker;
    const midHalfW = 13.5 * power * flareBoost;
    const midTipX = nozzleX + muzzleDirX * midLen;
    const midTipY = nozzleY + muzzleDirY * midLen;
    g.fillStyle(COLOR_PORTAL_OUTER, 0.66 * power);
    g.fillTriangle(
      midTipX,
      midTipY,
      nozzleX + perpX * midHalfW,
      nozzleY + perpY * midHalfW,
      nozzleX - perpX * midHalfW,
      nozzleY - perpY * midHalfW,
    );

    // Hot white-cyan plasma core
    const coreLen = 70 * power * flicker;
    const coreHalfW = 6.8 * power;
    const coreTipX = nozzleX + muzzleDirX * coreLen;
    const coreTipY = nozzleY + muzzleDirY * coreLen;
    g.fillStyle(0xf4fffd, 0.94 * power);
    g.fillTriangle(
      coreTipX,
      coreTipY,
      nozzleX + perpX * coreHalfW,
      nozzleY + perpY * coreHalfW,
      nozzleX - perpX * coreHalfW,
      nozzleY - perpY * coreHalfW,
    );

    if (phase.stage === 'cruising') {
      const diamondCount = 3;
      for (let i = 0; i < diamondCount; i++) {
        const dist = (22 + i * 26) * power;
        const dx = nozzleX + muzzleDirX * dist;
        const dy = nozzleY + muzzleDirY * dist;
        const dLen = (9 - i * 1.8) * power;
        const dHalfW = (5.4 - i * 1.1) * power;
        const diamond = [
          new Phaser.Math.Vector2(dx + muzzleDirX * dLen, dy + muzzleDirY * dLen),
          new Phaser.Math.Vector2(dx + perpX * dHalfW, dy + perpY * dHalfW),
          new Phaser.Math.Vector2(dx - muzzleDirX * dLen, dy - muzzleDirY * dLen),
          new Phaser.Math.Vector2(dx - perpX * dHalfW, dy - perpY * dHalfW),
        ];
        g.fillStyle(0xfff7e6, (0.72 - i * 0.16) * power);
        g.fillPoints(diamond, true, true);
      }
    }

    const ringCount = 3;
    for (let i = 0; i < ringCount; i++) {
      const t = positiveMod(timeMs * 0.005 + i / ringCount, 1);
      const dist = (14 + t * 104) * power;
      const rx = nozzleX + muzzleDirX * dist;
      const ry = nozzleY + muzzleDirY * dist;
      const halfSpan = (8 + t * 15) * power;
      const alpha = (1 - t) * 0.85 * power;
      g.lineStyle(2.4 * (1 - t * 0.45), i % 2 === 0 ? COLOR_PORTAL_INNER : COLOR_RIGHT_HOOK, alpha);
      g.lineBetween(
        rx - perpX * halfSpan,
        ry - perpY * halfSpan,
        rx + perpX * halfSpan,
        ry + perpY * halfSpan,
      );
    }

    g.fillStyle(COLOR_RIGHT_HOOK, 0.46 * power);
    g.fillCircle(nozzleX, nozzleY, 14 * power * flareBoost);
    g.fillStyle(0xffffff, 0.95 * power);
    g.fillCircle(nozzleX, nozzleY, 6 * power);
  }

  private drawLeftHazardWall(
    g: Phaser.GameObjects.Graphics,
    cameraX: number,
    timeMs: number,
    drainingLeft: boolean,
    signalStrength: number,
  ): void {
    const pulse = 0.72 + 0.28 * Math.sin(timeMs * 0.008);
    const drainUrgency = drainingLeft
      ? 0.55 + 0.45 * (1 - Phaser.Math.Clamp(signalStrength, 0, 1))
      : 0;

    const stripWidth = drainingLeft ? 8 : 4;
    const washAlpha = drainingLeft ? (0.11 + 0.08 * drainUrgency) * pulse : 0.045 * pulse;
    g.fillStyle(COLOR_HAZARD, washAlpha);
    g.fillRect(cameraX, 0, stripWidth, VIEWPORT_HEIGHT);

    if (drainingLeft) {
      g.fillStyle(COLOR_HAZARD, 0.045 * drainUrgency * pulse);
      g.fillRect(cameraX + stripWidth, 0, 8, VIEWPORT_HEIGHT);
    }

    const edgeWidth = drainingLeft ? 1.5 : 1;
    const edgeAlpha = drainingLeft ? (0.35 + 0.15 * drainUrgency) * pulse : 0.14 * pulse;
    g.lineStyle(edgeWidth, 0xfca5a5, edgeAlpha);
    g.lineBetween(cameraX + 1, 0, cameraX + 1, VIEWPORT_HEIGHT);

    const tickSpacing = 60;
    const tickLength = drainingLeft ? stripWidth : 4;
    const offset = positiveMod(timeMs * 0.024, tickSpacing);
    g.lineStyle(drainingLeft ? 1.3 : 1, COLOR_HAZARD, drainingLeft ? 0.32 : 0.09);
    for (let y = offset; y < VIEWPORT_HEIGHT; y += tickSpacing) {
      g.lineBetween(cameraX + 1, y, cameraX + tickLength, y - 4);
    }
  }

  private drawOverlayElements(snapshot: WorldSnapshot, timeMs: number): void {
    const g = this.overlayGraphics;
    g.clear();

    if (snapshot.phase.kind === 'bossFight' && snapshot.arenaBounds && snapshot.boss) {
      this.drawBossMinimap(g, snapshot, snapshot.arenaBounds, snapshot.boss, timeMs);
      return;
    }

    if (snapshot.phase.kind !== 'playing' && snapshot.phase.kind !== 'paused') {
      return;
    }

    const screenX = snapshot.robot.position.x - snapshot.cameraX;
    const screenY = snapshot.robot.position.y - snapshot.cameraY;
    const pulse = 0.55 + 0.45 * Math.sin(timeMs * 0.015);
    const { strength, drainingBoundary } = snapshot.signal;

    if (drainingBoundary !== null) {
      this.drawSignalEdgeGlow(g, drainingBoundary, strength, pulse);
    }

    if (screenX < EDGE_WARNING_DISTANCE) {
      const urgency = Phaser.Math.Clamp(1 - screenX / EDGE_WARNING_DISTANCE, 0, 1);
      this.drawChevron(g, 28, Phaser.Math.Clamp(screenY, 72, VIEWPORT_HEIGHT - 72), Math.PI, urgency * pulse);
    }
    if (VIEWPORT_WIDTH - screenX < EDGE_WARNING_DISTANCE) {
      const urgency = Phaser.Math.Clamp(1 - (VIEWPORT_WIDTH - screenX) / EDGE_WARNING_DISTANCE, 0, 1);
      this.drawChevron(
        g,
        VIEWPORT_WIDTH - 28,
        Phaser.Math.Clamp(screenY, 72, VIEWPORT_HEIGHT - 72),
        0,
        urgency * pulse,
      );
    }
    if (screenY < EDGE_WARNING_DISTANCE) {
      const urgency = Phaser.Math.Clamp(1 - screenY / EDGE_WARNING_DISTANCE, 0, 1);
      this.drawChevron(
        g,
        Phaser.Math.Clamp(screenX, 72, VIEWPORT_WIDTH - 72),
        68,
        -Math.PI / 2,
        urgency * pulse,
      );
    }
    if (VIEWPORT_HEIGHT - screenY < EDGE_WARNING_DISTANCE) {
      const urgency = Phaser.Math.Clamp(1 - (VIEWPORT_HEIGHT - screenY) / EDGE_WARNING_DISTANCE, 0, 1);
      this.drawChevron(
        g,
        Phaser.Math.Clamp(screenX, 72, VIEWPORT_WIDTH - 72),
        VIEWPORT_HEIGHT - 44,
        Math.PI / 2,
        urgency * pulse,
      );
    }

    if (strength < 1 || drainingBoundary !== null) {
      this.drawSignalBar(g, strength, drainingBoundary !== null, timeMs);
    }
  }

  private drawBossMinimap(
    g: Phaser.GameObjects.Graphics,
    snapshot: WorldSnapshot,
    bounds: ArenaBounds,
    boss: BossSnapshot,
    timeMs: number,
  ): void {
    const mapW = 220;
    const mapH = 132;
    const mapX = VIEWPORT_WIDTH - 236;
    const mapY = VIEWPORT_HEIGHT - 178;
    const pad = 8;
    const innerX = mapX + pad;
    const innerY = mapY + pad;
    const innerW = mapW - pad * 2;
    const innerH = mapH - pad * 2;

    const arenaW = Math.max(1, bounds.maxX - bounds.minX);
    const arenaH = Math.max(1, bounds.maxY - bounds.minY);
    const toMapX = (wx: number): number =>
      innerX + Phaser.Math.Clamp((wx - bounds.minX) / arenaW, 0, 1) * innerW;
    const toMapY = (wy: number): number =>
      innerY + Phaser.Math.Clamp((wy - bounds.minY) / arenaH, 0, 1) * innerH;

    // Soot-black radar panel with tarnished brass border
    g.fillStyle(0x141210, 0.88);
    g.fillRoundedRect(mapX, mapY, mapW, mapH, 6);
    g.lineStyle(1.6, COLOR_BRASS_MID, 0.92);
    g.strokeRoundedRect(mapX, mapY, mapW, mapH, 6);

    // Subtle concrete grid crosshairs
    g.lineStyle(1, 0x2c2823, 0.65);
    g.lineBetween(innerX + innerW * 0.5, innerY, innerX + innerW * 0.5, innerY + innerH);
    g.lineBetween(innerX, innerY + innerH * 0.5, innerX + innerW, innerY + innerH * 0.5);
    g.lineBetween(innerX + innerW * 0.25, innerY, innerX + innerW * 0.25, innerY + innerH);
    g.lineBetween(innerX + innerW * 0.75, innerY, innerX + innerW * 0.75, innerY + innerH);

    // Camera viewport box outline
    const camLeft = toMapX(snapshot.cameraX);
    const camTop = toMapY(snapshot.cameraY);
    const camRight = toMapX(snapshot.cameraX + VIEWPORT_WIDTH);
    const camBottom = toMapY(snapshot.cameraY + VIEWPORT_HEIGHT);
    g.lineStyle(1.1, 0x59554e, 0.9);
    g.strokeRect(camLeft, camTop, Math.max(4, camRight - camLeft), Math.max(4, camBottom - camTop));

    // Arena asteroids
    for (const ast of snapshot.asteroids) {
      if (
        ast.position.x < bounds.minX - 60 ||
        ast.position.x > bounds.maxX + 60 ||
        ast.position.y < bounds.minY - 60 ||
        ast.position.y > bounds.maxY + 60
      ) {
        continue;
      }
      const ax = toMapX(ast.position.x);
      const ay = toMapY(ast.position.y);
      const dotColor =
        ast.kind === 'breakable'
          ? COLOR_BREAKABLE_RIM
          : ast.kind === 'heavyBreakable'
            ? COLOR_HEAVY_RIM
            : COLOR_ANCHOR_RIM;
      g.fillStyle(dotColor, 0.85);
      g.fillCircle(ax, ay, Math.max(1.8, (ast.radius / arenaW) * innerW * 1.4));
    }

    // Player RIG-09 dot
    const px = toMapX(snapshot.robot.position.x);
    const py = toMapY(snapshot.robot.position.y);
    g.fillStyle(COLOR_LEFT_HOOK, 1);
    g.fillCircle(px, py, 3.6);
    g.fillStyle(0xffffff, 0.9);
    g.fillCircle(px, py, 1.5);

    // Boss RIG-04 "BALLAST" pulsing crimson/amber diamond
    const bx = toMapX(boss.position.x);
    const by = toMapY(boss.position.y);
    const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.014);
    const dSize = 5 + pulse * 1.5;
    const diamond = [
      new Phaser.Math.Vector2(bx, by - dSize),
      new Phaser.Math.Vector2(bx + dSize, by),
      new Phaser.Math.Vector2(bx, by + dSize),
      new Phaser.Math.Vector2(bx - dSize, by),
    ];
    g.fillStyle(0xef4444, 0.95);
    g.fillPoints(diamond, true, true);
    g.lineStyle(1.4, 0xf59e0b, 0.9 * pulse);
    g.strokePoints(diamond, true, true);

    // Off-screen boss directional arrow clamped to viewport edge
    const bossScreenX = boss.position.x - snapshot.cameraX;
    const bossScreenY = boss.position.y - snapshot.cameraY;
    const offScreen =
      bossScreenX < 0 ||
      bossScreenX > VIEWPORT_WIDTH ||
      bossScreenY < 48 ||
      bossScreenY > VIEWPORT_HEIGHT;

    if (offScreen) {
      const viewCenterX = VIEWPORT_WIDTH * 0.5;
      const viewCenterY = (VIEWPORT_HEIGHT + 48) * 0.5;
      const dx = bossScreenX - viewCenterX;
      const dy = bossScreenY - viewCenterY;
      const angle = Math.atan2(dy, dx);
      const marginX = 44;
      const marginTop = 86;
      const marginBottom = 56;
      const halfW = VIEWPORT_WIDTH * 0.5 - marginX;
      const halfH = (VIEWPORT_HEIGHT - marginTop - marginBottom) * 0.5;
      const scaleX = Math.abs(dx) > 1e-4 ? halfW / Math.abs(dx) : Infinity;
      const scaleY = Math.abs(dy) > 1e-4 ? halfH / Math.abs(dy) : Infinity;
      const t = Math.min(scaleX, scaleY, 1);
      const arrowX = Phaser.Math.Clamp(viewCenterX + dx * t, marginX, VIEWPORT_WIDTH - marginX);
      const arrowY = Phaser.Math.Clamp(
        viewCenterY + dy * t,
        marginTop,
        VIEWPORT_HEIGHT - marginBottom,
      );

      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const tipX = arrowX + cosA * 14;
      const tipY = arrowY + sinA * 14;
      const leftX = arrowX - cosA * 8 - sinA * 10;
      const leftY = arrowY - sinA * 8 + cosA * 10;
      const rightX = arrowX - cosA * 8 + sinA * 10;
      const rightY = arrowY - sinA * 8 - cosA * 10;

      g.fillStyle(0xef4444, 0.9 * pulse);
      g.fillTriangle(tipX, tipY, leftX, leftY, rightX, rightY);
      g.lineStyle(2, 0xf59e0b, 0.95 * pulse);
      g.strokeTriangle(tipX, tipY, leftX, leftY, rightX, rightY);
    }
  }

  private drawSignalEdgeGlow(
    g: Phaser.GameObjects.Graphics,
    boundary: DeathBoundary,
    strength: number,
    pulse: number,
  ): void {
    const intensity = (0.35 + 0.65 * (1 - Phaser.Math.Clamp(strength, 0, 1))) * (0.75 + 0.25 * pulse);
    const layers: readonly { readonly thickness: number; readonly alpha: number }[] =
      boundary === 'left'
        ? [
            { thickness: 24, alpha: 0.06 * intensity },
            { thickness: 10, alpha: 0.12 * intensity },
            { thickness: 3, alpha: 0.24 * intensity },
          ]
        : [
            { thickness: 40, alpha: 0.11 * intensity },
            { thickness: 18, alpha: 0.2 * intensity },
            { thickness: 6, alpha: 0.38 * intensity },
          ];

    for (const layer of layers) {
      g.fillStyle(COLOR_HAZARD, layer.alpha);
      switch (boundary) {
        case 'left':
          g.fillRect(0, 56, layer.thickness, VIEWPORT_HEIGHT - 56);
          break;
        case 'right':
          g.fillRect(VIEWPORT_WIDTH - layer.thickness, 56, layer.thickness, VIEWPORT_HEIGHT - 56);
          break;
        case 'top':
          g.fillRect(0, 56, VIEWPORT_WIDTH, layer.thickness);
          break;
        case 'bottom':
          g.fillRect(0, VIEWPORT_HEIGHT - layer.thickness, VIEWPORT_WIDTH, layer.thickness);
          break;
        default: {
          const _exhaustive: never = boundary;
          void _exhaustive;
        }
      }
    }
  }

  private drawSignalBar(
    g: Phaser.GameObjects.Graphics,
    strength: number,
    draining: boolean,
    timeMs: number,
  ): void {
    const clamped = Phaser.Math.Clamp(strength, 0, 1);
    const barW = 240;
    const barH = 10;
    const x = (VIEWPORT_WIDTH - barW) / 2;
    const y = 66;
    const padX = 10;
    const padY = 6;

    const pulse = draining ? 0.72 + 0.28 * Math.sin(timeMs * 0.022) : 1;
    const fillColor =
      clamped <= 0.35 ? COLOR_HAZARD : clamped <= 0.65 ? COLOR_RIGHT_HOOK : COLOR_LEFT_HOOK;
    const borderColor = draining ? COLOR_HAZARD : COLOR_BRASS_MID;

    g.fillStyle(0x161412, 0.9);
    g.fillRoundedRect(x - padX, y - padY, barW + padX * 2, barH + padY * 2, 6);
    g.lineStyle(1.4, borderColor, 0.88 * pulse);
    g.strokeRoundedRect(x - padX, y - padY, barW + padX * 2, barH + padY * 2, 6);

    g.fillStyle(0x2b2723, 1);
    g.fillRoundedRect(x, y, barW, barH, 4);

    if (clamped > 0.005) {
      g.fillStyle(fillColor, 0.95 * pulse);
      g.fillRoundedRect(x, y, Math.max(4, barW * clamped), barH, 4);
    }
  }

  private drawChevron(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    angle: number,
    alpha: number,
  ): void {
    if (alpha <= 0.04) {
      return;
    }
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    for (let i = 0; i < 2; i++) {
      const offset = i * 9;
      const cx = x - cosA * offset;
      const cy = y - sinA * offset;
      const tipX = cx + cosA * 10;
      const tipY = cy + sinA * 10;
      const leftX = cx - cosA * 6 - sinA * 10;
      const leftY = cy - sinA * 6 + cosA * 10;
      const rightX = cx - cosA * 6 + sinA * 10;
      const rightY = cy - sinA * 6 - cosA * 10;

      g.lineStyle(3, COLOR_HAZARD, alpha * (1 - i * 0.3));
      g.lineBetween(leftX, leftY, tipX, tipY);
      g.lineBetween(rightX, rightY, tipX, tipY);
    }
  }

  private drawParticles(g: Phaser.GameObjects.Graphics): void {
    for (const p of this.particles) {
      const progress = p.age / p.maxAge;
      const alpha = Math.max(0, 1 - progress);

      switch (p.kind) {
        case 'spark': {
          g.fillStyle(p.color, alpha);
          g.fillCircle(p.x, p.y, Math.max(0.8, p.radius * (1 - progress * 0.5)));
          break;
        }
        case 'shard': {
          const cosA = Math.cos(p.angle);
          const sinA = Math.sin(p.angle);
          const s = p.size * (1 - progress * 0.25);
          const pts = [
            new Phaser.Math.Vector2(p.x + cosA * s, p.y + sinA * s),
            new Phaser.Math.Vector2(p.x - sinA * s * 0.75, p.y + cosA * s * 0.75),
            new Phaser.Math.Vector2(p.x - cosA * s * 0.9, p.y - sinA * s * 0.6),
            new Phaser.Math.Vector2(p.x + sinA * s * 0.65, p.y - cosA * s * 0.8),
          ];
          g.fillStyle(p.color, alpha);
          g.fillPoints(pts, true, true);
          g.lineStyle(1.2, p.rimColor, alpha);
          g.strokePoints(pts, true, true);
          break;
        }
        case 'dust': {
          const eased = 1 - Math.pow(1 - progress, 2);
          const r = p.startRadius + (p.endRadius - p.startRadius) * eased;
          const fadeIn = Math.sin(Math.min(1, progress * 4) * (Math.PI * 0.5));
          const puffAlpha = 0.42 * alpha * fadeIn;
          g.fillStyle(p.color, puffAlpha);
          g.fillCircle(p.x, p.y, r);
          g.fillStyle(0xb5ac9e, puffAlpha * 0.45);
          g.fillCircle(p.x - r * 0.2, p.y - r * 0.2, r * 0.54);
          break;
        }
        case 'ring': {
          const r = p.startRadius + (p.endRadius - p.startRadius) * progress;
          g.lineStyle(2.5 * alpha, p.color, alpha);
          g.strokeCircle(p.x, p.y, r);
          break;
        }
        case 'clash': {
          const r1 = 4 + p.maxRadius * progress;
          const r2 = 2 + p.maxRadius * 0.68 * progress;
          g.lineStyle(2.6 * alpha, 0x22d3ee, alpha);
          g.strokeCircle(p.x, p.y, r1);
          g.lineStyle(2.0 * alpha, 0xfef08a, alpha);
          g.strokeCircle(p.x, p.y, r2);

          const rayLen = p.maxRadius * (0.45 + 0.55 * Math.sin(progress * Math.PI));
          for (let i = 0; i < 4; i++) {
            const a = p.angle + (i * Math.PI) / 2;
            const dx = Math.cos(a) * rayLen;
            const dy = Math.sin(a) * rayLen;
            g.lineStyle(3.0 * alpha, 0xfef08a, alpha * 0.85);
            g.lineBetween(p.x - dx, p.y - dy, p.x + dx, p.y + dy);
            g.lineStyle(1.4 * alpha, 0xffffff, alpha);
            g.lineBetween(p.x - dx * 0.7, p.y - dy * 0.7, p.x + dx * 0.7, p.y + dy * 0.7);
          }
          g.fillStyle(0xffffff, alpha * 0.92);
          g.fillCircle(p.x, p.y, Math.max(1.5, 7 * (1 - progress)));
          break;
        }
        case 'latch': {
          const crackGrow = Math.min(1, progress / 0.22);
          const crackFade = Math.max(0, 1 - Math.max(0, progress - 0.14) / 0.86);
          const seamFade = Math.max(0, 1 - progress / 0.75);
          for (let i = 0; i < 5; i++) {
            const baseA =
              p.normalAngle + Math.PI + (i - 2) * 0.68 + Math.sin(p.seed + i * 2.17) * 0.18;
            const len = (17 + ((i * 7) % 11)) * crackGrow;
            const kink1 = (i % 2 === 0 ? 1 : -1) * 0.22;
            const kink2 = -kink1 * 0.85;
            const p1x = p.x + Math.cos(baseA) * (len * 0.38);
            const p1y = p.y + Math.sin(baseA) * (len * 0.38);
            const p2x = p1x + Math.cos(baseA + kink1) * (len * 0.34);
            const p2y = p1y + Math.sin(baseA + kink1) * (len * 0.34);
            const p3x = p2x + Math.cos(baseA + kink2) * (len * 0.32);
            const p3y = p2y + Math.sin(baseA + kink2) * (len * 0.32);

            g.lineStyle(3.1 * crackFade, 0x141210, 0.92 * crackFade);
            g.lineBetween(p.x, p.y, p1x, p1y);
            g.lineBetween(p1x, p1y, p2x, p2y);
            g.lineBetween(p2x, p2y, p3x, p3y);

            if (seamFade > 0.02) {
              g.lineStyle(1.35 * seamFade, i % 2 === 0 ? p.color : COLOR_BRASS_BRIGHT, 0.9 * seamFade);
              g.lineBetween(p.x, p.y, p1x, p1y);
              g.lineBetween(p1x, p1y, p2x, p2y);
            }
          }

          const shockT = 1 - Math.pow(1 - progress, 2.2);
          const arcR = 7 + 30 * shockT;
          const span = 1.25 - 0.18 * shockT;
          g.lineStyle(3.4 * alpha, p.color, alpha);
          g.beginPath();
          g.arc(p.x, p.y, arcR, p.normalAngle - span, p.normalAngle + span, false);
          g.strokePath();
          g.lineStyle(1.8 * alpha, 0xffffff, alpha * 0.92);
          g.beginPath();
          g.arc(p.x, p.y, arcR * 0.72, p.normalAngle - span * 0.82, p.normalAngle + span * 0.82, false);
          g.strokePath();

          if (progress < 0.28) {
            const flashAlpha = 1 - progress / 0.28;
            g.fillStyle(0xfff8e6, 0.85 * flashAlpha);
            g.fillCircle(p.x, p.y, 7.2 * flashAlpha);
          }

          const snapT = Math.min(1, progress / 0.42);
          const snapEase = 1 - Math.pow(1 - snapT, 3);
          const chevronDist = 24 - 15.5 * snapEase;
          const chevronAlpha = Math.max(0, 1 - Math.max(0, progress - 0.22) / 0.78);
          const chevronArm = 6.8;
          for (const side of [-1, 1] as const) {
            const approachA = p.normalAngle + side * (Math.PI * 0.5);
            const tipX = p.x + Math.cos(approachA) * chevronDist;
            const tipY = p.y + Math.sin(approachA) * chevronDist;
            const arm1A = approachA - 0.58;
            const arm2A = approachA + 0.58;
            const a1x = tipX + Math.cos(arm1A) * chevronArm;
            const a1y = tipY + Math.sin(arm1A) * chevronArm;
            const a2x = tipX + Math.cos(arm2A) * chevronArm;
            const a2y = tipY + Math.sin(arm2A) * chevronArm;

            g.lineStyle(2.6 * chevronAlpha, COLOR_BRASS_BRIGHT, chevronAlpha);
            g.lineBetween(a1x, a1y, tipX, tipY);
            g.lineBetween(a2x, a2y, tipX, tipY);
            g.lineStyle(1.3 * chevronAlpha, 0xffffff, chevronAlpha * 0.92);
            g.lineBetween(
              tipX + Math.cos(arm1A) * (chevronArm * 0.55),
              tipY + Math.sin(arm1A) * (chevronArm * 0.55),
              tipX,
              tipY,
            );
            g.lineBetween(
              tipX + Math.cos(arm2A) * (chevronArm * 0.55),
              tipY + Math.sin(arm2A) * (chevronArm * 0.55),
              tipX,
              tipY,
            );
          }
          break;
        }
        case 'flash': {
          const r = p.maxRadius * (0.35 + 0.65 * Math.pow(progress, 0.5));
          g.fillStyle(p.color, 0.32 * alpha * alpha);
          g.fillCircle(p.x, p.y, r);
          g.fillStyle(0xffffff, 0.65 * alpha * alpha);
          g.fillCircle(p.x, p.y, r * 0.48);
          break;
        }
        default: {
          const _exhaustive: never = p;
          void _exhaustive;
        }
      }
    }
  }

  private spawnSparks(
    origin: Vec2,
    direction: Vec2,
    color: number,
    count: number,
    speed: number,
    maxAge: number,
  ): void {
    const baseAngle = Math.atan2(direction.y, direction.x);
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 0.9;
      const spd = speed * (0.4 + Math.random() * 0.75);
      this.particles.push({
        kind: 'spark',
        x: origin.x,
        y: origin.y,
        vx: Math.cos(baseAngle + spread) * spd,
        vy: Math.sin(baseAngle + spread) * spd,
        radius: 1.8 + Math.random() * 1.8,
        color,
        age: 0,
        maxAge: maxAge * (0.7 + Math.random() * 0.5),
      });
    }
  }

  private spawnRadialSparks(
    origin: Vec2,
    color: number,
    count: number,
    speed: number,
    maxAge: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Phaser.Math.TAU + (Math.random() - 0.5) * 0.35;
      const spd = speed * (0.35 + Math.random() * 0.8);
      this.particles.push({
        kind: 'spark',
        x: origin.x,
        y: origin.y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        radius: 1.8 + Math.random() * 2.2,
        color,
        age: 0,
        maxAge: maxAge * (0.7 + Math.random() * 0.5),
      });
    }
  }

  private spawnCannonBurst(origin: Vec2, direction: Vec2, chargeTier: CannonChargeTier): void {
    const opposite: Vec2 = { x: -direction.x, y: -direction.y };

    if (chargeTier === 'overload') {
      this.particles.push({
        kind: 'ring',
        x: origin.x,
        y: origin.y,
        startRadius: 6,
        endRadius: 56,
        color: 0x22d3ee,
        age: 0,
        maxAge: 0.26,
      });
      this.particles.push({
        kind: 'ring',
        x: origin.x,
        y: origin.y,
        startRadius: 4,
        endRadius: 40,
        color: COLOR_OVERLOAD_ARC,
        age: 0,
        maxAge: 0.2,
      });
      this.spawnSparks(origin, direction, 0x22d3ee, 16, 360, 0.34);
      this.spawnSparks(origin, direction, COLOR_OVERLOAD_ARC, 10, 300, 0.3);
      this.spawnSparks(origin, opposite, 0xffffff, 10, 220, 0.28);
      return;
    }

    if (chargeTier === 'charged') {
      this.particles.push({
        kind: 'ring',
        x: origin.x,
        y: origin.y,
        startRadius: 4,
        endRadius: 34,
        color: 0xfef08a,
        age: 0,
        maxAge: 0.2,
      });
      this.spawnSparks(origin, direction, 0xfef08a, 14, 290, 0.28);
      this.spawnSparks(origin, opposite, 0x38bdf8, 8, 180, 0.26);
      return;
    }

    const scale = chargeTier === 'charging' ? 1.25 : 1;
    this.particles.push({
      kind: 'ring',
      x: origin.x,
      y: origin.y,
      startRadius: 3,
      endRadius: 20 * scale,
      color: 0xfef08a,
      age: 0,
      maxAge: 0.14 * scale,
    });
    this.spawnSparks(origin, direction, 0xfef08a, Math.round(8 * scale), 220 * scale, 0.22);
    this.spawnSparks(origin, opposite, 0x38bdf8, Math.round(5 * scale), 140 * scale, 0.24);
  }

  private spawnShatterShards(
    origin: Vec2,
    radius: number,
    asteroidKind: 'breakable' | 'heavyBreakable',
  ): void {
    const isHeavy = asteroidKind === 'heavyBreakable';
    const shardColor = isHeavy ? COLOR_HEAVY_INNER : COLOR_BREAKABLE_INNER;
    const rimColor = isHeavy ? COLOR_HEAVY_SEAM : COLOR_BREAKABLE_CRACK;
    const sparkColor = isHeavy ? COLOR_HEAVY_RIM : 0xfbbf24;
    const ringColor = isHeavy ? COLOR_OVERLOAD_ARC : 0xf97316;

    const shardCount = Math.max(7, Math.min(18, Math.round(radius * (isHeavy ? 0.38 : 0.32))));
    for (let i = 0; i < shardCount; i++) {
      const angle = (i / shardCount) * Phaser.Math.TAU + (Math.random() - 0.5) * 0.4;
      const speed = 70 + Math.random() * (isHeavy ? 230 : 190);
      this.particles.push({
        kind: 'shard',
        x: origin.x + Math.cos(angle) * (radius * 0.3),
        y: origin.y + Math.sin(angle) * (radius * 0.3),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        angle: Math.random() * Phaser.Math.TAU,
        spin: (Math.random() - 0.5) * 9,
        size: 5 + Math.random() * (isHeavy ? 9 : 7),
        color: shardColor,
        rimColor,
        age: 0,
        maxAge: 0.55 + Math.random() * 0.35,
      });
    }
    this.spawnRadialSparks(origin, sparkColor, isHeavy ? 20 : 14, isHeavy ? 280 : 240, 0.38);
    this.particles.push({
      kind: 'ring',
      x: origin.x,
      y: origin.y,
      startRadius: radius * 0.4,
      endRadius: radius * (isHeavy ? 2.3 : 1.9),
      color: ringColor,
      age: 0,
      maxAge: isHeavy ? 0.4 : 0.32,
    });
  }

  private spawnEnemyExplosion(
    origin: Vec2,
    radius: number,
    tier: EnemyTier,
    overloadKill: boolean,
  ): void {
    const isBig = tier === 'big';
    const isMedium = tier === 'medium';
    const shardCount = isBig ? 18 : isMedium ? 12 : 9;
    const shardFill = isBig ? COLOR_HEAVY_INNER : COLOR_ENEMY_INNER;
    const shardRim = isBig ? COLOR_HEAVY_SEAM : 0xf97316;

    for (let i = 0; i < shardCount; i++) {
      const angle = (i / shardCount) * Phaser.Math.TAU + (Math.random() - 0.5) * 0.4;
      const speed = (isBig ? 110 : 90) + Math.random() * (isBig ? 240 : 190);
      this.particles.push({
        kind: 'shard',
        x: origin.x,
        y: origin.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        angle: Math.random() * Phaser.Math.TAU,
        spin: (Math.random() - 0.5) * 11,
        size: (isBig ? 6 : 4) + Math.random() * (isBig ? 8 : 5),
        color: shardFill,
        rimColor: shardRim,
        age: 0,
        maxAge: (isBig ? 0.6 : 0.45) + Math.random() * 0.25,
      });
    }

    this.spawnRadialSparks(origin, isBig ? COLOR_HEAVY_RIM : 0xf97316, isBig ? 24 : 16, isBig ? 310 : 250, 0.42);
    this.spawnRadialSparks(origin, 0xfef08a, isBig ? 14 : 8, isBig ? 220 : 170, 0.3);
    this.particles.push({
      kind: 'ring',
      x: origin.x,
      y: origin.y,
      startRadius: radius * 0.5,
      endRadius: radius * (isBig ? 3.4 : 3.1),
      color: isBig ? COLOR_HEAVY_RIM : COLOR_ENEMY_RIM,
      age: 0,
      maxAge: isBig ? 0.42 : 0.34,
    });

    if (isBig) {
      this.particles.push({
        kind: 'ring',
        x: origin.x,
        y: origin.y,
        startRadius: radius * 0.35,
        endRadius: radius * 2.4,
        color: COLOR_ENEMY_RIM,
        age: 0,
        maxAge: 0.32,
      });
    }

    if (overloadKill) {
      this.spawnRadialSparks(origin, COLOR_LEFT_HOOK, 14, 280, 0.36);
      this.particles.push({
        kind: 'ring',
        x: origin.x,
        y: origin.y,
        startRadius: radius * 0.4,
        endRadius: radius * 3.8,
        color: COLOR_LEFT_HOOK,
        age: 0,
        maxAge: 0.38,
      });
      this.particles.push({
        kind: 'ring',
        x: origin.x,
        y: origin.y,
        startRadius: radius * 0.25,
        endRadius: radius * 2.6,
        color: COLOR_HEAVY_SEAM,
        age: 0,
        maxAge: 0.28,
      });
    }
  }

  private spawnBossExplosion(origin: Vec2, radius: number, overloadKill: boolean): void {
    const shardCount = 28;
    for (let i = 0; i < shardCount; i++) {
      const angle = (i / shardCount) * Phaser.Math.TAU + (Math.random() - 0.5) * 0.35;
      const speed = 95 + Math.random() * 290;
      const isOchre = i % 3 === 0;
      this.particles.push({
        kind: 'shard',
        x: origin.x + Math.cos(angle) * (radius * 0.35),
        y: origin.y + Math.sin(angle) * (radius * 0.35),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        angle: Math.random() * Phaser.Math.TAU,
        spin: (Math.random() - 0.5) * 10,
        size: 7 + Math.random() * 10,
        color: isOchre ? 0x8c6430 : 0x382820,
        rimColor: isOchre ? COLOR_BRASS_BRIGHT : COLOR_RIGHT_HOOK,
        age: 0,
        maxAge: 0.72 + Math.random() * 0.4,
      });
    }

    this.spawnRadialSparks(origin, COLOR_RIGHT_HOOK, 34, 360, 0.58);
    this.spawnRadialSparks(origin, 0xf6cf88, 22, 260, 0.45);
    this.spawnRadialSparks(origin, COLOR_HAZARD, 18, 310, 0.5);

    this.particles.push({
      kind: 'ring',
      x: origin.x,
      y: origin.y,
      startRadius: radius * 0.5,
      endRadius: radius * 4.4,
      color: COLOR_RIGHT_HOOK,
      age: 0,
      maxAge: 0.62,
    });
    this.particles.push({
      kind: 'ring',
      x: origin.x,
      y: origin.y,
      startRadius: radius * 0.3,
      endRadius: radius * 3.1,
      color: COLOR_HAZARD,
      age: 0,
      maxAge: 0.48,
    });
    this.particles.push({
      kind: 'ring',
      x: origin.x,
      y: origin.y,
      startRadius: radius * 0.2,
      endRadius: radius * 2.1,
      color: COLOR_BRASS_BRIGHT,
      age: 0,
      maxAge: 0.36,
    });

    if (overloadKill) {
      this.spawnRadialSparks(origin, COLOR_LEFT_HOOK, 20, 340, 0.48);
      this.particles.push({
        kind: 'ring',
        x: origin.x,
        y: origin.y,
        startRadius: radius * 0.4,
        endRadius: radius * 5.0,
        color: COLOR_HEAVY_SEAM,
        age: 0,
        maxAge: 0.56,
      });
    }
  }

  private spawnHullExplosion(origin: Vec2): void {
    const shardCount = 18;
    for (let i = 0; i < shardCount; i++) {
      const angle = (i / shardCount) * Phaser.Math.TAU + (Math.random() - 0.5) * 0.35;
      const speed = 85 + Math.random() * 235;
      const variant = i % 3;
      const color = variant === 0 ? 0x382820 : variant === 1 ? 0x8c6430 : COLOR_BRASS_MID;
      const rimColor = variant === 0 ? COLOR_RIGHT_HOOK : variant === 1 ? COLOR_BRASS_BRIGHT : 0xfef08a;
      this.particles.push({
        kind: 'shard',
        x: origin.x + Math.cos(angle) * 8,
        y: origin.y + Math.sin(angle) * 8,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        angle: Math.random() * Phaser.Math.TAU,
        spin: (Math.random() - 0.5) * 12,
        size: 5 + Math.random() * 6,
        color,
        rimColor,
        age: 0,
        maxAge: 0.6 + Math.random() * 0.35,
      });
    }

    this.spawnRadialSparks(origin, COLOR_RIGHT_HOOK, 12, 290, 0.52);
    this.spawnRadialSparks(origin, 0xfef08a, 8, 220, 0.38);
    this.spawnRadialSparks(origin, COLOR_HAZARD, 8, 260, 0.48);

    this.particles.push({
      kind: 'ring',
      x: origin.x,
      y: origin.y,
      startRadius: 8,
      endRadius: 96,
      color: COLOR_RIGHT_HOOK,
      age: 0,
      maxAge: 0.42,
    });
    this.particles.push({
      kind: 'ring',
      x: origin.x,
      y: origin.y,
      startRadius: 12,
      endRadius: 132,
      color: COLOR_HAZARD,
      age: 0,
      maxAge: 0.56,
    });
  }

  private spawnBossFinalDetonation(origin: Vec2, radius: number): void {
    const shardCount = 34;
    for (let i = 0; i < shardCount; i++) {
      const angle = (i / shardCount) * Phaser.Math.TAU + (Math.random() - 0.5) * 0.3;
      const speed = 120 + Math.random() * 340;
      const variant = i % 3;
      const color = variant === 0 ? 0x382820 : variant === 1 ? 0x8c6430 : COLOR_BRASS_MID;
      const rimColor = variant === 0 ? COLOR_RIGHT_HOOK : variant === 1 ? COLOR_BRASS_BRIGHT : 0xfef08a;
      this.particles.push({
        kind: 'shard',
        x: origin.x + Math.cos(angle) * (radius * 0.4),
        y: origin.y + Math.sin(angle) * (radius * 0.4),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        angle: Math.random() * Phaser.Math.TAU,
        spin: (Math.random() - 0.5) * 11,
        size: 8 + Math.random() * 11,
        color,
        rimColor,
        age: 0,
        maxAge: 0.8 + Math.random() * 0.45,
      });
    }

    this.spawnRadialSparks(origin, COLOR_RIGHT_HOOK, 16, 400, 0.65);
    this.spawnRadialSparks(origin, 0xfef08a, 14, 320, 0.52);
    this.spawnRadialSparks(origin, COLOR_HAZARD, 14, 360, 0.6);

    this.particles.push({
      kind: 'ring',
      x: origin.x,
      y: origin.y,
      startRadius: radius * 0.25,
      endRadius: radius * 3.0,
      color: 0xffffff,
      age: 0,
      maxAge: 0.42,
    });
    this.particles.push({
      kind: 'ring',
      x: origin.x,
      y: origin.y,
      startRadius: radius * 0.45,
      endRadius: radius * 4.8,
      color: COLOR_RIGHT_HOOK,
      age: 0,
      maxAge: 0.62,
    });
    this.particles.push({
      kind: 'ring',
      x: origin.x,
      y: origin.y,
      startRadius: radius * 0.6,
      endRadius: radius * 5.8,
      color: COLOR_HAZARD,
      age: 0,
      maxAge: 0.78,
    });
  }

  private drawHullExplosion(
    g: Phaser.GameObjects.Graphics,
    position: Vec2,
    elapsedMs: number,
    durationMs: number,
    timeMs: number,
  ): void {
    const t = Phaser.Math.Clamp(elapsedMs / Math.max(1, durationMs), 0, 1);
    const fade = Math.max(0, 1 - t);
    const { x, y } = position;

    // Expanding outer crimson fireball haze
    const outerR = 18 + Math.pow(t, 0.55) * 78;
    g.fillStyle(COLOR_HAZARD, 0.42 * fade * fade);
    g.fillCircle(x, y, outerR);

    // Expanding warm amber core
    const midR = 14 + Math.pow(t, 0.5) * 56;
    g.fillStyle(COLOR_RIGHT_HOOK, 0.65 * fade);
    g.fillCircle(x, y, midR);

    // White-hot initial breach flash during first 240ms
    if (elapsedMs < 240) {
      const flashFade = 1 - elapsedMs / 240;
      const flashR = 14 + (1 - flashFade) * 44;
      g.fillStyle(0xffffff, 0.9 * flashFade);
      g.fillCircle(x, y, flashR);
      g.fillStyle(0xfef08a, 0.75 * flashFade);
      g.fillCircle(x, y, flashR * 1.25);
    }

    // Pulsing shockwave blast rings
    const ring1R = 12 + t * 110;
    g.lineStyle(3.2 * fade + 0.8, 0xf6cf88, 0.72 * fade);
    g.strokeCircle(x, y, ring1R);

    const ring2R = 8 + Math.pow(t, 0.72) * 86;
    g.lineStyle(2.2 * fade + 0.5, COLOR_HAZARD, 0.58 * fade);
    g.strokeCircle(x, y, ring2R);

    // Flickering fracture rays during early rupture
    if (t < 0.45) {
      const rayFade = 1 - t / 0.45;
      const rayLen = 20 + t * 88;
      g.lineStyle(2.2, 0xfef08a, 0.8 * rayFade);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Phaser.Math.TAU + Math.sin(timeMs * 0.02 + i) * 0.08;
        g.lineBetween(
          x + Math.cos(a) * 6,
          y + Math.sin(a) * 6,
          x + Math.cos(a) * rayLen,
          y + Math.sin(a) * rayLen,
        );
      }
    }
  }

  private drawDyingBoss(
    g: Phaser.GameObjects.Graphics,
    position: Vec2,
    radius: number,
    elapsedMs: number,
    timeMs: number,
  ): void {
    const progress = Phaser.Math.Clamp(elapsedMs / BOSS_DEATH_CLIMAX_MS, 0, 1);
    const jitter = 2.5 + progress * 9;
    const jx = position.x + Math.sin(timeMs * 0.095) * jitter + Math.cos(timeMs * 0.17) * (jitter * 0.5);
    const jy = position.y + Math.cos(timeMs * 0.11) * jitter + Math.sin(timeMs * 0.14) * (jitter * 0.5);

    // Escalating outer thermal danger halo
    const pulse = 0.6 + 0.4 * Math.sin(timeMs * (0.02 + progress * 0.04));
    g.fillStyle(COLOR_HAZARD, (0.14 + 0.28 * progress) * pulse);
    g.fillCircle(jx, jy, radius * (1.28 + 0.28 * progress));

    // Fractured RIG-04 iron/ochre caisson hull silhouette
    g.fillStyle(0x1b1613, 1);
    g.fillCircle(jx, jy, radius * 1.02);
    g.fillStyle(0x382820, 1);
    g.fillCircle(jx, jy, radius * 0.88);
    g.lineStyle(2.8, 0x8c6430, 0.95);
    g.strokeCircle(jx, jy, radius * 0.92);
    g.lineStyle(2, COLOR_BRASS_MID, 0.9);
    g.strokeCircle(jx, jy, radius * 0.58);

    // Glowing white-amber breach cracks spidering outward across the hull
    const crackAngles: readonly number[] = [0.25, 1.15, 2.05, 2.95, 3.85, 4.75, 5.55];
    const crackReach = radius * (0.42 + 0.62 * progress);
    for (let i = 0; i < crackAngles.length; i++) {
      const a = crackAngles[i] ?? 0;
      const midAngle = a + (i % 2 === 0 ? 0.22 : -0.22);
      const midX = jx + Math.cos(midAngle) * (crackReach * 0.55);
      const midY = jy + Math.sin(midAngle) * (crackReach * 0.55);
      const endX = jx + Math.cos(a) * crackReach;
      const endY = jy + Math.sin(a) * crackReach;

      g.lineStyle(4.2 + progress * 2.5, COLOR_RIGHT_HOOK, 0.65 + 0.35 * progress);
      g.lineBetween(jx, jy, midX, midY);
      g.lineBetween(midX, midY, endX, endY);

      g.lineStyle(2 + progress * 1.6, 0xffffff, 0.72 + 0.28 * progress);
      g.lineBetween(jx, jy, midX, midY);
      g.lineBetween(midX, midY, endX, endY);
    }

    // Escalating internal breach flash
    const flashAlpha = Math.min(0.95, 0.2 + Math.pow(progress, 2.2) * 0.85) * pulse;
    g.fillStyle(0xfef08a, flashAlpha);
    g.fillCircle(jx, jy, radius * (0.28 + 0.52 * progress));
    g.fillStyle(0xffffff, Math.min(0.95, Math.pow(progress, 2.6) * 0.95));
    g.fillCircle(jx, jy, radius * (0.16 + 0.42 * progress));
  }

  private drawBossFinalFlash(
    g: Phaser.GameObjects.Graphics,
    position: Vec2,
    radius: number,
    climaxElapsedMs: number,
    climaxDurationMs: number,
  ): void {
    const t = Phaser.Math.Clamp(climaxElapsedMs / Math.max(1, climaxDurationMs), 0, 1);
    const fade = Math.max(0, 1 - t);
    const { x, y } = position;

    // Massive expanding crimson blast cloud
    const crimsonR = radius * (1.1 + Math.pow(t, 0.52) * 3.8);
    g.fillStyle(COLOR_HAZARD, 0.52 * fade * fade);
    g.fillCircle(x, y, crimsonR);

    // Expanding warm amber detonation bloom
    const amberR = radius * (0.9 + Math.pow(t, 0.48) * 3.1);
    g.fillStyle(COLOR_RIGHT_HOOK, 0.72 * fade);
    g.fillCircle(x, y, amberR);

    // Blinding white-gold core flash fading out cleanly
    const whiteFade = Math.max(0, 1 - t * 1.6);
    if (whiteFade > 0) {
      const whiteR = radius * (0.7 + (1 - whiteFade) * 2.2);
      g.fillStyle(0xfef08a, 0.85 * whiteFade);
      g.fillCircle(x, y, whiteR * 1.15);
      g.fillStyle(0xffffff, 0.96 * whiteFade);
      g.fillCircle(x, y, whiteR);
    }

    // Concentric shockwave rings
    const outerRingR = radius * (0.8 + t * 5.2);
    g.lineStyle(5 * fade + 1, 0xffffff, 0.78 * fade);
    g.strokeCircle(x, y, outerRingR * 0.72);
    g.lineStyle(4 * fade + 0.8, COLOR_RIGHT_HOOK, 0.68 * fade);
    g.strokeCircle(x, y, outerRingR);
  }
}
