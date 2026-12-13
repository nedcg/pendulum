# The Pendulum verification map

This directory is the maintained source for verifying the user-facing behavior of **The Pendulum**. Read this index before driving the game, then follow the matching feature file as the recipe.

## Baseline preconditions

- Launch an isolated instance with `.agents/skills/verify/scripts/pendulum-verify.sh launch --run-id <run-id>`.
- Run `.agents/skills/verify/scripts/pendulum-verify.sh doctor --run-id <run-id>` and require `OK`, title `THE PENDULUM`, a `1280x720` `<canvas>`, and zero uncaught page errors.
- Always pass `--session pendulum-<run-id>` to every `agent-browser` command.
- Save all screenshots and evidence under `/tmp/pendulum-verify-evidence/<run-id>/`.
- Never drive a Vite server or browser session that this verification run did not start.

## Driving conventions

- Start every recipe from the baseline Stage 1 (`ready`) state unless its preconditions say otherwise. Press `1` to return to Stage 1 `ready` between recipes.
- Keep the viewport at `1280x720` so `mouse move <x> <y>` coordinates match the Phaser `1280x720` stage coordinates 1:1.
- Prefer keyboard shortcuts (`q`, `e`, `Space`, `Enter`, `r`, `m`, `1`, `2`, `3`) when testing keyboard entry points, and `mouse move` + `mouse down`/`up` when testing pointer entry points.
- Run cleanup with `.agents/skills/verify/scripts/pendulum-verify.sh cleanup --run-id <run-id>` after every run (even failed runs). Cleanup preserves `/tmp/pendulum-verify-evidence/<run-id>/`.

## Proof and skip reporting

- Capture both the action/before state and the resulting after state, not only the final screen.
- UI proof includes before/after PNG screenshots with the HUD or overlay visible, visual inspection (or `diff screenshot`), and an empty `agent-browser --session pendulum-<run-id> errors` check.
- Record the feature ID and entry point used alongside each artifact.
- Report an unreachable path with the attempted command and unmet precondition.
- Do not report a skipped entry point as verified through a different path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order:

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with agent-browser` starts with `Preconditions:` and uses labeled bullets that pair each user action with an exact command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Keep implementation details out of the map. Name only user paths, stable handles, required state, commands, and observable proof.

## Features

- [Boot and ready overlay](./boot-and-ready-overlay.md) covers initial load, canvas mount, HUD bar, and dismissing the ready card on first action.
- [Harpoons and swinging](./harpoons-and-swinging.md) covers aiming, launching, anchoring, and retracting the left and right harpoon hooks via keyboard and mouse.
- [Cannon recoil and breakables](./cannon-recoil-and-breakables.md) covers firing the recoil cannon, observing the reload HUD indicator, propelling the robot, and hitting breakable asteroids.
- [Stage navigation and controls](./stage-navigation-and-controls.md) covers switching stages `1`-`3`, restarting a stage with `R`, toggling SFX mute with `M`, and toggling the Dev Panel.
- [Hazards and retry](./hazards-and-retry.md) covers boundary death (`SIGNAL LOST` overlay) and retrying via `R`, `Space`, or `Enter`.
- [Dev panel](./dev-panel.md) covers toggling `#dev-panel`, adjusting Asteroid Density, Extra OOB Margin, and Scroll Speed Scale live, and resetting defaults.
