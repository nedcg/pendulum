import {
  ENEMY_TIER_SPECS,
  ROBOT_RADIUS,
  STAGE_SPAWN_CLEARANCE,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
} from './config';
import { distance } from './math';
import {
  createAsteroidId,
  createEnemyId,
  type AsteroidConfig,
  type DevParams,
  type EnemyArchetype,
  type EnemyConfig,
  type EnemyTier,
  type StageDefinition,
} from './types';

function anchor(id: string, x: number, y: number, radius: number): AsteroidConfig {
  return {
    id: createAsteroidId(id),
    kind: 'anchor',
    x,
    y,
    radius,
  };
}

function habited(
  id: string,
  x: number,
  y: number,
  radius: number,
  defenderHp = 2,
  defenderFireIntervalMs = 2200,
): AsteroidConfig {
  return {
    id: createAsteroidId(id),
    kind: 'habited',
    x,
    y,
    radius,
    defenderHp,
    defenderFireIntervalMs,
  };
}

function breakable(
  id: string,
  x: number,
  y: number,
  radius: number,
  hp: number,
): AsteroidConfig {
  return {
    id: createAsteroidId(id),
    kind: 'breakable',
    x,
    y,
    radius,
    hp,
  };
}

function heavyBreakable(
  id: string,
  x: number,
  y: number,
  radius: number,
  hp: number,
): AsteroidConfig {
  return {
    id: createAsteroidId(id),
    kind: 'heavyBreakable',
    x,
    y,
    radius,
    hp,
  };
}

function enemy(
  id: string,
  x: number,
  y: number,
  radius: number,
  hp: number,
  fireIntervalMs: number,
  tier: EnemyTier = 'small',
  archetype: EnemyArchetype = 'spaceship',
): EnemyConfig {
  return {
    id: createEnemyId(id),
    x,
    y,
    radius,
    hp,
    fireIntervalMs,
    tier,
    archetype,
  };
}

export const STAGES: readonly StageDefinition[] = [
  {
    id: 'stage-1-drift-yard',
    name: 'Drift Yard',
    length: 3600,
    scrollSpeed: 17,
    robotSpawn: { x: 220, y: 360 },
    finishLineX: 3420,
    asteroids: [
      anchor('s1-a1', 420, 210, 46),
      anchor('s1-a2', 490, 520, 44),
      breakable('s1-b1', 700, 360, 30, 1),
      anchor('s1-a3', 820, 190, 48),
      anchor('s1-a4', 1020, 510, 46),
      breakable('s1-b2', 1180, 310, 28, 1),
      habited('s1-a5', 1340, 220, 50, 2, 2200),
      heavyBreakable('s1-h1', 1450, 355, 48, 6),
      anchor('s1-a6', 1560, 500, 44),
      breakable('s1-b3', 1730, 360, 32, 1),
      anchor('s1-a7', 1900, 200, 46),
      habited('s1-a8', 2140, 520, 48, 2, 2200),
      breakable('s1-b4', 2290, 340, 30, 1),
      anchor('s1-a9', 2460, 210, 46),
      heavyBreakable('s1-h2', 2580, 355, 50, 6),
      anchor('s1-a10', 2700, 500, 46),
      breakable('s1-b5', 2860, 360, 30, 1),
      anchor('s1-a11', 3020, 230, 44),
      anchor('s1-a12', 3180, 500, 42),
    ],
    enemies: [
      {
        ...enemy('s1-e1', 1080, 210, 18, 2, 2500, 'small'),
        healthDrop: { amount: 10, radius: 12, lifetimeMs: 12000 },
      },
      enemy('s1-e2', 2160, 215, 25, 5, 2100, 'medium'),
    ],
    planets: [
      { kind: 'planet', id: 's1-p1', x: 980, y: 90, radius: 58, color: 0x3b5c76, ring: true },
    ],
    obstacles: [
      { kind: 'minefield', id: 's1-o1', x: 1660, y: 170, radius: 70, count: 6 },
    ],
  },
  {
    id: 'stage-2-debris-chokepoint',
    name: 'Debris Chokepoint',
    length: 4400,
    scrollSpeed: 22,
    robotSpawn: { x: 220, y: 360 },
    finishLineX: 4220,
    asteroids: [
      anchor('s2-a1', 430, 200, 46),
      anchor('s2-a2', 460, 530, 46),
      breakable('s2-b1', 680, 310, 34, 2),
      breakable('s2-b2', 690, 420, 30, 1),
      anchor('s2-a3', 900, 190, 50),
      anchor('s2-a4', 960, 540, 48),
      heavyBreakable('s2-h1', 1050, 355, 48, 6),
      breakable('s2-b3', 1200, 360, 36, 2),
      habited('s2-a5', 1420, 220, 48, 2, 2100),
      anchor('s2-a6', 1480, 510, 46),
      breakable('s2-b4', 1710, 290, 32, 1),
      breakable('s2-b5', 1740, 430, 34, 2),
      anchor('s2-a7', 1980, 180, 46),
      anchor('s2-a8', 2060, 530, 48),
      heavyBreakable('s2-h2', 2140, 355, 52, 6),
      breakable('s2-b6', 2300, 355, 38, 2),
      anchor('s2-a9', 2540, 210, 50),
      habited('s2-a10', 2620, 515, 46, 2, 2100),
      breakable('s2-b7', 2860, 300, 32, 2),
      breakable('s2-b8', 2890, 425, 30, 1),
      anchor('s2-a11', 3140, 200, 46),
      anchor('s2-a12', 3240, 520, 48),
      heavyBreakable('s2-h3', 3320, 355, 50, 6),
      breakable('s2-b9', 3500, 360, 36, 2),
      anchor('s2-a13', 3760, 220, 46),
      anchor('s2-a14', 3900, 510, 44),
    ],
    enemies: [
      enemy('s2-e1', 1230, 190, 18, 2, 2400, 'small'),
      {
        ...enemy('s2-e2', 2380, 525, 25, 5, 2050, 'medium'),
        healthDrop: { amount: 12, radius: 12, lifetimeMs: 12000 },
      },
      enemy('s2-e3', 3620, 210, 34, 8, 1900, 'big'),
    ],
    planets: [
      { kind: 'moon', id: 's2-p1', x: 1800, y: 110, radius: 72, color: 0x6a4f6d, orbitRadius: 96 },
    ],
    obstacles: [
      { kind: 'bulkhead', id: 's2-o1', x: 3020, y: 120, width: 22, height: 470 },
    ],
  },
  {
    id: 'stage-3-slingshot-run',
    name: 'Slingshot Run',
    length: 5200,
    scrollSpeed: 27,
    robotSpawn: { x: 220, y: 360 },
    finishLineX: 5010,
    asteroids: [
      anchor('s3-a1', 450, 200, 44),
      anchor('s3-a2', 780, 520, 44),
      breakable('s3-b1', 980, 340, 32, 1),
      anchor('s3-a3', 1140, 185, 46),
      breakable('s3-b2', 1360, 390, 34, 2),
      habited('s3-a4', 1520, 530, 46, 2, 2000),
      heavyBreakable('s3-h1', 1690, 360, 50, 6),
      anchor('s3-a5', 1880, 195, 44),
      breakable('s3-b3', 2090, 350, 34, 2),
      anchor('s3-a6', 2260, 520, 46),
      breakable('s3-b4', 2480, 280, 30, 1),
      anchor('s3-a7', 2640, 190, 44),
      heavyBreakable('s3-h2', 2810, 360, 52, 6),
      anchor('s3-a8', 2980, 525, 48),
      breakable('s3-b5', 3200, 360, 36, 2),
      habited('s3-a9', 3380, 195, 44, 2, 2000),
      anchor('s3-a10', 3720, 515, 46),
      breakable('s3-b6', 3940, 310, 32, 1),
      breakable('s3-b7', 3960, 430, 32, 2),
      anchor('s3-a11', 4160, 205, 46),
      heavyBreakable('s3-h3', 4320, 355, 54, 6),
      anchor('s3-a12', 4500, 510, 46),
      anchor('s3-a13', 4740, 230, 42),
    ],
    enemies: [
      enemy('s3-e1', 860, 220, 18, 2, 2400, 'small'),
      enemy('s3-e2', 1940, 515, 25, 5, 2000, 'medium'),
      {
        ...enemy('s3-e3', 3180, 200, 34, 8, 1850, 'big'),
        healthDrop: { amount: 16, radius: 13, lifetimeMs: 12000 },
      },
      enemy('s3-e4', 4420, 195, 34, 8, 1850, 'big'),
    ],
    planets: [
      { kind: 'planet', id: 's3-p1', x: 2360, y: 90, radius: 86, color: 0x4a6f62, ring: true },
      { kind: 'moon', id: 's3-p2', x: 4080, y: 610, radius: 42, color: 0x78624e, orbitRadius: 60 },
    ],
    obstacles: [
      { kind: 'minefield', id: 's3-o1', x: 2860, y: 160, radius: 84, count: 8 },
      { kind: 'bulkhead', id: 's3-o2', x: 4680, y: 90, width: 26, height: 500 },
    ],
    boss: {
      id: createEnemyId('s3-boss-rig04'),
      designation: 'RIG-04',
      callsign: 'BALLAST',
      title: 'WARDEN OF THE OUTER OCULUS',
      storyLines: [
        'INCOMING HAIL // RIG-04 "BALLAST" // SECTOR 03 BULKHEAD WARDEN',
        'Commissioned twelve years before RIG-09 Pendulum to seal the outer concrete rings.',
        'When the builders vanished, Ballast welded its locks shut under Civic Order 44: NO VESSEL PASSES THE OCULUS.',
        'Arena bulkhead expanding. Use the radar minimap to track Ballast, anchor on the masonry ribs, and break its hull.',
      ],
      radius: 44,
      hp: 40,
      arenaBounds: {
        minX: 4650,
        maxX: 7050,
        minY: -360,
        maxY: 1080,
      },
      spawnPosition: { x: 6450, y: 360 },
      arenaAsteroids: [
        anchor('s3-ba1', 5240, -180, 48),
        anchor('s3-ba2', 5260, 210, 46),
        anchor('s3-ba3', 5260, 560, 46),
        anchor('s3-ba4', 5240, 900, 48),
        breakable('s3-bb1', 5580, 360, 34, 2),
        anchor('s3-ba5', 5660, -100, 48),
        anchor('s3-ba6', 5660, 820, 48),
        breakable('s3-bb2', 5960, 140, 34, 2),
        breakable('s3-bb3', 5960, 580, 34, 2),
        anchor('s3-ba7', 6120, -180, 48),
        anchor('s3-ba8', 6120, 900, 48),
        anchor('s3-ba9', 6660, -120, 46),
        breakable('s3-bb4', 6740, 360, 34, 2),
        anchor('s3-ba10', 6660, 840, 46),
      ],
    },
  },
];

export const TUTORIAL_STAGE: StageDefinition = {
  id: 'stage-tutorial',
  name: 'Training Yard',
  length: 2600,
  scrollSpeed: 0,
  robotSpawn: { x: 220, y: 360 },
  finishLineX: 2360,
  asteroids: [
    anchor('tut-a1', 440, 220, 46),
    anchor('tut-a2', 480, 520, 44),
    breakable('tut-b1', 720, 360, 32, 1),
    anchor('tut-a3', 920, 210, 48),
    habited('tut-hab1', 1180, 500, 48, 2, 2400),
    anchor('tut-a4', 1420, 220, 46),
    anchor('tut-a5', 1760, 200, 46),
    anchor('tut-a6', 1760, 520, 46),
    heavyBreakable('tut-h1', 1940, 360, 48, 6),
    anchor('tut-a7', 2140, 230, 44),
  ],
  enemies: [
    {
      ...enemy('tut-e1', 1420, 430, 18, 2, 2600, 'small'),
      healthDrop: { amount: 10, radius: 12, lifetimeMs: 12000 },
    },
    enemy('tut-e2', 1840, 170, 22, 4, 2200, 'medium', 'crawler'),
  ],
  planets: [
    { kind: 'planet', id: 'tut-p1', x: 650, y: 90, radius: 62, color: 0x4d6470, ring: true },
  ],
  obstacles: [
    { kind: 'minefield', id: 'tut-o1', x: 1540, y: 160, radius: 54, count: 5 },
    { kind: 'bulkhead', id: 'tut-o2', x: 2240, y: 110, width: 20, height: 480 },
  ],
};

export function validateStageDefinition(stage: StageDefinition): readonly string[] {
  const errors: string[] = [];

  if (stage.id.trim().length === 0) {
    errors.push('Stage id must be non-empty');
  }
  if (stage.name.trim().length === 0) {
    errors.push('Stage name must be non-empty');
  }
  if (stage.length < VIEWPORT_WIDTH) {
    errors.push(`Stage length (${stage.length}) must be >= ${VIEWPORT_WIDTH}`);
  }
  if (stage.scrollSpeed < 0) {
    errors.push(`Stage scrollSpeed (${stage.scrollSpeed}) must be non-negative`);
  }

  if (
    stage.robotSpawn.x <= ROBOT_RADIUS ||
    stage.robotSpawn.x >= VIEWPORT_WIDTH - ROBOT_RADIUS ||
    stage.robotSpawn.y <= ROBOT_RADIUS ||
    stage.robotSpawn.y >= VIEWPORT_HEIGHT - ROBOT_RADIUS
  ) {
    errors.push('Robot spawn must be inside the initial viewport with radius margin');
  }

  const finalCameraX = stage.length - VIEWPORT_WIDTH;
  if (stage.finishLineX <= stage.robotSpawn.x + 200) {
    errors.push('Finish line must be more than 200px past robot spawn');
  }
  if (stage.finishLineX < finalCameraX || stage.finishLineX > stage.length) {
    errors.push('Finish line must lie inside the final viewport');
  }

  const seenIds = new Set<string>();
  for (let i = 0; i < stage.asteroids.length; i++) {
    const ast = stage.asteroids[i];
    if (!ast) continue;

    if (seenIds.has(ast.id)) {
      errors.push(`Duplicate asteroid id: ${ast.id}`);
    }
    seenIds.add(ast.id);

    if (ast.radius <= 0) {
      errors.push(`Asteroid ${ast.id} must have positive radius`);
    }
    if ((ast.kind === 'breakable' || ast.kind === 'heavyBreakable') && ast.hp <= 0) {
      errors.push(`Breakable asteroid ${ast.id} must have positive hp`);
    }
    if (ast.kind === 'habited') {
      if (ast.defenderHp <= 0) {
        errors.push(`Habited asteroid ${ast.id} must have positive defenderHp`);
      }
      if (ast.defenderFireIntervalMs <= 0) {
        errors.push(`Habited asteroid ${ast.id} must have positive defenderFireIntervalMs`);
      }
    }

    const distToSpawn = distance(stage.robotSpawn, { x: ast.x, y: ast.y });
    const minSpawnDist = ROBOT_RADIUS + ast.radius + STAGE_SPAWN_CLEARANCE;
    if (distToSpawn < minSpawnDist) {
      errors.push(
        `Asteroid ${ast.id} is too close to robot spawn (${distToSpawn.toFixed(1)} < ${minSpawnDist})`,
      );
    }

    for (let j = i + 1; j < stage.asteroids.length; j++) {
      const other = stage.asteroids[j];
      if (!other) continue;
      const centerDist = distance({ x: ast.x, y: ast.y }, { x: other.x, y: other.y });
      if (centerDist < ast.radius + other.radius) {
        errors.push(`Asteroids ${ast.id} and ${other.id} overlap`);
      }
    }
  }

  const seenEnemyIds = new Set<string>();
  for (const planet of stage.planets ?? []) {
    if (planet.radius <= 0) {
      errors.push(`Planet ${planet.id} must have positive radius`);
    }
    if (planet.kind === 'moon' && planet.orbitRadius <= 0) {
      errors.push(`Moon ${planet.id} must have positive orbitRadius`);
    }
  }
  for (const obstacle of stage.obstacles ?? []) {
    if (obstacle.kind === 'minefield' && (obstacle.radius <= 0 || obstacle.count <= 0)) {
      errors.push(`Minefield ${obstacle.id} must have positive radius and count`);
    }
    if (obstacle.kind === 'bulkhead' && (obstacle.width <= 0 || obstacle.height <= 0)) {
      errors.push(`Bulkhead ${obstacle.id} must have positive dimensions`);
    }
  }
  for (let i = 0; i < stage.enemies.length; i++) {
    const enemyCfg = stage.enemies[i];
    if (!enemyCfg) continue;

    if (seenEnemyIds.has(enemyCfg.id)) {
      errors.push(`Duplicate enemy id: ${enemyCfg.id}`);
    }
    seenEnemyIds.add(enemyCfg.id);

    if (enemyCfg.radius <= 0) {
      errors.push(`Enemy ${enemyCfg.id} must have positive radius`);
    }
    if (enemyCfg.hp <= 0) {
      errors.push(`Enemy ${enemyCfg.id} must have positive hp`);
    }
    if (enemyCfg.fireIntervalMs <= 0) {
      errors.push(`Enemy ${enemyCfg.id} must have positive fireIntervalMs`);
    }

    const distToSpawn = distance(stage.robotSpawn, { x: enemyCfg.x, y: enemyCfg.y });
    const minSpawnDist = ROBOT_RADIUS + enemyCfg.radius + STAGE_SPAWN_CLEARANCE;
    if (distToSpawn < minSpawnDist) {
      errors.push(
        `Enemy ${enemyCfg.id} is too close to robot spawn (${distToSpawn.toFixed(1)} < ${minSpawnDist})`,
      );
    }

    for (const ast of stage.asteroids) {
      const centerDist = distance({ x: enemyCfg.x, y: enemyCfg.y }, { x: ast.x, y: ast.y });
      if (centerDist < enemyCfg.radius + ast.radius) {
        errors.push(`Enemy ${enemyCfg.id} overlaps asteroid ${ast.id}`);
      }
    }

    for (let j = i + 1; j < stage.enemies.length; j++) {
      const other = stage.enemies[j];
      if (!other) continue;
      const centerDist = distance({ x: enemyCfg.x, y: enemyCfg.y }, { x: other.x, y: other.y });
      if (centerDist < enemyCfg.radius + other.radius) {
        errors.push(`Enemies ${enemyCfg.id} and ${other.id} overlap`);
      }
    }
  }

  if (stage.boss) {
    const boss = stage.boss;
    const bounds = boss.arenaBounds;
    if (seenEnemyIds.has(boss.id)) {
      errors.push(`Boss id duplicates an enemy id: ${boss.id}`);
    }
    if (boss.radius <= 0) {
      errors.push(`Boss ${boss.id} must have positive radius`);
    }
    if (boss.hp <= 0) {
      errors.push(`Boss ${boss.id} must have positive hp`);
    }
    if (bounds.maxX - bounds.minX < VIEWPORT_WIDTH || bounds.maxY - bounds.minY < VIEWPORT_HEIGHT) {
      errors.push(`Boss ${boss.id} arenaBounds must be at least viewport size`);
    }
    if (
      boss.spawnPosition.x - boss.radius < bounds.minX ||
      boss.spawnPosition.x + boss.radius > bounds.maxX ||
      boss.spawnPosition.y - boss.radius < bounds.minY ||
      boss.spawnPosition.y + boss.radius > bounds.maxY
    ) {
      errors.push(`Boss ${boss.id} spawnPosition must lie inside arenaBounds`);
    }

    for (let i = 0; i < boss.arenaAsteroids.length; i++) {
      const ast = boss.arenaAsteroids[i];
      if (!ast) continue;
      if (seenIds.has(ast.id)) {
        errors.push(`Duplicate boss arena asteroid id: ${ast.id}`);
      }
      seenIds.add(ast.id);

      if (ast.radius <= 0) {
        errors.push(`Boss arena asteroid ${ast.id} must have positive radius`);
      }
      if ((ast.kind === 'breakable' || ast.kind === 'heavyBreakable') && ast.hp <= 0) {
        errors.push(`Boss arena breakable asteroid ${ast.id} must have positive hp`);
      }
      if (
        ast.x - ast.radius < bounds.minX ||
        ast.x + ast.radius > bounds.maxX ||
        ast.y - ast.radius < bounds.minY ||
        ast.y + ast.radius > bounds.maxY
      ) {
        errors.push(`Boss arena asteroid ${ast.id} lies outside arenaBounds`);
      }
      if (ast.x - ast.radius <= stage.finishLineX) {
        errors.push(`Boss arena asteroid ${ast.id} overlaps finishLineX`);
      }
      const distToBoss = distance(boss.spawnPosition, { x: ast.x, y: ast.y });
      if (distToBoss < boss.radius + ast.radius) {
        errors.push(`Boss arena asteroid ${ast.id} overlaps boss spawn`);
      }
      for (let j = i + 1; j < boss.arenaAsteroids.length; j++) {
        const other = boss.arenaAsteroids[j];
        if (!other) continue;
        const centerDist = distance({ x: ast.x, y: ast.y }, { x: other.x, y: other.y });
        if (centerDist < ast.radius + other.radius) {
          errors.push(`Boss arena asteroids ${ast.id} and ${other.id} overlap`);
        }
      }
    }
  }

  return errors;
}

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickEvenly<T>(items: readonly T[], count: number): T[] {
  if (count <= 0 || items.length === 0) {
    return [];
  }
  if (count >= items.length) {
    return [...items];
  }
  if (count === 1) {
    const mid = items[Math.floor((items.length - 1) / 2)];
    return mid !== undefined ? [mid] : [];
  }
  const pickedIndices = new Set<number>();
  const result: T[] = [];
  for (let i = 0; i < count; i++) {
    const idx = Math.round((i * (items.length - 1)) / (count - 1));
    if (!pickedIndices.has(idx)) {
      pickedIndices.add(idx);
      const item = items[idx];
      if (item !== undefined) {
        result.push(item);
      }
    }
  }
  return result;
}

function scaleAsteroids(
  stage: StageDefinition,
  asteroidDensity: number,
): readonly AsteroidConfig[] {
  if (Math.abs(asteroidDensity - 1) < 1e-6) {
    return stage.asteroids;
  }

  if (asteroidDensity < 1) {
    const targetCount = Math.max(2, Math.round(stage.asteroids.length * asteroidDensity));
    if (stage.asteroids.length <= targetCount) {
      return stage.asteroids;
    }

    const anchors = stage.asteroids
      .filter((a) => a.kind === 'anchor' || a.kind === 'habited')
      .sort((a, b) => a.x - b.x);
    const breakables = stage.asteroids
      .filter((a) => a.kind === 'breakable' || a.kind === 'heavyBreakable')
      .sort((a, b) => a.x - b.x);

    const anchorShare =
      stage.asteroids.length > 0 ? anchors.length / stage.asteroids.length : 1;
    let targetAnchors = Math.min(
      anchors.length,
      Math.max(
        Math.min(2, anchors.length),
        Math.round(targetCount * Math.max(anchorShare, 0.7)),
      ),
    );
    let targetBreakables = Math.min(breakables.length, targetCount - targetAnchors);
    if (targetAnchors + targetBreakables < targetCount) {
      targetAnchors = Math.min(anchors.length, targetCount - targetBreakables);
    }

    const selectedIds = new Set<string>([
      ...pickEvenly(anchors, targetAnchors).map((a) => a.id),
      ...pickEvenly(breakables, targetBreakables).map((a) => a.id),
    ]);

    return stage.asteroids.filter((a) => selectedIds.has(a.id));
  }

  const targetCount = Math.round(stage.asteroids.length * asteroidDensity);
  if (targetCount <= stage.asteroids.length) {
    return stage.asteroids;
  }

  const asteroids: AsteroidConfig[] = [...stage.asteroids];
  const rand = createPrng(hashSeed(stage.id));
  const toAdd = targetCount - asteroids.length;
  const maxAttemptsPerAsteroid = 80;
  const asteroidPadding = 14;
  const spawnPadding = 8;

  for (let extraIndex = 1; extraIndex <= toAdd; extraIndex++) {
    for (let attempt = 0; attempt < maxAttemptsPerAsteroid; attempt++) {
      const isAnchor = rand() < 0.55;
      const radius = isAnchor
        ? Math.round(36 + rand() * 12)
        : Math.round(26 + rand() * 10);
      const minX = Math.max(
        stage.robotSpawn.x + ROBOT_RADIUS + radius + STAGE_SPAWN_CLEARANCE + 20,
        340,
      );
      const maxX = Math.max(
        minX + 1,
        Math.min(stage.length - 120, stage.finishLineX - radius - 40),
      );
      const minY = radius + 36;
      const maxY = VIEWPORT_HEIGHT - radius - 36;

      const x = Math.round(minX + rand() * (maxX - minX));
      const y = Math.round(minY + rand() * (maxY - minY));
      const pos = { x, y };

      const minSpawnDist = ROBOT_RADIUS + radius + STAGE_SPAWN_CLEARANCE + spawnPadding;
      if (distance(stage.robotSpawn, pos) < minSpawnDist) {
        continue;
      }

      let overlaps = false;
      for (const existing of asteroids) {
        const minDist = radius + existing.radius + asteroidPadding;
        if (distance(pos, { x: existing.x, y: existing.y }) < minDist) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) {
        for (const enemyCfg of stage.enemies) {
          const minDist = radius + enemyCfg.radius + asteroidPadding;
          if (distance(pos, { x: enemyCfg.x, y: enemyCfg.y }) < minDist) {
            overlaps = true;
            break;
          }
        }
      }
      if (overlaps) {
        continue;
      }

      const id = createAsteroidId(`${stage.id}-dev-${extraIndex}`);
      if (isAnchor) {
        asteroids.push({ id, kind: 'anchor', x, y, radius });
      } else {
        const hp = rand() < 0.55 ? 1 : 2;
        asteroids.push({ id, kind: 'breakable', x, y, radius, hp });
      }
      break;
    }
  }

  return asteroids;
}

function scaleEnemies(
  stage: StageDefinition,
  asteroids: readonly AsteroidConfig[],
  enemyDensity: number,
): readonly EnemyConfig[] {
  if (enemyDensity <= 0.001) {
    return [];
  }
  if (Math.abs(enemyDensity - 1) < 1e-6) {
    return stage.enemies;
  }

  if (enemyDensity < 1) {
    const targetCount = Math.round(stage.enemies.length * enemyDensity);
    if (targetCount <= 0) {
      return [];
    }
    if (targetCount >= stage.enemies.length) {
      return stage.enemies;
    }
    const sorted = [...stage.enemies].sort((a, b) => a.x - b.x);
    const selectedIds = new Set<string>(pickEvenly(sorted, targetCount).map((e) => e.id));
    return stage.enemies.filter((e) => selectedIds.has(e.id));
  }

  const targetCount = Math.round(stage.enemies.length * enemyDensity);
  if (targetCount <= stage.enemies.length) {
    return stage.enemies;
  }

  const enemies: EnemyConfig[] = [...stage.enemies];
  const rand = createPrng(hashSeed(`${stage.id}:enemies`));
  const toAdd = targetCount - enemies.length;
  const maxAttemptsPerEnemy = 100;
  const asteroidPadding = 16;
  const enemyPadding = 24;
  const spawnPadding = 8;

  for (let extraIndex = 1; extraIndex <= toAdd; extraIndex++) {
    const tierRoll = rand();
    const tier: EnemyTier =
      tierRoll < 0.55 ? 'small' : tierRoll < 0.85 ? 'medium' : 'big';
    const spec = ENEMY_TIER_SPECS[tier];
    const { radius, hp, fireIntervalMs } = spec;

    for (let attempt = 0; attempt < maxAttemptsPerEnemy; attempt++) {
      const minX = Math.max(
        stage.robotSpawn.x + ROBOT_RADIUS + radius + STAGE_SPAWN_CLEARANCE + 40,
        380,
      );
      const maxX = Math.max(
        minX + 1,
        Math.min(stage.length - 140, stage.finishLineX - radius - 80),
      );
      const minY = radius + 54;
      const maxY = VIEWPORT_HEIGHT - radius - 54;

      const x = Math.round(minX + rand() * (maxX - minX));
      const y = Math.round(minY + rand() * (maxY - minY));
      const pos = { x, y };

      const minSpawnDist = ROBOT_RADIUS + radius + STAGE_SPAWN_CLEARANCE + spawnPadding;
      if (distance(stage.robotSpawn, pos) < minSpawnDist) {
        continue;
      }

      let overlaps = false;
      for (const ast of asteroids) {
        if (distance(pos, { x: ast.x, y: ast.y }) < radius + ast.radius + asteroidPadding) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) {
        for (const existing of enemies) {
          if (distance(pos, { x: existing.x, y: existing.y }) < radius + existing.radius + enemyPadding) {
            overlaps = true;
            break;
          }
        }
      }
      if (overlaps) {
        continue;
      }

      enemies.push({
        id: createEnemyId(`${stage.id}-dev-e-${extraIndex}`),
        x,
        y,
        radius,
        hp,
        fireIntervalMs,
        tier,
        archetype: 'spaceship',
      });
      break;
    }
  }

  return enemies;
}

export function buildStageWithDevParams(
  stage: StageDefinition,
  params: DevParams,
): StageDefinition {
  const asteroidsUnchanged = Math.abs(params.asteroidDensity - 1) < 1e-6;
  const enemiesUnchanged = Math.abs(params.enemyDensity - 1) < 1e-6;
  if (asteroidsUnchanged && enemiesUnchanged) {
    return stage;
  }

  const asteroids = scaleAsteroids(stage, params.asteroidDensity);
  const enemies = scaleEnemies(stage, asteroids, params.enemyDensity);

  if (asteroids === stage.asteroids && enemies === stage.enemies) {
    return stage;
  }

  return {
    ...stage,
    asteroids,
    enemies,
  };
}
