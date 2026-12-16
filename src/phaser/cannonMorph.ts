export const CANNON_MORPH_DEPLOY_SEC = 0.54;
export const CANNON_MORPH_RETRACT_SEC = 0.34;
export const CANNON_MORPH_LOCK_THRESHOLD = 0.88;
export const CANNON_MORPH_LOCK_FLASH_DECAY_SEC = 0.24;

export type CannonMorphTrigger = 'none' | 'dualHook' | 'walkMode';

export interface CannonMorphState {
  readonly progress: number;
  readonly target: 0 | 1;
  readonly trigger: CannonMorphTrigger;
  readonly lockFlash: number;
}

export interface CannonMorphPose {
  readonly progress: number;
  readonly collarExpand: number;
  readonly shroudOpen: number;
  readonly barrelExtend: number;
  readonly muzzleFlare: number;
  readonly coilIgnition: readonly [number, number, number];
  readonly lockFlash: number;
  readonly recoilKick: number;
}

export interface CannonMorphStepResult {
  readonly state: CannonMorphState;
  readonly deployStarted: boolean;
  readonly lockCompleted: boolean;
  readonly retractStarted: boolean;
}

function clamp01(value: number): number {
  if (value <= 0) {
    return 0;
  }
  if (value >= 1) {
    return 1;
  }
  return value;
}

function windowProgress(progress: number, start: number, end: number): number {
  return clamp01((progress - start) / (end - start));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBack(t: number, overshoot: number): number {
  const u = t - 1;
  return 1 + (overshoot + 1) * u * u * u + overshoot * u * u;
}

export function createCannonMorphState(): CannonMorphState {
  return {
    progress: 0,
    target: 0,
    trigger: 'none',
    lockFlash: 0,
  };
}

export function resolveCannonMorphTrigger(
  walkingKind: 'none' | 'walking',
  leftHookKind: string,
  rightHookKind: string,
): CannonMorphTrigger {
  if (walkingKind === 'walking') {
    return 'walkMode';
  }
  if (leftHookKind === 'anchored' && rightHookKind === 'anchored') {
    return 'dualHook';
  }
  return 'none';
}

export function stepCannonMorph(
  state: CannonMorphState,
  armed: boolean,
  trigger: CannonMorphTrigger,
  dtSec: number,
): CannonMorphStepResult {
  const safeDt = Math.max(0, dtSec);
  const target: 0 | 1 = armed ? 1 : 0;
  const deployStarted = state.target === 0 && target === 1;
  const retractStarted = state.target === 1 && target === 0;

  const progress = armed
    ? Math.min(1, state.progress + safeDt / CANNON_MORPH_DEPLOY_SEC)
    : Math.max(0, state.progress - safeDt / CANNON_MORPH_RETRACT_SEC);

  const lockCompleted =
    armed &&
    state.progress < CANNON_MORPH_LOCK_THRESHOLD &&
    progress >= CANNON_MORPH_LOCK_THRESHOLD;

  const lockFlash = lockCompleted
    ? 1
    : Math.max(0, state.lockFlash - safeDt / CANNON_MORPH_LOCK_FLASH_DECAY_SEC);

  return {
    state: {
      progress,
      target,
      trigger: armed ? trigger : 'none',
      lockFlash,
    },
    deployStarted,
    lockCompleted,
    retractStarted,
  };
}

export function evaluateCannonMorphPose(
  state: CannonMorphState,
  overloadRatio: number,
): CannonMorphPose {
  const progress = clamp01(state.progress);
  const clampedOverload = clamp01(overloadRatio);

  const stage1 = easeOutCubic(windowProgress(progress, 0.0, 0.45));
  const collarExpand = stage1;
  const shroudOpen = stage1;

  const barrelT = windowProgress(progress, 0.18, 0.84);
  const barrelBase = barrelT <= 0 ? 0 : easeOutBack(barrelT, 0.85);
  const surge = state.target === 1 ? 0.14 * clampedOverload : 0;
  const barrelExtend = barrelBase + surge;

  const muzzleFlare = easeOutCubic(windowProgress(progress, 0.32, 0.88));

  const coilIgnition: readonly [number, number, number] = [
    easeOutCubic(windowProgress(progress, 0.54, 0.76)),
    easeOutCubic(windowProgress(progress, 0.66, 0.88)),
    easeOutCubic(windowProgress(progress, 0.78, 1.0)),
  ];

  const recoilKick =
    state.target === 1 && progress > 0.78 && progress < 0.94
      ? Math.sin(((progress - 0.78) / 0.16) * Math.PI)
      : 0;

  return {
    progress,
    collarExpand,
    shroudOpen,
    barrelExtend,
    muzzleFlare,
    coilIgnition,
    lockFlash: clamp01(state.lockFlash),
    recoilKick,
  };
}
