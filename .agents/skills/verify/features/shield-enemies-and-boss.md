# Shield, enemies, and boss

Holding `W` projects a cyan energy dome around the rig that drains the `SHLD` analog gauge while protecting the hull and electrifying active hook chains against enemy fire; stages populate retro enemy tiers (`small`, `medium`, `big`, and habited `crawler` defenders) culminating in Stage 3's `RIG-04 "BALLAST"` boss arena and `OUTER OCULUS BREACHED` epilogue.

## Sub-features

- `active-shield-dome` activates a cyan energy dome while `W` is held (draining `SHLD` gauge energy, recharging after release, and forcing cooldown on full depletion), blocking hull damage and electrifying/protecting active hook chains against enemy projectiles.
- `retro-enemy-tiers` spawns three ship tiers across stages — `small` diving-bell pods, `medium` twin-tank gunboats, and `big` overload-only caisson barges — plus `crawler` defenders that emerge from disturbed `habited` asteroids.
- `boss-intro-and-arena` triggers the Stage 3 `RIG-04 "BALLAST"` `bossIntro` story card at the end of `Slingshot Run`, then opens an expanded `2400x1440` 2D boss arena with a radar minimap and center-screen propulsion.
- `boss-checkpoint-and-epilogue` sets a boss checkpoint so pressing `R` on death retries `RIG-04 "BALLAST"` directly (`Retry Boss`), plays a boss-death explosion on defeat, and shows the `OUTER OCULUS BREACHED` epilogue screen.

## How to get to it (user POV)

- In `PlayScene`, hold `W` at any time (including from `ready`) to raise the shield dome and watch the `SHLD` gauge drain; release `W` to let it recharge.
- Traverse Stages 1–3 to engage `small`, `medium`, `big`, and habited `crawler` enemies, or increase `#dev-enemy-density` in the Dev Panel to spawn more enemies on Stage 1.
- Reach the end of Stage 3 (`Slingshot Run`) to trigger the `RIG-04 "BALLAST"` boss intro, fight the boss in the `2400x1440` arena, and clear it for `OUTER OCULUS BREACHED`.

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Entered `PlayScene` from `TitleScene` (`agent-browser --session pendulum-<run-id> press Enter`) on Stage 1 (`Drift Yard`) `ready` state (press `1` if needed).

- **Activate shield with W and observe SHLD drain and electrified chains.** Anchor the left hook on `s1-a1` (`mouse move 420 210` + LMB click, `wait 250`), capture `/tmp/pendulum-verify-evidence/<run-id>/shield-before.png`, then hold `W` via `KeyboardEvent('keydown', { key: 'w', code: 'KeyW', keyCode: 87, which: 87, bubbles: true })`, wait `600` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/shield-active.png`. The cyan shield dome surrounds the robot, the active hook chain shows electrified visuals, and the `SHLD` analog gauge needle drops.
- **Release W and verify shield recharge.** Dispatch matching `keyup` for `KeyW`, wait `900` ms, and capture `/tmp/pendulum-verify-evidence/<run-id>/shield-recharged.png`. The cyan dome disappears and the `SHLD` gauge needle rises back toward full.
- **Verify enemies and Stage 3 boss flow.** Press `1`, open `#dev-panel-toggle`, and inspect Stage 1 enemy spawns (default `1.00x · 2` on `#dev-enemy-density`, or raise to `3.0` to observe retro enemy ships sooner during scroll). Because reaching `RIG-04 "BALLAST"` live in the browser requires traversing all of Stage 3 (`Slingshot Run`), pair live browser verification of the shield and stage enemies with `npm test` for deterministic coverage of `bossIntro`, the `2400x1440` arena, radar minimap state, boss-death explosion, boss checkpoint retry, and `OUTER OCULUS BREACHED`.
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- On macOS headless Chromium, use `KeyboardEvent('keydown'/'keyup', { key: 'w', code: 'KeyW', keyCode: 87, which: 87, bubbles: true })` for sustained `W` shield holds rather than `agent-browser keydown`.
- Draining `SHLD` to zero triggers a depletion lockout before the shield can be raised again; keep test holds under depletion length unless specifically testing lockout.
- `big` caisson barge enemies deflect non-overload cannon shots and require dual-hook overload blasts to damage.
- Pressing `R` during or after reaching the Stage 3 boss retries the boss checkpoint (`Retry Boss`); press `3` to reset all of Stage 3 from the beginning.
