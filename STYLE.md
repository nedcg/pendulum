# IRON HULL style guide

This reference specifies the canon history, visual grammar, color tokens, entity construction, HUD instruments, and audio material cues for IRON HULL. Every hex value, entity class, and lore detail below matches `src/phaser/renderer.ts`, `src/phaser/scenes/`, `src/phaser/audio.ts`, `src/style.css`, `src/game/stages.ts`, and `public/content/`.

## World history and visual cause

IRON HULL takes place inside and around monumental orbital megastructures. Every structure, vessel, and hazard on screen traces to one of four historical eras through its materials and wear.

| Era | Canon events | Physical trace on screen | Shipping examples |
|---|---|---|---|
| 01. Orbital Works Era | The original builders poured colossal concrete rings, Colosseum-arched silos, and circular oculus bulkheads for orbital industry. They commissioned heavy maintenance bathyscaphes, building `RIG-04` twelve years before `RIG-09`. | Thick poured concrete, 16-rib circular oculus rings, vertical rib columns, X-braced ceiling and floor trusses, longitudinal conduit pipes, and 1960s civic plates. | Title atrium arcade, PlayScene interior bulkheads, Finish Oculus (`outerR=176`, `innerR=148`). |
| 02. The Silence | The original builders vanished. Over decades, automated sectors decayed into drifting masonry rubble, rogue mining crawlers, and derelict patrol tugs. | Cracked rusted slag, scorched ochre weld-patches over cast iron, tarnished brass hardware, warm bronze crawler nests, and dead maintenance alcoves. | `RIG-09 "PENDULUM"` weld patches, `breakable` and `habited` asteroids, `crawler`, `small`, and `medium` enemies. |
| 03. Civic Order 44 and The Passage | Older warden rigs never stood down. `RIG-04 "BALLAST"` welded the Sector 03 bulkhead shut under Civic Order 44 (`NO VESSEL PASSES THE OCULUS`). `RIG-09` now runs Sectors 01 to 03 (`Drift Yard`, `Debris Chokepoint`, `Slingshot Run`). | Expanding concrete arena bulkheads with amber hazard chevrons, crimson lockdown lighting, and terse monospaced archive hails (`INCOMING HAIL // RIG-XX "CALLSIGN"`). | Stage 3 Boss Arena, `RIG-04 "BALLAST"`, History Dossier modal. |
| 04. Foundry Ring horizon | Breaching Sector 03 unseals the bulkhead. Passive radar picks up a transponder match for `RIG-12 "OCULUS"` near the Foundry Ring. | Escalates the same poured-concrete, cast-iron, tarnished-brass, and overload-gated industrial lineage. | Epilogue transponder ping (`RIG-12 "OCULUS"`). |

Every surviving vessel looks field-repaired rather than factory-fresh. Show age through mismatched weld plates, exposed rivets, and tarnished brass fittings.

## Luminance hierarchy and palette

Readable silhouettes and luminance separation take priority over surface detail. Live PlayScene frames (`1280x720`) hold three grayscale luminance bands.

1. **Background megastructure (6% to 12% luminance, 15 to 30 out of 255).** Interior bulkhead panels, structural ribs, trusses, and riveted circular oculus viewports. Stars appear only inside the circular viewports.
2. **Interactive foreground mass (18% to 45% luminance, 45 to 115 out of 255).** Faceted asteroids, player hull, and enemy bodies. Use top-left directional lighting and a crisp rim stroke so every object separates in grayscale.
3. **Gameplay signals (45% to 95% luminance, 115 to 245 out of 255).** Reserve saturated bright color for limited grapple-chain accents, cannon fire, overload arcs, warnings, and HUD readouts.

### Environment, structure, and metal tokens

| Role | Hex tokens | Usage |
|---|---|---|
| Soot backing and deep void | `#11100e`, `#0a0a0c`, `#161412` | Canvas background, oculus void, HUD and modal fills. |
| Interior megastructure | `#151412`, `#1d1b18`, `#23201c`, `#2b2723` | Bulkhead plating, ribs, trusses, oculus collars, and boss arena walls. |
| Dusty starfield | `#d6cfc2`, `#b8ad9a`, `#8f8575`, `#a8b5b2` | Three parallax star layers (`0.08`, `0.16`, `0.32`) clipped inside oculus viewports. |
| Anchor concrete | `#2e2c28` fill, `#423e38` inner, `#706a60` rim, `#9a9284` sunlit | Indestructible hookable asteroids and stone chips (`#5b554c`, `#7c7468`, `#3f3b35`). |
| Concrete dust | `#8c8478`, `#756e64`, `#9f9688` | Harpoon impact dust puffs and masonry debris. |
| Cast-iron hull | `#24211d` outer, `#3e3a34` main, `#595247` highlight | `RIG-09` shell and enemy pressure drums or bridges. |
| Tarnished brass | `#6e5633` dark, `#8f7244` mid, `#b89658` bright, `#c2a162` UI | Viewport bezels, cooling bands, rivets, and HUD dial frames. |
| Weld-patched ochre | `#7d5d33`, `#87673e`, `#8c6430`, `#d4a853` UI | Salvaged hull heat plates, enemy ballast tanks, and dossier headers. |

### Gameplay signal and obstacle tokens

| Role | Hex tokens | Usage |
|---|---|---|
| Field-repaired grapple chains | `#24211d` outer, `#3e3a34` main, `#595247` highlight, `#6e5633` to `#b89658` brass pins | Both hooks use cast-iron links with tarnished-brass pins; damaged links show scorched ochre. |
| Grapple signals | `#4cb8d8` left, `#e59532` right | Use sparingly on a few chain links, hook heads, and winch spools. |
| Breakable slag | `#4a2915` fill, `#753c1b` inner, `#c97b32` rim, `#f59e0b` cracks | Destructible obstacles with amber cracks that widen with damage. |
| Habited rock | `#33261d` fill, `#b87634` rim, `#d97706` glow, `#c94a38` crimson | Crawler nests that cool to `#2c261f` and `#706a60` once disturbed. |
| Heavy overload armor | `#181f2b` fill, `#243044` inner, `#5b88c9` rim, `#a8d1ff` seam | Overload-only `heavyBreakable` asteroids and `big` barges in tempered arc-steel. |
| Overload discharge | `#7cb4ff` welding-arc blue, `#22d3ee` electric cyan, `#ffffff` core | Dual-hook overload shot, barrel coils, overload blast, and HUD redline `#7cb4ff`. |
| Hazard and enemy fire | `#d9483b` hazard, `#d9533b` enemy rim, `#ef4444` and `#f87171` shots | Enemy rims, enemy fire, left edge drain, boss Phase 2, and hull danger. |
| Oculus and heal | `#68b5a6` outer and heal, `#a7e3d4` inner | Finish Oculus ring, beacon light, and breakable heal feedback. |

## Entity silhouettes and state grammar

Keep every vessel compact, riveted, and industrial. Use the `RIG-XX` naming scheme paired with a crew nickname for all numbered rigs, such as `RIG-04 "BALLAST"`, `RIG-09 "PENDULUM"`, and `RIG-12 "OCULUS"`.

| Entity class | Silhouette and construction | State telegraphs |
|---|---|---|
| `RIG-09 "PENDULUM"` | Oval, riveted cast-iron bathyscaphe near the Title vessel's `192:152` proportion, with no wings or pointy nose. Rear ballast housing with RCS cones, ochre weld patches, brass waist ring, amber viewport dome, visible arms between the hull and twin shoulder winch pods, and a stubby nose demolition cannon. Chain links pass behind asteroids while hook heads remain visible above them. Stowed hooks fold against their winch pods. The idle cannon has a heavy cast-iron body, tarnished-brass collars, and a dark bore. | Charge and overload: reserve cyan and arc-blue light for active cannon states. Overload armed: cannon extends `12px`, brass and iron shrouds slide open, and 3 induction coils glow. Stage exit: cannon rotates rear-facing into a 3-layer plasma thruster with Mach diamonds. |
| Warden bosses (`RIG-XX`) | Circular heavy-caisson pressure hull (`r=44` for `RIG-04 "BALLAST"`), dark oxidized-iron body (`#382820`), riveted ochre armor plates, 10-rivet dome cap, twin flank salvage clamps, recessed vertical viewport slit, and front rotary demolition mortar. | Radial fire-charge telegraph arc. Phase 1 (at least 50% HP): `#e59532` amber visor and vents. Phase 2 (below 50% HP): `#d9483b` crimson visor, vents, and danger halo. Death: escalating jitter, white and amber breach cracks, and a 3-ring detonation. |
| `crawler` | Six articulated brass-jointed legs, dark iron ribbed abdomen, domed ochre carapace, front mandibles, glowing amber eyes, and dorsal turret barrel. | Clings to asteroid rims or scuttles in space. Cyan `#22d3ee` electric arcs flash while chain-stunned. |
| `small` enemy | Diving-Bell Patrol Pod. Chunky ovoid riveted iron drum, ochre rear patch, crimson porthole eye (`#d9483b`), and single nose pipe blaster. | Crimson telegraph flash before firing. |
| `medium` enemy | Twin-Tank Salvage Gunboat. Boxy central iron bridge flanked by twin strapped ochre ballast tanks, armored crimson viewport slit, and twin-bore nose turret. | Twin rear exhaust stacks and crimson telegraph flash. |
| `big` enemy | Orbital Caisson Barge. Rectangular-rounded forged gunmetal hull (`#1c2129`), flank armor sponsons, furnace grates, bolted tempered-steel reactor seams (`#5b88c9`, `#a8d1ff`), central arc-steel core, and twin forward mortars. | Overload-only damage gate (normal shots deflect with a ping) and framed arc-steel HP pip bar. |
| Asteroids | Seeded 9 to 13 vertex harmonic polygons with top-left directional lighting, 3 to 5 shaded craters, 3 to 5 ridges, and 5 to 7 mineral flecks. | `anchor` stays grey. `habited` pulses bronze-crimson then cools to grey. `breakable` cracks widen with damage. `heavyBreakable` shows tempered steel facets (`#3b67a8`) and pulsing `#a8d1ff` arc-blue seams. |
| Finish Oculus | Monumental circular poured-concrete ring (`outerR=176`, `innerR=148`), 16 radial ribs, vertical guide stanchions, and 4 cardinal mint-cyan beacon nodes. | Soft pulsing `#68b5a6` and `#a7e3d4` aperture glow with vertical alignment dashes. |

## Motion, VFX, and audio materials

- **Harpoon latch (`0.42s`).** Closed flukes morph open with overshoot into a 5-crack socket crater, emitting spinning stone chips, concrete dust puffs, brass sparks, and a shockwave arc.
- **Cannon recoil and overload.** Normal shots kick the hull backward with orange `#f97316` and `#fef08a` flashes. Dual-hook overload discharges pair `#7cb4ff` welding-arc blue and `#22d3ee` cyan rings with crackling arcs from both shoulder pods to the muzzle.
- **Boss radar minimap.** Bottom-right `220x132` soot-black panel with a brass border, 4 by 2 grid crosshairs, color-coded asteroid dots, a cyan player dot, a pulsing boss diamond, and an off-screen directional edge arrow.
- **Procedural Web Audio (`src/phaser/audio.ts`).** Synthesize every sound from Web Audio oscillators and filtered noise without sample packs. Use dual-bandpass metallic clanks and highpass grit for hook latches, low sine thumps for cannon fire, `1650 Hz` to `820 Hz` triangle pings for armor deflection, sawtooth crackles for chain stun, servo whirs with 4 ratchet clicks and a hydraulic clunk for propulsion conversion, and a detuned lowpass brass foghorn stepping `122 Hz`, `92 Hz`, `74 Hz` for warden boss encounters.

## HUD and UI instruments

Use `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` for all canvas text and DOM overlays.

- **PlayScene top bulkhead bar.** Fixed `56px` soot-black bar (`#161412` at 94% alpha) with a `1.5px` tarnished brass bottom rule (`#8f7244`). Riveted brass circular dials (`r=19`, 220-degree sweep, `#0e0d0b` face) display `SECT`, `HULL`, `L-HOOK`, `R-HOOK`, and `CANNON` (amber 0% to 65%, welding-arc blue `#7cb4ff` overload 65% to 100%). Pair them with the riveted Stage Plaque and a 6-digit rolling-drum `SCORE` odometer (`#090807` window, `#f6e2b3` digits).
- **Title screen and modals.** Use a dual-pane bulkhead layout with `14px` brass L-brackets, numbered rows (`01` to `05`), and civic archive headers using `//` separators (for example, `CIVIC ARCHIVE DOSSIER // RIG-09 "PENDULUM"`). Frame modals with double brass borders over a `#0a0908` scrim.
- **Touch and dev overlays (`src/style.css`).** Match the same `#161412` panel fill, `#8f7244` and `#c2a162` brass borders, `#e5dfd3` parchment text, and restrained `#4cb8d8` / `#e59532` hook accents.

## Visual boundaries

- **Do.** Keep all structural and hull surfaces matte, riveted, and field-patched. Assign new mechanics to an existing signal token or document a distinct non-colliding hue. Check grayscale luminance separation before shipping.
- **Do not.** Never draw sleek chrome, neon cyberpunk grids, winged starfighters, pointy noses, clean factory-fresh rigs, or visible human pilots.

## Shipping drift ledger

The items below record where shipping code intentionally differs from the original `STYLE.md` or awaits a future art decision.

1. **In-game `RIG-09` hull stencil.** Rendered on the Title screen centerpiece (`TitleScene.ts`), omitted on the small PlayScene sprite (`renderer.ts`) to preserve silhouette clarity.
2. **PlayScene background signage.** Interior bulkheads clip the starfield inside circular oculus viewports and omit stenciled sector numbers and recessed warning lamps to keep background luminance below 12%.
3. **Left hazard wall intensity.** Kept subtle while idle (`4px` at `0.045` alpha) and intensified with crimson wash and edge chevrons only during boundary signal drain.
4. **Sealed vessels.** No human pilots or vintage crew uniforms appear on screen. All rigs are sealed pressure vessels.
