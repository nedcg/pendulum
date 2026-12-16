import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_GAME_OPTIONS,
  loadOptions,
  loadSavedLocale,
  saveOptions,
} from '../src/game/storage';
import {
  DEFAULT_EN_MESSAGES,
  DEFAULT_EN_STORY_CONTENT,
  DEFAULT_LOCALES,
  type TranslationKey,
} from '../src/i18n/defaultEn';
import {
  I18nService,
  interpolate,
  matchBrowserLocale,
  resolveBaseUrl,
  resolveInitialLocale,
} from '../src/i18n/i18n';
import {
  parseBossStoryMarkdown,
  parseEpilogueMarkdown,
  parseHistoryDossierMarkdown,
} from '../src/i18n/markdown';
import {
  DEFAULT_LOCALE,
  DEFAULT_TOUCH_CONTROLS_MODE,
  isTouchControlsMode,
  parseTouchControlsMode,
  sanitizeLocaleCode,
} from '../src/i18n/types';

function readPublicFile(relativePath: string): string {
  return readFileSync(new URL(`../public/${relativePath}`, import.meta.url), 'utf8');
}

function extractPlaceholders(value: string): string[] {
  const matches = value.matchAll(/\{([a-zA-Z0-9_]+)\}/g);
  return Array.from(new Set(Array.from(matches, (m) => m[1] ?? ''))).sort();
}

function createMockFetch(files: Readonly<Record<string, string>>): typeof fetch {
  return (async (input: string | URL | Request): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const body = files[url];
    if (body === undefined) {
      return new Response('Not Found', { status: 404 });
    }
    return new Response(body, {
      status: 200,
      headers: { 'content-type': url.endsWith('.json') ? 'application/json' : 'text/markdown' },
    });
  }) as typeof fetch;
}

describe('external locale catalogs on disk', () => {
  it('ships a valid manifest.json with en, es, es-ve, and pt-br', () => {
    const manifest = JSON.parse(readPublicFile('locales/manifest.json')) as {
      defaultLocale: string;
      locales: { code: string; label: string }[];
    };
    expect(manifest.defaultLocale).toBe('en');
    expect(Array.isArray(manifest.locales)).toBe(true);
    expect(manifest.locales).toEqual([
      { code: 'en', label: 'ENGLISH' },
      { code: 'es', label: 'ESPAÑOL' },
      { code: 'es-ve', label: 'ESPAÑOL (VE)' },
      { code: 'pt-br', label: 'PORTUGUÊS (BR)' },
    ]);
  });

  it('keeps public/locales/en.json in 100% key and value parity with DEFAULT_EN_MESSAGES', () => {
    const enJson = JSON.parse(readPublicFile('locales/en.json')) as Record<string, string>;
    const enKeys = Object.keys(enJson).sort();
    const defaultKeys = Object.keys(DEFAULT_EN_MESSAGES).sort();

    expect(enKeys).toEqual(defaultKeys);
    for (const key of defaultKeys as TranslationKey[]) {
      expect(enJson[key]).toBe(DEFAULT_EN_MESSAGES[key]);
    }
  });

  it('keeps es.json, es-ve.json, and pt-br.json in 100% key and placeholder parity with en.json', () => {
    const enJson = JSON.parse(readPublicFile('locales/en.json')) as Record<string, string>;
    const enKeys = Object.keys(enJson).sort();

    for (const localeCode of ['es', 'es-ve', 'pt-br'] as const) {
      const localeJson = JSON.parse(readPublicFile(`locales/${localeCode}.json`)) as Record<
        string,
        string
      >;
      const localeKeys = Object.keys(localeJson).sort();
      expect(localeKeys).toEqual(enKeys);

      for (const key of enKeys) {
        const enVal = enJson[key];
        const localeVal = localeJson[key];
        expect(typeof localeVal).toBe('string');
        expect((localeVal ?? '').trim().length).toBeGreaterThan(0);
        expect(extractPlaceholders(localeVal ?? '')).toEqual(extractPlaceholders(enVal ?? ''));
      }
    }
  });
});

describe('external markdown content files on disk', () => {
  it('parses all 12 narrative markdown files cleanly', () => {
    const historyEn = parseHistoryDossierMarkdown(
      readPublicFile('content/history.en.md'),
      DEFAULT_EN_STORY_CONTENT.history,
    );
    expect(historyEn.title).toBe('CIVIC ARCHIVE DOSSIER // RIG-09 "PENDULUM"');
    expect(historyEn.subtitle).toContain('HEAVY SALVAGE BATHYSCAPHE');
    expect(historyEn.sections).toHaveLength(3);
    expect(historyEn.sections[0]?.heading).toBe('01 // COMMISSIONING');

    const historyEs = parseHistoryDossierMarkdown(
      readPublicFile('content/history.es.md'),
      DEFAULT_EN_STORY_CONTENT.history,
    );
    expect(historyEs.title).toContain('EXPEDIENTE DEL ARCHIVO CÍVICO');
    expect(historyEs.subtitle).toContain('BATISCAFO');
    expect(historyEs.sections).toHaveLength(3);
    expect(historyEs.sections[0]?.heading).toBe('01 // PUESTA EN SERVICIO');

    const historyEsVe = parseHistoryDossierMarkdown(
      readPublicFile('content/history.es-ve.md'),
      DEFAULT_EN_STORY_CONTENT.history,
    );
    expect(historyEsVe.title).toContain('EXPEDIENTE DEL ARCHIVO CÍVICO');
    expect(historyEsVe.subtitle).toContain('BATISCAFO');
    expect(historyEsVe.sections).toHaveLength(3);
    expect(historyEsVe.sections[0]?.heading).toBe('01 // PUESTA EN SERVICIO');

    const historyPtBr = parseHistoryDossierMarkdown(
      readPublicFile('content/history.pt-br.md'),
      DEFAULT_EN_STORY_CONTENT.history,
    );
    expect(historyPtBr.title).toContain('DOSSIÊ DO ARQUIVO CÍVICO');
    expect(historyPtBr.subtitle).toContain('BATISCAFO');
    expect(historyPtBr.sections).toHaveLength(3);
    expect(historyPtBr.sections[0]?.heading).toBe('01 // COMISSIONAMENTO');

    const bossEn = parseBossStoryMarkdown(
      readPublicFile('content/boss-rig04.en.md'),
      DEFAULT_EN_STORY_CONTENT.bossRig04,
    );
    expect(bossEn.title).toBe('WARDEN OF THE OUTER OCULUS');
    expect(bossEn.lines).toHaveLength(4);
    expect(bossEn.lines[0]).toContain('RIG-04 "BALLAST"');

    const bossEs = parseBossStoryMarkdown(
      readPublicFile('content/boss-rig04.es.md'),
      DEFAULT_EN_STORY_CONTENT.bossRig04,
    );
    expect(bossEs.title).toBe('GUARDIÁN DEL ÓCULO EXTERIOR');
    expect(bossEs.lines).toHaveLength(4);

    const bossEsVe = parseBossStoryMarkdown(
      readPublicFile('content/boss-rig04.es-ve.md'),
      DEFAULT_EN_STORY_CONTENT.bossRig04,
    );
    expect(bossEsVe.title).toBe('GUARDIÁN DEL ÓCULO EXTERIOR');
    expect(bossEsVe.lines).toHaveLength(4);

    const bossPtBr = parseBossStoryMarkdown(
      readPublicFile('content/boss-rig04.pt-br.md'),
      DEFAULT_EN_STORY_CONTENT.bossRig04,
    );
    expect(bossPtBr.title).toBe('GUARDIÃO DO ÓCULO EXTERNO');
    expect(bossPtBr.lines).toHaveLength(4);

    const epilogueEn = parseEpilogueMarkdown(
      readPublicFile('content/epilogue.en.md'),
      DEFAULT_EN_STORY_CONTENT.epilogue,
    );
    expect(epilogueEn.title).toBe('OUTER OCULUS BREACHED');
    expect(epilogueEn.lines).toHaveLength(3);

    const epilogueEs = parseEpilogueMarkdown(
      readPublicFile('content/epilogue.es.md'),
      DEFAULT_EN_STORY_CONTENT.epilogue,
    );
    expect(epilogueEs.title).toBe('ÓCULO EXTERIOR FRANQUEADO');
    expect(epilogueEs.lines).toHaveLength(3);

    const epilogueEsVe = parseEpilogueMarkdown(
      readPublicFile('content/epilogue.es-ve.md'),
      DEFAULT_EN_STORY_CONTENT.epilogue,
    );
    expect(epilogueEsVe.title).toBe('ÓCULO EXTERIOR FRANQUEADO');
    expect(epilogueEsVe.lines).toHaveLength(3);

    const epiloguePtBr = parseEpilogueMarkdown(
      readPublicFile('content/epilogue.pt-br.md'),
      DEFAULT_EN_STORY_CONTENT.epilogue,
    );
    expect(epiloguePtBr.title).toBe('ÓCULO EXTERNO ROMPIDO');
    expect(epiloguePtBr.lines).toHaveLength(3);
  });

  it('falls back cleanly on empty or malformed markdown', () => {
    expect(parseHistoryDossierMarkdown('', DEFAULT_EN_STORY_CONTENT.history)).toEqual(
      DEFAULT_EN_STORY_CONTENT.history,
    );
    expect(
      parseHistoryDossierMarkdown('## Empty section\n\n## Another empty', DEFAULT_EN_STORY_CONTENT.history),
    ).toEqual(DEFAULT_EN_STORY_CONTENT.history);

    expect(parseBossStoryMarkdown('   \n  ', DEFAULT_EN_STORY_CONTENT.bossRig04)).toEqual(
      DEFAULT_EN_STORY_CONTENT.bossRig04,
    );
    expect(parseEpilogueMarkdown('# Only Title\n', DEFAULT_EN_STORY_CONTENT.epilogue)).toEqual({
      title: 'Only Title',
      lines: DEFAULT_EN_STORY_CONTENT.epilogue.lines,
    });
  });
});

describe('i18n helpers and URL query resolution', () => {
  it('sanitizes locale codes and touch control modes', () => {
    expect(sanitizeLocaleCode('ES')).toBe('es');
    expect(sanitizeLocaleCode(' pt-BR ')).toBe('pt-br');
    expect(sanitizeLocaleCode('../etc/passwd')).toBe(DEFAULT_LOCALE);
    expect(sanitizeLocaleCode('')).toBe(DEFAULT_LOCALE);
    expect(sanitizeLocaleCode(42)).toBe(DEFAULT_LOCALE);

    expect(isTouchControlsMode('auto')).toBe(true);
    expect(isTouchControlsMode('on')).toBe(true);
    expect(isTouchControlsMode('off')).toBe(true);
    expect(isTouchControlsMode('touch')).toBe(false);
    expect(parseTouchControlsMode('on')).toBe('on');
    expect(parseTouchControlsMode('invalid')).toBe(DEFAULT_TOUCH_CONTROLS_MODE);
  });

  it('interpolates placeholders and preserves missing tokens', () => {
    expect(interpolate('STAGE {current}/{total} · {name}', { current: 2, total: 3, name: 'TEST' })).toBe(
      'STAGE 2/3 · TEST',
    );
    expect(interpolate('SCORE {score} {missing}', { score: 1200 })).toBe('SCORE 1200 {missing}');
  });

  it('resolves ?contentBase= and rejects unsafe URI schemes', () => {
    expect(resolveBaseUrl('')).toBe('.');
    expect(resolveBaseUrl('?contentBase=./custom-pack/')).toBe('./custom-pack');
    expect(resolveBaseUrl('?contentBase=https://cdn.example.com/hull/')).toBe(
      'https://cdn.example.com/hull',
    );
    expect(resolveBaseUrl('?contentBase=javascript:alert(1)')).toBe('.');
    expect(resolveBaseUrl('?contentBase=data:text/plain,abc')).toBe('.');
    expect(resolveBaseUrl('?contentBase=//evil.example.com/pack')).toBe('.');
  });

  it('matches browser language preferences against available locales', () => {
    expect(matchBrowserLocale(['pt-BR', 'en-US'], DEFAULT_LOCALES)).toBe('pt-br');
    expect(matchBrowserLocale(['pt-PT', 'en-US'], DEFAULT_LOCALES)).toBe('pt-br');
    expect(matchBrowserLocale(['pt'], DEFAULT_LOCALES)).toBe('pt-br');
    expect(matchBrowserLocale(['es-VE', 'es'], DEFAULT_LOCALES)).toBe('es-ve');
    expect(matchBrowserLocale(['es-MX', 'en-US'], DEFAULT_LOCALES)).toBe('es');
    expect(matchBrowserLocale(['fr-FR', 'de-DE'], DEFAULT_LOCALES)).toBe('en');
    expect(matchBrowserLocale(['fr-FR', 'es-VE'], DEFAULT_LOCALES)).toBe('es-ve');
    expect(matchBrowserLocale([], DEFAULT_LOCALES)).toBe('en');
  });

  it('resolves ?lang= over saved locale, saved over browser, and ignores invalid values', () => {
    expect(resolveInitialLocale('es', '')).toBe('es');
    expect(resolveInitialLocale('en', '?lang=es')).toBe('es');
    expect(resolveInitialLocale('es', '?lang=fr-CA')).toBe('fr-ca');
    expect(resolveInitialLocale('es', '?lang=../../bad')).toBe('es');
    expect(resolveInitialLocale('invalid!', '')).toBe('en');

    expect(
      resolveInitialLocale(null, { search: '', browserLanguages: ['pt-BR'] }),
    ).toBe('pt-br');
    expect(
      resolveInitialLocale(null, { search: '', browserLanguages: ['es-VE'] }),
    ).toBe('es-ve');
    expect(
      resolveInitialLocale(null, { search: '', browserLanguages: ['es-MX'] }),
    ).toBe('es');
    expect(
      resolveInitialLocale(null, { search: '', browserLanguages: ['fr-FR'] }),
    ).toBe('en');
    expect(
      resolveInitialLocale('es-ve', { search: '', browserLanguages: ['pt-BR'] }),
    ).toBe('es-ve');
    expect(
      resolveInitialLocale('es-ve', { search: '?lang=pt-br', browserLanguages: ['en-US'] }),
    ).toBe('pt-br');
  });
});

describe('I18nService runtime loading and fallbacks', () => {
  const enJsonText = readPublicFile('locales/en.json');
  const esJsonText = readPublicFile('locales/es.json');
  const historyEnMd = readPublicFile('content/history.en.md');
  const historyEsMd = readPublicFile('content/history.es.md');
  const bossEnMd = readPublicFile('content/boss-rig04.en.md');
  const bossEsMd = readPublicFile('content/boss-rig04.es.md');
  const epilogueEnMd = readPublicFile('content/epilogue.en.md');
  const epilogueEsMd = readPublicFile('content/epilogue.es.md');

  it('loads English by default and switches cleanly to Spanish', async () => {
    const fetchImpl = createMockFetch({
      './locales/manifest.json': readPublicFile('locales/manifest.json'),
      './locales/en.json': enJsonText,
      './locales/es.json': esJsonText,
      './content/history.en.md': historyEnMd,
      './content/history.es.md': historyEsMd,
      './content/boss-rig04.en.md': bossEnMd,
      './content/boss-rig04.es.md': bossEsMd,
      './content/epilogue.en.md': epilogueEnMd,
      './content/epilogue.es.md': epilogueEsMd,
    });

    const service = new I18nService();
    const onChange = vi.fn();
    const unsub = service.onChange(onChange);

    await service.init('en', { fetchImpl, search: '' });
    expect(service.getLocale()).toBe('en');
    expect(service.getLocaleLabel()).toBe('ENGLISH');
    expect(service.t('title.menuNewGame')).toBe('NEW GAME');
    expect(service.tStageName('stage-1-drift-yard', 'Fallback')).toBe('Drift Yard');
    expect(service.getStoryContent().bossRig04.title).toBe('WARDEN OF THE OUTER OCULUS');
    expect(onChange).toHaveBeenCalledTimes(1);

    await service.setLocale('es');
    expect(service.getLocale()).toBe('es');
    expect(service.getLocaleLabel()).toBe('ESPAÑOL');
    expect(service.t('title.menuNewGame')).toBe('NUEVA PARTIDA');
    expect(service.tStageName('stage-1-drift-yard', 'Fallback')).toBe('Patio de Deriva');
    expect(service.tStageName('unknown-stage', 'Fallback')).toBe('Fallback');
    expect(service.getStoryContent().history.title).toContain('EXPEDIENTE DEL ARCHIVO CÍVICO');
    expect(service.getStoryContent().epilogue.title).toBe('ÓCULO EXTERIOR FRANQUEADO');
    expect(onChange).toHaveBeenCalledTimes(2);

    unsub();
    await service.setLocale('en');
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('supports an external third language with partial keys and missing markdown falling back to English', async () => {
    const customBase = 'https://cdn.example.com/content-pack';
    const fetchImpl = createMockFetch({
      [`${customBase}/locales/manifest.json`]: JSON.stringify({
        defaultLocale: 'en',
        locales: [
          { code: 'en', label: 'ENGLISH' },
          { code: 'es', label: 'ESPAÑOL' },
          { code: 'fr', label: 'FRANÇAIS' },
        ],
      }),
      [`${customBase}/locales/en.json`]: enJsonText,
      [`${customBase}/locales/fr.json`]: JSON.stringify({
        'title.menuNewGame': 'NOUVELLE PARTIE',
        'hud.score': 'SCORE {score}',
      }),
      [`${customBase}/content/history.en.md`]: historyEnMd,
      [`${customBase}/content/boss-rig04.en.md`]: bossEnMd,
      [`${customBase}/content/epilogue.en.md`]: epilogueEnMd,
      [`${customBase}/content/history.fr.md`]:
        '# DOSSIER CIVIQUE // RIG-09\n\n> CLASSE: BATHYSCAPHE\n\n## 01 // MISE EN SERVICE\nConstruit pour le vide.\n',
      // boss-rig04.fr.md and epilogue.fr.md intentionally absent -> must fall back to .en.md
    });

    const service = new I18nService();
    await service.init('en', {
      fetchImpl,
      search: `?lang=fr&contentBase=${encodeURIComponent(customBase)}`,
    });

    expect(service.getLocale()).toBe('fr');
    expect(service.getLocaleLabel()).toBe('FRANÇAIS');
    expect(service.getAvailableLocales().map((l) => l.code)).toEqual(['en', 'es', 'fr']);
    expect(service.t('title.menuNewGame')).toBe('NOUVELLE PARTIE');
    expect(service.t('title.menuOptions')).toBe('OPTIONS');
    expect(service.getStoryContent().history.title).toBe('DOSSIER CIVIQUE // RIG-09');
    expect(service.getStoryContent().bossRig04.title).toBe('WARDEN OF THE OUTER OCULUS');
    expect(service.getStoryContent().epilogue.title).toBe('OUTER OCULUS BREACHED');
  });

  it('autodetects browser language during init when no saved locale exists', async () => {
    const fetchImpl = createMockFetch({
      './locales/manifest.json': readPublicFile('locales/manifest.json'),
      './locales/en.json': enJsonText,
      './locales/pt-br.json': readPublicFile('locales/pt-br.json'),
      './content/history.en.md': historyEnMd,
      './content/history.pt-br.md': readPublicFile('content/history.pt-br.md'),
      './content/boss-rig04.en.md': bossEnMd,
      './content/boss-rig04.pt-br.md': readPublicFile('content/boss-rig04.pt-br.md'),
      './content/epilogue.en.md': epilogueEnMd,
      './content/epilogue.pt-br.md': readPublicFile('content/epilogue.pt-br.md'),
    });

    const service = new I18nService();
    await service.init(null, { fetchImpl, search: '', browserLanguages: ['pt-BR'] });

    expect(service.getLocale()).toBe('pt-br');
    expect(service.getLocaleLabel()).toBe('PORTUGUÊS (BR)');
    expect(service.t('title.menuNewGame')).toBe('NOVO JOGO');
    expect(service.getStoryContent().bossRig04.title).toBe('GUARDIÃO DO ÓCULO EXTERNO');
  });

  it('falls back to built-in English defaults when offline or fetch rejects', async () => {
    const failingFetch = (async () => {
      throw new Error('Network unavailable');
    }) as unknown as typeof fetch;

    const service = new I18nService();
    await service.init('es', { fetchImpl: failingFetch, search: '' });

    expect(service.getLocale()).toBe('es');
    expect(service.t('title.gameTitle')).toBe('IRON HULL');
    expect(service.getStoryContent().history).toEqual(DEFAULT_EN_STORY_CONTENT.history);
    expect(service.getStoryContent().bossRig04).toEqual(DEFAULT_EN_STORY_CONTENT.bossRig04);
    expect(service.getStoryContent().epilogue).toEqual(DEFAULT_EN_STORY_CONTENT.epilogue);
  });
});

describe('storage GameOptions locale and touchControls persistence', () => {
  it('round-trips locale and touchControls and preserves legacy saved options', () => {
    const store = new Map<string, string>();
    const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
    });

    try {
      // Unset storage returns null for saved locale
      expect(loadSavedLocale()).toBeNull();

      // Legacy saved payload missing locale & touchControls
      store.set('pendulum:options:v1', JSON.stringify({ muted: true, screenShake: false }));
      expect(loadSavedLocale()).toBeNull();
      expect(loadOptions()).toEqual({
        muted: true,
        screenShake: false,
        locale: 'en',
        touchControls: 'auto',
        tutorialPrompted: false,
      });

      // Saving non-locale options does not lock in a saved locale
      saveOptions({ muted: false });
      expect(loadSavedLocale()).toBeNull();

      // Full round-trip with new fields
      saveOptions({
        muted: false,
        screenShake: true,
        locale: 'es-ve',
        touchControls: 'on',
      });
      expect(loadSavedLocale()).toBe('es-ve');
      expect(loadOptions()).toEqual({
        muted: false,
        screenShake: true,
        locale: 'es-ve',
        touchControls: 'on',
        tutorialPrompted: false,
      });

      // Partial save preserves existing locale and touchControls
      saveOptions({ muted: true });
      expect(loadSavedLocale()).toBe('es-ve');
      expect(loadOptions()).toEqual({
        muted: true,
        screenShake: true,
        locale: 'es-ve',
        touchControls: 'on',
        tutorialPrompted: false,
      });

      // Invalid values in storage sanitize to safe defaults
      store.set(
        'pendulum:options:v1',
        JSON.stringify({
          muted: false,
          screenShake: true,
          locale: '../bad',
          touchControls: 'gamepad',
        }),
      );
      expect(loadSavedLocale()).toBeNull();
      expect(loadOptions()).toEqual(DEFAULT_GAME_OPTIONS);
    } finally {
      if (prevDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
      } else {
        delete (globalThis as { localStorage?: unknown }).localStorage;
      }
    }
  });
});
