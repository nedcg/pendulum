# Hazards and retry

Drifting outside the visible viewport drains the rig's telemetry signal (`1400 ms` on the left edge, `3200 ms` on the top, bottom, and right edges, recovering at `1.6/s` when back inside) until it fails with `SIGNAL LOST`; losing all hull integrity triggers a `1100 ms` `dying` explosion followed by `HULL DESTROYED`. Both death screens let the player retry with `R`, `Space`, or `Enter`, or return to `TitleScene` with `T`.

## Sub-features

- `viewport-signal-drain` shows an edge glow and top-center signal bar while the robot is outside the viewport (`1400 ms` drain on the left edge, `3200 ms` on top/bottom/right edges; recovers at `1.6/s` once back inside).
- `signal-lost-death` transitions from `playing` to `dead` when telemetry reaches zero and displays the `SIGNAL LOST` card with `Time: <t> · Score: <s>` and `Press R or SPACE to Retry · [T] Title` (or `Retry Boss` on the Stage 3 boss checkpoint).
- `hull-destroyed-death` plays a `1100 ms` `dying` explosion when `HULL` reaches `0`, then displays the `HULL DESTROYED` card with `Time: <t> · Score: <s>` and `Press R or SPACE to Retry · [T] Title` (or `Retry Boss` on the Stage 3 boss checkpoint).
- `death-retry-confirm` resets the stage back to `ready` (`RIG-09 "PENDULUM"`) when pressing `R`, `Space`, or `Enter` on `SIGNAL LOST` or `HULL DESTROYED`, or returns to `TitleScene` when pressing `T`.

## How to get to it (user POV)

- Start play and recoil or drift past the left, top, bottom, or right viewport edge to watch signal drain and trigger `SIGNAL LOST`, or take lethal enemy/boss damage to trigger `HULL DESTROYED`.
- On the death overlay, press `R`, `Space`, or `Enter` to retry (or `T` to return to `TitleScene`).

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Entered `PlayScene` from `TitleScene` (`agent-browser --session pendulum-<run-id> press Enter`) and Stage 1 (`Drift Yard`) is in `ready` state (press `1` if needed).

- **Trigger left viewport-edge signal drain.** Aim right at `(900, 360)` with `agent-browser --session pendulum-<run-id> mouse move 900 360`, fire `Space` to recoil left across the left viewport edge, wait `1500` ms (`agent-browser --session pendulum-<run-id> wait 1500`), and capture `/tmp/pendulum-verify-evidence/<run-id>/hazard-signal-draining.png`. The left edge glows and the top-center signal bar is actively draining.
- **Observe SIGNAL LOST overlay.** Wait another `1600` ms (`agent-browser --session pendulum-<run-id> wait 1600`) and capture `/tmp/pendulum-verify-evidence/<run-id>/hazard-signal-lost.png`. The red-bordered `SIGNAL LOST` card appears with `Time: <t> · Score: <s>` and `Press R or SPACE to Retry · [T] Title`.
- **Retry via Space.** Press `Space` (`agent-browser --session pendulum-<run-id> press Space`), wait `200` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/hazard-retried.png`. The `SIGNAL LOST` card is replaced by the `RIG-09 "PENDULUM"` ready card for `Stage 1/3 · Drift Yard` with the robot back at spawn.
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- On Stage 1 (`robotSpawn.x = 220`, default `scrollSpeed = 17 px/s`, base recoil `260 px/s`), firing right once crosses the left edge and enters signal drain around `~0.8s` sim time, then drains for `1400 ms` before triggering `SIGNAL LOST` (`wait 1500` catches the active drain bar and `wait 1600` more reliably reaches `SIGNAL LOST`).
- Lowering `Scroll Speed Scale` in the Dev Panel slightly increases the time to cross the left edge, while returning inside the viewport recovers signal at `1.6/s`.
- `HULL DESTROYED` enters a `1100 ms` `dying` explosion before switching to `dead`; pair with `npm test` if you need deterministic hull-zero timing without waiting on enemy fire.
- Pressing `Space` on `SIGNAL LOST` or `HULL DESTROYED` resets to `ready` rather than firing the cannon immediately.
