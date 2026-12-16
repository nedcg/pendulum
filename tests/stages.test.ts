import { describe, expect, it } from 'vitest';
import { DEFAULT_DEV_PARAMS } from '../src/game/config';
import {
  buildStageWithDevParams,
  STAGES,
  TUTORIAL_STAGE,
  validateStageDefinition,
} from '../src/game/stages';
import { createAsteroidId, createEnemyId, type StageDefinition } from '../src/game/types';

describe('STAGES', () => {
  it('has 3 valid stages passing all structural invariants', () => {
    expect(STAGES).toHaveLength(3);
    for (const stage of STAGES) {
      const errors = validateStageDefinition(stage);
      expect(errors, `Stage ${stage.id} failed validation: ${errors.join('; ')}`).toEqual([]);
      expect(stage.asteroids.some((a) => a.kind === 'heavyBreakable')).toBe(true);
      expect(stage.asteroids.some((a) => a.kind === 'habited')).toBe(true);
      expect(stage.enemies.length).toBeGreaterThanOrEqual(2);
      for (const e of stage.enemies) {
        expect(e.archetype).toBe('spaceship');
      }
    }
    expect(STAGES[0]!.enemies.map((e) => e.tier)).toEqual(['small', 'medium']);
    expect(STAGES[1]!.enemies.map((e) => e.tier)).toEqual(['small', 'medium', 'big']);
    expect(STAGES[2]!.enemies.map((e) => e.tier)).toEqual(['small', 'medium', 'big', 'big']);

    const stage3Boss = STAGES[2]!.boss;
    expect(stage3Boss).toBeDefined();
    expect(stage3Boss?.designation).toBe('RIG-04');
    expect(stage3Boss?.callsign).toBe('BALLAST');
    expect(stage3Boss?.arenaBounds).toEqual({
      minX: 4650,
      maxX: 7050,
      minY: -360,
      maxY: 1080,
    });
    expect(stage3Boss?.arenaAsteroids).toHaveLength(14);
    for (const ast of stage3Boss?.arenaAsteroids ?? []) {
      expect(ast.x).toBeGreaterThanOrEqual(5150);
    }
  });

  it('detects overlapping asteroids, spawn clearance violations, and bad finish lines', () => {
    const badStage: StageDefinition = {
      id: 'bad-stage',
      name: 'Bad Stage',
      length: 2000,
      scrollSpeed: -10,
      robotSpawn: { x: 200, y: 360 },
      finishLineX: 100,
      asteroids: [
        { id: createAsteroidId('a1'), kind: 'anchor', x: 220, y: 360, radius: 40 },
        { id: createAsteroidId('a2'), kind: 'anchor', x: 250, y: 360, radius: 40 },
        { id: createAsteroidId('h1'), kind: 'heavyBreakable', x: 600, y: 360, radius: 48, hp: 0 },
        {
          id: createAsteroidId('hab1'),
          kind: 'habited',
          x: 820,
          y: 360,
          radius: 44,
          defenderHp: 0,
          defenderFireIntervalMs: 0,
        },
      ],
      enemies: [
        { id: createEnemyId('e1'), x: 220, y: 360, radius: 18, hp: 0, fireIntervalMs: 0 },
        { id: createEnemyId('e1'), x: 600, y: 360, radius: 18, hp: 2, fireIntervalMs: 2000 },
      ],
    };

    const errors = validateStageDefinition(badStage);
    expect(errors.some((e) => e.includes('scrollSpeed'))).toBe(true);
    expect(errors.some((e) => e.includes('Finish line'))).toBe(true);
    expect(errors.some((e) => e.includes('too close to robot spawn'))).toBe(true);
    expect(errors.some((e) => e.includes('overlap'))).toBe(true);
    expect(errors.some((e) => e.includes('positive hp'))).toBe(true);
    expect(errors.some((e) => e.includes('positive defenderHp'))).toBe(true);
    expect(errors.some((e) => e.includes('positive defenderFireIntervalMs'))).toBe(true);
    expect(errors.some((e) => e.includes('Duplicate enemy id'))).toBe(true);
    expect(errors.some((e) => e.includes('positive fireIntervalMs'))).toBe(true);
    expect(errors.some((e) => e.includes('overlaps asteroid'))).toBe(true);
  });

  it('uses slower default scroll speeds across all 3 stages', () => {
    expect(STAGES.map((s) => s.scrollSpeed)).toEqual([17, 22, 27]);
  });

  it('scales asteroid density deterministically up and down while preserving stage validity', () => {
    const densities = [0.25, 0.5, 1, 1.5, 2.5];

    for (const stage of STAGES) {
      const same = buildStageWithDevParams(stage, {
        ...DEFAULT_DEV_PARAMS,
        asteroidDensity: 1,
      });
      expect(same).toBe(stage);

      for (const density of densities) {
        const builtA = buildStageWithDevParams(stage, {
          ...DEFAULT_DEV_PARAMS,
          asteroidDensity: density,
        });
        const builtB = buildStageWithDevParams(stage, {
          ...DEFAULT_DEV_PARAMS,
          asteroidDensity: density,
        });

        expect(builtA.asteroids).toEqual(builtB.asteroids);
        const errors = validateStageDefinition(builtA);
        expect(
          errors,
          `Stage ${stage.id} at density ${density} failed: ${errors.join('; ')}`,
        ).toEqual([]);

        if (density < 1) {
          expect(builtA.asteroids.length).toBeLessThan(stage.asteroids.length);
          expect(builtA.asteroids.length).toBeGreaterThanOrEqual(2);
        } else if (density > 1) {
          expect(builtA.asteroids.length).toBeGreaterThan(stage.asteroids.length);
        }
      }
    }
  });

  it('scales enemy density deterministically from 0 to 3x while preserving stage validity', () => {
    for (const stage of STAGES) {
      const zeroEnemies = buildStageWithDevParams(stage, {
        ...DEFAULT_DEV_PARAMS,
        enemyDensity: 0,
      });
      expect(zeroEnemies.enemies).toEqual([]);
      expect(validateStageDefinition(zeroEnemies)).toEqual([]);

      const halfEnemies = buildStageWithDevParams(stage, {
        ...DEFAULT_DEV_PARAMS,
        enemyDensity: 0.5,
      });
      expect(halfEnemies.enemies.length).toBe(Math.round(stage.enemies.length * 0.5));
      expect(validateStageDefinition(halfEnemies)).toEqual([]);

      const denseA = buildStageWithDevParams(stage, {
        ...DEFAULT_DEV_PARAMS,
        asteroidDensity: 2,
        enemyDensity: 2.5,
      });
      const denseB = buildStageWithDevParams(stage, {
        ...DEFAULT_DEV_PARAMS,
        asteroidDensity: 2,
        enemyDensity: 2.5,
      });
      expect(denseA.enemies).toEqual(denseB.enemies);
      expect(denseA.enemies.length).toBeGreaterThan(stage.enemies.length);
      expect(validateStageDefinition(denseA)).toEqual([]);
    }
  });

  it('exports a valid stationary TUTORIAL_STAGE separate from STAGES', () => {
    expect(STAGES).toHaveLength(3);
    expect(STAGES.some((s) => s.id === TUTORIAL_STAGE.id)).toBe(false);
    expect(TUTORIAL_STAGE.id).toBe('stage-tutorial');
    expect(TUTORIAL_STAGE.name).toBe('Training Yard');
    expect(TUTORIAL_STAGE.scrollSpeed).toBe(0);
    expect(validateStageDefinition(TUTORIAL_STAGE)).toEqual([]);
    expect(TUTORIAL_STAGE.asteroids.some((a) => a.kind === 'anchor')).toBe(true);
    expect(TUTORIAL_STAGE.asteroids.some((a) => a.kind === 'breakable')).toBe(true);
    expect(TUTORIAL_STAGE.asteroids.some((a) => a.kind === 'habited')).toBe(true);
    expect(TUTORIAL_STAGE.asteroids.some((a) => a.kind === 'heavyBreakable')).toBe(true);
    expect(TUTORIAL_STAGE.enemies.some((e) => e.tier === 'small')).toBe(true);
  });
});
