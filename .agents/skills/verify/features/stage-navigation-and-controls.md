# Stage navigation and controls

Players can jump directly to any of the three stages with keys `1`, `2`, and `3`, pause and resume live play with `P` or `Escape`, return to `TitleScene` with `T` from non-playing overlays, restart the current stage (or Stage 3 boss checkpoint) with `R`, toggle procedural Web Audio sound effects with `M`, and toggle the Development Panel with `` ` ``, `F2`, or `#dev-panel-toggle`. On-screen touch controls provide a circular aim pad on the left, both hooks and the cannon in a right-side action cluster, plus pause, restart, title, mute, and phase actions when enabled in `OPTIONS` or detected automatically on a compact screen or coarse pointer. On iPhone, add IRON HULL to the Home Screen and launch its icon to play without Safari's browser controls.

## Sub-features

- `stage-select-1-2-3` switches immediately to Stage 1 (`Drift Yard`), Stage 2 (`Debris Chokepoint`), or Stage 3 (`Slingshot Run`) in the `ready` state (pressing `3` always performs a full Stage 3 reset).
- `pause-resume` toggles the `PAUSED` overlay during `playing` via `P` or `Escape`, freezing physics until resumed with `P` or `Escape`.
- `return-to-title` transitions from `PlayScene` back to `TitleScene` via `T` while in `ready`, `paused`, `dead`, or `cleared`.
- `stage-restart` resets the active stage back to its `ready` overlay and spawn position via `R` (or resets to the Stage 3 boss checkpoint once reached, whereas pressing `3` resets all of Stage 3).
- `audio-mute-toggle` toggles procedural sound effects via `M` and persists the mute preference in `localStorage`; the state is visible in the Dev Panel's `#dev-sfx-toggle`.
- `dev-panel-shortcut` toggles `#dev-panel` visibility via `` ` ``, `F2`, or `#dev-panel-toggle`.
- `touch-aim-pad` aims by dragging the left circular pad; its knob recenters on release while the last aim direction remains active.
- `touch-control-buttons` groups both hook controls and the cannon on the right, with pause, restart, title, mute, and phase-action controls retained.
- `iphone-safari-home-screen` opens IRON HULL without Safari's browser controls after the player adds it to the iPhone Home Screen and launches its icon. A regular Safari tab shows the installation steps when page fullscreen is unavailable.

## How to get to it (user POV)

- Press `1`, `2`, or `3` at any time in `PlayScene` to load that stage.
- Press `P` or `Escape` during play to pause or resume.
- Press `T` from `ready`, `paused`, `dead`, or `cleared` to return to `TitleScene`.
- Press `R` at any time to restart the current stage (or retry the Stage 3 boss checkpoint once reached).
- Press `M` at any time to mute or unmute sound effects.
- Press `` ` `` or `F2`, or click the top-right `DEV` button, to toggle the Development Panel.
- Set `TOUCH CONTROLS` to `ON` in `TitleScene` `OPTIONS`, or use `AUTO` on a compact screen or coarse-pointer device, to show on-screen controls.
- On a compact landscape screen, drag the lower-left `AIM` pad to aim and use the lower-right cluster for both hooks and the cannon.
- In iPhone Safari, tap **Share**, choose **Add to Home Screen**, then open IRON HULL from its icon.

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Entered `PlayScene` from `TitleScene` (`agent-browser --session pendulum-<run-id> press Enter`) on Stage 1 (`Drift Yard`) `ready` state. If the first-launch prompt appears, press `ArrowDown` and `Enter` to choose `SKIP TO SECTOR 01`.

- **Switch to Stage 2.** Run `agent-browser --session pendulum-<run-id> press 2`, wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/stage-2.png`. The HUD reads `STAGE 2/3 · DEBRIS CHOKEPOINT` and the `RIG-09 "PENDULUM"` overlay body reads `Stage 2/3 · Debris Chokepoint`.
- **Switch to Stage 3.** Run `agent-browser --session pendulum-<run-id> press 3`, wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/stage-3.png`. The HUD reads `STAGE 3/3 · SLINGSHOT RUN` and the `RIG-09 "PENDULUM"` overlay body reads `Stage 3/3 · Slingshot Run`.
- **Start play, pause/resume, and restart with R.** Press `Space`, wait `250` ms, verify overlay disappeared, press `p` (or `Escape`), wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/stage-3-paused.png` (`PAUSED` overlay visible with `[T] Title` option). Press `p` again to resume, then press `r`, wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/stage-3-restarted.png`. The `RIG-09 "PENDULUM"` overlay returns for `Stage 3/3 · Slingshot Run` with hooks `STOWED`.
- **Toggle mute.** With the Dev Panel collapsed, press `m`, click `#dev-panel-toggle`, wait `100` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/mute-off.png`. `#dev-sfx-toggle` has `aria-pressed="false"`. Collapse the panel, press `m` again, reopen the panel, and capture `/tmp/pendulum-verify-evidence/<run-id>/mute-on.png`; `#dev-sfx-toggle` has `aria-pressed="true"`. Collapse the panel.
- **Return to TitleScene via T and resume.** From `ready` (or `paused`), press `t`, wait `200` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/returned-title.png` (`TitleScene` is visible and `CONTINUE GAME` is enabled). Press `Enter` to re-enter `PlayScene`, then press `1` and wait `150` ms so the session returns to baseline Stage 1.
- **Verify on-screen touch controls.** From Stage 1 `ready`, press `t` to return to `TitleScene`. Press `ArrowDown` twice to select `OPTIONS`, then `Enter` to open it. Press `ArrowDown` three times to select `TOUCH CONTROLS`, then press `Enter` until its value reads `ON`. Press `Escape` to close `OPTIONS`, `ArrowUp` twice to select the saved `CONTINUE GAME` entry, and `Enter` to resume. In Stage 1 `ready`, capture `/tmp/pendulum-verify-evidence/<run-id>/touch-controls-ready.png`. The `#touch-aim-pad` is visible on the left, and `#touch-btn-left-hook`, `#touch-btn-right-hook`, and `#touch-btn-cannon` are grouped on the right alongside `#touch-btn-pause`, `#touch-btn-restart`, `#touch-btn-title`, and `#touch-btn-mute`. Press `Space` to start play, click `#touch-btn-pause`, and capture `/tmp/pendulum-verify-evidence/<run-id>/touch-controls-paused.png`; the `PAUSED` overlay appears. Click `#touch-btn-pause` to resume, then click `#touch-btn-title` to return to `TitleScene`. Press `ArrowDown` twice to select `OPTIONS`, press `Enter`, then press `ArrowDown` three times to select `TOUCH CONTROLS`. Press `Enter` until its value reads `AUTO`. Press `Escape`, `ArrowUp` twice, and `Enter` to resume the saved Stage 1 run.
- **Verify compact landscape aim and spacing.** Enter Stage 1 `ready` with `TOUCH CONTROLS` set to `AUTO`. Set the browser viewport to `844x390`. Capture `/tmp/pendulum-verify-evidence/<run-id>/touch-controls-landscape.png`. Confirm the `AIM` pad sits at lower left. Confirm both hooks and the cannon fit at lower right. Confirm the utility bar stays centered along the bottom and the phase action stays above it.

  Drag the pad from its center near `(76, 318)` toward `(106, 288)`. Run these commands in order:

  - `agent-browser --session pendulum-<run-id> mouse move 76 318`
  - `agent-browser --session pendulum-<run-id> mouse down left`
  - `agent-browser --session pendulum-<run-id> mouse move 106 288`

  The knob moves within the circle and the aim indicator points upper-right. Run `agent-browser --session pendulum-<run-id> mouse up left`. The knob returns to center while the aim indicator keeps its direction. Repeat with pointer cancellation, browser blur, and document hide. Each action recenters the knob without resetting the aim direction.
- **Verify compact landscape fullscreen.**
  1. Set the viewport to `844x390` with `agent-browser --session pendulum-<run-id> set viewport 844 390`.
  2. Capture `/tmp/pendulum-verify-evidence/<run-id>/fullscreen-landscape-before.png`.
  3. Emulate a coarse pointer in desktop Chromium:

     ```sh
     agent-browser --session pendulum-<run-id> eval "(() => { const prototype = Object.getPrototypeOf(matchMedia('(pointer: coarse)')); Object.defineProperty(prototype, 'matches', { configurable: true, get() { return this.media.includes('pointer: coarse'); } }); window.dispatchEvent(new Event('resize')); })()"
     ```

     This overrides the pointer media query. It does not emulate physical device rotation.
  4. Wait for fullscreen or the fallback with `agent-browser --session pendulum-<run-id> wait --fn "document.fullscreenElement !== null || document.querySelector('#orientation-guard')?.hidden === false"`.
  5. If `document.fullscreenElement` is set, skip to step 8.
  6. If the browser rejects the request, confirm the OrientationGuard shows the browser error, `ENTER FULLSCREEN`, and `CONTINUE WINDOWED`. Capture `/tmp/pendulum-verify-evidence/<run-id>/fullscreen-landscape-fallback.png`.
  7. Click `#orientation-fullscreen-btn`. Confirm `document.fullscreenElement` is set.
  8. Capture `/tmp/pendulum-verify-evidence/<run-id>/fullscreen-landscape-entered.png`.
  9. Exit fullscreen with the browser control. Confirm the retry prompt returns.
  10. Click `#orientation-dismiss-btn`. Confirm the prompt closes.
  11. Set the viewport to `390x844`, then `844x390`. Confirm portrait still shows `ROTATE DEVICE` and `FULLSCREEN & ROTATE`. Confirm compact landscape attempts fullscreen again.
  12. Verify physical orientation on a mobile device or simulator.
- **Verify desktop landscape stays windowed.** Disable coarse-pointer emulation and set the viewport to `1280x720`. Confirm the OrientationGuard stays hidden and the browser remains windowed.
- **Emulate the iPhone Safari tab fallback.** Set the viewport to `844x390`. Run `agent-browser --session pendulum-<run-id> eval "(() => { const media = Object.getPrototypeOf(matchMedia('(pointer: coarse)')); Object.defineProperty(media, 'matches', { configurable: true, get() { return this.media.includes('(pointer: coarse)'); } }); Object.defineProperty(Object.getPrototypeOf(navigator), 'standalone', { configurable: true, get() { return false; } }); Object.defineProperty(document.documentElement, 'requestFullscreen', { configurable: true, value: undefined }); window.dispatchEvent(new Event('resize')); })()"`. Wait for `#orientation-guard` to appear and capture `/tmp/pendulum-verify-evidence/<run-id>/safari-tab-install-guidance.png`. Confirm the title is `PLAY FROM HOME SCREEN` and the body gives the Share and Add to Home Screen steps.
- **Emulate an iPhone Home Screen launch.** Run `agent-browser --session pendulum-<run-id> eval "(() => { const media = Object.getPrototypeOf(matchMedia('(display-mode: standalone)')); Object.defineProperty(media, 'matches', { configurable: true, get() { return this.media.includes('(pointer: coarse)') || this.media.includes('(display-mode: standalone)'); } }); window.dispatchEvent(new Event('resize')); })()"`. Confirm `matchMedia('(display-mode: standalone)').matches` is true, `#orientation-guard` is hidden, and `document.fullscreenElement` is `null`. Capture `/tmp/pendulum-verify-evidence/<run-id>/standalone-landscape.png`. This emulates app display mode in Chromium. It does not test iPhone Safari or Home Screen installation.
- **Verify on iPhone Safari.** On an iPhone, open the deployed site in Safari, tap **Share**, choose **Add to Home Screen**, and launch IRON HULL from its new icon in landscape. Confirm Safari's browser controls are absent and the OrientationGuard is hidden. Rotate to portrait and confirm `ROTATE DEVICE` appears. Return to the regular Safari tab in landscape and confirm the Home Screen installation guidance appears. Capture screenshots on the device and record the iOS version. This route requires an iPhone and cannot run in `agent-browser`.
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- Audio mute state (`M`) and active stage progress persist in `localStorage` across page reloads and `TitleScene` round-trips, whereas Dev Panel parameters live only in memory for the current `PlayScene` session (they persist across stage switches `1`/`2`/`3` and restarts `R`, but reset when reloading or leaving `PlayScene`).
- Pressing `T` returns to `TitleScene` only from `ready`, `paused`, `dead`, or `cleared` — not directly during active `playing` (pause first with `P` or `Escape`).
- Pressing `R` resets the current stage index (and restarts at the boss checkpoint if already on the Stage 3 boss encounter); press `3` to force a full Stage 3 reset from the start.
- iPhone Safari cannot make an ordinary tab fullscreen. Add IRON HULL to the Home Screen and launch its icon for the full-screen web app.
- Chromium display-mode emulation checks the app's standalone behavior but does not verify Safari's browser controls or iPhone installation.
