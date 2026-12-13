import {
  MAX_ASTEROID_DENSITY,
  MAX_OOB_EXTRA_MARGIN,
  MAX_SCROLL_SPEED_SCALE,
  MIN_ASTEROID_DENSITY,
  MIN_OOB_EXTRA_MARGIN,
  MIN_SCROLL_SPEED_SCALE,
} from '../game/config';
import type { DevParams } from '../game/types';

export interface DevPanelMeta {
  readonly asteroidCount: number;
  readonly effectiveScrollSpeed: number;
}

export interface DevPanelOptions {
  readonly initialParams: DevParams;
  readonly onChange: (patch: Partial<DevParams>) => void;
  readonly onReset: () => void;
}

const PROPAGATION_EVENTS: readonly (keyof HTMLElementEventMap)[] = [
  'pointerdown',
  'mousedown',
  'mouseup',
  'click',
  'contextmenu',
  'keydown',
  'keyup',
];

function createSliderRow(config: {
  readonly id: string;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: number;
  readonly onInput: (value: number) => void;
}): {
  readonly row: HTMLDivElement;
  readonly input: HTMLInputElement;
  readonly readout: HTMLSpanElement;
} {
  const row = document.createElement('div');
  row.className = 'dev-panel-row';

  const header = document.createElement('div');
  header.className = 'dev-panel-row-header';

  const labelEl = document.createElement('label');
  labelEl.className = 'dev-panel-label';
  labelEl.htmlFor = config.id;
  labelEl.textContent = config.label;

  const readout = document.createElement('span');
  readout.className = 'dev-panel-readout';

  header.append(labelEl, readout);

  const input = document.createElement('input');
  input.type = 'range';
  input.id = config.id;
  input.className = 'dev-panel-slider';
  input.min = String(config.min);
  input.max = String(config.max);
  input.step = String(config.step);
  input.value = String(config.value);

  input.addEventListener('input', () => {
    const parsed = Number.parseFloat(input.value);
    if (Number.isFinite(parsed)) {
      config.onInput(parsed);
    }
  });

  row.append(header, input);
  return { row, input, readout };
}

export class DevPanel {
  private readonly root: HTMLDivElement | null;
  private readonly toggleButton: HTMLButtonElement | null;
  private readonly panelBody: HTMLDivElement | null;
  private readonly densityInput: HTMLInputElement | null;
  private readonly densityReadout: HTMLSpanElement | null;
  private readonly oobInput: HTMLInputElement | null;
  private readonly oobReadout: HTMLSpanElement | null;
  private readonly scrollInput: HTMLInputElement | null;
  private readonly scrollReadout: HTMLSpanElement | null;

  private open = false;
  private lastDensityText = '';
  private lastOobText = '';
  private lastScrollText = '';

  constructor(options: DevPanelOptions) {
    if (typeof document === 'undefined' || !document.body) {
      this.root = null;
      this.toggleButton = null;
      this.panelBody = null;
      this.densityInput = null;
      this.densityReadout = null;
      this.oobInput = null;
      this.oobReadout = null;
      this.scrollInput = null;
      this.scrollReadout = null;
      return;
    }

    const root = document.createElement('div');
    root.className = 'dev-panel-root';

    for (const eventName of PROPAGATION_EVENTS) {
      root.addEventListener(eventName, (event) => {
        event.stopPropagation();
        if (eventName === 'contextmenu') {
          event.preventDefault();
        }
      });
    }

    const toggleButton = document.createElement('button');
    toggleButton.type = 'button';
    toggleButton.id = 'dev-panel-toggle';
    toggleButton.className = 'dev-panel-toggle';
    toggleButton.textContent = 'DEV';
    toggleButton.setAttribute('aria-expanded', 'false');
    toggleButton.setAttribute('aria-controls', 'dev-panel');
    toggleButton.addEventListener('click', () => {
      this.toggle();
      toggleButton.blur();
    });

    const panelBody = document.createElement('div');
    panelBody.id = 'dev-panel';
    panelBody.className = 'dev-panel-body';
    panelBody.hidden = true;

    const title = document.createElement('div');
    title.className = 'dev-panel-title';
    title.textContent = 'DEV PARAMETERS';

    const densityRow = createSliderRow({
      id: 'dev-asteroid-density',
      label: 'Asteroid Density',
      min: MIN_ASTEROID_DENSITY,
      max: MAX_ASTEROID_DENSITY,
      step: 0.25,
      value: options.initialParams.asteroidDensity,
      onInput: (asteroidDensity) => {
        options.onChange({ asteroidDensity });
      },
    });

    const oobRow = createSliderRow({
      id: 'dev-oob-margin',
      label: 'Extra OOB Margin',
      min: MIN_OOB_EXTRA_MARGIN,
      max: MAX_OOB_EXTRA_MARGIN,
      step: 10,
      value: options.initialParams.oobExtraMargin,
      onInput: (oobExtraMargin) => {
        options.onChange({ oobExtraMargin });
      },
    });

    const scrollRow = createSliderRow({
      id: 'dev-scroll-speed',
      label: 'Scroll Speed Scale',
      min: MIN_SCROLL_SPEED_SCALE,
      max: MAX_SCROLL_SPEED_SCALE,
      step: 0.1,
      value: options.initialParams.scrollSpeedScale,
      onInput: (scrollSpeedScale) => {
        options.onChange({ scrollSpeedScale });
      },
    });

    const resetButton = document.createElement('button');
    resetButton.type = 'button';
    resetButton.id = 'dev-reset-defaults';
    resetButton.className = 'dev-panel-reset';
    resetButton.textContent = 'Reset Defaults';
    resetButton.addEventListener('click', () => {
      options.onReset();
      resetButton.blur();
    });

    panelBody.append(title, densityRow.row, oobRow.row, scrollRow.row, resetButton);
    root.append(toggleButton, panelBody);
    document.body.append(root);

    this.root = root;
    this.toggleButton = toggleButton;
    this.panelBody = panelBody;
    this.densityInput = densityRow.input;
    this.densityReadout = densityRow.readout;
    this.oobInput = oobRow.input;
    this.oobReadout = oobRow.readout;
    this.scrollInput = scrollRow.input;
    this.scrollReadout = scrollRow.readout;
  }

  toggle(): void {
    this.open = !this.open;
    if (this.panelBody) {
      this.panelBody.hidden = !this.open;
    }
    if (this.toggleButton) {
      this.toggleButton.setAttribute('aria-expanded', String(this.open));
      this.toggleButton.classList.toggle('is-open', this.open);
    }
    if (!this.open && this.root && document.activeElement instanceof HTMLElement && this.root.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }

  isOpen(): boolean {
    return this.open;
  }

  sync(params: DevParams, meta: DevPanelMeta): void {
    if (
      !this.densityInput ||
      !this.densityReadout ||
      !this.oobInput ||
      !this.oobReadout ||
      !this.scrollInput ||
      !this.scrollReadout
    ) {
      return;
    }

    if (Math.abs(Number.parseFloat(this.densityInput.value) - params.asteroidDensity) > 1e-6) {
      this.densityInput.value = String(params.asteroidDensity);
    }
    const densityText = `${params.asteroidDensity.toFixed(2)}x · ${meta.asteroidCount}`;
    if (densityText !== this.lastDensityText) {
      this.lastDensityText = densityText;
      this.densityReadout.textContent = densityText;
    }

    if (Math.abs(Number.parseFloat(this.oobInput.value) - params.oobExtraMargin) > 1e-6) {
      this.oobInput.value = String(params.oobExtraMargin);
    }
    const oobText = `+${Math.round(params.oobExtraMargin)} px`;
    if (oobText !== this.lastOobText) {
      this.lastOobText = oobText;
      this.oobReadout.textContent = oobText;
    }

    if (Math.abs(Number.parseFloat(this.scrollInput.value) - params.scrollSpeedScale) > 1e-6) {
      this.scrollInput.value = String(params.scrollSpeedScale);
    }
    const scrollText = `${params.scrollSpeedScale.toFixed(1)}x · ${Math.round(meta.effectiveScrollSpeed)} px/s`;
    if (scrollText !== this.lastScrollText) {
      this.lastScrollText = scrollText;
      this.scrollReadout.textContent = scrollText;
    }
  }

  destroy(): void {
    this.root?.remove();
  }
}
