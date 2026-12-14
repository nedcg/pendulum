export const DEFAULT_LOCALE = 'en' as const;

export type TouchControlsMode = 'auto' | 'on' | 'off';

export const DEFAULT_TOUCH_CONTROLS_MODE: TouchControlsMode = 'auto';

export interface LocaleEntry {
  readonly code: string;
  readonly label: string;
}

export interface HistorySection {
  readonly heading: string;
  readonly body: string;
}

export interface HistoryDossier {
  readonly title: string;
  readonly subtitle: string;
  readonly sections: readonly HistorySection[];
}

export interface BossStoryDocument {
  readonly title: string;
  readonly lines: readonly string[];
}

export interface EpilogueDocument {
  readonly title: string;
  readonly lines: readonly string[];
}

export interface StoryContentBundle {
  readonly locale: string;
  readonly history: HistoryDossier;
  readonly bossRig04: BossStoryDocument;
  readonly epilogue: EpilogueDocument;
}

export type TranslationParams = Readonly<Record<string, string | number>>;

const LOCALE_CODE_PATTERN = /^[a-z]{2,8}(?:-[a-z0-9]{2,8})*$/i;

export function isValidLocaleCode(value: unknown): value is string {
  return typeof value === 'string' && LOCALE_CODE_PATTERN.test(value.trim());
}

export function sanitizeLocaleCode(value: unknown): string {
  if (!isValidLocaleCode(value)) {
    return DEFAULT_LOCALE;
  }
  return value.trim().toLowerCase();
}

export function isTouchControlsMode(value: unknown): value is TouchControlsMode {
  return value === 'auto' || value === 'on' || value === 'off';
}

export function parseTouchControlsMode(value: unknown): TouchControlsMode {
  return isTouchControlsMode(value) ? value : DEFAULT_TOUCH_CONTROLS_MODE;
}
