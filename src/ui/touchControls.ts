import type { Vec2, WorldSnapshot } from '../game/types';
import { i18n } from '../i18n/i18n';
import type { TouchControlsMode } from '../i18n/types';

export interface ViewportMetrics {
  readonly width: number;
  readonly height: number;
  readonly coarsePointer: boolean;
}

export const SMALL_SCREEN_MAX_WIDTH = 960;
export const SMALL_SCREEN_MAX_HEIGHT = 600;
const AIM_DEAD_ZONE = 0.18;

export function normalizeAimDirection(direction: Vec2): Vec2 | null {
  const magnitude = Math.hypot(direction.x, direction.y);
  if (magnitude <= AIM_DEAD_ZONE) {
    return null;
  }
  return {
    x: direction.x / magnitude,
    y: direction.y / magnitude,
  };
}

export function shouldShowTouchControls(
  mode: TouchControlsMode,
  viewport: ViewportMetrics,
): boolean {
  switch (mode) {
    case 'on':
      return true;
    case 'off':
      return false;
    case 'auto':
      return (
        viewport.coarsePointer ||
        viewport.width <= SMALL_SCREEN_MAX_WIDTH ||
        viewport.height <= SMALL_SCREEN_MAX_HEIGHT
      );
    default: {
      const _exhaustive: never = mode;
      return _exhaustive;
    }
  }
}

export interface TouchControlsOptions {
  readonly mode: TouchControlsMode;
  readonly onLeftHookDown: () => void;
  readonly onLeftHookUp: () => void;
  readonly onRightHookDown: () => void;
  readonly onRightHookUp: () => void;
  readonly onCannonDown: () => void;
  readonly onCannonUp: () => void;
  readonly onAimDirection: (direction: Vec2) => void;
  readonly onPauseToggle: () => void;
  readonly onPhaseAction: () => void;
  readonly onRestart: () => void;
  readonly onTitle: () => void;
  readonly onMuteToggle: () => void;
  readonly onVisibilityChange?: (visible: boolean) => void;
}

interface HoldButtonBinding {
  readonly button: HTMLButtonElement;
  readonly release: () => void;
}

const PROPAGATION_EVENTS: readonly (keyof HTMLElementEventMap)[] = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'mousedown',
  'mouseup',
  'touchstart',
  'touchmove',
  'touchend',
  'touchcancel',
  'click',
  'contextmenu',
];

function readViewportMetrics(mediaQuery: MediaQueryList | null): ViewportMetrics {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 720, coarsePointer: false };
  }
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    coarsePointer: mediaQuery ? mediaQuery.matches : false,
  };
}

function stopCanvasPropagation(element: HTMLElement): void {
  for (const eventName of PROPAGATION_EVENTS) {
    element.addEventListener(eventName, (event) => {
      event.stopPropagation();
      if (eventName === 'contextmenu') {
        event.preventDefault();
      }
    });
  }
}

function createHoldButton(config: {
  readonly id: string;
  readonly className: string;
  readonly onDown: () => void;
  readonly onUp: () => void;
}): HoldButtonBinding {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = config.id;
  button.className = config.className;

  let activePointerId: number | null = null;

  const release = (): void => {
    if (activePointerId === null) {
      return;
    }
    activePointerId = null;
    button.classList.remove('is-active');
    config.onUp();
  };

  button.addEventListener('pointerdown', (event) => {
    if (activePointerId !== null) {
      return;
    }
    activePointerId = event.pointerId;
    button.classList.add('is-active');
    try {
      button.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic or unsupported pointer capture environments
    }
    config.onDown();
  });

  button.addEventListener('pointerup', (event) => {
    if (event.pointerId === activePointerId) {
      release();
    }
  });

  button.addEventListener('pointercancel', (event) => {
    if (event.pointerId === activePointerId) {
      release();
    }
  });

  button.addEventListener('lostpointercapture', () => {
    release();
  });

  return { button, release };
}

function createTapButton(config: {
  readonly id: string;
  readonly className: string;
  readonly onClick: () => void;
}): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = config.id;
  button.className = config.className;
  button.addEventListener('click', () => {
    config.onClick();
    button.blur();
  });
  return button;
}

export class TouchControls {
  private readonly root: HTMLDivElement | null;
  private readonly aimPad: HTMLDivElement | null;
  private readonly aimKnob: HTMLDivElement | null;
  private readonly aimLabel: HTMLSpanElement | null;
  private readonly pauseButton: HTMLButtonElement | null;
  private readonly restartButton: HTMLButtonElement | null;
  private readonly titleButton: HTMLButtonElement | null;
  private readonly muteButton: HTMLButtonElement | null;
  private readonly leftHookButton: HTMLButtonElement | null;
  private readonly rightHookButton: HTMLButtonElement | null;
  private readonly cannonButton: HTMLButtonElement | null;
  private readonly phaseActionButton: HTMLButtonElement | null;
  private readonly holdBindings: readonly HoldButtonBinding[];
  private readonly mediaQuery: MediaQueryList | null;
  private readonly onVisibilityChange: ((visible: boolean) => void) | undefined;
  private readonly unsubscribeI18n: (() => void) | null;
  private readonly onAimDirection: (direction: Vec2) => void;

  private mode: TouchControlsMode;
  private visible = false;
  private lastMuted = false;
  private lastPhaseKind: WorldSnapshot['phase']['kind'] = 'ready';
  private lastIsFinalCleared = false;
  private activeAimPointerId: number | null = null;

  private readonly handleViewportChange = (): void => {
    this.updateVisibility();
  };

  private readonly handleWindowBlur = (): void => {
    this.releaseAllHolds();
  };

  private readonly handleDocumentVisibilityChange = (): void => {
    if (document.hidden) {
      this.releaseAllHolds();
    }
  };

  private readonly handleAimPointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.activeAimPointerId) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.updateAimFromPointer(event);
  };

  private readonly handleAimPointerEnd = (event: PointerEvent): void => {
    if (event.pointerId !== this.activeAimPointerId) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.resetAimGesture();
  };

  constructor(options: TouchControlsOptions) {
    this.mode = options.mode;
    this.onVisibilityChange = options.onVisibilityChange;
    this.onAimDirection = options.onAimDirection;

    if (typeof document === 'undefined' || !document.body) {
      this.root = null;
      this.aimPad = null;
      this.aimKnob = null;
      this.aimLabel = null;
      this.pauseButton = null;
      this.restartButton = null;
      this.titleButton = null;
      this.muteButton = null;
      this.leftHookButton = null;
      this.rightHookButton = null;
      this.cannonButton = null;
      this.phaseActionButton = null;
      this.holdBindings = [];
      this.mediaQuery = null;
      this.unsubscribeI18n = null;
      this.visible = shouldShowTouchControls(this.mode, readViewportMetrics(null));
      return;
    }

    this.mediaQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)')
        : null;

    const root = document.createElement('div');
    root.className = 'touch-controls-root';
    root.setAttribute('aria-label', 'Touch Controls');

    const aimPad = document.createElement('div');
    aimPad.id = 'touch-aim-pad';
    aimPad.className = 'touch-aim-pad';
    aimPad.setAttribute('role', 'group');
    const aimLabel = document.createElement('span');
    aimLabel.className = 'touch-aim-label';
    const aimKnob = document.createElement('div');
    aimKnob.className = 'touch-aim-knob';
    aimKnob.setAttribute('aria-hidden', 'true');
    aimPad.append(aimLabel, aimKnob);
    stopCanvasPropagation(aimPad);

    const utilityBar = document.createElement('div');
    utilityBar.className = 'touch-utility-bar';
    stopCanvasPropagation(utilityBar);

    const pauseButton = createTapButton({
      id: 'touch-btn-pause',
      className: 'touch-btn touch-btn-utility',
      onClick: options.onPauseToggle,
    });
    const restartButton = createTapButton({
      id: 'touch-btn-restart',
      className: 'touch-btn touch-btn-utility',
      onClick: options.onRestart,
    });
    const titleButton = createTapButton({
      id: 'touch-btn-title',
      className: 'touch-btn touch-btn-utility',
      onClick: options.onTitle,
    });
    const muteButton = createTapButton({
      id: 'touch-btn-mute',
      className: 'touch-btn touch-btn-utility',
      onClick: options.onMuteToggle,
    });

    utilityBar.append(pauseButton, restartButton, titleButton, muteButton);

    const leftHook = createHoldButton({
      id: 'touch-btn-left-hook',
      className: 'touch-btn touch-btn-left-hook',
      onDown: options.onLeftHookDown,
      onUp: options.onLeftHookUp,
    });
    const rightHook = createHoldButton({
      id: 'touch-btn-right-hook',
      className: 'touch-btn touch-btn-right-hook',
      onDown: options.onRightHookDown,
      onUp: options.onRightHookUp,
    });

    const clusterRight = document.createElement('div');
    clusterRight.className = 'touch-cluster-right';
    stopCanvasPropagation(clusterRight);

    const cannon = createHoldButton({
      id: 'touch-btn-cannon',
      className: 'touch-btn touch-btn-cannon',
      onDown: options.onCannonDown,
      onUp: options.onCannonUp,
    });

    clusterRight.append(leftHook.button, rightHook.button, cannon.button);

    const phaseActionButton = createTapButton({
      id: 'touch-btn-phase-action',
      className: 'touch-btn touch-phase-action',
      onClick: options.onPhaseAction,
    });
    phaseActionButton.hidden = true;
    stopCanvasPropagation(phaseActionButton);

    root.append(utilityBar, phaseActionButton, aimPad, clusterRight);
    document.body.append(root);

    this.root = root;
    this.aimPad = aimPad;
    this.aimKnob = aimKnob;
    this.aimLabel = aimLabel;
    this.pauseButton = pauseButton;
    this.restartButton = restartButton;
    this.titleButton = titleButton;
    this.muteButton = muteButton;
    this.leftHookButton = leftHook.button;
    this.rightHookButton = rightHook.button;
    this.cannonButton = cannon.button;
    this.phaseActionButton = phaseActionButton;
    this.holdBindings = [leftHook, rightHook, cannon];

    aimPad.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (this.activeAimPointerId !== null) {
        return;
      }
      this.activeAimPointerId = event.pointerId;
      aimPad.classList.add('is-active');
      this.updateAimFromPointer(event);
    });
    document.addEventListener('pointermove', this.handleAimPointerMove, true);
    document.addEventListener('pointerup', this.handleAimPointerEnd, true);
    document.addEventListener('pointercancel', this.handleAimPointerEnd, true);
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.handleViewportChange);
      window.addEventListener('orientationchange', this.handleViewportChange);
      window.addEventListener('blur', this.handleWindowBlur);
    }
    document.addEventListener('visibilitychange', this.handleDocumentVisibilityChange);
    this.mediaQuery?.addEventListener('change', this.handleViewportChange);
    this.unsubscribeI18n = i18n.onChange(() => {
      this.refreshLabels();
    });

    this.refreshLabels();
    this.updateVisibility();
  }

  setMode(mode: TouchControlsMode): void {
    this.mode = mode;
    this.updateVisibility();
  }

  isVisible(): boolean {
    return this.visible;
  }

  sync(snapshot: WorldSnapshot, muted: boolean): void {
    const phaseKind = snapshot.phase.kind;
    const isFinalCleared =
      phaseKind === 'cleared' && snapshot.stageIndex + 1 >= snapshot.stageCount;

    const needsLabelRefresh =
      muted !== this.lastMuted ||
      phaseKind !== this.lastPhaseKind ||
      isFinalCleared !== this.lastIsFinalCleared;

    this.lastMuted = muted;
    this.lastPhaseKind = phaseKind;
    this.lastIsFinalCleared = isFinalCleared;

    if (needsLabelRefresh) {
      this.refreshLabels();
    }

    if (this.muteButton) {
      this.muteButton.classList.toggle('is-muted', muted);
    }

    if (this.leftHookButton) {
      const kind = snapshot.robot.hooks.left.kind;
      this.leftHookButton.classList.toggle('is-engaged', kind === 'anchored' || kind === 'flying');
      this.leftHookButton.classList.toggle('is-recoiling', kind === 'retracting');
      this.leftHookButton.classList.toggle('is-damaged', kind === 'damaged');
    }

    if (this.rightHookButton) {
      const kind = snapshot.robot.hooks.right.kind;
      this.rightHookButton.classList.toggle('is-engaged', kind === 'anchored' || kind === 'flying');
      this.rightHookButton.classList.toggle('is-recoiling', kind === 'retracting');
      this.rightHookButton.classList.toggle('is-damaged', kind === 'damaged');
    }

    if (this.cannonButton) {
      const charge = snapshot.robot.cannonCharge;
      const isOverload =
        charge.tier === 'overload' || (charge.canOverload && charge.overloadRatio > 0);
      const isCharged = !isOverload && charge.tier === 'charged';
      const isCharging = !isOverload && !isCharged && charge.tier === 'charging';
      this.cannonButton.classList.toggle('is-overload', isOverload);
      this.cannonButton.classList.toggle('is-charged', isCharged);
      this.cannonButton.classList.toggle('is-charging', isCharging);
    }

    if (this.phaseActionButton) {
      const showPhaseAction =
        phaseKind === 'paused' ||
        phaseKind === 'bossIntro' ||
        phaseKind === 'dead' ||
        phaseKind === 'cleared';
      this.phaseActionButton.hidden = !showPhaseAction;
    }
  }

  refreshLabels(): void {
    if (this.pauseButton) {
      this.pauseButton.textContent =
        this.lastPhaseKind === 'paused' ? i18n.t('touch.resume') : i18n.t('touch.pause');
    }
    if (this.restartButton) {
      this.restartButton.textContent = i18n.t('touch.restart');
    }
    if (this.titleButton) {
      this.titleButton.textContent = i18n.t('touch.title');
    }
    if (this.muteButton) {
      this.muteButton.textContent = this.lastMuted
        ? i18n.t('touch.sfxOff')
        : i18n.t('touch.sfxOn');
    }
    if (this.aimLabel) {
      this.aimLabel.textContent = i18n.t('touch.aim');
      this.aimPad?.setAttribute('aria-label', i18n.t('touch.aim'));
    }
    if (this.leftHookButton) {
      this.leftHookButton.textContent = i18n.t('touch.leftHook');
    }
    if (this.rightHookButton) {
      this.rightHookButton.textContent = i18n.t('touch.rightHook');
    }
    if (this.cannonButton) {
      this.cannonButton.textContent = i18n.t('touch.cannon');
    }
    if (this.phaseActionButton) {
      this.phaseActionButton.textContent = this.getPhaseActionLabel();
    }
  }

  destroy(): void {
    this.releaseAllHolds();
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.handleViewportChange);
      window.removeEventListener('orientationchange', this.handleViewportChange);
      window.removeEventListener('blur', this.handleWindowBlur);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleDocumentVisibilityChange);
      document.removeEventListener('pointermove', this.handleAimPointerMove, true);
      document.removeEventListener('pointerup', this.handleAimPointerEnd, true);
      document.removeEventListener('pointercancel', this.handleAimPointerEnd, true);
    }
    this.mediaQuery?.removeEventListener('change', this.handleViewportChange);
    this.unsubscribeI18n?.();
    this.root?.remove();
  }

  releaseAllHolds(): void {
    for (const binding of this.holdBindings) {
      binding.release();
    }
    this.resetAimGesture();
  }

  private getPhaseActionLabel(): string {
    switch (this.lastPhaseKind) {
      case 'paused':
        return i18n.t('touch.resume');
      case 'bossIntro':
        return i18n.t('touch.engage');
      case 'dead':
        return i18n.t('touch.retry');
      case 'cleared':
        return this.lastIsFinalCleared ? i18n.t('touch.loopStage') : i18n.t('touch.nextStage');
      default:
        return '';
    }
  }

  private updateVisibility(): void {
    const nextVisible = shouldShowTouchControls(this.mode, readViewportMetrics(this.mediaQuery));
    const changed = nextVisible !== this.visible;
    this.visible = nextVisible;
    if (this.root) {
      this.root.hidden = !nextVisible;
    }
    if (!nextVisible) {
      this.releaseAllHolds();
    }
    if (changed) {
      this.onVisibilityChange?.(nextVisible);
    }
  }

  private updateAimFromPointer(event: PointerEvent): void {
    if (!this.aimPad || !this.aimKnob) {
      return;
    }
    const bounds = this.aimPad.getBoundingClientRect();
    const travelRadius = Math.max(
      1,
      Math.min(bounds.width, bounds.height) / 2 - this.aimKnob.offsetWidth / 2,
    );
    const centerX = bounds.left + bounds.width / 2;
    const centerY = bounds.top + bounds.height / 2;
    const rawX = event.clientX - centerX;
    const rawY = event.clientY - centerY;
    const rawDistance = Math.hypot(rawX, rawY);
    const knobScale = rawDistance > travelRadius ? travelRadius / rawDistance : 1;
    const offsetX = rawX * knobScale;
    const offsetY = rawY * knobScale;

    this.aimKnob.style.left = `${bounds.width / 2 + offsetX}px`;
    this.aimKnob.style.top = `${bounds.height / 2 + offsetY}px`;

    const direction = normalizeAimDirection({
      x: offsetX / travelRadius,
      y: offsetY / travelRadius,
    });
    if (direction) {
      this.onAimDirection(direction);
    }
  }

  private resetAimGesture(): void {
    this.activeAimPointerId = null;
    this.aimPad?.classList.remove('is-active');
    if (this.aimKnob) {
      this.aimKnob.style.left = '50%';
      this.aimKnob.style.top = '50%';
    }
  }
}
