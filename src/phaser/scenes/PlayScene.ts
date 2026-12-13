import * as Phaser from 'phaser';
import {
  FIXED_DT_MS,
  FIXED_DT_SEC,
  MAX_ACCUMULATOR_MS,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
} from '../../game/config';
import type {
  DeathBoundary,
  HookState,
  InputFrame,
  Vec2,
  WorldEvent,
  WorldSnapshot,
} from '../../game/types';
import { GameWorld } from '../../game/world';
import { GameAudio } from '../audio';
import { WorldRenderer } from '../renderer';

const FONT_FAMILY = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

const PROGRESS_BAR_X = 330;
const PROGRESS_BAR_Y = 20;
const PROGRESS_BAR_W = 290;
const PROGRESS_BAR_H = 12;

interface HudElements {
  readonly topBar: Phaser.GameObjects.Graphics;
  readonly stageText: Phaser.GameObjects.Text;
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

function formatElapsedTime(elapsedMs: number): string {
  return `${(elapsedMs / 1000).toFixed(2)}s`;
}

export class PlayScene extends Phaser.Scene {
  private world!: GameWorld;
  private worldRenderer!: WorldRenderer;
  private audio!: GameAudio;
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
  private pendingFireCannon = false;
  private lastOverlaySignature = '';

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
    this.pendingFireCannon = false;
    this.lastOverlaySignature = '';

    this.createHud();
    this.createOverlay();
    this.bindInput();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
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
        fireCannon: this.pendingFireCannon,
      };
      this.pendingLeftHook = false;
      this.pendingRightHook = false;
      this.pendingFireCannon = false;

      const events = this.world.step(inputFrame, FIXED_DT_MS);
      this.handleWorldEvents(events);
      this.worldRenderer.updateParticles(FIXED_DT_SEC);

      snapshot = this.world.getSnapshot();
      aimWorld = this.getAimWorldPoint(snapshot.cameraX);
    }

    this.shakeIntensity = Math.max(0, this.shakeIntensity - clampedDelta * 0.025);
    const shakeX = this.shakeIntensity > 0.1 ? (Math.random() * 2 - 1) * this.shakeIntensity : 0;
    const shakeY = this.shakeIntensity > 0.1 ? (Math.random() * 2 - 1) * this.shakeIntensity : 0;
    this.cameras.main.setScroll(snapshot.cameraX + shakeX, shakeY);

    this.worldRenderer.render(snapshot, aimWorld, time);
    this.updateHud(snapshot);
    this.updateOverlay(snapshot);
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
        this.shakeIntensity = Math.min(8, Math.max(this.shakeIntensity, 3.2));
      } else if (event.kind === 'asteroidShattered') {
        this.shakeIntensity = Math.min(10, Math.max(this.shakeIntensity, 6.5));
      } else if (event.kind === 'robotDied') {
        this.shakeIntensity = Math.min(12, Math.max(this.shakeIntensity, 8.5));
      }
    }
  }

  private resetStage(stageIndex?: number): void {
    this.world.reset(stageIndex);
    this.worldRenderer.clearParticles();
    this.accumulatorMs = 0;
    this.shakeIntensity = 0;
    this.pendingLeftHook = false;
    this.pendingRightHook = false;
    this.pendingFireCannon = false;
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
      this.pendingFireCannon = true;
    }
  }

  private bindInput(): void {
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (pointer: Phaser.Input.Pointer) => {
      this.pointerScreen = { x: pointer.x, y: pointer.y };
    });

    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      this.audio.unlock();
      this.pointerScreen = { x: pointer.x, y: pointer.y };
      if (pointer.button === 0) {
        this.pendingLeftHook = true;
      } else if (pointer.button === 2) {
        this.pendingRightHook = true;
      }
    });

    const keyboard = this.input.keyboard;
    if (!keyboard) {
      return;
    }

    const kd = Phaser.Input.Keyboard.Events.KEY_DOWN;

    keyboard.on(`${kd}Q`, (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      this.audio.unlock();
      this.pendingLeftHook = true;
    });

    keyboard.on(`${kd}E`, (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      this.audio.unlock();
      this.pendingRightHook = true;
    });

    keyboard.on(`${kd}SPACE`, (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      this.audio.unlock();
      this.advanceOrRetryOnConfirm(true);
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
      fontSize: '13px',
      color: '#e2e8f0',
    };

    const stageText = this.add
      .text(18, 17, '', {
        ...baseStyle,
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#f8fafc',
      })
      .setScrollFactor(0)
      .setDepth(31);

    const leftHookText = this.add
      .text(650, 17, '', {
        ...baseStyle,
        color: '#38bdf8',
      })
      .setScrollFactor(0)
      .setDepth(31);

    const rightHookText = this.add
      .text(835, 17, '', {
        ...baseStyle,
        color: '#f59e0b',
      })
      .setScrollFactor(0)
      .setDepth(31);

    const cannonText = this.add
      .text(1025, 17, '', {
        ...baseStyle,
        fontStyle: 'bold',
      })
      .setScrollFactor(0)
      .setDepth(31);

    const muteText = this.add
      .text(VIEWPORT_WIDTH - 18, 17, '', {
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
        'MOUSE Aim   |   LMB / Q Left Hook   |   RMB / E Right Hook   |   SPACE Cannon Recoil   |   R Restart   |   1-3 Stage   |   M Mute',
        {
          fontFamily: FONT_FAMILY,
          fontSize: '12px',
          color: '#cbd5e1',
          backgroundColor: '#070b14b3',
          padding: { x: 10, y: 4 },
        },
      )
      .setOrigin(0.5, 1)
      .setScrollFactor(0)
      .setDepth(31);

    this.hud = {
      topBar,
      stageText,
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

    const portalRatio = Phaser.Math.Clamp(snapshot.finishPortal.x / maxX, 0, 1);
    const portalX = PROGRESS_BAR_X + portalRatio * PROGRESS_BAR_W;
    g.fillStyle(0x22d3ee, 1);
    g.fillCircle(portalX, PROGRESS_BAR_Y + PROGRESS_BAR_H / 2, 4.5);

    const robotRatio = Phaser.Math.Clamp(snapshot.robot.position.x / maxX, 0, 1);
    const robotX = PROGRESS_BAR_X + robotRatio * PROGRESS_BAR_W;
    g.fillStyle(0xf8fafc, 1);
    g.fillCircle(robotX, PROGRESS_BAR_Y + PROGRESS_BAR_H / 2, 4);

    g.lineStyle(1, 0x475569, 0.9);
    g.strokeRoundedRect(PROGRESS_BAR_X, PROGRESS_BAR_Y, PROGRESS_BAR_W, PROGRESS_BAR_H, 4);

    this.hud.stageText.setText(
      `STAGE ${snapshot.stageIndex + 1}/${snapshot.stageCount} · ${snapshot.stageName.toUpperCase()}`,
    );

    const leftStatus = formatHookStatus(snapshot.robot.hooks.left);
    this.hud.leftHookText.setText(`L [Q/LMB] ${leftStatus.label}`);
    this.hud.leftHookText.setColor(
      snapshot.robot.hooks.left.kind === 'stowed' ? '#38bdf8' : leftStatus.color,
    );

    const rightStatus = formatHookStatus(snapshot.robot.hooks.right);
    this.hud.rightHookText.setText(`R [E/RMB] ${rightStatus.label}`);
    this.hud.rightHookText.setColor(
      snapshot.robot.hooks.right.kind === 'stowed' ? '#f59e0b' : rightStatus.color,
    );

    const cannonReady = snapshot.robot.cannonCooldownMs <= 0;
    this.hud.cannonText.setText(cannonReady ? 'CANNON READY' : 'CANNON RELOAD');
    this.hud.cannonText.setColor(cannonReady ? '#4ade80' : '#fbbf24');

    this.hud.muteText.setText(this.audio.isMuted() ? 'SFX OFF [M]' : 'SFX ON [M]');
    this.hud.muteText.setColor(this.audio.isMuted() ? '#f87171' : '#94a3b8');

    this.hud.hintText.setAlpha(snapshot.phase.kind === 'playing' ? 0.35 : 0.88);
  }

  private createOverlay(): void {
    const panel = this.add.graphics();
    const title = this.add
      .text(0, -56, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '32px',
        fontStyle: 'bold',
        color: '#f8fafc',
        align: 'center',
      })
      .setOrigin(0.5);

    const body = this.add
      .text(0, 2, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '15px',
        color: '#cbd5e1',
        align: 'center',
        lineSpacing: 6,
      })
      .setOrigin(0.5);

    const prompt = this.add
      .text(0, 62, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#38bdf8',
        align: 'center',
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
        ? `dead:${phase.boundary}:${Math.round(snapshot.elapsedMs)}`
        : `${phase.kind}:${snapshot.stageIndex}`;

    if (signature === this.lastOverlaySignature) {
      return;
    }
    this.lastOverlaySignature = signature;

    if (phase.kind === 'playing') {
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
            'Aim with mouse · Q/LMB & E/RMB toggle harpoons · SPACE fires cannon recoil',
        );
        this.overlay.prompt.setText('Fire cannon or launch either hook to begin');
        break;
      }
      case 'dead': {
        borderColor = 0xef4444;
        titleColor = '#fca5a5';
        promptColor = '#fbbf24';
        this.overlay.title.setText('SIGNAL LOST');
        this.overlay.body.setText(
          `${formatBoundaryReason(phase.boundary)}\nTime: ${formatElapsedTime(snapshot.elapsedMs)}`,
        );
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
          `${snapshot.stageName} complete in ${formatElapsedTime(snapshot.elapsedMs)}`,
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
    const cardH = 204;
    const panel = this.overlay.panel;
    panel.clear();
    panel.fillStyle(0x09101f, 0.9);
    panel.fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 12);
    panel.lineStyle(2, borderColor, 0.88);
    panel.strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 12);
  }
}
