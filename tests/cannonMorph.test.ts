import { describe, expect, it } from 'vitest';
import {
  CANNON_MORPH_DEPLOY_SEC,
  CANNON_MORPH_LOCK_FLASH_DECAY_SEC,
  CANNON_MORPH_LOCK_THRESHOLD,
  CANNON_MORPH_RETRACT_SEC,
  createCannonMorphState,
  evaluateCannonMorphPose,
  resolveCannonMorphTrigger,
  stepCannonMorph,
} from '../src/phaser/cannonMorph';

describe('resolveCannonMorphTrigger', () => {
  it('returns walkMode when walking regardless of hook state', () => {
    expect(resolveCannonMorphTrigger('walking', 'stowed', 'stowed')).toBe('walkMode');
    expect(resolveCannonMorphTrigger('walking', 'anchored', 'anchored')).toBe('walkMode');
  });

  it('returns dualHook when not walking and both hooks are anchored', () => {
    expect(resolveCannonMorphTrigger('none', 'anchored', 'anchored')).toBe('dualHook');
  });

  it('returns none for single hook or stowed states', () => {
    expect(resolveCannonMorphTrigger('none', 'anchored', 'stowed')).toBe('none');
    expect(resolveCannonMorphTrigger('none', 'flying', 'anchored')).toBe('none');
    expect(resolveCannonMorphTrigger('none', 'stowed', 'stowed')).toBe('none');
    expect(resolveCannonMorphTrigger('none', 'damaged', 'retracting')).toBe('none');
  });
});

describe('stepCannonMorph', () => {
  it('advances monotonically across frames, firing deployStarted, lockCompleted, and retractStarted once each', () => {
    let state = createCannonMorphState();
    const dtSec = 1 / 60;
    let deployCount = 0;
    let lockCount = 0;
    let retractCount = 0;
    let prevProgress = state.progress;

    for (let frame = 0; frame < 45; frame++) {
      const result = stepCannonMorph(state, true, 'dualHook', dtSec);
      expect(result.state.progress).toBeGreaterThanOrEqual(prevProgress);
      if (result.deployStarted) {
        deployCount += 1;
        expect(frame).toBe(0);
      }
      if (result.lockCompleted) {
        lockCount += 1;
        expect(result.state.progress).toBeGreaterThanOrEqual(CANNON_MORPH_LOCK_THRESHOLD);
        expect(result.state.lockFlash).toBe(1);
      }
      if (result.retractStarted) {
        retractCount += 1;
      }
      prevProgress = result.state.progress;
      state = result.state;
    }

    expect(deployCount).toBe(1);
    expect(lockCount).toBe(1);
    expect(retractCount).toBe(0);
    expect(state.progress).toBe(1);
    expect(state.target).toBe(1);
    expect(state.trigger).toBe('dualHook');

    const decayed = stepCannonMorph(state, true, 'dualHook', CANNON_MORPH_LOCK_FLASH_DECAY_SEC);
    expect(decayed.state.lockFlash).toBe(0);

    prevProgress = decayed.state.progress;
    state = decayed.state;
    for (let frame = 0; frame < 30; frame++) {
      const result = stepCannonMorph(state, false, 'none', dtSec);
      expect(result.state.progress).toBeLessThanOrEqual(prevProgress);
      if (result.retractStarted) {
        retractCount += 1;
        expect(frame).toBe(0);
      }
      expect(result.deployStarted).toBe(false);
      expect(result.lockCompleted).toBe(false);
      prevProgress = result.state.progress;
      state = result.state;
    }

    expect(retractCount).toBe(1);
    expect(state.progress).toBe(0);
    expect(state.target).toBe(0);
    expect(state.trigger).toBe('none');
  });

  it('matches configured deploy and retract durations', () => {
    const deployed = stepCannonMorph(
      createCannonMorphState(),
      true,
      'walkMode',
      CANNON_MORPH_DEPLOY_SEC,
    );
    expect(deployed.state.progress).toBe(1);
    expect(deployed.deployStarted).toBe(true);
    expect(deployed.lockCompleted).toBe(true);

    const retracted = stepCannonMorph(
      deployed.state,
      false,
      'none',
      CANNON_MORPH_RETRACT_SEC,
    );
    expect(retracted.state.progress).toBe(0);
    expect(retracted.retractStarted).toBe(true);
  });

  it('preserves full deployment when transitioning from dualHook to walkMode without re-firing deployStarted', () => {
    const deployed = stepCannonMorph(
      createCannonMorphState(),
      true,
      'dualHook',
      CANNON_MORPH_DEPLOY_SEC,
    );
    expect(deployed.state.progress).toBe(1);
    expect(deployed.state.trigger).toBe('dualHook');

    const switched = stepCannonMorph(deployed.state, true, 'walkMode', 1 / 60);
    expect(switched.state.progress).toBe(1);
    expect(switched.state.target).toBe(1);
    expect(switched.state.trigger).toBe('walkMode');
    expect(switched.deployStarted).toBe(false);
    expect(switched.lockCompleted).toBe(false);
    expect(switched.retractStarted).toBe(false);
  });
});

describe('evaluateCannonMorphPose', () => {
  it('stages shrouds first, then barrel extension, then sequential back-to-front coil ignition', () => {
    const earlyPose = evaluateCannonMorphPose(
      { progress: 0.25, target: 1, trigger: 'dualHook', lockFlash: 0 },
      0,
    );
    expect(earlyPose.shroudOpen).toBeGreaterThan(earlyPose.barrelExtend);
    expect(earlyPose.barrelExtend).toBeGreaterThan(0);
    expect(earlyPose.coilIgnition).toEqual([0, 0, 0]);

    const midPose = evaluateCannonMorphPose(
      { progress: 0.7, target: 1, trigger: 'dualHook', lockFlash: 0 },
      0,
    );
    expect(midPose.barrelExtend).toBeGreaterThan(0.8);
    expect(midPose.coilIgnition[0]).toBeGreaterThan(midPose.coilIgnition[1]);
    expect(midPose.coilIgnition[1]).toBeGreaterThan(midPose.coilIgnition[2]);
    expect(midPose.coilIgnition[2]).toBe(0);

    const lockedPose = evaluateCannonMorphPose(
      { progress: 1, target: 1, trigger: 'walkMode', lockFlash: 0.5 },
      0,
    );
    expect(lockedPose.collarExpand).toBe(1);
    expect(lockedPose.shroudOpen).toBe(1);
    expect(lockedPose.barrelExtend).toBeCloseTo(1, 5);
    expect(lockedPose.muzzleFlare).toBe(1);
    expect(lockedPose.coilIgnition).toEqual([1, 1, 1]);
    expect(lockedPose.lockFlash).toBe(0.5);
    expect(lockedPose.recoilKick).toBe(0);
  });

  it('adds overload surge when armed and pulses recoilKick during barrel lock-in', () => {
    const seatingPose = evaluateCannonMorphPose(
      { progress: 0.86, target: 1, trigger: 'dualHook', lockFlash: 0 },
      0,
    );
    expect(seatingPose.recoilKick).toBeCloseTo(1, 5);

    const surgedPose = evaluateCannonMorphPose(
      { progress: 1, target: 1, trigger: 'dualHook', lockFlash: 0 },
      1,
    );
    expect(surgedPose.barrelExtend).toBeCloseTo(1.14, 5);
  });
});
