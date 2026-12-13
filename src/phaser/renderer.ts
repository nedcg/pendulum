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
const COLOR_HABITED_FILL = 0x2c261f;
const COLOR_HABITED_INNER = 0x3f382c;
const COLOR_HABITED_RIM = 0xd97706;
const COLOR_HABITED_GLOW = 0xf97316;
const COLOR_HABITED_CRIMSON = 0xef4444;
const COLOR_BREAKABLE_FILL = 0x451a03;
const COLOR_BREAKABLE_INNER = 0x7c2d12;
const COLOR_BREAKABLE_RIM = 0xd97706;
const COLOR_BREAKABLE_CRACK = 0xfbbf24;
const COLOR_HEAVY_FILL = 0x1e0b3b;
const COLOR_HEAVY_INNER = 0x351468;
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
    this.drawBackground(snapshot, timeMs);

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
    this.drawLeftHazardWall(
      g,
      snapshot.cameraX,
      timeMs,
      snapshot.signal.drainingBoundary === 'left',
      snapshot.signal.strength,
    );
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

  private generateSpeedStreaks(): SpeedStreak[] {
    const rng = createRng(0x3c9e2b71);
    const palette: readonly number[] = [0xbae6fd, 0x38bdf8, 0xe0f2fe, 0x7dd3fc];
    const streaks: SpeedStreak[] = [];
    for (let i = 0; i < 24; i++) {
      const color = palette[Math.floor(rng() * palette.length)] ?? 0xbae6fd;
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

    const { cameraX } = snapshot;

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

    if (snapshot.phase.kind === 'propelling') {
      const ramp = Phaser.Math.Clamp(snapshot.phase.elapsedMs / 320, 0.15, 1);
      const fade =
        snapshot.phase.elapsedMs > snapshot.phase.durationMs - 220
          ? Phaser.Math.Clamp((snapshot.phase.durationMs - snapshot.phase.elapsedMs) / 220, 0.25, 1)
          : 1;
      const intensity = ramp * fade;

      for (const streak of this.speedStreaks) {
        const span = VIEWPORT_WIDTH + streak.length + 40;
        const sx = positiveMod(streak.x - cameraX * streak.speedFactor, span) - streak.length;
        const len = streak.length * (0.65 + 0.55 * ramp);
        g.lineStyle(streak.width, streak.color, streak.alpha * intensity);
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
          highlight: 0x475569,
          shadow: 0x0f172a,
          rim: COLOR_ANCHOR_RIM,
          sunlitRim: 0x94a3b8,
          craterShadow: 0x0b1120,
          craterFloor: 0x182234,
          craterRim: 0x64748b,
          ridge: 0x475569,
          fleckBright: 0x94a3b8,
          fleckDark: 0x0f172a,
        };
      case 'habited': {
        const disturbed = asteroid.disturbed ?? false;
        return {
          fill: COLOR_HABITED_FILL,
          inner: COLOR_HABITED_INNER,
          highlight: 0x524c3a,
          shadow: 0x1a1511,
          rim: disturbed ? COLOR_ANCHOR_RIM : COLOR_HABITED_RIM,
          sunlitRim: disturbed ? 0x94a3b8 : 0xf59e0b,
          craterShadow: 0x120f0c,
          craterFloor: 0x242019,
          craterRim: 0x786f58,
          ridge: 0x57503f,
          fleckBright: 0x8c8267,
          fleckDark: 0x16120e,
        };
      }
      case 'heavyBreakable':
        return {
          fill: COLOR_HEAVY_FILL,
          inner: COLOR_HEAVY_INNER,
          highlight: 0x5b21b6,
          shadow: 0x110524,
          rim: COLOR_HEAVY_RIM,
          sunlitRim: COLOR_HEAVY_SEAM,
          craterShadow: 0x0b0318,
          craterFloor: 0x190933,
          craterRim: 0x7e22ce,
          ridge: 0x6d28d9,
          fleckBright: 0xc084fc,
          fleckDark: 0x0b0318,
        };
      case 'breakable':
        return {
          fill: COLOR_BREAKABLE_FILL,
          inner: COLOR_BREAKABLE_INNER,
          highlight: 0x9a3412,
          shadow: 0x270e02,
          rim: COLOR_BREAKABLE_RIM,
          sunlitRim: 0xf59e0b,
          craterShadow: 0x1c0a01,
          craterFloor: 0x3b1605,
          craterRim: 0xb45309,
          ridge: 0x9a3412,
          fleckBright: 0xd97706,
          fleckDark: 0x220c02,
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
      case 'anchor': {
        const coreRadius = Math.max(8, Math.min(20, rad * 0.34));
        g.fillStyle(0x0b1120, 0.52);
        g.fillCircle(ax, ay, coreRadius + 2);
        g.lineStyle(2.4, COLOR_LEFT_HOOK, 0.62);
        g.strokeCircle(ax, ay, coreRadius);
        g.lineStyle(1.2, 0xe0f2fe, 0.85);
        g.strokeCircle(ax, ay, coreRadius * 0.52);
        return;
      }
      case 'habited': {
        const disturbed = asteroid.disturbed ?? false;
        const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.007);
        const coreRadius = Math.max(10, Math.min(22, rad * 0.36));
        if (!disturbed) {
          g.fillStyle(COLOR_HABITED_CRIMSON, 0.24 * pulse);
          g.fillCircle(ax, ay, coreRadius + 4 * pulse);
          g.fillStyle(0x1c0a0e, 0.95);
          g.fillCircle(ax, ay, coreRadius * 0.85);
          g.lineStyle(2.4, COLOR_HABITED_GLOW, 0.85 * pulse);
          g.strokeCircle(ax, ay, coreRadius);
          g.lineStyle(1.6, COLOR_HABITED_CRIMSON, 0.9);
          g.lineBetween(ax - coreRadius * 0.65, ay, ax + coreRadius * 0.65, ay);
          g.lineBetween(ax, ay - coreRadius * 0.65, ax, ay + coreRadius * 0.65);
          g.fillStyle(0xfef08a, 0.85 * pulse);
          g.fillCircle(ax, ay, coreRadius * 0.26);
        } else {
          g.fillStyle(0x09060a, 0.95);
          g.fillCircle(ax, ay, coreRadius * 0.9);
          g.lineStyle(2, 0x7c2d12, 0.8);
          g.strokeCircle(ax, ay, coreRadius);
          const emberPulse = 0.4 + 0.35 * Math.sin(timeMs * 0.004);
          g.fillStyle(COLOR_HABITED_GLOW, 0.45 * emberPulse);
          g.fillCircle(ax - coreRadius * 0.32, ay + coreRadius * 0.18, 2.4);
          g.fillStyle(COLOR_HABITED_CRIMSON, 0.4 * emberPulse);
          g.fillCircle(ax + coreRadius * 0.28, ay - coreRadius * 0.24, 2.0);
        }
        return;
      }
      case 'heavyBreakable': {
        const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.006);
        g.lineStyle(2.1, COLOR_HEAVY_SEAM, 0.68 + 0.28 * pulse);
        for (const [p0, p1] of shape.cracks) {
          const x0 = ax + (p0.x * cosA - p0.y * sinA) * rad;
          const y0 = ay + (p0.x * sinA + p0.y * cosA) * rad;
          const x1 = ax + (p1.x * cosA - p1.y * sinA) * rad;
          const y1 = ay + (p1.x * sinA + p1.y * cosA) * rad;
          g.lineBetween(x0, y0, x1, y1);
        }

        const crestRadius = Math.max(11, rad * 0.34);
        g.lineStyle(2.1, 0xe879f9, 0.62 * pulse);
        g.strokeCircle(ax, ay, crestRadius + pulse * 2.2);
        g.lineStyle(1.6, 0x22d3ee, 0.78 * pulse);
        g.strokeCircle(ax, ay, crestRadius * 0.58);
        g.fillStyle(0xf0abfc, 0.3 * pulse);
        g.fillCircle(ax, ay, crestRadius * 0.4);
        return;
      }
      case 'breakable': {
        const damageRatio =
          asteroid.maxHp > 0 ? Phaser.Math.Clamp(1 - asteroid.hp / asteroid.maxHp, 0, 1) : 0;
        const crackAlpha = 0.32 + damageRatio * 0.66;
        const crackWidth = 1.2 + damageRatio * 1.5;
        g.lineStyle(crackWidth, damageRatio > 0 ? COLOR_BREAKABLE_CRACK : 0xf97316, crackAlpha);

        for (const [p0, p1] of shape.cracks) {
          const x0 = ax + (p0.x * cosA - p0.y * sinA) * rad;
          const y0 = ay + (p0.x * sinA + p0.y * cosA) * rad;
          const x1 = ax + (p1.x * cosA - p1.y * sinA) * rad;
          const y1 = ay + (p1.x * sinA + p1.y * cosA) * rad;
          g.lineBetween(x0, y0, x1, y1);
        }

        if (damageRatio > 0) {
          g.fillStyle(0xfbbf24, 0.28 + damageRatio * 0.38);
          g.fillCircle(ax, ay, rad * (0.16 + damageRatio * 0.12));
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
    const pulse = 0.78 + 0.22 * Math.sin(timeMs * 0.004);

    g.fillStyle(COLOR_PORTAL_OUTER, 0.025 * pulse);
    g.fillRect(finishLineX - 14, 48, 28, VIEWPORT_HEIGHT - 48);
    g.fillStyle(COLOR_PORTAL_OUTER, 0.055 * pulse);
    g.fillRect(finishLineX - 4, 48, 8, VIEWPORT_HEIGHT - 48);

    const dashLen = 10;
    const gapLen = 10;
    const stride = dashLen + gapLen;
    g.lineStyle(1.3, COLOR_PORTAL_INNER, 0.36 * pulse);
    for (let y = 54; y < VIEWPORT_HEIGHT - 16; y += stride) {
      g.lineBetween(finishLineX, y, finishLineX, Math.min(y + dashLen, VIEWPORT_HEIGHT - 16));
    }

    const chevronSpacing = 76;
    const scrollOffset = positiveMod(timeMs * 0.025, chevronSpacing);
    const chevronX = finishLineX + 10;
    for (let y = 82 + scrollOffset; y < VIEWPORT_HEIGHT - 42; y += chevronSpacing) {
      const wave = 0.55 + 0.45 * Math.sin(timeMs * 0.005 - y * 0.018);
      g.lineStyle(1.2, COLOR_PORTAL_OUTER, 0.24 * wave);
      g.lineBetween(chevronX - 4, y - 4.5, chevronX + 1.5, y);
      g.lineBetween(chevronX - 4, y + 4.5, chevronX + 1.5, y);
    }

    const beaconYs: readonly number[] = [60, VIEWPORT_HEIGHT - 20];
    for (const by of beaconYs) {
      g.fillStyle(COLOR_PORTAL_OUTER, 0.1 * pulse);
      g.fillCircle(finishLineX, by, 8.5 + pulse * 1.5);
      g.lineStyle(1.2, COLOR_PORTAL_OUTER, 0.42);
      g.strokeCircle(finishLineX, by, 5);
      g.fillStyle(COLOR_PORTAL_INNER, 0.6);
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

    const stripWidth = drainingLeft ? 14 : 8;
    const washAlpha = drainingLeft ? (0.22 + 0.16 * drainUrgency) * pulse : 0.14 * pulse;
    g.fillStyle(COLOR_HAZARD, washAlpha);
    g.fillRect(cameraX, 0, stripWidth, VIEWPORT_HEIGHT);

    if (drainingLeft) {
      g.fillStyle(COLOR_HAZARD, 0.1 * drainUrgency * pulse);
      g.fillRect(cameraX + stripWidth, 0, 14, VIEWPORT_HEIGHT);
    }

    const edgeWidth = drainingLeft ? 2.2 : 1.1;
    const edgeAlpha = drainingLeft ? (0.72 + 0.23 * drainUrgency) * pulse : 0.3 * pulse;
    g.lineStyle(edgeWidth, 0xfca5a5, edgeAlpha);
    g.lineBetween(cameraX + 1, 0, cameraX + 1, VIEWPORT_HEIGHT);

    const tickSpacing = 40;
    const offset = positiveMod(timeMs * 0.032, tickSpacing);
    g.lineStyle(drainingLeft ? 1.8 : 1.1, COLOR_HAZARD, drainingLeft ? 0.65 : 0.24);
    for (let y = offset; y < VIEWPORT_HEIGHT; y += tickSpacing) {
      g.lineBetween(cameraX + 1, y, cameraX + stripWidth, y - 6);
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
