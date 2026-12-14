import { describe, expect, it } from 'vitest';
import {
  SMALL_SCREEN_MAX_HEIGHT,
  SMALL_SCREEN_MAX_WIDTH,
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

const TABLET_COARSE: ViewportMetrics = {
  width: 1024,
  height: 768,
  coarsePointer: true,
};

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
