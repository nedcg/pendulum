# Enemies and boss

Stages populate three enemy ship tiers (`small`, `medium`, `big`) and `crawler` defenders from disturbed `habited` asteroids. Stage 3 ends at the `RIG-04 "BALLAST"` boss arena and the `OUTER OCULUS BREACHED` epilogue.

## Sub-features

- `retro-enemy-tiers` spawns diving-bell pods, twin-tank gunboats, overload-only caisson barges, and crawler defenders.
- `boss-intro-and-arena` triggers the Stage 3 `RIG-04 "BALLAST"` `bossIntro` story card, then opens a `2400x1440` arena with a radar minimap.
- `boss-checkpoint-and-epilogue` sets a boss checkpoint so pressing `R` on death retries `RIG-04 "BALLAST"` directly, plays the boss-death explosion, and shows the `OUTER OCULUS BREACHED` epilogue.

## How to get to it (user POV)

- Traverse Stages 1–3 to engage the enemy tiers and crawler defenders, or increase `#dev-enemy-density` in the Dev Panel to spawn more enemies on Stage 1.
- Reach the end of Stage 3 (`Slingshot Run`) to trigger the boss intro, fight in the arena, and clear it for `OUTER OCULUS BREACHED`.

## Driving it with agent-browser

Preconditions:

- Instance launched and `doctor` passed for `--run-id <run-id>`.
- Entered `PlayScene` from `TitleScene` (`agent-browser --session pendulum-<run-id> press Enter`) on Stage 1 (`Drift Yard`) `ready` state. If the first-launch prompt appears, press `ArrowDown` and `Enter` to choose `SKIP TO SECTOR 01`.

- **Verify enemy tiers.** Open `#dev-panel-toggle` and inspect the Stage 1 enemy count (`#dev-enemy-density`). Raise it to `3.0` to observe more enemy ships while the stage scrolls.
- **Verify the boss flow.** Traverse Stage 3 to reach the `RIG-04 "BALLAST"` intro, fight in the arena, and clear it for the epilogue. Pair the live flow with `npm test` for deterministic coverage of the `2400x1440` arena, radar state, boss explosion, checkpoint retry, and epilogue.
- **Verify zero runtime errors.** Run `agent-browser --session pendulum-<run-id> errors`. Output reports no uncaught exceptions.

## Gotchas

- `big` caisson barge enemies deflect non-overload cannon shots and require dual-hook overload blasts to damage.
- Pressing `R` during or after reaching the Stage 3 boss retries the boss checkpoint. Press `3` to reset Stage 3 from the beginning.
