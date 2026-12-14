import * as Phaser from 'phaser';
import {
  clearSaveRun,
  loadOptions,
  loadSaveRun,
  saveOptions,
  type GameOptions,
  type SaveRunData,
} from '../../game/storage';

const FONT_FAMILY = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
const TEXT_RESOLUTION =
  typeof window !== 'undefined' ? Math.min(Math.max(window.devicePixelRatio || 1, 2), 3) : 2;

const TOTAL_STAGES = 3;

const COLORS = {
  sootBg: 0x11100e,
  concreteDark: 0x1a1815,
  concreteMid: 0x26231e,
  concreteLight: 0x35302a,
  concreteRib: 0x2e2923,
  concreteLine: 0x453e35,
  ironDark: 0x2b2622,
  ironMid: 0x474039,
  ironLight: 0x665c52,
  ochrePatch: 0x87673e,
  ochreHighlight: 0xa6804d,
  brassDark: 0x6e5633,
  brassMid: 0x8f7244,
  brassBright: 0xc2a162,
  amberGlow: 0xe6a147,
  amberBright: 0xf6cf88,
  cyanWinch: 0x68b5c9,
  oculusCore: 0x99d6c8,
  oculusRing: 0x68b5a6,
  panelFill: 0x161412,
  panelHover: 0x2b2622,
  modalScrim: 0x0a0908,
} as const;

const TEXT_COLORS = {
  parchment: '#e5dfd3',
  parchmentMuted: '#aba193',
  ochre: '#d4a853',
  brass: '#c2a162',
  dimmed: '#6b6359',
  mint: '#99d6c8',
  soot: '#11100e',
} as const;

type MainMenuAction = 'newGame' | 'continueGame' | 'options' | 'history';
type OptionRowId = 'audio' | 'screenShake' | 'clearSave' | 'back';

type TitleModalState =
  | { readonly kind: 'main' }
  | { readonly kind: 'options'; readonly selectedIndex: number }
  | { readonly kind: 'history' };

interface MenuRowElements {
  readonly action: MainMenuAction;
  readonly hitArea: Phaser.GameObjects.Rectangle;
  readonly accentBar: Phaser.GameObjects.Rectangle;
  readonly indexText: Phaser.GameObjects.Text;
  readonly labelText: Phaser.GameObjects.Text;
  readonly statusText: Phaser.GameObjects.Text;
}

interface OptionRowElements {
  readonly id: OptionRowId;
  readonly hitArea: Phaser.GameObjects.Rectangle;
  readonly accentBar: Phaser.GameObjects.Rectangle;
  readonly labelText: Phaser.GameObjects.Text;
  readonly valueText: Phaser.GameObjects.Text;
}

interface DustMote {
  readonly basePos: Phaser.Math.Vector2;
  readonly radius: number;
  readonly alpha: number;
  readonly driftSpeed: number;
  readonly phase: number;
  readonly tint: number;
}

interface HistorySection {
  readonly heading: string;
  readonly body: string;
}

const HISTORY_SECTIONS: readonly HistorySection[] = [
  {
    heading: '01 // COMMISSIONING',
    body:
      'Built in the Orbital Works Era as a deep-void concrete-ring maintenance bathyscaphe. ' +
      'Bulbous riveted shell, twin salvage winches, and a stubby heavy-bore demolition cannon ' +
      'for clearing masonry drift from the Colosseum-arched orbital silos.',
  },
  {
    heading: '02 // THE SILENCE',
    body:
      'Decades after the original builders vanished, the automated sectors decayed into drifting ' +
      'concrete rubble, rogue mining crawlers, and derelict patrol tugs. RIG-09 outlived its ' +
      'foundry through weld-patched heat plates and salvaged brass fittings.',
  },
  {
    heading: '03 // THE PASSAGE',
    body:
      'Now running the outer megastructure lanes toward the Sector 03 Oculus, Pendulum faces ' +
      'older rebel rigs that never stood down — foremost among them RIG-04 "BALLAST", sealed ' +
      'behind Civic Order 44.',
  },
];

export class TitleScene extends Phaser.Scene {
  private modalState: TitleModalState = { kind: 'main' };
  private mainSelectedIndex = 0;
  private saveRun: SaveRunData | null = null;
  private options: GameOptions = loadOptions();
  private saveClearedNotice = false;

  private backdropGraphics: Phaser.GameObjects.Graphics | null = null;
  private ambientGraphics: Phaser.GameObjects.Graphics | null = null;
  private rigContainer: Phaser.GameObjects.Container | null = null;
  private rigBasePos = new Phaser.Math.Vector2(0, 0);
  private dustMotes: DustMote[] = [];

  private menuRows: MenuRowElements[] = [];
  private optionsContainer: Phaser.GameObjects.Container | null = null;
  private optionRows: OptionRowElements[] = [];
  private historyContainer: Phaser.GameObjects.Container | null = null;

  private onKeyDownBound: ((event: KeyboardEvent) => void) | null = null;

  constructor() {
    super('TitleScene');
  }

  init(): void {
    this.modalState = { kind: 'main' };
    this.saveRun = loadSaveRun();
    this.options = loadOptions();
    this.saveClearedNotice = false;
    this.mainSelectedIndex = this.saveRun ? 1 : 0;
    this.menuRows = [];
    this.optionRows = [];
    this.dustMotes = [];
  }

  create(): void {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor(COLORS.sootBg);

    this.backdropGraphics = this.add.graphics().setDepth(0);
    this.ambientGraphics = this.add.graphics().setDepth(1);

    this.initDustMotes(width, height);
    this.drawMegastructureBackdrop(this.backdropGraphics, width, height);
    this.createRigCenterpiece(width, height);
    this.createLeftMenuPanel(width, height);
    this.createOptionsModal(width, height);
    this.createHistoryModal(width, height);

    this.refreshMainMenuVisuals();
    this.refreshOptionsVisuals();
    this.syncModalVisibility();

    this.onKeyDownBound = (event: KeyboardEvent) => {
      this.handleKeyDown(event);
    };
    this.input.keyboard?.on(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, this.onKeyDownBound);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.onKeyDownBound) {
        this.input.keyboard?.off(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, this.onKeyDownBound);
        this.onKeyDownBound = null;
      }
      this.backdropGraphics = null;
      this.ambientGraphics = null;
      this.rigContainer = null;
      this.optionsContainer = null;
      this.historyContainer = null;
      this.menuRows = [];
      this.optionRows = [];
      this.dustMotes = [];
    });
  }

  override update(time: number, _delta: number): void {
    const { width, height } = this.scale;

    if (this.ambientGraphics) {
      this.drawAmbientLayer(this.ambientGraphics, width, height, time);
    }

    if (this.rigContainer) {
      const bobY = Math.sin(time * 0.0014) * 9;
      const bobX = Math.cos(time * 0.0009) * 4;
      const tilt = Math.sin(time * 0.0011 + 0.6) * 0.035;
      this.rigContainer.setPosition(this.rigBasePos.x + bobX, this.rigBasePos.y + bobY);
      this.rigContainer.setRotation(tilt);
    }
  }

  private initDustMotes(width: number, height: number): void {
    this.dustMotes = [];
    const count = 48;
    for (let i = 0; i < count; i += 1) {
      const seed = (i + 1) * 9301 + 49297;
      const rx = ((seed * 37) % 1000) / 1000;
      const ry = ((seed * 73) % 1000) / 1000;
      const isMint = i % 7 === 0;
      this.dustMotes.push({
        basePos: new Phaser.Math.Vector2(rx * width, ry * height),
        radius: 1 + (i % 3) * 0.65,
        alpha: 0.14 + (i % 4) * 0.07,
        driftSpeed: 6 + (i % 5) * 3.5,
        phase: i * 0.71,
        tint: isMint ? COLORS.oculusCore : i % 3 === 0 ? COLORS.brassBright : 0xc7bfb2,
      });
    }
  }

  private drawMegastructureBackdrop(
    g: Phaser.GameObjects.Graphics,
    width: number,
    height: number,
  ): void {
    g.clear();

    g.fillStyle(COLORS.sootBg, 1);
    g.fillRect(0, 0, width, height);

    // Distant curved amphitheater retaining tiers
    const oculusX = width * 0.725;
    const oculusY = height * 0.485;

    g.fillStyle(COLORS.concreteDark, 0.95);
    g.fillRect(0, 0, width, 86);
    g.fillRect(0, height - 74, width, 74);

    // Monumental Colosseum-style concrete arcade across upper and lower background
    const archCount = 9;
    const archSpan = width / archCount;
    for (let i = 0; i < archCount; i += 1) {
      const x = i * archSpan;
      const cx = x + archSpan * 0.5;

      // Vertical structural concrete pier
      g.fillStyle(COLORS.concreteMid, 0.72);
      g.fillRect(x - 10, 56, 20, height - 112);

      g.lineStyle(1, COLORS.concreteLine, 0.35);
      g.lineBetween(x, 56, x, height - 56);

      // Upper recessed concrete alcove & Roman arch
      g.fillStyle(COLORS.concreteMid, 0.62);
      g.fillRect(x + 10, 56, archSpan - 20, 74);
      g.fillStyle(COLORS.sootBg, 0.82);
      g.fillRoundedRect(x + 20, 76, archSpan - 40, 62, {
        tl: (archSpan - 40) * 0.5,
        tr: (archSpan - 40) * 0.5,
        bl: 0,
        br: 0,
      });
      g.lineStyle(2, COLORS.concreteLine, 0.35);
      g.strokeRoundedRect(x + 20, 76, archSpan - 40, 62, {
        tl: (archSpan - 40) * 0.5,
        tr: (archSpan - 40) * 0.5,
        bl: 0,
        br: 0,
      });

      // Lower recessed concrete alcove
      g.fillStyle(COLORS.concreteMid, 0.58);
      g.fillRect(x + 10, height - 118, archSpan - 20, 54);
      g.fillStyle(COLORS.sootBg, 0.78);
      g.fillRoundedRect(x + 24, height - 108, archSpan - 48, 44, {
        tl: 4,
        tr: 4,
        bl: 0,
        br: 0,
      });

      // Subtle mid-wall horizontal rib seam
      g.lineStyle(1, COLORS.concreteLight, 0.25);
      g.lineBetween(cx - 26, height * 0.5, cx + 26, height * 0.5);
    }

    // Sweeping horizontal concrete stringcourses
    g.lineStyle(2, COLORS.concreteLight, 0.55);
    g.lineBetween(0, 86, width, 86);
    g.lineBetween(0, height - 74, width, height - 74);
    g.lineStyle(1, COLORS.brassDark, 0.45);
    g.lineBetween(0, 90, width, 90);
    g.lineBetween(0, height - 78, width, height - 78);

    // Monumental Sector 03 Oculus on right half
    const outerRadius = 256;
    const innerRadius = 188;

    g.fillStyle(COLORS.concreteDark, 0.92);
    g.fillCircle(oculusX, oculusY, outerRadius + 38);

    g.lineStyle(28, COLORS.concreteMid, 0.95);
    g.strokeCircle(oculusX, oculusY, outerRadius);

    g.lineStyle(4, COLORS.concreteLine, 0.75);
    g.strokeCircle(oculusX, oculusY, outerRadius + 14);
    g.strokeCircle(oculusX, oculusY, outerRadius - 14);

    // Radial concrete ribs inside oculus collar
    const ribCount = 16;
    for (let i = 0; i < ribCount; i += 1) {
      const angle = (i / ribCount) * Phaser.Math.TAU;
      const x1 = oculusX + Math.cos(angle) * innerRadius;
      const y1 = oculusY + Math.sin(angle) * innerRadius;
      const x2 = oculusX + Math.cos(angle) * (outerRadius + 12);
      const y2 = oculusY + Math.sin(angle) * (outerRadius + 12);
      g.lineStyle(4, COLORS.concreteRib, 0.85);
      g.lineBetween(x1, y1, x2, y2);
    }

    // Inner oculus aperture & mint-cyan beacon ring
    g.fillStyle(0x0c1413, 0.94);
    g.fillCircle(oculusX, oculusY, innerRadius);

    g.fillStyle(COLORS.oculusRing, 0.08);
    g.fillCircle(oculusX, oculusY, innerRadius - 8);
    g.fillStyle(COLORS.oculusCore, 0.06);
    g.fillCircle(oculusX, oculusY, innerRadius * 0.68);

    g.lineStyle(6, COLORS.oculusRing, 0.55);
    g.strokeCircle(oculusX, oculusY, innerRadius);
    g.lineStyle(2, COLORS.oculusCore, 0.8);
    g.strokeCircle(oculusX, oculusY, innerRadius - 5);

    // Subtle civic stencil markings near the oculus rim
    this.add
      .text(oculusX, oculusY - outerRadius - 22, 'SECTOR 03 // OCULUS GATE', {
        fontFamily: FONT_FAMILY,
        fontSize: '11px',
        color: '#6e6559',
        letterSpacing: 3,
      })
      .setOrigin(0.5)
      .setResolution(TEXT_RESOLUTION)
      .setDepth(2);

    this.add
      .text(oculusX, oculusY + outerRadius + 24, 'CIVIC ORDER 44 · CLEARANCE PENDING', {
        fontFamily: FONT_FAMILY,
        fontSize: '10px',
        color: '#5c544a',
        letterSpacing: 2,
      })
      .setOrigin(0.5)
      .setResolution(TEXT_RESOLUTION)
      .setDepth(2);
  }

  private drawAmbientLayer(
    g: Phaser.GameObjects.Graphics,
    width: number,
    height: number,
    time: number,
  ): void {
    g.clear();

    const oculusX = width * 0.725;
    const oculusY = height * 0.485;
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.0018);

    // Soft breathing mint-cyan beacon glow around the oculus ring
    g.lineStyle(12, COLORS.oculusRing, 0.08 + pulse * 0.07);
    g.strokeCircle(oculusX, oculusY, 186);
    g.lineStyle(3, COLORS.oculusCore, 0.28 + pulse * 0.22);
    g.strokeCircle(oculusX, oculusY, 178 + pulse * 2);

    // Drifting starlight and concrete dust motes
    const tSec = time * 0.001;
    for (const mote of this.dustMotes) {
      const x = (mote.basePos.x + tSec * mote.driftSpeed) % width;
      const y = (mote.basePos.y + Math.sin(tSec * 0.7 + mote.phase) * 8 + height) % height;
      const flicker = 0.7 + 0.3 * Math.sin(tSec * 1.4 + mote.phase);
      g.fillStyle(mote.tint, mote.alpha * flicker);
      g.fillCircle(x, y, mote.radius);
    }
  }

  private createRigCenterpiece(width: number, height: number): void {
    this.rigBasePos.set(width * 0.725, height * 0.49);
    const container = this.add.container(this.rigBasePos.x, this.rigBasePos.y).setDepth(4);
    const g = this.add.graphics();

    // Soft ambient shadow halo behind vessel
    g.fillStyle(0x090807, 0.42);
    g.fillEllipse(-6, 12, 236, 176);

    // Rear ballast & thruster manifold (left side of hull)
    g.fillStyle(COLORS.ironDark, 1);
    g.fillRoundedRect(-118, -38, 42, 76, 8);
    g.lineStyle(2, COLORS.brassDark, 0.9);
    g.strokeRoundedRect(-118, -38, 42, 76, 8);

    // Thruster exhaust nozzles
    g.fillStyle(0x1f1b18, 1);
    g.fillRect(-130, -28, 14, 18);
    g.fillRect(-130, 10, 14, 18);
    g.lineStyle(2, COLORS.ironLight, 0.85);
    g.strokeRect(-130, -28, 14, 18);
    g.strokeRect(-130, 10, 14, 18);

    // Warm thruster pilot embers
    g.fillStyle(COLORS.amberGlow, 0.35);
    g.fillEllipse(-134, -19, 14, 8);
    g.fillEllipse(-134, 19, 14, 8);

    // Twin industrial winch-booms on top (left grapple: cyan) and bottom (right grapple: amber)
    // Upper winch boom
    g.fillStyle(COLORS.ironMid, 1);
    g.fillRoundedRect(-32, -96, 62, 26, 5);
    g.lineStyle(2, COLORS.brassMid, 0.9);
    g.strokeRoundedRect(-32, -96, 62, 26, 5);
    // Winch drum + cyan chain indicator
    g.fillStyle(COLORS.ironDark, 1);
    g.fillCircle(-4, -83, 11);
    g.lineStyle(3, COLORS.cyanWinch, 0.9);
    g.strokeCircle(-4, -83, 8);
    // Extending boom arm + grapple claw
    g.fillStyle(COLORS.ironLight, 1);
    g.fillRect(28, -88, 34, 10);
    g.lineStyle(2, COLORS.cyanWinch, 0.85);
    g.lineBetween(62, -83, 76, -93);
    g.lineBetween(62, -83, 76, -73);

    // Lower winch boom
    g.fillStyle(COLORS.ironMid, 1);
    g.fillRoundedRect(-32, 70, 62, 26, 5);
    g.lineStyle(2, COLORS.brassMid, 0.9);
    g.strokeRoundedRect(-32, 70, 62, 26, 5);
    // Winch drum + amber chain indicator
    g.fillStyle(COLORS.ironDark, 1);
    g.fillCircle(-4, 83, 11);
    g.lineStyle(3, COLORS.amberGlow, 0.9);
    g.strokeCircle(-4, 83, 8);
    // Extending boom arm + grapple claw
    g.fillStyle(COLORS.ironLight, 1);
    g.fillRect(28, 78, 34, 10);
    g.lineStyle(2, COLORS.amberGlow, 0.85);
    g.lineBetween(62, 83, 76, 93);
    g.lineBetween(62, 83, 76, 73);

    // Stubby heavy-bore demolition cannon on the nose (right side)
    g.fillStyle(COLORS.ironDark, 1);
    g.fillRoundedRect(74, -22, 54, 44, 6);
    g.lineStyle(2, COLORS.brassMid, 0.95);
    g.strokeRoundedRect(74, -22, 54, 44, 6);
    // Heavy barrel + recoil collar + muzzle brake
    g.fillStyle(COLORS.ironMid, 1);
    g.fillRect(118, -14, 34, 28);
    g.fillStyle(COLORS.brassDark, 1);
    g.fillRect(112, -18, 10, 36);
    g.fillStyle(0x1e1b18, 1);
    g.fillRect(148, -17, 10, 34);
    g.lineStyle(2, COLORS.ironLight, 0.85);
    g.strokeRect(118, -14, 34, 28);
    g.strokeRect(148, -17, 10, 34);

    // Main bulbous riveted bathyscaphe hull
    g.fillStyle(COLORS.ironMid, 1);
    g.fillEllipse(0, 0, 192, 152);

    // Mismatched weld-patched ochre and iron heat plates
    g.fillStyle(COLORS.ochrePatch, 0.92);
    g.fillRoundedRect(-72, -52, 66, 46, 10);
    g.lineStyle(2, COLORS.ironDark, 0.9);
    g.strokeRoundedRect(-72, -52, 66, 46, 10);

    g.fillStyle(0x52483f, 0.95);
    g.fillRoundedRect(-64, 8, 74, 46, 8);
    g.lineStyle(2, COLORS.ironDark, 0.9);
    g.strokeRoundedRect(-64, 8, 74, 46, 8);

    g.fillStyle(COLORS.ochreHighlight, 0.65);
    g.fillRoundedRect(-12, -62, 48, 28, 6);
    g.lineStyle(1.5, COLORS.brassDark, 0.85);
    g.strokeRoundedRect(-12, -62, 48, 28, 6);

    // Outer hull rim & heavy brass structural belt
    g.lineStyle(5, COLORS.ironDark, 1);
    g.strokeEllipse(0, 0, 192, 152);
    g.lineStyle(2, COLORS.brassMid, 0.85);
    g.strokeEllipse(0, 0, 184, 144);

    // Vertical structural weld seam
    g.lineStyle(2, COLORS.ironDark, 0.75);
    g.lineBetween(-10, -72, -10, 72);

    // Rivets along hull perimeter
    const rivetCount = 18;
    for (let i = 0; i < rivetCount; i += 1) {
      const a = (i / rivetCount) * Phaser.Math.TAU;
      const rx = Math.cos(a) * 84;
      const ry = Math.sin(a) * 64;
      g.fillStyle(COLORS.brassBright, 0.75);
      g.fillCircle(rx, ry, 2.2);
    }

    // Curved brass-rimmed viewport dome with warm amber interior glow
    const domeX = 36;
    const domeY = -4;
    g.fillStyle(COLORS.brassDark, 1);
    g.fillCircle(domeX, domeY, 36);
    g.fillStyle(COLORS.brassMid, 1);
    g.fillCircle(domeX, domeY, 33);

    g.fillStyle(0x4a2f15, 1);
    g.fillCircle(domeX, domeY, 26);
    g.fillStyle(COLORS.amberGlow, 0.82);
    g.fillCircle(domeX + 2, domeY + 2, 22);
    g.fillStyle(COLORS.amberBright, 0.65);
    g.fillCircle(domeX - 4, domeY - 5, 11);

    // Viewport rivets & glass highlight
    g.lineStyle(2, COLORS.brassBright, 0.9);
    g.strokeCircle(domeX, domeY, 29);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Phaser.Math.TAU;
      g.fillStyle(COLORS.sootBg, 0.8);
      g.fillCircle(domeX + Math.cos(a) * 32, domeY + Math.sin(a) * 32, 1.8);
    }

    // Stenciled RIG-09 hull badge
    const stencilBg = this.add.graphics();
    stencilBg.fillStyle(0x1f1c18, 0.85);
    stencilBg.fillRect(-66, -34, 52, 20);
    stencilBg.lineStyle(1, COLORS.brassMid, 0.75);
    stencilBg.strokeRect(-66, -34, 52, 20);

    const stencilText = this.add
      .text(-40, -24, 'RIG-09', {
        fontFamily: FONT_FAMILY,
        fontSize: '11px',
        fontStyle: 'bold',
        color: TEXT_COLORS.parchment,
        letterSpacing: 1,
      })
      .setOrigin(0.5)
      .setResolution(TEXT_RESOLUTION);

    container.add([g, stencilBg, stencilText]);
    this.rigContainer = container;
  }

  private createLeftMenuPanel(width: number, height: number): void {
    const panelX = 64;
    const panelY = 74;
    const panelW = Math.min(540, width * 0.45);
    const panelH = height - 148;

    const frame = this.add.graphics().setDepth(5);
    frame.fillStyle(COLORS.panelFill, 0.86);
    frame.fillRect(panelX, panelY, panelW, panelH);
    frame.lineStyle(1.5, COLORS.brassMid, 0.7);
    frame.strokeRect(panelX, panelY, panelW, panelH);

    // Tarnished brass corner brackets
    const corner = 14;
    frame.lineStyle(3, COLORS.brassBright, 0.9);
    // Top-left
    frame.lineBetween(panelX, panelY + corner, panelX, panelY);
    frame.lineBetween(panelX, panelY, panelX + corner, panelY);
    // Top-right
    frame.lineBetween(panelX + panelW - corner, panelY, panelX + panelW, panelY);
    frame.lineBetween(panelX + panelW, panelY, panelX + panelW, panelY + corner);
    // Bottom-left
    frame.lineBetween(panelX, panelY + panelH - corner, panelX, panelY + panelH);
    frame.lineBetween(panelX, panelY + panelH, panelX + corner, panelY + panelH);
    // Bottom-right
    frame.lineBetween(panelX + panelW - corner, panelY + panelH, panelX + panelW, panelY + panelH);
    frame.lineBetween(panelX + panelW, panelY + panelH - corner, panelX + panelW, panelY + panelH);

    // Header divider line
    frame.lineStyle(1, COLORS.brassDark, 0.7);
    frame.lineBetween(panelX + 28, panelY + 154, panelX + panelW - 28, panelY + 154);

    // Header copy
    this.add
      .text(panelX + 28, panelY + 26, 'ORBITAL WORKS ARCHIVE // SECTOR 01–03', {
        fontFamily: FONT_FAMILY,
        fontSize: '12px',
        fontStyle: 'bold',
        color: TEXT_COLORS.ochre,
        letterSpacing: 2,
      })
      .setResolution(TEXT_RESOLUTION)
      .setDepth(6);

    this.add
      .text(panelX + 28, panelY + 52, 'IRON HULL', {
        fontFamily: FONT_FAMILY,
        fontSize: '46px',
        fontStyle: 'bold',
        color: TEXT_COLORS.parchment,
        letterSpacing: 4,
      })
      .setResolution(TEXT_RESOLUTION)
      .setDepth(6);

    this.add
      .text(panelX + 28, panelY + 114, 'RIG-09 "PENDULUM" — HEAVY SALVAGE BATHYSCAPHE', {
        fontFamily: FONT_FAMILY,
        fontSize: '12px',
        color: TEXT_COLORS.parchmentMuted,
        letterSpacing: 1,
      })
      .setResolution(TEXT_RESOLUTION)
      .setDepth(6);

    // Four menu entries
    const entries: readonly { readonly action: MainMenuAction; readonly index: string; readonly label: string }[] = [
      { action: 'newGame', index: '01', label: 'NEW GAME' },
      { action: 'continueGame', index: '02', label: 'CONTINUE GAME' },
      { action: 'options', index: '03', label: 'OPTIONS' },
      { action: 'history', index: '04', label: 'HISTORY' },
    ];

    const rowStartY = panelY + 186;
    const rowHeight = 66;
    const rowGap = 14;
    const rowW = panelW - 56;
    const rowX = panelX + 28;

    entries.forEach((entry, idx) => {
      const y = rowStartY + idx * (rowHeight + rowGap);

      const hitArea = this.add
        .rectangle(rowX + rowW * 0.5, y + rowHeight * 0.5, rowW, rowHeight, COLORS.ironDark, 0.72)
        .setStrokeStyle(1.5, COLORS.brassDark, 0.8)
        .setDepth(6)
        .setInteractive({ useHandCursor: true });

      const accentBar = this.add
        .rectangle(rowX + 4, y + rowHeight * 0.5, 6, rowHeight - 8, COLORS.brassBright, 1)
        .setDepth(7);

      const indexText = this.add
        .text(rowX + 20, y + 14, entry.index, {
          fontFamily: FONT_FAMILY,
          fontSize: '12px',
          fontStyle: 'bold',
          color: TEXT_COLORS.ochre,
        })
        .setResolution(TEXT_RESOLUTION)
        .setDepth(7);

      const labelText = this.add
        .text(rowX + 52, y + 12, entry.label, {
          fontFamily: FONT_FAMILY,
          fontSize: '20px',
          fontStyle: 'bold',
          color: TEXT_COLORS.parchment,
          letterSpacing: 2,
        })
        .setResolution(TEXT_RESOLUTION)
        .setDepth(7);

      const statusText = this.add
        .text(rowX + 52, y + 39, '', {
          fontFamily: FONT_FAMILY,
          fontSize: '11px',
          color: TEXT_COLORS.parchmentMuted,
          letterSpacing: 1,
        })
        .setResolution(TEXT_RESOLUTION)
        .setDepth(7);

      hitArea.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => {
        if (this.modalState.kind !== 'main') {
          return;
        }
        if (!this.isMainRowSelectable(idx)) {
          return;
        }
        this.mainSelectedIndex = idx;
        this.refreshMainMenuVisuals();
      });

      hitArea.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
        if (this.modalState.kind !== 'main') {
          return;
        }
        if (!this.isMainRowSelectable(idx)) {
          return;
        }
        this.mainSelectedIndex = idx;
        this.refreshMainMenuVisuals();
        this.activateMainMenuAction(entry.action);
      });

      this.menuRows.push({
        action: entry.action,
        hitArea,
        accentBar,
        indexText,
        labelText,
        statusText,
      });
    });

    // Bottom footer hint
    this.add
      .text(
        panelX + 28,
        panelY + panelH - 32,
        'UP/DOWN or CLICK Select  |  ENTER/SPACE Confirm  |  ESC Back',
        {
          fontFamily: FONT_FAMILY,
          fontSize: '11px',
          color: TEXT_COLORS.parchmentMuted,
        },
      )
      .setResolution(TEXT_RESOLUTION)
      .setDepth(6);
  }

  private createOptionsModal(width: number, height: number): void {
    const container = this.add.container(0, 0).setDepth(20);

    const scrim = this.add
      .rectangle(width * 0.5, height * 0.5, width, height, COLORS.modalScrim, 0.78)
      .setInteractive();

    const modalW = 600;
    const modalH = 420;
    const modalX = (width - modalW) * 0.5;
    const modalY = (height - modalH) * 0.5;

    const frame = this.add.graphics();
    frame.fillStyle(COLORS.panelFill, 0.98);
    frame.fillRect(modalX, modalY, modalW, modalH);
    frame.lineStyle(2, COLORS.brassBright, 0.85);
    frame.strokeRect(modalX, modalY, modalW, modalH);
    frame.lineStyle(1, COLORS.brassDark, 0.65);
    frame.strokeRect(modalX + 8, modalY + 8, modalW - 16, modalH - 16);
    frame.lineBetween(modalX + 28, modalY + 72, modalX + modalW - 28, modalY + 72);

    const header = this.add
      .text(modalX + 28, modalY + 24, 'SYSTEM OPTIONS // RIG-09 BULKHEAD CONFIG', {
        fontFamily: FONT_FAMILY,
        fontSize: '13px',
        fontStyle: 'bold',
        color: TEXT_COLORS.ochre,
        letterSpacing: 2,
      })
      .setResolution(TEXT_RESOLUTION);

    const subheader = this.add
      .text(modalX + 28, modalY + 46, 'PERSISTED LOCALLY FOR THIS TERMINAL', {
        fontFamily: FONT_FAMILY,
        fontSize: '11px',
        color: TEXT_COLORS.parchmentMuted,
      })
      .setResolution(TEXT_RESOLUTION);

    container.add([scrim, frame, header, subheader]);

    const defs: readonly { readonly id: OptionRowId; readonly label: string }[] = [
      { id: 'audio', label: 'AUDIO SFX' },
      { id: 'screenShake', label: 'SCREEN SHAKE' },
      { id: 'clearSave', label: 'CLEAR SAVED RUN' },
      { id: 'back', label: 'BACK [ESC]' },
    ];

    const rowW = modalW - 56;
    const rowH = 56;
    const rowGap = 14;
    const rowX = modalX + 28;
    const rowStartY = modalY + 94;

    defs.forEach((def, idx) => {
      const y = rowStartY + idx * (rowH + rowGap);

      const hitArea = this.add
        .rectangle(rowX + rowW * 0.5, y + rowH * 0.5, rowW, rowH, COLORS.ironDark, 0.85)
        .setStrokeStyle(1.5, COLORS.brassDark, 0.8)
        .setInteractive({ useHandCursor: true });

      const accentBar = this.add.rectangle(
        rowX + 4,
        y + rowH * 0.5,
        6,
        rowH - 8,
        COLORS.brassBright,
        1,
      );

      const labelText = this.add
        .text(rowX + 22, y + rowH * 0.5, def.label, {
          fontFamily: FONT_FAMILY,
          fontSize: '17px',
          fontStyle: 'bold',
          color: TEXT_COLORS.parchment,
          letterSpacing: 1,
        })
        .setOrigin(0, 0.5)
        .setResolution(TEXT_RESOLUTION);

      const valueText = this.add
        .text(rowX + rowW - 22, y + rowH * 0.5, '', {
          fontFamily: FONT_FAMILY,
          fontSize: '15px',
          fontStyle: 'bold',
          color: TEXT_COLORS.ochre,
          letterSpacing: 1,
        })
        .setOrigin(1, 0.5)
        .setResolution(TEXT_RESOLUTION);

      hitArea.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => {
        if (this.modalState.kind !== 'options') {
          return;
        }
        this.modalState = { kind: 'options', selectedIndex: idx };
        this.refreshOptionsVisuals();
      });

      hitArea.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
        if (this.modalState.kind !== 'options') {
          return;
        }
        this.modalState = { kind: 'options', selectedIndex: idx };
        this.activateOptionRow(def.id);
      });

      container.add([hitArea, accentBar, labelText, valueText]);
      this.optionRows.push({
        id: def.id,
        hitArea,
        accentBar,
        labelText,
        valueText,
      });
    });

    this.optionsContainer = container;
  }

  private createHistoryModal(width: number, height: number): void {
    const container = this.add.container(0, 0).setDepth(20);

    const scrim = this.add
      .rectangle(width * 0.5, height * 0.5, width, height, COLORS.modalScrim, 0.8)
      .setInteractive();

    const modalW = 780;
    const modalH = 580;
    const modalX = (width - modalW) * 0.5;
    const modalY = (height - modalH) * 0.5;

    const frame = this.add.graphics();
    frame.fillStyle(COLORS.panelFill, 0.98);
    frame.fillRect(modalX, modalY, modalW, modalH);
    frame.lineStyle(2, COLORS.brassBright, 0.85);
    frame.strokeRect(modalX, modalY, modalW, modalH);
    frame.lineStyle(1, COLORS.brassDark, 0.65);
    frame.strokeRect(modalX + 8, modalY + 8, modalW - 16, modalH - 16);
    frame.lineBetween(modalX + 32, modalY + 76, modalX + modalW - 32, modalY + 76);

    const header = this.add
      .text(modalX + 32, modalY + 24, 'CIVIC ARCHIVE DOSSIER // RIG-09 "PENDULUM"', {
        fontFamily: FONT_FAMILY,
        fontSize: '15px',
        fontStyle: 'bold',
        color: TEXT_COLORS.ochre,
        letterSpacing: 2,
      })
      .setResolution(TEXT_RESOLUTION);

    const subheader = this.add
      .text(modalX + 32, modalY + 48, 'CLASS: HEAVY SALVAGE BATHYSCAPHE  ·  STATUS: ACTIVE IN SECTOR LANES', {
        fontFamily: FONT_FAMILY,
        fontSize: '11px',
        color: TEXT_COLORS.parchmentMuted,
      })
      .setResolution(TEXT_RESOLUTION);

    container.add([scrim, frame, header, subheader]);

    let cursorY = modalY + 94;
    HISTORY_SECTIONS.forEach((section, index) => {
      const heading = this.add
        .text(modalX + 32, cursorY, section.heading, {
          fontFamily: FONT_FAMILY,
          fontSize: '13px',
          fontStyle: 'bold',
          color: TEXT_COLORS.mint,
          letterSpacing: 2,
        })
        .setResolution(TEXT_RESOLUTION);

      const body = this.add
        .text(modalX + 32, cursorY + heading.height + 6, section.body, {
          fontFamily: FONT_FAMILY,
          fontSize: '14px',
          color: TEXT_COLORS.parchment,
          lineSpacing: 6,
          wordWrap: { width: modalW - 64 },
        })
        .setResolution(TEXT_RESOLUTION);

      container.add([heading, body]);
      cursorY += heading.height + 6 + body.height + 22;

      if (index < HISTORY_SECTIONS.length - 1) {
        const ruleY = cursorY - 11;
        frame.lineStyle(1, COLORS.brassDark, 0.35);
        frame.lineBetween(modalX + 32, ruleY, modalX + modalW - 32, ruleY);
      }
    });

    // Back button
    const btnW = 220;
    const btnH = 44;
    const btnX = modalX + modalW - 32 - btnW * 0.5;
    const btnY = modalY + modalH - 40;

    const backButton = this.add
      .rectangle(btnX, btnY, btnW, btnH, COLORS.ironDark, 0.95)
      .setStrokeStyle(1.5, COLORS.brassBright, 0.9)
      .setInteractive({ useHandCursor: true });

    const backText = this.add
      .text(btnX, btnY, 'BACK [ESC]', {
        fontFamily: FONT_FAMILY,
        fontSize: '14px',
        fontStyle: 'bold',
        color: TEXT_COLORS.ochre,
        letterSpacing: 2,
      })
      .setOrigin(0.5)
      .setResolution(TEXT_RESOLUTION);

    backButton.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => {
      backButton.setFillStyle(COLORS.panelHover, 1);
      backText.setColor(TEXT_COLORS.parchment);
    });
    backButton.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
      backButton.setFillStyle(COLORS.ironDark, 0.95);
      backText.setColor(TEXT_COLORS.ochre);
    });
    backButton.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
      this.closeModal();
    });

    container.add([backButton, backText]);
    this.historyContainer = container;
  }

  private isMainRowSelectable(index: number): boolean {
    const row = this.menuRows[index];
    if (!row) {
      return false;
    }
    if (row.action === 'continueGame') {
      return this.saveRun !== null;
    }
    return true;
  }

  private refreshMainMenuVisuals(): void {
    if (!this.isMainRowSelectable(this.mainSelectedIndex)) {
      this.mainSelectedIndex = 0;
    }

    this.menuRows.forEach((row, idx) => {
      const selectable = this.isMainRowSelectable(idx);
      const selected = idx === this.mainSelectedIndex && selectable;

      if (row.action === 'continueGame') {
        if (this.saveRun) {
          const stageNum = Math.min(this.saveRun.stageIndex + 1, TOTAL_STAGES);
          row.statusText.setText(`[STAGE ${stageNum}/${TOTAL_STAGES} · SCORE ${this.saveRun.score}]`);
        } else {
          row.statusText.setText('[NO ACTIVE RUN]');
        }
      } else if (row.action === 'newGame') {
        row.statusText.setText('LAUNCH FROM SECTOR 01 // FRESH LOG');
      } else if (row.action === 'options') {
        row.statusText.setText(
          `SFX ${this.options.muted ? 'OFF' : 'ON'} · SHAKE ${this.options.screenShake ? 'ON' : 'OFF'}`,
        );
      } else if (row.action === 'history') {
        row.statusText.setText('ARCHIVE DOSSIER // RIG-09 "PENDULUM"');
      }

      if (!selectable) {
        row.hitArea.setFillStyle(0x141210, 0.55);
        row.hitArea.setStrokeStyle(1, 0x332d26, 0.6);
        if (row.hitArea.input) {
          row.hitArea.input.cursor = 'default';
        }
        row.accentBar.setVisible(false);
        row.indexText.setColor(TEXT_COLORS.dimmed);
        row.labelText.setColor(TEXT_COLORS.dimmed);
        row.statusText.setColor(TEXT_COLORS.dimmed);
        return;
      }

      if (row.hitArea.input) {
        row.hitArea.input.cursor = 'pointer';
      }

      if (selected) {
        row.hitArea.setFillStyle(COLORS.panelHover, 0.96);
        row.hitArea.setStrokeStyle(2, COLORS.brassBright, 1);
        row.accentBar.setVisible(true);
        row.accentBar.setFillStyle(COLORS.brassBright, 1);
        row.indexText.setColor(TEXT_COLORS.ochre);
        row.labelText.setColor(TEXT_COLORS.parchment);
        row.statusText.setColor(row.action === 'continueGame' ? TEXT_COLORS.mint : TEXT_COLORS.brass);
      } else {
        row.hitArea.setFillStyle(COLORS.ironDark, 0.72);
        row.hitArea.setStrokeStyle(1.5, COLORS.brassDark, 0.75);
        row.accentBar.setVisible(false);
        row.indexText.setColor(TEXT_COLORS.brass);
        row.labelText.setColor(TEXT_COLORS.parchment);
        row.statusText.setColor(TEXT_COLORS.parchmentMuted);
      }
    });
  }

  private refreshOptionsVisuals(): void {
    const selectedIndex =
      this.modalState.kind === 'options' ? this.modalState.selectedIndex : 0;

    this.optionRows.forEach((row, idx) => {
      const selected = idx === selectedIndex;

      switch (row.id) {
        case 'audio':
          row.valueText.setText(this.options.muted ? 'OFF' : 'ON');
          row.valueText.setColor(this.options.muted ? TEXT_COLORS.dimmed : TEXT_COLORS.mint);
          break;
        case 'screenShake':
          row.valueText.setText(this.options.screenShake ? 'ON' : 'OFF');
          row.valueText.setColor(
            this.options.screenShake ? TEXT_COLORS.mint : TEXT_COLORS.dimmed,
          );
          break;
        case 'clearSave':
          if (this.saveClearedNotice) {
            row.valueText.setText('CLEARED');
            row.valueText.setColor(TEXT_COLORS.ochre);
          } else if (this.saveRun) {
            row.valueText.setText(`STAGE ${this.saveRun.stageIndex + 1}/${TOTAL_STAGES}`);
            row.valueText.setColor(TEXT_COLORS.ochre);
          } else {
            row.valueText.setText('NONE');
            row.valueText.setColor(TEXT_COLORS.dimmed);
          }
          break;
        case 'back':
          row.valueText.setText('');
          break;
        default: {
          const _exhaustive: never = row.id;
          return _exhaustive;
        }
      }

      if (selected) {
        row.hitArea.setFillStyle(COLORS.panelHover, 1);
        row.hitArea.setStrokeStyle(2, COLORS.brassBright, 1);
        row.accentBar.setVisible(true);
        row.labelText.setColor(TEXT_COLORS.parchment);
      } else {
        row.hitArea.setFillStyle(COLORS.ironDark, 0.85);
        row.hitArea.setStrokeStyle(1.5, COLORS.brassDark, 0.8);
        row.accentBar.setVisible(false);
        row.labelText.setColor(TEXT_COLORS.parchmentMuted);
      }
    });
  }

  private syncModalVisibility(): void {
    this.optionsContainer?.setVisible(this.modalState.kind === 'options');
    this.historyContainer?.setVisible(this.modalState.kind === 'history');
  }

  private closeModal(): void {
    this.modalState = { kind: 'main' };
    this.saveClearedNotice = false;
    this.syncModalVisibility();
    this.refreshMainMenuVisuals();
  }

  private activateMainMenuAction(action: MainMenuAction): void {
    switch (action) {
      case 'newGame':
        clearSaveRun();
        this.scene.start('PlayScene', { stageIndex: 0 });
        return;
      case 'continueGame': {
        const currentSave = loadSaveRun();
        if (!currentSave) {
          this.saveRun = null;
          this.refreshMainMenuVisuals();
          return;
        }
        this.scene.start('PlayScene', { stageIndex: currentSave.stageIndex });
        return;
      }
      case 'options':
        this.saveClearedNotice = false;
        this.modalState = { kind: 'options', selectedIndex: 0 };
        this.refreshOptionsVisuals();
        this.syncModalVisibility();
        return;
      case 'history':
        this.modalState = { kind: 'history' };
        this.syncModalVisibility();
        return;
      default: {
        const _exhaustive: never = action;
        return _exhaustive;
      }
    }
  }

  private activateOptionRow(id: OptionRowId): void {
    switch (id) {
      case 'audio':
        this.options = { ...this.options, muted: !this.options.muted };
        saveOptions(this.options);
        this.refreshOptionsVisuals();
        this.refreshMainMenuVisuals();
        return;
      case 'screenShake':
        this.options = { ...this.options, screenShake: !this.options.screenShake };
        saveOptions(this.options);
        this.refreshOptionsVisuals();
        this.refreshMainMenuVisuals();
        return;
      case 'clearSave':
        clearSaveRun();
        this.saveRun = loadSaveRun();
        this.saveClearedNotice = true;
        this.refreshOptionsVisuals();
        this.refreshMainMenuVisuals();
        return;
      case 'back':
        this.closeModal();
        return;
      default: {
        const _exhaustive: never = id;
        return _exhaustive;
      }
    }
  }

  private stepMainSelection(delta: 1 | -1): void {
    const count = this.menuRows.length;
    if (count === 0) {
      return;
    }
    for (let step = 1; step <= count; step += 1) {
      const next = (this.mainSelectedIndex + delta * step + count) % count;
      if (this.isMainRowSelectable(next)) {
        this.mainSelectedIndex = next;
        this.refreshMainMenuVisuals();
        return;
      }
    }
  }

  private handleKeyDown(event: KeyboardEvent): void {
    const code = event.code;
    const isUp = code === 'ArrowUp' || code === 'KeyW';
    const isDown = code === 'ArrowDown' || code === 'KeyS';
    const isConfirm = code === 'Enter' || code === 'Space';
    const isEscape = code === 'Escape';

    if (isUp || isDown || isConfirm || isEscape) {
      event.preventDefault();
    }

    switch (this.modalState.kind) {
      case 'main': {
        if (isUp) {
          this.stepMainSelection(-1);
          return;
        }
        if (isDown) {
          this.stepMainSelection(1);
          return;
        }
        if (isConfirm) {
          const row = this.menuRows[this.mainSelectedIndex];
          if (row && this.isMainRowSelectable(this.mainSelectedIndex)) {
            this.activateMainMenuAction(row.action);
          }
        }
        return;
      }
      case 'options': {
        const count = this.optionRows.length;
        if (isEscape) {
          this.closeModal();
          return;
        }
        if (isUp && count > 0) {
          this.modalState = {
            kind: 'options',
            selectedIndex: (this.modalState.selectedIndex - 1 + count) % count,
          };
          this.refreshOptionsVisuals();
          return;
        }
        if (isDown && count > 0) {
          this.modalState = {
            kind: 'options',
            selectedIndex: (this.modalState.selectedIndex + 1) % count,
          };
          this.refreshOptionsVisuals();
          return;
        }
        if (isConfirm) {
          const row = this.optionRows[this.modalState.selectedIndex];
          if (row) {
            this.activateOptionRow(row.id);
          }
        }
        return;
      }
      case 'history': {
        if (isEscape || isConfirm) {
          this.closeModal();
        }
        return;
      }
      default: {
        const _exhaustive: never = this.modalState;
        return _exhaustive;
      }
    }
  }
}
