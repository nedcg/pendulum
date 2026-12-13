# Agent instructions

This repository contains **The Pendulum**, a Phaser 4 and Matter.js browser game built with TypeScript and Vite. Follow the workflows, skills, and verification tools below when you change code.

## Project commands

Run these commands from the repository root to check types, tests, and production builds.

- `npm run dev` starts the local Vite dev server.
- `npm run typecheck` runs `tsc --noEmit`.
- `npm test` runs the Vitest unit suite in `tests/`.
- `npm run build` runs `tsc --noEmit` and builds the Vite bundle.

## Architecture boundaries

Keep headless game simulation separate from Phaser rendering and DOM UI.

- `src/game/` owns Matter.js physics, stage definitions, hook constraints, cannon state, dev parameters, and immutable snapshots (`WorldSnapshot`). Keep it free of Phaser and DOM imports so Vitest runs it headlessly.
- `src/phaser/` owns `Phaser.Game` setup (`createGame.ts`), scene orchestration (`scenes/PlayScene.ts`), Graphics rendering (`renderer.ts`), and Web Audio (`audio.ts`).
- `src/ui/` owns DOM overlays such as the collapsible dev panel (`devPanel.ts`).
- `tests/` owns Vitest unit tests for `src/game/`.

## Engineering workflow with pstack

Use the `pstack` plugin skills for non-trivial changes.

- Route multi-file changes, signature changes, architectural choices, and unknown-cause bugs through `poteto-mode` (`SKILL.md`).
- Use `architect` to sketch types, module ownership, and state shapes before writing code across function boundaries.
- Use `typescript-best-practices` when reading or editing `.ts` files.
- Use `tdd` when writing regression tests or when a cheap local unit test target exists.
- Use `deslop`, `no-comments`, and `unslop` before committing code or documentation.
- Use `maintain-verification-skill` after shipping user-facing features to keep `.agents/skills/verify/` accurate.

## Phaser 4 skills

This repository includes 33 Phaser 4 (`phaser.io`) skills under `.agents/skills/` (list them with `ls -1 .agents/skills/`). Read the relevant skill before writing Phaser 4 code so you do not introduce removed Phaser 3 APIs.

- Always start with `.agents/skills/phaser4-core/SKILL.md` for Phaser 4 rules and the full skill map.
- Load the topic skills that match your change: `game-setup-and-config`, `scenes`, `scale-and-responsive`, `cameras`, `input-keyboard-mouse-touch`, `graphics-and-shapes`, `text-and-bitmaptext`, `audio-and-sound`, `physics-matter`, `particles`, `tweens`, `time-and-timers`, `events-system`, `filters-and-postfx`, `masks-and-stencils`, `lighting`, `render-textures`, `custom-rendering`, `sprites-and-images`, `animations`, `groups-and-containers`, `geometry-and-math`, `curves-and-paths`, `data-manager`, `loading-assets`, `tilemaps`, `actions-and-utilities`, `game-object-components`, `physics-arcade`, `world3d`, `v3-to-v4-migration`, and `v4-new-features`.

## Browser verification with agent-browser and Chrome DevTools

Verify every UI, rendering, input, HUD, or gameplay change in a real browser alongside `npm run typecheck` and `npm test`.

### Automated verification with agent-browser

Use the project `verify` skill (`.agents/skills/verify/SKILL.md`) and its feature map (`.agents/skills/verify/features/README.md`). The harness drives the live app in headless Chromium through `agent-browser` against an isolated Vite instance.

1. Launch an isolated server and browser session with `.agents/skills/verify/scripts/pendulum-verify.sh launch --run-id <run-id>`.
2. Run `.agents/skills/verify/scripts/pendulum-verify.sh doctor --run-id <run-id>` and confirm `OK`, title `THE PENDULUM`, a `1280x720` canvas, and zero page errors.
3. Drive the feature recipes in `.agents/skills/verify/features/` with `agent-browser --session pendulum-<run-id>`, capture before and after screenshots into `/tmp/pendulum-verify-evidence/<run-id>/`, and check `agent-browser --session pendulum-<run-id> errors`.
4. Tear down the run with `.agents/skills/verify/scripts/pendulum-verify.sh cleanup --run-id <run-id>`.

### Interactive debugging with Chrome DevTools

Use the `chrome-devtools` (and `chrome-devtools-cli` or `inspect-in-devtools`) skills when you need deep browser diagnostics beyond `agent-browser` smoke checks.

- Inspect WebGL or Canvas rendering issues, console errors, and network requests.
- Profile frame times, CPU bottlenecks, or memory leaks (`memory-leak-debugging`).
- Audit accessibility or DOM overlays such as the dev panel (`a11y-debugging`).
