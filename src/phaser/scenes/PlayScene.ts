import * as Phaser from 'phaser';
import {
  DEFAULT_DEV_PARAMS,
  FIXED_DT_MS,
  FIXED_DT_SEC,
  MAX_ACCUMULATOR_MS,
  PROJECTILE_SPEED,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
} from '../../game/config';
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

const PROGRESS_BAR_X = 276;
const PROGRESS_BAR_Y = 20;
const PROGRESS_BAR_W = 160;
const PROGRESS_BAR_H = 12;

const HP_BAR_X = 456;
const HP_BAR_Y = 20;
const HP_BAR_W = 86;
const HP_BAR_H = 12;

interface HudElements {
  readonly topBar: Phaser.GameObjects.Graphics;
  readonly stageText: Phaser.GameObjects.Text;
  readonly hpText: Phaser.GameObjects.Text;
  readonly scoreText: Phaser.GameObjects.Text;
  readonly leftHookText: Phaser.GameObjects.Text;
  readonly rightHookText: Phaser.GameObjects.Text;
  readonly cannonText: Phaser.GameObjects.Text;
  readonly muteText: Phaser.GameObjects.Text;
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
  private lastOverlaySignature = '';

  private readonly handleWindowBlur = (): void => {
    this.clearHeldInputs();
  };

  constructor() {
    super({ key: 'PlayScene' });
  }

  create(): void {
    this.input.mouse?.disableContextMenu();

    this.world = new GameWorld();
    this.worldRenderer = new WorldRenderer(this);
    this.audio = new GameAudio();
    this.accumulatorMs = 0;
    this.shakeIntensity = 0;
    this.pendingLeftHook = false;
    this.pendingRightHook = false;
    this.clearHeldInputs();
    this.lastOverlaySignature = '';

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
    this.cameras.main.setScroll(initial.cameraX, 0);
    const aimWorld = this.getAimWorldPoint(initial.cameraX);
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
    let aimWorld = this.getAimWorldPoint(snapshot.cameraX);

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
      };
      this.pendingLeftHook = false;
      this.pendingRightHook = false;
      this.pendingCannonTap = false;

      const events = this.world.step(inputFrame, FIXED_DT_MS);
      this.handleWorldEvents(events);
      snapshot = this.world.getSnapshot();
      if (snapshot.phase.kind === 'propelling') {
        this.worldRenderer.emitPropulsionExhaust(snapshot.robot, snapshot.phase.elapsedMs);
        this.shakeIntensity = Math.max(this.shakeIntensity, 1.8);
      }
      if (snapshot.phase.kind !== 'paused') {
        this.worldRenderer.updateParticles(FIXED_DT_SEC);
      }
      aimWorld = this.getAimWorldPoint(snapshot.cameraX);
    }

    this.shakeIntensity = Math.max(0, this.shakeIntensity - clampedDelta * 0.025);
    const shakeX = this.shakeIntensity > 0.1 ? (Math.random() * 2 - 1) * this.shakeIntensity : 0;
    const shakeY = this.shakeIntensity > 0.1 ? (Math.random() * 2 - 1) * this.shakeIntensity : 0;
    this.cameras.main.setScroll(snapshot.cameraX + shakeX, shakeY);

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

  private getAimWorldPoint(cameraX: number): Vec2 {
    this.cameras.main.setScroll(cameraX, 0);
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
        this.shakeIntensity = Math.min(12, Math.max(this.shakeIntensity, 8.5));
      } else if (event.kind === 'propulsionStarted') {
        this.shakeIntensity = Math.min(12, Math.max(this.shakeIntensity, 5.5));
        this.clearHeldInputs();
        this.pendingLeftHook = false;
        this.pendingRightHook = false;
      }
    }
  }

  private clearHeldInputs(): void {
    this.leftHookHeld = false;
    this.rightHookHeld = false;
    this.cannonHeld = false;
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
  }

  private advanceOrRetryOnConfirm(allowFireWhenActive: boolean): void {
    const phase = this.world.getSnapshot().phase;
    if (phase.kind === 'cleared') {
      const snap = this.world.getSnapshot();
      const nextStage = (snap.stageIndex + 1) % snap.stageCount;
      this.resetStage(nextStage);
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
      if (phaseKind === 'paused' || phaseKind === 'propelling') {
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
      if (event.repeat || phaseKind === 'paused' || phaseKind === 'propelling') {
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
      if (event.repeat || phaseKind === 'paused' || phaseKind === 'propelling') {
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
      if (phaseKind === 'paused' || phaseKind === 'propelling') {
        return;
      }
      if (phaseKind === 'cleared' || phaseKind === 'dead') {
        this.advanceOrRetryOnConfirm(false);
        return;
      }
      this.cannonHeld = true;
      this.pendingCannonTap = true;
    });

    keyboard.on(`${ku}SPACE`, () => {
      this.cannonHeld = false;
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
      this.audio.toggleMute();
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
      color: '#e2e8f0',
      resolution: TEXT_RESOLUTION,
    };

    const stageText = this.add
      .text(16, 17, '', {
        ...baseStyle,
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#f8fafc',
      })
      .setScrollFactor(0)
      .setDepth(31);

    const hpText = this.add
      .text(550, 18, '', {
        ...baseStyle,
        fontStyle: 'bold',
        color: '#4ade80',
      })
      .setScrollFactor(0)
      .setDepth(31);

    const scoreText = this.add
      .text(620, 18, '', {
        ...baseStyle,
        fontStyle: 'bold',
        color: '#fef08a',
      })
      .setScrollFactor(0)
      .setDepth(31);

    const leftHookText = this.add
      .text(735, 18, '', {
        ...baseStyle,
        color: '#38bdf8',
      })
      .setScrollFactor(0)
      .setDepth(31);

    const rightHookText = this.add
      .text(878, 18, '', {
        ...baseStyle,
        color: '#f59e0b',
      })
      .setScrollFactor(0)
      .setDepth(31);

    const cannonText = this.add
      .text(1022, 18, '', {
        ...baseStyle,
        fontStyle: 'bold',
      })
      .setScrollFactor(0)
      .setDepth(31);

    const muteText = this.add
      .text(VIEWPORT_WIDTH - 14, 18, '', {
        ...baseStyle,
        color: '#94a3b8',
      })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(31);

    const hintText = this.add
      .text(
        VIEWPORT_WIDTH / 2,
        VIEWPORT_HEIGHT - 16,
        'MOUSE Aim | LMB/Q & RMB/E Hooks (Hold Reel) | SPACE Cannon (Hold Charge/Overload) | P/ESC Pause | R Restart | 1-3 Stage | M Mute | `/F2 Dev',
        {
          fontFamily: FONT_FAMILY,
          fontSize: '12px',
          color: '#cbd5e1',
          backgroundColor: '#070b14b3',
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
      hpText,
      scoreText,
      leftHookText,
      rightHookText,
      cannonText,
      muteText,
      hintText,
    };
  }

  private updateHud(snapshot: WorldSnapshot): void {
    const g = this.hud.topBar;
    g.clear();

    g.fillStyle(0x0b1220, 0.86);
    g.fillRect(0, 0, VIEWPORT_WIDTH, 48);
    g.lineStyle(1, 0x1e293b, 0.95);
    g.lineBetween(0, 48, VIEWPORT_WIDTH, 48);

    g.fillStyle(0x1e293b, 1);
    g.fillRoundedRect(PROGRESS_BAR_X, PROGRESS_BAR_Y, PROGRESS_BAR_W, PROGRESS_BAR_H, 4);

    const maxX = Math.max(1, snapshot.stageLength);
    const camStartRatio = Phaser.Math.Clamp(snapshot.cameraX / maxX, 0, 1);
    const camWidthRatio = Phaser.Math.Clamp(snapshot.viewportWidth / maxX, 0, 1 - camStartRatio);
    g.fillStyle(0x334155, 0.9);
    g.fillRoundedRect(
      PROGRESS_BAR_X + camStartRatio * PROGRESS_BAR_W,
      PROGRESS_BAR_Y + 1,
      Math.max(4, camWidthRatio * PROGRESS_BAR_W),
      PROGRESS_BAR_H - 2,
      3,
    );

    const finishRatio = Phaser.Math.Clamp(snapshot.finishLineX / maxX, 0, 1);
    const finishX = PROGRESS_BAR_X + finishRatio * PROGRESS_BAR_W;
    g.fillStyle(0x22d3ee, 0.35);
    g.fillRect(finishX - 2.5, PROGRESS_BAR_Y + 1, 5, PROGRESS_BAR_H - 2);
    g.fillStyle(0xa7f3d0, 1);
    g.fillRect(finishX - 1, PROGRESS_BAR_Y + 1, 2, PROGRESS_BAR_H - 2);

    const robotRatio = Phaser.Math.Clamp(snapshot.robot.position.x / maxX, 0, 1);
    const robotX = PROGRESS_BAR_X + robotRatio * PROGRESS_BAR_W;
    g.fillStyle(0xf8fafc, 1);
    g.fillCircle(robotX, PROGRESS_BAR_Y + PROGRESS_BAR_H / 2, 4);

    g.lineStyle(1, 0x475569, 0.9);
    g.strokeRoundedRect(PROGRESS_BAR_X, PROGRESS_BAR_Y, PROGRESS_BAR_W, PROGRESS_BAR_H, 4);

    const hpRatio =
      snapshot.robot.maxHp > 0
        ? Phaser.Math.Clamp(snapshot.robot.hp / snapshot.robot.maxHp, 0, 1)
        : 0;
    const hpColorHex = hpRatio <= 0.3 ? 0xef4444 : hpRatio <= 0.6 ? 0xf59e0b : 0x4ade80;
    const hpColorCss = hpRatio <= 0.3 ? '#f87171' : hpRatio <= 0.6 ? '#fbbf24' : '#4ade80';

    g.fillStyle(0x1e293b, 1);
    g.fillRoundedRect(HP_BAR_X, HP_BAR_Y, HP_BAR_W, HP_BAR_H, 4);
    if (hpRatio > 0) {
      g.fillStyle(hpColorHex, 0.95);
      g.fillRoundedRect(HP_BAR_X, HP_BAR_Y, Math.max(4, HP_BAR_W * hpRatio), HP_BAR_H, 4);
    }
    g.lineStyle(1, 0x475569, 0.9);
    g.strokeRoundedRect(HP_BAR_X, HP_BAR_Y, HP_BAR_W, HP_BAR_H, 4);

    syncText(
      this.hud.stageText,
      `STAGE ${snapshot.stageIndex + 1}/${snapshot.stageCount} · ${snapshot.stageName.toUpperCase()}`,
    );

    syncText(this.hud.hpText, `HP ${Math.ceil(snapshot.robot.hp)}`, hpColorCss);
    syncText(this.hud.scoreText, `SCORE ${snapshot.score}`);

    const leftStatus = formatHookStatus(snapshot.robot.hooks.left);
    syncText(
      this.hud.leftHookText,
      `L [Q/LMB] ${leftStatus.label}`,
      snapshot.robot.hooks.left.kind === 'stowed' ? '#38bdf8' : leftStatus.color,
    );

    const rightStatus = formatHookStatus(snapshot.robot.hooks.right);
    syncText(
      this.hud.rightHookText,
      `R [E/RMB] ${rightStatus.label}`,
      snapshot.robot.hooks.right.kind === 'stowed' ? '#f59e0b' : rightStatus.color,
    );

    const cannonStatus = formatCannonStatus(snapshot.robot);
    syncText(this.hud.cannonText, cannonStatus.label, cannonStatus.color);

    syncText(
      this.hud.muteText,
      this.audio.isMuted() ? 'SFX OFF [M]' : 'SFX ON [M]',
      this.audio.isMuted() ? '#f87171' : '#94a3b8',
    );

    this.hud.hintText.setAlpha(
      snapshot.phase.kind === 'playing' || snapshot.phase.kind === 'propelling' ? 0.35 : 0.88,
    );
  }

  private createOverlay(): void {
    const panel = this.add.graphics();
    const title = this.add
      .text(0, -66, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '32px',
        fontStyle: 'bold',
        color: '#f8fafc',
        align: 'center',
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const body = this.add
      .text(0, 2, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '15px',
        color: '#cbd5e1',
        align: 'center',
        lineSpacing: 6,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const prompt = this.add
      .text(0, 72, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#38bdf8',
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
        ? `dead:${formatDeathReasonKey(phase.reason)}:${Math.round(snapshot.elapsedMs)}:${snapshot.score}`
        : phase.kind === 'cleared'
          ? `cleared:${snapshot.stageIndex}:${Math.round(snapshot.elapsedMs)}:${snapshot.score}`
          : `${phase.kind}:${snapshot.stageIndex}`;

    if (signature === this.lastOverlaySignature) {
      return;
    }
    this.lastOverlaySignature = signature;

    if (phase.kind === 'playing' || phase.kind === 'propelling') {
      this.overlay.container.setVisible(false);
      return;
    }

    this.overlay.container.setVisible(true);

    let borderColor = 0x38bdf8;
    let titleColor = '#f8fafc';
    let promptColor = '#38bdf8';

    switch (phase.kind) {
      case 'ready': {
        this.overlay.title.setText('THE PENDULUM');
        this.overlay.body.setText(
          `Stage ${snapshot.stageIndex + 1}/${snapshot.stageCount} · ${snapshot.stageName}\n` +
            'Q/LMB & E/RMB toggle hooks (hold to reel)\n' +
            'SPACE fires cannon (hold to charge · dual-hook overload)',
        );
        this.overlay.prompt.setText('Fire cannon or launch either hook to begin');
        break;
      }
      case 'paused': {
        borderColor = 0x94a3b8;
        titleColor = '#f8fafc';
        promptColor = '#38bdf8';
        this.overlay.title.setText('PAUSED');
        this.overlay.body.setText('Simulation paused');
        this.overlay.prompt.setText('Press P or ESC to Resume · R Restart');
        break;
      }
      case 'dead': {
        borderColor = 0xef4444;
        titleColor = '#fca5a5';
        promptColor = '#fbbf24';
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
        this.overlay.prompt.setText('Press R or SPACE to Retry');
        break;
      }
      case 'cleared': {
        borderColor = 0x22d3ee;
        titleColor = '#a7f3d0';
        promptColor = '#22d3ee';
        const isFinal = snapshot.stageIndex + 1 >= snapshot.stageCount;
        this.overlay.title.setText(isFinal ? 'ALL STAGES CLEARED' : 'STAGE CLEARED');
        this.overlay.body.setText(
          `${snapshot.stageName} complete in ${formatElapsedTime(snapshot.elapsedMs)}\nScore: ${snapshot.score}`,
        );
        this.overlay.prompt.setText(
          isFinal
            ? 'Press SPACE or ENTER to Loop to Stage 1'
            : 'Press SPACE or ENTER for Next Stage',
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

    const cardW = 740;
    const cardH = 224;
    const panel = this.overlay.panel;
    panel.clear();
    panel.fillStyle(0x09101f, 0.9);
    panel.fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 12);
    panel.lineStyle(2, borderColor, 0.88);
    panel.strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 12);
  }
}
