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
import { STAGES } from '../../game/stages';
import {
  clearSaveRun,
  loadOptions,
  saveOptions,
  saveRunProgress,
} from '../../game/storage';
import type {
  CannonChargeTier,
  DeathBoundary,
  DeathReason,
  HookState,
  InputFrame,
  RobotSnapshot,
  Vec2,
  WorldEvent,
  WorldSnapshot,
} from '../../game/types';
import { GameWorld } from '../../game/world';
import { DevPanel } from '../../ui/devPanel';
import { GameAudio } from '../audio';
import { WorldRenderer } from '../renderer';

const FONT_FAMILY = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
const TEXT_RESOLUTION =
  typeof window !== 'undefined' ? Math.min(Math.max(window.devicePixelRatio || 1, 2), 3) : 2;

const TOP_HUD_HEIGHT = 56;
const GAUGE_CENTER_Y = 28;
const GAUGE_RADIUS = 19;

const SECT_GAUGE_X = 264;
const HULL_GAUGE_X = 362;
const SHLD_GAUGE_X = 468;

interface AnalogGaugeOptions {
  readonly activeArcColor: number;
  readonly dangerZoneEnd?: number;
  readonly warningZoneEnd?: number;
  readonly needleColor?: number;
  readonly bezelGlowColor?: number;
  readonly ticks?: number;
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
  const startAngle = Phaser.Math.DegToRad(-200);
  const sweep = Phaser.Math.DegToRad(220);
  const endAngle = startAngle + sweep;
  const arcRadius = radius - 5;

  // Optional active glow halo around bezel (e.g., active shield)
  if (options.bezelGlowColor !== undefined) {
    g.lineStyle(3.5, options.bezelGlowColor, 0.36);
    g.strokeCircle(cx, cy, radius + 2.2);
  }

  // Dark recessed dial face
  g.fillStyle(0x0e0d0b, 1);
  g.fillCircle(cx, cy, radius);

  // Inner shadow ring
  g.lineStyle(1.6, 0x1b1815, 0.95);
  g.strokeCircle(cx, cy, radius - 2.4);

  // Full background track arc
  g.lineStyle(2.4, 0x2a251f, 0.9);
  g.beginPath();
  g.arc(cx, cy, arcRadius, startAngle, endAngle, false);
  g.strokePath();

  // Colored zone arcs (danger/warning/normal) or ratio-filled active arc
  if (options.dangerZoneEnd !== undefined) {
    const dangerEnd = startAngle + sweep * Phaser.Math.Clamp(options.dangerZoneEnd, 0, 1);
    const warnEnd =
      options.warningZoneEnd !== undefined
        ? startAngle + sweep * Phaser.Math.Clamp(options.warningZoneEnd, options.dangerZoneEnd, 1)
        : dangerEnd;

    g.lineStyle(2.6, 0xd9483b, 0.85);
    g.beginPath();
    g.arc(cx, cy, arcRadius, startAngle, dangerEnd, false);
    g.strokePath();

    if (warnEnd > dangerEnd) {
      g.lineStyle(2.6, 0xe59532, 0.85);
      g.beginPath();
      g.arc(cx, cy, arcRadius, dangerEnd, warnEnd, false);
      g.strokePath();
    }

    if (warnEnd < endAngle) {
      g.lineStyle(2.6, options.activeArcColor, 0.85);
      g.beginPath();
      g.arc(cx, cy, arcRadius, warnEnd, endAngle, false);
      g.strokePath();
    }
  } else if (clamped > 0.005) {
    g.lineStyle(2.8, options.activeArcColor, 0.92);
    g.beginPath();
    g.arc(cx, cy, arcRadius, startAngle, startAngle + sweep * clamped, false);
    g.strokePath();
  }

  // Graduated tick marks around the 220° arc
  const tickCount = options.ticks ?? 9;
  for (let i = 0; i < tickCount; i++) {
    const t = tickCount > 1 ? i / (tickCount - 1) : 0;
    const angle = startAngle + sweep * t;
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

  // Riveted tarnished brass bezel
  g.lineStyle(2.4, options.bezelGlowColor ?? 0x8f7244, 0.96);
  g.strokeCircle(cx, cy, radius);
  g.lineStyle(1, options.bezelGlowColor ?? 0xc2a162, 0.85);
  g.strokeCircle(cx, cy, radius - 0.8);

  // Four corner bezel rivets
  for (let r = 0; r < 4; r++) {
    const a = Phaser.Math.DegToRad(45 + r * 90);
    g.fillStyle(0xc2a162, 0.85);
    g.fillCircle(cx + Math.cos(a) * (radius + 0.2), cy + Math.sin(a) * (radius + 0.2), 1.1);
  }

  // Sweeping bright indicator needle
  const needleAngle = startAngle + sweep * clamped;
  const needleLen = radius - 4.2;
  const tailLen = 3.2;
  g.lineStyle(1.8, options.needleColor ?? 0xf6cf88, 0.98);
  g.lineBetween(
    cx - Math.cos(needleAngle) * tailLen,
    cy - Math.sin(needleAngle) * tailLen,
    cx + Math.cos(needleAngle) * needleLen,
    cy + Math.sin(needleAngle) * needleLen,
  );

  // Brass center pivot cap
  g.fillStyle(0xc2a162, 1);
  g.fillCircle(cx, cy, 3);
  g.fillStyle(0x161412, 1);
  g.fillCircle(cx, cy, 1.1);
}

interface PlaySceneInitData {
  readonly stageIndex?: number;
}

interface HudElements {
  readonly topBar: Phaser.GameObjects.Graphics;
  readonly stageText: Phaser.GameObjects.Text;
  readonly sectText: Phaser.GameObjects.Text;
  readonly hpText: Phaser.GameObjects.Text;
  readonly shieldText: Phaser.GameObjects.Text;
  readonly scoreText: Phaser.GameObjects.Text;
  readonly leftHookText: Phaser.GameObjects.Text;
  readonly rightHookText: Phaser.GameObjects.Text;
  readonly cannonText: Phaser.GameObjects.Text;
  readonly muteText: Phaser.GameObjects.Text;
  readonly bossHudText: Phaser.GameObjects.Text;
  readonly hintText: Phaser.GameObjects.Text;
}

interface OverlayElements {
  readonly container: Phaser.GameObjects.Container;
  readonly panel: Phaser.GameObjects.Graphics;
  readonly title: Phaser.GameObjects.Text;
  readonly body: Phaser.GameObjects.Text;
  readonly prompt: Phaser.GameObjects.Text;
}

function formatHookStatus(hook: HookState): { readonly label: string; readonly color: string } {
  switch (hook.kind) {
    case 'stowed':
      return { label: 'STOWED', color: '#94a3b8' };
    case 'flying':
      return { label: 'FLYING', color: '#e2e8f0' };
    case 'retracting':
      return { label: 'RETRACT', color: '#94a3b8' };
    case 'damaged':
      return { label: `REPAIR ${(hook.remainingMs / 1000).toFixed(1)}s`, color: '#f87171' };
    case 'anchored':
      if (hook.reeling) {
        return { label: 'REELING', color: '#22d3ee' };
      }
      return hook.taut
        ? { label: 'TAUT', color: '#fef08a' }
        : { label: 'ANCHORED', color: '#4ade80' };
    default: {
      const _exhaustive: never = hook;
      return _exhaustive;
    }
  }
}

function formatBoundaryReason(boundary: DeathBoundary): string {
  switch (boundary) {
    case 'left':
      return 'Consumed by the left hazard wall';
    case 'right':
      return 'Drifted past the far-right sector boundary';
    case 'top':
      return 'Lost above the upper drift boundary';
    case 'bottom':
      return 'Lost below the lower drift boundary';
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

function formatCannonStatus(
  robot: RobotSnapshot,
): { readonly label: string; readonly color: string } {
  const { cannonCharge, cannonCooldownMs } = robot;
  if (cannonCharge.tier === 'overload') {
    return { label: 'CANNON OVERLOAD!', color: '#f472b6' };
  }
  if (cannonCharge.canOverload && cannonCharge.overloadRatio > 0) {
    return { label: 'OVERLOADING...', color: '#22d3ee' };
  }
  if (cannonCharge.tier === 'charged') {
    return { label: 'CANNON CHARGED', color: '#fef08a' };
  }
  if (cannonCharge.tier === 'charging') {
    const pct = Math.round(cannonCharge.normalRatio * 100);
    return { label: `CHARGING ${pct}%`, color: '#fbbf24' };
  }
  if (cannonCooldownMs > 0) {
    return { label: 'CANNON RELOAD', color: '#fbbf24' };
  }
  return { label: 'CANNON READY', color: '#4ade80' };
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
  private hud!: HudElements;
  private overlay!: OverlayElements;

  private initialStageIndex = 0;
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
  private leftHookHeld = false;
  private rightHookHeld = false;
  private cannonHeld = false;
  private shieldHeld = false;
  private lastOverlaySignature = '';

  private readonly handleWindowBlur = (): void => {
    this.clearHeldInputs();
  };

  constructor() {
    super({ key: 'PlayScene' });
  }

  init(data?: PlaySceneInitData): void {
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

    this.world = new GameWorld(STAGES, this.initialStageIndex);
    this.worldRenderer = new WorldRenderer(this);
    this.audio = new GameAudio();
    this.audio.setMuted(options.muted);
    this.accumulatorMs = 0;
    this.shakeIntensity = 0;
    this.pendingLeftHook = false;
    this.pendingRightHook = false;
    this.clearHeldInputs();
    this.lastOverlaySignature = '';

    saveRunProgress({
      stageIndex: this.initialStageIndex,
      score: 0,
      updatedAt: Date.now(),
    });

    this.devPanel = new DevPanel({
      initialParams: this.world.getDevParams(),
      onChange: (patch) => {
        this.world.setDevParams(patch);
      },
      onReset: () => {
        this.world.setDevParams(DEFAULT_DEV_PARAMS);
      },
    });

    this.createHud();
    this.createOverlay();
    this.bindInput();

    if (typeof window !== 'undefined') {
      window.addEventListener('blur', this.handleWindowBlur);
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('blur', this.handleWindowBlur);
      }
      this.devPanel.destroy();
      this.worldRenderer.destroy();
      this.audio.destroy();
      this.world.destroy();
    });

    const initial = this.world.getSnapshot();
    this.cameras.main.setScroll(initial.cameraX, initial.cameraY);
    const aimWorld = this.getAimWorldPoint(initial.cameraX, initial.cameraY);
    this.worldRenderer.render(initial, aimWorld, 0);
    this.updateHud(initial);
    this.updateOverlay(initial);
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
      };
      this.pendingLeftHook = false;
      this.pendingRightHook = false;
      this.pendingCannonTap = false;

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

    this.worldRenderer.render(snapshot, aimWorld, time);
    this.updateHud(snapshot);
    this.updateOverlay(snapshot);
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
      }
    }
  }

  private clearHeldInputs(): void {
    this.leftHookHeld = false;
    this.rightHookHeld = false;
    this.cannonHeld = false;
    this.shieldHeld = false;
    this.pendingCannonTap = false;
  }

  private resetStage(stageIndex?: number): void {
    this.world.reset(stageIndex);
    this.worldRenderer.clearParticles();
    this.accumulatorMs = 0;
    this.shakeIntensity = 0;
    this.pendingLeftHook = false;
    this.pendingRightHook = false;
    this.clearHeldInputs();
    this.lastOverlaySignature = '';
    if (stageIndex !== undefined) {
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

  private bindInput(): void {
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (pointer: Phaser.Input.Pointer) => {
      this.pointerScreen = { x: pointer.x, y: pointer.y };
    });

    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      this.audio.unlock();
      this.pointerScreen = { x: pointer.x, y: pointer.y };
      const phaseKind = this.world.getSnapshot().phase.kind;
      if (
        phaseKind === 'paused' ||
        phaseKind === 'propelling' ||
        phaseKind === 'bossIntro' ||
        phaseKind === 'dying' ||
        phaseKind === 'bossDying'
      ) {
        return;
      }
      if (pointer.button === 0) {
        this.pendingLeftHook = true;
        this.leftHookHeld = true;
      } else if (pointer.button === 2) {
        this.pendingRightHook = true;
        this.rightHookHeld = true;
      }
    });

    const handlePointerUp = (pointer: Phaser.Input.Pointer): void => {
      if (pointer.button === 0) {
        this.leftHookHeld = false;
      } else if (pointer.button === 2) {
        this.rightHookHeld = false;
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
      const phaseKind = this.world.getSnapshot().phase.kind;
      if (
        event.repeat ||
        phaseKind === 'paused' ||
        phaseKind === 'propelling' ||
        phaseKind === 'bossIntro' ||
        phaseKind === 'dying' ||
        phaseKind === 'bossDying'
      ) {
        return;
      }
      this.audio.unlock();
      this.pendingLeftHook = true;
      this.leftHookHeld = true;
    });

    keyboard.on(`${ku}Q`, () => {
      this.leftHookHeld = false;
    });

    keyboard.on(`${kd}E`, (event: KeyboardEvent) => {
      const phaseKind = this.world.getSnapshot().phase.kind;
      if (
        event.repeat ||
        phaseKind === 'paused' ||
        phaseKind === 'propelling' ||
        phaseKind === 'bossIntro' ||
        phaseKind === 'dying' ||
        phaseKind === 'bossDying'
      ) {
        return;
      }
      this.audio.unlock();
      this.pendingRightHook = true;
      this.rightHookHeld = true;
    });

    keyboard.on(`${ku}E`, () => {
      this.rightHookHeld = false;
    });

    keyboard.on(`${kd}SPACE`, (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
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
    });

    keyboard.on(`${ku}SPACE`, () => {
      this.cannonHeld = false;
    });

    keyboard.on(`${kd}W`, (event: KeyboardEvent) => {
      const phaseKind = this.world.getSnapshot().phase.kind;
      if (
        event.repeat ||
        phaseKind === 'paused' ||
        phaseKind === 'propelling' ||
        phaseKind === 'bossIntro' ||
        phaseKind === 'dying' ||
        phaseKind === 'bossDying'
      ) {
        return;
      }
      this.audio.unlock();
      this.shieldHeld = true;
    });

    keyboard.on(`${ku}W`, () => {
      this.shieldHeld = false;
    });

    const handlePauseToggle = (event: KeyboardEvent): void => {
      if (event.repeat) {
        return;
      }
      const paused = this.world.togglePause();
      if (paused) {
        this.clearHeldInputs();
        this.pendingLeftHook = false;
        this.pendingRightHook = false;
      }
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
      this.audio.unlock();
      const muted = this.audio.toggleMute();
      saveOptions({
        muted,
        screenShake: this.screenShakeEnabled,
      });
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
        this.scene.start('TitleScene');
      }
    });

    keyboard.on(`${kd}ONE`, (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      this.audio.unlock();
      this.resetStage(0);
    });

    keyboard.on(`${kd}TWO`, (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      this.audio.unlock();
      this.resetStage(1);
    });

    keyboard.on(`${kd}THREE`, (event: KeyboardEvent) => {
      if (event.repeat) {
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

    const stageText = this.add
      .text(14, GAUGE_CENTER_Y, '', {
        ...baseStyle,
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#e5dfd3',
      })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const gaugeLabelStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      ...baseStyle,
      fontSize: '10.5px',
      fontStyle: 'bold',
      lineSpacing: 2,
    };

    const sectText = this.add
      .text(SECT_GAUGE_X + GAUGE_RADIUS + 7, GAUGE_CENTER_Y, '', {
        ...gaugeLabelStyle,
        color: '#c2a162',
      })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const hpText = this.add
      .text(HULL_GAUGE_X + GAUGE_RADIUS + 7, GAUGE_CENTER_Y, '', {
        ...gaugeLabelStyle,
        color: '#99d6c8',
      })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const shieldText = this.add
      .text(SHLD_GAUGE_X + GAUGE_RADIUS + 7, GAUGE_CENTER_Y, '', {
        ...gaugeLabelStyle,
        color: '#4cb8d8',
      })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const scoreText = this.add
      .text(574, GAUGE_CENTER_Y, '', {
        ...baseStyle,
        fontStyle: 'bold',
        color: '#d4a853',
      })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const leftHookText = this.add
      .text(688, GAUGE_CENTER_Y, '', {
        ...baseStyle,
        color: '#4cb8d8',
      })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const rightHookText = this.add
      .text(852, GAUGE_CENTER_Y, '', {
        ...baseStyle,
        color: '#e59532',
      })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const cannonText = this.add
      .text(1018, GAUGE_CENTER_Y, '', {
        ...baseStyle,
        fontStyle: 'bold',
      })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(31);

    const muteText = this.add
      .text(VIEWPORT_WIDTH - 14, GAUGE_CENTER_Y, '', {
        ...baseStyle,
        color: '#aba193',
      })
      .setOrigin(1, 0.5)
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
        'MOUSE Aim | LMB/Q & RMB/E Hooks (Hold Reel) | SPACE Cannon (Hold Charge) | W Shield | P/ESC Pause | R Restart | T Title | 1-3 Stage | M Mute | `/F2 Dev',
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
      stageText,
      sectText,
      hpText,
      shieldText,
      scoreText,
      leftHookText,
      rightHookText,
      cannonText,
      muteText,
      bossHudText,
      hintText,
    };
  }

  private updateHud(snapshot: WorldSnapshot): void {
    const g = this.hud.topBar;
    g.clear();

    g.fillStyle(0x161412, 0.94);
    g.fillRect(0, 0, VIEWPORT_WIDTH, TOP_HUD_HEIGHT);
    g.lineStyle(1.5, 0x8f7244, 0.92);
    g.lineBetween(0, TOP_HUD_HEIGHT, VIEWPORT_WIDTH, TOP_HUD_HEIGHT);

    // 1. SECT gauge (Sector Progress)
    const finishSpan = Math.max(1, snapshot.finishLineX);
    const sectRatio = Phaser.Math.Clamp(snapshot.robot.position.x / finishSpan, 0, 1);
    drawAnalogGauge(g, SECT_GAUGE_X, GAUGE_CENTER_Y, GAUGE_RADIUS, sectRatio, {
      activeArcColor: 0x68b5a6,
      needleColor: 0xa7e3d4,
    });

    // 2. HULL gauge (Hull Integrity)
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

    // 3. SHLD gauge (Shield Capacitor)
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
        `${boss.designation} "${boss.callsign}" · HULL ${bossPct}%`,
        boss.phaseNumber === 2 ? '#fca5a5' : '#f6cf88',
      );
    } else {
      this.hud.bossHudText.setVisible(false);
    }

    syncText(
      this.hud.stageText,
      `STAGE ${snapshot.stageIndex + 1}/${snapshot.stageCount} · ${snapshot.stageName.toUpperCase()}`,
    );

    syncText(this.hud.sectText, `SECT\n${Math.round(sectRatio * 100)}%`, '#c2a162');
    syncText(this.hud.hpText, `HULL\nHP ${Math.ceil(snapshot.robot.hp)}`, hpColorCss);
    syncText(this.hud.shieldText, 'SHLD\nSHD [W]', shieldColorCss);
    syncText(this.hud.scoreText, `SCORE ${snapshot.score}`);

    const leftStatus = formatHookStatus(snapshot.robot.hooks.left);
    syncText(
      this.hud.leftHookText,
      `L [Q/LMB] ${leftStatus.label}`,
      snapshot.robot.hooks.left.kind === 'stowed' ? '#4cb8d8' : leftStatus.color,
    );

    const rightStatus = formatHookStatus(snapshot.robot.hooks.right);
    syncText(
      this.hud.rightHookText,
      `R [E/RMB] ${rightStatus.label}`,
      snapshot.robot.hooks.right.kind === 'stowed' ? '#e59532' : rightStatus.color,
    );

    const cannonStatus = formatCannonStatus(snapshot.robot);
    syncText(this.hud.cannonText, cannonStatus.label, cannonStatus.color);

    syncText(
      this.hud.muteText,
      this.audio.isMuted() ? 'SFX OFF [M]' : 'SFX ON [M]',
      this.audio.isMuted() ? '#f87171' : '#aba193',
    );

    this.hud.hintText.setAlpha(
      snapshot.phase.kind === 'playing' ||
        snapshot.phase.kind === 'propelling' ||
        snapshot.phase.kind === 'bossFight' ||
        snapshot.phase.kind === 'dying' ||
        snapshot.phase.kind === 'bossDying'
        ? 0.35
        : 0.88,
    );
  }

  private createOverlay(): void {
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
      .container(VIEWPORT_WIDTH / 2, VIEWPORT_HEIGHT / 2, [panel, title, body, prompt])
      .setScrollFactor(0)
      .setDepth(40);

    this.overlay = { container, panel, title, body, prompt };
  }

  private updateOverlay(snapshot: WorldSnapshot): void {
    const phase = snapshot.phase;
    const signature =
      phase.kind === 'dead'
        ? `dead:${formatDeathReasonKey(phase.reason)}:${snapshot.boss !== null}:${Math.round(snapshot.elapsedMs)}:${snapshot.score}`
        : phase.kind === 'cleared'
          ? `cleared:${snapshot.stageIndex}:${Math.round(snapshot.elapsedMs)}:${snapshot.score}`
          : `${phase.kind}:${snapshot.stageIndex}`;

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

    switch (phase.kind) {
      case 'ready': {
        this.overlay.title.setText('RIG-09 "PENDULUM"');
        this.overlay.body.setText(
          `Stage ${snapshot.stageIndex + 1}/${snapshot.stageCount} · ${snapshot.stageName}\n` +
            'Q/LMB & E/RMB toggle hooks (hold to reel) · W Shield\n' +
            'SPACE fires cannon (hold to charge · dual-hook overload)',
        );
        this.overlay.prompt.setText('Fire cannon or launch either hook to begin · [T] Title');
        break;
      }
      case 'paused': {
        borderColor = 0x8f7244;
        titleColor = '#e5dfd3';
        promptColor = '#c2a162';
        this.overlay.title.setText('PAUSED');
        this.overlay.body.setText('Simulation paused');
        this.overlay.prompt.setText('Press P or ESC to Resume · R Restart · [T] Title');
        break;
      }
      case 'bossIntro': {
        borderColor = 0xd4943a;
        titleColor = '#f6cf88';
        promptColor = '#e59532';
        this.overlay.title.setText(`${phase.designation} "${phase.callsign}"`);
        this.overlay.body.setText(
          `${phase.title.toUpperCase()}\n\n${phase.storyLines.join('\n')}`,
        );
        this.overlay.prompt.setText('PRESS SPACE OR ENTER TO ENGAGE');
        break;
      }
      case 'dead': {
        borderColor = 0xd9483b;
        titleColor = '#fca5a5';
        promptColor = '#e59532';
        if (phase.reason.kind === 'hullDestroyed') {
          this.overlay.title.setText('HULL DESTROYED');
          this.overlay.body.setText(
            `Destroyed by hostile fire\nTime: ${formatElapsedTime(snapshot.elapsedMs)} · Score: ${snapshot.score}`,
          );
        } else {
          this.overlay.title.setText('SIGNAL LOST');
          this.overlay.body.setText(
            `${formatBoundaryReason(phase.reason.boundary)}\nTime: ${formatElapsedTime(snapshot.elapsedMs)} · Score: ${snapshot.score}`,
          );
        }
        this.overlay.prompt.setText(
          snapshot.boss !== null
            ? 'Press R or SPACE to Retry Boss · [T] Title'
            : 'Press R or SPACE to Retry · [T] Title',
        );
        break;
      }
      case 'cleared': {
        borderColor = 0x68b5a6;
        titleColor = '#a7e3d4';
        promptColor = '#68b5a6';
        const isFinal = snapshot.stageIndex + 1 >= snapshot.stageCount;
        const b = snapshot.scoreBreakdown;
        const totalAsteroids = b.breakablesDestroyed + b.heavyBreakablesDestroyed;
        const epiloguePrefix = isFinal
          ? 'RIG-04 "BALLAST" has fallen. The Sector 03 bulkhead unseals.\n' +
            'Passive radar pings another rig in the proximities of the Foundry Ring...\n' +
            'TRANSPONDER MATCH: RIG-12 "OCULUS" · TO BE CONTINUED...\n\n'
          : '';
        this.overlay.title.setText(isFinal ? 'OUTER OCULUS BREACHED' : 'STAGE CLEARED');
        this.overlay.body.setText(
          `${epiloguePrefix}` +
            `${snapshot.stageName} complete in ${formatElapsedTime(b.elapsedMs)} · Time Bonus +${b.timeBonus}\n` +
            `Asteroids Destroyed: ${totalAsteroids} (+${b.asteroidPoints}) · Enemies: ${b.enemiesDestroyed} (+${b.enemyPoints})\n` +
            `Overload Kills: ${b.overloadKills} (+${b.overloadBonusPoints})\n` +
            `FINAL SCORE: ${b.totalScore}`,
        );
        this.overlay.prompt.setText(
          isFinal
            ? 'Press SPACE or ENTER to Loop to Stage 1 · [T] Title'
            : 'Press SPACE or ENTER for Next Stage · [T] Title',
        );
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

    const panel = this.overlay.panel;
    panel.clear();
    panel.fillStyle(0x161412, 0.94);
    panel.fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 10);
    panel.lineStyle(2, borderColor, 0.92);
    panel.strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 10);
  }
}
