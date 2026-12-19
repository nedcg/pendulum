import { describe, expect, it } from 'vitest';
import { FIXED_DT_MS } from '../../src/game/config';
import { createAsteroidId, type InputFrame, type StageDefinition } from '../../src/game/types';
import { GameWorld } from '../../src/game/world';

type Action = 'idle' | 'left' | 'right' | 'fire' | 'reelLeft';

const ACTIONS: readonly Action[] = ['idle', 'left', 'right', 'fire', 'reelLeft'];

const stage: StageDefinition = {
  id: 'formal-hook-stage',
  name: 'Formal Hook Stage',
  length: 3000,
  scrollSpeed: 1,
  robotSpawn: { x: 300, y: 360 },
  finishLineX: 2800,
  asteroids: [
    {
      id: createAsteroidId('formal-anchor'),
      kind: 'anchor',
      x: 520,
      y: 360,
      radius: 40,
    },
  ],
  enemies: [],
};

const legalTransitions: Readonly<Record<string, readonly string[]>> = {
  stowed: ['stowed', 'flying'],
  flying: ['flying', 'anchored', 'retracting'],
  anchored: ['anchored', 'retracting', 'stowed'],
  retracting: ['retracting', 'stowed'],
  damaged: ['damaged', 'stowed'],
};

function inputFor(action: Action): InputFrame {
  return {
    aimWorld: { x: 520, y: 360 },
    toggleLeftHook: action === 'left',
    toggleRightHook: action === 'right',
    fireCannon: action === 'fire',
    holdLeftHook: action === 'reelLeft',
  };
}

function enumerateSequences(
  depth: number,
  prefix: readonly Action[] = [],
): readonly (readonly Action[])[] {
  if (depth === 0) {
    return [prefix];
  }
  return ACTIONS.flatMap((action) =>
    enumerateSequences(depth - 1, [...prefix, action]),
  );
}

describe('formal hook lifecycle verification', () => {
  it('exhaustively preserves legal hook transitions for five input frames', () => {
    const sequences = enumerateSequences(5);

    for (const sequence of sequences) {
      const world = new GameWorld([stage]);
      const previous = { left: 'stowed', right: 'stowed' };

      for (const action of sequence) {
        const events = world.step(inputFor(action), FIXED_DT_MS);
        const hooks = world.getSnapshot().robot.hooks;

        for (const hand of ['left', 'right'] as const) {
          const current = hooks[hand].kind;
          expect(legalTransitions[previous[hand]]).toContain(current);
          if (events.some((event) => event.kind === 'hookLaunched' && event.hand === hand)) {
            expect(current).toBe('flying');
          }
          previous[hand] = current;
        }
      }
    }
  });
});
