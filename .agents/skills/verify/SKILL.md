---
name: verify
description: Drive and verify IRON HULL (Phaser 4 + Matter.js web game) in a real headless browser using agent-browser. Use when proving UI, rendering, input, HUD, stage flow, or gameplay changes end to end, capturing screenshot evidence, or checking that the live browser app boots and responds cleanly without console errors.
---

# Verify IRON HULL

This skill launches an isolated local Vite instance of **IRON HULL**, drives the real Phaser 4 canvas app through `agent-browser`, captures visual and console evidence, and tears down only the resources it started.

Primary surface: Web canvas game (`1280x720` Phaser 4 viewport inside `#app`, `Phaser.Scale.FIT` centered).
Secondary surface: Headless simulation & physics unit suite (`npm test`) and TypeScript check (`npm run typecheck`).

Read [features/README.md](./features/README.md) before driving a feature. Each feature file is the maintained recipe for that user-facing flow.

## Launch

Start an isolated Vite dev server on an ephemeral `127.0.0.1` port and open a dedicated `agent-browser` session sized to `1280x720` (so browser coordinates map 1:1 to Phaser canvas coordinates):

```bash
.agents/skills/verify/scripts/pendulum-verify.sh launch --run-id <run-id>
```

You may omit `--run-id` to auto-generate one, or pass `--port <port>` to bind a specific localhost port.

What `launch` does:
1. Allocates a free port on `127.0.0.1` (no collision with any existing dev server).
2. Starts `npx vite --host 127.0.0.1 --port <PORT> --strictPort` and records `SERVER_PID`, `PORT`, `URL`, `SESSION`, and `EVIDENCE_DIR` in `/tmp/pendulum-verify-run-<run-id>/env`.
3. Waits until `GET http://127.0.0.1:<PORT>/` returns HTTP 200 containing `<title>IRON HULL</title>`.
4. Opens `agent-browser --session pendulum-<run-id>` at `1280x720`, navigates to the URL, and waits for `<canvas>` to mount and render its first frame.

Two verification runs can safely run side by side as long as each uses a distinct `--run-id`. Never drive a Vite server or browser session that this run did not start.

## Doctor

Run this read-only health check immediately after `launch` and whenever anything looks off:

```bash
.agents/skills/verify/scripts/pendulum-verify.sh doctor --run-id <run-id>
```

`doctor` verifies:
- The recorded `SERVER_PID` is still alive.
- `http://127.0.0.1:<PORT>/` still serves `<title>IRON HULL</title>`.
- The `agent-browser` session is on the exact expected URL with page title `IRON HULL`.
- `<canvas>` is mounted and reports its bounding box (`1280x720`).
- `agent-browser --session pendulum-<run-id> errors` has zero uncaught page exceptions.

## Drive

Always pass `--session pendulum-<run-id>` to every `agent-browser` call. Because Phaser renders the world, HUD, and overlays onto `<canvas>`, keyboard actions use `press` and pointer aim/clicks use `mouse` against the `1280x720` canvas coordinate space.

Core real-user controls (`src/phaser/scenes/TitleScene.ts` and `src/phaser/scenes/PlayScene.ts`):
- **Boot / Title Menu (`TitleScene`):** The app boots into `TitleScene` (`IRON HULL`). Press `Enter`/`Space` (or click `NEW GAME`) to enter Stage 1 `ready`. Use `ArrowUp`/`ArrowDown` or `W`/`S` to move between menu items, `Enter`/`Space` to select, and `Escape` to close modals (`OPTIONS`, `HISTORY`).
- **Aim pointer:** `agent-browser --session pendulum-<run-id> mouse move <x> <y>`
- **Left harpoon hook (LMB or Q, hold to reel in):**
  - Tap: `agent-browser --session pendulum-<run-id> mouse down left && agent-browser --session pendulum-<run-id> mouse up left` (or `press q`)
  - Hold to reel: `agent-browser --session pendulum-<run-id> mouse down left`, wait while reeling (`L [Q/LMB] REELING`), then `agent-browser --session pendulum-<run-id> mouse up left`
- **Right harpoon hook (RMB or E, hold to reel in):**
  - Tap: `agent-browser --session pendulum-<run-id> mouse down right && agent-browser --session pendulum-<run-id> mouse up right` (or `press e`)
  - Hold to reel: `agent-browser --session pendulum-<run-id> mouse down right`, wait while reeling (`R [E/RMB] REELING`), then `agent-browser --session pendulum-<run-id> mouse up right`
- **Active Shield (`W`, hold):** Hold `W` to project the cyan energy dome around the hull and electrify/protect active hook chains (drains `SHLD` gauge while held; also dismisses `ready`).
- **Fire / charge cannon (SPACE, hold to charge, dual-hook overload at 1250 ms) / confirm retry or next stage:**
  - Tap: `agent-browser --session pendulum-<run-id> press Space`
  - Hold to charge or overload: dispatch `KeyboardEvent('keydown', { key: ' ', code: 'Space', keyCode: 32, which: 32, bubbles: true })`, wait (`650 ms` charged / `1250 ms` dual-hook overload), then dispatch matching `keyup` (avoid `agent-browser keydown` on macOS, which sends `keyCode: 0` or spurious repeats)
- **Confirm retry or next stage (no cannon fire):** `agent-browser --session pendulum-<run-id> press Enter`
- **Pause / resume (`P` or `Escape`):** `agent-browser --session pendulum-<run-id> press p` (or `press Escape`)
- **Return to Title Menu (`T`, from `ready`, `paused`, `dead`, or `cleared`):** `agent-browser --session pendulum-<run-id> press t`
- **Restart current stage (or Stage 3 boss checkpoint):** `agent-browser --session pendulum-<run-id> press r`
- **Switch stage (1=Drift Yard, 2=Debris Chokepoint, 3=Slingshot Run):** `agent-browser --session pendulum-<run-id> press 1` (or `2`, `3`)
- **Toggle SFX mute:** `agent-browser --session pendulum-<run-id> press m`
- **Toggle Dev Panel (`DEV` button, `` ` ``, or `F2`, available in `PlayScene`):** `agent-browser --session pendulum-<run-id> click "#dev-panel-toggle"`
- **Let physics/render advance:** `agent-browser --session pendulum-<run-id> wait <ms>`
- **Check runtime errors/console:** `agent-browser --session pendulum-<run-id> errors` and `agent-browser --session pendulum-<run-id> console`

For headless simulation checks alongside browser verification:

```bash
npm run typecheck && npm test
```

## Evidence

Save all proof artifacts inside the run's preserved evidence directory:

```
/tmp/pendulum-verify-evidence/<run-id>/
```

Proof standards:
- **Real user path only:** Drive the game through real keyboard and mouse events on the live canvas, never by mutating internal Phaser or Matter.js state via `eval`.
- **Action + resulting state:** Capture a `before` screenshot and an `after` screenshot for each verified transition, and visually inspect the PNGs (or run `agent-browser --session pendulum-<run-id> diff screenshot --baseline <before.png>` to confirm a real visual change).
- **Zero-error gate:** Record `agent-browser --session pendulum-<run-id> errors` after driving the feature and verify zero uncaught exceptions.
- **Identity visible:** Every screenshot must show either the `TitleScene` menu (`IRON HULL`, `NEW GAME`, `CONTINUE GAME`, `OPTIONS`, `HISTORY`), the PlayScene HUD bar (vintage analog gauges `SECT`, `HULL`, `SHLD`, `STAGE N/3 · ...`, `SCORE`, hook states, `CANNON READY`/`CANNON RELOAD`, `SFX ON/OFF [M]`), or an active overlay (`RIG-09 "PENDULUM"`, `PAUSED`, `HULL DESTROYED`, `SIGNAL LOST`, `RIG-04 "BALLAST"`, `STAGE CLEARED`, `OUTER OCULUS BREACHED`).
- **Secondary checks:** When verifying physics or stage invariants that cannot be reliably observed from pixels alone, pair browser screenshots with `npm test`.

## Cleanup

Always run cleanup at the end of a run — including after failed attempts — so no Vite processes or headless browsers are stranded:

```bash
.agents/skills/verify/scripts/pendulum-verify.sh cleanup --run-id <run-id>
```

What `cleanup` does:
- Closes only `agent-browser --session pendulum-<run-id>`.
- Terminates only the exact `SERVER_PID` recorded in `/tmp/pendulum-verify-run-<run-id>/env` (never `pkill` by process name).
- Removes scratch state `/tmp/pendulum-verify-run-<run-id>/`.
- **Preserves** `/tmp/pendulum-verify-evidence/<run-id>/` so all proof artifacts survive teardown.

## Helpers

- [scripts/pendulum-verify.sh](./scripts/pendulum-verify.sh) — executable helper implementing `launch`, `doctor`, and `cleanup`. Invocations:
  - `.agents/skills/verify/scripts/pendulum-verify.sh launch [--run-id <id>] [--port <port>]`
  - `.agents/skills/verify/scripts/pendulum-verify.sh doctor --run-id <id>`
  - `.agents/skills/verify/scripts/pendulum-verify.sh cleanup --run-id <id>`
