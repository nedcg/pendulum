# Title menu and persistence

IRON HULL boots into `TitleScene` (`IRON HULL`), a canvas-rendered megastructure title menu with `NEW GAME`, `CONTINUE GAME` (enabled only when a saved run exists in `localStorage`), an `OPTIONS` modal (`AUDIO SFX`, `SCREEN SHAKE`, `CLEAR SAVED RUN`, `BACK [ESC]`), and a `HISTORY` dossier modal (`CIVIC ARCHIVE DOSSIER // RIG-09 "PENDULUM"`), navigable by keyboard or pointer and reachable from `PlayScene` via `T`.

## Sub-features

- `title-main-menu` renders `IRON HULL` with four menu entries (`NEW GAME`, `CONTINUE GAME`, `OPTIONS`, `HISTORY`) and defaults selection to `NEW GAME` on a fresh browser profile or `CONTINUE GAME` when a saved run exists in `localStorage`.
- `title-first-launch-prompt` asks whether to run the tutorial or skip to Sector 01 when you start a new game before choosing either option.
- `title-keyboard-and-pointer` navigates main menu and options rows with `ArrowUp`/`ArrowDown` or `W`/`S`, activates rows with `Enter`/`Space` or left-click, and closes open modals with `Escape`.
- `title-options-modal` toggles `AUDIO SFX` and `SCREEN SHAKE` (persisted in `localStorage`), clears saved progress via `CLEAR SAVED RUN`, and returns to the main menu via `BACK [ESC]` or `Escape`.
- `title-history-modal` opens the `CIVIC ARCHIVE DOSSIER // RIG-09 "PENDULUM"` lore overlay and closes it via `Escape` or pointer click.
- `title-continue-persistence` enables `CONTINUE GAME` after entering `PlayScene` (saving active stage progress to `localStorage`) and disables it again after `CLEAR SAVED RUN`.
- `play-to-title-return` returns from `PlayScene` (`ready`, `paused`, `dead`, or `cleared`) to `TitleScene` when pressing `T`.

## How to get to it (user POV)

- Open the game URL in a browser to start on `TitleScene`.
- On a fresh profile, select `NEW GAME` and choose `RUN TUTORIAL` or `SKIP TO SECTOR 01` from the first-launch prompt.
- Move through menu items with `ArrowUp`/`ArrowDown`, `W`/`S`, or by hovering with the mouse; select with `Enter`, `Space`, or left-click; press `Escape` to dismiss `OPTIONS` or `HISTORY`.
- From `PlayScene` in `ready`, `paused`, `dead`, or `cleared`, press `T` to return to `TitleScene`.

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Viewport is `1280x720` on `TitleScene` (`IRON HULL`) with a clean `localStorage` state (`CONTINUE GAME` disabled).

- **Capture fresh TitleScene state.** Capture `/tmp/pendulum-verify-evidence/<run-id>/title-fresh.png`. The screen shows `IRON HULL`, `NEW GAME` highlighted, `CONTINUE GAME` dimmed/disabled, `OPTIONS`, and `HISTORY`, with no `#dev-panel-toggle` in the DOM.
- **Choose the first-launch option.** Press `Enter` to select `NEW GAME`, then capture `/tmp/pendulum-verify-evidence/<run-id>/title-first-launch-prompt.png`. The prompt offers `RUN TUTORIAL` and `SKIP TO SECTOR 01`. Press `ArrowDown` and `Enter` to skip to Stage 1 `ready`. Press `t` to return to `TitleScene` before testing the other title features.
- **Open and close HISTORY dossier modal.** Navigate to `HISTORY` (`press ArrowDown` twice or `press s` twice from `NEW GAME`, skipping disabled `CONTINUE GAME`, or click the `HISTORY` row), press `Enter`, wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/title-history.png`. The modal displays `CIVIC ARCHIVE DOSSIER // RIG-09 "PENDULUM"`. Press `Escape` and wait `150` ms to return to the main menu.
- **Open OPTIONS modal and toggle settings.** Navigate to `OPTIONS`, press `Enter`, wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/title-options.png` showing `AUDIO SFX`, `SCREEN SHAKE`, `CLEAR SAVED RUN`, and `BACK [ESC]`. Press `Enter` on `AUDIO SFX` to toggle it, press `ArrowDown` + `Enter` on `SCREEN SHAKE` to toggle it, capture `/tmp/pendulum-verify-evidence/<run-id>/title-options-toggled.png`, restore both toggles, and press `Escape` to close the modal.
- **Start a run, return via T, and verify CONTINUE GAME persistence.** Select `NEW GAME` (`press Enter`), wait `250` ms to enter Stage 1 `ready`, then press `2` to advance to Stage 2 `ready` (`wait 150`) and press `t` (`wait 250`) to return to `TitleScene`. Capture `/tmp/pendulum-verify-evidence/<run-id>/title-continue-enabled.png`. `CONTINUE GAME` is now enabled and highlighted by default. Press `Enter` (`wait 250`) and confirm `PlayScene` resumes on `STAGE 2/3 · DEBRIS CHOKEPOINT`.
- **Clear saved run via OPTIONS.** Press `t` to return to `TitleScene`, open `OPTIONS`, navigate to `CLEAR SAVED RUN`, press `Enter`, close with `Escape`, and capture `/tmp/pendulum-verify-evidence/<run-id>/title-save-cleared.png`. `CONTINUE GAME` returns to its disabled state.
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- `TitleScene` renders all buttons on `<canvas>`, not as DOM elements; drive it with keyboard (`ArrowUp`/`ArrowDown`/`W`/`S`, `Enter`/`Space`, `Escape`) or canvas coordinates via `mouse move` + `mouse down`/`up`.
- When a saved run exists in `localStorage`, `TitleScene` highlights `CONTINUE GAME` by default instead of `NEW GAME`; pressing `Enter` immediately resumes the saved stage rather than starting fresh on Stage 1.
- `T` only returns to `TitleScene` from `PlayScene` overlays (`ready`, `paused`, `dead`, `cleared`), not during live `playing`.
