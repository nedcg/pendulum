# Cannon recoil and breakables

Pressing `Space` fires a cannon projectile toward the pointer, pushes the robot in the opposite direction via zero-gravity recoil, enters a brief reload cooldown on the HUD, and shatters breakable asteroids when struck.

## Sub-features

- `cannon-fire-recoil` launches a projectile toward the cursor and applies opposite recoil velocity to the robot.
- `cannon-cooldown-hud` switches `CANNON READY` to `CANNON RELOAD` for `260 ms` after firing, then back to `CANNON READY`.
- `breakable-shatter` destroys a 1-HP breakable asteroid when hit by a cannon projectile.

## How to get to it (user POV)

- Aim with the mouse and press `Space` during `ready` or `playing`.

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Stage 1 (`Drift Yard`) is in `ready` state (press `1` if needed). Robot spawns at `(220, 360)` and the first 1-HP breakable asteroid `s1-b1` sits directly to the right at `(700, 360)`.

- **Aim at breakable asteroid.** Run `agent-browser --session pendulum-<run-id> mouse move 700 360` and capture `/tmp/pendulum-verify-evidence/<run-id>/cannon-before.png`. The HUD shows `CANNON READY` and `s1-b1` is visible ahead of the robot.
- **Fire cannon and capture reload state.** Press `Space` (`agent-browser --session pendulum-<run-id> press Space`), wait `80` ms (`agent-browser --session pendulum-<run-id> wait 80`), and capture `/tmp/pendulum-verify-evidence/<run-id>/cannon-reload.png`. The HUD displays `CANNON RELOAD`, a projectile travels right toward `(700, 360)`, and the robot recoils left.
- **Observe impact and cooldown recovery.** Wait `600` ms (`agent-browser --session pendulum-<run-id> wait 600`) and capture `/tmp/pendulum-verify-evidence/<run-id>/cannon-after.png`. The HUD returns to `CANNON READY` and `s1-b1` is shattered.
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- Cannon cooldown is `260 ms`; waiting longer than `260 ms` before capturing the reload screenshot will miss `CANNON RELOAD`.
- Firing right recoils the robot left toward the left hazard wall; if you wait several seconds without firing left or hooking right, the robot will drift into the left boundary and trigger `SIGNAL LOST`.
