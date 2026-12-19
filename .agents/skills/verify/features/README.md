# IRON HULL verification map

This directory is the maintained source for verifying the user-facing behavior of **IRON HULL**. Read this index before driving the game, then follow the matching feature file as the recipe.

## Baseline preconditions

- Launch an isolated instance with `.agents/skills/verify/scripts/pendulum-verify.sh launch --run-id <run-id>`.
- Run `.agents/skills/verify/scripts/pendulum-verify.sh doctor --run-id <run-id>` and require `OK`, title `IRON HULL`, a `1280x720` `<canvas>`, and zero uncaught page errors.
- Always pass `--session pendulum-<run-id>` to every `agent-browser` command.
- Save all screenshots and evidence under `/tmp/pendulum-verify-evidence/<run-id>/`.
- Never drive a Vite server or browser session that this verification run did not start.

## Driving conventions

- A fresh launch lands on `TitleScene` (`IRON HULL`). Press `Enter` (or click `NEW GAME`). On a fresh profile, choose `RUN TUTORIAL` or `SKIP TO SECTOR 01` from the first-launch prompt. Press `1` to return to Stage 1 `ready` between in-game recipes unless a recipe's preconditions say otherwise.
- Keep the viewport at `1280x720` so `mouse move <x> <y>` coordinates match the Phaser `1280x720` stage coordinates 1:1.
- Prefer keyboard shortcuts (`q`, `e`, `w`, `Space`, `Enter`, `p`, `Escape`, `t`, `r`, `m`, `1`, `2`, `3`) when testing keyboard entry points, and `mouse move` + `mouse down`/`up` when testing pointer entry points.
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

- [Title menu and persistence](./title-menu-and-persistence.md) covers `TitleScene` (`NEW GAME`, `CONTINUE GAME`, `TUTORIAL`, `OPTIONS`, `HISTORY`), keyboard and pointer navigation, language and touch-control settings, `localStorage` persistence, and returning to the title screen via `T`.
- [Boot and ready overlay](./boot-and-ready-overlay.md) covers initial load onto `TitleScene`, entering Stage 1 `ready` (`RIG-09 "PENDULUM"`), the analog HUD gauges (`SECT`, `HULL`, `L-HOOK`, `R-HOOK`, `CANNON`), `#dev-panel-toggle` mounting, and dismissing the ready card.
- [Harpoons and swinging](./harpoons-and-swinging.md) covers the aim guide, aiming, launching, anchoring, reeling, and retracting left/right harpoon hooks across all four asteroid kinds, plus chain damage (`REPAIR X.Xs`).
- [Cannon recoil and breakables](./cannon-recoil-and-breakables.md) covers base, charged, and dual-hook overload shots, piercing, enemy-shot cancellation, `heavyBreakable` deflection, breakable score/heal rewards, and `habited` asteroid disturbance.
- [Enemies and boss](./enemies-and-boss.md) covers retro enemy tiers and crawler defenders, plus the Stage 3 `RIG-04 "BALLAST"` boss encounter and epilogue.
- [Stage navigation and controls](./stage-navigation-and-controls.md) covers switching stages `1`-`3`, pausing with `P`/`Escape`, on-screen touch controls, Home Screen fullscreen on iPhone Safari, returning to title with `T`, restarting with `R` (including Stage 3 boss checkpoint), toggling SFX mute with `M`, and persistence boundaries.
- [Hazards and retry](./hazards-and-retry.md) covers viewport-edge signal drain (`SIGNAL LOST`), hull destruction (`HULL DESTROYED`), and retrying via `R`, `Space`, or `Enter` (or returning to title via `T`).
- [Dev panel](./dev-panel.md) covers toggling `#dev-panel` in `PlayScene`, tuning all 10 live sliders, and resetting defaults.
