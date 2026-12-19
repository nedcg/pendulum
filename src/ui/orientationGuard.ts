import { i18n } from '../i18n/i18n';
import {
  SMALL_SCREEN_MAX_HEIGHT,
  SMALL_SCREEN_MAX_WIDTH,
  type ViewportMetrics,
} from './touchControls';

export const PORTRAIT_PROMPT_MAX_WIDTH = 720;
export const PORTRAIT_PROMPT_COARSE_MAX_WIDTH = 960;

export interface StandaloneDisplaySignals {
  readonly displayModeStandalone: boolean;
  readonly appleStandalone: boolean;
}

export function isStandaloneDisplayMode(signals: StandaloneDisplaySignals): boolean {
  return signals.displayModeStandalone || signals.appleStandalone;
}

export function shouldPromptLandscape(viewport: ViewportMetrics): boolean {
  if (viewport.width >= viewport.height) {
    return false;
  }
  return (
    viewport.width <= PORTRAIT_PROMPT_MAX_WIDTH ||
    (viewport.coarsePointer && viewport.width <= PORTRAIT_PROMPT_COARSE_MAX_WIDTH)
  );
}

export function shouldRequestLandscapeFullscreen(
  viewport: ViewportMetrics,
  signals: StandaloneDisplaySignals = { displayModeStandalone: false, appleStandalone: false },
): boolean {
  return (
    !isStandaloneDisplayMode(signals) &&
    viewport.width > viewport.height &&
    viewport.coarsePointer &&
    (viewport.width <= SMALL_SCREEN_MAX_WIDTH || viewport.height <= SMALL_SCREEN_MAX_HEIGHT)
  );
}

export interface OrientationGuardOptions {
  readonly onActiveChange?: (active: boolean) => void;
}

type OrientationPresentation =
  | { readonly kind: 'hidden' }
  | { readonly kind: 'portrait'; readonly error: string | null }
  | {
      readonly kind: 'landscape';
      readonly phase: 'requesting' | 'fullscreen' | 'windowed' | 'install';
    }
  | {
      readonly kind: 'landscape';
      readonly phase: 'blocked';
      readonly error: string;
    };

interface LockableScreenOrientation {
  lock(orientation: string): Promise<void>;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

const BLOCKED_PROPAGATION_EVENTS: readonly (keyof HTMLElementEventMap)[] = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'mousedown',
  'mousemove',
  'mouseup',
  'touchstart',
  'touchmove',
  'touchend',
  'click',
  'contextmenu',
  'keydown',
  'keyup',
];

function isLockableOrientation(value: unknown): value is LockableScreenOrientation {
  return (
    typeof value === 'object' &&
    value !== null &&
    'lock' in value &&
    typeof value.lock === 'function'
  );
}

function getLockableOrientation(): LockableScreenOrientation | null {
  if (typeof screen === 'undefined' || !screen.orientation) {
    return null;
  }
  return isLockableOrientation(screen.orientation) ? screen.orientation : null;
}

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

function readStandaloneDisplaySignals(): StandaloneDisplaySignals {
  return {
    displayModeStandalone:
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches,
    appleStandalone:
      typeof navigator !== 'undefined' &&
      'standalone' in navigator &&
      navigator.standalone === true,
  };
}

function getFullscreenRequestElement(): HTMLElement | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const root = document.documentElement;
  return typeof root?.requestFullscreen === 'function' ? root : null;
}

function supportsAppleStandaloneInstallation(): boolean {
  return typeof navigator !== 'undefined' && 'standalone' in navigator;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return typeof error === 'string' ? error : String(error);
}

function createSvgElement<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Readonly<Record<string, string>>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, value);
  }
  return el;
}

function createRotateIcon(): SVGSVGElement {
  const svg = createSvgElement('svg', {
    class: 'orientation-guard-svg',
    viewBox: '0 0 72 72',
    width: '68',
    height: '68',
    fill: 'none',
    'aria-hidden': 'true',
    focusable: 'false',
  });

  const arc = createSvgElement('path', {
    d: 'M18 18 A25 25 0 0 1 56 26',
    stroke: '#8f7244',
    'stroke-width': '1.8',
    'stroke-dasharray': '4 3',
    'stroke-linecap': 'round',
  });
  const arrowHead = createSvgElement('path', {
    d: 'M51 24 L56.5 26.5 L55.5 20.5',
    stroke: '#d4a853',
    'stroke-width': '1.8',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });

  const deviceGroup = createSvgElement('g', {
    class: 'orientation-guard-device',
  });

  const chassis = createSvgElement('rect', {
    x: '24',
    y: '14',
    width: '24',
    height: '44',
    rx: '4',
    fill: '#1a1815',
    stroke: '#d4a853',
    'stroke-width': '2',
  });
  const screenRect = createSvgElement('rect', {
    x: '27.5',
    y: '19.5',
    width: '17',
    height: '30',
    rx: '1.5',
    fill: '#26231e',
    stroke: '#6e5633',
    'stroke-width': '1',
  });
  const crosshairRing = createSvgElement('circle', {
    cx: '36',
    cy: '34.5',
    r: '4',
    stroke: '#68b5a6',
    'stroke-width': '1.3',
  });
  const speaker = createSvgElement('line', {
    x1: '33',
    y1: '16.8',
    x2: '39',
    y2: '16.8',
    stroke: '#8f7244',
    'stroke-width': '1.2',
    'stroke-linecap': 'round',
  });
  const homeDot = createSvgElement('circle', {
    cx: '36',
    cy: '53.5',
    r: '1.5',
    fill: '#c2a162',
  });

  deviceGroup.append(chassis, screenRect, crosshairRing, speaker, homeDot);
  svg.append(arc, arrowHead, deviceGroup);
  return svg;
}

export class OrientationGuard {
  private readonly root: HTMLDivElement | null;
  private readonly titleEl: HTMLHeadingElement | null;
  private readonly bodyEl: HTMLParagraphElement | null;
  private readonly fullscreenButton: HTMLButtonElement | null;
  private readonly dismissButton: HTMLButtonElement | null;
  private readonly mediaQuery: MediaQueryList | null;
  private readonly visualViewport: VisualViewport | null;
  private readonly onActiveChange: ((active: boolean) => void) | undefined;
  private readonly unsubscribeI18n: (() => void) | null;

  private state: OrientationPresentation = { kind: 'hidden' };
  private dismissedInPortrait = false;
  private destroyed = false;

  private readonly handleViewportChange = (): void => {
    if (!this.destroyed) {
      this.updateState();
    }
  };

  constructor(options: OrientationGuardOptions = {}) {
    this.onActiveChange = options.onActiveChange;

    if (typeof document === 'undefined' || !document.body) {
      this.root = null;
      this.titleEl = null;
      this.bodyEl = null;
      this.fullscreenButton = null;
      this.dismissButton = null;
      this.mediaQuery = null;
      this.visualViewport = null;
      this.unsubscribeI18n = null;
      this.state = shouldPromptLandscape(readViewportMetrics(null))
        ? { kind: 'portrait', error: null }
        : { kind: 'hidden' };
      return;
    }

    this.mediaQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)')
        : null;
    this.visualViewport = typeof window !== 'undefined' ? window.visualViewport : null;

    const root = document.createElement('div');
    root.id = 'orientation-guard';
    root.className = 'orientation-guard';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'orientation-guard-title');
    root.setAttribute('aria-describedby', 'orientation-guard-body');
    root.hidden = true;

    for (const eventName of BLOCKED_PROPAGATION_EVENTS) {
      root.addEventListener(eventName, (event) => {
        event.stopPropagation();
        if (eventName === 'contextmenu') {
          event.preventDefault();
        }
      });
    }

    const card = document.createElement('div');
    card.className = 'orientation-guard-card';

    const iconWrap = document.createElement('div');
    iconWrap.className = 'orientation-guard-icon';
    iconWrap.append(createRotateIcon());

    const titleEl = document.createElement('h2');
    titleEl.id = 'orientation-guard-title';
    titleEl.className = 'orientation-guard-title';

    const bodyEl = document.createElement('p');
    bodyEl.id = 'orientation-guard-body';
    bodyEl.className = 'orientation-guard-body';

    const actions = document.createElement('div');
    actions.className = 'orientation-guard-actions';

    const canRequestFullscreen = getFullscreenRequestElement() !== null;
    const canLockOrientation = getLockableOrientation() !== null;

    let fullscreenButton: HTMLButtonElement | null = null;
    if (canRequestFullscreen || canLockOrientation) {
      fullscreenButton = document.createElement('button');
      fullscreenButton.type = 'button';
      fullscreenButton.id = 'orientation-fullscreen-btn';
      fullscreenButton.className = 'orientation-guard-btn orientation-guard-btn-primary';
      fullscreenButton.addEventListener('click', () => {
        fullscreenButton?.blur();
        if (this.state.kind === 'landscape') {
          void this.requestLandscapeFullscreen();
        } else {
          void this.requestFullscreenAndLandscape();
        }
      });
      actions.append(fullscreenButton);
    }

    const dismissButton = document.createElement('button');
    dismissButton.type = 'button';
    dismissButton.id = 'orientation-dismiss-btn';
    dismissButton.className = 'orientation-guard-btn orientation-guard-btn-secondary';
    dismissButton.addEventListener('click', () => {
      dismissButton.blur();
      if (this.state.kind === 'landscape') {
        this.commitState({ kind: 'landscape', phase: 'windowed' });
      } else {
        this.dismissedInPortrait = true;
      }
      this.updateState();
    });
    actions.append(dismissButton);

    card.append(iconWrap, titleEl, bodyEl, actions);
    root.append(card);
    document.body.append(root);

    this.root = root;
    this.titleEl = titleEl;
    this.bodyEl = bodyEl;
    this.fullscreenButton = fullscreenButton;
    this.dismissButton = dismissButton;

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.handleViewportChange);
      window.addEventListener('orientationchange', this.handleViewportChange);
    }
    document.addEventListener('fullscreenchange', this.handleViewportChange);
    this.visualViewport?.addEventListener('resize', this.handleViewportChange);
    this.mediaQuery?.addEventListener('change', this.handleViewportChange);
    this.unsubscribeI18n = i18n.onChange(() => {
      this.refreshLabels();
    });

    this.refreshLabels();
    this.updateState();
  }

  isActive(): boolean {
    return (
      this.state.kind === 'portrait' ||
      (this.state.kind === 'landscape' &&
        (this.state.phase === 'blocked' || this.state.phase === 'install'))
    );
  }

  destroy(): void {
    this.destroyed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.handleViewportChange);
      window.removeEventListener('orientationchange', this.handleViewportChange);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('fullscreenchange', this.handleViewportChange);
    }
    this.visualViewport?.removeEventListener('resize', this.handleViewportChange);
    this.mediaQuery?.removeEventListener('change', this.handleViewportChange);
    this.unsubscribeI18n?.();
    this.root?.remove();
  }

  private refreshLabels(): void {
    if (this.state.kind === 'landscape') {
      if (this.titleEl) {
        this.titleEl.textContent = i18n.t(
          this.state.phase === 'install' ? 'orientation.installTitle' : 'orientation.fullscreenTitle',
        );
      }
      if (this.bodyEl) {
        this.bodyEl.textContent = [
          i18n.t(
            this.state.phase === 'install' ? 'orientation.installBody' : 'orientation.fullscreenBody',
          ),
          this.state.phase === 'blocked' ? this.state.error : null,
        ]
          .filter((line): line is string => line !== null)
          .join('\n');
      }
      if (this.fullscreenButton) {
        this.fullscreenButton.textContent = i18n.t('orientation.fullscreenAction');
        this.fullscreenButton.hidden = this.state.phase === 'install';
      }
      if (this.dismissButton) {
        this.dismissButton.textContent = i18n.t('orientation.fullscreenContinue');
      }
      return;
    }

    if (this.titleEl) {
      this.titleEl.textContent = i18n.t('orientation.title');
    }
    if (this.bodyEl) {
      this.bodyEl.textContent = [
        i18n.t('orientation.body'),
        this.state.kind === 'portrait'
          ? this.state.error
          : null,
      ]
        .filter((line): line is string => line !== null)
        .join('\n');
    }
    if (this.fullscreenButton) {
      this.fullscreenButton.textContent = i18n.t('orientation.rotateAction');
      this.fullscreenButton.hidden = false;
    }
    if (this.dismissButton) {
      this.dismissButton.textContent = i18n.t('orientation.continueAnyway');
    }
  }

  private async requestFullscreenAndLandscape(): Promise<void> {
    const errors: string[] = [];
    try {
      await this.requestDocumentFullscreen();
    } catch (error) {
      errors.push(
        i18n.t('orientation.fullscreenError', { error: getErrorMessage(error) }),
      );
    }

    try {
      const lockable = getLockableOrientation();
      await lockable?.lock('landscape');
    } catch (error) {
      errors.push(
        i18n.t('orientation.orientationLockError', { error: getErrorMessage(error) }),
      );
    }

    if (this.state.kind === 'portrait') {
      this.commitState({
        kind: 'portrait',
        error: errors.length > 0 ? errors.join(' ') : null,
      });
    }
    this.updateState();
  }

  private async requestLandscapeFullscreen(): Promise<void> {
    if (
      !shouldRequestLandscapeFullscreen(readViewportMetrics(this.mediaQuery), readStandaloneDisplaySignals())
    ) {
      this.updateState();
      return;
    }
    this.commitState({ kind: 'landscape', phase: 'requesting' });

    try {
      await this.requestDocumentFullscreen();
      if (
        !shouldRequestLandscapeFullscreen(readViewportMetrics(this.mediaQuery), readStandaloneDisplaySignals())
      ) {
        this.updateState();
        return;
      }
      if (document.fullscreenElement) {
        this.commitState({ kind: 'landscape', phase: 'fullscreen' });
      } else {
        this.commitState({
          kind: 'landscape',
          phase: 'blocked',
          error: i18n.t('orientation.fullscreenNoChange'),
        });
      }
    } catch (error) {
      if (shouldRequestLandscapeFullscreen(readViewportMetrics(this.mediaQuery), readStandaloneDisplaySignals())) {
        this.commitState({
          kind: 'landscape',
          phase: 'blocked',
          error: i18n.t('orientation.fullscreenError', { error: getErrorMessage(error) }),
        });
      }
    }
    this.updateState();
  }

  private async requestDocumentFullscreen(): Promise<void> {
    if (document.fullscreenElement || isStandaloneDisplayMode(readStandaloneDisplaySignals())) {
      return;
    }
    const root = getFullscreenRequestElement();
    if (!root) {
      throw new Error(i18n.t('orientation.fullscreenUnavailable'));
    }
    await root.requestFullscreen();
  }

  private updateState(): void {
    if (this.destroyed) {
      return;
    }
    const viewport = readViewportMetrics(this.mediaQuery);
    if (shouldPromptLandscape(viewport)) {
      if (this.dismissedInPortrait) {
        this.commitState({ kind: 'hidden' });
      } else if (this.state.kind !== 'portrait') {
        this.commitState({ kind: 'portrait', error: null });
      } else {
        this.refreshLabels();
      }
      return;
    }

    this.dismissedInPortrait = false;
    if (shouldRequestLandscapeFullscreen(viewport, readStandaloneDisplaySignals())) {
      if (document.fullscreenElement) {
        this.commitState({ kind: 'landscape', phase: 'fullscreen' });
      } else if (this.state.kind === 'landscape') {
        if (this.state.phase === 'fullscreen') {
          this.commitState({
            kind: 'landscape',
            phase: 'blocked',
            error: i18n.t('orientation.fullscreenExited'),
          });
        } else {
          this.refreshLabels();
        }
      } else if (
        getFullscreenRequestElement() === null &&
        supportsAppleStandaloneInstallation()
      ) {
        this.commitState({ kind: 'landscape', phase: 'install' });
      } else {
        void this.requestLandscapeFullscreen();
      }
      return;
    }

    if (this.state.kind !== 'hidden') {
      this.dismissedInPortrait = false;
      this.commitState({ kind: 'hidden' });
    }
  }

  private commitState(nextState: OrientationPresentation): void {
    const wasActive = this.isActive();
    this.state = nextState;
    const active = this.isActive();
    if (this.root) {
      this.root.hidden = !active;
      this.root.setAttribute('aria-hidden', String(!active));
      this.root.classList.toggle('orientation-guard-landscape', nextState.kind === 'landscape');
    }
    this.refreshLabels();

    if (wasActive !== active) {
      this.onActiveChange?.(active);
    }
  }
}
