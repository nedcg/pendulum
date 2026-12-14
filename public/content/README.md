# External Content & Localization Guide

IRON HULL loads all UI strings from `locales/<lang>.json` and all narrative documents from `content/*.<lang>.md` at runtime. Vite copies everything inside `public/` verbatim into `dist/`, so you can edit text or add languages on any deployed build without rebuilding the bundle.

## Editing existing text

- **UI strings:** Edit `locales/en.json`, `locales/es.json`, `locales/es-ve.json`, or `locales/pt-br.json`. Keep `{placeholder}` tokens (such as `{current}`, `{total}`, `{score}`) intact.
- **History dossier:** Edit `content/history.<lang>.md`. Use `#` for the dossier title, `>` for the subtitle line, and `##` headings for each section.
- **Boss encounter intro:** Edit `content/boss-rig04.<lang>.md`. Use `#` for the encounter title and separate each story line with a blank line.
- **Campaign epilogue:** Edit `content/epilogue.<lang>.md`. Use `#` for the epilogue title and separate each line with a blank line.

## Adding a new language (example: French `fr`)

1. Register the language in `locales/manifest.json`:
   ```json
   {
     "defaultLocale": "en",
     "locales": [
       { "code": "en", "label": "ENGLISH" },
       { "code": "es", "label": "ESPAÑOL" },
       { "code": "es-ve", "label": "ESPAÑOL (VE)" },
       { "code": "pt-br", "label": "PORTUGUÊS (BR)" },
       { "code": "fr", "label": "FRANÇAIS" }
     ]
   }
   ```
2. Copy `locales/en.json` to `locales/fr.json` and translate the values. Any omitted key falls back to English automatically.
3. Copy `content/history.en.md`, `content/boss-rig04.en.md`, and `content/epilogue.en.md` to their `.fr.md` equivalents and translate them. Any missing Markdown file falls back to `.en.md`.

## Language resolution & URL query overrides

On boot, IRON HULL picks the initial language in this priority order:
1. Valid `?lang=<code>` URL query parameter (for example, `?lang=pt-br` or `?lang=es-ve`).
2. Explicitly saved user language preference in `localStorage` (set from Options or the Dev Panel).
3. Automatic browser language detection (`navigator.languages` / `navigator.language`) matched against `locales/manifest.json` (exact match, then base language, then regional variant).
4. Built-in default (`en`).

URL parameters:
- `?lang=<code>` selects the initial language on boot (for example, `?lang=es`, `?lang=es-ve`, `?lang=pt-br`, or `?lang=fr`).
- `?contentBase=<url>` loads `locales/` and `content/` from an external path or HTTP(S) origin (for example, `?contentBase=https://cdn.example.com/iron-hull-content`). Unsafe URI schemes are rejected.
