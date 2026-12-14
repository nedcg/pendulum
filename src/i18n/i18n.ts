import {
  DEFAULT_EN_MESSAGES,
  DEFAULT_EN_STORY_CONTENT,
  DEFAULT_LOCALES,
  type TranslationKey,
} from './defaultEn';
import {
  parseBossStoryMarkdown,
  parseEpilogueMarkdown,
  parseHistoryDossierMarkdown,
} from './markdown';
import {
  DEFAULT_LOCALE,
  isValidLocaleCode,
  sanitizeLocaleCode,
  type LocaleEntry,
  type StoryContentBundle,
  type TranslationParams,
} from './types';

export interface LoadOptions {
  readonly baseUrl?: string;
  readonly fetchImpl?: typeof fetch;
  readonly search?: string;
}

export interface ResolveInitialLocaleOptions {
  readonly search?: string;
  readonly browserLanguages?: readonly string[];
  readonly availableLocales?: readonly LocaleEntry[];
}

export interface InitOptions extends LoadOptions {
  readonly browserLanguages?: readonly string[];
}

type MessageCatalog = Record<TranslationKey, string>;

const PLACEHOLDER_PATTERN = /\{([a-zA-Z0-9_]+)\}/g;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getLocationSearch(search?: string): string {
  if (search !== undefined) {
    return search;
  }
  if (typeof globalThis !== 'undefined' && 'location' in globalThis) {
    const loc = globalThis.location;
    if (loc && typeof loc.search === 'string') {
      return loc.search;
    }
  }
  return '';
}

function sanitizeBaseUrl(candidate: string | null | undefined): string {
  if (!candidate) {
    return '.';
  }
  const trimmed = candidate.trim();
  if (trimmed.length === 0) {
    return '.';
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return '.';
      }
      return parsed.toString().replace(/\/+$/, '');
    } catch {
      return '.';
    }
  }
  if (trimmed.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return '.';
  }
  const stripped = trimmed.replace(/\/+$/, '');
  return stripped.length > 0 ? stripped : '.';
}

export function interpolate(template: string, params?: TranslationParams): string {
  if (!params) {
    return template;
  }
  return template.replace(PLACEHOLDER_PATTERN, (match, key: string) => {
    if (Object.prototype.hasOwnProperty.call(params, key)) {
      const value = params[key];
      return value !== undefined ? String(value) : match;
    }
    return match;
  });
}

export function resolveBaseUrl(search?: string): string {
  const rawSearch = getLocationSearch(search);
  if (rawSearch.length === 0) {
    return '.';
  }
  const params = new URLSearchParams(rawSearch);
  return sanitizeBaseUrl(params.get('contentBase'));
}

function readNavigatorLanguages(): readonly string[] {
  if (typeof globalThis === 'undefined' || !('navigator' in globalThis)) {
    return [];
  }
  const nav = globalThis.navigator;
  if (!nav) {
    return [];
  }
  if (Array.isArray(nav.languages) && nav.languages.length > 0) {
    return nav.languages.filter((lang): lang is string => typeof lang === 'string');
  }
  if (typeof nav.language === 'string' && nav.language.length > 0) {
    return [nav.language];
  }
  return [];
}

export function matchBrowserLocale(
  browserLanguages: readonly string[],
  availableLocales: readonly LocaleEntry[],
): string {
  const availableCodes = availableLocales.map((entry) => sanitizeLocaleCode(entry.code));

  for (const rawCandidate of browserLanguages) {
    const normalized = rawCandidate.trim().replace(/_/g, '-');
    if (!isValidLocaleCode(normalized)) {
      continue;
    }
    const lower = normalized.toLowerCase();

    if (availableCodes.includes(lower)) {
      return lower;
    }

    const base = lower.split('-')[0];
    if (base) {
      if (availableCodes.includes(base)) {
        return base;
      }

      const regionalMatch = availableCodes.find((code) => code.startsWith(`${base}-`));
      if (regionalMatch !== undefined) {
        return regionalMatch;
      }
    }
  }

  return DEFAULT_LOCALE;
}

export function resolveInitialLocale(
  savedLocale: string | null,
  options?: string | ResolveInitialLocaleOptions,
): string {
  const resolvedOptions: ResolveInitialLocaleOptions =
    typeof options === 'string' ? { search: options } : (options ?? {});

  const rawSearch = getLocationSearch(resolvedOptions.search);
  if (rawSearch.length > 0) {
    const params = new URLSearchParams(rawSearch);
    const queryLang = params.get('lang');
    if (queryLang !== null && isValidLocaleCode(queryLang)) {
      return sanitizeLocaleCode(queryLang);
    }
  }

  if (savedLocale !== null) {
    return sanitizeLocaleCode(savedLocale);
  }

  const browserLanguages = resolvedOptions.browserLanguages ?? readNavigatorLanguages();
  const availableLocales = resolvedOptions.availableLocales ?? DEFAULT_LOCALES;
  return matchBrowserLocale(browserLanguages, availableLocales);
}

function parseManifestLocales(raw: unknown): readonly LocaleEntry[] | null {
  if (!isPlainRecord(raw) || !Array.isArray(raw.locales)) {
    return null;
  }
  const entries: LocaleEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw.locales) {
    if (!isPlainRecord(item)) {
      continue;
    }
    if (!isValidLocaleCode(item.code) || typeof item.label !== 'string') {
      continue;
    }
    const code = sanitizeLocaleCode(item.code);
    const label = item.label.trim();
    if (label.length === 0 || seen.has(code)) {
      continue;
    }
    seen.add(code);
    entries.push({ code, label });
  }
  if (entries.length === 0) {
    return null;
  }
  if (!seen.has(DEFAULT_LOCALE)) {
    entries.unshift({ code: DEFAULT_LOCALE, label: 'ENGLISH' });
  }
  return entries;
}

function mergeCatalog(base: MessageCatalog, raw: unknown): MessageCatalog {
  if (!isPlainRecord(raw)) {
    return { ...base };
  }
  const merged: MessageCatalog = { ...base };
  const keys = Object.keys(DEFAULT_EN_MESSAGES) as TranslationKey[];
  for (const key of keys) {
    const candidate = raw[key];
    if (typeof candidate === 'string' && candidate.length > 0) {
      merged[key] = candidate;
    }
  }
  return merged;
}

function isTranslationKey(key: string): key is TranslationKey {
  return Object.prototype.hasOwnProperty.call(DEFAULT_EN_MESSAGES, key);
}

async function fetchJsonSafe(
  fetchImpl: typeof fetch | undefined,
  url: string,
): Promise<unknown | null> {
  if (!fetchImpl) {
    return null;
  }
  try {
    const response = await fetchImpl(url);
    if (!response.ok) {
      return null;
    }
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

async function fetchTextSafe(
  fetchImpl: typeof fetch | undefined,
  url: string,
): Promise<string | null> {
  if (!fetchImpl) {
    return null;
  }
  try {
    const response = await fetchImpl(url);
    if (!response.ok) {
      return null;
    }
    return await response.text();
  } catch {
    return null;
  }
}

function syncDocumentLang(locale: string): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = locale;
  }
}

export class I18nService {
  private locale: string = DEFAULT_LOCALE;
  private availableLocales: readonly LocaleEntry[] = DEFAULT_LOCALES;
  private messages: MessageCatalog = { ...DEFAULT_EN_MESSAGES };
  private storyContent: StoryContentBundle = DEFAULT_EN_STORY_CONTENT;
  private baseUrl = '.';
  private fetchImpl: typeof fetch | undefined;
  private readonly listeners = new Set<() => void>();
  private loadSeq = 0;

  t(key: TranslationKey, params?: TranslationParams): string {
    return interpolate(this.messages[key], params);
  }

  tStageName(stageId: string, fallback: string): string {
    const candidateKey = `stage.${stageId}`;
    if (isTranslationKey(candidateKey)) {
      return this.messages[candidateKey];
    }
    return fallback;
  }

  getLocale(): string {
    return this.locale;
  }

  getLocaleLabel(code?: string): string {
    const target = sanitizeLocaleCode(code ?? this.locale);
    const entry = this.availableLocales.find((item) => item.code === target);
    return entry ? entry.label : target.toUpperCase();
  }

  getAvailableLocales(): readonly LocaleEntry[] {
    return this.availableLocales;
  }

  getStoryContent(): StoryContentBundle {
    return this.storyContent;
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async init(savedLocale: string | null, options?: InitOptions): Promise<void> {
    this.baseUrl =
      options?.baseUrl !== undefined
        ? sanitizeBaseUrl(options.baseUrl)
        : resolveBaseUrl(options?.search);
    this.fetchImpl =
      options?.fetchImpl ?? (typeof globalThis.fetch === 'function' ? globalThis.fetch : undefined);

    const manifestRaw = await fetchJsonSafe(this.fetchImpl, `${this.baseUrl}/locales/manifest.json`);
    const parsedLocales = parseManifestLocales(manifestRaw);
    if (parsedLocales) {
      this.availableLocales = parsedLocales;
    }

    const resolvedLocale = resolveInitialLocale(savedLocale, {
      ...(options?.search !== undefined ? { search: options.search } : {}),
      ...(options?.browserLanguages !== undefined
        ? { browserLanguages: options.browserLanguages }
        : {}),
      availableLocales: this.availableLocales,
    });
    await this.setLocale(resolvedLocale, {
      baseUrl: this.baseUrl,
      ...(this.fetchImpl !== undefined ? { fetchImpl: this.fetchImpl } : {}),
    });
  }

  async setLocale(locale: string, options?: LoadOptions): Promise<void> {
    if (options?.baseUrl !== undefined) {
      this.baseUrl = sanitizeBaseUrl(options.baseUrl);
    }
    if (options?.fetchImpl !== undefined) {
      this.fetchImpl = options.fetchImpl;
    } else if (this.fetchImpl === undefined && typeof globalThis.fetch === 'function') {
      this.fetchImpl = globalThis.fetch;
    }

    const targetLocale = sanitizeLocaleCode(locale);
    const seq = ++this.loadSeq;
    const base = this.baseUrl;
    const fetcher = this.fetchImpl;

    const [enJson, enHistoryMd, enBossMd, enEpilogueMd] = await Promise.all([
      fetchJsonSafe(fetcher, `${base}/locales/${DEFAULT_LOCALE}.json`),
      fetchTextSafe(fetcher, `${base}/content/history.${DEFAULT_LOCALE}.md`),
      fetchTextSafe(fetcher, `${base}/content/boss-rig04.${DEFAULT_LOCALE}.md`),
      fetchTextSafe(fetcher, `${base}/content/epilogue.${DEFAULT_LOCALE}.md`),
    ]);

    const nextEnMessages = mergeCatalog(DEFAULT_EN_MESSAGES, enJson);
    const nextEnStory: StoryContentBundle = {
      locale: DEFAULT_LOCALE,
      history:
        enHistoryMd !== null
          ? parseHistoryDossierMarkdown(enHistoryMd, DEFAULT_EN_STORY_CONTENT.history)
          : DEFAULT_EN_STORY_CONTENT.history,
      bossRig04:
        enBossMd !== null
          ? parseBossStoryMarkdown(enBossMd, DEFAULT_EN_STORY_CONTENT.bossRig04)
          : DEFAULT_EN_STORY_CONTENT.bossRig04,
      epilogue:
        enEpilogueMd !== null
          ? parseEpilogueMarkdown(enEpilogueMd, DEFAULT_EN_STORY_CONTENT.epilogue)
          : DEFAULT_EN_STORY_CONTENT.epilogue,
    };

    let nextMessages = nextEnMessages;
    let nextStory: StoryContentBundle = nextEnStory;

    if (targetLocale !== DEFAULT_LOCALE) {
      const [localeJson, historyMd, bossMd, epilogueMd] = await Promise.all([
        fetchJsonSafe(fetcher, `${base}/locales/${targetLocale}.json`),
        fetchTextSafe(fetcher, `${base}/content/history.${targetLocale}.md`),
        fetchTextSafe(fetcher, `${base}/content/boss-rig04.${targetLocale}.md`),
        fetchTextSafe(fetcher, `${base}/content/epilogue.${targetLocale}.md`),
      ]);

      nextMessages = mergeCatalog(nextEnMessages, localeJson);
      nextStory = {
        locale: targetLocale,
        history:
          historyMd !== null
            ? parseHistoryDossierMarkdown(historyMd, nextEnStory.history)
            : nextEnStory.history,
        bossRig04:
          bossMd !== null
            ? parseBossStoryMarkdown(bossMd, nextEnStory.bossRig04)
            : nextEnStory.bossRig04,
        epilogue:
          epilogueMd !== null
            ? parseEpilogueMarkdown(epilogueMd, nextEnStory.epilogue)
            : nextEnStory.epilogue,
      };
    }

    if (seq !== this.loadSeq) {
      return;
    }

    this.locale = targetLocale;
    this.messages = nextMessages;
    this.storyContent = nextStory;

    syncDocumentLang(targetLocale);
    this.emitChange();
  }

  private emitChange(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const i18n = new I18nService();
