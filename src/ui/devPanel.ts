import {
  MAX_ASTEROID_DENSITY,
  MAX_CHAIN_DISABLE_MS,
  MAX_ENEMY_DENSITY,
  MAX_HOOK_MAX_CHAIN_LENGTH,
  MAX_HOOK_REEL_SPEED,
  MAX_HOOK_REPAIR_TIME_MS,
  MAX_HOOK_RETRACT_TIME_MS,
  MAX_OVERLOAD_EXPLOSION_RATIO,
  MAX_PROJECTILE_SPEED_SCALE,
  MAX_SCROLL_SPEED_SCALE,
  MIN_ASTEROID_DENSITY,
  MIN_CHAIN_DISABLE_MS,
  MIN_ENEMY_DENSITY,
  MIN_HOOK_MAX_CHAIN_LENGTH,
  MIN_HOOK_REEL_SPEED,
  MIN_HOOK_REPAIR_TIME_MS,
  MIN_HOOK_RETRACT_TIME_MS,
  MIN_OVERLOAD_EXPLOSION_RATIO,
  MIN_PROJECTILE_SPEED_SCALE,
  MIN_SCROLL_SPEED_SCALE,
} from '../game/config';
import { saveOptions } from '../game/storage';
import type { DevParams } from '../game/types';
import type { TranslationKey } from '../i18n/defaultEn';
import { i18n } from '../i18n/i18n';

export interface DevPanelMeta {
  readonly asteroidCount: number;
  readonly enemyCount: number;
  readonly effectiveScrollSpeed: number;
  readonly effectiveProjectileSpeed: number;
}

export interface DevPanelOptions {
  readonly initialParams: DevParams;
  readonly initialMuted: boolean;
  readonly onChange: (patch: Partial<DevParams>) => void;
  readonly onReset: () => void;
  readonly onToggleMute: () => void;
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
  readonly labelEl: HTMLLabelElement;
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
  return { row, labelEl, input, readout };
}

interface LocalizedElement {
  readonly element: HTMLElement;
  readonly key: TranslationKey;
}

export class DevPanel {
  private readonly root: HTMLDivElement | null;
  private readonly toggleButton: HTMLButtonElement | null;
  private readonly panelBody: HTMLDivElement | null;
  private readonly languageSelect: HTMLSelectElement | null;
  private readonly sfxToggleButton: HTMLButtonElement | null;
  private readonly densityInput: HTMLInputElement | null;
  private readonly densityReadout: HTMLSpanElement | null;
  private readonly enemyInput: HTMLInputElement | null;
  private readonly enemyReadout: HTMLSpanElement | null;
  private readonly hookChainLengthInput: HTMLInputElement | null;
  private readonly hookChainLengthReadout: HTMLSpanElement | null;
  private readonly hookReelInput: HTMLInputElement | null;
  private readonly hookReelReadout: HTMLSpanElement | null;
  private readonly hookRetractInput: HTMLInputElement | null;
  private readonly hookRetractReadout: HTMLSpanElement | null;
  private readonly hookRepairInput: HTMLInputElement | null;
  private readonly hookRepairReadout: HTMLSpanElement | null;
  private readonly projectileSpeedInput: HTMLInputElement | null;
  private readonly projectileSpeedReadout: HTMLSpanElement | null;
  private readonly scrollInput: HTMLInputElement | null;
  private readonly scrollReadout: HTMLSpanElement | null;
  private readonly chainDisableInput: HTMLInputElement | null;
  private readonly chainDisableReadout: HTMLSpanElement | null;
  private readonly overloadExplosionInput: HTMLInputElement | null;
  private readonly overloadExplosionReadout: HTMLSpanElement | null;
  private readonly localizedElements: readonly LocalizedElement[];
  private readonly unsubscribeI18n: (() => void) | null;

  private open = false;
  private muted: boolean;
  private lastDensityText = '';
  private lastEnemyText = '';
  private lastHookChainLengthText = '';
  private lastHookReelText = '';
  private lastHookRetractText = '';
  private lastHookRepairText = '';
  private lastProjectileSpeedText = '';
  private lastScrollText = '';
  private lastChainDisableText = '';
  private lastOverloadExplosionText = '';

  constructor(options: DevPanelOptions) {
    this.muted = options.initialMuted;
    if (typeof document === 'undefined' || !document.body) {
      this.root = null;
      this.toggleButton = null;
      this.panelBody = null;
      this.languageSelect = null;
      this.sfxToggleButton = null;
      this.densityInput = null;
      this.densityReadout = null;
      this.enemyInput = null;
      this.enemyReadout = null;
      this.hookChainLengthInput = null;
      this.hookChainLengthReadout = null;
      this.hookReelInput = null;
      this.hookReelReadout = null;
      this.hookRetractInput = null;
      this.hookRetractReadout = null;
      this.hookRepairInput = null;
      this.hookRepairReadout = null;
      this.projectileSpeedInput = null;
      this.projectileSpeedReadout = null;
      this.scrollInput = null;
      this.scrollReadout = null;
      this.chainDisableInput = null;
      this.chainDisableReadout = null;
      this.overloadExplosionInput = null;
      this.overloadExplosionReadout = null;
      this.localizedElements = [];
      this.unsubscribeI18n = null;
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
    toggleButton.textContent = i18n.t('dev.toggle');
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
    title.textContent = i18n.t('dev.title');

    const languageRow = document.createElement('div');
    languageRow.className = 'dev-panel-row';

    const languageHeader = document.createElement('div');
    languageHeader.className = 'dev-panel-row-header';

    const languageLabel = document.createElement('label');
    languageLabel.className = 'dev-panel-label';
    languageLabel.htmlFor = 'dev-language';
    languageLabel.textContent = i18n.t('dev.language');

    languageHeader.append(languageLabel);

    const languageSelect = document.createElement('select');
    languageSelect.id = 'dev-language';
    languageSelect.className = 'dev-panel-select';
    languageSelect.addEventListener('change', () => {
      const nextLocale = languageSelect.value;
      saveOptions({ locale: nextLocale });
      void i18n.setLocale(nextLocale);
      languageSelect.blur();
    });

    languageRow.append(languageHeader, languageSelect);

    const sfxRow = document.createElement('div');
    sfxRow.className = 'dev-panel-row';

    const sfxHeader = document.createElement('div');
    sfxHeader.className = 'dev-panel-row-header';

    const sfxLabel = document.createElement('label');
    sfxLabel.className = 'dev-panel-label';
    sfxLabel.htmlFor = 'dev-sfx-toggle';
    sfxLabel.textContent = i18n.t('dev.sfx');

    sfxHeader.append(sfxLabel);

    const sfxToggleButton = document.createElement('button');
    sfxToggleButton.type = 'button';
    sfxToggleButton.id = 'dev-sfx-toggle';
    sfxToggleButton.className = 'dev-panel-reset';
    sfxToggleButton.addEventListener('click', () => {
      options.onToggleMute();
      sfxToggleButton.blur();
    });

    sfxRow.append(sfxHeader, sfxToggleButton);

    const densityRow = createSliderRow({
      id: 'dev-asteroid-density',
      label: i18n.t('dev.asteroidDensity'),
      min: MIN_ASTEROID_DENSITY,
      max: MAX_ASTEROID_DENSITY,
      step: 0.25,
      value: options.initialParams.asteroidDensity,
      onInput: (asteroidDensity) => {
        options.onChange({ asteroidDensity });
      },
    });

    const enemyRow = createSliderRow({
      id: 'dev-enemy-density',
      label: i18n.t('dev.enemyCount'),
      min: MIN_ENEMY_DENSITY,
      max: MAX_ENEMY_DENSITY,
      step: 0.25,
      value: options.initialParams.enemyDensity,
      onInput: (enemyDensity) => {
        options.onChange({ enemyDensity });
      },
    });

    const hookChainLengthRow = createSliderRow({
      id: 'dev-hook-chain-length',
      label: i18n.t('dev.hookChainLength'),
      min: MIN_HOOK_MAX_CHAIN_LENGTH,
      max: MAX_HOOK_MAX_CHAIN_LENGTH,
      step: 10,
      value: options.initialParams.hookMaxChainLength,
      onInput: (hookMaxChainLength) => {
        options.onChange({ hookMaxChainLength });
      },
    });

    const hookReelRow = createSliderRow({
      id: 'dev-hook-reel-speed',
      label: i18n.t('dev.hookHoldSpeed'),
      min: MIN_HOOK_REEL_SPEED,
      max: MAX_HOOK_REEL_SPEED,
      step: 10,
      value: options.initialParams.hookReelSpeed,
      onInput: (hookReelSpeed) => {
        options.onChange({ hookReelSpeed });
      },
    });

    const hookRetractRow = createSliderRow({
      id: 'dev-hook-retract-time',
      label: i18n.t('dev.hookRetractTime'),
      min: MIN_HOOK_RETRACT_TIME_MS,
      max: MAX_HOOK_RETRACT_TIME_MS,
      step: 20,
      value: options.initialParams.hookRetractTimeMs,
      onInput: (hookRetractTimeMs) => {
        options.onChange({ hookRetractTimeMs });
      },
    });

    const hookRepairRow = createSliderRow({
      id: 'dev-hook-repair-time',
      label: i18n.t('dev.hookRepairTime'),
      min: MIN_HOOK_REPAIR_TIME_MS,
      max: MAX_HOOK_REPAIR_TIME_MS,
      step: 250,
      value: options.initialParams.hookRepairTimeMs,
      onInput: (hookRepairTimeMs) => {
        options.onChange({ hookRepairTimeMs });
      },
    });

    const projectileSpeedRow = createSliderRow({
      id: 'dev-projectile-speed',
      label: i18n.t('dev.projectileSpeed'),
      min: MIN_PROJECTILE_SPEED_SCALE,
      max: MAX_PROJECTILE_SPEED_SCALE,
      step: 0.1,
      value: options.initialParams.projectileSpeedScale,
      onInput: (projectileSpeedScale) => {
        options.onChange({ projectileSpeedScale });
      },
    });

    const scrollRow = createSliderRow({
      id: 'dev-scroll-speed',
      label: i18n.t('dev.scrollSpeedScale'),
      min: MIN_SCROLL_SPEED_SCALE,
      max: MAX_SCROLL_SPEED_SCALE,
      step: 0.1,
      value: options.initialParams.scrollSpeedScale,
      onInput: (scrollSpeedScale) => {
        options.onChange({ scrollSpeedScale });
      },
    });

    const chainDisableRow = createSliderRow({
      id: 'dev-chain-disable',
      label: i18n.t('dev.chainDisable'),
      min: MIN_CHAIN_DISABLE_MS,
      max: MAX_CHAIN_DISABLE_MS,
      step: 100,
      value: options.initialParams.chainDisableMs,
      onInput: (chainDisableMs) => {
        options.onChange({ chainDisableMs });
      },
    });

    const overloadExplosionRow = createSliderRow({
      id: 'dev-overload-explosion-ratio',
      label: i18n.t('dev.overloadExplosionRatio'),
      min: MIN_OVERLOAD_EXPLOSION_RATIO,
      max: MAX_OVERLOAD_EXPLOSION_RATIO,
      step: 0.05,
      value: options.initialParams.overloadExplosionRatio,
      onInput: (overloadExplosionRatio) => {
        options.onChange({ overloadExplosionRatio });
      },
    });

    const resetButton = document.createElement('button');
    resetButton.type = 'button';
    resetButton.id = 'dev-reset-defaults';
    resetButton.className = 'dev-panel-reset';
    resetButton.textContent = i18n.t('dev.resetDefaults');
    resetButton.addEventListener('click', () => {
      options.onReset();
      resetButton.blur();
    });

    panelBody.append(
      title,
      languageRow,
      sfxRow,
      densityRow.row,
      enemyRow.row,
      hookChainLengthRow.row,
      hookReelRow.row,
      hookRetractRow.row,
      hookRepairRow.row,
      projectileSpeedRow.row,
      scrollRow.row,
      chainDisableRow.row,
      overloadExplosionRow.row,
      resetButton,
    );
    root.append(toggleButton, panelBody);
    document.body.append(root);

    this.root = root;
    this.toggleButton = toggleButton;
    this.panelBody = panelBody;
    this.languageSelect = languageSelect;
    this.sfxToggleButton = sfxToggleButton;
    this.densityInput = densityRow.input;
    this.densityReadout = densityRow.readout;
    this.enemyInput = enemyRow.input;
    this.enemyReadout = enemyRow.readout;
    this.hookChainLengthInput = hookChainLengthRow.input;
    this.hookChainLengthReadout = hookChainLengthRow.readout;
    this.hookReelInput = hookReelRow.input;
    this.hookReelReadout = hookReelRow.readout;
    this.hookRetractInput = hookRetractRow.input;
    this.hookRetractReadout = hookRetractRow.readout;
    this.hookRepairInput = hookRepairRow.input;
    this.hookRepairReadout = hookRepairRow.readout;
    this.projectileSpeedInput = projectileSpeedRow.input;
    this.projectileSpeedReadout = projectileSpeedRow.readout;
    this.scrollInput = scrollRow.input;
    this.scrollReadout = scrollRow.readout;
    this.chainDisableInput = chainDisableRow.input;
    this.chainDisableReadout = chainDisableRow.readout;
    this.overloadExplosionInput = overloadExplosionRow.input;
    this.overloadExplosionReadout = overloadExplosionRow.readout;
    this.localizedElements = [
      { element: toggleButton, key: 'dev.toggle' },
      { element: title, key: 'dev.title' },
      { element: languageLabel, key: 'dev.language' },
      { element: sfxLabel, key: 'dev.sfx' },
      { element: densityRow.labelEl, key: 'dev.asteroidDensity' },
      { element: enemyRow.labelEl, key: 'dev.enemyCount' },
      { element: hookChainLengthRow.labelEl, key: 'dev.hookChainLength' },
      { element: hookReelRow.labelEl, key: 'dev.hookHoldSpeed' },
      { element: hookRetractRow.labelEl, key: 'dev.hookRetractTime' },
      { element: hookRepairRow.labelEl, key: 'dev.hookRepairTime' },
      { element: projectileSpeedRow.labelEl, key: 'dev.projectileSpeed' },
      { element: scrollRow.labelEl, key: 'dev.scrollSpeedScale' },
      { element: chainDisableRow.labelEl, key: 'dev.chainDisable' },
      { element: overloadExplosionRow.labelEl, key: 'dev.overloadExplosionRatio' },
      { element: resetButton, key: 'dev.resetDefaults' },
    ];
    this.syncLanguageSelect();
    this.updateSfxButton();
    this.unsubscribeI18n = i18n.onChange(() => {
      this.refreshLabels();
    });
  }

  private updateSfxButton(): void {
    if (!this.sfxToggleButton) {
      return;
    }
    this.sfxToggleButton.textContent = i18n.t(this.muted ? 'dev.sfxOff' : 'dev.sfxOn');
    this.sfxToggleButton.setAttribute('aria-pressed', String(!this.muted));
    this.sfxToggleButton.style.color = this.muted ? '#f87171' : '#99d6c8';
    this.sfxToggleButton.style.borderColor = this.muted ? '#993d35' : '#8f7244';
  }

  syncMute(muted: boolean): void {
    this.muted = muted;
    this.updateSfxButton();
  }

  private syncLanguageSelect(): void {
    if (!this.languageSelect) {
      return;
    }
    const locales = i18n.getAvailableLocales();
    const activeLocale = i18n.getLocale();
    this.languageSelect.textContent = '';
    for (const entry of locales) {
      const option = document.createElement('option');
      option.value = entry.code;
      option.textContent = entry.label;
      this.languageSelect.append(option);
    }
    if (!locales.some((entry) => entry.code === activeLocale)) {
      const fallbackOption = document.createElement('option');
      fallbackOption.value = activeLocale;
      fallbackOption.textContent = i18n.getLocaleLabel(activeLocale);
      this.languageSelect.append(fallbackOption);
    }
    this.languageSelect.value = activeLocale;
  }

  refreshLabels(): void {
    for (const item of this.localizedElements) {
      item.element.textContent = i18n.t(item.key);
    }
    this.syncLanguageSelect();
    this.updateSfxButton();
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
      !this.enemyInput ||
      !this.enemyReadout ||
      !this.hookChainLengthInput ||
      !this.hookChainLengthReadout ||
      !this.hookReelInput ||
      !this.hookReelReadout ||
      !this.hookRetractInput ||
      !this.hookRetractReadout ||
      !this.hookRepairInput ||
      !this.hookRepairReadout ||
      !this.projectileSpeedInput ||
      !this.projectileSpeedReadout ||
      !this.scrollInput ||
      !this.scrollReadout ||
      !this.chainDisableInput ||
      !this.chainDisableReadout ||
      !this.overloadExplosionInput ||
      !this.overloadExplosionReadout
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

    if (Math.abs(Number.parseFloat(this.enemyInput.value) - params.enemyDensity) > 1e-6) {
      this.enemyInput.value = String(params.enemyDensity);
    }
    const enemyText = `${params.enemyDensity.toFixed(2)}x · ${meta.enemyCount}`;
    if (enemyText !== this.lastEnemyText) {
      this.lastEnemyText = enemyText;
      this.enemyReadout.textContent = enemyText;
    }

    if (
      Math.abs(Number.parseFloat(this.hookChainLengthInput.value) - params.hookMaxChainLength) >
      1e-6
    ) {
      this.hookChainLengthInput.value = String(params.hookMaxChainLength);
    }
    const hookChainLengthText = `${Math.round(params.hookMaxChainLength)} px`;
    if (hookChainLengthText !== this.lastHookChainLengthText) {
      this.lastHookChainLengthText = hookChainLengthText;
      this.hookChainLengthReadout.textContent = hookChainLengthText;
    }

    if (Math.abs(Number.parseFloat(this.hookReelInput.value) - params.hookReelSpeed) > 1e-6) {
      this.hookReelInput.value = String(params.hookReelSpeed);
    }
    const hookReelText = `${Math.round(params.hookReelSpeed)} px/s`;
    if (hookReelText !== this.lastHookReelText) {
      this.lastHookReelText = hookReelText;
      this.hookReelReadout.textContent = hookReelText;
    }

    if (
      Math.abs(Number.parseFloat(this.hookRetractInput.value) - params.hookRetractTimeMs) > 1e-6
    ) {
      this.hookRetractInput.value = String(params.hookRetractTimeMs);
    }
    const hookRetractText = `${(params.hookRetractTimeMs / 1000).toFixed(2)}s`;
    if (hookRetractText !== this.lastHookRetractText) {
      this.lastHookRetractText = hookRetractText;
      this.hookRetractReadout.textContent = hookRetractText;
    }

    if (Math.abs(Number.parseFloat(this.hookRepairInput.value) - params.hookRepairTimeMs) > 1e-6) {
      this.hookRepairInput.value = String(params.hookRepairTimeMs);
    }
    const hookRepairText = `${(params.hookRepairTimeMs / 1000).toFixed(2)}s`;
    if (hookRepairText !== this.lastHookRepairText) {
      this.lastHookRepairText = hookRepairText;
      this.hookRepairReadout.textContent = hookRepairText;
    }

    if (
      Math.abs(Number.parseFloat(this.projectileSpeedInput.value) - params.projectileSpeedScale) >
      1e-6
    ) {
      this.projectileSpeedInput.value = String(params.projectileSpeedScale);
    }
    const projectileSpeedText = `${params.projectileSpeedScale.toFixed(1)}x · ${Math.round(meta.effectiveProjectileSpeed)} px/s`;
    if (projectileSpeedText !== this.lastProjectileSpeedText) {
      this.lastProjectileSpeedText = projectileSpeedText;
      this.projectileSpeedReadout.textContent = projectileSpeedText;
    }

    if (Math.abs(Number.parseFloat(this.scrollInput.value) - params.scrollSpeedScale) > 1e-6) {
      this.scrollInput.value = String(params.scrollSpeedScale);
    }
    const scrollText = `${params.scrollSpeedScale.toFixed(1)}x · ${Math.round(meta.effectiveScrollSpeed)} px/s`;
    if (scrollText !== this.lastScrollText) {
      this.lastScrollText = scrollText;
      this.scrollReadout.textContent = scrollText;
    }

    if (Math.abs(Number.parseFloat(this.chainDisableInput.value) - params.chainDisableMs) > 1e-6) {
      this.chainDisableInput.value = String(params.chainDisableMs);
    }
    const chainDisableText = `${(params.chainDisableMs / 1000).toFixed(1)}s`;
    if (chainDisableText !== this.lastChainDisableText) {
      this.lastChainDisableText = chainDisableText;
      this.chainDisableReadout.textContent = chainDisableText;
    }

    if (
      Math.abs(
        Number.parseFloat(this.overloadExplosionInput.value) - params.overloadExplosionRatio,
      ) > 1e-6
    ) {
      this.overloadExplosionInput.value = String(params.overloadExplosionRatio);
    }
    const overloadExplosionText = `${params.overloadExplosionRatio.toFixed(2)}x`;
    if (overloadExplosionText !== this.lastOverloadExplosionText) {
      this.lastOverloadExplosionText = overloadExplosionText;
      this.overloadExplosionReadout.textContent = overloadExplosionText;
    }
  }

  destroy(): void {
    this.unsubscribeI18n?.();
    this.root?.remove();
  }
}
