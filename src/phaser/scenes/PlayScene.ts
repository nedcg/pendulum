import * as Phaser from 'phaser';
import {
  BOSS_DEATH_CLIMAX_MS,
  DEFAULT_DEV_PARAMS,
  FIXED_DT_MS,
  FIXED_DT_SEC,
  MAX_ACCUMULATOR_MS,
  PROJECTILE_SPEED,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
} from '../../game/config';
import { STAGES, TUTORIAL_STAGE } from '../../game/stages';
import {
  clearSaveRun,
  loadOptions,
  saveOptions,
  saveRunProgress,
} from '../../game/storage';
import type {
  BrakeSnapshot,
  CannonChargeTier,
  DeathBoundary,
  DeathReason,
  HookHand,
  HookState,
  InputFrame,
  RobotSnapshot,
  Vec2,
  WorldEvent,
  WorldSnapshot,
} from '../../game/types';
import { GameWorld } from '../../game/world';
import { i18n } from '../../i18n/i18n';
import { DevPanel } from '../../ui/devPanel';
import { TouchControls } from '../../ui/touchControls';
import { GameAudio } from '../audio';
import { WorldRenderer } from '../renderer';

const FONT_FAMILY = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
const TEXT_RESOLUTION =
  typeof window !== 'undefined' ? Math.min(Math.max(window.devicePixelRatio || 1, 2), 3) : 2;

const TOP_HUD_HEIGHT = 56;
const GAUGE_CENTER_Y = 28;
const GAUGE_RADIUS = 19;

const STAGE_PLAQUE_X = 12;
const STAGE_PLAQUE_WIDTH = 182;
const STAGE_PLAQUE_HEIGHT = 38;

const SECT_GAUGE_X = 224;
const HULL_GAUGE_X = 318;
const SHLD_GAUGE_X = 420;

const SCORE_ODOMETER_X = 508;
const SCORE_ODOMETER_WIDTH = 122;
const SCORE_ODOMETER_HEIGHT = 38;
const SCORE_DIGIT_COUNT = 6;
const SCORE_WINDOW_INSET_X = 7;
const SCORE_WINDOW_WIDTH = SCORE_ODOMETER_WIDTH - SCORE_WINDOW_INSET_X * 2;
const SCORE_SLOT_WIDTH = SCORE_WINDOW_WIDTH / SCORE_DIGIT_COUNT;

const LEFT_HOOK_GAUGE_X = 666;
const RIGHT_HOOK_GAUGE_X = 784;
const CANNON_GAUGE_X = 906;
const BRAKE_GAUGE_X = 1048;

const GAUGE_LABEL_OFFSET_X = GAUGE_RADIUS + 5;
const DIAL_START_RAD = Phaser.Math.DegToRad(-200);
const DIAL_SWEEP_RAD = Phaser.Math.DegToRad(220);
const DIAL_END_RAD = DIAL_START_RAD + DIAL_SWEEP_RAD;

interface AnalogGaugeOptions {
  readonly activeArcColor: number;
  readonly dangerZoneEnd?: number;
  readonly warningZoneEnd?: number;
  readonly needleColor?: number;
  readonly bezelGlowColor?: number;
  readonly ticks?: number;
}

function drawBrassDialBase(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  faceColor = 0x0e0d0b,
  bezelGlowColor?: number,
  glowAlpha = 0.36,
): void {
  if (bezelGlowColor !== undefined) {
    g.lineStyle(3.5, bezelGlowColor, glowAlpha);
    g.strokeCircle(cx, cy, radius + 2.2);
  }
  g.fillStyle(faceColor, 1);
  g.fillCircle(cx, cy, radius);
  g.lineStyle(1.6, 0x1b1815, 0.95);
  g.strokeCircle(cx, cy, radius - 2.4);
}

function drawBrassDialBezel(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  bezelColor = 0x8f7244,
  highlightColor = 0xc2a162,
  rivetColor = 0xc2a162,
): void {
  g.lineStyle(2.4, bezelColor, 0.96);
  g.strokeCircle(cx, cy, radius);
  g.lineStyle(1, highlightColor, 0.85);
  g.strokeCircle(cx, cy, radius - 0.8);

  for (let r = 0; r < 4; r++) {
    const a = Phaser.Math.DegToRad(45 + r * 90);
    g.fillStyle(rivetColor, 0.85);
    g.fillCircle(cx + Math.cos(a) * (radius + 0.2), cy + Math.sin(a) * (radius + 0.2), 1.1);
  }
}

function drawDialNeedle(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  angleRad: number,
  needleLen: number,
  needleColor: number,
  tailLen = 3.2,
): void {
  g.lineStyle(1.8, needleColor, 0.98);
  g.lineBetween(
    cx - Math.cos(angleRad) * tailLen,
    cy - Math.sin(angleRad) * tailLen,
    cx + Math.cos(angleRad) * needleLen,
    cy + Math.sin(angleRad) * needleLen,
  );
  g.fillStyle(0xc2a162, 1);
  g.fillCircle(cx, cy, 3);
  g.fillStyle(0x161412, 1);
  g.fillCircle(cx, cy, 1.1);
}

function drawStagePlaque(
  g: Phaser.GameObjects.Graphics,
  x: number,
  cy: number,
  width: number,
  height: number,
): void {
  const y = cy - height / 2;

  g.fillStyle(0x110f0d, 1);
  g.fillRoundedRect(x, y, width, height, 4);

  g.fillStyle(0x231d15, 0.72);
  g.fillRoundedRect(x + 1.5, y + 1.5, width - 3, 14, { tl: 3, tr: 3, bl: 0, br: 0 });

  g.lineStyle(0.9, 0x4f402b, 0.85);
  g.lineBetween(x + 10, y + 16, x + width - 10, y + 16);

  g.lineStyle(1.8, 0x8f7244, 0.95);
  g.strokeRoundedRect(x, y, width, height, 4);
  g.lineStyle(0.9, 0xc2a162, 0.58);
  g.strokeRoundedRect(x + 1.2, y + 1.2, width - 2.4, height - 2.4, 3);

  const rivets: readonly [number, number][] = [
    [x + 4.8, y + 4.8],
    [x + width - 4.8, y + 4.8],
    [x + 4.8, y + height - 4.8],
    [x + width - 4.8, y + height - 4.8],
  ];
  g.fillStyle(0xc2a162, 0.85);
  for (const [rx, ry] of rivets) {
    g.fillCircle(rx, ry, 1.15);
  }
}

function drawAnalogGauge(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  ratio: number,
  options: AnalogGaugeOptions,
): void {
  const clamped = Phaser.Math.Clamp(ratio, 0, 1);
  const arcRadius = radius - 5;

  drawBrassDialBase(g, cx, cy, radius, 0x0e0d0b, options.bezelGlowColor, 0.36);

  g.lineStyle(2.4, 0x2a251f, 0.9);
  g.beginPath();
  g.arc(cx, cy, arcRadius, DIAL_START_RAD, DIAL_END_RAD, false);
  g.strokePath();

  if (options.dangerZoneEnd !== undefined) {
    const dangerEnd = DIAL_START_RAD + DIAL_SWEEP_RAD * Phaser.Math.Clamp(options.dangerZoneEnd, 0, 1);
    const warnEnd =
      options.warningZoneEnd !== undefined
        ? DIAL_START_RAD +
          DIAL_SWEEP_RAD * Phaser.Math.Clamp(options.warningZoneEnd, options.dangerZoneEnd, 1)
        : dangerEnd;

    g.lineStyle(2.6, 0xd9483b, 0.85);
    g.beginPath();
    g.arc(cx, cy, arcRadius, DIAL_START_RAD, dangerEnd, false);
    g.strokePath();

    if (warnEnd > dangerEnd) {
      g.lineStyle(2.6, 0xe59532, 0.85);
      g.beginPath();
      g.arc(cx, cy, arcRadius, dangerEnd, warnEnd, false);
      g.strokePath();
    }

    if (warnEnd < DIAL_END_RAD) {
      g.lineStyle(2.6, options.activeArcColor, 0.85);
      g.beginPath();
      g.arc(cx, cy, arcRadius, warnEnd, DIAL_END_RAD, false);
      g.strokePath();
    }
  } else if (clamped > 0.005) {
    g.lineStyle(2.8, options.activeArcColor, 0.92);
    g.beginPath();
    g.arc(cx, cy, arcRadius, DIAL_START_RAD, DIAL_START_RAD + DIAL_SWEEP_RAD * clamped, false);
    g.strokePath();
  }

  const tickCount = options.ticks ?? 9;
  for (let i = 0; i < tickCount; i++) {
    const t = tickCount > 1 ? i / (tickCount - 1) : 0;
    const angle = DIAL_START_RAD + DIAL_SWEEP_RAD * t;
    const isMajor = i === 0 || i === tickCount - 1 || i === Math.floor(tickCount / 2);
    const outerR = radius - 3;
    const innerR = isMajor ? radius - 7.2 : radius - 5.6;
    g.lineStyle(isMajor ? 1.2 : 0.9, isMajor ? 0xc2a162 : 0x8f8575, isMajor ? 0.92 : 0.72);
    g.lineBetween(
      cx + Math.cos(angle) * innerR,
      cy + Math.sin(angle) * innerR,
      cx + Math.cos(angle) * outerR,
      cy + Math.sin(angle) * outerR,
    );
  }

  drawBrassDialBezel(
    g,
    cx,
    cy,
    radius,
    options.bezelGlowColor ?? 0x8f7244,
    options.bezelGlowColor ?? 0xc2a162,
  );
  drawDialNeedle(
    g,
    cx,
    cy,
    DIAL_START_RAD + DIAL_SWEEP_RAD * clamped,
    radius - 4.2,
    options.needleColor ?? 0xf6cf88,
  );
}

function drawScoreOdometer(
  g: Phaser.GameObjects.Graphics,
  x: number,
  cy: number,
  width: number,
  height: number,
): void {
  const y = cy - height / 2;
  const winX = x + SCORE_WINDOW_INSET_X;
  const winY = y + 12;
  const winW = width - SCORE_WINDOW_INSET_X * 2;
  const winH = height - 16;
  const slotW = winW / SCORE_DIGIT_COUNT;

  g.fillStyle(0x14120f, 1);
  g.fillRoundedRect(x, y, width, height, 4);

  g.fillStyle(0x231d15, 0.95);
  g.fillRoundedRect(x + 1.5, y + 1.5, width - 3, 10.5, { tl: 3, tr: 3, bl: 0, br: 0 });

  g.fillStyle(0x090807, 1);
  g.fillRect(winX, winY, winW, winH);

  g.fillStyle(0xc2a162, 0.09);
  g.fillRect(winX, winY + 6.5, winW, winH - 13);

  g.fillStyle(0x000000, 0.62);
  g.fillRect(winX, winY, winW, 3.8);
  g.fillStyle(0x000000, 0.25);
  g.fillRect(winX, winY + 3.8, winW, 2.4);

  g.fillStyle(0x000000, 0.25);
  g.fillRect(winX, winY + winH - 6.2, winW, 2.4);
  g.fillStyle(0x000000, 0.68);
  g.fillRect(winX, winY + winH - 3.8, winW, 3.8);

  for (let i = 1; i < SCORE_DIGIT_COUNT; i++) {
    const dividerX = winX + i * slotW;
    g.lineStyle(1.6, 0x040403, 0.95);
    g.lineBetween(dividerX, winY, dividerX, winY + winH);
    g.lineStyle(0.7, 0x6e5938, 0.55);
    g.lineBetween(dividerX - 1, winY + 1, dividerX - 1, winY + winH - 1);
  }

  g.lineStyle(1.2, 0x6e5938, 0.92);
  g.strokeRect(winX, winY, winW, winH);

  g.lineStyle(2, 0x8f7244, 0.96);
  g.strokeRoundedRect(x, y, width, height, 4);
  g.lineStyle(0.9, 0xc2a162, 0.68);
  g.strokeRoundedRect(x + 1.2, y + 1.2, width - 2.4, height - 2.4, 3);

  const rivets: readonly [number, number][] = [
    [x + 4.4, y + 4.4],
    [x + width - 4.4, y + 4.4],
    [x + 4.4, y + height - 4.4],
    [x + width - 4.4, y + height - 4.4],
  ];
  g.fillStyle(0xc2a162, 0.88);
  for (const [rx, ry] of rivets) {
    g.fillCircle(rx, ry, 1.1);
  }
}

function drawHookInstrument(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  hook: HookState,
  accentColor: number,
  hand: HookHand,
  timeMs = 0,
  retractRatio = 0,
): void {
  const arcRadius = radius - 4.8;
  const lampY = cy + radius - 5.2;
  const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.012);
  const handDir = hand === 'left' ? -1 : 1;

  if (hook.kind === 'damaged') {
    const progress =
      hook.totalMs > 0 ? Phaser.Math.Clamp(1 - hook.remainingMs / hook.totalMs, 0, 1) : 1;
    drawBrassDialBase(g, cx, cy, radius, 0x220d0c, 0xd9483b, 0.32 + 0.16 * pulse);

    g.lineStyle(2.4, 0x3a1816, 0.92);
    g.strokeCircle(cx, cy, arcRadius);

    if (progress > 0.005) {
      g.lineStyle(2.8, 0xf59e0b, 0.95);
      g.beginPath();
      g.arc(
        cx,
        cy,
        arcRadius,
        -Math.PI / 2,
        -Math.PI / 2 + Phaser.Math.TAU * progress,
        false,
      );
      g.strokePath();
    }

    // Reverse-spinning damaged winch spool
    g.fillStyle(0x181512, 1);
    g.fillCircle(cx, cy, 5.8);
    g.lineStyle(1.4, 0xd9483b, 0.92);
    g.strokeCircle(cx, cy, 5.8);
    g.lineStyle(1.1, 0xf59e0b, 0.85);
    g.strokeCircle(cx, cy, 3.6);
    g.lineStyle(1.3, 0x8f7244, 0.85);
    g.lineBetween(cx + handDir * 5.8, cy - 1.5, cx + handDir * 8.2, cy - 3.5);

    const spin = -timeMs * 0.005 * handDir;
    g.lineStyle(1.2, 0xf59e0b, 0.95);
    for (let s = 0; s < 3; s++) {
      const a = spin + (s * Phaser.Math.TAU) / 3;
      g.lineBetween(cx, cy, cx + Math.cos(a) * 5.2, cy + Math.sin(a) * 5.2);
    }
    g.fillStyle(0xd9483b, 0.95);
    g.fillCircle(cx, cy, 1.5);

    // Pulsing hazard lamp
    g.fillStyle(0xd9483b, 0.35 + 0.45 * pulse);
    g.fillCircle(cx, lampY, 3.2);
    g.fillStyle(0xf87171, 0.72 + 0.28 * pulse);
    g.fillCircle(cx, lampY, 1.9);

    drawBrassDialBezel(g, cx, cy, radius, 0xd9483b, 0xf87171, 0xfca5a5);
    return;
  }

  const isAnchored = hook.kind === 'anchored';
  const isReeling = isAnchored && hook.reeling;
  const isTaut = isAnchored && hook.taut;
  const isFlying = hook.kind === 'flying';
  const isRetracting = hook.kind === 'retracting';
  const clampedRetract = Phaser.Math.Clamp(retractRatio, 0, 1);
  const retractRemaining = 1 - clampedRetract;

  const glowColor = isReeling
    ? accentColor
    : isAnchored
      ? isTaut
        ? 0xfef08a
        : accentColor
      : isFlying
        ? accentColor
        : isRetracting
          ? 0xd4a853
          : undefined;
  const glowAlpha = isReeling
    ? 0.34 + 0.28 * pulse
    : isAnchored
      ? 0.38
      : isRetracting
        ? 0.22 + 0.1 * pulse
        : 0.24;

  drawBrassDialBase(g, cx, cy, radius, 0x0e0d0b, glowColor, glowAlpha);

  g.lineStyle(2.2, 0x2a251f, 0.9);
  g.beginPath();
  g.arc(cx, cy, arcRadius, DIAL_START_RAD, DIAL_END_RAD, false);
  g.strokePath();

  if (isReeling) {
    g.lineStyle(3, accentColor, 0.98);
    g.beginPath();
    g.arc(cx, cy, arcRadius, DIAL_START_RAD, DIAL_END_RAD, false);
    g.strokePath();
  } else if (isAnchored) {
    g.lineStyle(2.8, isTaut ? 0xfef08a : accentColor, 0.94);
    g.beginPath();
    g.arc(cx, cy, arcRadius, Phaser.Math.DegToRad(-180), 0, false);
    g.strokePath();
  } else if (isFlying) {
    g.lineStyle(2.6, accentColor, 0.9);
    g.beginPath();
    g.arc(cx, cy, arcRadius, DIAL_START_RAD, DIAL_START_RAD + DIAL_SWEEP_RAD * 0.72, false);
    g.strokePath();
  } else if (isRetracting) {
    const arcFrac = 0.08 + 0.64 * retractRemaining;
    g.lineStyle(2.5, 0xd4a853, 0.9);
    g.beginPath();
    g.arc(cx, cy, arcRadius, DIAL_START_RAD, DIAL_START_RAD + DIAL_SWEEP_RAD * arcFrac, false);
    g.strokePath();
  }

  const spoolAlpha = hook.kind === 'stowed' ? 0.36 : isReeling ? 1 : isAnchored ? 0.9 : isRetracting ? 0.88 : 0.7;
  g.fillStyle(0x181512, 1);
  g.fillCircle(cx, cy, 5.8);
  g.lineStyle(1.4, isRetracting ? 0xd4a853 : accentColor, spoolAlpha);
  g.strokeCircle(cx, cy, 5.8);
  g.lineStyle(1.1, accentColor, spoolAlpha * 0.8);
  g.strokeCircle(cx, cy, 3.6);

  g.lineStyle(1.3, 0xc2a162, spoolAlpha);
  g.lineBetween(cx + handDir * 5.8, cy - 1.5, cx + handDir * 8.2, cy - 3.5);

  if (isAnchored) {
    g.lineStyle(1.6, 0xc2a162, 0.95);
    g.lineBetween(cx - 8, cy - 4, cx - 8, cy + 4);
    g.lineBetween(cx + 8, cy - 4, cx + 8, cy + 4);
  }

  if (isReeling) {
    const spin = timeMs * 0.009 * handDir;
    g.lineStyle(1.1, 0xf6cf88, 0.9);
    for (let s = 0; s < 3; s++) {
      const a = spin + (s * Phaser.Math.TAU) / 3;
      g.lineBetween(cx, cy, cx + Math.cos(a) * 5.2, cy + Math.sin(a) * 5.2);
    }
  } else if (isRetracting) {
    const spin = -timeMs * 0.011 * handDir;
    g.lineStyle(1.1, 0xd4a853, 0.92);
    for (let s = 0; s < 3; s++) {
      const a = spin + (s * Phaser.Math.TAU) / 3;
      g.lineBetween(cx, cy, cx + Math.cos(a) * 5.2, cy + Math.sin(a) * 5.2);
    }
  }

  let needleAngle = DIAL_START_RAD + DIAL_SWEEP_RAD * 0.08;
  let needleColor = 0x8f8575;
  if (isReeling) {
    needleAngle = DIAL_START_RAD + DIAL_SWEEP_RAD * 0.96;
    needleColor = 0xffffff;
  } else if (isAnchored) {
    needleAngle = -Math.PI / 2;
    needleColor = isTaut ? 0xfef08a : 0xf6cf88;
  } else if (isFlying) {
    needleAngle = DIAL_START_RAD + DIAL_SWEEP_RAD * 0.72;
    needleColor = 0xe2e8f0;
  } else if (isRetracting) {
    needleAngle = DIAL_START_RAD + DIAL_SWEEP_RAD * (0.08 + 0.64 * retractRemaining);
    needleColor = 0xf6cf88;
  }

  if (isReeling) {
    g.fillStyle(accentColor, 0.45 + 0.35 * pulse);
    g.fillCircle(cx, lampY, 3.6);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(cx, lampY, 2);
  } else if (isAnchored) {
    g.fillStyle(isTaut ? 0xfef08a : 0x4ade80, 0.96);
    g.fillCircle(cx, lampY, 2.3);
  } else if (isFlying) {
    g.fillStyle(accentColor, 0.92);
    g.fillCircle(cx, lampY, 2.1);
  } else if (isRetracting) {
    g.fillStyle(0xd4a853, 0.68 + 0.28 * pulse);
    g.fillCircle(cx, lampY, 2.1);
  } else {
    g.fillStyle(accentColor, 0.3);
    g.fillCircle(cx, lampY, 1.9);
  }

  drawBrassDialBezel(
    g,
    cx,
    cy,
    radius,
    isAnchored ? accentColor : isRetracting ? 0xb89658 : 0x8f7244,
    isAnchored ? 0xf6cf88 : isRetracting ? 0xd4a853 : 0xc2a162,
  );
  drawDialNeedle(g, cx, cy, needleAngle, radius - 4.4, needleColor);
}

function drawCannonInstrument(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  robot: RobotSnapshot,
  timeMs = 0,
): void {
  const { cannonCharge, cannonCooldownMs, cannonCooldownMaxMs } = robot;
  const arcRadius = radius - 4.8;
  const splitAngle = DIAL_START_RAD + DIAL_SWEEP_RAD * 0.65;
  const lampY = cy + radius - 5.2;
  const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.014);

  const isOverload = cannonCharge.tier === 'overload';
  const isOverloading = cannonCharge.canOverload && cannonCharge.overloadRatio > 0 && !isOverload;
  const isCharged = cannonCharge.tier === 'charged';
  const isCharging = cannonCharge.tier === 'charging';
  const isReloading = cannonCooldownMs > 0 && cannonCharge.tier === 'none';
  const isOverloadArmed = cannonCharge.canOverload && !isReloading;

  let glowColor: number | undefined;
  let glowAlpha = 0.36;
  if (isOverload) {
    glowColor = 0x7cb4ff;
    glowAlpha = 0.38 + 0.28 * pulse;
  } else if (isOverloading) {
    glowColor = 0x22d3ee;
    glowAlpha = 0.42;
  } else if (isCharged) {
    glowColor = 0xfef08a;
    glowAlpha = 0.34;
  } else if (isOverloadArmed) {
    glowColor = 0x22d3ee;
    glowAlpha = 0.34 + 0.14 * pulse;
  }

  drawBrassDialBase(g, cx, cy, radius, 0x0e0d0b, glowColor, glowAlpha);

  if (isOverload || isOverloadArmed) {
    g.lineStyle(1.4, 0x7cb4ff, isOverload ? 0.72 + 0.25 * pulse : 0.42);
    g.strokeCircle(cx, cy, radius + 0.9);
  }

  g.lineStyle(2.4, 0x2a251f, 0.9);
  g.beginPath();
  g.arc(cx, cy, arcRadius, DIAL_START_RAD, DIAL_END_RAD, false);
  g.strokePath();

  g.lineStyle(2.4, 0xe59532, 0.34);
  g.beginPath();
  g.arc(cx, cy, arcRadius, DIAL_START_RAD, splitAngle, false);
  g.strokePath();

  g.lineStyle(2.8, 0x7cb4ff, isOverload || isOverloading || isOverloadArmed ? 0.88 : 0.44);
  g.beginPath();
  g.arc(cx, cy, arcRadius, splitAngle, DIAL_END_RAD, false);
  g.strokePath();

  let needleRatio = 0.55;
  let activeColor = 0x4ade80;
  let needleColor = 0xf6cf88;
  let lampColor = 0x4ade80;
  let lampAlpha = 0.95;

  if (isOverload) {
    needleRatio = 1;
    activeColor = 0x7cb4ff;
    needleColor = 0xdbeafe;
    lampColor = 0x7cb4ff;
  } else if (isOverloading) {
    needleRatio = 0.8 + 0.2 * Phaser.Math.Clamp(cannonCharge.overloadRatio, 0, 1);
    activeColor = 0x22d3ee;
    needleColor = 0xa5f3fc;
    lampColor = 0x22d3ee;
  } else if (isCharged) {
    needleRatio = 0.8;
    activeColor = 0xfef08a;
    needleColor = 0xfef9c3;
    lampColor = 0xfef08a;
  } else if (isCharging) {
    needleRatio = 0.55 + 0.25 * Phaser.Math.Clamp(cannonCharge.normalRatio, 0, 1);
    activeColor = 0xfbbf24;
    needleColor = 0xfef08a;
    lampColor = 0xfbbf24;
  } else if (isReloading) {
    const recovery =
      cannonCooldownMaxMs > 0
        ? Phaser.Math.Clamp(1 - cannonCooldownMs / cannonCooldownMaxMs, 0, 1)
        : 1;
    needleRatio = 0.55 * recovery;
    activeColor = 0xd97706;
    needleColor = 0xd4a853;
    lampColor = 0xb45309;
    lampAlpha = 0.55;
  } else if (isOverloadArmed) {
    needleRatio = 0.55;
    activeColor = 0x22d3ee;
    needleColor = 0x67e8f9;
    lampColor = 0x22d3ee;
  }

  if (needleRatio > 0.005) {
    const activeEnd = DIAL_START_RAD + DIAL_SWEEP_RAD * needleRatio;
    const normalEnd = Math.min(activeEnd, splitAngle);
    g.lineStyle(2.8, needleRatio > 0.65 ? 0xf6cf88 : activeColor, 0.95);
    g.beginPath();
    g.arc(cx, cy, arcRadius, DIAL_START_RAD, normalEnd, false);
    g.strokePath();

    if (activeEnd > splitAngle) {
      g.lineStyle(3, isOverload ? 0x7cb4ff : 0x22d3ee, 0.98);
      g.beginPath();
      g.arc(cx, cy, arcRadius, splitAngle, activeEnd, false);
      g.strokePath();
    }
  }

  const tickCount = 9;
  for (let i = 0; i < tickCount; i++) {
    const t = i / (tickCount - 1);
    const angle = DIAL_START_RAD + DIAL_SWEEP_RAD * t;
    const isRedline = t >= 0.65;
    const isMajor = i === 0 || i === tickCount - 1 || i === 5;
    const outerR = radius - 3;
    const innerR = isMajor ? radius - 7.2 : radius - 5.5;
    g.lineStyle(
      isMajor ? 1.2 : 0.9,
      isRedline ? 0x7cb4ff : isMajor ? 0xc2a162 : 0x8f8575,
      isRedline ? 0.9 : 0.78,
    );
    g.lineBetween(
      cx + Math.cos(angle) * innerR,
      cy + Math.sin(angle) * innerR,
      cx + Math.cos(angle) * outerR,
      cy + Math.sin(angle) * outerR,
    );
  }

  g.fillStyle(lampColor, lampAlpha);
  g.fillCircle(cx, lampY, isOverload ? 2.5 : 2.1);

  drawBrassDialBezel(
    g,
    cx,
    cy,
    radius,
    isOverload ? 0x7cb4ff : isOverloadArmed ? 0x22d3ee : 0x8f7244,
    isOverload ? 0x22d3ee : isOverloadArmed ? 0x7cb4ff : 0xc2a162,
  );
  drawDialNeedle(g, cx, cy, DIAL_START_RAD + DIAL_SWEEP_RAD * needleRatio, radius - 4.2, needleColor);
}

function drawBrakeParkInstrument(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  brake: BrakeSnapshot,
  isWalking: boolean,
): void {
  const glowColor = isWalking ? 0x67e8f9 : brake.ready ? 0x4ade80 : undefined;
  const glowAlpha = isWalking ? 0.42 : 0.28;

  drawBrassDialBase(g, cx, cy, radius, 0x0e0d0b, glowColor, glowAlpha);

  if (!isWalking && !brake.ready) {
    const progress =
      brake.cooldownMaxMs > 0
        ? Phaser.Math.Clamp(1 - brake.cooldownMs / brake.cooldownMaxMs, 0, 1)
        : 1;
    const trackRadius = radius - 3.6;
    g.lineStyle(2, 0x2a251f, 0.92);
    g.strokeCircle(cx, cy, trackRadius);
    if (progress > 0.005) {
      g.lineStyle(2.2, 0xfbbf24, 0.95);
      g.beginPath();
      g.arc(
        cx,
        cy,
        trackRadius,
        -Math.PI / 2,
        -Math.PI / 2 + Phaser.Math.TAU * progress,
        false,
      );
      g.strokePath();
    }
  } else if (isWalking) {
    g.lineStyle(1.4, 0x67e8f9, 0.48);
    g.strokeCircle(cx, cy, radius - 3.6);
  }

  const symbolColor = isWalking ? 0x67e8f9 : brake.ready ? 0x4ade80 : 0xd97706;
  const symbolAlpha = isWalking ? 1 : brake.ready ? 0.96 : 0.58;

  g.lineStyle(1.7, symbolColor, symbolAlpha);
  g.strokeCircle(cx, cy, 7.5);

  g.lineStyle(2, symbolColor, symbolAlpha);
  g.beginPath();
  g.arc(cx, cy, 11.2, Phaser.Math.DegToRad(142), Phaser.Math.DegToRad(218), false);
  g.strokePath();

  g.beginPath();
  g.arc(cx, cy, 11.2, Phaser.Math.DegToRad(-38), Phaser.Math.DegToRad(38), false);
  g.strokePath();

  drawBrassDialBezel(
    g,
    cx,
    cy,
    radius,
    isWalking ? 0x67e8f9 : 0x8f7244,
    isWalking ? 0xf6cf88 : 0xc2a162,
  );
}

interface PlaySceneInitData {
  readonly stageIndex?: number;
  readonly tutorial?: boolean;
}

interface TutorialProgress {
  hookAnchored: boolean;
  walkedOnAsteroid: boolean;
  braked: boolean;
  cannonFired: boolean;
  reachedExit: boolean;
}

function createEmptyTutorialProgress(): TutorialProgress {
  return {
    hookAnchored: false,
    walkedOnAsteroid: false,
    braked: false,
    cannonFired: false,
    reachedExit: false,
  };
}

function computeWalkAxis(leftHeld: boolean, rightHeld: boolean): -1 | 0 | 1 {
  if (leftHeld && !rightHeld) {
    return -1;
  }
  if (rightHeld && !leftHeld) {
    return 1;
  }
  return 0;
}

interface HudElements {
  readonly topBar: Phaser.GameObjects.Graphics;
  readonly stageHeaderText: Phaser.GameObjects.Text;
  readonly stageNameText: Phaser.GameObjects.Text;
  readonly sectText: Phaser.GameObjects.Text;
  readonly hpText: Phaser.GameObjects.Text;
  readonly shieldText: Phaser.GameObjects.Text;
  readonly scoreHeaderText: Phaser.GameObjects.Text;
  readonly scoreDigits: readonly Phaser.GameObjects.Text[];
  readonly leftHookText: Phaser.GameObjects.Text;
  readonly rightHookText: Phaser.GameObjects.Text;
  readonly cannonText: Phaser.GameObjects.Text;
  readonly brakeParkGlyphText: Phaser.GameObjects.Text;
  readonly brakeLabelText: Phaser.GameObjects.Text;
  readonly bossHudText: Phaser.GameObjects.Text;
  readonly hintText: Phaser.GameObjects.Text;
}

interface TutorialBannerElements {
  readonly container: Phaser.GameObjects.Container;
  readonly background: Phaser.GameObjects.Graphics;
  readonly text: Phaser.GameObjects.Text;
}

interface OverlayElements {
  readonly container: Phaser.GameObjects.Container;
  readonly hitArea: Phaser.GameObjects.Rectangle;
  readonly panel: Phaser.GameObjects.Graphics;
  readonly title: Phaser.GameObjects.Text;
  readonly body: Phaser.GameObjects.Text;
  readonly prompt: Phaser.GameObjects.Text;
}

function formatHookStatus(hook: HookState): { readonly label: string; readonly color: string } {
  switch (hook.kind) {
    case 'stowed':
      return { label: i18n.t('hook.shortStowed'), color: '#94a3b8' };
    case 'flying':
      return { label: i18n.t('hook.shortFlying'), color: '#e2e8f0' };
    case 'retracting':
      return { label: i18n.t('hook.shortRetract'), color: '#d4a853' };
    case 'damaged':
      return {
        label: i18n.t('hook.shortRepair', { seconds: (hook.remainingMs / 1000).toFixed(1) }),
        color: '#f87171',
      };
    case 'anchored':
      if (hook.reeling) {
        return { label: i18n.t('hook.shortReeling'), color: '#22d3ee' };
      }
      return hook.taut
        ? { label: i18n.t('hook.shortTaut'), color: '#fef08a' }
        : { label: i18n.t('hook.shortAnchored'), color: '#4ade80' };
    default: {
      const _exhaustive: never = hook;
      return _exhaustive;
    }
  }
}

function formatBoundaryReason(boundary: DeathBoundary): string {
  switch (boundary) {
    case 'left':
      return i18n.t('overlay.boundaryLeft');
    case 'right':
      return i18n.t('overlay.boundaryRight');
    case 'top':
      return i18n.t('overlay.boundaryTop');
    case 'bottom':
      return i18n.t('overlay.boundaryBottom');
    default: {
      const _exhaustive: never = boundary;
      return _exhaustive;
    }
  }
}

function formatDeathReasonKey(reason: DeathReason): string {
  switch (reason.kind) {
    case 'signalLost':
      return `signalLost:${reason.boundary}`;
    case 'hullDestroyed':
      return 'hullDestroyed';
    default: {
      const _exhaustive: never = reason;
      return _exhaustive;
    }
  }
}

function formatCannonGaugeLabel(
  robot: RobotSnapshot,
): { readonly line1: string; readonly line2: string; readonly color: string } {
  const { cannonCharge, cannonCooldownMs } = robot;
  if (cannonCharge.tier === 'overload') {
    return {
      line1: i18n.t('hud.cannonOverloadLabel'),
      line2: i18n.t('hud.cannonMaxShort'),
      color: '#7cb4ff',
    };
  }
  if (cannonCharge.canOverload && cannonCharge.overloadRatio > 0) {
    const pct = Math.round(cannonCharge.overloadRatio * 100);
    return {
      line1: i18n.t('hud.cannonOverloadLabel'),
      line2: i18n.t('hud.cannonOverloadingShort', { pct }),
      color: '#22d3ee',
    };
  }
  if (cannonCharge.tier === 'charged') {
    return {
      line1: i18n.t('hud.cannonLabel'),
      line2: i18n.t('hud.cannonChargedShort'),
      color: '#fef08a',
    };
  }
  if (cannonCharge.tier === 'charging') {
    const pct = Math.round(cannonCharge.normalRatio * 100);
    return {
      line1: i18n.t('hud.cannonLabel'),
      line2: i18n.t('hud.cannonChargingShort', { pct }),
      color: '#fbbf24',
    };
  }
  if (cannonCooldownMs > 0) {
    return {
      line1: i18n.t('hud.cannonLabel'),
      line2: i18n.t('hud.cannonReloadShort'),
      color: '#fbbf24',
    };
  }
  if (cannonCharge.canOverload) {
    return {
      line1: i18n.t('hud.cannonOverloadLabel'),
      line2: i18n.t('hud.cannonOverloadArmed'),
      color: '#67e8f9',
    };
  }
  return {
    line1: i18n.t('hud.cannonLabel'),
    line2: i18n.t('hud.cannonReadyShort'),
    color: '#4ade80',
  };
}

function fitTextWidth(textObj: Phaser.GameObjects.Text, maxWidth: number): void {
  const naturalWidth = textObj.width;
  const nextScaleX = naturalWidth > maxWidth ? maxWidth / naturalWidth : 1;
  if (Math.abs(textObj.scaleX - nextScaleX) > 0.001) {
    textObj.setScale(nextScaleX, 1);
  }
}

function cannonShakeForTier(tier: CannonChargeTier): number {
  switch (tier) {
    case 'none':
      return 3.2;
    case 'charging':
      return 4.5;
    case 'charged':
      return 6.2;
    case 'overload':
      return 9.5;
    default: {
      const _exhaustive: never = tier;
      return _exhaustive;
    }
  }
}

function syncText(textObj: Phaser.GameObjects.Text, nextText: string, nextColor?: string): void {
  if (textObj.text !== nextText) {
    textObj.setText(nextText);
  }
  if (nextColor !== undefined && textObj.style.color !== nextColor) {
    textObj.setColor(nextColor);
  }
}

function formatElapsedTime(elapsedMs: number): string {
  return `${(elapsedMs / 1000).toFixed(2)}s`;
}

export class PlayScene extends Phaser.Scene {
  private world!: GameWorld;
  private worldRenderer!: WorldRenderer;
  private audio!: GameAudio;
  private devPanel!: DevPanel;
  private touchControls!: TouchControls;
  private hud!: HudElements;
  private overlay!: OverlayElements;
  private tutorialBanner!: TutorialBannerElements;
  private unsubscribeI18n: (() => void) | null = null;

  private initialStageIndex = 0;
  private isTutorial = false;
  private tutorialProgress: TutorialProgress = createEmptyTutorialProgress();
  private screenShakeEnabled = true;
  private accumulatorMs = 0;
  private shakeIntensity = 0;
  private pointerScreen: Vec2 = {
    x: VIEWPORT_WIDTH * 0.62,
    y: VIEWPORT_HEIGHT * 0.5,
  };
  private pendingLeftHook = false;
  private pendingRightHook = false;
  private pendingCannonTap = false;
  private pendingBrake = false;
  private leftHookHeld = false;
  private rightHookHeld = false;
  private cannonHeld = false;
  private shieldHeld = false;
  private walkLeftHeld = false;
  private walkRightHeld = false;
  private lastOverlaySignature = '';
  private lastTutorialBannerText = '';

  private readonly handleWindowBlur = (): void => {
    this.clearHeldInputs();
  };

  private readonly handleOrientationPrompt = (active: boolean): void => {
    if (!active) {
      return;
    }
    this.touchControls.releaseAllHolds();
    this.clearHeldInputs();
    this.pendingLeftHook = false;
    this.pendingRightHook = false;
    const phaseKind = this.world.getSnapshot().phase.kind;
    if (phaseKind === 'playing' || phaseKind === 'bossFight') {
      this.world.togglePause();
    }
  };

  constructor() {
    super({ key: 'PlayScene' });
  }

  init(data?: PlaySceneInitData): void {
    this.isTutorial = Boolean(data?.tutorial);
    if (this.isTutorial) {
      this.initialStageIndex = 0;
      return;
    }
    const requested = data?.stageIndex;
    if (typeof requested === 'number' && Number.isInteger(requested) && requested >= 0) {
      this.initialStageIndex = Phaser.Math.Clamp(requested, 0, Math.max(0, STAGES.length - 1));
    } else {
      this.initialStageIndex = 0;
    }
  }

  create(): void {
    this.input.mouse?.disableContextMenu();

    const options = loadOptions();
    this.screenShakeEnabled = options.screenShake;

    this.world = this.isTutorial
      ? new GameWorld([TUTORIAL_STAGE], 0)
      : new GameWorld(STAGES, this.initialStageIndex);
    this.worldRenderer = new WorldRenderer(this);
    this.audio = new GameAudio();
    this.audio.setMuted(options.muted);
    this.accumulatorMs = 0;
    this.shakeIntensity = 0;
    this.pendingLeftHook = false;
    this.pendingRightHook = false;
    this.tutorialProgress = createEmptyTutorialProgress();
    this.clearHeldInputs();
    this.lastOverlaySignature = '';
    this.lastTutorialBannerText = '';

    if (!this.isTutorial) {
      saveRunProgress({
        stageIndex: this.initialStageIndex,
        score: 0,
        updatedAt: Date.now(),
      });
    }

    this.devPanel = new DevPanel({
      initialParams: this.world.getDevParams(),
      initialMuted: this.audio.isMuted(),
      onChange: (patch) => {
        this.world.setDevParams(patch);
      },
      onReset: () => {
        this.world.setDevParams(DEFAULT_DEV_PARAMS);
      },
      onToggleMute: () => {
        this.toggleMute();
      },
    });

    this.touchControls = new TouchControls({
      mode: options.touchControls,
      onLeftHookDown: () => this.triggerLeftHookDown(),
      onLeftHookUp: () => this.triggerLeftHookUp(),
      onRightHookDown: () => this.triggerRightHookDown(),
      onRightHookUp: () => this.triggerRightHookUp(),
      onShieldChange: (held) => this.setShieldHeld(held),
      onCannonDown: () => this.triggerCannonDown(),
      onCannonUp: () => this.triggerCannonUp(),
      onBrake: () => this.triggerBrake(),
      onWalkLeftChange: (held) => {
        if (held) {
          this.audio.unlock();
        }
        this.walkLeftHeld = held;
      },
      onWalkRightChange: (held) => {
        if (held) {
          this.audio.unlock();
        }
        this.walkRightHeld = held;
      },
      onPauseToggle: () => this.togglePause(),
      onPhaseAction: () => this.handlePhaseAction(),
      onRestart: () => {
        this.audio.unlock();
        this.resetStage();
      },
      onTitle: () => this.returnToTitle(),
      onMuteToggle: () => this.toggleMute(),
      onVisibilityChange: () => {
        this.lastOverlaySignature = '';
      },
    });

    this.createHud();
    this.createTutorialBanner();
    this.createOverlay();
    this.bindInput();

    this.unsubscribeI18n = i18n.onChange(() => {
      this.refreshLocalizedTexts();
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('blur', this.handleWindowBlur);
    }
    this.game.events.on('orientation-prompt', this.handleOrientationPrompt);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off('orientation-prompt', this.handleOrientationPrompt);
      if (typeof window !== 'undefined') {
        window.removeEventListener('blur', this.handleWindowBlur);
      }
      if (this.unsubscribeI18n) {
        this.unsubscribeI18n();
        this.unsubscribeI18n = null;
      }
      this.touchControls.destroy();
      this.devPanel.destroy();
      this.worldRenderer.destroy();
      this.audio.destroy();
      this.world.destroy();
    });

    const initial = this.world.getSnapshot();
    this.cameras.main.setScroll(initial.cameraX, initial.cameraY);
    const aimWorld = this.getAimWorldPoint(initial.cameraX, initial.cameraY);
    this.worldRenderer.render(initial, aimWorld, 0);
    this.updateHud(initial, 0);
    this.updateTutorialBanner(initial);
    this.updateOverlay(initial);
    this.touchControls.sync(initial, this.audio.isMuted());
    this.devPanel.sync(initial.devParams, {
      asteroidCount: initial.asteroids.length,
      enemyCount: initial.enemies.length,
      effectiveScrollSpeed: initial.effectiveScrollSpeed,
      effectiveProjectileSpeed: PROJECTILE_SPEED * initial.devParams.projectileSpeedScale,
    });
  }

  override update(time: number, delta: number): void {
    const clampedDelta = Math.min(Math.max(delta, 0), MAX_ACCUMULATOR_MS);
    this.accumulatorMs += clampedDelta;

    let snapshot = this.world.getSnapshot();
    let aimWorld = this.getAimWorldPoint(snapshot.cameraX, snapshot.cameraY);

    while (this.accumulatorMs >= FIXED_DT_MS) {
      this.accumulatorMs -= FIXED_DT_MS;

      const inputFrame: InputFrame = {
        aimWorld,
        toggleLeftHook: this.pendingLeftHook,
        toggleRightHook: this.pendingRightHook,
        holdLeftHook: this.leftHookHeld,
        holdRightHook: this.rightHookHeld,
        fireCannon: !this.cannonHeld && this.pendingCannonTap,
        holdCannon: this.cannonHeld,
        holdShield: this.shieldHeld,
        brake: this.pendingBrake,
        walkAxis: computeWalkAxis(this.walkLeftHeld, this.walkRightHeld),
      };
      this.pendingLeftHook = false;
      this.pendingRightHook = false;
      this.pendingCannonTap = false;
      this.pendingBrake = false;

      const events = this.world.step(inputFrame, FIXED_DT_MS);
      this.handleWorldEvents(events);
      snapshot = this.world.getSnapshot();
      if (snapshot.phase.kind === 'propelling' && snapshot.phase.thrustRatio > 0.05) {
        this.worldRenderer.emitPropulsionExhaust(snapshot.robot, snapshot.phase.thrustRatio);
        this.shakeIntensity = Math.max(this.shakeIntensity, 1.8 * snapshot.phase.thrustRatio);
      } else if (snapshot.phase.kind === 'dying') {
        this.worldRenderer.emitHullExplosionParticles(
          snapshot.phase.position,
          snapshot.phase.elapsedMs,
          snapshot.phase.durationMs,
        );
        const remaining = Math.max(
          0,
          1 - snapshot.phase.elapsedMs / Math.max(1, snapshot.phase.durationMs),
        );
        this.shakeIntensity = Math.max(this.shakeIntensity, 4.5 * remaining);
      } else if (snapshot.phase.kind === 'bossDying') {
        this.worldRenderer.emitBossDyingParticles(
          snapshot.phase.position,
          snapshot.phase.radius,
          snapshot.phase.elapsedMs,
        );
        if (snapshot.phase.elapsedMs < BOSS_DEATH_CLIMAX_MS) {
          this.shakeIntensity = Math.max(this.shakeIntensity, 5.5);
        }
      }
      if (snapshot.phase.kind !== 'paused' && snapshot.phase.kind !== 'bossIntro') {
        this.worldRenderer.updateParticles(FIXED_DT_SEC);
      }
      aimWorld = this.getAimWorldPoint(snapshot.cameraX, snapshot.cameraY);
    }

    this.shakeIntensity = Math.max(0, this.shakeIntensity - clampedDelta * 0.025);
    const activeShake = this.screenShakeEnabled ? this.shakeIntensity : 0;
    const shakeX = activeShake > 0.1 ? (Math.random() * 2 - 1) * activeShake : 0;
    const shakeY = activeShake > 0.1 ? (Math.random() * 2 - 1) * activeShake : 0;
    this.cameras.main.setScroll(snapshot.cameraX + shakeX, snapshot.cameraY + shakeY);

    const cannonMorph = this.worldRenderer.render(snapshot, aimWorld, time);
    if (cannonMorph.deployStarted) {
      this.audio.playCannonMorphDeploy();
    }
    if (cannonMorph.lockCompleted) {
      this.audio.playCannonMorphLock();
    }
    if (cannonMorph.retractStarted) {
      this.audio.playCannonMorphRetract();
    }
    this.audio.syncCannonChargeSound(
      snapshot.robot.cannonCharge,
      snapshot.phase.kind === 'playing' || snapshot.phase.kind === 'bossFight',
    );
    this.updateHud(snapshot, time);
    this.updateTutorialBanner(snapshot);
    this.updateOverlay(snapshot);
    this.touchControls.sync(snapshot, this.audio.isMuted());
    this.devPanel.sync(snapshot.devParams, {
      asteroidCount: snapshot.asteroids.length,
      enemyCount: snapshot.enemies.length,
      effectiveScrollSpeed: snapshot.effectiveScrollSpeed,
      effectiveProjectileSpeed: PROJECTILE_SPEED * snapshot.devParams.projectileSpeedScale,
    });
  }

  private getAimWorldPoint(cameraX: number, cameraY: number): Vec2 {
    this.cameras.main.setScroll(cameraX, cameraY);
    const worldPt = this.cameras.main.getWorldPoint(this.pointerScreen.x, this.pointerScreen.y);
    return { x: worldPt.x, y: worldPt.y };
  }

  private handleWorldEvents(events: readonly WorldEvent[]): void {
    if (events.length === 0) {
      return;
    }
    this.worldRenderer.consumeEvents(events);
    this.audio.playEvents(events);

    for (const event of events) {
      if (event.kind === 'cannonFired') {
        const shake = cannonShakeForTier(event.chargeTier);
        this.shakeIntensity = Math.min(12, Math.max(this.shakeIntensity, shake));
      } else if (event.kind === 'asteroidShattered') {
        this.shakeIntensity = Math.min(10, Math.max(this.shakeIntensity, 6.5));
      } else if (event.kind === 'enemyDestroyed') {
        this.shakeIntensity = Math.min(11, Math.max(this.shakeIntensity, 7.0));
      } else if (event.kind === 'robotDamaged') {
        this.shakeIntensity = Math.min(11, Math.max(this.shakeIntensity, 7.5));
      } else if (event.kind === 'hookSevered') {
        this.shakeIntensity = Math.min(10, Math.max(this.shakeIntensity, 5.5));
      } else if (event.kind === 'asteroidDisturbed') {
        this.shakeIntensity = Math.min(10, Math.max(this.shakeIntensity, 5.0));
      } else if (event.kind === 'robotDied') {
        this.clearHeldInputs();
        this.pendingLeftHook = false;
        this.pendingRightHook = false;
        this.shakeIntensity = Math.min(13, Math.max(this.shakeIntensity, 11));
      } else if (event.kind === 'shieldBlocked') {
        this.shakeIntensity = Math.min(10, Math.max(this.shakeIntensity, 2.5));
      } else if (event.kind === 'shieldBroken') {
        this.shakeIntensity = Math.min(10, Math.max(this.shakeIntensity, 4.8));
      } else if (event.kind === 'bossEncountered') {
        this.shakeIntensity = Math.min(12, Math.max(this.shakeIntensity, 6.5));
        this.clearHeldInputs();
        this.pendingLeftHook = false;
        this.pendingRightHook = false;
      } else if (event.kind === 'bossHit') {
        this.shakeIntensity = Math.min(11, Math.max(this.shakeIntensity, 5.2));
      } else if (event.kind === 'bossDestroyed') {
        this.clearHeldInputs();
        this.pendingLeftHook = false;
        this.pendingRightHook = false;
        this.shakeIntensity = Math.min(13, Math.max(this.shakeIntensity, 9));
      } else if (event.kind === 'bossFinalDetonation') {
        this.shakeIntensity = Math.min(14, Math.max(this.shakeIntensity, 13));
      } else if (event.kind === 'propulsionStarted') {
        this.shakeIntensity = Math.min(12, Math.max(this.shakeIntensity, 3.5));
        this.clearHeldInputs();
        this.pendingLeftHook = false;
        this.pendingRightHook = false;
      } else if (event.kind === 'propulsionIgnited') {
        this.shakeIntensity = Math.min(12, Math.max(this.shakeIntensity, 9.5));
      } else if (event.kind === 'overloadExplosion') {
        this.shakeIntensity = Math.min(14, Math.max(this.shakeIntensity, 11.5));
      } else if (event.kind === 'robotBraked') {
        this.shakeIntensity = Math.min(10, Math.max(this.shakeIntensity, 3.0));
      }

      if (this.isTutorial) {
        if (event.kind === 'hookAnchored') {
          this.tutorialProgress.hookAnchored = true;
        } else if (event.kind === 'walkModeEntered') {
          this.tutorialProgress.walkedOnAsteroid = true;
        } else if (event.kind === 'robotBraked') {
          this.tutorialProgress.braked = true;
        } else if (event.kind === 'cannonFired') {
          this.tutorialProgress.cannonFired = true;
        } else if (event.kind === 'stageCleared') {
          this.tutorialProgress.reachedExit = true;
        }
      }
    }
  }

  private clearHeldInputs(): void {
    this.leftHookHeld = false;
    this.rightHookHeld = false;
    this.cannonHeld = false;
    this.shieldHeld = false;
    this.pendingCannonTap = false;
    this.pendingBrake = false;
    this.walkLeftHeld = false;
    this.walkRightHeld = false;
  }

  private resetStage(stageIndex?: number): void {
    this.world.reset(stageIndex);
    this.worldRenderer.clearParticles();
    this.accumulatorMs = 0;
    this.shakeIntensity = 0;
    this.pendingLeftHook = false;
    this.pendingRightHook = false;
    if (this.isTutorial) {
      this.tutorialProgress = createEmptyTutorialProgress();
      this.lastTutorialBannerText = '';
    }
    this.clearHeldInputs();
    this.lastOverlaySignature = '';
    if (!this.isTutorial && stageIndex !== undefined) {
      const snap = this.world.getSnapshot();
      saveRunProgress({
        stageIndex: snap.stageIndex,
        score: snap.score,
        updatedAt: Date.now(),
      });
    }
  }

  private advanceOrRetryOnConfirm(allowFireWhenActive: boolean): void {
    const snap = this.world.getSnapshot();
    const phase = snap.phase;
    if (phase.kind === 'bossIntro') {
      this.world.confirmBossIntro();
      this.lastOverlaySignature = '';
      return;
    }
    if (phase.kind === 'cleared') {
      if (this.isTutorial) {
        this.scene.start('PlayScene', { stageIndex: 0 });
        return;
      }
      const isFinal = snap.stageIndex + 1 >= snap.stageCount;
      if (isFinal) {
        clearSaveRun();
        this.resetStage(0);
      } else {
        const nextStage = snap.stageIndex + 1;
        this.resetStage(nextStage);
        saveRunProgress({
          stageIndex: nextStage,
          score: snap.score,
          updatedAt: Date.now(),
        });
      }
      return;
    }
    if (phase.kind === 'dead') {
      this.resetStage();
      return;
    }
    if (allowFireWhenActive) {
      this.pendingCannonTap = true;
    }
  }

  private isControlBlockedPhase(phaseKind: WorldSnapshot['phase']['kind']): boolean {
    return (
      phaseKind === 'paused' ||
      phaseKind === 'propelling' ||
      phaseKind === 'bossIntro' ||
      phaseKind === 'dying' ||
      phaseKind === 'bossDying'
    );
  }

  private triggerLeftHookDown(): void {
    const phaseKind = this.world.getSnapshot().phase.kind;
    if (this.isControlBlockedPhase(phaseKind)) {
      return;
    }
    this.audio.unlock();
    this.pendingLeftHook = true;
    this.leftHookHeld = true;
  }

  private triggerLeftHookUp(): void {
    this.leftHookHeld = false;
  }

  private triggerRightHookDown(): void {
    const phaseKind = this.world.getSnapshot().phase.kind;
    if (this.isControlBlockedPhase(phaseKind)) {
      return;
    }
    this.audio.unlock();
    this.pendingRightHook = true;
    this.rightHookHeld = true;
  }

  private triggerRightHookUp(): void {
    this.rightHookHeld = false;
  }

  private setShieldHeld(held: boolean): void {
    if (!held) {
      this.shieldHeld = false;
      return;
    }
    const phaseKind = this.world.getSnapshot().phase.kind;
    if (this.isControlBlockedPhase(phaseKind)) {
      return;
    }
    this.audio.unlock();
    this.shieldHeld = true;
  }

  private triggerCannonDown(): void {
    this.audio.unlock();
    const phaseKind = this.world.getSnapshot().phase.kind;
    if (
      phaseKind === 'paused' ||
      phaseKind === 'propelling' ||
      phaseKind === 'dying' ||
      phaseKind === 'bossDying'
    ) {
      return;
    }
    if (phaseKind === 'cleared' || phaseKind === 'dead' || phaseKind === 'bossIntro') {
      this.advanceOrRetryOnConfirm(false);
      return;
    }
    this.cannonHeld = true;
    this.pendingCannonTap = true;
  }

  private triggerCannonUp(): void {
    this.cannonHeld = false;
  }

  private triggerBrake(): void {
    const phaseKind = this.world.getSnapshot().phase.kind;
    if (this.isControlBlockedPhase(phaseKind)) {
      return;
    }
    this.audio.unlock();
    this.pendingBrake = true;
  }

  private togglePause(): void {
    const paused = this.world.togglePause();
    if (paused) {
      this.clearHeldInputs();
      this.pendingLeftHook = false;
      this.pendingRightHook = false;
    }
  }

  private handlePhaseAction(): void {
    this.audio.unlock();
    const phaseKind = this.world.getSnapshot().phase.kind;
    if (phaseKind === 'paused') {
      this.togglePause();
      return;
    }
    if (phaseKind === 'bossIntro' || phaseKind === 'dead' || phaseKind === 'cleared') {
      this.advanceOrRetryOnConfirm(false);
    }
  }

  private returnToTitle(): void {
    this.scene.start('TitleScene');
  }

  private toggleMute(): void {
    this.audio.unlock();
    const muted = this.audio.toggleMute();
    this.devPanel.syncMute(muted);
    saveOptions({
      muted,
      screenShake: this.screenShakeEnabled,
    });
  }

  private refreshLocalizedTexts(): void {
    this.lastOverlaySignature = '';
    this.lastTutorialBannerText = '';
    const current = this.world.getSnapshot();
    this.updateHud(current, this.time.now);
    this.updateTutorialBanner(current);
    this.updateOverlay(current);
  }

  private bindInput(): void {
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (pointer: Phaser.Input.Pointer) => {
      this.pointerScreen = { x: pointer.x, y: pointer.y };
    });

    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      this.audio.unlock();
      this.pointerScreen = { x: pointer.x, y: pointer.y };
      const isTouchAim = pointer.wasTouch && this.touchControls.isVisible();
      if (isTouchAim) {
        return;
      }
      if (pointer.button === 0) {
        this.triggerLeftHookDown();
      } else if (pointer.button === 2) {
        this.triggerRightHookDown();
      }
    });

    const handlePointerUp = (pointer: Phaser.Input.Pointer): void => {
      if (pointer.wasTouch && this.touchControls.isVisible()) {
        return;
      }
      if (pointer.button === 0) {
        this.triggerLeftHookUp();
      } else if (pointer.button === 2) {
        this.triggerRightHookUp();
      }
    };
    this.input.on(Phaser.Input.Events.POINTER_UP, handlePointerUp);
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, handlePointerUp);

    const keyboard = this.input.keyboard;
    if (!keyboard) {
      return;
    }

    const kd = Phaser.Input.Keyboard.Events.KEY_DOWN;
    const ku = Phaser.Input.Keyboard.Events.KEY_UP;

    keyboard.on(`${kd}Q`, (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      this.triggerLeftHookDown();
    });

    keyboard.on(`${ku}Q`, () => {
      this.triggerLeftHookUp();
    });

    keyboard.on(`${kd}E`, (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      this.triggerRightHookDown();
    });

    keyboard.on(`${ku}E`, () => {
      this.triggerRightHookUp();
    });

    keyboard.on(`${kd}SPACE`, (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      this.triggerCannonDown();
    });

    keyboard.on(`${ku}SPACE`, () => {
      this.triggerCannonUp();
    });

    keyboard.on(`${kd}W`, (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      this.setShieldHeld(true);
    });

    keyboard.on(`${ku}W`, () => {
      this.setShieldHeld(false);
    });

    keyboard.on(`${kd}S`, (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      this.triggerBrake();
    });

    const handleWalkLeftDown = (): void => {
      this.walkLeftHeld = true;
    };
    const handleWalkLeftUp = (): void => {
      this.walkLeftHeld = false;
    };
    const handleWalkRightDown = (): void => {
      this.walkRightHeld = true;
    };
    const handleWalkRightUp = (): void => {
      this.walkRightHeld = false;
    };

    keyboard.on(`${kd}A`, handleWalkLeftDown);
    keyboard.on(`${ku}A`, handleWalkLeftUp);
    keyboard.on(`${kd}LEFT`, handleWalkLeftDown);
    keyboard.on(`${ku}LEFT`, handleWalkLeftUp);
    keyboard.on(`${kd}D`, handleWalkRightDown);
    keyboard.on(`${ku}D`, handleWalkRightUp);
    keyboard.on(`${kd}RIGHT`, handleWalkRightDown);
    keyboard.on(`${ku}RIGHT`, handleWalkRightUp);

    const handlePauseToggle = (event: KeyboardEvent): void => {
      if (event.repeat) {
        return;
      }
      this.togglePause();
    };

    keyboard.on(`${kd}P`, handlePauseToggle);
    keyboard.on(`${kd}ESC`, handlePauseToggle);

    keyboard.on(`${kd}BACKTICK`, (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      this.devPanel.toggle();
    });

    keyboard.on(`${kd}F2`, (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      this.devPanel.toggle();
    });

    keyboard.on(`${kd}ENTER`, (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      this.audio.unlock();
      this.advanceOrRetryOnConfirm(false);
    });

    keyboard.on(`${kd}R`, (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      this.audio.unlock();
      this.resetStage();
    });

    keyboard.on(`${kd}M`, (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      this.toggleMute();
    });

    keyboard.on(`${kd}T`, (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      const phaseKind = this.world.getSnapshot().phase.kind;
      if (
        phaseKind === 'ready' ||
        phaseKind === 'paused' ||
        phaseKind === 'dead' ||
        phaseKind === 'cleared'
      ) {
        this.returnToTitle();
      }
    });

    keyboard.on(`${kd}ONE`, (event: KeyboardEvent) => {
      if (event.repeat || this.isTutorial) {
        return;
      }
      this.audio.unlock();
      this.resetStage(0);
    });

    keyboard.on(`${kd}TWO`, (event: KeyboardEvent) => {
      if (event.repeat || this.isTutorial) {
        return;
      }
      this.audio.unlock();
      this.resetStage(1);
    });

    keyboard.on(`${kd}THREE`, (event: KeyboardEvent) => {
      if (event.repeat || this.isTutorial) {
        return;
      }
      this.audio.unlock();
      this.resetStage(2);
    });
  }

  private createHud(): void {
    const topBar = this.add.graphics().setScrollFactor(0).setDepth(30);

    const baseStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: FONT_FAMILY,
      fontSize: '12px',
      color: '#e5dfd3',
      resolution: TEXT_RESOLUTION,
    };

    const stageCenterX = STAGE_PLAQUE_X + STAGE_PLAQUE_WIDTH / 2;
    const stageHeaderText = this.add
      .text(stageCenterX, 17, '', {
        ...baseStyle,
        fontSize: '9px',
        fontStyle: 'bold',
        color: '#c2a162',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const stageNameText = this.add
      .text(stageCenterX, 34, '', {
        ...baseStyle,
        fontSize: '11.5px',
        fontStyle: 'bold',
        color: '#e5dfd3',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const gaugeLabelStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      ...baseStyle,
      fontSize: '10px',
      fontStyle: 'bold',
      lineSpacing: 2,
    };

    const sectText = this.add
      .text(SECT_GAUGE_X + GAUGE_LABEL_OFFSET_X, GAUGE_CENTER_Y, '', {
        ...gaugeLabelStyle,
        color: '#c2a162',
      })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const hpText = this.add
      .text(HULL_GAUGE_X + GAUGE_LABEL_OFFSET_X, GAUGE_CENTER_Y, '', {
        ...gaugeLabelStyle,
        color: '#99d6c8',
      })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const shieldText = this.add
      .text(SHLD_GAUGE_X + GAUGE_LABEL_OFFSET_X, GAUGE_CENTER_Y, '', {
        ...gaugeLabelStyle,
        color: '#4cb8d8',
      })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const scoreHeaderText = this.add
      .text(SCORE_ODOMETER_X + SCORE_ODOMETER_WIDTH / 2, 14.5, '', {
        ...baseStyle,
        fontSize: '8.5px',
        fontStyle: 'bold',
        color: '#c2a162',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const scoreWindowX = SCORE_ODOMETER_X + SCORE_WINDOW_INSET_X;
    const scoreDigitY = GAUGE_CENTER_Y - SCORE_ODOMETER_HEIGHT / 2 + 12 + (SCORE_ODOMETER_HEIGHT - 16) / 2;
    const scoreDigits: Phaser.GameObjects.Text[] = [];
    for (let i = 0; i < SCORE_DIGIT_COUNT; i++) {
      const digitX = scoreWindowX + SCORE_SLOT_WIDTH * (i + 0.5);
      const digit = this.add
        .text(digitX, scoreDigitY, '0', {
          ...baseStyle,
          fontSize: '15px',
          fontStyle: 'bold',
          color: '#f6e2b3',
        })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(31);
      scoreDigits.push(digit);
    }

    const leftHookText = this.add
      .text(LEFT_HOOK_GAUGE_X + GAUGE_LABEL_OFFSET_X, GAUGE_CENTER_Y, '', {
        ...gaugeLabelStyle,
        color: '#4cb8d8',
      })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const rightHookText = this.add
      .text(RIGHT_HOOK_GAUGE_X + GAUGE_LABEL_OFFSET_X, GAUGE_CENTER_Y, '', {
        ...gaugeLabelStyle,
        color: '#e59532',
      })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const cannonText = this.add
      .text(CANNON_GAUGE_X + GAUGE_LABEL_OFFSET_X, GAUGE_CENTER_Y, '', {
        ...gaugeLabelStyle,
        color: '#4ade80',
      })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const brakeParkGlyphText = this.add
      .text(BRAKE_GAUGE_X + 0.5, GAUGE_CENTER_Y, 'P', {
        ...baseStyle,
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#4ade80',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const brakeLabelText = this.add
      .text(BRAKE_GAUGE_X + GAUGE_LABEL_OFFSET_X, GAUGE_CENTER_Y, '', {
        ...gaugeLabelStyle,
        color: '#4ade80',
      })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const bossHudText = this.add
      .text(VIEWPORT_WIDTH / 2, 70, '', {
        ...baseStyle,
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#f6cf88',
      })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(31)
      .setVisible(false);

    const hintText = this.add
      .text(
        VIEWPORT_WIDTH / 2,
        VIEWPORT_HEIGHT - 16,
        this.touchControls.isVisible() ? i18n.t('hud.touchHint') : i18n.t('hud.desktopHint'),
        {
          fontFamily: FONT_FAMILY,
          fontSize: '12px',
          color: '#c9bfb0',
          backgroundColor: '#141210cc',
          padding: { x: 10, y: 4 },
          resolution: TEXT_RESOLUTION,
        },
      )
      .setOrigin(0.5, 1)
      .setScrollFactor(0)
      .setDepth(31);

    this.hud = {
      topBar,
      stageHeaderText,
      stageNameText,
      sectText,
      hpText,
      shieldText,
      scoreHeaderText,
      scoreDigits,
      leftHookText,
      rightHookText,
      cannonText,
      brakeParkGlyphText,
      brakeLabelText,
      bossHudText,
      hintText,
    };
  }

  private createTutorialBanner(): void {
    const background = this.add.graphics();
    const text = this.add
      .text(0, 0, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#f6cf88',
        align: 'center',
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const container = this.add
      .container(VIEWPORT_WIDTH / 2, TOP_HUD_HEIGHT + 24, [background, text])
      .setScrollFactor(0)
      .setDepth(32)
      .setVisible(false);

    this.tutorialBanner = { container, background, text };
  }

  private updateTutorialBanner(snapshot: WorldSnapshot): void {
    if (!this.isTutorial || snapshot.phase.kind === 'cleared') {
      this.tutorialBanner.container.setVisible(false);
      return;
    }

    let bannerText: string;
    if (!this.tutorialProgress.hookAnchored) {
      bannerText = i18n.t('tutorial.bannerFormat', {
        step: 1,
        total: 5,
        instruction: i18n.t('tutorial.step1'),
      });
    } else if (!this.tutorialProgress.walkedOnAsteroid) {
      bannerText = i18n.t('tutorial.bannerFormat', {
        step: 2,
        total: 5,
        instruction: i18n.t('tutorial.step2'),
      });
    } else if (!this.tutorialProgress.braked) {
      bannerText = i18n.t('tutorial.bannerFormat', {
        step: 3,
        total: 5,
        instruction: i18n.t('tutorial.step3'),
      });
    } else if (!this.tutorialProgress.cannonFired) {
      bannerText = i18n.t('tutorial.bannerFormat', {
        step: 4,
        total: 5,
        instruction: i18n.t('tutorial.step4'),
      });
    } else if (!this.tutorialProgress.reachedExit) {
      bannerText = i18n.t('tutorial.bannerFormat', {
        step: 5,
        total: 5,
        instruction: i18n.t('tutorial.step5'),
      });
    } else {
      bannerText = i18n.t('tutorial.completeBanner');
    }

    this.tutorialBanner.container.setVisible(true);
    if (bannerText !== this.lastTutorialBannerText) {
      this.lastTutorialBannerText = bannerText;
      this.tutorialBanner.text.setText(bannerText);
      const padX = 18;
      const padY = 8;
      const boxW = Math.max(360, Math.ceil(this.tutorialBanner.text.width + padX * 2));
      const boxH = Math.ceil(this.tutorialBanner.text.height + padY * 2);
      const bg = this.tutorialBanner.background;
      bg.clear();
      bg.fillStyle(0x161412, 0.92);
      bg.fillRoundedRect(-boxW / 2, -boxH / 2, boxW, boxH, 6);
      bg.lineStyle(1.5, 0xc2a162, 0.9);
      bg.strokeRoundedRect(-boxW / 2, -boxH / 2, boxW, boxH, 6);
    }
  }

  private updateHud(snapshot: WorldSnapshot, timeMs = 0): void {
    const g = this.hud.topBar;
    g.clear();

    g.fillStyle(0x161412, 0.94);
    g.fillRect(0, 0, VIEWPORT_WIDTH, TOP_HUD_HEIGHT);
    g.lineStyle(1.5, 0x8f7244, 0.92);
    g.lineBetween(0, TOP_HUD_HEIGHT, VIEWPORT_WIDTH, TOP_HUD_HEIGHT);

    drawStagePlaque(g, STAGE_PLAQUE_X, GAUGE_CENTER_Y, STAGE_PLAQUE_WIDTH, STAGE_PLAQUE_HEIGHT);

    const finishSpan = Math.max(1, snapshot.finishLineX);
    const sectRatio = Phaser.Math.Clamp(snapshot.robot.position.x / finishSpan, 0, 1);
    drawAnalogGauge(g, SECT_GAUGE_X, GAUGE_CENTER_Y, GAUGE_RADIUS, sectRatio, {
      activeArcColor: 0x68b5a6,
      needleColor: 0xa7e3d4,
    });

    const hpRatio =
      snapshot.robot.maxHp > 0
        ? Phaser.Math.Clamp(snapshot.robot.hp / snapshot.robot.maxHp, 0, 1)
        : 0;
    const hpColorCss = hpRatio <= 0.3 ? '#f87171' : hpRatio <= 0.6 ? '#e59532' : '#99d6c8';
    const hpNeedleColor = hpRatio <= 0.3 ? 0xf87171 : hpRatio <= 0.6 ? 0xf6cf88 : 0x99d6c8;
    drawAnalogGauge(g, HULL_GAUGE_X, GAUGE_CENTER_Y, GAUGE_RADIUS, hpRatio, {
      activeArcColor: 0x68b5a6,
      dangerZoneEnd: 0.3,
      warningZoneEnd: 0.6,
      needleColor: hpNeedleColor,
    });

    const shield = snapshot.robot.shield;
    const shieldRatio = Phaser.Math.Clamp(shield.ratio, 0, 1);
    const shieldColorHex =
      shield.status === 'depleted' ? 0x5c554a : shield.active ? 0x7dd3fc : 0x4cb8d8;
    const shieldColorCss =
      shield.status === 'depleted' ? '#8f8575' : shield.active ? '#7dd3fc' : '#4cb8d8';
    drawAnalogGauge(g, SHLD_GAUGE_X, GAUGE_CENTER_Y, GAUGE_RADIUS, shieldRatio, {
      activeArcColor: shieldColorHex,
      needleColor: shield.active ? 0xe0f7fa : 0x7dd3fc,
      ...(shield.active ? { bezelGlowColor: 0x4cb8d8 } : {}),
    });

    drawScoreOdometer(g, SCORE_ODOMETER_X, GAUGE_CENTER_Y, SCORE_ODOMETER_WIDTH, SCORE_ODOMETER_HEIGHT);

    const leftHook = snapshot.robot.hooks.left;
    const leftRetractRatio =
      leftHook.kind === 'retracting'
        ? leftHook.totalMs > 0
          ? Phaser.Math.Clamp(1 - leftHook.remainingMs / leftHook.totalMs, 0, 1)
          : 1
        : 0;
    const rightHook = snapshot.robot.hooks.right;
    const rightRetractRatio =
      rightHook.kind === 'retracting'
        ? rightHook.totalMs > 0
          ? Phaser.Math.Clamp(1 - rightHook.remainingMs / rightHook.totalMs, 0, 1)
          : 1
        : 0;

    drawHookInstrument(
      g,
      LEFT_HOOK_GAUGE_X,
      GAUGE_CENTER_Y,
      GAUGE_RADIUS,
      leftHook,
      0x4cb8d8,
      'left',
      timeMs,
      leftRetractRatio,
    );
    drawHookInstrument(
      g,
      RIGHT_HOOK_GAUGE_X,
      GAUGE_CENTER_Y,
      GAUGE_RADIUS,
      rightHook,
      0xe59532,
      'right',
      timeMs,
      rightRetractRatio,
    );

    drawCannonInstrument(g, CANNON_GAUGE_X, GAUGE_CENTER_Y, GAUGE_RADIUS, snapshot.robot, timeMs);

    const brake = snapshot.robot.brake;
    const isWalking = snapshot.robot.walking.kind === 'walking';
    drawBrakeParkInstrument(g, BRAKE_GAUGE_X, GAUGE_CENTER_Y, GAUGE_RADIUS, brake, isWalking);

    // Boss HP bar at top-center during bossFight
    if (snapshot.boss !== null && snapshot.phase.kind === 'bossFight') {
      const boss = snapshot.boss;
      const bossRatio = boss.maxHp > 0 ? Phaser.Math.Clamp(boss.hp / boss.maxHp, 0, 1) : 0;
      const bossPct = Math.ceil(bossRatio * 100);
      const panelW = 390;
      const panelH = 38;
      const panelX = (VIEWPORT_WIDTH - panelW) / 2;
      const panelY = 64;
      const barW = panelW - 24;
      const barH = 10;
      const barX = panelX + 12;
      const barY = panelY + 22;

      g.fillStyle(0x161412, 0.92);
      g.fillRoundedRect(panelX, panelY, panelW, panelH, 6);
      g.lineStyle(1.6, boss.phaseNumber === 2 ? 0xd9483b : 0x8f7244, 0.95);
      g.strokeRoundedRect(panelX, panelY, panelW, panelH, 6);

      g.fillStyle(0x28241f, 1);
      g.fillRoundedRect(barX, barY, barW, barH, 3);
      if (bossRatio > 0) {
        g.fillStyle(boss.phaseNumber === 2 ? 0xd9483b : 0xe59532, 0.95);
        g.fillRoundedRect(barX, barY, Math.max(4, barW * bossRatio), barH, 3);
      }
      g.lineStyle(1, 0x6e5633, 0.9);
      g.strokeRoundedRect(barX, barY, barW, barH, 3);

      this.hud.bossHudText.setVisible(true);
      syncText(
        this.hud.bossHudText,
        i18n.t('hud.bossHud', {
          designation: boss.designation,
          callsign: boss.callsign,
          pct: bossPct,
        }),
        boss.phaseNumber === 2 ? '#fca5a5' : '#f6cf88',
      );
    } else {
      this.hud.bossHudText.setVisible(false);
    }

    const stageId = this.isTutorial
      ? TUTORIAL_STAGE.id
      : (STAGES[snapshot.stageIndex]?.id ?? '');
    const localizedStageName = i18n.tStageName(stageId, snapshot.stageName);
    syncText(
      this.hud.stageHeaderText,
      i18n.t('hud.stagePlaqueHeader', {
        current: snapshot.stageIndex + 1,
        total: snapshot.stageCount,
      }),
      '#c2a162',
    );
    syncText(this.hud.stageNameText, localizedStageName.toUpperCase(), '#e5dfd3');
    fitTextWidth(this.hud.stageNameText, STAGE_PLAQUE_WIDTH - 18);

    syncText(
      this.hud.sectText,
      `${i18n.t('hud.sectLabel')}\n${Math.round(sectRatio * 100)}%`,
      '#c2a162',
    );
    fitTextWidth(this.hud.sectText, 46);

    syncText(
      this.hud.hpText,
      `${i18n.t('hud.hullLabel')}\n${i18n.t('hud.hullHp', { hp: Math.ceil(snapshot.robot.hp) })}`,
      hpColorCss,
    );
    fitTextWidth(this.hud.hpText, 52);

    syncText(
      this.hud.shieldText,
      `${i18n.t('hud.shldLabel')}\n${i18n.t('hud.shldKey')}`,
      shieldColorCss,
    );
    fitTextWidth(this.hud.shieldText, 58);

    syncText(this.hud.scoreHeaderText, i18n.t('hud.scoreLabel'), '#c2a162');
    const scoreValue = Math.min(999999, Math.max(0, Math.floor(snapshot.score)));
    const paddedScore = String(scoreValue).padStart(SCORE_DIGIT_COUNT, '0');
    const firstNonZeroIndex = scoreValue === 0 ? SCORE_DIGIT_COUNT - 1 : paddedScore.search(/[1-9]/);
    for (let i = 0; i < SCORE_DIGIT_COUNT; i++) {
      const digitText = this.hud.scoreDigits[i];
      if (!digitText) {
        continue;
      }
      const ch = paddedScore[i] ?? '0';
      const isLeadingZero = i < firstNonZeroIndex;
      syncText(digitText, ch, isLeadingZero ? '#7c6b4f' : '#f6e2b3');
    }

    const leftStatus = formatHookStatus(snapshot.robot.hooks.left);
    syncText(
      this.hud.leftHookText,
      `${i18n.t('hud.leftHookShort')}\n${leftStatus.label}`,
      snapshot.robot.hooks.left.kind === 'stowed' ? '#4cb8d8' : leftStatus.color,
    );
    fitTextWidth(this.hud.leftHookText, 70);

    const rightStatus = formatHookStatus(snapshot.robot.hooks.right);
    syncText(
      this.hud.rightHookText,
      `${i18n.t('hud.rightHookShort')}\n${rightStatus.label}`,
      snapshot.robot.hooks.right.kind === 'stowed' ? '#e59532' : rightStatus.color,
    );
    fitTextWidth(this.hud.rightHookText, 72);

    const cannonLabel = formatCannonGaugeLabel(snapshot.robot);
    syncText(
      this.hud.cannonText,
      `${cannonLabel.line1}\n${cannonLabel.line2}`,
      cannonLabel.color,
    );
    fitTextWidth(this.hud.cannonText, 92);

    const brakeColorCss = isWalking ? '#67e8f9' : brake.ready ? '#4ade80' : '#fbbf24';
    syncText(
      this.hud.brakeParkGlyphText,
      'P',
      isWalking ? '#67e8f9' : brake.ready ? '#4ade80' : '#d97706',
    );
    if (isWalking) {
      syncText(
        this.hud.brakeLabelText,
        `${i18n.t('hud.brakeParkLabel')}\n${i18n.t('hud.walkMode')}`,
        brakeColorCss,
      );
    } else if (brake.ready) {
      syncText(
        this.hud.brakeLabelText,
        `${i18n.t('hud.brakeLabel')}\n${i18n.t('hud.brakeReadyShort')}`,
        brakeColorCss,
      );
    } else {
      syncText(
        this.hud.brakeLabelText,
        `${i18n.t('hud.brakeLabel')}\n${(brake.cooldownMs / 1000).toFixed(1)}s`,
        brakeColorCss,
      );
    }
    fitTextWidth(this.hud.brakeLabelText, 90);

    const isTouchVisible = this.touchControls.isVisible();
    syncText(
      this.hud.hintText,
      isTouchVisible ? i18n.t('hud.touchHint') : i18n.t('hud.desktopHint'),
    );
    const isActivePhase =
      snapshot.phase.kind === 'playing' ||
      snapshot.phase.kind === 'propelling' ||
      snapshot.phase.kind === 'bossFight' ||
      snapshot.phase.kind === 'dying' ||
      snapshot.phase.kind === 'bossDying';
    this.hud.hintText.setVisible(!isTouchVisible);
    this.hud.hintText.setAlpha(isActivePhase ? 0.35 : 0.88);
  }

  private createOverlay(): void {
    const hitArea = this.add
      .rectangle(0, 0, 740, 220, 0x000000, 0.001)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });

    hitArea.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
      const phaseKind = this.world.getSnapshot().phase.kind;
      if (
        phaseKind === 'paused' ||
        phaseKind === 'bossIntro' ||
        phaseKind === 'dead' ||
        phaseKind === 'cleared'
      ) {
        this.handlePhaseAction();
      }
    });

    const panel = this.add.graphics();
    const title = this.add
      .text(0, -66, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '32px',
        fontStyle: 'bold',
        color: '#e5dfd3',
        align: 'center',
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const body = this.add
      .text(0, 2, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '15px',
        color: '#c9bfb0',
        align: 'center',
        lineSpacing: 6,
        wordWrap: { width: 700 },
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const prompt = this.add
      .text(0, 72, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#c2a162',
        align: 'center',
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const container = this.add
      .container(VIEWPORT_WIDTH / 2, VIEWPORT_HEIGHT / 2, [hitArea, panel, title, body, prompt])
      .setScrollFactor(0)
      .setDepth(40);

    this.overlay = { container, hitArea, panel, title, body, prompt };
  }

  private updateOverlay(snapshot: WorldSnapshot): void {
    const phase = snapshot.phase;
    const isTouch = this.touchControls.isVisible();
    const signature =
      phase.kind === 'dead'
        ? `dead:${this.isTutorial}:${formatDeathReasonKey(phase.reason)}:${snapshot.boss !== null}:${Math.round(snapshot.elapsedMs)}:${snapshot.score}:${isTouch}`
        : phase.kind === 'cleared'
          ? `cleared:${this.isTutorial}:${snapshot.stageIndex}:${Math.round(snapshot.elapsedMs)}:${snapshot.score}:${isTouch}`
          : `${phase.kind}:${this.isTutorial}:${snapshot.stageIndex}:${isTouch}`;

    if (signature === this.lastOverlaySignature) {
      return;
    }
    this.lastOverlaySignature = signature;

    if (
      phase.kind === 'playing' ||
      phase.kind === 'propelling' ||
      phase.kind === 'bossFight' ||
      phase.kind === 'dying' ||
      phase.kind === 'bossDying'
    ) {
      this.overlay.container.setVisible(false);
      return;
    }

    this.overlay.container.setVisible(true);

    let borderColor = 0x8f7244;
    let titleColor = '#e5dfd3';
    let promptColor = '#c2a162';
    const stageId = this.isTutorial
      ? TUTORIAL_STAGE.id
      : (STAGES[snapshot.stageIndex]?.id ?? '');
    const localizedStageName = i18n.tStageName(stageId, snapshot.stageName);

    switch (phase.kind) {
      case 'ready': {
        this.overlay.title.setText(i18n.t('overlay.readyTitle'));
        this.overlay.body.setText(
          i18n.t('overlay.readyBody', {
            current: snapshot.stageIndex + 1,
            total: snapshot.stageCount,
            name: localizedStageName,
          }),
        );
        this.overlay.prompt.setText(
          isTouch ? i18n.t('overlay.readyPromptTouch') : i18n.t('overlay.readyPrompt'),
        );
        break;
      }
      case 'paused': {
        borderColor = 0x8f7244;
        titleColor = '#e5dfd3';
        promptColor = '#c2a162';
        this.overlay.title.setText(i18n.t('overlay.pausedTitle'));
        this.overlay.body.setText(i18n.t('overlay.pausedBody'));
        this.overlay.prompt.setText(
          isTouch ? i18n.t('overlay.pausedPromptTouch') : i18n.t('overlay.pausedPrompt'),
        );
        break;
      }
      case 'bossIntro': {
        borderColor = 0xd4943a;
        titleColor = '#f6cf88';
        promptColor = '#e59532';
        const bossStory = i18n.getStoryContent().bossRig04;
        this.overlay.title.setText(`${phase.designation} "${phase.callsign}"`);
        this.overlay.body.setText(
          `${bossStory.title.toUpperCase()}\n\n${bossStory.lines.join('\n')}`,
        );
        this.overlay.prompt.setText(
          isTouch ? i18n.t('overlay.bossIntroPromptTouch') : i18n.t('overlay.bossIntroPrompt'),
        );
        break;
      }
      case 'dead': {
        borderColor = 0xd9483b;
        titleColor = '#fca5a5';
        promptColor = '#e59532';
        const timeText = formatElapsedTime(snapshot.elapsedMs);
        if (phase.reason.kind === 'hullDestroyed') {
          this.overlay.title.setText(i18n.t('overlay.deadHullTitle'));
          this.overlay.body.setText(
            i18n.t('overlay.deadHullBody', {
              time: timeText,
              score: snapshot.score,
            }),
          );
        } else {
          this.overlay.title.setText(i18n.t('overlay.deadSignalTitle'));
          this.overlay.body.setText(
            i18n.t('overlay.deadSignalBody', {
              reason: formatBoundaryReason(phase.reason.boundary),
              time: timeText,
              score: snapshot.score,
            }),
          );
        }
        const retryPrompt =
          snapshot.boss !== null
            ? isTouch
              ? i18n.t('overlay.retryBossPromptTouch')
              : i18n.t('overlay.retryBossPrompt')
            : isTouch
              ? i18n.t('overlay.retryPromptTouch')
              : i18n.t('overlay.retryPrompt');
        this.overlay.prompt.setText(retryPrompt);
        break;
      }
      case 'cleared': {
        borderColor = 0x68b5a6;
        titleColor = '#a7e3d4';
        promptColor = '#68b5a6';
        const b = snapshot.scoreBreakdown;
        if (this.isTutorial) {
          this.overlay.title.setText(i18n.t('tutorial.clearedTitle'));
          this.overlay.body.setText(
            i18n.t('tutorial.clearedBody', {
              time: formatElapsedTime(b.elapsedMs),
            }),
          );
          this.overlay.prompt.setText(
            isTouch ? i18n.t('tutorial.clearedPromptTouch') : i18n.t('tutorial.clearedPrompt'),
          );
          break;
        }
        const isFinal = snapshot.stageIndex + 1 >= snapshot.stageCount;
        const totalAsteroids = b.breakablesDestroyed + b.heavyBreakablesDestroyed;
        const epilogue = i18n.getStoryContent().epilogue;
        const epiloguePrefix = isFinal ? `${epilogue.lines.join('\n')}\n\n` : '';
        this.overlay.title.setText(isFinal ? epilogue.title : i18n.t('overlay.clearedTitle'));
        this.overlay.body.setText(
          `${epiloguePrefix}` +
            `${i18n.t('overlay.clearedSummary', {
              name: localizedStageName,
              time: formatElapsedTime(b.elapsedMs),
              timeBonus: b.timeBonus,
            })}\n` +
            `${i18n.t('overlay.clearedAsteroids', {
              asteroids: totalAsteroids,
              asteroidPoints: b.asteroidPoints,
              enemies: b.enemiesDestroyed,
              enemyPoints: b.enemyPoints,
            })}\n` +
            `${i18n.t('overlay.clearedOverloadKills', {
              kills: b.overloadKills,
              bonus: b.overloadBonusPoints,
            })}\n` +
            `${i18n.t('overlay.clearedFinalScore', { score: b.totalScore })}`,
        );
        const clearedPrompt = isFinal
          ? isTouch
            ? i18n.t('overlay.clearedLoopPromptTouch')
            : i18n.t('overlay.clearedLoopPrompt')
          : isTouch
            ? i18n.t('overlay.clearedNextPromptTouch')
            : i18n.t('overlay.clearedNextPrompt');
        this.overlay.prompt.setText(clearedPrompt);
        break;
      }
      default: {
        const _exhaustive: never = phase;
        void _exhaustive;
      }
    }

    this.overlay.title.setColor(titleColor);
    this.overlay.prompt.setColor(promptColor);

    const titleH = this.overlay.title.height;
    const bodyH = this.overlay.body.height;
    const promptH = this.overlay.prompt.height;
    const padY = 30;
    const titleGap = 18;
    const promptGap = 24;
    const contentH = titleH + titleGap + bodyH + promptGap + promptH;
    const isFinalCleared =
      phase.kind === 'cleared' && snapshot.stageIndex + 1 >= snapshot.stageCount;
    const cardW = phase.kind === 'bossIntro' || isFinalCleared ? 780 : 740;
    const cardH = Math.max(220, Math.ceil(contentH + padY * 2));
    const topY = -cardH / 2 + padY;
    this.overlay.title.setY(topY + titleH / 2);
    this.overlay.body.setY(topY + titleH + titleGap + bodyH / 2);
    this.overlay.prompt.setY(topY + titleH + titleGap + bodyH + promptGap + promptH / 2);

    this.overlay.hitArea.setSize(cardW, cardH);
    const hitRect = this.overlay.hitArea.input?.hitArea;
    if (hitRect instanceof Phaser.Geom.Rectangle) {
      hitRect.setSize(cardW, cardH);
    }

    const panel = this.overlay.panel;
    panel.clear();
    panel.fillStyle(0x161412, 0.94);
    panel.fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 10);
    panel.lineStyle(2, borderColor, 0.92);
    panel.strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 10);
  }
}
