# Cannon recoil and breakables

Tapping `Space` fires a base cannon projectile toward the pointer and recoils the robot in the opposite direction; holding `Space` charges energy (`0–650 ms`) for higher damage, recoil, and asteroid knockback, and holding `Space` with both hooks anchored charges into the `OVERLOAD` stage (`1250 ms`) for massive damage and knockback.

## Sub-features

- `cannon-fire-recoil` launches a projectile toward the cursor and applies opposite recoil velocity to the robot.
- `cannon-hold-charge` ramps charge while `Space` is held (`CHARGING <pct>%` -> `CANNON CHARGED` at `650 ms`), scaling damage (`1` -> `3`), recoil (`1.0x` -> `1.85x`), projectile size, and asteroid push (`1.0x` -> `1.6x`).
- `cannon-dual-hook-overload` unlocks `OVERLOADING...` -> `CANNON OVERLOAD!` (`1250 ms`) only while both hooks are anchored, dealing `8` damage with `2.35x` recoil, `2.6x` asteroid push, and cyan/magenta overload visuals.
- `cannon-cooldown-hud` switches to `CANNON RELOAD` for `260 ms` after firing, then back to `CANNON READY`.
- `asteroid-knockback-and-shatter` pushes breakable asteroids (showing amber cracks when damaged and shattering at `0` HP) and nudges static anchor asteroids on hit, stronger on overload.

## How to get to it (user POV)

- Aim with the mouse and tap `Space` for a quick shot, or hold and release `Space` for a charged shot.
- Anchor both hooks (`Q`/LMB and `E`/RMB), then hold `Space` past `1250 ms` and release to fire an overload blast.

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Stage 1 (`Drift Yard`) is in `ready` state (press `1` if needed). Robot spawns at `(220, 360)` and the first 1-HP breakable asteroid `s1-b1` sits directly to the right at `(700, 360)`.

- **Aim at breakable asteroid.** Run `agent-browser --session pendulum-<run-id> mouse move 700 360` and capture `/tmp/pendulum-verify-evidence/<run-id>/cannon-before.png`. The HUD shows `CANNON READY` and `s1-b1` is visible ahead of the robot.
- **Fire cannon and capture reload state.** Press `Space` (`agent-browser --session pendulum-<run-id> press Space`), wait `80` ms (`agent-browser --session pendulum-<run-id> wait 80`), and capture `/tmp/pendulum-verify-evidence/<run-id>/cannon-reload.png`. The HUD displays `CANNON RELOAD`, a projectile travels right toward `(700, 360)`, and the robot recoils left.
- **Observe impact and cooldown recovery.** Wait `600` ms (`agent-browser --session pendulum-<run-id> wait 600`) and capture `/tmp/pendulum-verify-evidence/<run-id>/cannon-after.png`. The HUD returns to `CANNON READY` and `s1-b1` is shattered.
- **Verify dual-hook overload.** Reset to Stage 1 (`press 1`), anchor left hook at `(420, 210)` (`mouse move 420 210` + LMB click, `wait 250`) and right hook at `(490, 520)` (`mouse move 490 520` + RMB click, `wait 250`), aim at `(700, 360)`, hold `Space` via `KeyboardEvent('keydown', { key: ' ', code: 'Space', keyCode: 32, which: 32, bubbles: true })`, wait `1400` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/cannon-overload-ready.png` (HUD shows `CANNON OVERLOAD!` with cyan/magenta rings and shoulder energy conduits). Release `Space` with matching `keyup`, wait `80` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/cannon-overload-shot.png` (overload blast shatters `s1-b1` while both hooks brace recoil).
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- Cannon cooldown is `260 ms`; waiting longer than `260 ms` before capturing the reload screenshot will miss `CANNON RELOAD`.
- Detaching either hook while overloading clamps charge back down to `650 ms` (`CANNON CHARGED`).
- On macOS headless Chromium, prefer dispatching standard `KeyboardEvent` `keydown`/`keyup` (`keyCode: 32`) for sustained `Space` holds because `agent-browser keydown` can emit `keyCode: 0` or spurious repeats.
- Firing right recoils the robot left toward the left hazard wall; if you wait several seconds without firing left or hooking right, the robot will drift into the left boundary and trigger `SIGNAL LOST`.
