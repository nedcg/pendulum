import { describe, expect, it } from 'vitest';
import { segmentCircleHit } from '../src/game/math';

describe('segmentCircleHit', () => {
  it('returns the earliest entry hit for a direct pass through a circle', () => {
    const hit = segmentCircleHit(
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 50, y: 0 },
      10,
    );
    expect(hit).not.toBeNull();
    expect(hit?.t).toBeCloseTo(0.4, 5);
    expect(hit?.point.x).toBeCloseTo(40, 5);
    expect(hit?.point.y).toBeCloseTo(0, 5);
  });

  it('returns null when the segment misses the circle', () => {
    const hit = segmentCircleHit(
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 50, y: 25 },
      10,
    );
    expect(hit).toBeNull();
  });

  it('returns null when the circle lies behind or beyond the segment', () => {
    expect(
      segmentCircleHit({ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 50, y: 0 }, 10),
    ).toBeNull();
    expect(
      segmentCircleHit({ x: 0, y: 0 }, { x: 20, y: 0 }, { x: -30, y: 0 }, 10),
    ).toBeNull();
  });

  it('detects a tangent touch', () => {
    const hit = segmentCircleHit(
      { x: 0, y: 10 },
      { x: 100, y: 10 },
      { x: 50, y: 0 },
      10,
    );
    expect(hit).not.toBeNull();
    expect(hit?.t).toBeCloseTo(0.5, 5);
    expect(hit?.point.x).toBeCloseTo(50, 5);
    expect(hit?.point.y).toBeCloseTo(10, 5);
  });

  it('returns t = 0 when starting inside the circle', () => {
    const hit = segmentCircleHit(
      { x: 48, y: 2 },
      { x: 100, y: 2 },
      { x: 50, y: 0 },
      10,
    );
    expect(hit).not.toBeNull();
    expect(hit?.t).toBe(0);
    expect(hit?.point).toEqual({ x: 48, y: 2 });
  });

  it('returns null for zero-length segment outside circle or negative radius', () => {
    expect(
      segmentCircleHit({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 50, y: 0 }, 10),
    ).toBeNull();
    expect(
      segmentCircleHit({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 0 }, -5),
    ).toBeNull();
  });
});
