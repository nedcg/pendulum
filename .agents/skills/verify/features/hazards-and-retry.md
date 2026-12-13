# Hazards and retry

Drifting into the scrolling left hazard wall or past the upper, lower, or far-right sector boundaries ends the run with the `SIGNAL LOST` overlay and lets the player immediately retry the same stage with `R`, `Space`, or `Enter`.

## Sub-features

- `boundary-death` transitions from `playing` to `dead` and displays the `SIGNAL LOST` card with boundary reason and elapsed time.
- `death-retry-confirm` resets the stage back to `ready` when pressing `R`, `Space`, or `Enter` on the `SIGNAL LOST` screen.

## How to get to it (user POV)

- Start play and let the robot drift into the left hazard wall (or recoil left/up/down past a drift boundary).
- On the `SIGNAL LOST` overlay, press `R`, `Space`, or `Enter` to retry.

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Stage 1 (`Drift Yard`) is in `ready` state (press `1` if needed).

- **Trigger left hazard wall death.** Aim right at `(900, 360)` with `agent-browser --session pendulum-<run-id> mouse move 900 360`, press `Space` (`agent-browser --session pendulum-<run-id> press Space`) to recoil left toward the left hazard wall, wait `1400` ms (`agent-browser --session pendulum-<run-id> wait 1400`), and capture `/tmp/pendulum-verify-evidence/<run-id>/hazard-signal-lost.png`. The red-bordered `SIGNAL LOST` card appears with `Consumed by the left hazard wall`, elapsed time, and `Press R or SPACE to Retry`.
- **Retry via Space.** Press `Space` (`agent-browser --session pendulum-<run-id> press Space`), wait `200` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/hazard-retried.png`. The `SIGNAL LOST` card is replaced by the `THE PENDULUM` ready card for `Stage 1/3 · Drift Yard` with the robot back at spawn.
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- On Stage 1 (`robotSpawn.x = 220`, `scrollSpeed = 65 px/s`, `OOB_MARGIN_LEFT = 36`, recoil `260 px/s`), firing right once reaches the left boundary in roughly `0.8s`–`1.2s`. If `1400 ms` is still in flight on a slow machine, wait an additional `500 ms` before asserting `SIGNAL LOST`.
- Pressing `Space` on `SIGNAL LOST` resets to `ready` rather than firing the cannon immediately.
