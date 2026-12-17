# Dev panel

A collapsible top-right DOM overlay (`DEV`), mounted only while `PlayScene` is active, lets the player change language and SFX settings, tune ten live simulation parameters during play or in `ready`, and restore defaults with one click without triggering canvas hooks or cannon fire.

## Sub-features

- `dev-panel-collapsed-boot` mounts `#dev-panel-toggle` (`DEV`, `aria-expanded="false"`) below the HUD bar with `#dev-panel` hidden when `PlayScene` starts (not mounted on `TitleScene`).
- `dev-panel-toggle` opens and closes `#dev-panel` via `#dev-panel-toggle`, `` ` ``, or `F2`.
- `dev-panel-sliders` updates all 10 live range inputs (with Stage 1 default readouts):
  - `#dev-asteroid-density`: `0.25`–`2.5` (default `1.00x · 19`, rebuilds stage asteroid count)
  - `#dev-enemy-density`: `0`–`3` (default `1.00x · 2`, rebuilds stage enemy count)
  - `#dev-hook-chain-length`: `240`–`900` (default `560 px`)
  - `#dev-hook-reel-speed`: `60`–`320` (default `140 px/s`)
  - `#dev-hook-retract-time`: `100`–`2500` ms (default `0.38s`)
  - `#dev-hook-repair-time`: `0`–`10000` ms (default `3.00s`)
  - `#dev-projectile-speed`: `0.4`–`2.0` (default `1.0x · 980 px/s`)
  - `#dev-scroll-speed`: `0.2`–`3.0` (default `1.0x · 17 px/s`)
  - `#dev-chain-disable`: `300`–`5000` ms (default `1.8s`)
  - `#dev-overload-explosion-ratio`: `0.25`–`2.5` (default `1.00x`)
- `dev-panel-reset` restores all 10 sliders to their default values via `#dev-reset-defaults`.

## How to get to it (user POV)

- Enter `PlayScene` from `TitleScene` (`NEW GAME` or `CONTINUE GAME`).
- Click the top-right `DEV` button (`#dev-panel-toggle`) or press `` ` `` / `F2`.
- Change the language or SFX setting, drag any of the ten sliders, or click `Reset Defaults`.

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Entered `PlayScene` from `TitleScene` (`agent-browser --session pendulum-<run-id> press Enter`) on Stage 1 (`Drift Yard`) `ready` state so `#dev-panel-toggle` is mounted. If the first-launch prompt appears, press `ArrowDown` and `Enter` to choose `SKIP TO SECTOR 01`.

- **Open panel and check defaults.** Click `#dev-panel-toggle` (`agent-browser --session pendulum-<run-id> click "#dev-panel-toggle"`), wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/dev-panel-open.png`. `#dev-panel` is visible with all 10 default Stage 1 readouts: `1.00x · 19`, `1.00x · 2`, `560 px`, `140 px/s`, `0.38s`, `3.00s`, `1.0x · 980 px/s`, `1.0x · 17 px/s`, `1.8s`, and `1.00x`.
- **Adjust sliders and observe live changes.** Update `#dev-asteroid-density` to `2.0`, `#dev-enemy-density` to `2.0`, `#dev-hook-chain-length` to `600`, `#dev-hook-reel-speed` to `240`, `#dev-hook-retract-time` to `1000`, `#dev-hook-repair-time` to `5000`, `#dev-projectile-speed` to `1.5`, `#dev-scroll-speed` to `2.0`, `#dev-chain-disable` to `2200`, and `#dev-overload-explosion-ratio` to `1.5` via `input` events. Wait `150` ms and capture `/tmp/pendulum-verify-evidence/<run-id>/dev-panel-tweaked.png`. Readouts update (`2.00x · 38`, `2.00x · 4`, `600 px`, `240 px/s`, `1.00s`, `5.00s`, `1.5x · 1470 px/s`, `2.0x · 34 px/s`, `2.2s`, and `1.50x`), and additional asteroids appear on the canvas.
- **Reset defaults and collapse.** Click `#dev-reset-defaults` (`agent-browser --session pendulum-<run-id> click "#dev-reset-defaults"`), wait `150` ms, confirm all 10 readouts return to `1.00x · 19`, `1.00x · 2`, `560 px`, `140 px/s`, `0.38s`, `3.00s`, `1.0x · 980 px/s`, `1.0x · 17 px/s`, `1.8s`, and `1.00x`, then click `#dev-panel-toggle` to collapse `#dev-panel`.
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- `#dev-panel-toggle` is not mounted on `TitleScene`; you must enter `PlayScene` first, and returning to `TitleScene` via `T` unmounts the panel.
- `DevPanel` stops pointer and keyboard event propagation inside `.dev-panel-root`, so dragging a slider never fires harpoons or the cannon. Clicking `DEV` or `Reset Defaults` blurs the button so game keys work immediately afterward.
- Dev parameter values live in memory for the active `PlayScene` session (they persist across stage switches `1`/`2`/`3` and restarts `R`, but reset if you reload or return to `TitleScene`); click `Reset Defaults` before leaving the session if later checks assume defaults.
