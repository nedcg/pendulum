# Harpoons and swinging

The player aims with the mouse and independently toggles a left harpoon (`Q` or LMB) and a right harpoon (`E` or RMB) to latch onto anchor asteroids, swing on taut tethers in zero gravity, and retract either hook on demand.

## Sub-features

- `harpoon-left-launch` aims at an anchor asteroid and fires the left hook via `Q` or LMB.
- `harpoon-right-launch` aims at an anchor asteroid and fires the right hook via `E` or RMB.
- `harpoon-anchor-hud` updates the HUD from `STOWED` to `FLYING` / `ANCHORED` / `TAUT` when latched.
- `harpoon-retract` toggles an active hook back to `RETRACT` and `STOWED`.

## How to get to it (user POV)

- Aim with the mouse and press `Q` or click the left mouse button to toggle the left hook.
- Aim with the mouse and press `E` or click the right mouse button to toggle the right hook.

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Stage 1 (`Drift Yard`) is in `ready` state (press `1` if needed). In Stage 1 at initial camera scroll (`cameraX = 0`), the first upper anchor asteroid `s1-a1` is centered at `(420, 210)` and the first lower anchor asteroid `s1-a2` is centered at `(490, 520)`.

- **Aim and launch left hook (keyboard).** Move pointer to `s1-a1` with `agent-browser --session pendulum-<run-id> mouse move 420 210`, capture `/tmp/pendulum-verify-evidence/<run-id>/harpoon-before.png`, press `q` (`agent-browser --session pendulum-<run-id> press q`), wait `250` ms (`agent-browser --session pendulum-<run-id> wait 250`), and capture `/tmp/pendulum-verify-evidence/<run-id>/harpoon-left-anchored.png`. The ready overlay dismisses, a tether line connects the robot to the upper anchor asteroid, and the HUD reads `L [Q/LMB] ANCHORED` or `L [Q/LMB] TAUT`.
- **Aim and launch right hook (mouse RMB).** Move pointer to `s1-a2` with `agent-browser --session pendulum-<run-id> mouse move 490 520`, click right mouse (`agent-browser --session pendulum-<run-id> mouse down right && agent-browser --session pendulum-<run-id> mouse up right`), wait `250` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/harpoon-dual.png`. The right hook deploys toward the lower anchor and updates `R [E/RMB]` out of `STOWED` without opening a browser context menu.
- **Retract left hook.** Press `q` again (`agent-browser --session pendulum-<run-id> press q`), wait `300` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/harpoon-left-retracted.png`. The left tether detaches and `L [Q/LMB]` returns to `STOWED`.
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- The context menu is disabled on the canvas (`disableContextMenu`), so right-click must drive the right harpoon without popping up a native menu.
- Once play starts, the camera scrolls right at `65 px/s` on Stage 1, shifting screen positions of asteroids left over time; keep wait intervals short when aiming at fixed initial coordinates.
- Firing a hook into empty space extends to max chain length (`430 px`) and automatically retracts back to `STOWED`.
