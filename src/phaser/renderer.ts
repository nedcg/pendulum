import * as Phaser from 'phaser';
import {
  CANNON_MUZZLE_OFFSET,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
} from '../game/config';
import { computeShoulderWorldPosition } from '../game/hooks';
import type {
  AsteroidId,
  AsteroidSnapshot,
  CannonChargeTier,
  DeathBoundary,
  EnemySnapshot,
  HookHand,
  HookState,
  ProjectileSnapshot,
  RobotSnapshot,
  Vec2,
  WorldEvent,
  WorldSnapshot,
} from '../game/types';

const COLOR_BG = 0x070b14;
const COLOR_LEFT_HOOK = 0x38bdf8;
const COLOR_RIGHT_HOOK = 0xf59e0b;
const COLOR_ANCHOR_FILL = 0x1e293b;
const COLOR_ANCHOR_INNER = 0x334155;
const COLOR_ANCHOR_RIM = 0x64748b;
const COLOR_HABITED_FILL = 0x2a1419;
const COLOR_HABITED_INNER = 0x451a22;
const COLOR_HABITED_RIM = 0xd97706;
const COLOR_HABITED_GLOW = 0xf97316;
const COLOR_HABITED_CRIMSON = 0xef4444;
const COLOR_BREAKABLE_FILL = 0x451a03;
const COLOR_BREAKABLE_INNER = 0x7c2d12;
const COLOR_BREAKABLE_RIM = 0xd97706;
const COLOR_BREAKABLE_CRACK = 0xfbbf24;
const COLOR_HEAVY_FILL = 0x2e1065;
const COLOR_HEAVY_INNER = 0x4c1d95;
const COLOR_HEAVY_RIM = 0xd946ef;
const COLOR_HEAVY_SEAM = 0xf0abfc;
const COLOR_ENEMY_FILL = 0x450a0a;
const COLOR_ENEMY_INNER = 0x7f1d1d;
const COLOR_ENEMY_RIM = 0xef4444;
const COLOR_HEAL = 0x4ade80;
const COLOR_HAZARD = 0xef4444;
const COLOR_PORTAL_OUTER = 0x22d3ee;
const COLOR_PORTAL_INNER = 0xa7f3d0;
const EDGE_WARNING_DISTANCE = 110;

interface Star {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly alpha: number;
  readonly parallax: number;
  readonly color: number;
}

interface AsteroidShape {
  readonly angles: readonly number[];
  readonly radii: readonly number[];
  readonly cracks: readonly (readonly [Vec2, Vec2])[];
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
  private readonly asteroidShapes = new Map<AsteroidId, AsteroidShape>();
  private particles: Particle[] = [];

  constructor(scene: Phaser.Scene) {
    this.bgGraphics = scene.add.graphics().setScrollFactor(0).setDepth(0);
    this.worldGraphics = scene.add.graphics().setScrollFactor(1).setDepth(10);
    this.overlayGraphics = scene.add.graphics().setScrollFactor(0).setDepth(20);
    this.stars = this.generateStars();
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
          this.spawnRadialSparks(event.point, 0xf87171, 10, 200, 0.24);
          break;
        case 'enemyDestroyed':
          this.spawnEnemyExplosion(event.position, event.radius);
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
        case 'propulsionStarted': {
          const backDir: Vec2 = { x: -1, y: 0 };
          this.spawnSparks(event.position, backDir, COLOR_PORTAL_OUTER, 18, 360, 0.42);
          this.spawnSparks(event.position, backDir, COLOR_PORTAL_INNER, 12, 260, 0.34);
          this.particles.push({
            kind: 'ring',
            x: event.position.x,
            y: event.position.y,
            startRadius: 8,
            endRadius: 68,
            color: COLOR_PORTAL_OUTER,
            age: 0,
            maxAge: 0.32,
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

  emitPropulsionExhaust(robot: RobotSnapshot, elapsedMs: number): void {
    const cosA = Math.cos(robot.aimAngle);
    const sinA = Math.sin(robot.aimAngle);
    const muzzle: Vec2 = {
      x: robot.position.x + cosA * (CANNON_MUZZLE_OFFSET + 2),
      y: robot.position.y + sinA * (CANNON_MUZZLE_OFFSET + 2),
    };
    const direction: Vec2 = { x: cosA, y: sinA };
    const ramp = Phaser.Math.Clamp(elapsedMs / 250, 0.3, 1);

    this.spawnSparks(muzzle, direction, COLOR_PORTAL_OUTER, 3, 420 * ramp, 0.28);
    this.spawnSparks(muzzle, direction, 0xe0f2fe, 2, 320 * ramp, 0.2);

    if (Math.random() < 0.24) {
      this.particles.push({
        kind: 'ring',
        x: muzzle.x + cosA * 10,
        y: muzzle.y + sinA * 10,
        startRadius: 4,
        endRadius: 24 * ramp,
        color: COLOR_PORTAL_INNER,
        age: 0,
        maxAge: 0.2,
      });
    }
  }

  render(snapshot: WorldSnapshot, aimWorld: Vec2, timeMs: number): void {
    this.drawBackground(snapshot.cameraX, timeMs);

    const g = this.worldGraphics;
    g.clear();

    this.drawFinishLine(g, snapshot.finishLineX, timeMs);

    for (const asteroid of snapshot.asteroids) {
      this.drawAsteroid(g, asteroid, timeMs);
    }

    for (const enemy of snapshot.enemies) {
      this.drawEnemy(g, enemy, timeMs);
    }

    this.drawHook(g, snapshot.robot, 'left', snapshot.robot.hooks.left, timeMs);
    this.drawHook(g, snapshot.robot, 'right', snapshot.robot.hooks.right, timeMs);
    this.drawAimReticle(g, snapshot.robot, aimWorld, snapshot.phase.kind);
    this.drawRobot(g, snapshot.robot, timeMs);
    if (snapshot.phase.kind === 'propelling') {
      this.drawPropulsionPlume(
        g,
        snapshot.robot,
        snapshot.phase.elapsedMs,
        snapshot.phase.durationMs,
        timeMs,
      );
    }

    for (const proj of snapshot.projectiles) {
      this.drawProjectile(g, proj);
    }

    this.drawParticles(g);
    this.drawLeftHazardWall(g, snapshot.cameraX, timeMs);
    this.drawEdgeWarnings(snapshot, timeMs);
  }

  destroy(): void {
    this.bgGraphics.destroy();
    this.worldGraphics.destroy();
    this.overlayGraphics.destroy();
    this.particles = [];
  }

  private generateStars(): Star[] {
    const rng = createRng(0x5a7f1c3d);
    const palette: readonly number[] = [0xe2e8f0, 0xbae6fd, 0xfef3c7, 0x94a3b8];
    const layers: readonly { count: number; parallax: number; minR: number; maxR: number; alpha: number }[] = [
      { count: 70, parallax: 0.12, minR: 0.7, maxR: 1.3, alpha: 0.42 },
      { count: 48, parallax: 0.28, minR: 1.1, maxR: 1.9, alpha: 0.65 },
      { count: 26, parallax: 0.52, minR: 1.5, maxR: 2.5, alpha: 0.88 },
    ];

    const stars: Star[] = [];
    for (const layer of layers) {
      for (let i = 0; i < layer.count; i++) {
        const colorIndex = Math.floor(rng() * palette.length);
        const color = palette[colorIndex] ?? 0xe2e8f0;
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

  private drawBackground(cameraX: number, timeMs: number): void {
    const g = this.bgGraphics;
    g.clear();

    g.fillStyle(COLOR_BG, 1);
    g.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);

    const gridSpacing = 160;
    const gridOffsetX = positiveMod(-cameraX * 0.18, gridSpacing);
    g.lineStyle(1, 0x132036, 0.32);
    for (let x = gridOffsetX; x < VIEWPORT_WIDTH; x += gridSpacing) {
      g.lineBetween(x, 0, x, VIEWPORT_HEIGHT);
    }
    for (let y = 80; y < VIEWPORT_HEIGHT; y += gridSpacing) {
      g.lineBetween(0, y, VIEWPORT_WIDTH, y);
    }

    const twinklePhase = timeMs * 0.0025;
    for (let i = 0; i < this.stars.length; i++) {
      const star = this.stars[i];
      if (!star) {
        continue;
      }
      const sx = positiveMod(star.x - cameraX * star.parallax, VIEWPORT_WIDTH);
      const twinkle = 0.82 + 0.18 * Math.sin(twinklePhase + i * 1.37);
      g.fillStyle(star.color, star.alpha * twinkle);
      g.fillCircle(sx, star.y, star.radius);
    }
  }

  private getAsteroidShape(id: AsteroidId): AsteroidShape {
    const existing = this.asteroidShapes.get(id);
    if (existing) {
      return existing;
    }

    const rng = createRng(hashString(id));
    const vertexCount = 9 + Math.floor(rng() * 4);
    const angles: number[] = [];
    const radii: number[] = [];

    for (let i = 0; i < vertexCount; i++) {
      const baseAngle = (i / vertexCount) * Phaser.Math.TAU;
      const jitter = (rng() - 0.5) * (Phaser.Math.TAU / vertexCount) * 0.28;
      angles.push(baseAngle + jitter);
      radii.push(0.84 + rng() * 0.2);
    }

    const cracks: [Vec2, Vec2][] = [];
    const crackCount = 4;
    for (let i = 0; i < crackCount; i++) {
      const a = rng() * Phaser.Math.TAU;
      const innerR = 0.12 + rng() * 0.2;
      const outerR = 0.68 + rng() * 0.22;
      cracks.push([
        { x: Math.cos(a) * innerR, y: Math.sin(a) * innerR },
        { x: Math.cos(a + 0.18) * outerR, y: Math.sin(a + 0.18) * outerR },
      ]);
    }

    const shape: AsteroidShape = { angles, radii, cracks };
    this.asteroidShapes.set(id, shape);
    return shape;
  }

  private drawAsteroid(
    g: Phaser.GameObjects.Graphics,
    asteroid: AsteroidSnapshot,
    timeMs: number,
  ): void {
    const shape = this.getAsteroidShape(asteroid.id);
    const outerPoints: Phaser.Math.Vector2[] = [];
    const innerPoints: Phaser.Math.Vector2[] = [];

    for (let i = 0; i < shape.angles.length; i++) {
      const a = (shape.angles[i] ?? 0) + asteroid.angle;
      const rScale = shape.radii[i] ?? 1;
      const r = asteroid.radius * rScale;
      outerPoints.push(
        new Phaser.Math.Vector2(
          asteroid.position.x + Math.cos(a) * r,
          asteroid.position.y + Math.sin(a) * r,
        ),
      );
      innerPoints.push(
        new Phaser.Math.Vector2(
          asteroid.position.x + Math.cos(a) * r * 0.64,
          asteroid.position.y + Math.sin(a) * r * 0.64,
        ),
      );
    }

    switch (asteroid.kind) {
      case 'anchor': {
        g.fillStyle(COLOR_ANCHOR_FILL, 1);
        g.fillPoints(outerPoints, true, true);

        g.fillStyle(COLOR_ANCHOR_INNER, 0.72);
        g.fillPoints(innerPoints, true, true);

        g.lineStyle(2.2, COLOR_ANCHOR_RIM, 0.95);
        g.strokePoints(outerPoints, true, true);

        const coreRadius = Math.max(8, Math.min(20, asteroid.radius * 0.34));
        g.lineStyle(2.5, COLOR_LEFT_HOOK, 0.55);
        g.strokeCircle(asteroid.position.x, asteroid.position.y, coreRadius);
        g.lineStyle(1.2, 0xe0f2fe, 0.85);
        g.strokeCircle(asteroid.position.x, asteroid.position.y, coreRadius * 0.52);
        return;
      }
      case 'habited': {
        const disturbed = asteroid.disturbed ?? false;
        const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.007);

        g.fillStyle(COLOR_HABITED_FILL, 1);
        g.fillPoints(outerPoints, true, true);

        g.fillStyle(COLOR_HABITED_INNER, 0.78);
        g.fillPoints(innerPoints, true, true);

        g.lineStyle(2.5, disturbed ? COLOR_ANCHOR_RIM : COLOR_HABITED_RIM, 0.95);
        g.strokePoints(outerPoints, true, true);

        const coreRadius = Math.max(10, Math.min(22, asteroid.radius * 0.36));
        if (!disturbed) {
          g.fillStyle(COLOR_HABITED_CRIMSON, 0.26 * pulse);
          g.fillCircle(asteroid.position.x, asteroid.position.y, coreRadius + 4 * pulse);
          g.fillStyle(0x1c0a0e, 0.95);
          g.fillCircle(asteroid.position.x, asteroid.position.y, coreRadius * 0.85);
          g.lineStyle(2.4, COLOR_HABITED_GLOW, 0.85 * pulse);
          g.strokeCircle(asteroid.position.x, asteroid.position.y, coreRadius);
          g.lineStyle(1.6, COLOR_HABITED_CRIMSON, 0.9);
          g.lineBetween(
            asteroid.position.x - coreRadius * 0.65,
            asteroid.position.y,
            asteroid.position.x + coreRadius * 0.65,
            asteroid.position.y,
          );
          g.lineBetween(
            asteroid.position.x,
            asteroid.position.y - coreRadius * 0.65,
            asteroid.position.x,
            asteroid.position.y + coreRadius * 0.65,
          );
          g.fillStyle(0xfef08a, 0.85 * pulse);
          g.fillCircle(asteroid.position.x, asteroid.position.y, coreRadius * 0.26);
        } else {
          g.fillStyle(0x09060a, 0.95);
          g.fillCircle(asteroid.position.x, asteroid.position.y, coreRadius * 0.9);
          g.lineStyle(2, 0x7c2d12, 0.8);
          g.strokeCircle(asteroid.position.x, asteroid.position.y, coreRadius);
          const emberPulse = 0.4 + 0.35 * Math.sin(timeMs * 0.004);
          g.fillStyle(COLOR_HABITED_GLOW, 0.45 * emberPulse);
          g.fillCircle(
            asteroid.position.x - coreRadius * 0.32,
            asteroid.position.y + coreRadius * 0.18,
            2.4,
          );
          g.fillStyle(COLOR_HABITED_CRIMSON, 0.4 * emberPulse);
          g.fillCircle(
            asteroid.position.x + coreRadius * 0.28,
            asteroid.position.y - coreRadius * 0.24,
            2.0,
          );
        }
        return;
      }
      case 'heavyBreakable': {
        const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.006);

        g.fillStyle(COLOR_HEAVY_FILL, 1);
        g.fillPoints(outerPoints, true, true);

        g.fillStyle(COLOR_HEAVY_INNER, 0.82);
        g.fillPoints(innerPoints, true, true);

        g.lineStyle(3, COLOR_HEAVY_RIM, 0.95);
        g.strokePoints(outerPoints, true, true);

        g.lineStyle(2.2, COLOR_HEAVY_SEAM, 0.72 + 0.25 * pulse);
        const cosA = Math.cos(asteroid.angle);
        const sinA = Math.sin(asteroid.angle);
        for (const [p0, p1] of shape.cracks) {
          const x0 = asteroid.position.x + (p0.x * cosA - p0.y * sinA) * asteroid.radius;
          const y0 = asteroid.position.y + (p0.x * sinA + p0.y * cosA) * asteroid.radius;
          const x1 = asteroid.position.x + (p1.x * cosA - p1.y * sinA) * asteroid.radius;
          const y1 = asteroid.position.y + (p1.x * sinA + p1.y * cosA) * asteroid.radius;
          g.lineBetween(x0, y0, x1, y1);
        }

        const crestRadius = Math.max(11, asteroid.radius * 0.34);
        g.lineStyle(2.2, 0xe879f9, 0.65 * pulse);
        g.strokeCircle(asteroid.position.x, asteroid.position.y, crestRadius + pulse * 2.5);
        g.lineStyle(1.8, 0x22d3ee, 0.8 * pulse);
        g.strokeCircle(asteroid.position.x, asteroid.position.y, crestRadius * 0.6);
        g.fillStyle(0xf0abfc, 0.32 * pulse);
        g.fillCircle(asteroid.position.x, asteroid.position.y, crestRadius * 0.42);
        return;
      }
      case 'breakable': {
        g.fillStyle(COLOR_BREAKABLE_FILL, 1);
        g.fillPoints(outerPoints, true, true);

        g.fillStyle(COLOR_BREAKABLE_INNER, 0.78);
        g.fillPoints(innerPoints, true, true);

        g.lineStyle(2.2, COLOR_BREAKABLE_RIM, 0.95);
        g.strokePoints(outerPoints, true, true);

        const damaged = asteroid.maxHp > 0 && asteroid.hp < asteroid.maxHp;
        const crackAlpha = damaged ? 0.95 : 0.32;
        const crackWidth = damaged ? 2.4 : 1.2;
        g.lineStyle(crackWidth, damaged ? COLOR_BREAKABLE_CRACK : 0xf97316, crackAlpha);

        const cosA = Math.cos(asteroid.angle);
        const sinA = Math.sin(asteroid.angle);
        for (const [p0, p1] of shape.cracks) {
          const x0 = asteroid.position.x + (p0.x * cosA - p0.y * sinA) * asteroid.radius;
          const y0 = asteroid.position.y + (p0.x * sinA + p0.y * cosA) * asteroid.radius;
          const x1 = asteroid.position.x + (p1.x * cosA - p1.y * sinA) * asteroid.radius;
          const y1 = asteroid.position.y + (p1.x * sinA + p1.y * cosA) * asteroid.radius;
          g.lineBetween(x0, y0, x1, y1);
        }

        if (damaged) {
          g.fillStyle(0xfbbf24, 0.45);
          g.fillCircle(asteroid.position.x, asteroid.position.y, asteroid.radius * 0.22);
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
      g.lineStyle(2.2, 0xf97316, 0.25 + charge * 0.65);
      g.beginPath();
      g.arc(x, y, r + 6, -Math.PI / 2, -Math.PI / 2 + charge * Phaser.Math.TAU, false);
      g.strokePath();
    }

    const sides = 6;
    const hullPoints: Phaser.Math.Vector2[] = [];
    const innerPoints: Phaser.Math.Vector2[] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Phaser.Math.TAU + Math.PI / 6;
      const rr = i % 2 === 0 ? r * 1.08 : r * 0.88;
      hullPoints.push(new Phaser.Math.Vector2(x + Math.cos(a) * rr, y + Math.sin(a) * rr));
      innerPoints.push(
        new Phaser.Math.Vector2(x + Math.cos(a) * rr * 0.58, y + Math.sin(a) * rr * 0.58),
      );
    }

    g.fillStyle(COLOR_ENEMY_FILL, 1);
    g.fillPoints(hullPoints, true, true);
    g.fillStyle(COLOR_ENEMY_INNER, 0.85);
    g.fillPoints(innerPoints, true, true);
    g.lineStyle(2.2, COLOR_ENEMY_RIM, 0.95);
    g.strokePoints(hullPoints, true, true);

    const cosA = Math.cos(enemy.aimAngle);
    const sinA = Math.sin(enemy.aimAngle);
    const perpX = -sinA;
    const perpY = cosA;
    const barrelStart = r * 0.3;
    const barrelEnd = r + 8;
    const halfW = 3.6;

    const barrelPts = [
      new Phaser.Math.Vector2(
        x + cosA * barrelStart + perpX * halfW,
        y + sinA * barrelStart + perpY * halfW,
      ),
      new Phaser.Math.Vector2(
        x + cosA * barrelEnd + perpX * (halfW * 0.72),
        y + sinA * barrelEnd + perpY * (halfW * 0.72),
      ),
      new Phaser.Math.Vector2(
        x + cosA * barrelEnd - perpX * (halfW * 0.72),
        y + sinA * barrelEnd - perpY * (halfW * 0.72),
      ),
      new Phaser.Math.Vector2(
        x + cosA * barrelStart - perpX * halfW,
        y + sinA * barrelStart - perpY * halfW,
      ),
    ];

    g.fillStyle(0x991b1b, 1);
    g.fillPoints(barrelPts, true, true);
    g.lineStyle(1.3, 0xfca5a5, 0.92);
    g.strokePoints(barrelPts, true, true);

    g.fillStyle(charge > 0.75 ? 0xfef08a : 0xef4444, 0.9 * pulse);
    g.fillCircle(x, y, 4.5);

    if (charge > 0.55) {
      const muzzleX = x + cosA * barrelEnd;
      const muzzleY = y + sinA * barrelEnd;
      g.fillStyle(0xf97316, 0.45 * charge * pulse);
      g.fillCircle(muzzleX, muzzleY, 4 + charge * 4);
      g.fillStyle(0xfef2f2, 0.9);
      g.fillCircle(muzzleX, muzzleY, 2.2);
    }

    if (enemy.maxHp > 1 && enemy.hp < enemy.maxHp) {
      const pipSize = 5;
      const pipGap = 3;
      const totalW = enemy.maxHp * pipSize + (enemy.maxHp - 1) * pipGap;
      const startX = x - totalW / 2;
      const pipY = y - r - 12;
      for (let i = 0; i < enemy.maxHp; i++) {
        const px = startX + i * (pipSize + pipGap);
        g.fillStyle(i < enemy.hp ? COLOR_ENEMY_RIM : 0x1e293b, 0.95);
        g.fillRect(px, pipY, pipSize, 4);
      }
    }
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
    const slack = isAnchored && !isTaut ? Math.max(0, hook.chainLength - dist) : 0;

    const midX = (shoulder.x + tip.x) * 0.5;
    const midY = (shoulder.y + tip.y) * 0.5;
    const perpX = -dy / dist;
    const perpY = dx / dist;
    const sagSign = hand === 'left' ? -1 : 1;
    const sagAmount = Math.min(48, slack * 0.45) * sagSign;
    const ctrlX = midX + perpX * sagAmount;
    const ctrlY = midY + perpY * sagAmount;

    const linkSpacing = 12;
    const steps = Math.max(2, Math.ceil(dist / linkSpacing));

    if (isReeling) {
      const reelPulse = 0.65 + 0.35 * Math.sin(timeMs * 0.025);
      g.lineStyle(10, 0x22d3ee, 0.24 * reelPulse);
      g.lineBetween(shoulder.x, shoulder.y, tip.x, tip.y);
      g.lineStyle(4.5, accent, 0.52 * reelPulse);
      g.lineBetween(shoulder.x, shoulder.y, tip.x, tip.y);
      g.lineStyle(2.4, 0xf8fafc, 0.95);
      g.lineBetween(shoulder.x, shoulder.y, tip.x, tip.y);
    } else if (isTaut) {
      g.lineStyle(6, accent, 0.24);
      g.lineBetween(shoulder.x, shoulder.y, tip.x, tip.y);
      g.lineStyle(2.4, 0xf8fafc, 0.9);
      g.lineBetween(shoulder.x, shoulder.y, tip.x, tip.y);
    }

    let prevX = shoulder.x;
    let prevY = shoulder.y;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const inv = 1 - t;
      const straight = isTaut || isReeling;
      const px = straight
        ? shoulder.x + dx * t
        : inv * inv * shoulder.x + 2 * inv * t * ctrlX + t * t * tip.x;
      const py = straight
        ? shoulder.y + dy * t
        : inv * inv * shoulder.y + 2 * inv * t * ctrlY + t * t * tip.y;

      const linkColor = isReeling
        ? i % 2 === 0
          ? 0x22d3ee
          : 0xf8fafc
        : i % 2 === 0
          ? accent
          : 0xcbd5e1;
      g.lineStyle(straight ? 2.6 : 2.0, linkColor, straight ? 1 : 0.85);
      g.lineBetween(prevX, prevY, px, py);

      if (i < steps) {
        g.fillStyle(0x0f172a, 1);
        g.fillCircle(px, py, 2.2);
        g.lineStyle(1.1, linkColor, 0.9);
        g.strokeCircle(px, py, 2.6);
      }

      prevX = px;
      prevY = py;
    }

    const tangentX = isTaut || isReeling ? dx : tip.x - ctrlX;
    const tangentY = isTaut || isReeling ? dy : tip.y - ctrlY;
    const headAngle = Math.atan2(tangentY, tangentX);
    this.drawHarpoonHead(g, tip, headAngle, accent, isTaut, isReeling, timeMs);
  }

  private drawHarpoonHead(
    g: Phaser.GameObjects.Graphics,
    tip: Vec2,
    angle: number,
    color: number,
    isTaut: boolean,
    isReeling: boolean,
    timeMs: number,
  ): void {
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const tipX = tip.x + cosA * 5;
    const tipY = tip.y + sinA * 5;
    const leftX = tip.x - cosA * 8 - sinA * 5.5;
    const leftY = tip.y - sinA * 8 + cosA * 5.5;
    const rightX = tip.x - cosA * 8 + sinA * 5.5;
    const rightY = tip.y - sinA * 8 - cosA * 5.5;

    if (isReeling) {
      const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.028);
      g.fillStyle(0x22d3ee, 0.28 * pulse);
      g.fillCircle(tip.x, tip.y, 13 + pulse * 3);
      g.lineStyle(2.4, 0x22d3ee, 0.9 * pulse);
      g.strokeCircle(tip.x, tip.y, 10 + pulse * 2);
    }

    g.fillStyle(isReeling ? 0xe0f2fe : color, 1);
    g.fillTriangle(tipX, tipY, leftX, leftY, rightX, rightY);
    g.lineStyle(1.2, 0xf8fafc, 0.9);
    g.strokeTriangle(tipX, tipY, leftX, leftY, rightX, rightY);

    if (isTaut && !isReeling) {
      g.lineStyle(2, color, 0.75);
      g.strokeCircle(tip.x, tip.y, 9);
    }
  }

  private drawAimReticle(
    g: Phaser.GameObjects.Graphics,
    robot: RobotSnapshot,
    aimWorld: Vec2,
    phaseKind: WorldSnapshot['phase']['kind'],
  ): void {
    if (phaseKind === 'dead' || phaseKind === 'propelling' || phaseKind === 'cleared') {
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
      g.lineStyle(1.2, 0x94a3b8, 0.35);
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
    g.lineStyle(1.5, 0x38bdf8, 0.8);
    g.strokeCircle(aimWorld.x, aimWorld.y, r);
    g.lineBetween(aimWorld.x - r - 4, aimWorld.y, aimWorld.x - r + 2, aimWorld.y);
    g.lineBetween(aimWorld.x + r - 2, aimWorld.y, aimWorld.x + r + 4, aimWorld.y);
    g.lineBetween(aimWorld.x, aimWorld.y - r - 4, aimWorld.x, aimWorld.y - r + 2);
    g.lineBetween(aimWorld.x, aimWorld.y + r - 2, aimWorld.x, aimWorld.y + r + 4);
  }

  private drawRobot(g: Phaser.GameObjects.Graphics, robot: RobotSnapshot, timeMs: number): void {
    const { x, y } = robot.position;
    const r = robot.radius;
    const speed = Math.hypot(robot.velocity.x, robot.velocity.y);

    if (speed > 25) {
      const vx = -robot.velocity.x / speed;
      const vy = -robot.velocity.y / speed;
      const intensity = Math.min(1, speed / 340);
      const flameLen = 10 + intensity * 16 + Math.sin(timeMs * 0.04) * 3;
      const baseX = x + vx * (r - 2);
      const baseY = y + vy * (r - 2);
      const tipX = baseX + vx * flameLen;
      const tipY = baseY + vy * flameLen;
      const sideX = -vy * (5 + intensity * 3);
      const sideY = vx * (5 + intensity * 3);

      g.fillStyle(0x38bdf8, 0.42 * intensity);
      g.fillTriangle(tipX, tipY, baseX + sideX, baseY + sideY, baseX - sideX, baseY - sideY);
      g.fillStyle(0xe0f2fe, 0.65 * intensity);
      g.fillCircle(baseX + vx * 3, baseY + vy * 3, 3.5);
    }

    const readyRatio =
      robot.cannonCooldownMaxMs > 0
        ? Math.max(0, Math.min(1, 1 - robot.cannonCooldownMs / robot.cannonCooldownMaxMs))
        : 1;
    const ringRadius = r + 5;
    if (readyRatio < 1) {
      g.lineStyle(2.2, 0x334155, 0.55);
      g.strokeCircle(x, y, ringRadius);
      g.lineStyle(2.4, 0xfbbf24, 0.9);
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
      g.lineStyle(1.4, 0x38bdf8, 0.35);
      g.strokeCircle(x, y, ringRadius);
    }

    const leftShoulder = computeShoulderWorldPosition(robot.position, robot.aimAngle, 'left');
    const rightShoulder = computeShoulderWorldPosition(robot.position, robot.aimAngle, 'right');

    g.fillStyle(0x0f172a, 1);
    g.fillCircle(leftShoulder.x, leftShoulder.y, 5.5);
    g.lineStyle(2, COLOR_LEFT_HOOK, 0.95);
    g.strokeCircle(leftShoulder.x, leftShoulder.y, 5.5);

    g.fillStyle(0x0f172a, 1);
    g.fillCircle(rightShoulder.x, rightShoulder.y, 5.5);
    g.lineStyle(2, COLOR_RIGHT_HOOK, 0.95);
    g.strokeCircle(rightShoulder.x, rightShoulder.y, 5.5);

    g.fillStyle(0x1e293b, 1);
    g.fillCircle(x, y, r);
    g.lineStyle(2.5, 0x94a3b8, 1);
    g.strokeCircle(x, y, r);

    g.fillStyle(0x0f172a, 1);
    g.fillCircle(x, y, r * 0.58);
    g.lineStyle(1.4, 0x475569, 0.9);
    g.strokeCircle(x, y, r * 0.58);

    const visorX = x + Math.cos(robot.aimAngle) * 4;
    const visorY = y + Math.sin(robot.aimAngle) * 4;
    g.fillStyle(0x38bdf8, 0.92);
    g.fillCircle(visorX, visorY, 4.2);

    const cosA = Math.cos(robot.aimAngle);
    const sinA = Math.sin(robot.aimAngle);
    const perpX = -sinA;
    const perpY = cosA;
    const barrelStart = r * 0.45;
    const barrelEnd = CANNON_MUZZLE_OFFSET + 2;
    const halfW = 4.2;

    const p0 = new Phaser.Math.Vector2(
      x + cosA * barrelStart + perpX * halfW,
      y + sinA * barrelStart + perpY * halfW,
    );
    const p1 = new Phaser.Math.Vector2(
      x + cosA * barrelEnd + perpX * (halfW * 0.8),
      y + sinA * barrelEnd + perpY * (halfW * 0.8),
    );
    const p2 = new Phaser.Math.Vector2(
      x + cosA * barrelEnd - perpX * (halfW * 0.8),
      y + sinA * barrelEnd - perpY * (halfW * 0.8),
    );
    const p3 = new Phaser.Math.Vector2(
      x + cosA * barrelStart - perpX * halfW,
      y + sinA * barrelStart - perpY * halfW,
    );

    g.fillStyle(0x64748b, 1);
    g.fillPoints([p0, p1, p2, p3], true, true);
    g.lineStyle(1.4, 0xe2e8f0, 0.95);
    g.strokePoints([p0, p1, p2, p3], true, true);

    const muzzleX = x + cosA * barrelEnd;
    const muzzleY = y + sinA * barrelEnd;

    if (readyRatio >= 1 && robot.cannonCharge.tier === 'none') {
      g.fillStyle(0xfef08a, 0.85);
      g.fillCircle(muzzleX, muzzleY, 2.4);
    }

    const charge = robot.cannonCharge;
    if (charge.tier !== 'none') {
      const chargePulse = 0.75 + 0.25 * Math.sin(timeMs * 0.03);
      const normalColor = charge.normalRatio >= 1 ? 0xfef08a : 0xf59e0b;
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

        g.lineStyle(isFullOverload ? 3.2 : 2.4, 0x22d3ee, 0.92 * overloadPulse);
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
          g.lineStyle(2.2, 0xe879f9, 0.85 * overloadPulse);
          g.strokeCircle(x, y, overloadRingR + 3.5);
          g.fillStyle(0x22d3ee, 0.35 * overloadPulse);
          g.fillCircle(muzzleX, muzzleY, orbRadius * 2.5);
          g.lineStyle(2, 0xe879f9, 0.9 * overloadPulse);
          g.strokeCircle(muzzleX, muzzleY, orbRadius * 1.65);
        }

        const shoulders: readonly Vec2[] = [leftShoulder, rightShoulder];
        for (let s = 0; s < shoulders.length; s++) {
          const sh = shoulders[s];
          if (!sh) {
            continue;
          }
          const midArcX = (sh.x + muzzleX) * 0.5 + perpX * (s === 0 ? -1 : 1) * (8 + Math.sin(timeMs * 0.05 + s * 2.1) * 5);
          const midArcY = (sh.y + muzzleY) * 0.5 + perpY * (s === 0 ? -1 : 1) * (8 + Math.cos(timeMs * 0.05 + s * 2.1) * 5);
          g.lineStyle(isFullOverload ? 2.6 : 1.8, s === 0 ? 0x22d3ee : 0xe879f9, 0.85 * overloadPulse);
          g.lineBetween(sh.x, sh.y, midArcX, midArcY);
          g.lineBetween(midArcX, midArcY, muzzleX, muzzleY);
        }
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

  private drawFinishLine(
    g: Phaser.GameObjects.Graphics,
    finishLineX: number,
    timeMs: number,
  ): void {
    const pulse = 0.72 + 0.28 * Math.sin(timeMs * 0.005);

    g.fillStyle(COLOR_PORTAL_OUTER, 0.06 * pulse);
    g.fillRect(finishLineX - 24, 0, 48, VIEWPORT_HEIGHT);
    g.fillStyle(COLOR_PORTAL_OUTER, 0.14 * pulse);
    g.fillRect(finishLineX - 9, 0, 18, VIEWPORT_HEIGHT);
    g.fillStyle(COLOR_PORTAL_INNER, 0.22 * pulse);
    g.fillRect(finishLineX - 2.5, 0, 5, VIEWPORT_HEIGHT);

    g.lineStyle(2.4, COLOR_PORTAL_INNER, 0.92);
    g.lineBetween(finishLineX, 0, finishLineX, VIEWPORT_HEIGHT);

    const chevronSpacing = 54;
    const scrollOffset = positiveMod(timeMs * 0.04, chevronSpacing);
    const chevronX = finishLineX + 12;
    for (let y = 70 + scrollOffset; y < VIEWPORT_HEIGHT - 36; y += chevronSpacing) {
      const wave = 0.55 + 0.45 * Math.sin(timeMs * 0.006 - y * 0.02);
      g.lineStyle(2.2, COLOR_PORTAL_OUTER, 0.65 * wave);
      g.lineBetween(chevronX - 6, y - 7, chevronX + 2, y);
      g.lineBetween(chevronX - 6, y + 7, chevronX + 2, y);
      g.lineStyle(1.6, COLOR_PORTAL_INNER, 0.55 * wave);
      g.lineBetween(chevronX + 2, y - 5, chevronX + 8, y);
      g.lineBetween(chevronX + 2, y + 5, chevronX + 8, y);
    }

    const beaconYs: readonly number[] = [62, VIEWPORT_HEIGHT - 22];
    for (const by of beaconYs) {
      g.fillStyle(COLOR_PORTAL_OUTER, 0.24 * pulse);
      g.fillCircle(finishLineX, by, 16 + pulse * 3);
      g.lineStyle(2, COLOR_PORTAL_OUTER, 0.9);
      g.strokeCircle(finishLineX, by, 10);
      g.fillStyle(COLOR_PORTAL_INNER, 0.95);
      g.fillCircle(finishLineX, by, 5);
      g.fillStyle(0xffffff, 0.95);
      g.fillCircle(finishLineX, by, 2.2);
    }
  }

  private drawPropulsionPlume(
    g: Phaser.GameObjects.Graphics,
    robot: RobotSnapshot,
    elapsedMs: number,
    durationMs: number,
    timeMs: number,
  ): void {
    const ramp = Phaser.Math.Clamp(elapsedMs / 250, 0.25, 1);
    const fade =
      elapsedMs > durationMs - 200
        ? Phaser.Math.Clamp((durationMs - elapsedMs) / 200, 0.2, 1)
        : 1;
    const power = ramp * fade;

    const cosA = Math.cos(robot.aimAngle);
    const sinA = Math.sin(robot.aimAngle);
    const perpX = -sinA;
    const perpY = cosA;

    const muzzleX = robot.position.x + cosA * (CANNON_MUZZLE_OFFSET + 2);
    const muzzleY = robot.position.y + sinA * (CANNON_MUZZLE_OFFSET + 2);
    const flicker = 0.88 + 0.12 * Math.sin(timeMs * 0.065) + 0.08 * Math.cos(timeMs * 0.11);

    const outerLen = 132 * power * flicker;
    const outerHalfW = 19 * power;
    const outerTipX = muzzleX + cosA * outerLen;
    const outerTipY = muzzleY + sinA * outerLen;
    g.fillStyle(0x0ea5e9, 0.32 * power);
    g.fillTriangle(
      outerTipX,
      outerTipY,
      muzzleX + perpX * outerHalfW,
      muzzleY + perpY * outerHalfW,
      muzzleX - perpX * outerHalfW,
      muzzleY - perpY * outerHalfW,
    );

    const midLen = 96 * power * flicker;
    const midHalfW = 12.5 * power;
    const midTipX = muzzleX + cosA * midLen;
    const midTipY = muzzleY + sinA * midLen;
    g.fillStyle(COLOR_PORTAL_OUTER, 0.62 * power);
    g.fillTriangle(
      midTipX,
      midTipY,
      muzzleX + perpX * midHalfW,
      muzzleY + perpY * midHalfW,
      muzzleX - perpX * midHalfW,
      muzzleY - perpY * midHalfW,
    );

    const coreLen = 60 * power * flicker;
    const coreHalfW = 6 * power;
    const coreTipX = muzzleX + cosA * coreLen;
    const coreTipY = muzzleY + sinA * coreLen;
    g.fillStyle(0xf0fdfa, 0.92 * power);
    g.fillTriangle(
      coreTipX,
      coreTipY,
      muzzleX + perpX * coreHalfW,
      muzzleY + perpY * coreHalfW,
      muzzleX - perpX * coreHalfW,
      muzzleY - perpY * coreHalfW,
    );

    const ringCount = 3;
    for (let i = 0; i < ringCount; i++) {
      const t = positiveMod(timeMs * 0.0045 + i / ringCount, 1);
      const dist = (14 + t * 92) * power;
      const rx = muzzleX + cosA * dist;
      const ry = muzzleY + sinA * dist;
      const halfSpan = (7 + t * 14) * power;
      const alpha = (1 - t) * 0.85 * power;
      g.lineStyle(2.4 * (1 - t * 0.45), i % 2 === 0 ? COLOR_PORTAL_INNER : COLOR_PORTAL_OUTER, alpha);
      g.lineBetween(
        rx - perpX * halfSpan,
        ry - perpY * halfSpan,
        rx + perpX * halfSpan,
        ry + perpY * halfSpan,
      );
    }

    g.fillStyle(COLOR_PORTAL_OUTER, 0.45 * power);
    g.fillCircle(muzzleX, muzzleY, 13 * power);
    g.fillStyle(0xffffff, 0.95 * power);
    g.fillCircle(muzzleX, muzzleY, 5.5 * power);
  }

  private drawLeftHazardWall(g: Phaser.GameObjects.Graphics, cameraX: number, timeMs: number): void {
    const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.008);

    g.fillStyle(COLOR_HAZARD, 0.18 * pulse);
    g.fillRect(cameraX, 0, 14, VIEWPORT_HEIGHT);
    g.fillStyle(COLOR_HAZARD, 0.08 * pulse);
    g.fillRect(cameraX + 14, 0, 22, VIEWPORT_HEIGHT);

    g.lineStyle(3, 0xfca5a5, 0.95 * pulse);
    g.lineBetween(cameraX + 2, 0, cameraX + 2, VIEWPORT_HEIGHT);

    const tickSpacing = 36;
    const offset = positiveMod(timeMs * 0.045, tickSpacing);
    g.lineStyle(2, COLOR_HAZARD, 0.8);
    for (let y = offset; y < VIEWPORT_HEIGHT; y += tickSpacing) {
      g.lineBetween(cameraX + 2, y, cameraX + 12, y - 8);
    }
  }

  private drawEdgeWarnings(snapshot: WorldSnapshot, timeMs: number): void {
    const g = this.overlayGraphics;
    g.clear();

    if (snapshot.phase.kind !== 'playing' && snapshot.phase.kind !== 'paused') {
      return;
    }

    const screenX = snapshot.robot.position.x - snapshot.cameraX;
    const screenY = snapshot.robot.position.y;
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

  private drawSignalEdgeGlow(
    g: Phaser.GameObjects.Graphics,
    boundary: DeathBoundary,
    strength: number,
    pulse: number,
  ): void {
    const intensity = (0.35 + 0.65 * (1 - Phaser.Math.Clamp(strength, 0, 1))) * (0.75 + 0.25 * pulse);
    const layers: readonly { readonly thickness: number; readonly alpha: number }[] = [
      { thickness: 48, alpha: 0.14 * intensity },
      { thickness: 22, alpha: 0.24 * intensity },
      { thickness: 8, alpha: 0.45 * intensity },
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
      clamped <= 0.35 ? COLOR_HAZARD : clamped <= 0.65 ? 0xf59e0b : 0x38bdf8;
    const borderColor = draining ? COLOR_HAZARD : 0x38bdf8;

    g.fillStyle(0x09101f, 0.88);
    g.fillRoundedRect(x - padX, y - padY, barW + padX * 2, barH + padY * 2, 6);
    g.lineStyle(1.4, borderColor, 0.85 * pulse);
    g.strokeRoundedRect(x - padX, y - padY, barW + padX * 2, barH + padY * 2, 6);

    g.fillStyle(0x1e293b, 1);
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

  private spawnEnemyExplosion(origin: Vec2, radius: number): void {
    const shardCount = 9;
    for (let i = 0; i < shardCount; i++) {
      const angle = (i / shardCount) * Phaser.Math.TAU + (Math.random() - 0.5) * 0.4;
      const speed = 90 + Math.random() * 190;
      this.particles.push({
        kind: 'shard',
        x: origin.x,
        y: origin.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        angle: Math.random() * Phaser.Math.TAU,
        spin: (Math.random() - 0.5) * 11,
        size: 4 + Math.random() * 5,
        color: COLOR_ENEMY_INNER,
        rimColor: 0xf97316,
        age: 0,
        maxAge: 0.45 + Math.random() * 0.25,
      });
    }
    this.spawnRadialSparks(origin, 0xf97316, 16, 250, 0.38);
    this.spawnRadialSparks(origin, 0xfef08a, 8, 170, 0.28);
    this.particles.push({
      kind: 'ring',
      x: origin.x,
      y: origin.y,
      startRadius: radius * 0.5,
      endRadius: radius * 3.1,
      color: COLOR_ENEMY_RIM,
      age: 0,
      maxAge: 0.34,
    });
  }
}
