# Boot and ready overlay

Booting IRON HULL mounts the `1280x720` Phaser canvas on `TitleScene` (`IRON HULL`) without `#dev-panel-toggle`. On a fresh profile, `NEW GAME` opens a first-launch prompt where you can run the tutorial or skip to Stage 1. Choosing either option enters `PlayScene`, mounts `#dev-panel-toggle`, displays the bulkhead HUD (`SECT`, `HULL`, `L-HOOK`, `R-HOOK`, `CANNON`), and holds the selected stage in `ready` behind the `RIG-09 "PENDULUM"` card until you act.

## Sub-features

- `boot-canvas-title` mounts `<canvas>` inside `#app` at `1280x720` on `TitleScene` (`IRON HULL`) with zero uncaught errors and does not mount `#dev-panel-toggle` until `PlayScene` starts.
- `play-scene-mount` enters `PlayScene` from `NEW GAME` or `CONTINUE GAME` and mounts the collapsed top-right `DEV` toggle button (`#dev-panel-toggle`, `aria-expanded="false"`, `#dev-panel` hidden).
- `first-launch-prompt` offers `RUN TUTORIAL` or `SKIP TO SECTOR 01` after `NEW GAME` on a fresh profile.
- `ready-hud` renders the bulkhead gauges (`SECT`, `HULL`, `L-HOOK`, `R-HOOK`, `CANNON`), `STAGE 1/3 · DRIFT YARD`, `SCORE 0`, `L [Q/LMB] STOWED`, `R [E/RMB] STOWED`, and `SFX ON [M]`.
- `ready-overlay` displays the centered `RIG-09 "PENDULUM"` card with `Stage 1/3 · Drift Yard`, hook/cannon/overload control lines, and a prompt ending with `· [T] Title`.
- `ready-dismiss` dismisses the overlay and starts live play on the first cannon shot (`Space`) or harpoon launch (`Q`/`LMB` or `E`/`RMB`).

## How to get to it (user POV)

- Open the game URL in a browser to land on `TitleScene`, then press `Enter`/`Space` or click `NEW GAME`. On a fresh profile, choose `RUN TUTORIAL` or `SKIP TO SECTOR 01`. Choose `CONTINUE GAME` to resume a saved run.
- Press `1`, `2`, `3`, or `R` during play to return to a stage's `ready` overlay.

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Viewport is `1280x720` on `TitleScene` (`IRON HULL`).

- **Confirm TitleScene boot without Dev Panel.** Capture `/tmp/pendulum-verify-evidence/<run-id>/boot-title.png` and verify `#dev-panel-toggle` is not mounted (`agent-browser --session pendulum-<run-id> eval "document.querySelector('#dev-panel-toggle') === null"` returns `true`).
- **Choose the first-launch path.** On a fresh profile, the `NEW GAME` choice opens a prompt. Capture `/tmp/pendulum-verify-evidence/<run-id>/first-launch-prompt.png`. Press `ArrowDown` and `Enter` (`agent-browser --session pendulum-<run-id> press ArrowDown && agent-browser --session pendulum-<run-id> press Enter`) to choose `SKIP TO SECTOR 01` and reach Stage 1 `ready`. Press `Enter` on the default `RUN TUTORIAL` option to enter the tutorial instead.
- **Enter Stage 1 ready state.** After choosing `SKIP TO SECTOR 01`, wait `250` ms and capture `/tmp/pendulum-verify-evidence/<run-id>/boot-ready.png`. The screenshot shows the `RIG-09 "PENDULUM"` card (`Stage 1/3 · Drift Yard`, hook and dual-hook overload notes, prompt ending with `· [T] Title`), top HUD gauges (`SECT`, `HULL`, `L-HOOK`, `R-HOOK`, `CANNON`), `SCORE 0`, `L [Q/LMB] STOWED`, `R [E/RMB] STOWED`, `SFX ON [M]`, and the collapsed `DEV` button at top-right.
- **Confirm idle hold.** Wait `400` ms without input (`agent-browser --session pendulum-<run-id> wait 400`) and run `agent-browser --session pendulum-<run-id> diff screenshot --baseline /tmp/pendulum-verify-evidence/<run-id>/boot-ready.png`. The overlay remains visible and the robot does not drift off spawn.
- **Dismiss ready overlay.** Press `Space` (`agent-browser --session pendulum-<run-id> press Space`, or `q`, `e`, LMB, RMB), wait `200` ms (`agent-browser --session pendulum-<run-id> wait 200`), and capture `/tmp/pendulum-verify-evidence/<run-id>/boot-playing.png`. The centered `RIG-09 "PENDULUM"` card disappears, the bottom control hint dims, and the robot begins moving.
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- Moving the mouse rotates the aim reticle/robot aim while still in `ready`, which causes minor pixel diffs if the pointer moves between baseline and check.
- Subtle background animations (starfield/hazard stripes) cause a tiny (~0.1%) pixel diff even while idle in `ready`; confirm the overlay stays visible rather than expecting 0.00% diff.
- Pressing `Enter` in the `PlayScene` `ready` phase does not start the game; only `Space`, `Q`/`LMB`, or `E`/`RMB` starts play.
- `#dev-panel-toggle` exists only while `PlayScene` is active; returning to `TitleScene` via `T` unmounts it.
