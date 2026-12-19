---
name: hook-lifecycle
description: Exhaustively check the headless harpoon hook state machine across bounded input sequences. Use when changing hook launch, anchoring, reeling, release, repair, walking entry, or hook-related reset behavior in src/game/world.ts or src/game/hooks.ts.
---

# Verify the hook lifecycle

The headless simulation promises that each harpoon follows only a legal lifecycle while the player supplies input:

`stowed -> flying -> anchored -> retracting -> stowed`

The `flying` state may retract without anchoring, and an `anchored` hook may enter walking mode, which stows both hooks. A damaged hook may remain damaged or repair to stowed. The property matters because an illegal transition can strand a hook, bypass repair, or leave rendering and input code with a state it does not handle.

## Run the check

From the repository root:

```bash
npx vitest run tests/formal/hookLifecycle.formal.test.ts
```

The check explores all 5^5 = 3,125 sequences of five frames from these inputs: idle, left toggle, right toggle, cannon fire, and left-hook reeling. Each sequence runs against the real `GameWorld` implementation with the formal stage in `tests/formal/hookLifecycle.formal.test.ts`.

## Scope and interpretation

This is bounded exhaustive verification, not a proof for arbitrary frame counts. It covers the transition relation exercised by those five-frame sequences, the configured anchor geometry, and the fixed simulation timestep. It does not cover enemy-induced damage, breakable collisions, boss phases, variable timestep behavior, or Phaser rendering.

If the check fails, read the failing sequence as a short input trace and inspect the corresponding branch in `src/game/world.ts`. A transition absent from the legal relation is a product bug unless the lifecycle intentionally changed. If the lifecycle intentionally changes, update both the legal relation and this skill's plain-language state description, then rerun the broken-variant check below before moving the sync commit forward.

## Evidence

The check was last synchronized with commit `9b79ccca7fd3dc4ccfa8b37cafaeef6b1195c81e`. When `src/game/world.ts` or `src/game/hooks.ts` changes, rerun the check and update this commit only after confirming that the test still models the implementation.

## Required proof of sensitivity

Before trusting a change to this verifier, temporarily make the flying-hook branch in `src/game/world.ts` transition to `stowed` on its next frame. The command above must fail with an illegal `flying -> stowed` transition. Restore the implementation and rerun the command; it must pass again. Do not commit the temporary mutation.
