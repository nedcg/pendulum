# Title menu and persistence

IRON HULL boots into `TitleScene` (`IRON HULL`), a canvas-rendered megastructure title menu with `NEW GAME`, `CONTINUE GAME` (enabled only when a saved run exists in `localStorage`), `TUTORIAL`, an `OPTIONS` modal, and a `HISTORY` dossier modal (`CIVIC ARCHIVE DOSSIER // RIG-09 "PENDULUM"`). You can navigate the menu by keyboard or pointer and return from `PlayScene` with `T`.

## Sub-features

- `title-main-menu` renders `IRON HULL` with five menu entries (`NEW GAME`, `CONTINUE GAME`, `TUTORIAL`, `OPTIONS`, `HISTORY`) and defaults selection to `NEW GAME` on a fresh browser profile or `CONTINUE GAME` when a saved run exists in `localStorage`.
- `title-first-launch-prompt` asks whether to run the tutorial or skip to Sector 01 when you start a new game before choosing either option.
- `title-keyboard-and-pointer` navigates main menu and options rows with `ArrowUp`/`ArrowDown` or `W`/`S`, activates rows with `Enter`/`Space` or left-click, and closes open modals with `Escape`.
- `title-options-modal` toggles `AUDIO SFX` and `SCREEN SHAKE`, cycles `LANGUAGE` and `TOUCH CONTROLS` (`AUTO`, `ON`, `OFF`), and clears saved progress via `CLEAR SAVED RUN`. These settings persist in `localStorage`.
- `title-history-modal` opens the `CIVIC ARCHIVE DOSSIER // RIG-09 "PENDULUM"` lore overlay and closes it via `Escape` or pointer click.
- `title-continue-persistence` enables `CONTINUE GAME` after entering `PlayScene` (saving active stage progress to `localStorage`) and disables it again after `CLEAR SAVED RUN`.
- `play-to-title-return` returns from `PlayScene` (`ready`, `paused`, `dead`, or `cleared`) to `TitleScene` when pressing `T`.

## How to get to it (user POV)

- Open the game URL in a browser to start on `TitleScene`.
- Select `NEW GAME` and choose `RUN TUTORIAL` or `SKIP TO SECTOR 01` from the first-launch prompt, or select `TUTORIAL` to start the tutorial directly.
- Move through menu items with `ArrowUp`/`ArrowDown`, `W`/`S`, or by hovering with the mouse; select with `Enter`, `Space`, or left-click; press `Escape` to dismiss `OPTIONS` or `HISTORY`.
- From `PlayScene` in `ready`, `paused`, `dead`, or `cleared`, press `T` to return to `TitleScene`.

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Viewport is `1280x720` on `TitleScene` (`IRON HULL`) with a clean `localStorage` state (`CONTINUE GAME` disabled).

- **Capture fresh TitleScene state.** Capture `/tmp/pendulum-verify-evidence/<run-id>/title-fresh.png`. The screen shows `IRON HULL`, `NEW GAME` highlighted, `CONTINUE GAME` dimmed/disabled, `TUTORIAL`, `OPTIONS`, and `HISTORY`, with no `#dev-panel-toggle` in the DOM.
- **Choose the first-launch option.** Press `Enter` to select `NEW GAME`, then capture `/tmp/pendulum-verify-evidence/<run-id>/title-first-launch-prompt.png`. The prompt offers `RUN TUTORIAL` and `SKIP TO SECTOR 01`. Press `ArrowDown` and `Enter` to skip to Stage 1 `ready`. Press `t` to return to `TitleScene` before testing the other title features.
- **Open and close HISTORY dossier modal.** Navigate to `HISTORY` (`press ArrowDown` three times or `press s` three times from `NEW GAME`, skipping disabled `CONTINUE GAME`, or click the `HISTORY` row), press `Enter`, wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/title-history.png`. The modal displays `CIVIC ARCHIVE DOSSIER // RIG-09 "PENDULUM"`. Press `Escape` and wait `150` ms to return to the main menu.
- **Open OPTIONS and check each setting.** From the main menu's `HISTORY` row, press `ArrowUp` once and `Enter`, wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/title-options.png`. The modal shows `AUDIO SFX`, `SCREEN SHAKE`, `LANGUAGE`, `TOUCH CONTROLS`, `CLEAR SAVED RUN`, and `BACK [ESC]`. Press `Enter` to toggle `AUDIO SFX`, `ArrowDown` then `Enter` to toggle `SCREEN SHAKE`, then `Enter` to restore `SCREEN SHAKE`, `ArrowUp` and `Enter` to restore `AUDIO SFX`. Press `ArrowDown` twice to select `LANGUAGE`, press `Enter`, wait `250` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/title-language-changed.png`; press `Enter` and wait `250` ms after each change until the original language returns. Press `ArrowDown` once to select `TOUCH CONTROLS`, press `Enter` until the value reads `ON`, and capture `/tmp/pendulum-verify-evidence/<run-id>/title-touch-controls-on.png`.
- **Start the tutorial directly.** Close `OPTIONS` with `Escape`. From the `OPTIONS` menu row, press `ArrowUp` once to select `TUTORIAL`, then press `Enter`, wait `250` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/title-tutorial.png`. `PlayScene` starts the tutorial without the first-launch prompt.
- **Start a run, return via T, and verify CONTINUE GAME persistence.** From tutorial `ready`, press `t` (`agent-browser --session pendulum-<run-id> press t`) and wait `250` ms to return to `TitleScene`. The saved run from the earlier skip-to-sector path leaves `CONTINUE GAME` selected, so press `ArrowUp` and `Enter` to select `NEW GAME`. Wait `250` ms to enter Stage 1 `ready`, press `2` to advance to Stage 2 `ready` (`wait 150`), then press `t` (`wait 250`) to return to `TitleScene`. Capture `/tmp/pendulum-verify-evidence/<run-id>/title-continue-enabled.png`. `CONTINUE GAME` is enabled and highlighted by default. Press `Enter` (`wait 250`) and confirm `PlayScene` resumes on `STAGE 2/3 · DEBRIS CHOKEPOINT`.
- **Clear saved run via OPTIONS.** Press `t` to return to `TitleScene`, press `ArrowDown` twice to select `OPTIONS`, and press `Enter`. Move down four rows to `CLEAR SAVED RUN`, press `Enter`, close with `Escape`, and capture `/tmp/pendulum-verify-evidence/<run-id>/title-save-cleared.png`. `CONTINUE GAME` returns to its disabled state.
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- `TitleScene` renders all buttons on `<canvas>`, not as DOM elements; drive it with keyboard (`ArrowUp`/`ArrowDown`/`W`/`S`, `Enter`/`Space`, `Escape`) or canvas coordinates via `mouse move` + `mouse down`/`up`.
- When a saved run exists in `localStorage`, `TitleScene` highlights `CONTINUE GAME` by default instead of `NEW GAME`; pressing `Enter` immediately resumes the saved stage rather than starting fresh on Stage 1.
- The main menu skips disabled `CONTINUE GAME` during keyboard navigation. From a fresh profile, three `ArrowDown` presses move from `NEW GAME` to `HISTORY`.
- `T` only returns to `TitleScene` from `PlayScene` overlays (`ready`, `paused`, `dead`, `cleared`), not during live `playing`.
