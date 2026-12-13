# Boot and ready overlay

Booting The Pendulum mounts the full `1280x720` Phaser canvas, displays the top HUD bar and bottom control hint, and holds Stage 1 (`Drift Yard`) paused in the `ready` phase behind the `THE PENDULUM` title card until the player takes their first action.

## Sub-features

- `boot-canvas` mounts `<canvas>` inside `#app` at `1280x720` with zero uncaught errors and renders the collapsed top-right `DEV` toggle button (`#dev-panel-toggle`, `aria-expanded="false"`, `#dev-panel` hidden).
- `ready-hud` renders `STAGE 1/3 · DRIFT YARD`, stage progress bar, `L [Q/LMB] STOWED`, `R [E/RMB] STOWED`, `CANNON READY`, and `SFX ON [M]`.
- `ready-overlay` displays the centered `THE PENDULUM` card with `Stage 1/3 · Drift Yard`, hook/cannon control lines, and prompt `Fire cannon or launch either hook to begin`.
- `ready-dismiss` dismisses the overlay and starts live play on the first cannon shot or harpoon launch.

## How to get to it (user POV)

- Open the game URL in a browser.
- Press `1`, `2`, `3`, or `R` during play to return to a stage's `ready` overlay.

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Viewport is `1280x720` on Stage 1 `ready` state.

- **Capture initial ready state.** Run `agent-browser --session pendulum-<run-id> screenshot /tmp/pendulum-verify-evidence/<run-id>/boot-ready.png`. The screenshot shows the `THE PENDULUM` card, `Stage 1/3 · Drift Yard`, `L [Q/LMB] STOWED`, `R [E/RMB] STOWED`, `CANNON READY`, `SFX ON [M]`, and the collapsed `DEV` button at top-right.
- **Confirm idle hold.** Wait `400` ms without input (`agent-browser --session pendulum-<run-id> wait 400`) and run `agent-browser --session pendulum-<run-id> diff screenshot --baseline /tmp/pendulum-verify-evidence/<run-id>/boot-ready.png`. The overlay remains visible and the robot does not drift off spawn.
- **Dismiss ready overlay.** Press `Space` (`agent-browser --session pendulum-<run-id> press Space`), wait `200` ms (`agent-browser --session pendulum-<run-id> wait 200`), and capture `/tmp/pendulum-verify-evidence/<run-id>/boot-playing.png`. The centered `THE PENDULUM` card disappears, the bottom control hint dims, and the robot begins moving.
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- Moving the mouse rotates the aim reticle/robot aim while still in `ready`, which causes minor pixel diffs if the pointer moves between baseline and check.
- Subtle background animations (starfield/hazard stripes) cause a tiny (~0.1%) pixel diff even while idle in `ready`; confirm the overlay stays visible rather than expecting 0.00% diff.
- Pressing `Enter` in the `ready` phase does not start the game; only `Space`, `Q`/`LMB`, or `E`/`RMB` starts play.
