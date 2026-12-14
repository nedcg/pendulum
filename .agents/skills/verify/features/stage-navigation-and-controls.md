# Stage navigation and controls

Players can jump directly to any of the three stages with keys `1`, `2`, and `3`, pause and resume live play with `P` or `Escape`, return to `TitleScene` with `T` from non-playing overlays, restart the current stage (or Stage 3 boss checkpoint) with `R`, toggle procedural Web Audio sound effects with `M`, and toggle the Development Panel with `` ` ``, `F2`, or `#dev-panel-toggle`.

## Sub-features

- `stage-select-1-2-3` switches immediately to Stage 1 (`Drift Yard`), Stage 2 (`Debris Chokepoint`), or Stage 3 (`Slingshot Run`) in the `ready` state (pressing `3` always performs a full Stage 3 reset).
- `pause-resume` toggles the `PAUSED` overlay during `playing` via `P` or `Escape`, freezing physics until resumed with `P` or `Escape`.
- `return-to-title` transitions from `PlayScene` back to `TitleScene` via `T` while in `ready`, `paused`, `dead`, or `cleared`.
- `stage-restart` resets the active stage back to its `ready` overlay and spawn position via `R` (or resets to the Stage 3 boss checkpoint once reached, whereas pressing `3` resets all of Stage 3).
- `audio-mute-toggle` switches the HUD between `SFX ON [M]` and `SFX OFF [M]` via `M` and persists the mute preference in `localStorage`.
- `dev-panel-shortcut` toggles `#dev-panel` visibility via `` ` ``, `F2`, or `#dev-panel-toggle`.

## How to get to it (user POV)

- Press `1`, `2`, or `3` at any time in `PlayScene` to load that stage.
- Press `P` or `Escape` during play to pause or resume.
- Press `T` from `ready`, `paused`, `dead`, or `cleared` to return to `TitleScene`.
- Press `R` at any time to restart the current stage (or retry the Stage 3 boss checkpoint once reached).
- Press `M` at any time to mute or unmute sound effects.
- Press `` ` `` or `F2`, or click the top-right `DEV` button, to toggle the Development Panel.

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Entered `PlayScene` from `TitleScene` (`agent-browser --session pendulum-<run-id> press Enter`) on Stage 1 (`Drift Yard`) `ready` state.

- **Switch to Stage 2.** Run `agent-browser --session pendulum-<run-id> press 2`, wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/stage-2.png`. The HUD reads `STAGE 2/3 · DEBRIS CHOKEPOINT` and the `RIG-09 "PENDULUM"` overlay body reads `Stage 2/3 · Debris Chokepoint`.
- **Switch to Stage 3.** Run `agent-browser --session pendulum-<run-id> press 3`, wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/stage-3.png`. The HUD reads `STAGE 3/3 · SLINGSHOT RUN` and the `RIG-09 "PENDULUM"` overlay body reads `Stage 3/3 · Slingshot Run`.
- **Start play, pause/resume, and restart with R.** Press `Space`, wait `250` ms, verify overlay disappeared, press `p` (or `Escape`), wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/stage-3-paused.png` (`PAUSED` overlay visible with `[T] Title` option). Press `p` again to resume, then press `r`, wait `150` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/stage-3-restarted.png`. The `RIG-09 "PENDULUM"` overlay returns for `Stage 3/3 · Slingshot Run` with hooks `STOWED`.
- **Toggle mute.** Press `m`, wait `100` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/mute-off.png`. The top-right HUD reads `SFX OFF [M]` in red. Press `m` again, wait `100` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/mute-on.png`. The top-right HUD returns to `SFX ON [M]`.
- **Return to TitleScene via T and resume.** From `ready` (or `paused`), press `t`, wait `200` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/returned-title.png` (`TitleScene` is visible and `CONTINUE GAME` is enabled). Press `Enter` to re-enter `PlayScene`, then press `1` and wait `150` ms so the session returns to baseline Stage 1.
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- Audio mute state (`M`) and active stage progress persist in `localStorage` across page reloads and `TitleScene` round-trips, whereas Dev Panel parameters live only in memory for the current `PlayScene` session (they persist across stage switches `1`/`2`/`3` and restarts `R`, but reset when reloading or leaving `PlayScene`).
- Pressing `T` returns to `TitleScene` only from `ready`, `paused`, `dead`, or `cleared` — not directly during active `playing` (pause first with `P` or `Escape`).
- Pressing `R` resets the current stage index (and restarts at the boss checkpoint if already on the Stage 3 boss encounter); press `3` to force a full Stage 3 reset from the start.
