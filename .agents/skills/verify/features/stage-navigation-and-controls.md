# Stage navigation and controls

Players can jump directly to any of the three stages with keys `1`, `2`, and `3`, restart the current stage at any time with `R`, toggle procedural Web Audio sound effects with `M`, and toggle the Development Panel with `` ` ``, `F2`, or `#dev-panel-toggle`.

## Sub-features

- `stage-select-1-2-3` switches immediately to Stage 1 (`Drift Yard`), Stage 2 (`Debris Chokepoint`), or Stage 3 (`Slingshot Run`) in the `ready` state.
- `stage-restart` resets the active stage back to its `ready` overlay and spawn position via `R`.
- `audio-mute-toggle` switches the HUD between `SFX ON [M]` and `SFX OFF [M]` via `M`.
- `dev-panel-shortcut` toggles `#dev-panel` visibility via `` ` ``, `F2`, or `#dev-panel-toggle`.

## How to get to it (user POV)

- Press `1`, `2`, or `3` at any time to load that stage.
- Press `R` at any time to restart the current stage.
- Press `M` at any time to mute or unmute sound effects.
- Press `` ` `` or `F2`, or click the top-right `DEV` button, to toggle the Development Panel.

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Stage 1 (`Drift Yard`) is in `ready` state.

- **Switch to Stage 2.** Run `agent-browser --session pendulum-<run-id> press 2`, wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/stage-2.png`. The HUD reads `STAGE 2/3 · DEBRIS CHOKEPOINT` and the overlay body reads `Stage 2/3 · Debris Chokepoint`.
- **Switch to Stage 3.** Run `agent-browser --session pendulum-<run-id> press 3`, wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/stage-3.png`. The HUD reads `STAGE 3/3 · SLINGSHOT RUN` and the overlay body reads `Stage 3/3 · Slingshot Run`.
- **Start play and restart with R.** Press `Space`, wait `250` ms, verify overlay disappeared, then press `r`, wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/stage-3-restarted.png`. The `THE PENDULUM` overlay returns for `Stage 3/3 · Slingshot Run` with hooks `STOWED`.
- **Toggle mute.** Press `m`, wait `100` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/mute-off.png`. The top-right HUD reads `SFX OFF [M]` in red. Press `m` again, wait `100` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/mute-on.png`. The top-right HUD returns to `SFX ON [M]`.
- **Return to Stage 1.** Press `1` and wait `150` ms so the session returns to baseline Stage 1.
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- Mute state and Dev Panel parameters persist across stage switches (`1`/`2`/`3`) and restarts (`R`); restore `SFX ON [M]` and default dev params before leaving the session if subsequent checks assume defaults.
- Pressing `R` resets the current stage index, not Stage 1.
