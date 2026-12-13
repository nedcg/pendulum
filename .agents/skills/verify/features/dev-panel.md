# Dev panel

A collapsible top-right DOM overlay (`DEV`) lets the player tune Asteroid Density, Extra OOB Margin, and Scroll Speed Scale live during play or in `ready`, and restore defaults with one click without triggering canvas hooks or cannon fire.

## Sub-features

- `dev-panel-collapsed-boot` mounts `#dev-panel-toggle` (`DEV`, `aria-expanded="false"`) below the HUD bar with `#dev-panel` hidden.
- `dev-panel-toggle` opens and closes `#dev-panel` via `#dev-panel-toggle`, `` ` ``, or `F2`.
- `dev-panel-sliders` updates `#dev-asteroid-density` (`0.25x`–`2.50x`, rebuilds stage asteroid count), `#dev-oob-margin` (`0`–`360 px`, default `+120 px`), and `#dev-scroll-speed` (`0.2x`–`3.0x`, default `1.0x · 34 px/s` on Stage 1).
- `dev-panel-reset` restores default values (`1.00x`, `+120 px`, `1.0x`) via `#dev-reset-defaults`.

## How to get to it (user POV)

- Click the top-right `DEV` button (`#dev-panel-toggle`) or press `` ` `` / `F2`.
- Drag any of the three sliders or click `Reset Defaults`.

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Stage 1 (`Drift Yard`) is in `ready` state.

- **Open panel and check defaults.** Click `#dev-panel-toggle` (`agent-browser --session pendulum-<run-id> click "#dev-panel-toggle"`), wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/dev-panel-open.png`. `#dev-panel` is visible with readouts `1.00x · 17`, `+120 px`, and `1.0x · 34 px/s`.
- **Adjust sliders and observe live changes.** Update `#dev-asteroid-density` to `2.0`, `#dev-oob-margin` to `240`, and `#dev-scroll-speed` to `2.0` via `input` events, wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/dev-panel-tweaked.png`. Readouts show `2.00x · 34`, `+240 px`, and `2.0x · 68 px/s`, and additional asteroids appear on the canvas.
- **Reset defaults and collapse.** Click `#dev-reset-defaults` (`agent-browser --session pendulum-<run-id> click "#dev-reset-defaults"`), wait `150` ms, confirm readouts return to `1.00x · 17`, `+120 px`, `1.0x · 34 px/s`, then click `#dev-panel-toggle` to collapse `#dev-panel`.
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- `DevPanel` stops pointer and keyboard event propagation inside `.dev-panel-root`, so dragging a slider never fires harpoons or the cannon. Clicking `DEV` or `Reset Defaults` blurs the button so game keys work immediately afterward.
- Dev parameter values persist across stage switches (`1`/`2`/`3`) and restarts (`R`); reset defaults before leaving the session if later checks assume default `1.00x` density, `+120 px` OOB margin, and `1.0x` scroll speed.
