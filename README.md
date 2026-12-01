# THE ROOM THAT WASN'T THERE

A complete, playable first-person psychological horror game that runs in the browser. No landing page, no placeholders — clicking **NEW GAME** puts you on the pavement outside a building with eighteen apartments and one that should not exist.

Built with **Three.js** (WebGL), **Rapier** physics, the **Web Audio API** (fully procedural, positional audio) and the **Pointer Lock API**. Every texture, mesh, sound and line of text is generated at runtime or shipped in the source — there are no external asset files.

![Main menu](docs/menu.png)

---

## Running it

### Play it online

**https://axiasoft.github.io/THE_ROOM_THAT_WASN-T_THERE/** — the game is served
straight from this repository by GitHub Pages.

### Run it locally

```bash
npm install        # only needed once, to fetch the dependencies
npm run vendor     # copies them into ./vendor (already committed)
npm start          # serves the repository root on http://localhost:8080
```

`npm start` serves exactly what GitHub Pages serves, so what you see locally is
what visitors get online.

Other entry points:

| command | what it does |
| --- | --- |
| `npm run dev` | Vite dev server on `0.0.0.0:8080` with HMR |
| `npm run build` | optional bundled build into `dist/` |
| `npm run vendor` | refresh `vendor/` after upgrading `three` or Rapier |
| `npm run prepare:pages` | `vendor` + the static audit described below |
| `npm start` | serve the repository root (`PORT` env respected) |
| `npm run serve` | same thing with `python3 -m http.server` |

Open the URL, click **NEW GAME**, click once more to capture the mouse. That's it — you are in the game.

**On a phone or tablet** the same URL detects the touch screen and swaps in a mobile control layer — no keyboard, no pointer lock, nothing to install. Full details below.

**Requirements:** any browser with WebGL 2 (Chrome, Edge, Firefox, Safari 16+, Android Chrome 90+). If WebGL cannot start, the game shows a proper "THE BUILDING IS DARK" diagnostic screen instead of a black canvas. Headphones strongly recommended: the audio is binaural-ish positional.

---

## How the GitHub Pages deployment works

There is **no build step and no GitHub Actions workflow** to keep alive. Pages
publishes the `main` branch as-is, and the page loads `./src/main.js` directly as
an ES module.

That only works because of two things:

1. **`vendor/`** — the third-party modules the game imports (`three`, Rapier and
   the handful of `three/examples/jsm` files it uses), copied out of
   `node_modules` and committed. Regenerate it with `npm run vendor`.
2. **The import map in `index.html`** — browsers refuse to resolve bare
   specifiers like `"three"` or `"@dimforge/rapier3d-compat"` on their own, so
   the map points them at `./vendor/…`.

If either one goes missing, `main.js` never executes and the page sits on the
loading screen forever. `npm run prepare:pages` (or `node tools/check-pages.mjs`)
walks the real module graph and fails loudly on:

* bare specifiers with no import-map entry
* import-map targets or relative imports that point at files which do not exist
* any reference to `node_modules/`, which Pages does not serve
* a missing module entry point in `index.html`

Run it before you push. It takes a fraction of a second and it is the difference
between a playable link and a stuck loading screen.

---

## Controls

| key | action |
| --- | --- |
| `W A S D` | walk |
| mouse | look |
| `SHIFT` | sprint |
| `CTRL` / `C` | crouch |
| `E` | interact / confirm |
| `F` | flashlight |
| `TAB` | inventory (click an item to examine it) |
| `ESC` | pause · close document · release mouse |
| mouse wheel | scroll documents |

Everything the game asks of you is reachable with keyboard + mouse only.

---

## On a phone

![Mobile, landscape](docs/mobile-landscape.png)

The game runs at the same URL on touch devices. It detects a coarse pointer / touch screen and switches on an on-screen control layer; the whole 3D game, physics, puzzles, saves and audio are identical.

| touch | action |
| --- | --- |
| **left thumb** on the lower-left area | floating joystick — walk. Push it to the rim to sprint |
| **drag** anywhere on the right | look around |
| **tap** the world | interact with whatever is under the crosshair |
| **E** button | the same interaction, if you prefer a button |
| **LIGHT** | flashlight on / off (it starts on) |
| **POCKETS** | inventory — tap an item to examine it. Close it with the **✕ CLOSE** button, by tapping the dimmed edge around the panel, or by pressing POCKETS again |
| **CROUCH** | toggle crouch |
| **⛶** | fullscreen + try to lock landscape |
| **II** | pause menu (save, settings, quit) |

- The joystick is **floating**: it appears wherever your thumb lands in the lower-left zone, so you never have to look at it.
- Documents, the cassette player, the cabinet dials, the ending screens and every menu are real DOM panels rescaled for small screens and short landscape viewports (tested down to 568×320).
- Portrait works (the FOV widens automatically so the corridor still reads), but landscape is the intended shape.
- Touch devices default to the **MOBILE** graphics preset: no shadow maps, lighter post-processing, fewer live lights, capped pixel ratio. If the first seven seconds average under 26 fps it drops one quality tier by itself and tells you.
- No `AudioContext` is created until you tap **NEW GAME**, which is exactly what iOS requires.
- **Add to Home Screen** (Safari or Chrome) gives you a chromeless, full-screen run; the ⛶ button does the same thing in-game.

---

## What is in the game

**The building.** Street, entrance with a two-leaf front door, lobby with reception desk and mailboxes, a staircase with four flights and half-landings, four apartment floors with corridors, Apartment 12, Apartment 19, a basement with fuse box, storage cages and a tape player, a sealed room with a chair and a rope, and a hidden room behind a false wall on the fourth floor.

**Interaction.** 100 registered interactables: doors that open and close on physics-hinged arcs, locks, drawers, cabinet dials, photographs, letters, notes, cassettes, a tape player, a telephone that rings, light switches, a fuse box, a crowbar, three personal objects, and doors you can knock on. All of them do something; contextual prompts appear for whatever you are looking at, and the crosshair changes when the thing is usable.

**THE GUEST.** A tall figure in a dark robe with two faint eyes. It never chases you. It stands in places where the geometry is wrong and is gone the instant you look away; sometimes it arrives instead — walking slowly toward you until it is close enough, then waiting. It responds to your progress through the building (six scripted appearances, a ringing telephone, knocks, the thing behind the wall) and to being seen: proximity raises the heartbeat, the grade, and the grain.

**Six chapters**, each with its own title card and objective:

1. **THE ARRIVAL** — enter, find the key to apartment 12 in reception.
2. **APARTMENT 19** — search your grandmother's flat; photographs, a letter, a cabinet with three dials.
3. **THE NEIGHBOR** — the basement, the fuse box, a cassette that must actually be played to the end.
4. **THE FOURTH FLOOR** — knock on the right doors in the right order.
5. **BEHIND THE WALL** — apartment 19 opens; take back three memories.
6. **THE TRUTH** — the room behind the false wall, and the choice you make in it.

**Five working puzzles** (solutions below, in the spoiler block), three distinct endings (`remember`, `stay`, `forget`), an inventory with a written description and inspection lines for every item, subtitles, and a saved journal of what you have read.

<details>
<summary><b>Puzzle solutions (spoilers)</b></summary>

1. **The key to apartment 19** — the cabinet in apartment 12 opens with the code on the backs of the three photographs: **4 · 7 · 2**. The iron key is inside, wrapped in an index card.
2. **The combination from the photographs** — same photographs, but the *order* matters: summer, birthday, corridor. Reading their backs in that order gives the three dial numbers.
3. **The cassette** — take the tape from apartment 12, put it in the basement player, and let side A play out. The transcript decodes into four numbers.
4. **The sequence of apartment doors** — knock on **4**, then **11**, then **14**, then **18**. A wrong door resets the sequence.
5. **The hidden room** — the wall at the end of the fourth-floor corridor sounds hollow; you need the crowbar from the basement store room to open it.

</details>

---

## Systems

```
src/
  main.js              Game class: boot, menu, loop, pointer lock, quality, save points
  content.js           all writing: chapters, items, documents, tape, endings
  core/
    engine.js          renderer, tone mapping, quality presets (low → ultra), fog
    physics.js         Rapier wrapper: static boxes, trimesh-free colliders, character controller, raycasts
    player.js          first-person controller: acceleration, friction, crouch, head bob, flashlight, shake
    input.js           keyboard/mouse state, pointer lock, key repeat handling
    postfx.js          film pass: vignette, grain, chromatic edge, colour grade, dread
  world/
    materials.js       procedural canvas textures (wallpaper, plaster, wood, tiles, doors…)
    buildKit.js        walls with openings, floors, hinged doors, stair colliders, lamps
    props.js           furniture, frames, telephones, cassettes, lamps, signage
    building.js        the whole level: geometry, zones, lamps, interactables
    menuScene.js       the 3D title corridor with door 19
  systems/
    audio.js           procedural synthesis, convolution reverb, panners, heartbeat, ambience
    interaction.js     centre-screen raycast, prompts, hold-to-use, gating
    inventory.js       item registry, selection, inspection
    guest.js           THE GUEST: appearance rules, visibility tests, approach behaviour
    story.js           chapters, flags, puzzles, scripted beats, objectives
    save.js            IndexedDB store with a localStorage mirror
  ui/
    ui.js              HUD, inventory, documents, cassette, lock, choice, endings
```

**Audio** is synthesised: footsteps vary by surface and speed, doors creak with a filtered noise sweep, the tape hiss is real noise through a bandpass, the telephone rings through a spatial panner, and the room tone is three detuned oscillators plus filtered noise under a convolution reverb built from a generated impulse response. Nothing plays until you start the game — the `AudioContext` is not even constructed before **NEW GAME**, and there are separate master/ambience/SFX buses with sliders.

**Rendering**: PBR-ish standard materials with procedural roughness maps, shadow-casting flashlight (high/ultra), exponential fog, a film shader with vignette, grain, edge chroma and a colour grade that shifts with dread. Quality presets scale pixel ratio, shadow map size, post-processing, anisotropy, dust motes and flashlight shadows.

**Touch**: `src/ui/touch.js` writes into the same `Input` object as the keyboard and mouse (`setStick`, `addLook`, `virtualPress`), so the player controller, interaction system and story code are device-agnostic. Pointer capture keeps the thumb glued to the joystick when it slides off the zone.

**Performance**: 80–145 draw calls and 6–7.5k triangles per view with everything visible in frustum at 1920×1080, 190 geometries and 53 textures total — the level is built from a small pool of shared materials and merged where it matters. Frame time is capped and the loop clamps `dt`.

**Saving** uses IndexedDB (object store `rnt`, key `save`) with an automatic localStorage mirror so quitting can never race a write. Checkpoints fire on chapter changes, on key pickups and on pause; `CONTINUE` restores chapter, flags, inventory, doors, puzzle state, guest state and your exact position and view. `DELETE SAVE` is in the pause menu's settings.

---

## Verified behaviour

A Playwright harness in `test/` drives the real build (software WebGL in headless Chromium):

| test | what it proves |
| --- | --- |
| `node test/smoke.mjs` | boots, starts a new game, counts 21 doors / 42 lights / 100 interactables, zero console errors |
| `node test/playthrough.mjs` | plays all six chapters and every puzzle end to end through the real interaction entries, reaching an ending |
| `node test/integration.mjs` | centre-screen raycast prompt + `E`, guest vanish-on-look-away, save round-trip, door persistence, pause, settings, ending screen |
| `node test/nav7.mjs`, `test/nav4.mjs` | walking the stairs: all four flights climb, landings connect, no phantom colliders |
| `node test/continue.mjs` | save & quit → CONTINUE restores chapter 3, inventory, position and objective |
| `node test/audio-gate.mjs` | no `AudioContext` exists before the game starts |
| `node test/fallback.mjs` | WebGL disabled → fatal screen with the diagnostic message |
| `node test/perf2.mjs` | per-view draw calls and triangle counts |
| `node test/ui.mjs` | screenshots of menu, inventory, document reader, cassette, pause, settings |
| `node test/mobile.mjs` | iPhone 13 context: touch mode detected, mobile preset applied, on-screen controls appear only while playing |
| `node test/mobile2.mjs` | real touch events via CDP: joystick moves the player 4 m, drag-look rotates the camera, tap-to-interact opens a drawer, LIGHT/CROUCH/POCKETS/PAUSE all work |
| `node test/mobile5.mjs` | layout audit at 568×320 and 320×568 — no overlapping controls, no horizontal scroll |
| `node test/mobile-ui.mjs` | the pockets panel opens and closes by every route on a touch device |
| `node test/doors.mjs` | all 21 doors sit inside their openings, swing clear of the walls, close fully, and shove the player out of a swing instead of jamming |
| `node test/fusebox.mjs` | the basement fuse box is findable in the dark, honest about its state, opens, and takes the fuse — by mouse and by thumb |
| `node test/geometry.mjs` | no walk-through walls anywhere in the building, every storey reachable from the stairs in both directions, no walking into the understructure of the flights, the stairwell sealed above the top flight, every stairwell lamp is mounted, the handrails follow the flights, and every hanging picture has a surface behind it |

All tests take `URL=` to point at another server and `CHROME_PATH=` to use a
system Chromium instead of Playwright's download:

```bash
URL=http://127.0.0.1:8080/ CHROME_PATH=/usr/bin/chromium node test/doors.mjs
```

---

## Doors

Every doorway in the building hangs a real leaf on a real hinge, and three
things used to be wrong with them:

- **the leaf sat a full width away from its opening.** `doorway()` mixed two
  different rotation conventions, so the hinge landed on the wrong edge for every
  door whose yaw was not 0 or π. Closed, you could see a door-sized gap beside
  the leaf; open, the leaf swept through the wall it was supposed to divide. The
  four corridor doors on every floor and the double front doors were all offset.
- **the swing was hard-coded towards the corridor**, so leaves opened straight
  into the opposite wall. `settleSwings()` now sweeps both directions against the
  finished physics world (yaw-aware, and sampled up the full height of the leaf
  so a washbasin counts) and picks the free one. Where neither is completely
  free, the leaf stops just short of the wall, like a door on a short chain.
- **a door opening onto the player jammed half-open** against them. The player
  is a kinematic capsule and Rapier will not push one kinematic body with
  another, so the leaf now shoves them out of its arc in software and finishes
  the swing.

## Environment integrity

Four things were reported from play — stairwell walls you could walk through,
lamps lying on the floor, handrails not in their places, and pictures in the
apartments missing or floating. All four were real:

- **walk-through walls.** The two flight faces at the mouth of the stair shaft
  were drawn as solid concrete but only the *invisible* ramps carried colliders,
  so you could walk through what looked like a wall and drop into the dead space
  under the flight. (Same trick as the storey floors — fine over a hole, a trap
  over a solid face.) Two walls were also simply never built: the living-room to
  bedroom wall in apartment 12 stopped at x = 3.9 even though the bedroom runs to
  8.8, leaving a 5 m hole, and apartment 19's hallway wall stopped at z = 5.0,
  opening the child's bedroom into the hallway for half its length.
- **the open top of the shaft.** The stairwell only rose as far as the floor-3
  flight, leaving the well above it with no side walls and no ceiling — you could
  look straight up the switchback into nothing. `sealStairWellhead()` now closes
  every seam from the top flight to the roof, checked by raycasting upward from a
  5 × 4 grid inside the shaft.
- **lamps on the floor.** A "kicker" bulb sat 0.35 m above each landing, i.e.
  *below* the landing slab, hanging in mid-air over the flight below with its
  shade floating off the bulb. The landing pendants had the same problem from the
  other side: the shaft is an open well, so there was no ceiling to hang them
  from. Both are wall-bracketed now.
- **the dead space under the flights.** The step blocks are drawn solid from the
  storey floor up, but only the invisible ramps had colliders — so under every
  flight was open floor. From the basement you could walk four metres north into
  the understructure and end up standing inside the drawn concrete. A stepped
  fill up the ramp line does *not* work (it leaves a lip the character controller
  cannot autostep over, and the flight stops being climbable), so the first
  storey instead has a curtain across the mouth of each leg, well below the tread
  line: it closes the approach from the basement floor without ever touching the
  walking surface.
- **a shelf in the basement doorway.** It stood squarely at the foot of the
  stairs, in the only way in and out of the basement. Moved to the east wall.
- **the basement doorway was 1.5 m off the shaft.** `at: 7.0` measured from
  `x = -8.5` puts a three-metre opening centred on `x = -1.5`, not on the shaft
  at `x = 0`, leaving about a metre of masonry in the way of the walk out.
- **a toilet half inside a wall.** At `z = -7.0` with the north wall face at
  `z = -7.31`, half the cistern was in the plaster and the bowl blocked the
  bathroom doorway.
- **walls that blocked the stairs.** Backing the drawn flight faces with
  colliders (below) put an invisible wall across the mouth of every flight, which
  blocked the walk-off at the top of each climb. The step blocks are visual only;
  the only thing you collide with on the stairs is the pair of ramps. The
  bricked-up "sealed opening" was also centred on `x = -0.75` — square across the
  flight path between the third floor and the stairs, which is the *only* route up
  or down, so it did not hide a passage, it closed a floor. It now sits flush
  against the side wall with no collider.
- **the handrails.** They were nine loose 0.9 m bars pinned to x = 0.02 — the
  centre line of the shaft, down the middle of the central partition — at heights
  that did not follow the treads. Replaced with a continuous sloping top rail on
  both legs of every flight, balusters down to the treads, a newel post at each
  foot, and a level rail around each landing.
- **floating pictures.** `pictureFrame()` now stands off its mounting surface
  along its facing normal, and the call sites were corrected: one photograph hung
  6 cm into the air off a hallway wall, one was buried inside the shelf it was
  supposed to stand on, one was sunk into the living-room wall, and a third sat
  in the middle of the wall that was missing.

`test/geometry.mjs` walks the corridor on four storeys, groups every collider into
wall lines looking for unexplained gaps, raycasts the shaft for the missing
ceiling, climbs both legs of the switchback, probes every stairwell lamp for a
surface within half a metre, counts the rails and balusters, and checks every
hanging picture for a surface behind it — and for being *outside* it.

## The fuse box

The fuse box in the basement laundry is the gate on the whole middle act, and
three things were wrong with it at once:

- **you could not find it.** The basement lights are created dead — that is the
  point of the chapter — so the one object you had to find was the one object
  with nothing to see it by. It now carries a small red indicator lamp and a weak
  point light of its own: a pinprick you can spot from across an unlit room, with
  the flashlight off, which turns green when the power comes back.
- **it looked like scenery when you did.** It was a flat rust slab in a room of
  flat concrete, read at arm's length with a flashlight, where a bright hotspot
  washed the texture out to a blank white rectangle. It is now a proper cabinet:
  a rough, darkened case, a hinged door that hangs open so the socket is visible
  before you touch it, breaker switches, a seated fuse once one is in, and its
  lettering painted rather than glowing.
- **its prompt lied.** The label read `flags.power`, a flag nothing ever sets —
  the story sets `flags.powerOn` — so it read "empty socket" forever, including
  after the fuse was in and the lights were on. It now follows the real state and
  says what it needs: *empty socket, needs a fuse* → *place the fuse* → *power
  restored*.

`test/fusebox.mjs` holds all of it down, including a pixel check that the beacon
is actually on screen in the dark and a phone check that the on-screen USE button
inserts the fuse.

## Notes

- Everything is original: geometry, textures, audio and text. No third-party assets beyond Three.js, Rapier and Vite.
- The game is a single self-contained bundle (~2.7 MB, ~940 kB gzipped) — three.js and the Rapier WASM included.
- Designed for desktop. It will load on a tablet, but you need a keyboard to be honest with it.
