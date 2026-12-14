# Boot and ready overlay

Booting IRON HULL mounts the `1280x720` Phaser canvas on `TitleScene` (`IRON HULL`) without `#dev-panel-toggle`. Starting a run via `NEW GAME` or `CONTINUE GAME` enters `PlayScene`, mounts `#dev-panel-toggle`, displays the vintage analog bulkhead HUD (`SECT`, `HULL`, `SHLD`), and holds Stage 1 (`Drift Yard`) paused in `ready` behind the `RIG-09 "PENDULUM"` card until the player takes their first action.

## Sub-features

- `boot-canvas-title` mounts `<canvas>` inside `#app` at `1280x720` on `TitleScene` (`IRON HULL`) with zero uncaught errors and does not mount `#dev-panel-toggle` until `PlayScene` starts.
- `play-scene-mount` enters `PlayScene` from `NEW GAME` or `CONTINUE GAME` and mounts the collapsed top-right `DEV` toggle button (`#dev-panel-toggle`, `aria-expanded="false"`, `#dev-panel` hidden).
- `ready-hud` renders three vintage analog bulkhead gauges (`SECT`, `HULL`, `SHLD`), `STAGE 1/3 · DRIFT YARD`, `SCORE 0`, `L [Q/LMB] STOWED`, `R [E/RMB] STOWED`, `CANNON READY`, and `SFX ON [M]`.
- `ready-overlay` displays the centered `RIG-09 "PENDULUM"` card with `Stage 1/3 · Drift Yard`, hook/cannon/overload/`W Shield` control lines, and a prompt ending with `· [T] Title`.
- `ready-dismiss` dismisses the overlay and starts live play on the first cannon shot (`Space`), harpoon launch (`Q`/`LMB` or `E`/`RMB`), or shield activation (`W`).

## How to get to it (user POV)

- Open the game URL in a browser to land on `TitleScene`, then press `Enter`/`Space` or click `NEW GAME` (or `CONTINUE GAME`) to reach the `PlayScene` `ready` overlay.
- Press `1`, `2`, `3`, or `R` during play to return to a stage's `ready` overlay.

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Viewport is `1280x720` on `TitleScene` (`IRON HULL`).

- **Confirm TitleScene boot without Dev Panel.** Capture `/tmp/pendulum-verify-evidence/<run-id>/boot-title.png` and verify `#dev-panel-toggle` is not mounted (`agent-browser --session pendulum-<run-id> eval "document.querySelector('#dev-panel-toggle') === null"` returns `true`).
- **Enter Stage 1 ready state.** Press `Enter` (`agent-browser --session pendulum-<run-id> press Enter`), wait `250` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/boot-ready.png`. The screenshot shows the `RIG-09 "PENDULUM"` card (`Stage 1/3 · Drift Yard`, `W Shield` and dual-hook overload notes, prompt ending with `· [T] Title`), top HUD gauges (`SECT`, `HULL`, `SHLD`), `SCORE 0`, `L [Q/LMB] STOWED`, `R [E/RMB] STOWED`, `CANNON READY`, `SFX ON [M]`, and the collapsed `DEV` button at top-right.
- **Confirm idle hold.** Wait `400` ms without input (`agent-browser --session pendulum-<run-id> wait 400`) and run `agent-browser --session pendulum-<run-id> diff screenshot --baseline /tmp/pendulum-verify-evidence/<run-id>/boot-ready.png`. The overlay remains visible and the robot does not drift off spawn.
- **Dismiss ready overlay.** Press `Space` (`agent-browser --session pendulum-<run-id> press Space`, or `w`, `q`, `e`, LMB, RMB), wait `200` ms (`agent-browser --session pendulum-<run-id> wait 200`), and capture `/tmp/pendulum-verify-evidence/<run-id>/boot-playing.png`. The centered `RIG-09 "PENDULUM"` card disappears, the bottom control hint dims, and the robot begins moving.
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- Moving the mouse rotates the aim reticle/robot aim while still in `ready`, which causes minor pixel diffs if the pointer moves between baseline and check.
- Subtle background animations (starfield/hazard stripes) cause a tiny (~0.1%) pixel diff even while idle in `ready`; confirm the overlay stays visible rather than expecting 0.00% diff.
- Pressing `Enter` in the `PlayScene` `ready` phase does not start the game; only `Space`, `Q`/`LMB`, `E`/`RMB`, or `W` starts play.
- `#dev-panel-toggle` exists only while `PlayScene` is active; returning to `TitleScene` via `T` unmounts it.
