import { describe, expect, it } from 'vitest';
import { STAGES, validateStageDefinition } from '../src/game/stages';
import { createAsteroidId, type StageDefinition } from '../src/game/types';

describe('STAGES', () => {
  it('has 3 valid stages passing all structural invariants', () => {
    expect(STAGES).toHaveLength(3);
    for (const stage of STAGES) {
      const errors = validateStageDefinition(stage);
      expect(errors, `Stage ${stage.id} failed validation: ${errors.join('; ')}`).toEqual([]);
    }
  });

  it('detects overlapping asteroids, spawn clearance violations, and bad portals', () => {
    const badStage: StageDefinition = {
      id: 'bad-stage',
      name: 'Bad Stage',
      length: 2000,
      scrollSpeed: -10,
      robotSpawn: { x: 200, y: 360 },
      finishPortal: { x: 100, y: 360, radius: 50 },
      asteroids: [
        { id: createAsteroidId('a1'), kind: 'anchor', x: 220, y: 360, radius: 40 },
        { id: createAsteroidId('a2'), kind: 'anchor', x: 250, y: 360, radius: 40 },
      ],
    };

    const errors = validateStageDefinition(badStage);
    expect(errors.some((e) => e.includes('scrollSpeed'))).toBe(true);
    expect(errors.some((e) => e.includes('Finish portal'))).toBe(true);
    expect(errors.some((e) => e.includes('too close to robot spawn'))).toBe(true);
    expect(errors.some((e) => e.includes('overlap'))).toBe(true);
  });
});
