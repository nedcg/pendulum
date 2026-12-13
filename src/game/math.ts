import type { Vec2 } from './types';

export interface SegmentHit {
  readonly t: number;
  readonly point: Vec2;
}

export function vec2(x: number, y: number): Vec2 {
  return { x, y };
}

export function add(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function sub(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scale(v: Vec2, factor: number): Vec2 {
  return { x: v.x * factor, y: v.y * factor };
}

export function dot(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

export function lengthSq(v: Vec2): number {
  return v.x * v.x + v.y * v.y;
}

export function length(v: Vec2): number {
  return Math.hypot(v.x, v.y);
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function normalize(v: Vec2): Vec2 {
  const len = Math.hypot(v.x, v.y);
  if (len <= 1e-9) {
    return { x: 1, y: 0 };
  }
  return { x: v.x / len, y: v.y / len };
}

export function rotate(v: Vec2, angle: number): Vec2 {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: v.x * cos - v.y * sin,
    y: v.x * sin + v.y * cos,
  };
}

export function clamp(value: number, min: number, max: number): number {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

export function segmentCircleHit(
  start: Vec2,
  end: Vec2,
  center: Vec2,
  radius: number,
): SegmentHit | null {
  if (radius < 0) {
    return null;
  }

  const f = sub(start, center);
  const rSq = radius * radius;
  const c = dot(f, f) - rSq;
  if (c <= 0) {
    return { t: 0, point: start };
  }

  const d = sub(end, start);
  const a = dot(d, d);
  if (a <= 1e-12) {
    return null;
  }

  const b = dot(f, d);
  const discriminant = b * b - a * c;
  if (discriminant < 0) {
    return null;
  }

  const t = (-b - Math.sqrt(discriminant)) / a;
  if (t < 0 || t > 1) {
    return null;
  }

  return {
    t,
    point: add(start, scale(d, t)),
  };
}
