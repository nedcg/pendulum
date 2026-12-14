import * as Phaser from 'phaser';
import {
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
const COLOR_HEAVY_FILL = 0x261a2b;
const COLOR_HEAVY_INNER = 0x3d2445;
const COLOR_HEAVY_RIM = 0xb452c7;
const COLOR_HEAVY_SEAM = 0xe89df5;
const COLOR_ENEMY_FILL = 0x2e221d;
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

type Particle = SparkParticle | ShardParticle | RingParticle;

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

  constructor(scene: Phaser.Scene) {
    this.bgGraphics = scene.add.graphics().setScrollFactor(0).setDepth(0);
    this.worldGraphics = scene.add.graphics().setScrollFactor(1).setDepth(10);
    this.overlayGraphics = scene.add.graphics().setScrollFactor(0).setDepth(20);
    this.stars = this.generateStars();
    this.speedStreaks = this.generateSpeedStreaks();
  }

  clearParticles(): void {
    this.particles = [];
  }

  consumeEvents(events: readonly WorldEvent[]): void {
    for (const event of events) {
      switch (event.kind) {
        case 'hookLaunched':
          this.spawnSparks(event.origin, event.direction, hookAccentColor(event.hand), 5, 110, 0.18);
          break;
        case 'hookAnchored':
          this.spawnRadialSparks(event.point, hookAccentColor(event.hand), 10, 170, 0.28);
          this.particles.push({
            kind: 'ring',
            x: event.point.x,
            y: event.point.y,
            startRadius: 4,
            endRadius: 26,
            color: hookAccentColor(event.hand),
            age: 0,
            maxAge: 0.24,
          });
          break;
        case 'hookReleased':
          this.spawnRadialSparks(event.point, hookAccentColor(event.hand), 4, 80, 0.16);
          break;
        case 'hookSevered':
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
          this.spawnRadialSparks(event.position, 0x22d3ee, 10, 210, 0.25);
          this.spawnRadialSparks(event.position, COLOR_HABITED_CRIMSON, 10, 210, 0.25);
          this.particles.push({
            kind: 'ring',
            x: event.position.x,
            y: event.position.y,
            startRadius: 4,
            endRadius: 28,
            color: 0xfef08a,
            age: 0,
            maxAge: 0.2,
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
        default: {
          const _exhaustive: never = event;
          void _exhaustive;
        }
      }
    }
  }

  updateParticles(dtSec: number): void {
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

  render(snapshot: WorldSnapshot, aimWorld: Vec2, timeMs: number): void {
    this.drawBackground(snapshot, timeMs);

    const g = this.worldGraphics;
    g.clear();

    const inBossArena =
      snapshot.phase.kind === 'bossFight' || snapshot.phase.kind === 'bossIntro';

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

    this.drawHook(g, snapshot.robot, 'left', snapshot.robot.hooks.left, timeMs);
    this.drawHook(g, snapshot.robot, 'right', snapshot.robot.hooks.right, timeMs);
    this.drawAimReticle(g, snapshot.robot, aimWorld, snapshot.phase.kind);
    if (snapshot.phase.kind === 'propelling') {
      this.drawPropulsionPlume(g, snapshot.robot, snapshot.phase, timeMs);
    }
    this.drawRobot(g, snapshot.robot, snapshot.phase, timeMs);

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
  }

  destroy(): void {
    this.bgGraphics.destroy();
    this.worldGraphics.destroy();
    this.overlayGraphics.destroy();
    this.particles = [];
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

    g.fillStyle(COLOR_BG, 1);
    g.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);

    // Muted dusty starfield (2D parallax for horizontal travel & vertical boss arena)
    const twinklePhase = timeMs * 0.0022;
    for (let i = 0; i < this.stars.length; i++) {
      const star = this.stars[i];
      if (!star) {
        continue;
      }
      const sx = positiveMod(star.x - cameraX * star.parallax, VIEWPORT_WIDTH);
      const sy = positiveMod(star.y - cameraY * star.parallax, VIEWPORT_HEIGHT);
      const twinkle = 0.84 + 0.16 * Math.sin(twinklePhase + i * 1.37);
      g.fillStyle(star.color, star.alpha * twinkle);
      g.fillCircle(sx, sy, star.radius);
    }

    // Far layer (parallax 0.10): Silo-inspired brutalist amphitheater tiers, Colosseum arches, and circular oculus cutouts
    const farParallax = 0.1;
    const farYShift = -cameraY * farParallax;
    const baySpacing = 220;
    const farOffsetX = positiveMod(-cameraX * farParallax, baySpacing);

    // Upper & lower monumental concrete amphitheater retaining bands
    const topBandY = -40 + positiveMod(farYShift, 260) * 0.25;
    const bottomBandY = VIEWPORT_HEIGHT - 125 + positiveMod(farYShift, 260) * 0.25;

    g.fillStyle(0x181715, 0.92);
    g.fillRect(0, 0, VIEWPORT_WIDTH, Math.max(85, 138 + topBandY));
    g.fillRect(0, Math.min(VIEWPORT_HEIGHT - 80, bottomBandY), VIEWPORT_WIDTH, VIEWPORT_HEIGHT);

    // Colosseum-style arched bays along upper and lower tiers
    for (let bx = farOffsetX - baySpacing; bx < VIEWPORT_WIDTH + baySpacing; bx += baySpacing) {
      const archCenterX = bx + baySpacing * 0.5;
      const archRadius = 64;
      const topArchY = 120 + topBandY;
      const botArchY = bottomBandY + 12;

      // Recessed arch openings
      g.fillStyle(0x131210, 0.95);
      g.fillCircle(archCenterX, topArchY - 12, archRadius);
      g.fillRect(archCenterX - archRadius, topArchY - 12, archRadius * 2, 56);

      g.fillCircle(archCenterX, botArchY + 20, archRadius);
      g.fillRect(archCenterX - archRadius, botArchY + 20, archRadius * 2, 95);

      // Structural rib outlines around arches
      g.lineStyle(2, 0x24221f, 0.72);
      g.strokeCircle(archCenterX, topArchY - 12, archRadius);
      g.strokeCircle(archCenterX, topArchY - 12, archRadius + 10);
      g.strokeCircle(archCenterX, botArchY + 20, archRadius);
      g.strokeCircle(archCenterX, botArchY + 20, archRadius + 10);

      // Pier vertical concrete ribs between arches
      g.fillStyle(0x1d1b18, 0.88);
      g.fillRect(bx - 16, 0, 32, VIEWPORT_HEIGHT);
      g.lineStyle(1.2, 0x282521, 0.55);
      g.lineBetween(bx - 16, 0, bx - 16, VIEWPORT_HEIGHT);
      g.lineBetween(bx + 16, 0, bx + 16, VIEWPORT_HEIGHT);
    }

    // Huge circular oculus cutouts every ~900px in the far concrete bulkhead
    const oculusSpacing = 900;
    const oculusOffsetX = positiveMod(-cameraX * farParallax + 320, oculusSpacing);
    const oculusY = VIEWPORT_HEIGHT * 0.5 + Phaser.Math.Clamp(farYShift * 0.65, -140, 140);
    for (let ox = oculusOffsetX - oculusSpacing; ox < VIEWPORT_WIDTH + oculusSpacing; ox += oculusSpacing) {
      g.fillStyle(0x181715, 0.52);
      g.fillCircle(ox, oculusY, 212);
      g.fillStyle(0x12110f, 0.78);
      g.fillCircle(ox, oculusY, 168);
      g.lineStyle(8, 0x22201d, 0.68);
      g.strokeCircle(ox, oculusY, 190);
      g.lineStyle(2, 0x2b2824, 0.58);
      g.strokeCircle(ox, oculusY, 168);
      g.strokeCircle(ox, oculusY, 212);

      // Radial recessed concrete rib ticks on the oculus ring
      g.lineStyle(1.5, 0x262420, 0.52);
      for (let t = 0; t < 12; t++) {
        const a = (t / 12) * Phaser.Math.TAU;
        g.lineBetween(
          ox + Math.cos(a) * 168,
          oculusY + Math.sin(a) * 168,
          ox + Math.cos(a) * 212,
          oculusY + Math.sin(a) * 212,
        );
      }
    }

    // Mid-far layer (parallax 0.22): heavy vertical concrete buttress ribs, recessed alcoves, and horizontal concrete seams
    const midParallax = 0.22;
    const buttressSpacing = 360;
    const midOffsetX = positiveMod(-cameraX * midParallax, buttressSpacing);
    const midOffsetY = positiveMod(-cameraY * midParallax, 180);

    g.lineStyle(1, 0x24211d, 0.45);
    for (let hy = midOffsetY; hy < VIEWPORT_HEIGHT; hy += 180) {
      g.lineBetween(0, hy, VIEWPORT_WIDTH, hy);
    }

    for (let mx = midOffsetX - buttressSpacing; mx < VIEWPORT_WIDTH + buttressSpacing; mx += buttressSpacing) {
      // Heavy vertical concrete buttress column
      g.fillStyle(0x1e1c19, 0.76);
      g.fillRect(mx - 22, 0, 44, VIEWPORT_HEIGHT);
      g.fillStyle(0x161412, 0.8);
      g.fillRect(mx - 10, 0, 20, VIEWPORT_HEIGHT);

      // Subtle edge highlight & concrete shadow seam
      g.lineStyle(1.2, 0x2c2925, 0.62);
      g.lineBetween(mx - 22, 0, mx - 22, VIEWPORT_HEIGHT);
      g.lineStyle(1, 0x26231f, 0.5);
      g.lineBetween(mx + 22, 0, mx + 22, VIEWPORT_HEIGHT);

      // Recessed industrial alcoves along each buttress
      for (let ay = midOffsetY - 180; ay < VIEWPORT_HEIGHT + 180; ay += 180) {
        g.fillStyle(0x131210, 0.85);
        g.fillRoundedRect(mx - 8, ay + 28, 16, 46, 3);
        g.lineStyle(1, 0x2c2925, 0.55);
        g.strokeRoundedRect(mx - 8, ay + 28, 16, 46, 3);
      }
    }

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
          highlight: 0x553361,
          shadow: 0x160e19,
          rim: COLOR_HEAVY_RIM,
          sunlitRim: COLOR_HEAVY_SEAM,
          craterShadow: 0x120a14,
          craterFloor: 0x211526,
          craterRim: 0x7c3e8c,
          ridge: 0x653473,
          fleckBright: 0xc97ce0,
          fleckDark: 0x120a14,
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
        g.fillStyle(0x7c3aed, 0.24);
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
    const charge = Phaser.Math.Clamp(enemy.fireChargeRatio, 0, 1);
    const pulse = 0.7 + 0.3 * Math.sin(timeMs * 0.02);

    if (charge > 0.15) {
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
    const scuttleBase = timeMs * 0.015 + phase;

    g.save();
    g.translateCanvas(x, y);
    g.rotateCanvas(enemy.aimAngle);

    const legMounts: readonly { readonly hx: number; readonly spreadX: number; readonly stride: number }[] = [
      { hx: r * 0.28, spreadX: r * 0.55, stride: 0 },
      { hx: -r * 0.04, spreadX: r * 0.05, stride: Math.PI * 0.65 },
      { hx: -r * 0.36, spreadX: -r * 0.45, stride: Math.PI * 1.3 },
    ];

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
        const flameLen = r * 0.65 * thrusterFlicker;
        g.fillStyle(0xf97316, 0.52);
        g.fillTriangle(-r * 0.88, -3.5, -r * 0.88, 3.5, -r * 0.88 - flameLen, 0);
        g.fillStyle(0xfef08a, 0.9);
        g.fillTriangle(-r * 0.88, -1.7, -r * 0.88, 1.7, -r * 0.88 - flameLen * 0.55, 0);

        const wings = [
          new Phaser.Math.Vector2(r * 0.52, -r * 0.22),
          new Phaser.Math.Vector2(-r * 0.55, -r * 1.12),
          new Phaser.Math.Vector2(-r * 0.95, -r * 0.82),
          new Phaser.Math.Vector2(-r * 0.58, -r * 0.26),
          new Phaser.Math.Vector2(-r * 0.58, r * 0.26),
          new Phaser.Math.Vector2(-r * 0.95, r * 0.82),
          new Phaser.Math.Vector2(-r * 0.55, r * 1.12),
          new Phaser.Math.Vector2(r * 0.52, r * 0.22),
        ];
        g.fillStyle(COLOR_ENEMY_FILL, 1);
        g.fillPoints(wings, true, true);
        g.lineStyle(1.8, COLOR_ENEMY_RIM, 0.95);
        g.strokePoints(wings, true, true);

        const fuselage = [
          new Phaser.Math.Vector2(r * 1.12, 0),
          new Phaser.Math.Vector2(r * 0.32, -r * 0.42),
          new Phaser.Math.Vector2(-r * 0.85, -r * 0.3),
          new Phaser.Math.Vector2(-r * 0.94, 0),
          new Phaser.Math.Vector2(-r * 0.85, r * 0.3),
          new Phaser.Math.Vector2(r * 0.32, r * 0.42),
        ];
        g.fillStyle(COLOR_ENEMY_INNER, 1);
        g.fillPoints(fuselage, true, true);
        g.lineStyle(1.4, 0xfca5a5, 0.9);
        g.strokePoints(fuselage, true, true);

        g.fillStyle(charge > 0.7 ? 0xfef08a : 0xf97316, 0.92 * pulse);
        g.fillEllipse(r * 0.2, 0, r * 0.52, r * 0.3);
        g.fillStyle(0xfef2f2, 0.85);
        g.fillEllipse(r * 0.28, -1, r * 0.22, r * 0.12);

        const muzzleX = r * 1.16;
        g.fillStyle(0x991b1b, 1);
        g.fillRect(r * 0.7, -2, r * 0.46, 4);
        if (charge > 0.55) {
          g.fillStyle(0xf97316, 0.46 * charge * pulse);
          g.fillCircle(muzzleX, 0, 3.8 + charge * 3.8);
          g.fillStyle(0xfef2f2, 0.92);
          g.fillCircle(muzzleX, 0, 2.1);
        }
        break;
      }

      case 'medium': {
        const exhaustYs: readonly number[] = [-r * 0.44, r * 0.44];
        const flameLen = r * 0.62 * thrusterFlicker;
        for (const ey of exhaustYs) {
          g.fillStyle(0xf97316, 0.55);
          g.fillTriangle(-r * 0.9, ey - 3.6, -r * 0.9, ey + 3.6, -r * 0.9 - flameLen, ey);
          g.fillStyle(0xfef08a, 0.9);
          g.fillTriangle(-r * 0.9, ey - 1.8, -r * 0.9, ey + 1.8, -r * 0.9 - flameLen * 0.55, ey);
        }

        const wingBody = [
          new Phaser.Math.Vector2(r * 0.48, -r * 0.55),
          new Phaser.Math.Vector2(-r * 0.24, -r * 1.14),
          new Phaser.Math.Vector2(-r * 0.96, -r * 0.95),
          new Phaser.Math.Vector2(-r * 0.78, -r * 0.36),
          new Phaser.Math.Vector2(-r * 0.78, r * 0.36),
          new Phaser.Math.Vector2(-r * 0.96, r * 0.95),
          new Phaser.Math.Vector2(-r * 0.24, r * 1.14),
          new Phaser.Math.Vector2(r * 0.48, r * 0.55),
        ];
        g.fillStyle(0x30241d, 1);
        g.fillPoints(wingBody, true, true);
        g.lineStyle(2, COLOR_ENEMY_RIM, 0.95);
        g.strokePoints(wingBody, true, true);

        for (const side of [-1, 1] as const) {
          const boom = [
            new Phaser.Math.Vector2(r * 0.96, side * r * 0.34),
            new Phaser.Math.Vector2(r * 0.96, side * r * 0.54),
            new Phaser.Math.Vector2(-r * 0.88, side * r * 0.62),
            new Phaser.Math.Vector2(-r * 0.88, side * r * 0.28),
          ];
          g.fillStyle(COLOR_ENEMY_INNER, 1);
          g.fillPoints(boom, true, true);
          g.lineStyle(1.3, COLOR_BRASS_BRIGHT, 0.85);
          g.strokePoints(boom, true, true);

          g.fillStyle(0x6e3726, 1);
          g.fillRect(r * 0.72, side * r * 0.44 - 2.2, r * 0.44, 4.4);
          if (charge > 0.55) {
            g.fillStyle(COLOR_RIGHT_HOOK, 0.46 * charge * pulse);
            g.fillCircle(r * 1.16, side * r * 0.44, 3.6 + charge * 3.5);
            g.fillStyle(0xfff4e0, 0.9);
            g.fillCircle(r * 1.16, side * r * 0.44, 1.9);
          }
        }

        const coreHull = [
          new Phaser.Math.Vector2(r * 0.86, 0),
          new Phaser.Math.Vector2(r * 0.28, -r * 0.36),
          new Phaser.Math.Vector2(-r * 0.68, -r * 0.3),
          new Phaser.Math.Vector2(-r * 0.68, r * 0.3),
          new Phaser.Math.Vector2(r * 0.28, r * 0.36),
        ];
        g.fillStyle(0x241e19, 1);
        g.fillPoints(coreHull, true, true);
        g.lineStyle(1.5, COLOR_ENEMY_RIM, 0.92);
        g.strokePoints(coreHull, true, true);

        g.fillStyle(charge > 0.7 ? 0xfef08a : 0xf97316, 0.92 * pulse);
        g.fillEllipse(r * 0.16, 0, r * 0.5, r * 0.32);
        g.fillStyle(0xfef2f2, 0.88);
        g.fillEllipse(r * 0.24, -1.2, r * 0.2, r * 0.12);
        break;
      }

      case 'big': {
        const armorPulse = 0.65 + 0.35 * Math.sin(timeMs * 0.007);
        const exhausts: readonly { readonly y: number; readonly w: number; readonly len: number }[] = [
          { y: -r * 0.58, w: 4.2, len: r * 0.52 },
          { y: 0, w: 6.2, len: r * 0.72 },
          { y: r * 0.58, w: 4.2, len: r * 0.52 },
        ];
        for (const ex of exhausts) {
          const fl = ex.len * thrusterFlicker;
          g.fillStyle(COLOR_HEAVY_RIM, 0.45);
          g.fillTriangle(-r * 0.94, ex.y - ex.w, -r * 0.94, ex.y + ex.w, -r * 0.94 - fl, ex.y);
          g.fillStyle(COLOR_HEAVY_SEAM, 0.88);
          g.fillTriangle(
            -r * 0.94,
            ex.y - ex.w * 0.48,
            -r * 0.94,
            ex.y + ex.w * 0.48,
            -r * 0.94 - fl * 0.55,
            ex.y,
          );
        }

        const dreadnoughtHull = [
          new Phaser.Math.Vector2(r * 0.98, -r * 0.26),
          new Phaser.Math.Vector2(r * 0.42, -r * 0.82),
          new Phaser.Math.Vector2(-r * 0.35, -r * 1.1),
          new Phaser.Math.Vector2(-r * 0.98, -r * 0.92),
          new Phaser.Math.Vector2(-r * 0.92, -r * 0.35),
          new Phaser.Math.Vector2(-r * 1.02, 0),
          new Phaser.Math.Vector2(-r * 0.92, r * 0.35),
          new Phaser.Math.Vector2(-r * 0.98, r * 0.92),
          new Phaser.Math.Vector2(-r * 0.35, r * 1.1),
          new Phaser.Math.Vector2(r * 0.42, r * 0.82),
          new Phaser.Math.Vector2(r * 0.98, r * 0.26),
        ];
        g.fillStyle(COLOR_HEAVY_FILL, 1);
        g.fillPoints(dreadnoughtHull, true, true);

        const innerPlate = [
          new Phaser.Math.Vector2(r * 0.72, -r * 0.22),
          new Phaser.Math.Vector2(r * 0.24, -r * 0.6),
          new Phaser.Math.Vector2(-r * 0.64, -r * 0.62),
          new Phaser.Math.Vector2(-r * 0.78, 0),
          new Phaser.Math.Vector2(-r * 0.64, r * 0.62),
          new Phaser.Math.Vector2(r * 0.24, r * 0.6),
          new Phaser.Math.Vector2(r * 0.72, r * 0.22),
        ];
        g.fillStyle(COLOR_HEAVY_INNER, 0.94);
        g.fillPoints(innerPlate, true, true);

        g.lineStyle(4.2, COLOR_HEAVY_RIM, 0.22 * armorPulse);
        g.strokePoints(dreadnoughtHull, true, true);
        g.lineStyle(2.4, COLOR_HEAVY_RIM, 0.96);
        g.strokePoints(dreadnoughtHull, true, true);

        g.lineStyle(1.8, COLOR_HEAVY_SEAM, 0.72 + 0.24 * armorPulse);
        g.lineBetween(-r * 0.64, -r * 0.62, r * 0.24, -r * 0.6);
        g.lineBetween(-r * 0.64, r * 0.62, r * 0.24, r * 0.6);
        g.lineBetween(-r * 0.22, -r * 0.88, -r * 0.22, r * 0.88);
        g.lineBetween(r * 0.28, -r * 0.56, r * 0.62, -r * 0.24);
        g.lineBetween(r * 0.28, r * 0.56, r * 0.62, r * 0.24);

        for (const side of [-1, 1] as const) {
          g.fillStyle(0x3a2142, 1);
          g.fillRoundedRect(r * 0.36, side * r * 0.42 - 3.6, r * 0.78, 7.2, 2);
          g.lineStyle(1.4, COLOR_HEAVY_SEAM, 0.92);
          g.strokeRoundedRect(r * 0.36, side * r * 0.42 - 3.6, r * 0.78, 7.2, 2);

          if (charge > 0.55) {
            g.fillStyle(COLOR_HEAVY_RIM, 0.52 * charge * pulse);
            g.fillCircle(r * 1.15, side * r * 0.42, 4.5 + charge * 4.2);
            g.fillStyle(0xffffff, 0.92);
            g.fillCircle(r * 1.15, side * r * 0.42, 2.3);
          }
        }

        g.fillStyle(COLOR_HEAVY_RIM, 0.32 * pulse);
        g.fillCircle(-r * 0.08, 0, r * 0.36);
        g.fillStyle(charge > 0.75 ? 0xf6cf88 : COLOR_HEAVY_SEAM, 0.92 * pulse);
        g.fillCircle(-r * 0.08, 0, r * 0.19);
        g.fillStyle(0xffffff, 0.95);
        g.fillCircle(-r * 0.04, -1.5, r * 0.08);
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
    if (hook.kind === 'stowed' || hook.kind === 'damaged') {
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
    const slack = isAnchored && !isTaut ? Math.max(0, hook.chainLength - dist) : 0;

    const midX = (shoulder.x + tip.x) * 0.5;
    const midY = (shoulder.y + tip.y) * 0.5;
    const perpX = -dy / dist;
    const perpY = dx / dist;
    const sagSign = hand === 'left' ? -1 : 1;
    const sagAmount = Math.min(48, slack * 0.45) * sagSign;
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

        if (i % 2 === 1) {
          const linkLen = Math.max(8, segLen * 1.3);
          const linkW = 5.4;
          const outerColor = isReeling ? 0x67e8f9 : isTaut ? 0xe2e8f0 : accent;
          const fillCol = isReeling ? 0x164e63 : 0x1e293b;

          g.fillStyle(fillCol, 0.96);
          g.fillRoundedRect(-linkLen * 0.5, -linkW * 0.5, linkLen, linkW, linkW * 0.5);
          g.fillStyle(COLOR_BG, 0.95);
          g.fillRoundedRect(-linkLen * 0.26, -linkW * 0.22, linkLen * 0.52, linkW * 0.44, linkW * 0.22);
          g.lineStyle(1.4, outerColor, straight ? 0.98 : 0.88);
          g.strokeRoundedRect(-linkLen * 0.5, -linkW * 0.5, linkLen, linkW, linkW * 0.5);
          g.lineStyle(0.9, 0xf8fafc, straight ? 0.85 : 0.52);
          g.lineBetween(-linkLen * 0.22, -linkW * 0.42, linkLen * 0.22, -linkW * 0.42);
        } else {
          const barLen = Math.max(6.5, segLen * 1.12);
          const barH = 2.6;
          const barColor = isReeling ? 0xe0f2fe : isTaut ? accent : 0x94a3b8;

          g.fillStyle(0x0f172a, 0.98);
          g.fillRoundedRect(-barLen * 0.5, -barH * 0.5 - 0.6, barLen, barH + 1.2, 1.5);
          g.fillStyle(barColor, straight ? 0.98 : 0.9);
          g.fillRoundedRect(-barLen * 0.46, -barH * 0.44, barLen * 0.92, barH * 0.88, 1.1);
          g.lineStyle(0.85, 0xf8fafc, straight ? 0.88 : 0.5);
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
    this.drawHarpoonHead(g, tip, headAngle, accent, isAnchored, isTaut, isReeling, timeMs);
  }

  private drawHarpoonHead(
    g: Phaser.GameObjects.Graphics,
    tip: Vec2,
    angle: number,
    color: number,
    isAnchored: boolean,
    isTaut: boolean,
    isReeling: boolean,
    timeMs: number,
  ): void {
    const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.028);

    g.save();
    g.translateCanvas(tip.x, tip.y);
    g.rotateCanvas(angle);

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

    const upperFluke = isAnchored
      ? [
          new Phaser.Math.Vector2(-4.5, -2.5),
          new Phaser.Math.Vector2(-7.2, -9.8),
          new Phaser.Math.Vector2(1.8, -8.4),
          new Phaser.Math.Vector2(-1.4, -5.6),
          new Phaser.Math.Vector2(2.6, -2.4),
        ]
      : [
          new Phaser.Math.Vector2(-4.5, -2.4),
          new Phaser.Math.Vector2(-9.2, -5.8),
          new Phaser.Math.Vector2(-2.2, -4.6),
          new Phaser.Math.Vector2(2.6, -2.2),
        ];

    const lowerFluke = upperFluke.map((p) => new Phaser.Math.Vector2(p.x, -p.y));
    const flukeFill = isReeling ? 0x164e63 : 0x1e293b;
    const flukeRim = isReeling ? 0x67e8f9 : isAnchored ? color : 0xcbd5e1;

    g.fillStyle(flukeFill, 1);
    g.fillPoints(upperFluke, true, true);
    g.fillPoints(lowerFluke, true, true);
    g.lineStyle(1.3, flukeRim, 0.95);
    g.strokePoints(upperFluke, true, true);
    g.strokePoints(lowerFluke, true, true);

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
      phaseKind === 'propelling' ||
      phaseKind === 'cleared' ||
      phaseKind === 'bossIntro'
    ) {
      return;
    }
    const dirX = Math.cos(robot.aimAngle);
    const dirY = Math.sin(robot.aimAngle);
    const startX = robot.position.x + dirX * (CANNON_MUZZLE_OFFSET + 6);
    const startY = robot.position.y + dirY * (CANNON_MUZZLE_OFFSET + 6);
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
    const thrustRatio = isPropelling ? Phaser.Math.Clamp(phase.thrustRatio, 0, 1) : 0;

    // Subtle maneuvering steam/rcs jets during normal movement
    const nozzleBack = r * 0.94;
    const nozzleSpread = 6.2;
    if (!isPropelling && speed > 30) {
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

    const barrelEnd = CANNON_MUZZLE_OFFSET + 2;
    const charge = robot.cannonCharge;

    // RIG-09 "PENDULUM": 1960s deep-sea bathyscaphe + heavy salvage tug
    // Bulbous riveted ovoid-spherical pressure hull with NO wings and NO pointy nose
    g.save();
    g.translateCanvas(x, y);
    g.rotateCanvas(robot.aimAngle);

    // Compact rear ballast tank housing (rounded, no wings)
    g.fillStyle(0x28241f, 1);
    g.fillRoundedRect(-r * 1.06, -9.5, r * 0.48, 19, 4.5);
    g.lineStyle(1.3, 0x6b6052, 0.92);
    g.strokeRoundedRect(-r * 1.06, -9.5, r * 0.48, 19, 4.5);
    g.fillStyle(COLOR_BRASS_DARK, 0.85);
    g.fillRect(-r * 0.92, -9, 2.5, 18);

    // Outer cast-iron pressure hull silhouette (bulbous ovoid-sphere)
    g.fillStyle(0x24211d, 1);
    g.fillEllipse(-r * 0.04, 0, r * 2.04, r * 1.94);

    // Main weathered cast-iron shell
    g.fillStyle(0x3e3a34, 1);
    g.fillEllipse(-r * 0.03, 0, r * 1.9, r * 1.82);

    // Upper dome highlight
    g.fillStyle(0x595247, 0.72);
    g.fillEllipse(-r * 0.08, -r * 0.16, r * 1.45, r * 1.18);

    // Mismatched weld-patched ochre & oxidized-iron heat plates
    const ochrePatch = [
      new Phaser.Math.Vector2(-r * 0.62, -r * 0.56),
      new Phaser.Math.Vector2(-r * 0.04, -r * 0.68),
      new Phaser.Math.Vector2(r * 0.06, -r * 0.28),
      new Phaser.Math.Vector2(-r * 0.68, -r * 0.18),
    ];
    g.fillStyle(0x7d5d33, 0.88);
    g.fillPoints(ochrePatch, true, true);
    g.lineStyle(1.1, 0x26211c, 0.82);
    g.strokePoints(ochrePatch, true, true);

    const ironPatch = [
      new Phaser.Math.Vector2(-r * 0.58, r * 0.16),
      new Phaser.Math.Vector2(r * 0.08, r * 0.24),
      new Phaser.Math.Vector2(-r * 0.06, r * 0.64),
      new Phaser.Math.Vector2(-r * 0.64, r * 0.52),
    ];
    g.fillStyle(0x4d3c2e, 0.9);
    g.fillPoints(ironPatch, true, true);
    g.lineStyle(1.1, 0x26211c, 0.82);
    g.strokePoints(ironPatch, true, true);

    // Tarnished brass structural trim ring around the bathyscaphe waist
    g.lineStyle(2.1, 0xa88a54, 0.92);
    g.strokeEllipse(-r * 0.03, 0, r * 1.9, r * 1.82);

    // Hull weld seam line & tiny dark rivet dots
    g.lineStyle(1.1, 0x211e1a, 0.72);
    g.lineBetween(-r * 0.34, -r * 0.82, -r * 0.34, r * 0.82);
    const rivetPositions: readonly [number, number][] = [
      [-r * 0.52, -r * 0.44],
      [-r * 0.2, -r * 0.56],
      [-r * 0.52, r * 0.44],
      [-r * 0.2, r * 0.56],
      [-r * 0.72, -r * 0.12],
      [-r * 0.72, r * 0.12],
    ];
    g.fillStyle(0x1b1814, 0.9);
    for (const [rx, ry] of rivetPositions) {
      g.fillCircle(rx, ry, 1.35);
    }

    // Curved brass-rimmed bathyscaphe glass viewport dome near the front
    const vpX = r * 0.18;
    g.fillStyle(0x1c1814, 1);
    g.fillCircle(vpX, 0, 7.6);
    g.lineStyle(2.0, COLOR_BRASS_BRIGHT, 0.96);
    g.strokeCircle(vpX, 0, 7.2);

    g.fillStyle(0xc98f3a, 0.94);
    g.fillCircle(vpX + 0.4, 0, 5.4);
    g.fillStyle(0xf2d08a, 0.86);
    g.fillEllipse(vpX + 1.2, -1.2, 5.2, 4.4);
    g.fillStyle(0xfff8e6, 0.95);
    g.fillCircle(vpX + 2.2, -2.0, 1.45);

    // Stubby, heavy-bore cast-iron demolition cannon mounted on the nose
    const collarX = r * 0.56;
    const barrelStart = r * 0.68;
    const barrelLen = Math.max(9, barrelEnd - barrelStart);

    // Thick riveted recoil collar
    g.fillStyle(0x26221e, 1);
    g.fillRoundedRect(collarX, -6.4, 7.5, 12.8, 2.2);
    g.lineStyle(1.3, COLOR_BRASS_MID, 0.94);
    g.strokeRoundedRect(collarX, -6.4, 7.5, 12.8, 2.2);

    // Heavy-bore cast-iron cannon barrel
    g.fillStyle(0x2e2b27, 1);
    g.fillRoundedRect(barrelStart, -5.2, barrelLen, 10.4, 1.8);
    g.lineStyle(1.2, 0x706a60, 0.92);
    g.strokeRoundedRect(barrelStart, -5.2, barrelLen, 10.4, 1.8);

    // Tarnished brass cooling bands along the stubby barrel
    g.fillStyle(COLOR_BRASS_MID, 0.92);
    g.fillRect(barrelStart + 2.4, -5.6, 2.4, 11.2);
    g.fillRect(barrelStart + barrelLen * 0.56, -5.6, 2.2, 11.2);

    // Charge / overload / thruster glow conduit strip along barrel centerline
    let conduitColor = COLOR_LEFT_HOOK;
    let conduitAlpha = readyRatio >= 1 ? 0.68 : 0.32;
    if (isPropelling && thrustRatio > 0.02) {
      conduitColor = COLOR_RIGHT_HOOK;
      conduitAlpha = 0.7 + 0.3 * thrustRatio;
    } else if (charge.tier === 'overload' || (charge.canOverload && charge.overloadRatio > 0)) {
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

    // Flared cast-iron muzzle rim & dark bore opening
    g.fillStyle(0x3e3a34, 1);
    g.fillRoundedRect(barrelEnd - 3.6, -6.2, 4.2, 12.4, 1.5);
    g.lineStyle(1.2, COLOR_BRASS_BRIGHT, 0.94);
    g.strokeRoundedRect(barrelEnd - 3.6, -6.2, 4.2, 12.4, 1.5);
    g.fillStyle(0x0f0e0c, 1);
    g.fillRect(barrelEnd - 1.6, -3.2, 2.4, 6.4);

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

    g.save();
    g.translateCanvas(pos.x, pos.y);
    g.rotateCanvas(aimAngle);

    // Cast-iron industrial winch-boom housing
    g.fillStyle(0x24201c, 1);
    g.fillRoundedRect(-6.2, -5.8, 12.4, 11.6, 3.0);
    g.lineStyle(1.4, isDamaged ? 0x6b6052 : COLOR_BRASS_BRIGHT, 0.95);
    g.strokeRoundedRect(-6.2, -5.8, 12.4, 11.6, 3.0);

    // Cable drum & brass collar
    g.fillStyle(0x3a342d, 1);
    g.fillCircle(0, 0, 3.8);
    g.lineStyle(1.6, isDamaged ? 0x52493f : accent, 0.95);
    g.strokeCircle(0, 0, 3.8);

    if (isDamaged) {
      const warnPulse = 0.55 + 0.45 * Math.sin(timeMs * 0.02);
      g.fillStyle(COLOR_HAZARD, 0.35 * warnPulse);
      g.fillCircle(0, 0, 5.2);
      g.lineStyle(1.5, 0xf6cf88, 0.9 * warnPulse);
      g.lineBetween(-2.2, -2.2, 2.2, 2.2);
      g.lineBetween(-2.2, 2.2, 2.2, -2.2);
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
        g.lineStyle(proj.radius * 2.1, 0xe879f9, 0.34);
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

      g.fillStyle(0xe879f9, 0.24);
      g.fillCircle(proj.position.x, proj.position.y, proj.radius * 2.2);
      g.fillStyle(0x22d3ee, 0.48);
      g.fillCircle(proj.position.x, proj.position.y, proj.radius * 1.45);
      g.lineStyle(2.2, 0xe879f9, 0.85);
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
          g.fillRect(0, 48, layer.thickness, VIEWPORT_HEIGHT - 48);
          break;
        case 'right':
          g.fillRect(VIEWPORT_WIDTH - layer.thickness, 48, layer.thickness, VIEWPORT_HEIGHT - 48);
          break;
        case 'top':
          g.fillRect(0, 48, VIEWPORT_WIDTH, layer.thickness);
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
    const y = 58;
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
        case 'ring': {
          const r = p.startRadius + (p.endRadius - p.startRadius) * progress;
          g.lineStyle(2.5 * alpha, p.color, alpha);
          g.strokeCircle(p.x, p.y, r);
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
        color: 0xe879f9,
        age: 0,
        maxAge: 0.2,
      });
      this.spawnSparks(origin, direction, 0x22d3ee, 16, 360, 0.34);
      this.spawnSparks(origin, direction, 0xe879f9, 10, 300, 0.3);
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
    const ringColor = isHeavy ? 0xe879f9 : 0xf97316;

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
}
