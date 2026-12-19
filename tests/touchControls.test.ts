import { describe, expect, it } from 'vitest';
import {
  OrientationGuard,
  PORTRAIT_PROMPT_COARSE_MAX_WIDTH,
  PORTRAIT_PROMPT_MAX_WIDTH,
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

describe('OrientationGuard', () => {
  it('can be destroyed when the document is unavailable', () => {
    const guard = new OrientationGuard();

    expect(() => guard.destroy()).not.toThrow();
  });
});
