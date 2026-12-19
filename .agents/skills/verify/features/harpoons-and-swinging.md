# Harpoons and swinging

The player aims with the mouse and independently toggles a left harpoon (`Q` or LMB) and a right harpoon (`E` or RMB) to latch onto all four asteroid kinds (`anchor`, `habited`, `breakable`, `heavyBreakable`). The dashed aim guide reaches the active maximum chain length, which defaults to `560 px`. The player can swing on taut tethers in zero gravity, hold the hook input to reel the robot toward the anchor, recover severed chains through the `REWINDING X.Xs` countdown, and retract either hook on demand.

## Sub-features

- `harpoon-left-launch` aims at an asteroid and fires the left hook via `Q` or LMB.
- `harpoon-right-launch` aims at an asteroid and fires the right hook via `E` or RMB.
- `harpoon-aim-guide` draws a dashed guide up to the active maximum chain length.
- `harpoon-hold-reel` pulls the robot toward the anchor and shortens the chain while `Q`/LMB or `E`/RMB stays held after latching, showing `REELING` on the HUD and cast-iron links with brass pins.
- `harpoon-anchor-hud` updates the HUD across `STOWED`, `FLYING`, `ANCHORED`, `TAUT`, `REELING`, and `REWINDING` (`damaged` state when enemy fire severs a chain).
- `harpoon-retract` toggles an active hook back to `REWINDING` and `STOWED`.

## How to get to it (user POV)

- Aim with the mouse and press `Q` or click LMB to toggle the left hook; hold after launching to reel in.
- Aim with the mouse and press `E` or click RMB to toggle the right hook; hold after launching to reel in.
- Enemy projectiles can sever a chain when they cross it. The cut chain shows scorched links and a `REWINDING X.Xs` countdown.

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Entered `PlayScene` from `TitleScene` (`agent-browser --session pendulum-<run-id> press Enter`) and Stage 1 (`Drift Yard`) is in `ready` state (press `1` if needed). If the first-launch prompt appears, press `ArrowDown` and `Enter` to choose `SKIP TO SECTOR 01`. At initial camera scroll (`cameraX = 0`), the first upper anchor asteroid `s1-a1` is centered at `(420, 210)` and the first lower anchor asteroid `s1-a2` is centered at `(490, 520)`.

- **Aim, launch, and hold-to-reel left hook (LMB).** Move pointer to `s1-a1` with `agent-browser --session pendulum-<run-id> mouse move 420 210`, capture `/tmp/pendulum-verify-evidence/<run-id>/harpoon-before.png`, hold LMB (`agent-browser --session pendulum-<run-id> mouse down left`), wait `350` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/harpoon-left-reeling.png`. The ready overlay dismisses, the robot pulls toward `s1-a1` on a cast-iron chain with brass pins, and the HUD reads `L [Q/LMB] REELING`. Release LMB (`agent-browser --session pendulum-<run-id> mouse up left`), wait `120` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/harpoon-left-anchored.png`; the HUD switches to `L [Q/LMB] ANCHORED` or `L [Q/LMB] TAUT` while staying latched.
- **Aim and launch right hook (mouse RMB).** Move pointer to `s1-a2` with `agent-browser --session pendulum-<run-id> mouse move 490 520`, click right mouse (`agent-browser --session pendulum-<run-id> mouse down right && agent-browser --session pendulum-<run-id> mouse up right`), wait `250` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/harpoon-dual.png`. The right hook deploys toward the lower anchor and updates `R [E/RMB]` out of `STOWED` without opening a browser context menu.
- **Retract left hook.** Press `q` again (`agent-browser --session pendulum-<run-id> press q`), wait `300` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/harpoon-left-retracted.png`. The left tether detaches and `L [Q/LMB]` returns to `STOWED`.
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- The context menu is disabled on the canvas (`disableContextMenu`), so right-click must drive the right harpoon without popping up a native menu.
- Once play starts, the camera scrolls right at `17 px/s` on Stage 1 (at default `1.0x` scroll speed scale), shifting screen positions of asteroids left over time; keep wait intervals short when aiming at fixed initial coordinates.
- Hooks latch onto all four asteroid kinds (`anchor`, `habited`, `breakable`, `heavyBreakable`), auto-releasing to `REWINDING` if a latched breakable shatters.
- Enemy projectiles hitting an active chain sever it into the `damaged` state (`REWINDING X.Xs` countdown on the HUD, default `3.00s` via `#dev-hook-repair-time`).
- Firing a hook into empty space extends to max chain length (`560 px` default) and automatically retracts back to `STOWED`.
