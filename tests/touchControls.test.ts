import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  OrientationGuard,
  PORTRAIT_PROMPT_COARSE_MAX_WIDTH,
  PORTRAIT_PROMPT_MAX_WIDTH,
  isStandaloneDisplayMode,
  shouldRequestLandscapeFullscreen,
  shouldPromptLandscape,
} from '../src/ui/orientationGuard';
import {
  SMALL_SCREEN_MAX_HEIGHT,
  SMALL_SCREEN_MAX_WIDTH,
  normalizeAimDirection,
  shouldShowTouchControls,
  type ViewportMetrics,
} from '../src/ui/touchControls';

const DESKTOP: ViewportMetrics = {
  width: 1280,
  height: 720,
  coarsePointer: false,
};

const MOBILE_PORTRAIT: ViewportMetrics = {
  width: 390,
  height: 844,
  coarsePointer: false,
};

const MOBILE_LANDSCAPE: ViewportMetrics = {
  width: 844,
  height: 390,
  coarsePointer: false,
};

const MOBILE_COARSE_LANDSCAPE: ViewportMetrics = {
  width: 844,
  height: 390,
  coarsePointer: true,
};

const TABLET_COARSE: ViewportMetrics = {
  width: 1024,
  height: 768,
  coarsePointer: true,
};

describe('normalizeAimDirection', () => {
  it('ignores movement inside the dead zone', () => {
    expect(normalizeAimDirection({ x: 0.1, y: 0 })).toBeNull();
  });

  it('returns a normalized direction outside the dead zone', () => {
    expect(normalizeAimDirection({ x: 4, y: 3 })).toEqual({ x: 0.8, y: 0.6 });
  });
});

describe('shouldShowTouchControls', () => {
  it('always returns true when mode is on', () => {
    expect(shouldShowTouchControls('on', DESKTOP)).toBe(true);
    expect(shouldShowTouchControls('on', MOBILE_PORTRAIT)).toBe(true);
    expect(shouldShowTouchControls('on', MOBILE_LANDSCAPE)).toBe(true);
    expect(shouldShowTouchControls('on', TABLET_COARSE)).toBe(true);
  });

  it('always returns false when mode is off', () => {
    expect(shouldShowTouchControls('off', DESKTOP)).toBe(false);
    expect(shouldShowTouchControls('off', MOBILE_PORTRAIT)).toBe(false);
    expect(shouldShowTouchControls('off', MOBILE_LANDSCAPE)).toBe(false);
    expect(shouldShowTouchControls('off', TABLET_COARSE)).toBe(false);
  });

  it('hides controls in auto mode on large fine-pointer desktops', () => {
    expect(shouldShowTouchControls('auto', DESKTOP)).toBe(false);
    expect(
      shouldShowTouchControls('auto', {
        width: SMALL_SCREEN_MAX_WIDTH + 1,
        height: SMALL_SCREEN_MAX_HEIGHT + 1,
        coarsePointer: false,
      }),
    ).toBe(false);
  });

  it('shows controls in auto mode on narrow portrait, short landscape, and coarse-pointer tablets', () => {
    expect(shouldShowTouchControls('auto', MOBILE_PORTRAIT)).toBe(true);
    expect(shouldShowTouchControls('auto', MOBILE_LANDSCAPE)).toBe(true);
    expect(shouldShowTouchControls('auto', TABLET_COARSE)).toBe(true);
    expect(
      shouldShowTouchControls('auto', {
        width: SMALL_SCREEN_MAX_WIDTH,
        height: 900,
        coarsePointer: false,
      }),
    ).toBe(true);
    expect(
      shouldShowTouchControls('auto', {
        width: 1280,
        height: SMALL_SCREEN_MAX_HEIGHT,
        coarsePointer: false,
      }),
    ).toBe(true);
  });
});

describe('shouldPromptLandscape', () => {
  it('returns false on desktop and mobile landscape viewports', () => {
    expect(shouldPromptLandscape(DESKTOP)).toBe(false);
    expect(shouldPromptLandscape(MOBILE_LANDSCAPE)).toBe(false);
    expect(
      shouldPromptLandscape({
        width: 844,
        height: 390,
        coarsePointer: true,
      }),
    ).toBe(false);
    expect(
      shouldPromptLandscape({
        width: 720,
        height: 720,
        coarsePointer: true,
      }),
    ).toBe(false);
  });

  it('returns true on mobile portrait and narrow desktop portrait viewports', () => {
    expect(shouldPromptLandscape(MOBILE_PORTRAIT)).toBe(true);
    expect(
      shouldPromptLandscape({
        width: 390,
        height: 844,
        coarsePointer: true,
      }),
    ).toBe(true);
    expect(
      shouldPromptLandscape({
        width: 600,
        height: 900,
        coarsePointer: false,
      }),
    ).toBe(true);
    expect(
      shouldPromptLandscape({
        width: PORTRAIT_PROMPT_MAX_WIDTH,
        height: 1000,
        coarsePointer: false,
      }),
    ).toBe(true);
  });

  it('returns false on large fine-pointer portrait monitors', () => {
    expect(
      shouldPromptLandscape({
        width: 1080,
        height: 1920,
        coarsePointer: false,
      }),
    ).toBe(false);
    expect(
      shouldPromptLandscape({
        width: PORTRAIT_PROMPT_MAX_WIDTH + 1,
        height: 1000,
        coarsePointer: false,
      }),
    ).toBe(false);
  });

  it('returns true on coarse-pointer portrait tablets up to the coarse width threshold', () => {
    expect(
      shouldPromptLandscape({
        width: 820,
        height: 1180,
        coarsePointer: true,
      }),
    ).toBe(true);
    expect(
      shouldPromptLandscape({
        width: PORTRAIT_PROMPT_COARSE_MAX_WIDTH,
        height: 1280,
        coarsePointer: true,
      }),
    ).toBe(true);
    expect(
      shouldPromptLandscape({
        width: PORTRAIT_PROMPT_COARSE_MAX_WIDTH + 1,
        height: 1280,
        coarsePointer: true,
      }),
    ).toBe(false);
  });
});

describe('shouldRequestLandscapeFullscreen', () => {
  it('does not request fullscreen when the browser is already in standalone mode', () => {
    expect(
      shouldRequestLandscapeFullscreen(MOBILE_COARSE_LANDSCAPE, {
        displayModeStandalone: true,
        appleStandalone: false,
      }),
    ).toBe(false);
    expect(
      shouldRequestLandscapeFullscreen(MOBILE_COARSE_LANDSCAPE, {
        displayModeStandalone: false,
        appleStandalone: true,
      }),
    ).toBe(false);
  });

  it('requests fullscreen on compact coarse-pointer landscape screens', () => {
    expect(shouldRequestLandscapeFullscreen(MOBILE_COARSE_LANDSCAPE)).toBe(true);
    expect(
      shouldRequestLandscapeFullscreen({
        width: 1280,
        height: 600,
        coarsePointer: true,
      }),
    ).toBe(true);
  });

  it('does not request fullscreen on desktop, fine-pointer, portrait, or large screens', () => {
    expect(shouldRequestLandscapeFullscreen(DESKTOP)).toBe(false);
    expect(shouldRequestLandscapeFullscreen(MOBILE_LANDSCAPE)).toBe(false);
    expect(
      shouldRequestLandscapeFullscreen({
        width: 1280,
        height: 720,
        coarsePointer: true,
      }),
    ).toBe(false);
    expect(
      shouldRequestLandscapeFullscreen({
        width: 844,
        height: 900,
        coarsePointer: true,
      }),
    ).toBe(false);
    expect(
      shouldRequestLandscapeFullscreen({
        width: 720,
        height: 720,
        coarsePointer: true,
      }),
    ).toBe(false);
  });
});

describe('isStandaloneDisplayMode', () => {
  it('recognizes either standalone signal', () => {
    expect(isStandaloneDisplayMode({ displayModeStandalone: true, appleStandalone: false })).toBe(true);
    expect(isStandaloneDisplayMode({ displayModeStandalone: false, appleStandalone: true })).toBe(true);
    expect(isStandaloneDisplayMode({ displayModeStandalone: true, appleStandalone: true })).toBe(true);
    expect(isStandaloneDisplayMode({ displayModeStandalone: false, appleStandalone: false })).toBe(false);
  });
});

describe('OrientationGuard', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('can be destroyed when the document is unavailable', () => {
    const guard = new OrientationGuard();

    expect(() => guard.destroy()).not.toThrow();
  });

  it.each([
    { displayModeStandalone: true, appleStandalone: false },
    { displayModeStandalone: false, appleStandalone: true },
  ])('does not request fullscreen in standalone mode: %o', (signals) => {
    const { requestFullscreen } = stubOrientationBrowser(signals);
    const guard = new OrientationGuard();

    expect(guard.isActive()).toBe(false);
    expect(requestFullscreen).not.toHaveBeenCalled();
    guard.destroy();
  });

  it('does not request fullscreen from the portrait action in standalone mode', () => {
    const { requestFullscreen, elements, window } = stubOrientationBrowser({
      displayModeStandalone: false,
      appleStandalone: true,
    });
    window.innerWidth = 390;
    window.innerHeight = 844;
    const guard = new OrientationGuard();
    const fullscreenButton = elements.find((element) => element.id === 'orientation-fullscreen-btn');

    expect(guard.isActive()).toBe(true);
    fullscreenButton?.dispatchEvent(new Event('click'));
    expect(requestFullscreen).not.toHaveBeenCalled();
    guard.destroy();
  });

  it('offers Home Screen guidance instead of requesting fullscreen in an iPhone Safari tab', () => {
    const { requestFullscreen, elements } = stubOrientationBrowser(
      { displayModeStandalone: false, appleStandalone: false },
      { fullscreenAvailable: false },
    );
    const guard = new OrientationGuard();
    const body = elements.find((element) => element.id === 'orientation-guard-body');
    const fullscreenButton = elements.find((element) => element.id === 'orientation-fullscreen-btn');
    const dismissButton = elements.find((element) => element.id === 'orientation-dismiss-btn');

    expect(guard.isActive()).toBe(true);
    expect(body?.textContent).toContain('Share > Add to Home Screen');
    expect(fullscreenButton).toBeUndefined();
    expect(requestFullscreen).not.toHaveBeenCalled();
    dismissButton?.dispatchEvent(new Event('click'));
    expect(guard.isActive()).toBe(false);
    guard.destroy();
  });

  it('uses the fullscreen API when the browser exposes it', () => {
    const { requestFullscreen } = stubOrientationBrowser(
      { displayModeStandalone: false, appleStandalone: false },
    );
    const guard = new OrientationGuard();

    expect(requestFullscreen).toHaveBeenCalledOnce();
    guard.destroy();
  });

  it('keeps the fullscreen request on compact iPad screens', async () => {
    const { requestFullscreen } = stubOrientationBrowser(
      { displayModeStandalone: false, appleStandalone: false },
    );
    const guard = new OrientationGuard();

    expect(requestFullscreen).toHaveBeenCalledOnce();
    await Promise.resolve();
    await Promise.resolve();
    guard.destroy();
  });
});

class StubElement extends EventTarget {
  id = '';
  className = '';
  textContent: string | null = null;
  hidden = false;
  type = '';
  classList = { toggle: vi.fn() };

  append(..._children: StubElement[]): void {}
  setAttribute(_name: string, _value: string): void {}
  remove(): void {}
  blur(): void {}
}

function stubOrientationBrowser(
  signals: { displayModeStandalone: boolean; appleStandalone: boolean },
  options: { fullscreenAvailable?: boolean; appleStandaloneAvailable?: boolean } = {},
) {
  const elements: StubElement[] = [];
  const createElement = (): StubElement => {
    const element = new StubElement();
    elements.push(element);
    return element;
  };
  const requestFullscreen = vi.fn().mockResolvedValue(undefined);
  const documentElement = options.fullscreenAvailable === false ? {} : { requestFullscreen };
  const document = Object.assign(new EventTarget(), {
    body: createElement(),
    documentElement,
    fullscreenElement: null,
    createElement,
    createElementNS: createElement,
  });
  const window = Object.assign(new EventTarget(), {
    innerWidth: 844,
    innerHeight: 390,
    visualViewport: null,
    matchMedia: (query: string) => Object.assign(new EventTarget(), {
      matches: query === '(pointer: coarse)' || signals.displayModeStandalone,
    }),
  });

  vi.stubGlobal('document', document);
  vi.stubGlobal('window', window);
  vi.stubGlobal(
    'navigator',
    options.appleStandaloneAvailable === false ? {} : { standalone: signals.appleStandalone },
  );
  vi.stubGlobal('screen', {});
  return { requestFullscreen, elements, window };
}
