# External Content & Localization Guide

IRON HULL loads all UI strings from `locales/<lang>.json` and all narrative documents from `content/*.<lang>.md` at runtime. Vite copies everything inside `public/` verbatim into `dist/`, so you can edit text or add languages on any deployed build without rebuilding the bundle.

## Editing existing text

- **UI strings:** Edit `locales/en.json` or `locales/es.json`. Keep `{placeholder}` tokens (such as `{current}`, `{total}`, `{score}`) intact.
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
       { "code": "fr", "label": "FRANÇAIS" }
     ]
   }
   ```
2. Copy `locales/en.json` to `locales/fr.json` and translate the values. Any omitted key falls back to English automatically.
3. Copy `content/history.en.md`, `content/boss-rig04.en.md`, and `content/epilogue.en.md` to their `.fr.md` equivalents and translate them. Any missing Markdown file falls back to `.en.md`.

## URL query overrides

- `?lang=<code>` selects the initial language on boot (for example, `?lang=es` or `?lang=fr`).
- `?contentBase=<url>` loads `locales/` and `content/` from an external path or HTTP(S) origin (for example, `?contentBase=https://cdn.example.com/iron-hull-content`). Unsafe URI schemes are rejected.
