import {
  DEFAULT_LOCALE,
  DEFAULT_TOUCH_CONTROLS_MODE,
  isValidLocaleCode,
  parseTouchControlsMode,
  sanitizeLocaleCode,
  type TouchControlsMode,
} from '../i18n/types';

export interface SaveRunData {
  readonly stageIndex: number;
  readonly score: number;
  readonly updatedAt: number;
}

export interface GameOptions {
  readonly muted: boolean;
  readonly screenShake: boolean;
  readonly locale: string;
  readonly touchControls: TouchControlsMode;
  readonly tutorialPrompted: boolean;
}

export const DEFAULT_GAME_OPTIONS: GameOptions = {
  muted: false,
  screenShake: true,
  locale: DEFAULT_LOCALE,
  touchControls: DEFAULT_TOUCH_CONTROLS_MODE,
  tutorialPrompted: false,
};

const SAVE_RUN_KEY = 'pendulum:saveRun:v1';
const GAME_OPTIONS_KEY = 'pendulum:options:v1';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function isStorageLike(value: unknown): value is StorageLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    'getItem' in value &&
    'setItem' in value &&
    'removeItem' in value &&
    typeof value.getItem === 'function' &&
    typeof value.setItem === 'function' &&
    typeof value.removeItem === 'function'
  );
}

function getStorage(): StorageLike | null {
  try {
    if (!('localStorage' in globalThis)) {
      return null;
    }
    const candidate: unknown = globalThis.localStorage;
    return isStorageLike(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseSaveRun(raw: unknown): SaveRunData | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const { stageIndex, score, updatedAt } = raw;
  if (
    typeof stageIndex !== 'number' ||
    !Number.isInteger(stageIndex) ||
    stageIndex < 0 ||
    typeof score !== 'number' ||
    !Number.isFinite(score) ||
    score < 0 ||
    typeof updatedAt !== 'number' ||
    !Number.isFinite(updatedAt) ||
    updatedAt < 0
  ) {
    return null;
  }
  return { stageIndex, score, updatedAt };
}

function parseGameOptions(raw: unknown): GameOptions {
  if (!isPlainRecord(raw)) {
    return DEFAULT_GAME_OPTIONS;
  }
  return {
    muted: typeof raw.muted === 'boolean' ? raw.muted : DEFAULT_GAME_OPTIONS.muted,
    screenShake:
      typeof raw.screenShake === 'boolean'
        ? raw.screenShake
        : DEFAULT_GAME_OPTIONS.screenShake,
    locale: sanitizeLocaleCode(raw.locale),
    touchControls: parseTouchControlsMode(raw.touchControls),
    tutorialPrompted:
      typeof raw.tutorialPrompted === 'boolean'
        ? raw.tutorialPrompted
        : DEFAULT_GAME_OPTIONS.tutorialPrompted,
  };
}

export function loadSaveRun(): SaveRunData | null {
  const storage = getStorage();
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(SAVE_RUN_KEY);
    if (raw === null) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    return parseSaveRun(parsed);
  } catch {
    return null;
  }
}

export function saveRunProgress(data: SaveRunData): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  const validated = parseSaveRun(data);
  if (!validated) {
    return;
  }
  try {
    storage.setItem(SAVE_RUN_KEY, JSON.stringify(validated));
  } catch {
    // Ignore storage quota or security errors
  }
}

export function clearSaveRun(): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(SAVE_RUN_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function loadSavedLocale(): string | null {
  const storage = getStorage();
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(GAME_OPTIONS_KEY);
    if (raw === null) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainRecord(parsed) || !isValidLocaleCode(parsed.locale)) {
      return null;
    }
    return sanitizeLocaleCode(parsed.locale);
  } catch {
    return null;
  }
}

export function loadOptions(): GameOptions {
  const storage = getStorage();
  if (!storage) {
    return DEFAULT_GAME_OPTIONS;
  }
  try {
    const raw = storage.getItem(GAME_OPTIONS_KEY);
    if (raw === null) {
      return DEFAULT_GAME_OPTIONS;
    }
    const parsed: unknown = JSON.parse(raw);
    return parseGameOptions(parsed);
  } catch {
    return DEFAULT_GAME_OPTIONS;
  }
}

export function saveOptions(options: Partial<GameOptions>): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  const current = loadOptions();
  const existingLocale = loadSavedLocale();
  const nextLocale =
    options.locale !== undefined ? sanitizeLocaleCode(options.locale) : existingLocale;
  const next: Omit<GameOptions, 'locale'> & { readonly locale?: string } = {
    muted: typeof options.muted === 'boolean' ? options.muted : current.muted,
    screenShake:
      typeof options.screenShake === 'boolean' ? options.screenShake : current.screenShake,
    ...(nextLocale !== null ? { locale: nextLocale } : {}),
    touchControls:
      options.touchControls !== undefined
        ? parseTouchControlsMode(options.touchControls)
        : current.touchControls,
    tutorialPrompted:
      typeof options.tutorialPrompted === 'boolean'
        ? options.tutorialPrompted
        : current.tutorialPrompted,
  };
  try {
    storage.setItem(GAME_OPTIONS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or security errors
  }
}
