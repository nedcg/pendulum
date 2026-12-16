import type { WorldSnapshot } from '../game/types';
import { i18n } from '../i18n/i18n';
import type { TouchControlsMode } from '../i18n/types';

export interface ViewportMetrics {
  readonly width: number;
  readonly height: number;
  readonly coarsePointer: boolean;
}

export const SMALL_SCREEN_MAX_WIDTH = 960;
export const SMALL_SCREEN_MAX_HEIGHT = 600;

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
  readonly onShieldChange: (held: boolean) => void;
  readonly onCannonDown: () => void;
  readonly onCannonUp: () => void;
  readonly onBrake: () => void;
  readonly onWalkLeftChange: (held: boolean) => void;
  readonly onWalkRightChange: (held: boolean) => void;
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
  'pointerup',
  'pointercancel',
  'mousedown',
  'mouseup',
  'touchstart',
  'touchend',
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
  private readonly pauseButton: HTMLButtonElement | null;
  private readonly restartButton: HTMLButtonElement | null;
  private readonly titleButton: HTMLButtonElement | null;
  private readonly muteButton: HTMLButtonElement | null;
  private readonly leftHookButton: HTMLButtonElement | null;
  private readonly rightHookButton: HTMLButtonElement | null;
  private readonly shieldButton: HTMLButtonElement | null;
  private readonly walkRow: HTMLDivElement | null;
  private readonly walkLeftButton: HTMLButtonElement | null;
  private readonly walkRightButton: HTMLButtonElement | null;
  private readonly brakeButton: HTMLButtonElement | null;
  private readonly cannonButton: HTMLButtonElement | null;
  private readonly phaseActionButton: HTMLButtonElement | null;
  private readonly holdBindings: readonly HoldButtonBinding[];
  private readonly walkHoldBindings: readonly HoldButtonBinding[];
  private readonly mediaQuery: MediaQueryList | null;
  private readonly onVisibilityChange: ((visible: boolean) => void) | undefined;
  private readonly unsubscribeI18n: (() => void) | null;

  private mode: TouchControlsMode;
  private visible = false;
  private lastMuted = false;
  private lastPhaseKind: WorldSnapshot['phase']['kind'] = 'ready';
  private lastIsFinalCleared = false;
  private lastIsWalking = false;
  private lastBrakeCooldownSeconds: string | null = null;

  private readonly handleViewportChange = (): void => {
    this.updateVisibility();
  };

  private readonly handleWindowBlur = (): void => {
    this.releaseAllHolds();
  };

  constructor(options: TouchControlsOptions) {
    this.mode = options.mode;
    this.onVisibilityChange = options.onVisibilityChange;

    if (typeof document === 'undefined' || !document.body) {
      this.root = null;
      this.pauseButton = null;
      this.restartButton = null;
      this.titleButton = null;
      this.muteButton = null;
      this.leftHookButton = null;
      this.rightHookButton = null;
      this.shieldButton = null;
      this.walkRow = null;
      this.walkLeftButton = null;
      this.walkRightButton = null;
      this.brakeButton = null;
      this.cannonButton = null;
      this.phaseActionButton = null;
      this.holdBindings = [];
      this.walkHoldBindings = [];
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

    const clusterLeft = document.createElement('div');
    clusterLeft.className = 'touch-cluster-left';
    stopCanvasPropagation(clusterLeft);

    const walkRow = document.createElement('div');
    walkRow.className = 'touch-walk-row';
    walkRow.hidden = true;

    const walkLeft = createHoldButton({
      id: 'touch-btn-walk-left',
      className: 'touch-btn touch-btn-walk',
      onDown: () => options.onWalkLeftChange(true),
      onUp: () => options.onWalkLeftChange(false),
    });
    const walkRight = createHoldButton({
      id: 'touch-btn-walk-right',
      className: 'touch-btn touch-btn-walk',
      onDown: () => options.onWalkRightChange(true),
      onUp: () => options.onWalkRightChange(false),
    });
    walkRow.append(walkLeft.button, walkRight.button);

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
    const shield = createHoldButton({
      id: 'touch-btn-shield',
      className: 'touch-btn touch-btn-shield',
      onDown: () => options.onShieldChange(true),
      onUp: () => options.onShieldChange(false),
    });

    clusterLeft.append(walkRow, leftHook.button, rightHook.button, shield.button);

    const clusterRight = document.createElement('div');
    clusterRight.className = 'touch-cluster-right';
    stopCanvasPropagation(clusterRight);

    const brakeButton = createTapButton({
      id: 'touch-btn-brake',
      className: 'touch-btn touch-btn-brake',
      onClick: options.onBrake,
    });
    const cannon = createHoldButton({
      id: 'touch-btn-cannon',
      className: 'touch-btn touch-btn-cannon',
      onDown: options.onCannonDown,
      onUp: options.onCannonUp,
    });

    clusterRight.append(brakeButton, cannon.button);

    const phaseActionButton = createTapButton({
      id: 'touch-btn-phase-action',
      className: 'touch-btn touch-phase-action',
      onClick: options.onPhaseAction,
    });
    phaseActionButton.hidden = true;
    stopCanvasPropagation(phaseActionButton);

    root.append(utilityBar, phaseActionButton, clusterLeft, clusterRight);
    document.body.append(root);

    this.root = root;
    this.pauseButton = pauseButton;
    this.restartButton = restartButton;
    this.titleButton = titleButton;
    this.muteButton = muteButton;
    this.leftHookButton = leftHook.button;
    this.rightHookButton = rightHook.button;
    this.shieldButton = shield.button;
    this.walkRow = walkRow;
    this.walkLeftButton = walkLeft.button;
    this.walkRightButton = walkRight.button;
    this.brakeButton = brakeButton;
    this.cannonButton = cannon.button;
    this.phaseActionButton = phaseActionButton;
    this.walkHoldBindings = [walkLeft, walkRight];
    this.holdBindings = [walkLeft, walkRight, leftHook, rightHook, shield, cannon];

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.handleViewportChange);
      window.addEventListener('orientationchange', this.handleViewportChange);
      window.addEventListener('blur', this.handleWindowBlur);
    }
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
    const isWalking = snapshot.robot.walking.kind === 'walking';
    const brake = snapshot.robot.brake;
    const brakeCooldownSeconds = brake.ready
      ? null
      : (Math.max(0, brake.cooldownMs) / 1000).toFixed(1);

    const needsLabelRefresh =
      muted !== this.lastMuted ||
      phaseKind !== this.lastPhaseKind ||
      isFinalCleared !== this.lastIsFinalCleared ||
      isWalking !== this.lastIsWalking ||
      brakeCooldownSeconds !== this.lastBrakeCooldownSeconds;

    this.lastMuted = muted;
    this.lastPhaseKind = phaseKind;
    this.lastIsFinalCleared = isFinalCleared;
    this.lastIsWalking = isWalking;
    this.lastBrakeCooldownSeconds = brakeCooldownSeconds;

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

    if (this.shieldButton) {
      const shield = snapshot.robot.shield;
      this.shieldButton.classList.toggle('is-engaged', shield.active);
      this.shieldButton.classList.toggle('is-depleted', shield.status === 'depleted');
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

    if (this.brakeButton) {
      this.brakeButton.classList.toggle('is-cooldown', !isWalking && !brake.ready);
      this.brakeButton.classList.toggle('is-detach', isWalking);
    }

    if (this.walkRow) {
      this.walkRow.hidden = !isWalking;
    }
    if (!isWalking) {
      for (const binding of this.walkHoldBindings) {
        binding.release();
      }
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
    if (this.leftHookButton) {
      this.leftHookButton.textContent = i18n.t('touch.leftHook');
    }
    if (this.rightHookButton) {
      this.rightHookButton.textContent = i18n.t('touch.rightHook');
    }
    if (this.shieldButton) {
      this.shieldButton.textContent = i18n.t('touch.shield');
    }
    if (this.walkLeftButton) {
      this.walkLeftButton.textContent = i18n.t('touch.walkLeft');
    }
    if (this.walkRightButton) {
      this.walkRightButton.textContent = i18n.t('touch.walkRight');
    }
    if (this.brakeButton) {
      this.brakeButton.textContent = this.getBrakeLabel();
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
    this.mediaQuery?.removeEventListener('change', this.handleViewportChange);
    this.unsubscribeI18n?.();
    this.root?.remove();
  }

  releaseAllHolds(): void {
    for (const binding of this.holdBindings) {
      binding.release();
    }
  }

  private getBrakeLabel(): string {
    if (this.lastIsWalking) {
      return i18n.t('touch.detach');
    }
    if (this.lastBrakeCooldownSeconds !== null) {
      return `${i18n.t('touch.brake')} ${this.lastBrakeCooldownSeconds}s`;
    }
    return i18n.t('touch.brake');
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
}
